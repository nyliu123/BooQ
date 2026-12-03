// 题目管理模块

import { invoke } from '@tauri-apps/api/tauri';
import { QuestionChat } from './questionChat';
import { loadMarkdownFigures } from './markdownFigures';
import { layoutChoiceOptions } from './choiceOptions';
import { renderExerciseMarkdown } from './exerciseMarkdown';
import { enableFigurePreview } from './figureViewer';
import DOMPurify from 'dompurify';
import type { TextbookCitation } from './textbookCitations';

export interface Question {
    id: string;
    file_id: string;
    question_type: string;
    chapter: string;
    section: string;
    knowledge_points: string[];
    question_text: string;
    answer: string;
    analysis: string;
    page_number: number;
    has_original_answer: boolean;
}

export interface AnalysisProgress {
    file_id: string;
    status: string;
    current_page: number;
    total_pages: number;
    current_step: string;
    questions_found: number;
    message: string;
}

export class QuestionManager {
    private questions: Question[] = [];
    private currentIndex: number = 0;
    private currentFileId: string | null = null;
    private analysisTimer: number | null = null;
    private showingAnswer: boolean = false;
    private extracting: boolean = false;
    private loadRevision: number = 0;
    private chat: QuestionChat;

    constructor(openCitation?: (fileId: string, citation: TextbookCitation) => void) {
        this.chat = new QuestionChat(openCitation);
    }

    async init() {
        // 初始化
    }

    clearFile() {
        this.chat.clear();
        this.loadRevision++;
        this.currentFileId = null;
        this.questions = [];
        this.currentIndex = 0;
        this.showingAnswer = false;
        this.stopProgressPolling();
        this.hideProgress();
        this.renderQuestions();
    }

    async loadQuestions(fileId: string, exercisePage?: number) {
        const revision = ++this.loadRevision;
        const previous = this.currentFileId === fileId ? this.getCurrentQuestion() : null;
        if (this.currentFileId !== fileId) {
            this.chat.clear();
            this.questions = [];
            this.currentIndex = 0;
            this.hideProgress();
            this.renderQuestions();
        }
        this.currentFileId = fileId;
        try {
            const questions = await invoke<Question[]>('get_questions', { fileId });
            if (revision !== this.loadRevision) return;
            this.questions = questions.sort((a, b) => a.page_number - b.page_number);
            const selected = exercisePage !== undefined
                ? this.questions.findIndex(question => question.page_number >= exercisePage)
                : previous ? this.questions.findIndex(question => question.id === previous.id) : -1;
            this.currentIndex = Math.max(selected, 0);
            const preserve = selected >= 0 && JSON.stringify(previous) === JSON.stringify(this.questions[selected]);
            this.renderQuestions(preserve);
        } catch (error) {
            if (revision !== this.loadRevision) return;
            console.error('加载题目失败:', error);
            this.renderEmptyState();
        }
    }

    async extractCurrentPage(fileId: string, pageNumber: number) {
        if (this.extracting) return;
        this.extracting = true;
        const button = document.getElementById('btn-start-analysis') as HTMLButtonElement | null;
        if (button) button.disabled = true;
        this.showProgress();
        this.setExtractionStatus(`正在提取第 ${pageNumber} 页的题目，请稍候...`, false);
        try {
            const questions = await invoke<Question[]>('extract_page_questions', { fileId, pageNumber });
            if (this.currentFileId !== fileId) return;
            this.loadRevision++;
            this.questions = questions.sort((a, b) => a.page_number - b.page_number);
            const firstIndex = this.questions.findIndex(question => question.page_number === pageNumber);
            this.currentIndex = Math.max(firstIndex, 0);
            this.renderQuestions();
            const count = this.questions.filter(question => question.page_number === pageNumber).length;
            this.showProgress();
            this.setExtractionStatus(`第 ${pageNumber} 页提取完成，${count} 道题目已自动保存`, true);
        } catch (error) {
            console.error('提取当前页题目失败:', error);
            if (this.currentFileId === fileId) {
                this.setExtractionStatus(`第 ${pageNumber} 页提取失败：${String(error)}。原题库已保留。`, false);
            }
        } finally {
            this.extracting = false;
            if (button) button.disabled = false;
        }
    }

    private setExtractionStatus(message: string, completed: boolean) {
        const text = document.getElementById('progress-text');
        if (text) {
            text.setAttribute('role', 'status');
            text.textContent = message;
        }
        const bar = document.querySelector('.progress-bar') as HTMLElement | null;
        if (bar) {
            bar.style.width = completed ? '100%' : '0%';
            bar.setAttribute('aria-valuenow', completed ? '100' : '0');
        }
    }

    async startAnalysis(fileId: string) {
        this.currentFileId = fileId;

        try {
            await invoke('start_analysis', { fileId });
            
            // 显示进度条
            this.showProgress();
            
            // 开始轮询进度
            this.startProgressPolling();
        } catch (error) {
            console.error('开始分析失败:', error);
        }
    }

    async stopAnalysis() {
        if (!this.currentFileId) return;

        try {
            await invoke('stop_analysis', { fileId: this.currentFileId });
            this.stopProgressPolling();
        } catch (error) {
            console.error('停止分析失败:', error);
        }
    }

    private startProgressPolling() {
        this.stopProgressPolling();
        
        this.analysisTimer = window.setInterval(async () => {
            if (!this.currentFileId) return;
            const fileId = this.currentFileId;
            const revision = this.loadRevision;

            try {
                const progress = await invoke<AnalysisProgress>('get_analysis_progress', {
                    fileId
                });
                if (revision !== this.loadRevision || this.currentFileId !== fileId) return;

                this.updateProgress(progress);

                // 如果完成或出错，停止轮询
                if (progress.status === 'completed' || progress.status === 'error' || progress.status === 'stopped') {
                    this.stopProgressPolling();
                    await this.loadQuestions(this.currentFileId);
                }
            } catch (error) {
                console.error('获取进度失败:', error);
            }
        }, 1000);
    }

    private stopProgressPolling() {
        if (this.analysisTimer !== null) {
            window.clearInterval(this.analysisTimer);
            this.analysisTimer = null;
        }
    }

    private showProgress() {
        const progressDiv = document.getElementById('analysis-progress');
        if (progressDiv) {
            progressDiv.style.display = 'block';
        }
    }

    private hideProgress() {
        const progressDiv = document.getElementById('analysis-progress');
        if (progressDiv) {
            progressDiv.style.display = 'none';
        }
    }

    private updateProgress(progress: AnalysisProgress) {
        const progressBar = document.querySelector('.progress-bar') as HTMLElement;
        const progressText = document.getElementById('progress-text');

        if (progressBar && progress.total_pages > 0) {
            const percent = (progress.current_page / progress.total_pages) * 100;
            progressBar.style.width = `${percent}%`;
        }

        if (progressText) {
            progressText.textContent = `${progress.message} (已发现 ${progress.questions_found} 道题目)`;
        }

        // 更新题目数量
        const countSpan = document.getElementById('question-count');
        if (countSpan) {
            countSpan.textContent = `${progress.questions_found} 题`;
        }
    }

    private renderQuestions(preserveCurrent = false) {
        const countSpan = document.getElementById('question-count');

        if (countSpan) countSpan.textContent = `${this.questions.length} 题`;

        if (this.questions.length === 0) {
            this.chat.clear();
            this.renderEmptyState();
            return;
        }

        // 更新计数
        if (countSpan) {
            countSpan.textContent = `${this.questions.length} 题`;
        }

        // 渲染当前题目
        if (!preserveCurrent) this.renderCurrentQuestion();
        this.updateQuestionNavigation();
    }

    private renderCurrentQuestion() {
        const container = document.getElementById('question-panel');
        if (!container || this.questions.length === 0) return;

        const question = this.questions[this.currentIndex];
        this.showingAnswer = false;

        container.innerHTML = DOMPurify.sanitize(`
            <div class="question-card">
                <aside class="question-stem" aria-label="题干">
                <div class="question-stem-scroll">
                <h3 class="question-chapter" id="question-chapter"></h3>
                <div class="question-content" id="question-text"></div>
                


                ${question.answer || question.analysis ? `<button class="btn btn-outline-success btn-show-answer" id="btn-show-answer">
                    <i class="bi bi-eye"></i> 显示解析
                </button>` : ''}
                
                <div class="question-answer" id="question-answer" style="display: none;">
                    <div class="question-answer-header">
                        <i class="bi bi-check-circle"></i> 答案
                    </div>
                    <div id="answer-text"></div>
                </div>
                
                ${question.analysis ? `
                    <div class="question-analysis" id="question-analysis" style="display: none;">
                        <div class="question-analysis-header">
                            <i class="bi bi-lightbulb"></i> 详细解析
                        </div>
                        <div id="analysis-text"></div>
                    </div>
                ` : ''}
                </div>
                <nav class="question-navigation" id="question-navigation" aria-label="本章题目">
                    <button type="button" class="btn btn-sm btn-outline-secondary" id="btn-prev-question"><i class="bi bi-chevron-left"></i> 上一题</button>
                    <span class="question-index" id="question-index" aria-live="polite"></span>
                    <button type="button" class="btn btn-sm btn-outline-secondary" id="btn-next-question">下一题 <i class="bi bi-chevron-right"></i></button>
                </nav>
                </aside>
                <div class="question-discussion">
                    <div class="question-reading"><section class="question-conversation" id="question-conversation" aria-label="本题独立会话"></section></div>
                    <div class="question-composer" id="question-composer"></div>
                </div>
            </div>
        `, { USE_PROFILES: { html: true } });

        const title = document.getElementById('question-chapter');
        if (title) title.textContent = question.chapter || '习题';
        document.getElementById('btn-prev-question')?.addEventListener('click', () => this.prevQuestion());
        document.getElementById('btn-next-question')?.addEventListener('click', () => this.nextQuestion());

        // 绑定显示答案按钮
        const showAnswerBtn = document.getElementById('btn-show-answer');
        showAnswerBtn?.addEventListener('click', () => {
            this.toggleAnswer();
        });

        for (const [id, source] of [
            ['question-text', question.question_text], ['answer-text', question.answer], ['analysis-text', question.analysis],
        ]) {
            const target = document.getElementById(id);
            if (target) {
                renderExerciseMarkdown(target, source);
                enableFigurePreview(target);
            }
        }
        const stem = document.getElementById('question-text');
        if (stem) layoutChoiceOptions(stem);
        loadMarkdownFigures(container, question.file_id, question.page_number);
        void this.chat.mount(question);
    }

    private toggleAnswer() {
        const answerDiv = document.getElementById('question-answer');
        const analysisDiv = document.getElementById('question-analysis');
        const btn = document.getElementById('btn-show-answer');

        if (this.showingAnswer) {
            if (answerDiv) answerDiv.style.display = 'none';
            if (analysisDiv) analysisDiv.style.display = 'none';
            if (btn) {
                btn.innerHTML = '<i class="bi bi-eye"></i> 显示解析';
            }
        } else {
            if (answerDiv) answerDiv.style.display = 'block';
            if (analysisDiv) analysisDiv.style.display = 'block';
            if (btn) {
                btn.innerHTML = '<i class="bi bi-eye-slash"></i> 隐藏解析';
            }
        }

        this.showingAnswer = !this.showingAnswer;
    }

    private chapterQuestionIndexes() {
        const current = this.getCurrentQuestion();
        return current ? this.questions.flatMap((question, index) => question.chapter === current.chapter ? [index] : []) : [];
    }

    private updateQuestionNavigation() {
        const indexes = this.chapterQuestionIndexes();
        const position = indexes.indexOf(this.currentIndex);
        const indexSpan = document.getElementById('question-index');
        const prevBtn = document.getElementById('btn-prev-question') as HTMLButtonElement | null;
        const nextBtn = document.getElementById('btn-next-question') as HTMLButtonElement | null;
        if (indexSpan) indexSpan.textContent = `${position + 1} / ${indexes.length}`;
        if (prevBtn) prevBtn.disabled = position <= 0;
        if (nextBtn) nextBtn.disabled = position >= indexes.length - 1;
    }

    private renderEmptyState() {
        const container = document.getElementById('question-panel');
        if (container) {
            container.innerHTML = `
                <div class="empty-state">
                    <i class="bi bi-journal-text"></i>
                    <p>暂无题目</p>
                    <p class="text-muted">展开习题索引，选择要练习的章节</p>
                </div>
            `;
        }
    }

    prevQuestion() { this.moveQuestion(-1); }

    nextQuestion() { this.moveQuestion(1); }

    private moveQuestion(step: number) {
        const indexes = this.chapterQuestionIndexes();
        const next = indexes[indexes.indexOf(this.currentIndex) + step];
        if (next === undefined) return;
        this.currentIndex = next;
        this.renderCurrentQuestion();
        this.updateQuestionNavigation();
    }

    getQuestions(): Question[] {
        return this.questions;
    }

    getCurrentQuestion(): Question | null {
        return this.questions[this.currentIndex] || null;
    }
}
