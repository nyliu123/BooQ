let viewer: HTMLDialogElement | undefined;

function showFigure(image: HTMLImageElement) {
    if (!image.naturalWidth || !image.naturalHeight) return;
    if (!viewer) {
        viewer = document.createElement('dialog');
        viewer.className = 'figure-viewer';
        viewer.setAttribute('aria-label', '图片预览');
        viewer.setAttribute('closedby', 'any');
        viewer.innerHTML = '<img alt=""><form method="dialog"><button type="submit" aria-label="关闭图片预览" autofocus><i class="bi bi-x-lg" aria-hidden="true"></i></button></form>';
        const enlarged = viewer.querySelector('img')!;
        viewer.addEventListener('close', () => enlarged.removeAttribute('src'));
        document.body.append(viewer);
    }
    const enlarged = viewer.querySelector('img')!;
    enlarged.src = image.currentSrc || image.src;
    enlarged.alt = image.alt || '题目插图';
    viewer.style.setProperty('--figure-aspect-ratio', String(image.naturalWidth / image.naturalHeight));
    viewer.showModal();
}

export function enableFigurePreview(container: HTMLElement) {
    for (const image of container.querySelectorAll<HTMLImageElement>('img')) {
        if (image.closest('a, button')) continue;
        const trigger = document.createElement('button');
        trigger.type = 'button';
        trigger.className = 'figure-preview-trigger';
        const name = image.alt.trim() || '题目插图';
        trigger.setAttribute('aria-label', '放大' + name);
        trigger.title = '点击放大';
        for (const property of ['width', 'height', 'max-width', 'max-height']) image.style.removeProperty(property);
        trigger.addEventListener('click', () => showFigure(image));
        image.replaceWith(trigger);
        trigger.append(image);
    }
}
