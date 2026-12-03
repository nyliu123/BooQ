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

function fixture() {
    const state = { opens: 0, destroys: 0, requests: [], renders: [], invocations: [] };
    const container = { children: [], replaceChildren(child) { this.children = [child]; } };
    const context = {
        exports: {}, AbortController, Uint8Array, Promise,
        document: { createElement: () => ({ append() {}, getContext: () => ({}) }) },
        require: () => ({
            convertFileSrc: path => `asset://${path}`,
            invoke: async (command, args) => {
                state.invocations.push({ command, args });
                return state.path ? state.path.promise : args.fileId;
            }
        }),
        fetch: async (url, options) => {
            state.requests.push({ url, ...options });
            const [, begin, end] = /bytes=(\d+)-(\d+)/.exec(options.headers.Range);
            return { status: state.status ?? 206, arrayBuffer: async () => new ArrayBuffer(Number(end) - Number(begin) + 1) };
        },
        pdfjsLib: {
            PDFDataRangeTransport: class {
                constructor(length) { this.length = length; }
                onDataRange(begin, data) { state.delivered = { begin, data }; state.rangeReady?.resolve(); }
            },
            getDocument(options) {
                state.opens++;
                state.options = options;
                const pdf = {
                    numPages: 365,
                    getPage: async pageNumber => {
                        if (state.pageWait) return state.pageWait.promise;
                        return {
                            getViewport: () => ({ width: 600, height: 800 }),
                            cleanup() {},
                            render() {
                                const pending = deferred();
                                const task = { promise: state.holdRender ? pending.promise : Promise.resolve(),
                                    cancel: () => { task.cancelled = true; pending.reject(new Error('cancelled')); } };
                                state.renders.push({ pageNumber, task });
                                return task;
                            }
                        };
                    }
                };
                return { promise: Promise.resolve(pdf), destroy: async () => { state.destroys++; options.range.abort(); } };
            }
        }
    };
    const source = fs.readFileSync(require.resolve('../src/modules/pdfPreview.ts'), 'utf8');
    const compiled = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2020 } });
    vm.runInNewContext(compiled.outputText, context);
    return { preview: new context.exports.PDFPreview(), container, state };
}

test('翻页复用文档，只通过 IPC 获取路径，关闭时释放 Worker', async () => {
    const { preview, container, state } = fixture();
    await preview.render(container, 'file-a', 174000000, 1, () => {});
    await preview.render(container, 'file-a', 174000000, 180, () => {});
    assert.equal(state.opens, 1);
    assert.equal(state.invocations.length, 1);
    assert.equal(state.invocations[0].command, 'get_pdf_preview_path');
    assert.equal(state.options.disableAutoFetch, true);
    assert.deepEqual(state.renders.map(item => item.pageNumber), [1, 180]);
    await preview.destroy();
    assert.equal(state.destroys, 1);
});

test('大范围请求分割为 Tauri 支持的大小，切换文件中止旧请求', async () => {
    const { preview, container, state } = fixture();
    await preview.render(container, 'file-a', 4000000, 1, () => {});
    state.rangeReady = deferred();
    state.options.range.requestDataRange(0, 2500000);
    await state.rangeReady.promise;
    assert.equal(state.requests.length, 3);
    assert.equal(state.delivered.data.length, 2500000);
    for (const request of state.requests) {
        const [, begin, end] = /bytes=(\d+)-(\d+)/.exec(request.headers.Range);
        assert.ok(Number(end) - Number(begin) + 1 <= 1024000);
    }
    await preview.render(container, 'file-b', 4000000, 1, () => {});
    assert.ok(state.requests.every(request => request.signal.aborted));
    assert.equal(state.destroys, 1);
    await preview.destroy();
});

test('取消未完成的 Canvas 渲染不会覆盖后来的页面', async () => {
    const { preview, container, state } = fixture();
    state.holdRender = true;
    const first = preview.render(container, 'file-a', 100000, 1, () => {});
    await new Promise(resolve => setImmediate(resolve));
    state.holdRender = false;
    await preview.render(container, 'file-a', 100000, 2, () => {});
    await first;
    assert.equal(state.renders[0].task.cancelled, true);
    assert.equal(state.renders.at(-1).pageNumber, 2);
    await preview.destroy();
});

test('文件路径加载期间退出，迟到的结果不会创建 PDF Worker', async () => {
    const { preview, container, state } = fixture();
    state.path = deferred();
    const render = preview.render(container, 'file-a', 100000, 1, () => {});
    await preview.destroy();
    state.path.resolve('file-a');
    await render;
    assert.equal(state.opens, 0);
    assert.equal(container.children.length, 0);
});

test('读取页面期间分块失败会报错并释放资源，而非永久加载', async () => {
    const { preview, container, state } = fixture();
    state.pageWait = deferred();
    const render = preview.render(container, 'file-a', 100000, 1, () => {});
    await new Promise(resolve => setImmediate(resolve));
    state.status = 403;
    state.options.range.requestDataRange(0, 65536);
    await assert.rejects(render, /403/);
    assert.equal(state.destroys, 1);
});
