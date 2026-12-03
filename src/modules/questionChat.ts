import { invoke } from '@tauri-apps/api/tauri';
import { writeText } from '@tauri-apps/api/clipboard';
import { listen } from '@tauri-apps/api/event';
import type { Question } from './questionManager';
import { renderTextbookCitations, type TextbookCitation } from './textbookCitations';
import { renderExerciseMarkdown } from './exerciseMarkdown';

const EDITING_STATUS = '重新发送会清除这条消息之后的对话。按 Esc 取消编辑。';

interface ToolCall {
    name: string;
    arguments: string;
    page: number | null;
    result: string;
}

interface ReplyDetails {
    model_id?: string;
    tool_calls: ToolCall[];
}

interface Conversation {
    question_id: string;
    file_id: string;
    updated_at: string;
    messages: Array<{ role: string; content: string }>;
    citations?: Record<number, TextbookCitation[]>;
    reply_details?: Record<number, ReplyDetails>;
}

interface MessageAction {
    kind: 'edit' | 'regenerate';
    position: number;
    updated_at: string;
}

interface Draft {
    text: string;
    edit?: MessageAction;
}

type ReplyProgress = { kind: 'model' | 'text' | 'status'; value: string } | { kind: 'reset' };

interface PendingReply {
    preview: Conversation;
    position: number;
    modelId?: string;
    status: string;
    renderQueued?: boolean;
}

function actionButton(label: string, icon: string, onClick: () => void) {
    const button = document.createElement('button');
    button.type = 'button';
    button.setAttribute('aria-label', label);
    button.title = label;
    const glyph = document.createElement('i');
    glyph.className = `bi bi-${icon}`;
    glyph.setAttribute('aria-hidden', 'true');
    button.append(glyph);
    button.addEventListener('click', onClick);
    return button;
}

function renderToolCalls(calls: ToolCall[]) {
    const details = document.createElement('details');
    details.className = 'question-tool-calls';
    const summary = document.createElement('summary');
    summary.textContent = `工具调用 · ${calls.length} 次`;
    const list = document.createElement('ol');
    for (const call of calls) {
        const item = document.createElement('li');
        const name = document.createElement('code');
        name.textContent = call.name || '未知工具';
        const result = document.createElement('div');
        result.textContent = call.page === null ? call.result : `PDF 第 ${call.page} 页 · ${call.result}`;
        const args = document.createElement('pre');
        args.textContent = call.arguments || '无参数';
        item.append(name, result, args);
        list.append(item);
    }
    details.append(summary, list);
    return details;
}

let modifierEnter = false;

function shortcutHint() {
    return modifierEnter ? 'Ctrl / ⌘ + Enter 发送' : 'Enter 发送 · Shift + Enter 换行';
}

export function configureChatShortcut(value: boolean) {
    modifierEnter = value;
    const hint = document.getElementById('question-chat-shortcut');
    if (hint) hint.textContent = shortcutHint();
}

export class QuestionChat {
    constructor(private openCitation: (fileId: string, citation: TextbookCitation) => void = () => {}) {}
    private question: Question | null = null;
    private conversation: Conversation | null = null;
    private revision = 0;
    private sending = new Map<string, PendingReply>();
    private drafts = new Map<string, Draft>();
    private streamListener?: Promise<void>;
    private streamHandlers = new Map<string, (progress: ReplyProgress) => void>();

    private key(question: Question) {
        return `${question.file_id}:${question.id}`;
    }

    private listenForReplies() {
        this.streamListener ??= listen<ReplyProgress & { request_id: string }>('question-reply-stream', ({ payload }) => {
            this.streamHandlers.get(payload.request_id)?.(payload);
        }).then(() => {}, error => {
            this.streamListener = undefined;
            throw error;
        });
        return this.streamListener;
    }

    clear() {
        this.revision++;
        this.question = null;
        this.conversation = null;
        this.drafts.clear();
    }

    async mount(question: Question) {
        this.question = question;
        this.conversation = null;
        const key = this.key(question);
        const revision = ++this.revision;
        const host = document.getElementById('question-conversation');
        if (!host) return;
        const composer = document.getElementById('question-composer');
        host.innerHTML = `
            <div id="question-chat-messages" class="question-chat-messages" role="log" aria-label="本题对话记录"></div>
            `;
        const inputMarkup = `
            <p id="question-chat-status" role="status">正在读取本题会话...</p>
            <form id="question-chat-form">
                <label class="visually-hidden" for="question-chat-input">向本题助手提问</label>
                <textarea id="question-chat-input" rows="2" maxlength="16000" required placeholder="输入对这道题的疑问" aria-describedby="question-chat-shortcut"></textarea>
                <div class="question-chat-actions"><small id="question-chat-shortcut">${shortcutHint()}</small><button type="submit" id="btn-send-question-message" class="btn btn-primary">发送</button></div>
            </form>`;
        if (composer) composer.innerHTML = inputMarkup;
        const input = document.getElementById('question-chat-input') as HTMLTextAreaElement | null;
        if (input) {
            input.value = this.drafts.get(key)?.text ?? '';
            input.addEventListener('input', () => {
                const edit = this.drafts.get(key)?.edit;
                if (input.value || edit) {
                    this.drafts.set(key, { text: input.value, edit });
                } else {
                    this.drafts.delete(key);
                }
                this.updateMessageActions();
            });
            input.addEventListener('keydown', event => {
                if (event.isComposing || event.keyCode === 229) return;
                if (event.key === 'Escape' && this.drafts.get(key)?.edit) {
                    event.preventDefault();
                    input.value = '';
                    this.drafts.delete(key);
                    this.updateMessageActions();
                    if (!this.sending.has(key)) this.setStatus('');
                    return;
                }
                if (event.key !== 'Enter' || event.shiftKey || event.altKey) return;
                if (modifierEnter === Boolean(event.ctrlKey || event.metaKey)) {
                    event.preventDefault();
                    (document.getElementById('question-chat-form') as HTMLFormElement | null)?.requestSubmit();
                }
            });
        }
        document.getElementById('question-chat-form')?.addEventListener('submit', event => {
            event.preventDefault();
            void this.send(question);
        });
        this.setSending(this.sending.has(key));
        try {
            const conversation = await invoke<Conversation>('get_question_conversation', { fileId: question.file_id, questionId: question.id });
            if (revision !== this.revision) return;
            const pending = this.sending.get(key);
            this.render(pending?.preview ?? conversation);
            this.setSending(Boolean(pending));
            this.setStatus(pending?.status ?? (this.drafts.get(key)?.edit ? EDITING_STATUS : ''));
        } catch (error) {
            if (revision === this.revision) this.setStatus(`读取会话失败：${String(error)}`, 'error');
        }
    }

    private async send(question: Question) {
        const input = document.getElementById('question-chat-input') as HTMLTextAreaElement | null;
        if (!input || !input.value.trim()) return;
        await this.generate(question, input.value, this.drafts.get(this.key(question))?.edit);
    }

    private async generate(question: Question, text: string, action?: MessageAction) {
        const key = this.key(question);
        const isCurrent = () => this.question !== null && this.key(this.question) === key;
        const previous = this.conversation;
        if (!isCurrent() || this.sending.has(key) || !previous) return;
        const regenerating = action?.kind === 'regenerate';
        if (action && previous.updated_at !== action.updated_at) {
            this.setStatus('会话已更新，请按 Esc 取消编辑，再选择消息。', 'error');
            return;
        }
        const changedFrom = action?.position ?? previous.messages.length;
        const requestId = crypto.randomUUID();
        const messages = regenerating ? previous.messages.slice() : [
            ...previous.messages.slice(0, changedFrom), { role: 'user', content: text.trim() },
        ];
        const position = regenerating ? changedFrom : messages.length;
        messages[position] = { role: 'assistant', content: '' };
        const pending = { preview: { ...previous, messages }, position, status: '正在等待模型回复…' };
        const input = document.getElementById('question-chat-input') as HTMLTextAreaElement | null;
        const submitted: Draft = { text, edit: action };
        if (!regenerating) {
            this.drafts.delete(key);
            if (input) input.value = '';
        }
        this.sending.set(key, pending);
        this.setSending(true);
        this.render(pending.preview, changedFrom, regenerating);
        this.setStatus(pending.status);
        this.streamHandlers.set(requestId, progress => this.onReplyProgress(pending, progress, isCurrent(), regenerating));
        try {
            await this.listenForReplies();
            const args = { fileId: question.file_id, questionId: question.id, text, requestId, ...(action && { action }) };
            const conversation = await invoke<Conversation>('send_question_message', args);
            this.reconcileDraft(key, pending.preview, conversation);
            if (!isCurrent()) return;
            this.revision++;
            this.render(conversation, position, regenerating);
            if (this.drafts.get(key)?.edit) this.setStatus(EDITING_STATUS);
            else this.setStatus('回复已保存。', 'success');
        } catch (error) {
            this.reconcileDraft(key, pending.preview, previous);
            const restoreDraft = !regenerating && !this.drafts.get(key)?.text;
            if (restoreDraft) this.drafts.set(key, submitted);
            if (!isCurrent()) return;
            this.revision++;
            this.render(previous, changedFrom, regenerating);
            const currentInput = document.getElementById('question-chat-input') as HTMLTextAreaElement | null;
            if (restoreDraft && currentInput) currentInput.value = submitted.text;
            const message = regenerating ? '重新生成失败' : '发送失败';
            this.setStatus(`${message}：${String(error)}${restoreDraft ? '。已恢复输入内容。' : ''}`, 'error');
        } finally {
            this.sending.delete(key);
            this.streamHandlers.delete(requestId);
            if (isCurrent()) this.setSending(false);
        }
    }

    private reconcileDraft(key: string, before: Conversation, after: Conversation) {
        const draft = this.drafts.get(key);
        const edit = draft?.edit;
        if (!draft || !edit || edit.updated_at !== before.updated_at) return;
        const message = after.messages[edit.position];
        if (message?.role === 'user' && message.content === before.messages[edit.position]?.content) {
            edit.updated_at = after.updated_at;
        } else {
            delete draft.edit;
        }
    }

    private onReplyProgress(pending: PendingReply, progress: ReplyProgress, visible: boolean, regenerating: boolean) {
        const message = pending.preview.messages[pending.position];
        if (progress.kind === 'model') {
            pending.modelId = progress.value;
            if (visible && this.conversation === pending.preview) this.render(pending.preview, pending.position, true);
            return;
        }
        if (progress.kind === 'status') {
            pending.status = progress.value;
            if (visible) this.setStatus(progress.value);
            return;
        }
        message.content = progress.kind === 'reset' ? '' : message.content + progress.value;
        if (progress.kind === 'text' && pending.status !== '正在生成回复…') {
            pending.status = '正在生成回复…';
            if (visible) this.setStatus(pending.status);
        }
        if (!visible || this.conversation !== pending.preview || pending.renderQueued) return;
        pending.renderQueued = true;
        requestAnimationFrame(() => {
            pending.renderQueued = false;
            if (this.conversation !== pending.preview) return;
            const messages = document.getElementById('question-chat-messages');
            const reading = messages?.closest('.question-reading');
            const follow = reading && reading.scrollHeight - reading.clientHeight - reading.scrollTop < 48;
            const content = messages?.children[pending.position]?.querySelector<HTMLElement>('.question-chat-text');
            if (content) this.renderMessageText(content, message.content || '…', pending.preview.file_id, []);
            if (reading && follow && !regenerating) reading.scrollTop = reading.scrollHeight;
        });
    }

    private renderMessageText(target: HTMLElement, text: string, fileId: string, citations?: TextbookCitation[]) {
        renderExerciseMarkdown(target, text, true);
        if (citations) renderTextbookCitations(target, citations, citation => this.openCitation(fileId, citation));
    }

    private setSending(sending: boolean) {
        const button = document.getElementById('btn-send-question-message') as HTMLButtonElement | null;
        if (button) { button.disabled = sending || !this.conversation; button.textContent = sending ? '正在回复...' : '发送'; }
        this.updateMessageActions();
    }

    private updateMessageActions() {
        const messages = document.getElementById('question-chat-messages');
        const input = document.getElementById('question-chat-input') as HTMLTextAreaElement | null;
        const sending = this.question !== null && this.sending.has(this.key(this.question));
        messages?.querySelectorAll<HTMLButtonElement>('.question-edit-message').forEach(button => {
            button.disabled = !input || input.value !== '';
        });
        messages?.querySelectorAll<HTMLElement>('.from-assistant .question-message-actions').forEach(actions => {
            actions.hidden = sending;
        });
    }

    private editMessage(question: Question, action: MessageAction, text: string) {
        const input = document.getElementById('question-chat-input') as HTMLTextAreaElement | null;
        if (!input || input.value !== '') return;
        const key = this.key(question);
        input.value = text;
        this.drafts.set(key, { text, edit: action });
        this.updateMessageActions();
        if (!this.sending.has(key)) this.setStatus(EDITING_STATUS);
        input.focus();
    }

    private async copyMessage(conversation: Conversation, text: string) {
        const key = `${conversation.file_id}:${conversation.question_id}`;
        try {
            await writeText(text);
            if (this.question && this.key(this.question) === key && !this.sending.has(key)) this.setStatus('已复制消息。', 'success');
        } catch (error) {
            if (this.question && this.key(this.question) === key) this.setStatus(`复制失败：${String(error)}`, 'error');
        }
    }

    private setStatus(message: string, tone = 'system') {
        const status = document.getElementById('question-chat-status');
        if (status) { status.textContent = message; status.setAttribute?.('data-tone', tone); }
    }

    private render(conversation: Conversation, changedFrom?: number, replaceOne = false) {
        const messages = document.getElementById('question-chat-messages');
        const question = this.question;
        if (!messages || !question) return;
        this.conversation = conversation;
        const rows = Array.from(messages.children) as HTMLElement[];
        const start = Math.min(changedFrom ?? 0, rows.length);
        const reusedRow = changedFrom === start && start < conversation.messages.length ? rows[start] : undefined;
        const replaceInPlace = replaceOne && reusedRow && rows.length === conversation.messages.length;
        const end = replaceInPlace ? start + 1 : conversation.messages.length;
        if (!replaceInPlace) {
            for (const row of rows.slice(start + (reusedRow ? 1 : 0))) row.remove();
        }
        for (let position = start; position < end; position++) {
            const message = conversation.messages[position];
            const isUser = message.role === 'user';
            const pending = this.sending.get(this.key(question));
            const streaming = pending?.preview === conversation && pending.position === position;
            const details = isUser || streaming ? undefined : conversation.reply_details?.[position];
            const existing = position === start ? reusedRow : undefined;
            const row = existing ?? document.createElement('div');
            row.className = `question-chat-message ${isUser ? 'from-user' : 'from-assistant'}`;
            const author = document.createElement('div');
            author.className = 'question-chat-author';
            const avatar = document.createElement('span');
            avatar.className = 'question-chat-avatar';
            const glyph = document.createElement('i');
            glyph.className = isUser ? 'bi bi-person-fill' : 'bi bi-robot';
            glyph.setAttribute('aria-hidden', 'true');
            avatar.append(glyph);
            const name = isUser ? '我' : streaming ? pending.modelId : details?.model_id;
            if (name) {
                const label = document.createElement('strong');
                label.textContent = name;
                author.append(label);
            } else {
                avatar.setAttribute('role', 'img');
                avatar.setAttribute('aria-label', 'AI');
            }
            author.append(avatar);
            const bubble = row.querySelector<HTMLElement>('.question-chat-bubble') ?? document.createElement('div');
            bubble.className = 'question-chat-bubble';
            bubble.replaceChildren();
            if (details) {
                if (details.tool_calls.length) {
                    bubble.append(renderToolCalls(details.tool_calls));
                } else {
                    const note = document.createElement('p');
                    note.className = 'question-tool-note';
                    note.textContent = '本轮未调用工具';
                    bubble.append(note);
                }
            }
            const content = document.createElement('div');
            content.className = 'question-chat-text markdown-body';
            const citations = conversation.citations?.[position] ?? [];
            if (streaming) {
                content.setAttribute('aria-live', 'off');
            }
            this.renderMessageText(content, streaming ? message.content || '…' : message.content,
                conversation.file_id, isUser ? undefined : streaming ? [] : citations);
            bubble.append(content);
            const actions = document.createElement('div');
            actions.className = 'question-message-actions';
            const action = () => ({ position, updated_at: this.conversation?.updated_at ?? conversation.updated_at });
            const primary = isUser
                ? actionButton('编辑', 'pencil', () => this.editMessage(question, { ...action(), kind: 'edit' }, message.content))
                : actionButton('重新生成', 'arrow-clockwise', () => { void this.generate(question, '', { ...action(), kind: 'regenerate' }); });
            if (isUser) primary.className = 'question-edit-message';
            const copy = actionButton('复制', 'copy', () => {
                const text = isUser ? message.content : message.content.replace(/\[cite:(\d+)\]/g, (_, id: string) => {
                    const citation = citations.find(item => item.id === Number(id));
                    return citation ? `（教材第 ${citation.page} 页）` : '';
                });
                void this.copyMessage(conversation, text);
            });
            actions.append(primary, copy);
            row.replaceChildren(author, bubble, actions);
            if (!existing) messages.append(row);
        }
        this.updateMessageActions();
        const reading = messages.closest?.('.question-reading');
        if (reading && !replaceInPlace && conversation.messages.length) reading.scrollTop = reading.scrollHeight;
    }
}
