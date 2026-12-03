export interface TextbookCitation {
    id: number;
    page: number;
    quote: string;
    region?: [number, number, number, number] | null;
}

export function renderTextbookCitations(
    target: HTMLElement,
    citations: TextbookCitation[],
    open: (citation: TextbookCitation) => void,
) {
    const byId = new Map(citations.map(citation => [citation.id, citation]));
    for (const marker of target.querySelectorAll<HTMLElement>('[data-exercise-citation]')) {
        const citation = byId.get(Number(marker.dataset.exerciseCitation));
        if (citation) marker.replaceWith(citationBadge(citation, open));
        else marker.remove();
    }
}

function citationBadge(citation: TextbookCitation, open: (citation: TextbookCitation) => void) {
    const wrapper = document.createElement('span');
    wrapper.className = 'textbook-citation';
    const badge = document.createElement('button');
    badge.type = 'button';
    badge.className = 'citation-badge';
    badge.textContent = `教材 · 第 ${citation.page} 页`;
    badge.setAttribute('aria-expanded', 'false');
    badge.setAttribute('aria-label', `打开教材 PDF 第 ${citation.page} 页的引用`);
    const card = document.createElement('button');
    card.type = 'button';
    card.className = 'citation-card';
    card.hidden = true;
    const title = document.createElement('strong');
    title.textContent = `教材 · PDF 第 ${citation.page} 页`;
    const quote = document.createElement('span');
    quote.textContent = citation.quote;
    const action = document.createElement('small');
    action.textContent = citation.region ? '跳转到插图或原文区域 →' : '跳转到原文 →';
    card.append(title, quote, action);
    wrapper.append(badge, card);

    let hideTimer: number | undefined;
    const close = () => {
        window.clearTimeout(hideTimer);
        card.hidden = true;
        badge.setAttribute('aria-expanded', 'false');
    };
    const show = () => {
        window.clearTimeout(hideTimer);
        if (!card.hidden) return;
        card.hidden = false;
        badge.setAttribute('aria-expanded', 'true');
        const rect = badge.getBoundingClientRect();
        const gap = 6;
        const width = card.offsetWidth;
        const height = card.offsetHeight;
        card.style.left = `${Math.max(8, Math.min(rect.left, window.innerWidth - width - 8))}px`;
        const top = rect.bottom + gap + height <= window.innerHeight
            ? rect.bottom + gap : Math.max(8, rect.top - gap - height);
        card.style.top = `${top}px`;
    };
    const scheduleClose = () => {
        window.clearTimeout(hideTimer);
        hideTimer = window.setTimeout(() => {
            if (!wrapper.matches(':hover') && !wrapper.contains(document.activeElement)) close();
        }, 140);
    };
    wrapper.addEventListener('pointerenter', show);
    wrapper.addEventListener('pointerleave', scheduleClose);
    wrapper.addEventListener('focusin', show);
    wrapper.addEventListener('focusout', scheduleClose);
    wrapper.addEventListener('keydown', event => {
        if (event.key === 'Escape') { badge.focus(); close(); event.stopPropagation(); }
    });
    const jump = () => { close(); open(citation); };
    badge.addEventListener('click', jump);
    card.addEventListener('click', jump);
    return wrapper;
}

export function highlightQuote(root: HTMLElement, quote: string): boolean {
    const expected = quote.replace(/\s/g, '');
    if (!expected) return false;
    const positions: Array<{ node: Text; offset: number }> = [];
    const characters: string[] = [];
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text | null) {
        for (let offset = 0; offset < node.length; offset++) {
            const character = node.data.charAt(offset);
            if (/\s/.test(character)) continue;
            characters.push(character);
            positions.push({ node, offset });
        }
    }
    const start = characters.join('').indexOf(expected);
    if (start < 0) return false;
    let firstMark: HTMLElement | undefined;
    for (let end = start + expected.length - 1; end >= start;) {
        const last = positions[end];
        let first = end;
        while (first > start && positions[first - 1].node === last.node) first--;
        const from = positions[first].offset;
        const match = last.node.splitText(from);
        match.splitText(last.offset + 1 - from);
        const mark = document.createElement('mark');
        mark.className = 'citation-highlight';
        match.replaceWith(mark);
        mark.append(match);
        firstMark = mark;
        end = first - 1;
    }
    firstMark?.scrollIntoView({ block: 'center' });
    return true;
}
