import { invoke } from '@tauri-apps/api/tauri';
import type { FileInfo } from './fileManager';

interface DirectoryEntry { title: string; kind?: string; level: number; printed_page: number | null; pdf_page: number | null; discover?: boolean; }
interface BookJobStatus {
    running: boolean; stage: string; directory_ready: boolean; questions_revision: number; message: string;
    exercise_page?: number | null;
    resolved_exercise_page?: number | null;
}
interface DirectoryIndex {
    status: string; message: string; source: string; total_pages: number;
    toc_pages: number[]; page_offset: number | null; entries: DirectoryEntry[];
}

export class DirectoryManager {
    private file: FileInfo | null = null;
    private revision = 0;
    private index: DirectoryIndex | null = null;
    private timer: number | null = null;
    private questionsRevision = 0;
    private busy = false;
    private requestedExercisePage: number | null = null;
    private exerciseButtons: HTMLButtonElement[] = [];

    constructor(private goToPage: (page: number) => Promise<void>, private questionsChanged: (fileId: string, exercisePage?: number) => Promise<void> = async () => {}) {}

    init() {
        window.addEventListener('beforeunload', () => this.clearFile());
        for (const id of ['btn-stop-book-processing', 'btn-stop-exercise-processing']) {
            document.getElementById(id)?.addEventListener('click', () => {
                const file = this.file;
                if (!file) return;
                void invoke('stop_book_processing', { fileId: file.id }).catch(error => {
                    if (this.file === file) this.setMessage(String(error));
                });
            });
        }
        document.getElementById('btn-rebuild-directory')?.addEventListener('click', () => {
            if (this.file) void this.loadFile(this.file, true);
        });
        document.getElementById('directory-heading')?.addEventListener('click', event => {
            const body = document.getElementById('directory-body');
            if (!body) return;
            body.hidden = !body.hidden;
            (event.currentTarget as HTMLButtonElement).setAttribute('aria-expanded', String(!body.hidden));
        });
        document.getElementById('btn-open-directory-offset')?.addEventListener('click', () => {
            if (!this.canCalibrate() || this.busy) return;
            const error = document.getElementById('directory-offset-error');
            if (error) error.textContent = '';
            const input = document.getElementById('directory-offset') as HTMLInputElement | null;
            if (input) input.value = String(this.index?.page_offset ?? 0);
            (document.getElementById('directory-offset-dialog') as HTMLDialogElement | null)?.showModal();
        });
        document.getElementById('btn-cancel-directory-offset')?.addEventListener('click', () => this.closeOffsetDialog());
        document.getElementById('directory-offset-form')?.addEventListener('submit', event => {
            event.preventDefault();
            void this.saveOffset();
        });
        document.getElementById('directory-manual-form')?.addEventListener('submit', event => {
            event.preventDefault();
            const input = document.getElementById('directory-start-page') as HTMLInputElement | null;
            if (!this.file || !input?.reportValidity() || this.busy) return;
            void this.loadFile(this.file, true, Number(input.value));
        });
        document.getElementById('btn-dismiss-directory-recovery')?.addEventListener('click', () => this.showRecovery(false));
    }

    clearFile() {
        if (this.timer !== null) window.clearTimeout(this.timer);
        this.timer = null;
        this.questionsRevision = 0;
        this.busy = false;
        this.requestedExercisePage = null;
        this.exerciseButtons = [];
        this.revision++;
        this.file = null;
        this.index = null;
        const panel = document.getElementById('book-directory');
        if (panel) panel.hidden = true;
        document.getElementById('directory-entries')?.replaceChildren();
        document.getElementById('exercise-directory-entries')?.replaceChildren();
        const exercises = document.getElementById('exercise-directory') as HTMLDetailsElement | null;
        if (exercises) { exercises.hidden = true; exercises.open = false; }
        this.closeOffsetDialog();
        this.setBusy(false);
        this.showRecovery(false);
        const stop = document.getElementById('btn-stop-book-processing');
        if (stop) stop.hidden = true;
        const stopExercise = document.getElementById('btn-stop-exercise-processing');
        if (stopExercise) stopExercise.hidden = true;
    }

    async loadFile(file: FileInfo, rebuild = false, startPage?: number) {
        this.clearFile();
        if (file.file_type !== 'pdf') return;
        this.file = file;
        const revision = this.revision;
        const panel = document.getElementById('book-directory');
        if (panel) panel.hidden = false;
        const exercises = document.getElementById('exercise-directory');
        if (exercises) exercises.hidden = false;
        this.setBusy(true);
        this.setMessage('正在自动查找目录并建立章节索引，不影响阅读...');
        try {
            const job = await invoke<BookJobStatus>('start_book_processing', { fileId: file.id, rebuild, startPage });
            if (revision !== this.revision) return;
            await this.updateJob(job, revision);
        } catch (error) {
            if (revision !== this.revision) return;
            this.setMessage(`目录识别失败：${String(error)}。可点击重新识别。`);
            this.showRecovery(true);
            this.setBusy(false);
        }
    }

    private async updateJob(job: BookJobStatus, revision: number) {
        if (!this.file || revision !== this.revision) return;
        const fileId = this.file.id;
        if (job.directory_ready && !this.index) {
            const index = await invoke<DirectoryIndex>('get_directory_index', { fileId });
            if (revision !== this.revision) return;
            this.index = index;
            this.render();
        }
        if (job.questions_revision > this.questionsRevision) {
            this.questionsRevision = job.questions_revision;
            const page = this.requestedExercisePage === job.exercise_page
                ? job.resolved_exercise_page ?? this.requestedExercisePage ?? undefined : undefined;
            await this.questionsChanged(fileId, page);
            if (revision !== this.revision) return;
        }
        this.setBusy(job.running);
        this.setMessage(job.stage === 'completed' && !job.running ? '' : job.message);
        if (!job.running && job.exercise_page == null) this.showRecovery(job.stage === 'not_found' || job.stage === 'error' || job.stage === 'cancelled');
        if (!job.running) this.requestedExercisePage = null;
        const stop = document.getElementById('btn-stop-book-processing');
        if (stop) stop.hidden = !job.running || job.exercise_page != null;
        const stopExercise = document.getElementById('btn-stop-exercise-processing');
        if (stopExercise) stopExercise.hidden = !job.running || job.exercise_page == null;
        if (job.running) {
            this.timer = window.setTimeout(() => { void this.poll(revision); }, 1200);
        }
    }

    private async poll(revision: number) {
        this.timer = null;
        if (!this.file || revision !== this.revision) return;
        try {
            const job = await invoke<BookJobStatus>('get_book_processing_status', { fileId: this.file.id });
            if (revision !== this.revision) return;
            await this.updateJob(job, revision);
        } catch (error) {
            if (revision === this.revision) { this.setBusy(false); this.setMessage(`读取自动识别进度失败：${String(error)}`); }
        }
    }

    private async saveOffset() {
        const file = this.file;
        const input = document.getElementById('directory-offset') as HTMLInputElement | null;
        if (!file || !input || !input.reportValidity()) return;
        const revision = this.revision;
        this.setBusy(true);
        try {
            const index = await invoke<DirectoryIndex>('set_directory_offset', { fileId: file.id, offset: Number(input.value) });
            if (revision !== this.revision) return;
            this.index = index;
            this.render();
            this.closeOffsetDialog();
            const job = await invoke<BookJobStatus>('get_book_processing_status', { fileId: file.id });
            if (revision === this.revision) await this.updateJob(job, revision);
        } catch (error) {
            if (revision === this.revision) {
                const message = document.getElementById('directory-offset-error');
                if (message) message.textContent = `校正未保存：${String(error)}`;
            }
        } finally {
            if (revision === this.revision && this.timer === null) this.setBusy(false);
        }
    }

    private closeOffsetDialog() {
        const dialog = document.getElementById('directory-offset-dialog') as HTMLDialogElement | null;
        if (dialog?.open) dialog.close();
    }

    private canCalibrate() {
        return Boolean(this.index && this.index.source !== 'bookmarks' && this.index.entries.length);
    }

    private async openExercises(entry: DirectoryEntry) {
        if (!this.file || !entry.pdf_page || this.busy) return;
        const file = this.file;
        if (this.timer !== null) window.clearTimeout(this.timer);
        this.timer = null;
        const revision = ++this.revision;
        this.requestedExercisePage = entry.pdf_page;
        this.setBusy(true);
        this.setMessage('正在打开本节习题，首次识别后将自动缓存...');
        try {
            const job = await invoke<BookJobStatus>('start_exercise_processing', { fileId: file.id, pageNumber: entry.pdf_page, discover: entry.discover || undefined });
            if (revision !== this.revision) return;
            // 每个任务的修订号独立计数，缓存命中也会刷新并定位本节首题。
            this.questionsRevision = 0;
            await this.updateJob(job, revision);
        } catch (error) {
            if (revision !== this.revision) return;
            this.requestedExercisePage = null;
            this.setBusy(false);
            this.setMessage(`本节习题打开失败：${String(error)}。可再次点击重试。`);
        }
    }

    private showRecovery(visible: boolean) {
        const form = document.getElementById('directory-manual-form');
        if (form) form.hidden = !visible;
        const input = document.getElementById('directory-start-page') as HTMLInputElement | null;
        if (input && this.file) input.max = String(this.file.total_pages);
    }

    private setMessage(message: string) {
        const status = document.getElementById('directory-status');
        if (status) status.textContent = message;
        const exercises = document.getElementById('exercise-directory-status');
        if (exercises) exercises.textContent = message;
    }

    private setBusy(busy: boolean) {
        this.busy = busy;
        for (const button of this.exerciseButtons) button.disabled = busy;
        for (const id of ['btn-rebuild-directory', 'btn-save-directory-offset', 'btn-use-directory-page']) {
            const button = document.getElementById(id) as HTMLButtonElement | null;
            if (button) button.disabled = busy;
        }
        const calibrate = document.getElementById('btn-open-directory-offset') as HTMLButtonElement | null;
        if (calibrate) calibrate.disabled = busy || !this.canCalibrate();
        document.getElementById('directory-status')?.setAttribute('aria-busy', String(busy));
        document.getElementById('exercise-directory-status')?.setAttribute('aria-busy', String(busy));
    }

    private render() {
        const index = this.index;
        if (!index) return;
        this.setMessage(index.status === 'ready' ? '' : index.message);
        const calibrate = document.getElementById('btn-open-directory-offset') as HTMLButtonElement | null;
        if (calibrate) calibrate.disabled = this.busy || !this.canCalibrate();
        const input = document.getElementById('directory-offset') as HTMLInputElement | null;
        if (input) {
            input.value = String(index.page_offset ?? 0);
            input.min = String(-index.total_pages);
            input.max = String(index.total_pages);
        }
        const list = document.getElementById('directory-entries');
        if (!list) return;
        list.replaceChildren();
        const exerciseList = document.getElementById('exercise-directory-entries');
        exerciseList?.replaceChildren();
        const exercisePanel = document.getElementById('exercise-directory');
        if (exercisePanel) exercisePanel.hidden = false;
        this.exerciseButtons = [];
        const entries: DirectoryEntry[] = index.entries.length ? index.entries : index.toc_pages.slice(0, 1).map(page => ({
            title: '查看目录页', level: 1, printed_page: null, pdf_page: page
        }));
        const listedChapters = new Set<DirectoryEntry>();
        let currentChapter: DirectoryEntry | undefined;
        for (const entry of entries) {
            if (entry.kind === 'chapter' && entry.level === 1) currentChapter = entry;
            if (entry.kind === 'exercise' && currentChapter) listedChapters.add(currentChapter);
        }
        const withFallback = entries.flatMap(entry => entry.kind === 'chapter' && entry.level === 1 && !listedChapters.has(entry)
            ? [entry, { ...entry, kind: 'exercise', discover: true }] : [entry]);
        let chapter = '';
        const exerciseOrdinals = new Map<string, number>();
        for (const entry of withFallback) {
            if (entry.kind === 'chapter' && entry.level === 1) chapter = entry.title;
            const exercise = entry.kind === 'exercise';
            const item = document.createElement('li');
            const button = document.createElement('button');
            button.type = 'button';
            button.className = 'directory-entry';
            button.style.setProperty('--directory-level', String(Math.min(entry.level, 4)));
            const ordinal = exercise ? (exerciseOrdinals.get(chapter) ?? 0) + 1 : 0;
            if (exercise) exerciseOrdinals.set(chapter, ordinal);
            button.textContent = exercise && chapter ? `${chapter}${ordinal > 1 ? `（${ordinal}）` : ''}` : entry.title;
            button.disabled = entry.pdf_page === null;
            if (entry.kind === 'exercise' && entry.pdf_page !== null) {
                button.title = entry.discover ? '目录未列出习题，点击在章末查找' : '打开本章习题';
                button.disabled = this.busy;
                this.exerciseButtons.push(button);
            }
            const file = this.file;
            button.addEventListener('click', () => {
                if (this.file !== file || !entry.pdf_page) return;
                if (entry.kind === 'exercise') { void this.openExercises(entry); return; }
                this.requestedExercisePage = null;
                void this.goToPage(entry.pdf_page).catch(error => {
                    if (this.file === file) this.setMessage(`跳转失败：${String(error)}`);
                });
            });
            item.append(button);
            (exercise ? exerciseList : list)?.append(item);
        }
    }
}
