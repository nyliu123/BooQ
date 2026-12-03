use anyhow::{anyhow, Result};
use once_cell::sync::Lazy;
use serde::Serialize;
use std::{collections::HashMap, sync::{Mutex, atomic::{AtomicBool, Ordering}}};
use tauri::AppHandle;

#[derive(Clone, Serialize)]
pub struct BookJobStatus {
    pub file_id: String,
    pub running: bool,
    pub stage: String,
    pub current_page: u32,
    pub total_pages: u32,
    pub directory_ready: bool,
    pub question_count: usize,
    pub questions_revision: u32,
    pub message: String,
    pub exercise_page: Option<u32>,
    pub resolved_exercise_page: Option<u32>,
    #[serde(skip)]
    cancelled: bool,
}

static JOBS: Lazy<Mutex<HashMap<String, BookJobStatus>>> = Lazy::new(|| Mutex::new(HashMap::new()));
static CLOSING: AtomicBool = AtomicBool::new(false);

pub fn status(file_id: &str) -> BookJobStatus {
    JOBS.lock().unwrap().get(file_id).cloned().unwrap_or_else(|| BookJobStatus {
        file_id: file_id.into(), running: false, stage: "idle".into(), current_page: 0, total_pages: 0,
        directory_ready: false, question_count: 0, questions_revision: 0, message: "等待自动识别".into(), exercise_page: None, resolved_exercise_page: None, cancelled: false,
    })
}

pub fn progress(file_id: &str, stage: &str, page: u32, message: String) {
    if let Some(job) = JOBS.lock().unwrap().get_mut(file_id) {
        if !job.cancelled {
            job.stage = stage.into();
            job.current_page = page;
            job.message = message;
        }
    }
}

pub fn ensure_active(file_id: &str) -> Result<()> {
    if CLOSING.load(Ordering::Acquire) { return Err(anyhow!("应用正在关闭")); }
    if JOBS.lock().unwrap().get(file_id).is_some_and(|job| job.cancelled) {
        return Err(anyhow!("自动识别已停止"));
    }
    Ok(())
}

pub fn cancel_all() {
    CLOSING.store(true, Ordering::Release);
    for job in JOBS.lock().unwrap().values_mut() { job.cancelled = true; }
}

pub fn cancel(file_id: &str) {
    if let Some(job) = JOBS.lock().unwrap().get_mut(file_id) {
        job.cancelled = true;
        job.message = "正在停止，当前页面识别结束后不再继续".into();
    }
}

pub fn questions_saved(file_id: &str, count: usize) {
    if let Some(job) = JOBS.lock().unwrap().get_mut(file_id) {
        job.question_count = count;
        job.questions_revision += 1;
    }
}

pub async fn start(app: AppHandle, file_id: String, rebuild: bool) -> Result<BookJobStatus> {
    start_directory(app, file_id, rebuild, None).await
}

pub async fn start_directory(app: AppHandle, file_id: String, rebuild: bool, start_page: Option<u32>) -> Result<BookJobStatus> {
    start_job(app, file_id, BookTask::Directory { rebuild: rebuild || start_page.is_some(), start_page }).await
}

pub async fn start_exercises(app: AppHandle, file_id: String, page: u32, discover: bool) -> Result<BookJobStatus> {
    start_job(app, file_id, BookTask::Exercises { page, discover }).await
}

#[derive(Clone, Copy)]
enum BookTask { Directory { rebuild: bool, start_page: Option<u32> }, Exercises { page: u32, discover: bool } }

async fn start_job(app: AppHandle, file_id: String, task: BookTask) -> Result<BookJobStatus> {
    if CLOSING.load(Ordering::Acquire) { return Err(anyhow!("应用正在关闭")); }
    if file_id.len() != 10 || !file_id.bytes().all(|byte| byte.is_ascii_hexdigit()) { return Err(anyhow!("无效的文件 ID")); }
    let file = crate::file_manager::get_file_info(&app, &file_id).await?;
    if file.file_type != "pdf" { return Err(anyhow!("自动目录与习题识别目前支持 PDF")); }
    let exercise_page = match task { BookTask::Exercises { page, .. } => Some(page), _ => None };
    let selected_index = if let Some(page) = exercise_page {
        let directory = std::path::Path::new(&file.path).parent().ok_or_else(|| anyhow!("文件目录不存在"))?;
        let index = crate::directory_index::read_saved(directory)?.ok_or_else(|| anyhow!("请先建立章节目录"))?;
        if matches!(task, BookTask::Exercises { discover: true, .. }) {
            crate::exercise_ingestion::chapter_tail(&index, page)?;
        } else {
            crate::exercise_ingestion::section_range(&index, page)?;
        }
        Some(index)
    } else { None };
    {
        let mut jobs = JOBS.lock().unwrap();
        if let Some(job) = jobs.get(&file_id) {
            if job.running {
                if exercise_page.is_some() && job.exercise_page != exercise_page { return Err(anyhow!("正在识别其他内容，请完成或停止后再选择本节习题")); }
                return Ok(job.clone());
            }
            if matches!(task, BookTask::Directory { rebuild: false, .. }) && job.stage == "cancelled" { return Ok(job.clone()); }
        }
        jobs.insert(file_id.clone(), BookJobStatus { file_id: file_id.clone(), running: true,
            stage: "locating_directory".into(), current_page: 0, total_pages: file.total_pages,
            directory_ready: false, question_count: 0, questions_revision: 0,
            message: if exercise_page.is_some() { "正在读取所选章节习题".into() } else { "正在查找目录".into() }, exercise_page, resolved_exercise_page: exercise_page, cancelled: false });
    }
    let started = status(&file_id);
    tauri::async_runtime::spawn(async move {
        let result = async {
            let index = match task {
                BookTask::Directory { rebuild, start_page } => crate::directory_index::build_from(&app, &file_id, rebuild, start_page).await?,
                BookTask::Exercises { .. } => selected_index.unwrap(),
            };
            ensure_active(&file_id)?;
            if let Some(job) = JOBS.lock().unwrap().get_mut(&file_id) { job.directory_ready = true; }
            if index.status != "ready" {
                return Ok::<_, anyhow::Error>((index.status, index.message));
            }
            if let BookTask::Exercises { page, discover } = task {
                if discover {
                    let (start, end) = crate::exercise_ingestion::chapter_tail(&index, page)?;
                    let Some(found) = crate::exercise_ingestion::discover_at_tail(&app, &file_id, start, end).await? else {
                        return Ok(("no_exercises".into(), format!("PDF 第 {}–{} 页未找到本章习题", start, end)));
                    };
                    if let Some(job) = JOBS.lock().unwrap().get_mut(&file_id) {
                        job.resolved_exercise_page = Some(found);
                    }
                    crate::exercise_ingestion::ingest_range(&app, &file_id, &index, (found, end)).await?;
                } else {
                    crate::exercise_ingestion::ingest_section(&app, &file_id, &index, page).await?;
                }
                Ok(("completed".into(), String::new()))
            } else {
                Ok(("completed".into(), String::new()))
            }
        }.await;
        if let Some(job) = JOBS.lock().unwrap().get_mut(&file_id) {
            job.running = false;
            if job.cancelled {
                job.stage = "cancelled".into();
                job.message = "自动识别已停止，已保存的目录、题目和会话保留".into();
            } else {
                match result {
                    Ok((stage, message)) => { job.stage = stage; job.message = message; }
                    Err(error) => { job.stage = "error".into(); job.message = format!("自动识别失败：{:#}", error); }
                }
            }
        }
    });
    Ok(started)
}
