import DOMPurify from 'dompurify';

interface ExerciseToken {
    type: string;
    raw: string;
    text: string;
    display?: boolean;
}

interface ExerciseExtension {
    name: string;
    level: 'block' | 'inline';
    start?: (source: string) => number | undefined;
    tokenizer: (source: string) => ExerciseToken | undefined;
    renderer: (token: ExerciseToken) => string;
}

interface ExerciseParser {
    parse(source: string, options: { breaks: boolean }): string;
}

let parser: ExerciseParser | undefined;
const displayMath = /^(?:\$\$([\s\S]+?)\$\$|\\\[([\s\S]+?)\\\])/;
const inlineMath = /^(?:\\\((.+?)\\\)|\$(?![\s$])((?:\\.|[^$\\\n])+?)\$(?![\d$]))/;

function mathToken(source: string, block: boolean): ExerciseToken | undefined {
    const display = displayMath.exec(source);
    if (display && (!block || /^(?:[ \t]*\n|[ \t]*$)/.test(source.slice(display[0].length)))) {
        return { type: block ? 'exerciseDisplayMath' : 'exerciseInlineMath', raw: display[0],
            text: display[1] ?? display[2], display: true };
    }
    if (block) return;
    const inline = inlineMath.exec(source);
    if (inline) return { type: 'exerciseInlineMath', raw: inline[0], text: inline[1] ?? inline[2] };
}

function escapeText(text: string) {
    return text.replace(/[&<>]/g, character => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[character]!);
}

function mathMarkup(token: ExerciseToken) {
    const tag = token.type === 'exerciseDisplayMath' ? 'div' : 'span';
    return '<' + tag + ' data-exercise-math="' + (token.display ? 'display' : 'inline') + '">' +
        escapeText(token.text) + '</' + tag + '>';
}

const extensions: ExerciseExtension[] = [
    {
        name: 'exerciseDisplayMath',
        level: 'block',
        start: source => source.match(/(?:^|\n)[ \t]{0,3}(?=\$\$|\\\[)/)?.index,
        tokenizer: source => mathToken(source, true),
        renderer: mathMarkup,
    },
    {
        name: 'exerciseInlineMath',
        level: 'inline',
        start: source => source.match(/\$|\\(?:\[|\()/)?.index,
        tokenizer: source => mathToken(source, false),
        renderer: mathMarkup,
    },
    {
        name: 'exerciseCitation',
        level: 'inline',
        start: source => source.match(/\[cite:/)?.index,
        tokenizer: source => {
            const citation = /^\[cite:(\d+)\]/.exec(source);
            if (citation) return { type: 'exerciseCitation', raw: citation[0], text: citation[1] };
        },
        renderer: token => '<span data-exercise-citation="' + token.text + '">' + token.raw + '</span>',
    },
];

export function renderExerciseMarkdown(target: HTMLElement, source: string, breaks = false) {
    if (typeof marked === 'undefined') {
        target.textContent = source;
        target.style.whiteSpace = 'pre-wrap';
        return;
    }
    const Marked = (marked as typeof marked & {
        Marked: new (options: { extensions: ExerciseExtension[] }) => ExerciseParser;
    }).Marked;
    parser ??= new Marked({ extensions });
    target.innerHTML = DOMPurify.sanitize(parser.parse(source, { breaks }), { USE_PROFILES: { html: true } });
    if (typeof katex === 'undefined') return;
    for (const formula of target.querySelectorAll<HTMLElement>('[data-exercise-math]')) {
        const tex = formula.textContent ?? '';
        const displayMode = formula.dataset.exerciseMath === 'display';
        katex.render(tex.replace(/(\d)[%％]/g, '$1\\%'), formula, { displayMode, throwOnError: false, trust: false });
    }
}
