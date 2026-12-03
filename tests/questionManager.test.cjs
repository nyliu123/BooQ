const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');

function deferred() {
    let resolve;
    let reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}

function question(page, text = `page ${page}`) {
    return { id: text, file_id: 'file-a', page_number: page, question_text: text,
        question_type: 'exercise', chapter: '', section: '', knowledge_points: [], answer: '', analysis: '' };
}

function fixture(handler) {
    const calls = [];
    const elements = new Map();
    const element = id => {
        if (!elements.has(id)) elements.set(id, {
            style: {}, textContent: '', innerHTML: '', disabled: false,
            setAttribute() {}, addEventListener() {}
        });
        return elements.get(id);
    };
    const context = {
        exports: {}, console: { error() {} },
        document: { getElementById: element, querySelector: element },
        marked: { parse: text => text },
        require: name => name === 'dompurify' ? { default: { sanitize: text => text } } : name === './choiceOptions' ? { layoutChoiceOptions() {} } : name === './markdownFigures' ? { loadMarkdownFigures() {} } : name === './figureViewer' ? { enableFigurePreview() {} } : name === './exerciseMarkdown' ? { renderExerciseMarkdown() {} } : name === './questionChat' ? { QuestionChat: class { clear() {} async mount() {} } } : ({ invoke: (command, args) => { calls.push({ command, args }); return handler(command, args); } })
    };
    const source = fs.readFileSync(require.resolve('../src/modules/questionManager.ts'), 'utf8');
    vm.runInNewContext(ts.transpileModule(source, { compilerOptions: {
        module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020
    } }).outputText, context);
    return { manager: new context.exports.QuestionManager(), calls, element };
}

test('打开指定章节习题时定位到该节首题，再次加载保留该题会话', async () => {
    const { manager } = fixture(() => Promise.resolve([question(2), question(37), question(55)]));
    await manager.loadQuestions('file-a');
    assert.equal(manager.getCurrentQuestion().page_number, 2);
    await manager.loadQuestions('file-a', 36);
    assert.equal(manager.getCurrentQuestion().page_number, 37);
    await manager.loadQuestions('file-a');
    assert.equal(manager.getCurrentQuestion().page_number, 37);
});

test('提取固定的当前页、禁止重复点击，完成后排序并显示该页首题', async () => {
    const pending = deferred();
    const { manager, calls, element } = fixture(command => command === 'get_questions' ? Promise.resolve([]) : pending.promise);
    await manager.loadQuestions('file-a');
    const extraction = manager.extractCurrentPage('file-a', 12);
    assert.equal(element('btn-start-analysis').disabled, true);
    await manager.extractCurrentPage('file-a', 13);
    assert.equal(calls.filter(call => call.command === 'extract_page_questions').length, 1);
    assert.equal(calls.at(-1).args.pageNumber, 12);
    assert.ok(calls.every(call => call.command !== 'start_analysis'));
    pending.resolve([question(12), question(2)]);
    await extraction;
    assert.equal(manager.getQuestions().map(q => q.page_number).join(','), '2,12');
    assert.equal(manager.getCurrentQuestion().page_number, 12);
    assert.match(element('progress-text').textContent, /第 12 页.*自动保存/);
    assert.equal(element('btn-start-analysis').disabled, false);
});

test('失败时保留原题库并显示可读错误', async () => {
    const { manager, element } = fixture(command => command === 'get_questions'
        ? Promise.resolve([question(2)]) : Promise.reject('未配置模型'));
    await manager.loadQuestions('file-a');
    await manager.extractCurrentPage('file-a', 12);
    assert.equal(manager.getQuestions()[0].page_number, 2);
    assert.match(element('progress-text').textContent, /未配置模型.*原题库已保留/);
    assert.equal(element('btn-start-analysis').disabled, false);
});

test('切换文件后，旧文件提取结果不会覆盖当前题库', async () => {
    const pending = deferred();
    const { manager, element } = fixture((command, args) => command === 'extract_page_questions'
        ? pending.promise : Promise.resolve(args.fileId === 'file-b' ? [question(3, 'file-b')] : []));
    await manager.loadQuestions('file-a');
    const extraction = manager.extractCurrentPage('file-a', 12);
    await manager.loadQuestions('file-b');
    pending.resolve([question(12)]);
    await extraction;
    assert.equal(manager.getCurrentQuestion().id, 'file-b');
    assert.equal(element('analysis-progress').style.display, 'none');
});

test('旧文件加载晚到时不覆盖新文件，空题库清零数量并隐藏导航', async () => {
    const pending = deferred();
    const { manager, element } = fixture((_, args) => args.fileId === 'file-a' ? pending.promise : Promise.resolve([]));
    const first = manager.loadQuestions('file-a');
    await manager.loadQuestions('file-b');
    pending.resolve([question(12)]);
    await first;
    assert.equal(manager.getQuestions().length, 0);
    assert.equal(element('question-count').textContent, '0 题');
    assert.doesNotMatch(element('question-panel').innerHTML, /question-navigation/);
});

test('删除后清空题库，迟到的提取和加载均不会重新显示题目', async () => {
    const pending = deferred();
    const { manager, element } = fixture(command => command === 'extract_page_questions'
        ? pending.promise : Promise.resolve([question(2)]));
    await manager.loadQuestions('file-a');
    const extraction = manager.extractCurrentPage('file-a', 2);
    manager.clearFile();
    pending.resolve([question(2)]);
    await extraction;
    assert.equal(manager.getQuestions().length, 0);
    assert.equal(element('question-count').textContent, '0 题');
    assert.equal(element('analysis-progress').style.display, 'none');
    assert.doesNotMatch(element('question-panel').innerHTML, /question-navigation/);

    const loading = deferred();
    const other = fixture(() => loading.promise);
    const load = other.manager.loadQuestions('file-a');
    other.manager.clearFile();
    loading.resolve([question(2)]);
    await load;
    assert.equal(other.manager.getQuestions().length, 0);
});

test('自动新增题目时保留当前题目，不重建正在使用的会话界面', async () => {
    let saved = [question(1), question(2)];
    const { manager } = fixture(() => Promise.resolve(saved));
    await manager.loadQuestions('file-a');
    manager.currentIndex = 1;
    let rendered = 0;
    manager.renderCurrentQuestion = () => { rendered++; };
    saved = [question(0), question(1), question(2), question(3)];
    await manager.loadQuestions('file-a');
    assert.equal(manager.getCurrentQuestion().page_number, 2);
    assert.equal(manager.currentIndex, 2);
    assert.equal(rendered, 0);
});
