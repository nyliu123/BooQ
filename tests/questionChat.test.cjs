const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ts = require('typescript');
const { randomUUID } = require('node:crypto');

function deferred() {
    let resolve, reject;
    const promise = new Promise((res, rej) => { resolve = res; reject = rej; });
    return { promise, resolve, reject };
}

const question = id => ({ id, file_id: 'book-a' });
const conversation = id => ({ question_id: id, file_id: 'book-a', updated_at: 'revision-1', system_prompt: `system for ${id}`, messages: [] });

function fixture(handler) {
    const elements = new Map(), calls = [], copied = [];
    let submitted = 0;
    let streamListener;
    const node = () => ({ value: '', textContent: '', innerHTML: '', disabled: false, children: [], listeners: {},
        setAttribute() {},
        addEventListener(event, callback) { this.listeners[event] = callback; },
        append(...children) { for (const child of children) child.parent = this; this.children.push(...children); },
        replaceChildren(...children) { this.children = []; this.append(...children); },
        remove() { this.parent.children = this.parent.children.filter(child => child !== this); },
        querySelectorAll(selector) {
            const [start, ...rest] = selector.split(' ');
            const collect = parent => parent.children.flatMap(child => [
                ...(child.className?.split(' ').includes(start.slice(1)) ? [child] : []),
                ...collect(child),
            ]);
            const found = collect(this);
            return rest.length ? found.flatMap(child => child.querySelectorAll(rest.join(' '))) : found;
        },
        querySelector(selector) { return this.querySelectorAll(selector)[0]; },
        closest() { return null; },
        focus() { this.focused = true; },
        requestSubmit() { submitted++; } });
    const element = id => { if (!elements.has(id)) elements.set(id, node()); return elements.get(id); };
    const context = { exports: {}, crypto: { randomUUID }, requestAnimationFrame: callback => callback(),
        document: { getElementById: element, createElement: node },
        require: () => ({
            invoke: (command, args) => { calls.push({ command, args }); return handler(command, args); },
            writeText: async text => { copied.push(text); },
            listen: async (_event, callback) => { streamListener = callback; },
            renderExerciseMarkdown: (target, text) => { target.textContent = text; },
            renderTextbookCitations() {},
        }) };
    const source = fs.readFileSync(require.resolve('../src/modules/questionChat.ts'), 'utf8');
    vm.runInNewContext(ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } }).outputText, context);
    return { chat: new context.exports.QuestionChat(), element, calls, copied, submitted: () => submitted,
        progress: payload => streamListener({ payload }) };
}

test('每题读取独立提示词；客户端发送时不重复追加系统消息', async () => {
    const { chat, element, calls } = fixture((command, args) => Promise.resolve(command === 'get_question_conversation'
        ? conversation(args.questionId) : { ...conversation(args.questionId), messages: [
            { role: 'user', content: args.text }, { role: 'assistant', content: '模型回复' },
        ] }));
    await chat.mount(question('one'));
    assert.doesNotMatch(element('question-conversation').innerHTML, /question-system-prompt/);
    element('question-chat-input').value = 'help';
    await chat.send(question('one'));
    const request = calls.find(call => call.command === 'send_question_message');
    assert.deepEqual(Object.keys(request.args).sort(), ['fileId', 'questionId', 'requestId', 'text']);
    const [author, bubble] = element('question-chat-messages').children[1].children;
    assert.equal(author.children[0].className, 'question-chat-avatar');
    assert.equal(author.children.length, 1);
    const [content] = bubble.children;
    assert.equal(content.textContent, '模型回复');
    await chat.mount(question('two'));
    assert.doesNotMatch(element('question-conversation').innerHTML, /question-system-prompt/);
    assert.equal(element('question-chat-messages').children.length, 0);
});

test('重新打开时只显示模型 ID 和对应的工具调用详情', async () => {
    const stored = {
        ...conversation('one'),
        messages: [
            { role: 'user', content: '解题' },
            { role: 'assistant', content: '根据教材内容……' },
            { role: 'assistant', content: '补充说明' },
        ],
        reply_details: {
            1: { model_id: 'deepseek-chat', model_name: '教材助手', tool_calls: [
                { name: 'read_textbook_page', arguments: '{"printed_page":25}', page: 36, result: '已读取页面图片' },
                { name: 'read_textbook_page', arguments: '{"pdf_page":0}', page: null, result: 'PDF 页码必须在 1–100 范围内' },
            ] },
            2: { model_id: 'gpt-4.1-mini', model_name: '另一模型', tool_calls: [] },
        },
    };
    const { chat, element } = fixture(() => Promise.resolve(stored));
    await chat.mount(question('one'));
    const [user, answer, followup] = element('question-chat-messages').children;
    assert.equal(user.children[0].children[0].textContent, '我');
    const [author, bubble] = answer.children;
    assert.equal(author.children[0].textContent, 'deepseek-chat');
    assert.equal(followup.children[0].children[0].textContent, 'gpt-4.1-mini');
    const [summary, list] = bubble.children[0].children;
    assert.equal(summary.textContent, '工具调用 · 2 次');
    assert.equal(list.children[0].children[1].textContent, 'PDF 第 36 页 · 已读取页面图片');
    assert.equal(list.children[0].children[2].textContent, '{"printed_page":25}');
    assert.equal(list.children[1].children[1].textContent, 'PDF 页码必须在 1–100 范围内');
    assert.equal(followup.children[1].children[0].textContent, '本轮未调用工具');
});

test('编辑沿用原气泡，提交时才替换正文和去掉后续消息，失败时恢复', async () => {
    const stored = { ...conversation('one'), messages: [
        { role: 'user', content: '原问题' }, { role: 'assistant', content: '原回答' },
        { role: 'user', content: '追问' }, { role: 'assistant', content: '追问回复' },
    ] };
    const failed = deferred(), succeeded = deferred();
    let attempt = 0;
    const { chat, element, calls, progress } = fixture(command => command === 'get_question_conversation'
        ? Promise.resolve(stored) : [failed, succeeded][attempt++].promise);
    await chat.mount(question('one'));
    const messages = element('question-chat-messages');
    const input = element('question-chat-input');
    const row = messages.children[0], bubble = row.children[1];
    const edits = () => messages.querySelectorAll('.question-edit-message');
    input.value = ' ';
    input.listeners.input();
    assert.ok(edits().every(button => button.disabled));
    input.value = '';
    input.listeners.input();
    assert.ok(edits().every(button => !button.disabled));
    edits()[0].listeners.click();
    assert.equal(input.value, '原问题');
    assert.equal(input.focused, true);
    assert.ok(edits().every(button => button.disabled));
    input.value = '';
    input.listeners.input();
    assert.ok(edits().every(button => !button.disabled));
    input.value = '彻底重写的问题';
    input.listeners.input();
    assert.equal(bubble.children[0].textContent, '原问题');
    assert.equal(messages.children.length, 4);
    const first = chat.send(question('one'));
    assert.equal(input.value, '');
    assert.equal(messages.children.length, 2);
    assert.equal(messages.children[0], row);
    assert.equal(row.children[1], bubble);
    assert.equal(bubble.children[0].textContent, '彻底重写的问题');
    await new Promise(resolve => setImmediate(resolve));
    const request = calls[1].args;
    assert.equal(request.action.kind, 'edit');
    assert.equal(request.action.position, 0);
    assert.equal(request.action.updated_at, stored.updated_at);
    progress({request_id: 'other', kind: 'text', value: '无关消息'});
    progress({request_id: request.requestId, kind: 'status', value: '正在查找教材索引…'});
    assert.match(element('question-chat-status').textContent, /查找教材索引/);
    progress({request_id: request.requestId, kind: 'model', value: 'deepseek-chat'});
    progress({request_id: request.requestId, kind: 'text', value: '逐步'});
    const pendingAnswer = messages.children[1];
    assert.equal(pendingAnswer.children[0].children[0].textContent, 'deepseek-chat');
    assert.equal(pendingAnswer.querySelector('.question-chat-text').textContent, '逐步');
    progress({request_id: request.requestId, kind: 'text', value: '生成'});
    assert.equal(pendingAnswer.querySelector('.question-chat-text').textContent, '逐步生成');
    failed.reject('模型不可用');
    await first;
    assert.equal(messages.children.length, 4);
    assert.equal(bubble.children[0].textContent, '原问题');
    assert.equal(input.value, '彻底重写的问题');
    const retry = chat.send(question('one'));
    assert.equal(input.value, '');
    input.value = '新草稿';
    input.listeners.input();
    succeeded.resolve({ ...stored, updated_at: 'revision-2', messages: [
        { role: 'user', content: '彻底重写的问题' }, { role: 'assistant', content: '新回答' },
    ] });
    await retry;
    assert.equal(messages.children.length, 2);
    assert.equal(messages.children[0].children[1], bubble);
    assert.equal(input.value, '新草稿');
    assert.equal(edits()[0].disabled, true);
    input.value = '';
    input.listeners.input();
    assert.equal(edits()[0].disabled, false);
});

test('重新生成时隐藏助手按钮，保留输入草稿和后续消息，复制写入剪贴板', async () => {
    const stored = { ...conversation('one'), messages: [
        { role: 'user', content: '原问题' }, { role: 'assistant', content: '原回答' },
        { role: 'user', content: '追问' }, { role: 'assistant', content: '追问回复' },
    ] };
    const pending = deferred();
    const { chat, element, calls, copied } = fixture(command => command === 'get_question_conversation'
        ? Promise.resolve(stored) : pending.promise);
    await chat.mount(question('one'));
    const messages = element('question-chat-messages');
    const [user, answer, followup] = messages.children;
    const input = element('question-chat-input');
    input.value = '未发送的问题';
    input.listeners.input();
    user.children[2].children[1].listeners.click();
    answer.children[2].children[1].listeners.click();
    assert.deepEqual(copied, ['原问题', '原回答']);
    answer.children[2].children[0].listeners.click();
    const assistantActions = () => messages.querySelectorAll('.from-assistant .question-message-actions');
    assert.ok(assistantActions().every(actions => actions.hidden));
    assert.equal(user.children[2].hidden, undefined);
    await new Promise(resolve => setImmediate(resolve));
    assert.equal(calls[1].args.action.kind, 'regenerate');
    assert.equal(calls[1].args.action.position, 1);
    pending.resolve({ ...stored, updated_at: 'revision-2', messages: [
        stored.messages[0], { role: 'assistant', content: '重新生成的回复' }, ...stored.messages.slice(2),
    ] });
    await new Promise(resolve => setImmediate(resolve));
    assert.ok(assistantActions().every(actions => !actions.hidden));
    assert.equal(messages.children[1], answer);
    assert.equal(answer.children[1].children[0].textContent, '重新生成的回复');
    assert.equal(messages.children[2], followup);
    assert.equal(input.value, '未发送的问题');
});

test('切题或删除后，迟到的回复不会出现在当前题目的会话里', async () => {
    const pending = deferred();
    const { chat, element, calls, progress } = fixture((command, args) => command === 'get_question_conversation'
        ? Promise.resolve(conversation(args.questionId)) : pending.promise);
    await chat.mount(question('one'));
    element('question-chat-input').value = 'question one';
    const sending = chat.send(question('one'));
    await chat.mount(question('two'));
    const request = calls.find(call => call.command === 'send_question_message');
    progress({ request_id: request.args.requestId, kind: 'text', value: '旧题的流式片段' });
    assert.equal(element('question-chat-messages').children.length, 0);
    pending.resolve({ ...conversation('one'), messages: [{ role: 'assistant', content: 'old answer' }] });
    await sending;
    assert.doesNotMatch(element('question-conversation').innerHTML, /question-system-prompt/);
    assert.equal(element('question-chat-messages').children.length, 0);
    chat.clear();
    assert.equal(chat.question, null);
});

test('发送失败保留草稿，中文输入法确认时不误发送', async () => {
    const { chat, element, submitted } = fixture((command, args) => command === 'get_question_conversation'
        ? Promise.resolve(conversation(args.questionId)) : Promise.reject('未配置解题模型'));
    await chat.mount(question('one'));
    const input = element('question-chat-input');
    input.value = '未发出的消息';
    await chat.send(question('one'));
    assert.equal(input.value, '未发出的消息');
    assert.match(element('question-chat-status').textContent, /未配置解题模型/);
    let prevented = false;
    input.listeners.keydown({ key: 'Enter', ctrlKey: true, metaKey: false, isComposing: true, preventDefault() { prevented = true; } });
    assert.equal(submitted(), 0);
    assert.equal(prevented, false);
    input.listeners.keydown({ key: 'Enter', shiftKey: true, isComposing: false, preventDefault() { throw new Error('换行不得发送'); } });
    input.listeners.keydown({ key: 'Enter', ctrlKey: false, metaKey: false, isComposing: false, preventDefault() {} });
    assert.equal(submitted(), 1);
});
