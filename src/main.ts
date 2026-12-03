// BooQ 前端主入口
// TypeScript + Tauri API

import { appWindow } from '@tauri-apps/api/window';
import { open } from '@tauri-apps/api/dialog';

import { FileManager } from './modules/fileManager';
import { PreviewManager } from './modules/previewManager';
import { QuestionManager } from './modules/questionManager';
import { SettingsManager } from './modules/settingsManager';
import { ThemeManager } from './modules/themeManager';
import { ContextMenu } from './modules/contextMenu';

// 全局实例
let fileManager: FileManager;
let previewManager: PreviewManager;
let questionManager: QuestionManager;
let settingsManager: SettingsManager;
let themeManager: ThemeManager;
let contextMenu: ContextMenu;

// 初始化应用
async function initApp() {
    console.log('BooQ 正在初始化...');

    // 初始化主题管理器
    themeManager = new ThemeManager();
    await themeManager.init();

    // 初始化设置管理器
    settingsManager = new SettingsManager();
    await settingsManager.init();

    // 初始化文件管理器
    fileManager = new FileManager();
    await fileManager.init();

    // 初始化预览管理器
    previewManager = new PreviewManager();
    await previewManager.init();

    // 初始化题目管理器
    questionManager = new QuestionManager((fileId, citation) => {
        if (fileManager.getCurrentFile()?.id !== fileId) return;
        showWorkspace('reader');
        document.getElementById('workspace-trigger')?.focus();
        void previewManager.openCitation(fileId, citation);
    });
    await questionManager.init();

    // 初始化右键菜单
    contextMenu = new ContextMenu(fileManager);
    contextMenu.init();

    // 绑定标题栏按钮事件
    bindTitlebarEvents();

    // 绑定文件操作事件
    bindFileEvents();

    // 绑定预览操作事件
    bindPreviewEvents();
    document.getElementById('show-reader')?.addEventListener('click', () => showWorkspace('reader'));
    document.getElementById('show-exercises')?.addEventListener('click', () => showWorkspace('exercises'));
    const picker = document.getElementById('workspace-switch') as HTMLDetailsElement | null;
    document.addEventListener('pointerdown', event => {
        if (picker?.open && event.target instanceof Node && !picker.contains(event.target)) picker.open = false;
    });
    picker?.addEventListener('keydown', event => {
        if (event.key === 'Escape' && picker.open) {
            picker.open = false;
            document.getElementById('workspace-trigger')?.focus();
        }
    });

    // 绑定设置事件
    bindSettingsEvents();

    console.log('BooQ 初始化完成');
}

function showWorkspace(view: 'reader' | 'exercises') {
    const workspace = document.getElementById('workspace');
    if (!workspace) return;
    workspace.dataset.view = view;
    const label = document.getElementById('workspace-label');
    if (label) label.textContent = view === 'reader' ? '教材' : '习题';
    document.getElementById('show-reader')?.setAttribute('aria-pressed', String(view === 'reader'));
    document.getElementById('show-exercises')?.setAttribute('aria-pressed', String(view === 'exercises'));
    const picker = document.getElementById('workspace-switch') as HTMLDetailsElement | null;
    if (picker?.open) {
        picker.open = false;
        document.getElementById('workspace-trigger')?.focus();
    }
}

// 绑定标题栏按钮事件
function bindTitlebarEvents() {
    // 最小化按钮
    document.getElementById('btn-minimize')?.addEventListener('click', () => {
        appWindow.minimize();
    });

    // 最大化/还原按钮
    document.getElementById('btn-maximize')?.addEventListener('click', async () => {
        const isMaximized = await appWindow.isMaximized();
        if (isMaximized) {
            appWindow.unmaximize();
        } else {
            appWindow.maximize();
        }
    });

    // 关闭按钮
    document.getElementById('btn-close')?.addEventListener('click', () => {
        appWindow.close();
    });

    // 主题切换按钮
    document.getElementById('btn-theme')?.addEventListener('click', () => {
        themeManager.cycleTheme();
    });

    // 设置按钮
    document.getElementById('btn-settings')?.addEventListener('click', () => {
        settingsManager.showSettings();
    });
}

// 绑定文件操作事件
function bindFileEvents() {
    // 上传文件按钮
    document.getElementById('btn-upload')?.addEventListener('click', async () => {
        const selected = await open({
            multiple: true,
            filters: [{
                name: '文档文件',
                extensions: ['pdf', 'doc', 'docx', 'ppt', 'pptx', 'txt']
            }]
        });

        if (selected) {
            const files = Array.isArray(selected) ? selected : [selected];
            for (const filePath of files) {
                const fileName = filePath.split(/[/\\]/).pop() || 'unknown';
                await fileManager.uploadFile(filePath, fileName);
            }
            await fileManager.refreshFileList();
        }
    });
}

// 绑定预览操作事件
function bindPreviewEvents() {
    // 预览模式切换
    document.querySelectorAll('.tab-btn').forEach(btn => {
        btn.addEventListener('click', (e) => {
            const target = e.currentTarget as HTMLElement;
            const mode = target.dataset.mode;
            if (mode) {
                previewManager.setMode(mode as 'source' | 'markdown' | 'code');
            }
        });
    });
    document.getElementById('btn-toggle-markdown-mode')?.addEventListener('click', () => previewManager.toggleMarkdownMode());

    // 重新识别按钮
    document.getElementById('btn-refresh-ocr')?.addEventListener('click', async () => {
        await previewManager.refreshCurrentPage();
    });

    // 翻页按钮
    document.getElementById('btn-prev-page')?.addEventListener('click', () => {
        previewManager.prevPage();
    });

    document.getElementById('btn-next-page')?.addEventListener('click', () => {
        previewManager.nextPage();
    });

    // 页码输入
    document.getElementById('input-page')?.addEventListener('change', (e) => {
        const target = e.target as HTMLInputElement;
        const page = parseInt(target.value);
        if (!isNaN(page)) {
            previewManager.goToPage(page);
        }
    });

}

// 绑定设置事件
function bindSettingsEvents() {
    // 关闭设置弹窗
    document.getElementById('btn-close-settings')?.addEventListener('click', () => {
        settingsManager.hideSettings();
    });

    document.getElementById('btn-cancel-settings')?.addEventListener('click', () => {
        settingsManager.hideSettings();
    });

    // 保存设置
    document.getElementById('btn-save-settings')?.addEventListener('click', async () => {
        await settingsManager.saveSettings();
    });

    // 浏览存储路径
    document.getElementById('btn-browse-path')?.addEventListener('click', async () => {
        await settingsManager.browseStoragePath();
    });

    // 主题选择
    document.querySelectorAll('input[name="theme"]').forEach(input => {
        input.addEventListener('change', (e) => {
            const target = e.target as HTMLInputElement;
            themeManager.setTheme(target.value as 'light' | 'dark' | 'system');
        });
    });

    // 添加模型
    document.getElementById('btn-add-model')?.addEventListener('click', () => {
        settingsManager.showAddModelDialog();
    });

    document.getElementById('btn-close-add-model')?.addEventListener('click', () => {
        settingsManager.hideAddModelDialog();
    });

    document.getElementById('btn-cancel-add-model')?.addEventListener('click', () => {
        settingsManager.hideAddModelDialog();
    });

    document.getElementById('btn-confirm-add-model')?.addEventListener('click', async () => {
        await settingsManager.addModel();
    });

    document.getElementById('btn-test-model')?.addEventListener('click', async () => {
        await settingsManager.testModel();
    });

    // 工具部署相关事件
    document.getElementById('btn-install-mineru')?.addEventListener('click', async () => {
        await settingsManager.installMinerU();
    });

    document.getElementById('btn-check-mineru')?.addEventListener('click', async () => {
        await settingsManager.checkMinerU();
    });

    document.getElementById('btn-close-terminal')?.addEventListener('click', () => {
        settingsManager.closeTerminal();
    });

    // 模型下载相关事件
    document.getElementById('btn-install-modelscope')?.addEventListener('click', async () => {
        await settingsManager.installModelScope();
    });

    document.getElementById('btn-close-modelscope-terminal')?.addEventListener('click', () => {
        settingsManager.closeModelscopeTerminal();
    });

    document.getElementById('btn-download-main-model')?.addEventListener('click', async () => {
        await settingsManager.downloadMainModel();
    });

    document.getElementById('btn-close-main-model-terminal')?.addEventListener('click', () => {
        settingsManager.closeMainModelTerminal();
    });

    document.getElementById('btn-download-ocr-model')?.addEventListener('click', async () => {
        await settingsManager.downloadOcrModel();
    });

    document.getElementById('btn-close-ocr-model-terminal')?.addEventListener('click', () => {
        settingsManager.closeOcrModelTerminal();
    });

    document.getElementById('btn-update-mineru-config')?.addEventListener('click', async () => {
        await settingsManager.updateMineruConfig();
    });

    document.getElementById('toggle-paddle-ocr')?.addEventListener('change', () => {
        settingsManager.togglePaddleOcrConfig();
    });

    // 删除确认
    document.getElementById('btn-cancel-delete')?.addEventListener('click', () => {
        fileManager.hideDeleteConfirm();
    });

    document.getElementById('btn-confirm-delete')?.addEventListener('click', async () => {
        await fileManager.confirmDelete();
    });

    // 重命名
    document.getElementById('btn-cancel-rename')?.addEventListener('click', () => {
        fileManager.hideRenameDialog();
    });

    document.getElementById('btn-confirm-rename')?.addEventListener('click', async () => {
        await fileManager.confirmRename();
    });

    // 点击模态框遮罩层关闭模态框
    document.querySelectorAll('.modal-overlay').forEach(overlay => {
        overlay.addEventListener('click', (e) => {
            // 只有点击遮罩层本身时才关闭，点击对话框内部不关闭
            if (e.target === overlay) {
                (overlay as HTMLElement).style.display = 'none';
            }
        });
    });
}

// 导出全局访问接口
export function getFileManager() { return fileManager; }
export function getPreviewManager() { return previewManager; }
export function getQuestionManager() { return questionManager; }
export function getSettingsManager() { return settingsManager; }
export function getThemeManager() { return themeManager; }

// 启动应用
document.addEventListener('DOMContentLoaded', initApp);
