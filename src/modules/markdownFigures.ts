import { convertFileSrc, invoke } from '@tauri-apps/api/tauri';

export function loadMarkdownFigures(container: HTMLElement, fileId: string, pageNumber: number) {
    for (const image of container.querySelectorAll?.<HTMLImageElement>('img[src^="images/"], img[src^="imgs/"]') ?? []) {
        const relative = image.getAttribute('src');
        if (!relative) continue;
        image.removeAttribute('src');
        image.loading = 'lazy';
        image.addEventListener('error', () => { image.alt = '图片加载失败'; }, { once: true });
        void Promise.resolve().then(() => invoke<string>('get_markdown_image_path', {
            fileId, pageNumber, relative: decodeURIComponent(relative)
        })).then(path => {
            if (image.isConnected) image.src = convertFileSrc(path);
        }).catch(() => {
            image.alt = '图片缓存不可用';
        });
    }
}
