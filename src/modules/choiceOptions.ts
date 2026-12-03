const optionMarker = /(^|[\s：:；;。？！?!）)])(?:[（(]\s*([A-HＡ-Ｈ])\s*[）)]|([A-HＡ-Ｈ])[.．、)）])/gu;

export function layoutChoiceOptions(stem: HTMLElement) {
    const markers: Array<{ label: string; node: Text; offset: number; needsBreak: boolean; paragraph?: HTMLParagraphElement }> = [];
    for (const paragraph of stem.querySelectorAll('p')) {
        const runs: Array<{ node: Text; start: number }> = [];
        let value = '';
        const visit = (node: Node) => {
            if (node.nodeType === Node.TEXT_NODE) {
                const text = node as Text;
                runs.push({ node: text, start: value.length });
                // Markdown source newlines within a paragraph collapse to spaces.
                value += text.data.replace(/[\r\n]/g, ' ');
                return;
            }
            if (node instanceof Element && node.matches('br, pre, code, .katex')) {
                value += node.matches('br') ? '\n' : '…';
                return;
            }
            node.childNodes.forEach(visit);
        };
        visit(paragraph);
        for (const match of value.matchAll(optionMarker)) {
            const position = match.index! + match[1].length;
            const run = runs.find(({ node, start }) => position >= start && position < start + node.length);
            if (!run) continue;
            const before = value.slice(value.lastIndexOf('\n', position - 1) + 1, position);
            markers.push({
                label: (match[2] ?? match[3]).normalize('NFKC'),
                node: run.node,
                offset: position - run.start,
                needsBreak: before.trim().length > 0,
                paragraph: value.slice(0, position).trim() ? undefined : paragraph
            });
        }
    }

    const breaks: typeof markers = [];
    let sequence: typeof markers = [];
    const closeSequence = () => {
        if (sequence.length >= 2) breaks.push(...sequence);
        sequence = [];
    };
    for (const marker of markers) {
        if (marker.label === 'A') {
            closeSequence();
            sequence.push(marker);
        } else if (sequence.length && marker.label.charCodeAt(0) === 65 + sequence.length) {
            sequence.push(marker);
        }
    }
    closeSequence();
    // Work backwards so each recorded offset remains valid when splitting a text node.
    for (const marker of breaks.reverse()) {
        marker.paragraph?.classList.add('choice-options');
        if (marker.needsBreak) marker.node.splitText(marker.offset).before(document.createElement('br'));
    }
}
