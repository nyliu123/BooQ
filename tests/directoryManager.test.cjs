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
const index = { status: 'ready', source: 'toc', message: '已保存 2 条章节索引', total_pages: 100,
    toc_pages: [6], page_offset: 11, entries: [
        { title: '第1章 概论', level: 1, printed_page: 1, pdf_page: 12 },
        { title: '1.1 定义', level: 2, printed_page: 2, pdf_page: 13 }
    ] };

function fixture(handler, job = () => Promise.resolve({ running: false, stage: 'completed', directory_ready: true, questions_revision: 0, message: '已自动保存题目' })) {
    const elements = new Map(), calls = [], jumps = [];
    const node = () => ({ hidden: false, disabled: false, open: false, textContent: '', value: '', children: [], listeners: {},
        showModal() { this.open = true; }, close() { this.open = false; },
        style: { setProperty() {} }, setAttribute() {}, reportValidity: () => true,
        replaceChildren(...children) { this.children = children; }, append(child) { this.children.push(child); },
        addEventListener(event, callback) { this.listeners[event] = callback; } });
    const element = id => { if (!elements.has(id)) elements.set(id, node()); return elements.get(id); };
    const context = { exports: {}, window: { addEventListener() {}, setTimeout: () => 1, clearTimeout() {} }, document: { getElementById: element, createElement: node },
        require: () => ({ invoke: (command, args) => { calls.push({ command, args }); if (command === 'start_book_processing' || command === 'get_book_processing_status') return job(command, args); return handler(command, args); } }) };
    const source = fs.readFileSync(require.resolve('../src/modules/directoryManager.ts'), 'utf8');
    vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS,
        target: ts.ScriptTarget.ES2020 } }).outputText, context);
    return { manager: new context.exports.DirectoryManager(async page => { jumps.push(page); }), element, calls, jumps };
}

test('目录未找到时提供指定 PDF 页码和取消', async () => {
    const { manager, element, calls } = fixture(async () => ({ ...index, status: 'not_found', entries: [] }),
        async () => ({ running: false, stage: 'not_found', directory_ready: true, questions_revision: 0, message: '未识别到目录' }));
    manager.init();
    await manager.loadFile({ id: 'file-a', file_type: 'pdf', total_pages: 100 });
    assert.equal(element('directory-manual-form').hidden, false);
    element('btn-dismiss-directory-recovery').listeners.click();
    assert.equal(element('directory-manual-form').hidden, true);
    await manager.loadFile({ id: 'file-a', file_type: 'pdf', total_pages: 100 }, true);
    element('directory-start-page').value = '8';
    element('directory-manual-form').listeners.submit({ preventDefault() {} });
    const manual = calls.filter(call => call.command === 'start_book_processing').at(-1);
    assert.equal(manual.args.startPage, 8);
    assert.equal(manual.args.rebuild, true);
});

test('目录未列习题时选择章节触发章末查找，并显示未找到结果', async () => {
    const chapter = { ...index.entries[0], kind: 'chapter' };
    const { manager, element, calls } = fixture(async command => command === 'start_exercise_processing'
        ? { running: false, stage: 'no_exercises', exercise_page: 12, questions_revision: 0, message: 'PDF 第 18–21 页未找到本章习题' }
        : { ...index, entries: [chapter] });
    await manager.loadFile({ id: 'file-a', file_type: 'pdf' });
    const button = element('exercise-directory-entries').children[0].children[0];
    assert.equal(button.textContent, chapter.title);
    button.listeners.click();
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls.find(call => call.command === 'start_exercise_processing').args.discover, true);
    assert.match(element('exercise-directory-status').textContent, /未找到本章习题/);
});

test('自动读取已存目录并将章节点击定位到 PDF 页，而非印刷页', async () => {
    const { manager, element, calls, jumps } = fixture(() => Promise.resolve(index));
    await manager.loadFile({ id: 'file-a', file_type: 'pdf' });
    assert.equal(calls[0].command, 'start_book_processing');
    assert.equal(calls[0].args.rebuild, false);
    const buttons = element('directory-entries').children.map(item => item.children[0]);
    assert.equal(buttons.length, 2);
    await buttons[0].listeners.click();
    assert.deepEqual(jumps, [12]);
    assert.equal(element('directory-offset').value, '11');
    assert.equal(element('btn-rebuild-directory').disabled, false);
});

test('删除或换书后，迟到的目录不会重新显示', async () => {
    const pending = deferred();
    const { manager, element } = fixture(() => pending.promise);
    const loading = manager.loadFile({ id: 'file-a', file_type: 'pdf' });
    assert.equal(element('btn-rebuild-directory').disabled, true);
    manager.clearFile();
    pending.resolve(index);
    await loading;
    assert.equal(element('book-directory').hidden, true);
    assert.equal(element('directory-entries').children.length, 0);
});

test('未确认页码的章节不能点击，手动校正通过后端保存', async () => {
    const { manager, element, calls } = fixture(command => Promise.resolve(command === 'set_directory_offset'
        ? index : { ...index, status: 'needs_offset', page_offset: null,
            entries: index.entries.map(entry => ({ ...entry, pdf_page: null })) }));
    await manager.loadFile({ id: 'file-a', file_type: 'pdf' });
    assert.ok(element('directory-entries').children.every(item => item.children[0].disabled));
    element('directory-offset').value = '11';
    await manager.saveOffset();
    assert.equal(calls.find(call => call.command === 'set_directory_offset').args.offset, 11);
    assert.ok(element('directory-entries').children.every(item => !item.children[0].disabled));
});

test('OCR 缺失和错误有可见反馈；重新识别会传递重建参数', async () => {
    const { manager, element, calls } = fixture(() => Promise.resolve({ ...index, status: 'needs_ocr', entries: [] }),
        (_, args) => args.rebuild ? Promise.reject('OCR 未配置') : Promise.resolve({ running: false, stage: 'needs_ocr', directory_ready: true, questions_revision: 0, message: '已定位目录，请配置 OCR' }));
    const file = { id: 'file-a', file_type: 'pdf' };
    await manager.loadFile(file);
    assert.match(element('directory-status').textContent, /配置 OCR/);
    assert.equal(element('btn-open-directory-offset').disabled, true);
    await manager.loadFile(file, true);
    assert.equal(calls.filter(call => call.command === 'start_book_processing').at(-1).args.rebuild, true);
    assert.match(element('directory-status').textContent, /OCR 未配置/);
    assert.equal(element('btn-rebuild-directory').disabled, false);
});

test('自动任务运行时禁用重建，题目有更新才刷新题库', async () => {
    let changes = 0;
    let job = { running: true, stage: 'extracting_exercises', directory_ready: true, questions_revision: 1, message: '自动提取第36页' };
    const { manager, element } = fixture(() => Promise.resolve(index), () => Promise.resolve(job));
    manager.questionsChanged = async () => { changes++; };
    await manager.loadFile({ id: 'file-a', file_type: 'pdf' });
    assert.equal(changes, 1);
    assert.equal(element('btn-rebuild-directory').disabled, true);
    assert.equal(element('btn-stop-book-processing').hidden, false);
    await manager.poll(manager.revision);
    assert.equal(changes, 1);
    job = { ...job, running: false, stage: 'completed', questions_revision: 2, message: '已完成' };
    await manager.poll(manager.revision);
    assert.equal(changes, 2);
    assert.equal(element('btn-rebuild-directory').disabled, false);
    assert.equal(element('btn-stop-book-processing').hidden, true);
});

const exerciseEntry = { title: '习题', kind: 'exercise', level: 1, printed_page: 25, pdf_page: 36 };
const exerciseIndex = { ...index, entries: [...index.entries, exerciseEntry] };

test('加载书籍和点击普通章节不提取习题，选择习题才请求该节并定位题库', async () => {
    const selected = [];
    const { manager, calls, jumps, element } = fixture(command => Promise.resolve(command === 'start_exercise_processing'
        ? { running: false, stage: 'completed', directory_ready: true, questions_revision: 1, exercise_page: 36, message: '本节习题已就绪' }
        : exerciseIndex));
    manager.questionsChanged = async (fileId, page) => { selected.push([fileId, page]); };
    await manager.loadFile({ id: 'file-a', file_type: 'pdf' });
    assert.equal(element('exercise-directory-entries').children.length, 1);
    assert.equal(element('directory-entries').children.length, 2);
    await element('directory-entries').children[0].children[0].listeners.click();
    assert.equal(calls.filter(call => call.command === 'start_exercise_processing').length, 0);
    await manager.openExercises(exerciseEntry);
    assert.deepEqual(jumps, [12]);
    const request = calls.find(call => call.command === 'start_exercise_processing');
    assert.equal(request.args.fileId, 'file-a');
    assert.equal(request.args.pageNumber, 36);
    assert.deepEqual(selected, [['file-a', 36]]);
    // 缓存命中同样打开本节；每次任务修订号从 0 开始。
    await manager.openExercises(exerciseEntry);
    assert.deepEqual(selected, [['file-a', 36], ['file-a', 36]]);
});

test('所选习题正在识别时禁止重复提交，删除后迟到结果不能恢复目录或题目', async () => {
    const pending = deferred();
    let changes = 0;
    const { manager, calls, element } = fixture(command => command === 'start_exercise_processing' ? pending.promise : Promise.resolve(exerciseIndex));
    manager.questionsChanged = async () => { changes++; };
    await manager.loadFile({ id: 'file-a', file_type: 'pdf' });
    const opening = manager.openExercises(exerciseEntry);
    await Promise.resolve();
    assert.equal(element('exercise-directory-entries').children[0].children[0].disabled, true);
    await manager.openExercises(exerciseEntry);
    assert.equal(calls.filter(call => call.command === 'start_exercise_processing').length, 1);
    manager.clearFile();
    pending.resolve({ running: false, directory_ready: true, questions_revision: 1, exercise_page: 36, message: '已完成' });
    await opening;
    assert.equal(changes, 0);
    assert.equal(element('book-directory').hidden, true);
});

test('所选习题失败后允许重试，并显示具体错误', async () => {
    const { manager, element } = fixture(command => command === 'start_exercise_processing' ? Promise.reject('OCR 未配置') : Promise.resolve(exerciseIndex));
    await manager.loadFile({ id: 'file-a', file_type: 'pdf' });
    await manager.openExercises(exerciseEntry);
    assert.match(element('directory-status').textContent, /OCR 未配置.*重试/);
    assert.equal(element('exercise-directory-entries').children[0].children[0].disabled, false);
});
