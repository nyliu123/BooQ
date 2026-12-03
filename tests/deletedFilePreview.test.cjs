const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function deferred() {
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}

function fixture(moduleName, dependencies) {
    const elements = new Map();
    const getElement = id => {
        if (!elements.has(id)) elements.set(id, { innerHTML: '', textContent: '', style: {}, disabled: false,
            value: '', classList: { add() {}, remove() {} }, querySelectorAll: () => [],
            setAttribute() {}, addEventListener() {} });
        return elements.get(id);
    };
    const context = { exports: {}, console: { error() {} },
        window: { addEventListener() {} },
        document: { getElementById: getElement, querySelectorAll: () => [] },
        marked: { parse: text => text }, require: name => dependencies[name] };
    const source = fs.readFileSync(require.resolve(`../src/modules/${moduleName}.ts`), 'utf8');
    vm.runInNewContext(ts.transpileModule(source, { compilerOptions: {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020
    } }).outputText, context);
    return { exports: context.exports, getElement, context };
}

test('数学百分号处理保留教材封面图片地址和宽度', () => {
    const { exports } = fixture('previewManager', {
        './pdfPreview': { PDFPreview: class {} },
        './directoryManager': { DirectoryManager: class {} }
    });
    const manager = new exports.PreviewManager();
    const image = '<img src="images/0001-%E6%9C%AA%E5%BD%92%E6%A1%A3/cover.jpg" width="100%">';
    assert.equal(manager.normalizeLatex(image + '\n\n$50%$'), image + '\n\n$50\\%$');
});

test('Markdown 转换未结束时锁定预览代码切换，异常结束后恢复', async () => {
    const pending = deferred();
    const { exports, getElement } = fixture('previewManager', {
        '@tauri-apps/api/tauri': { invoke: () => pending.promise },
        './pdfPreview': { PDFPreview: class {} },
        './directoryManager': { DirectoryManager: class {} }
    });
    const manager = new exports.PreviewManager();
    manager.currentFile = { id: 'file-a' };
    manager.currentPage = 2;
    manager.mode = 'markdown';
    const conversion = manager.requestMarkdown('file-a', 2);
    assert.equal(getElement('btn-toggle-markdown-mode').disabled, true);
    manager.toggleMarkdownMode();
    assert.equal(manager.mode, 'markdown');
    pending.reject(new Error('OCR unavailable'));
    await assert.rejects(conversion, /OCR unavailable/);
    assert.equal(getElement('btn-toggle-markdown-mode').disabled, false);
});

for (const mode of ['source', 'markdown', 'code', 'ocr']) {
    for (const failed of [false, true]) {
        test(`删除后 ${mode} 的迟到${failed ? '错误' : '结果'}不恢复预览`, async () => {
            const pending = deferred();
            let destroyed = 0;
            const { exports, getElement, context } = fixture('previewManager', {
                '@tauri-apps/api/tauri': { invoke: () => pending.promise },
                './pdfPreview': { PDFPreview: class { cancelRender() {} async destroy() { destroyed++; } } },
                './directoryManager': { DirectoryManager: class { clearFile() {} } }
            });
            const manager = new exports.PreviewManager();
            manager.currentFile = { id: 'file-a', file_type: 'txt', total_pages: 4 };
            manager.currentPage = 2;
            manager.totalPages = 4;
            manager.mode = ['markdown', 'code'].includes(mode) ? mode : 'source';
            const rendering = mode === 'ocr' ? manager.renderCurrentPageWithOCR()
                : manager.renderCurrentPage();
            context.window.retryOCR = () => {};
            await manager.clearFile();
            const empty = getElement('preview-content').innerHTML;
            if (failed) pending.reject(new Error('late error'));
            else pending.resolve(mode === 'source' ? { content: 'old text' } : 'old markdown');
            await rendering;
            assert.equal(getElement('preview-content').innerHTML, empty);
            assert.match(empty, /选择左侧文件进行预览/);
            assert.equal(manager.getCurrentPage(), 0);
            assert.equal(manager.getTotalPages(), 0);
            assert.equal(getElement('input-page').disabled, true);
            assert.equal(getElement('btn-next-page').disabled, true);
            assert.equal(getElement('total-pages').textContent, '0');
            assert.equal(context.window.retryOCR, undefined);
            assert.equal(manager.markdownCache.size, 0);
            assert.equal(destroyed, 1);
        });
    }
}

test('成功删除当前文件才清空预览；失败或删除其他文件保留预览', async () => {
    for (const scenario of ['current', 'other', 'failed', 'switch']) {
        const pending = deferred();
        let previewCleared = 0, questionsCleared = 0;
        const { exports } = fixture('fileManager', {
            '@tauri-apps/api/tauri': { invoke: command => command === 'delete_file' ? pending.promise : Promise.resolve([]) },
            '../main': {
                getPreviewManager: () => ({ clearFile: async () => { previewCleared++; } }),
                getQuestionManager: () => ({ clearFile: () => { questionsCleared++; } })
            }
        });
        const manager = new exports.FileManager();
        manager.currentFile = { id: 'file-a' };
        manager.showDeleteConfirm(scenario === 'other' ? 'file-b' : 'file-a');
        const deleting = manager.confirmDelete();
        assert.equal(previewCleared, 0);
        if (scenario === 'switch') manager.currentFile = { id: 'file-b' };
        if (scenario === 'failed') pending.reject(new Error('delete failed'));
        else pending.resolve();
        await deleting;
        assert.equal(previewCleared, scenario === 'current' ? 1 : 0);
        assert.equal(questionsCleared, scenario === 'current' ? 1 : 0);
        assert.equal(manager.getCurrentFile()?.id ?? null, scenario === 'current' ? null : scenario === 'switch' ? 'file-b' : 'file-a');
    }
});

test('重复点击当前选中文件不刷新列表、不重载预览和题库', async () => {
    let previews = 0, questions = 0;
    const { exports, getElement } = fixture('fileManager', {
        '@tauri-apps/api/tauri': { invoke: () => { throw new Error('重复选择不应调用后端'); } },
        '../main': {
            getPreviewManager: () => ({ loadFile: async () => { previews++; } }),
            getQuestionManager: () => ({ loadQuestions: async () => { questions++; } })
        }
    });
    const manager = new exports.FileManager();
    manager.files = [{ id: 'file-a', display_name: 'A', file_type: 'pdf', size: 1 }];
    manager.currentFile = manager.files[0];
    getElement('file-list').innerHTML = 'unchanged';
    await manager.selectFile('file-a');
    assert.equal(getElement('file-list').innerHTML, 'unchanged');
    assert.equal(previews, 0);
    assert.equal(questions, 0);
});
