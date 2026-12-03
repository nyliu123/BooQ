const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

const ready = { installed: true, enabled: true, running: false, directory: 'app-data/local-ocr',
    model: 'PaddleOCR-VL-1.6', gpu: 'GPU, 8 GB, 4 GB',
    progress: { deploying: false, stage: '', message: '', logs: [], completed: null, total: null } };

function fixture(handler) {
    const elements = new Map(), calls = [];
    let currentFile = { id: 'file-a', file_type: 'pdf', display_name: 'Book' };
    const element = id => {
        if (!elements.has(id)) elements.set(id, { disabled: false, hidden: false, checked: false, open: false,
            textContent: '', style: {}, listeners: {}, setAttribute() {}, removeAttribute(key) { delete this[key]; },
            addEventListener(event, callback) { this.listeners[event] = callback; } });
        return elements.get(id);
    };
    const context = { exports: {}, window: { addEventListener() {}, clearTimeout() {}, setTimeout: () => 1 },
        document: { getElementById: element }, require: name => name.includes('tauri')
            ? { invoke: (command, args) => { calls.push({ command, args }); return handler(command, args); } }
            : { getFileManager: () => ({ getCurrentFile: () => currentFile }),
                getPreviewManager: () => ({ getCurrentPage: () => 6 }) } };
    const source = fs.readFileSync(require.resolve('../src/modules/localOcrManager.ts'), 'utf8');
    vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020 } }).outputText, context);
    let configReloads = 0;
    const manager = new context.exports.LocalOcrManager(async () => { configReloads++; });
    return { manager, element, calls, configReloads: () => configReloads, setFile: file => { currentFile = file; } };
}

test('未部署与部署中显示正确控件状态，进度不伪装为整体完成率', async () => {
    const { manager, element } = fixture(() => Promise.resolve({ ...ready, installed: false, enabled: false,
        progress: { ...ready.progress, deploying: true, completed: 50, total: 100, message: '下载模型', logs: ['下载中'] } }));
    await manager.refresh();
    assert.equal(element('btn-deploy-local-ocr').disabled, true);
    assert.equal(element('btn-cancel-local-ocr').disabled, false);
    assert.equal(element('toggle-local-ocr').disabled, true);
    assert.equal(element('local-ocr-progress').value, 50);
    assert.equal(element('local-ocr-progress').max, 100);
    assert.equal(element('local-ocr-log-details').open, true);
});

test('当前页试识别传递准确文件和页码，结果使用纯文本展示', async () => {
    const { manager, element, calls } = fixture(command => Promise.resolve(command === 'get_local_ocr_status' ? ready : '<script>OCR text</script>'));
    await manager.refresh();
    await manager.testCurrentPage();
    const request = calls.find(call => call.command === 'test_local_ocr');
    assert.equal(request.args.fileId, 'file-a');
    assert.equal(request.args.pageNumber, 6);
    assert.equal(element('local-ocr-test-result').textContent, '<script>OCR text</script>');
    assert.equal(element('local-ocr-test-output').hidden, false);
    assert.equal(element('local-ocr-test-output').open, true);
});

test('后台部署启用后刷新设置配置，释放显存调用专用停止命令', async () => {
    let status = { ...ready, enabled: false };
    const { manager, calls, configReloads } = fixture(command => Promise.resolve(command === 'get_local_ocr_status' ? status : undefined));
    await manager.refresh();
    status = { ...ready, running: true };
    await manager.refresh();
    assert.equal(configReloads(), 1);
    await manager.action('stop_local_ocr');
    assert.ok(calls.some(call => call.command === 'stop_local_ocr'));
});

test('部署失败保留具体错误，控件恢复后可重新操作', async () => {
    const { manager, element } = fixture(command => command === 'get_local_ocr_status'
        ? Promise.resolve(ready) : Promise.reject('CUDA 不可用'));
    await manager.action('deploy_local_ocr');
    assert.match(element('local-ocr-status').textContent, /CUDA 不可用/);
    assert.equal(element('btn-deploy-local-ocr').disabled, false);
});

test('文件删除后不显示迟到的 OCR 试识别结果', async () => {
    let resolve;
    const pending = new Promise(res => { resolve = res; });
    const { manager, element, setFile } = fixture(command => command === 'get_local_ocr_status'
        ? Promise.resolve(ready) : pending);
    const request = manager.testCurrentPage();
    setFile(null);
    resolve('old content');
    await request;
    assert.equal(element('local-ocr-test-output').hidden, true);
    assert.equal(element('local-ocr-test-result').textContent, '');
    assert.equal(element('local-ocr-test-status').textContent, '');
});
