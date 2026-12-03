import { invoke } from '@tauri-apps/api/tauri';
import { getFileManager, getPreviewManager } from '../main';

interface LocalOcrStatus {
    installed: boolean; enabled: boolean; running: boolean; directory: string; model: string; gpu: string;
    progress: { deploying: boolean; stage: string; message: string; logs: string[]; completed: number | null; total: number | null };
}

export class LocalOcrManager {
    private timer: number | null = null;
    private visible = false;
    private revision = 0;
    private busy = false;
    private error = '';
    private lastStatus: LocalOcrStatus | null = null;
    private testFileId: string | null = null;

    constructor(private configChanged: () => Promise<void>) {}

    init() {
        document.getElementById('btn-deploy-local-ocr')?.addEventListener('click', () => void this.action('deploy_local_ocr'));
        document.getElementById('btn-cancel-local-ocr')?.addEventListener('click', () => void this.action('cancel_local_ocr_deploy'));
        document.getElementById('btn-stop-local-ocr')?.addEventListener('click', () => void this.action('stop_local_ocr'));
        document.getElementById('btn-check-local-ocr')?.addEventListener('click', () => void this.refresh());
        document.getElementById('toggle-local-ocr')?.addEventListener('change', event => {
            void this.action('enable_local_ocr', { enabled: (event.target as HTMLInputElement).checked });
        });
        document.getElementById('btn-test-local-ocr')?.addEventListener('click', () => void this.testCurrentPage());
        window.addEventListener('beforeunload', () => this.setVisible(false));
    }

    setVisible(visible: boolean) {
        this.visible = visible;
        if (this.timer !== null) window.clearTimeout(this.timer);
        this.timer = null;
        if (visible) void this.refresh();
        else this.revision++;
    }

    async refresh() {
        const revision = ++this.revision;
        if (this.timer !== null) window.clearTimeout(this.timer);
        this.timer = null;
        try {
            const status = await invoke<LocalOcrStatus>('get_local_ocr_status');
            if (revision !== this.revision) return;
            const wasEnabled = this.lastStatus?.enabled;
            this.lastStatus = status;
            this.render(status);
            if (wasEnabled !== undefined && wasEnabled !== status.enabled) await this.configChanged();
        } catch (error) {
            if (revision === this.revision) this.setText('local-ocr-status', `检测失败：${String(error)}`);
        } finally {
            if (revision === this.revision && this.visible) {
                this.timer = window.setTimeout(() => {
                    const modal = document.getElementById('settings-modal');
                    if (modal?.style.display === 'none') { this.setVisible(false); return; }
                    void this.refresh();
                }, 1500);
            }
        }
    }

    private async action(command: string, args?: Record<string, unknown>) {
        if (this.busy && command !== 'stop_local_ocr' && command !== 'cancel_local_ocr_deploy') return;
        this.error = '';
        this.busy = true;
        if (this.lastStatus) this.render(this.lastStatus);
        try {
            await invoke(command, args);
            if (command === 'enable_local_ocr') await this.configChanged();
        } catch (error) {
            this.error = String(error);
        } finally {
            this.busy = false;
            await this.refresh();
        }
    }

    private async testCurrentPage() {
        const file = getFileManager().getCurrentFile();
        if (!file || file.file_type !== 'pdf') return;
        this.busy = true;
        this.error = '';
        const pageNumber = getPreviewManager().getCurrentPage();
        this.testFileId = file.id;
        const oldOutput = document.getElementById('local-ocr-test-output');
        if (oldOutput) oldOutput.hidden = true;
        this.setText('local-ocr-test-status', `正在识别“${file.display_name}”的第 ${pageNumber} 页...`);
        if (this.lastStatus) this.render(this.lastStatus);
        try {
            const text = await invoke<string>('test_local_ocr', { fileId: file.id, pageNumber });
            if (getFileManager().getCurrentFile()?.id !== file.id) return;
            this.setText('local-ocr-test-result', text);
            const output = document.getElementById('local-ocr-test-output') as HTMLDetailsElement | null;
            if (output) { output.hidden = false; output.open = true; }
            this.setText('local-ocr-test-status', `第 ${pageNumber} 页识别完成，结果如下。`);
        } catch (error) {
            if (getFileManager().getCurrentFile()?.id === file.id) this.setText('local-ocr-test-status', `识别失败：${String(error)}`);
        } finally {
            this.busy = false;
            await this.refresh();
        }
    }

    private setText(id: string, text: string) {
        const element = document.getElementById(id);
        if (element) element.textContent = text;
    }

    private render(status: LocalOcrStatus) {
        if (this.testFileId && getFileManager()?.getCurrentFile()?.id !== this.testFileId) {
            this.testFileId = null;
            this.setText('local-ocr-test-status', '');
            this.setText('local-ocr-test-result', '');
            const output = document.getElementById('local-ocr-test-output');
            if (output) output.hidden = true;
        }
        const deploying = status.progress.deploying;
        this.setText('local-ocr-hardware', `显卡 / 总显存 / 当前空闲：${status.gpu}`);
        this.setText('local-ocr-directory', status.directory);
        this.setText('local-ocr-status', this.error || status.progress.message || (status.installed
            ? (status.running ? '模型正在运行；可释放显存，下一次识别时自动加载。' : '已部署，识别时按需加载。')
            : '尚未部署。首次需要联网下载数 GB 文件，部署完成后可离线识别。'));
        const failed = Boolean(this.error) || status.progress.stage === 'error';
        const badge = document.getElementById('local-ocr-badge');
        if (badge) {
            badge.textContent = failed ? '异常' : deploying ? '部署中' : status.installed
                ? (status.running ? '运行中' : status.enabled ? '已就绪' : '未启用') : '未部署';
            badge.setAttribute?.('data-tone', failed ? 'error' : deploying ? 'system'
                : status.running || (status.installed && status.enabled) ? 'normal' : 'inactive');
        }
        const disable = (id: string, disabled: boolean) => {
            const button = document.getElementById(id) as HTMLButtonElement | null;
            if (button) button.disabled = disabled;
        };
        disable('btn-deploy-local-ocr', deploying || this.busy);
        disable('btn-cancel-local-ocr', !deploying);
        disable('btn-stop-local-ocr', !status.running || deploying);
        disable('btn-test-local-ocr', !status.installed || !status.enabled || deploying || this.busy || getFileManager()?.getCurrentFile()?.file_type !== 'pdf');
        const toggle = document.getElementById('toggle-local-ocr') as HTMLInputElement | null;
        if (toggle) { toggle.checked = status.enabled; toggle.disabled = !status.installed || deploying || this.busy; }
        const progress = document.getElementById('local-ocr-progress') as HTMLProgressElement | null;
        if (progress) {
            progress.hidden = !deploying;
            if (status.progress.total && status.progress.completed !== null) {
                progress.max = status.progress.total;
                progress.value = status.progress.completed;
            } else progress.removeAttribute('value');
        }
        this.setText('local-ocr-logs', status.progress.logs.join('\n'));
        const logs = document.getElementById('local-ocr-log-details') as HTMLDetailsElement | null;
        if (logs && deploying) logs.open = true;
    }
}
