import { convertFileSrc, invoke } from '@tauri-apps/api/tauri';

declare const pdfjsLib: any;

// PDF.js 的文档和 Worker 随文件复用；Canvas 渲染随页面取消。
export class PDFPreview {
    private fileId: string | null = null;
    private documentPromise: Promise<any> | null = null;
    private loadingTask: any = null;
    private renderTask: any = null;
    private rangeController: AbortController | null = null;
    private rangeFailure: Promise<never> | null = null;
    private documentRevision = 0;
    private revision = 0;

    markRegion(container: HTMLElement | null, region: [number, number, number, number]): boolean {
        const canvas = container?.querySelector<HTMLCanvasElement>('#pdf-canvas');
        const context = canvas?.getContext('2d');
        if (!container || !canvas || !context || !Array.isArray(region) || region.length !== 4) return false;
        const [left, top, right, bottom] = region;
        if (!region.every(value => Number.isFinite(value) && value >= 0 && value <= 1) || left >= right || top >= bottom) return false;
        const x = left * canvas.width, y = top * canvas.height;
        const width = (right - left) * canvas.width, height = (bottom - top) * canvas.height;
        context.save();
        context.fillStyle = 'rgba(255, 207, 65, 0.38)';
        context.strokeStyle = '#a56200';
        context.lineWidth = 2;
        context.fillRect(x, y, width, height);
        context.strokeRect(x, y, width, height);
        context.restore();
        const rect = canvas.getBoundingClientRect();
        container.scrollTop += rect.top - container.getBoundingClientRect().top
            + (top + bottom) / 2 * rect.height - container.clientHeight / 2;
        return true;
    }

    cancelRender() {
        this.revision++;
        this.renderTask?.cancel();
        this.renderTask = null;
    }

    async destroy() {
        this.cancelRender();
        this.documentRevision++;
        this.rangeController?.abort();
        this.rangeController = null;
        this.fileId = null;
        this.documentPromise = null;
        const task = this.loadingTask;
        this.loadingTask = null;
        if (task) await task.destroy();
    }

    async render(container: HTMLElement, fileId: string, size: number, pageNumber: number,
        onPagesLoaded: (totalPages: number) => void) {
        this.cancelRender();
        const revision = this.revision;
        try {
            if (this.fileId !== fileId) {
                const documentRevision = ++this.documentRevision;
                this.rangeController?.abort();
                const previousTask = this.loadingTask;
                this.loadingTask = null;
                this.fileId = fileId;
                this.documentPromise = (async () => {
                    if (previousTask) await previousTask.destroy();
                    const path = await invoke<string>('get_pdf_preview_path', { fileId });
                    if (this.documentRevision !== documentRevision) return null;
                    if (typeof pdfjsLib === 'undefined') throw new Error('PDF.js 库未加载');
                    const controller = new AbortController();
                    this.rangeController = controller;
                    let rejectRange: (error: unknown) => void;
                    const rangeFailure = new Promise<never>((_, reject) => { rejectRange = reject; });
                    this.rangeFailure = rangeFailure;
                    const range = new pdfjsLib.PDFDataRangeTransport(size, new Uint8Array(0));
                    // Tauri 1 的 asset 协议仅在 Range 请求中返回 Accept-Ranges，
                    // 因此显式使用范围传输，避免 PDF.js 首次请求退回整份下载。
                    range.requestDataRange = (begin: number, end: number) => {
                        void (async () => {
                            const data = new Uint8Array(end - begin);
                            // Tauri 1 单次范围响应最多 1000 KiB；PDF.js 可能合并多个分块。
                            const maxRangeSize = 1000 * 1024;
                            for (let offset = begin; offset < end; offset += maxRangeSize) {
                                const rangeEnd = Math.min(offset + maxRangeSize, end);
                                const response = await fetch(convertFileSrc(path), {
                                    headers: { Range: `bytes=${offset}-${rangeEnd - 1}` },
                                    signal: controller.signal
                                });
                                if (response.status !== 206) throw new Error(`读取 PDF 分块失败 (${response.status})`);
                                const chunk = new Uint8Array(await response.arrayBuffer());
                                if (chunk.length !== rangeEnd - offset) throw new Error('PDF 文件大小已变化，请重新导入');
                                data.set(chunk, offset - begin);
                            }
                            if (!controller.signal.aborted) range.onDataRange(begin, data);
                        })().catch(error => { if (!controller.signal.aborted) rejectRange(error); });
                    };
                    range.abort = () => controller.abort();
                    const task = pdfjsLib.getDocument({
                        range,
                        rangeChunkSize: 64 * 1024,
                        disableAutoFetch: true,
                        disableStream: true
                    });
                    this.loadingTask = task;
                    return Promise.race([task.promise, rangeFailure]);
                })();
            }

            const pdf = await this.documentPromise;
            if (revision !== this.revision || !pdf) return;
            onPagesLoaded(pdf.numPages);
            const page = await Promise.race([pdf.getPage(pageNumber), this.rangeFailure!]);
            if (revision !== this.revision) return;
            const viewport = page.getViewport({ scale: 1.5 });
            const canvas = document.createElement('canvas');
            canvas.id = 'pdf-canvas';
            canvas.width = viewport.width;
            canvas.height = viewport.height;
            const context = canvas.getContext('2d');
            if (!context) throw new Error('无法创建 PDF 画布');
            const wrapper = document.createElement('div');
            wrapper.className = 'pdf-container';
            wrapper.append(canvas);
            container.replaceChildren(wrapper);
            const task = page.render({ canvasContext: context, viewport });
            this.renderTask = task;
            await Promise.race([task.promise, this.rangeFailure!]);
            if (revision === this.revision) {
                this.renderTask = null;
                page.cleanup();
            }
        } catch (error) {
            // 被翻页、模式切换或文件切换取代的任务不再修改当前预览。
            if (revision !== this.revision) return;
            await this.destroy();
            throw error;
        }
    }
}
