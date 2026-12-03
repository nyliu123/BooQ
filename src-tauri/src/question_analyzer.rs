// 题目分析模块 - 核心业务逻辑

use crate::{ai_service, config, ocr_service, rag_service};
use crate::commands::{AnalysisProgress, Question};
use anyhow::{anyhow, Result};
use serde::Deserialize;
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::{Arc, Mutex};
use tauri::AppHandle;
use once_cell::sync::Lazy;

// 分析状态存储
static ANALYSIS_STATE: Lazy<Arc<Mutex<HashMap<String, AnalysisState>>>> =
    Lazy::new(|| Arc::new(Mutex::new(HashMap::new())));

#[derive(Debug, Clone)]
struct AnalysisState {
    progress: AnalysisProgress,
    should_stop: bool,
}

// 串行执行题库的读改写，避免同时提取不同页时互相覆盖。
static QUESTION_SAVE_LOCK: Lazy<Mutex<()>> = Lazy::new(|| Mutex::new(()));

/// 只提取指定预览页，成功后自动更新该页题目。
pub async fn extract_page_questions(app_handle: &AppHandle, file_id: &str, page: u32) -> Result<Vec<Question>> {
    if file_id.len() != 10 || !file_id.bytes().all(|byte| byte.is_ascii_hexdigit()) {
        return Err(anyhow!("无效的文件 ID"));
    }
    let file = crate::file_manager::get_file_info(app_handle, file_id).await?;
    if page == 0 || page > file.total_pages {
        return Err(anyhow!("页码超出范围"));
    }
    let app_config = config::get_config_sync(app_handle);
    let model = get_analysis_model(&app_config).ok_or_else(|| anyhow!("请先在设置中配置分析模型"))?;
    let markdown = ocr_service::get_question_page_markdown(app_handle, file_id, page).await?;
    if markdown.trim().is_empty() {
        return Err(anyhow!("当前页内容为空，无法提取题目"));
    }
    let service = ai_service::create_ai_service(&model.api_url, &model.api_key, &model.model_name);
    let examples = service.analyze_examples(&markdown).await?;
    let mut questions = parse_examples_response(&examples, file_id, page)?;
    let rag = rag_service::RAGStore::new(get_file_storage_path(app_handle, file_id).join("rag_index.json"));
    let context = rag.build_context(&markdown, 4000);
    let exercises = service.analyze_exercises(&markdown, &context).await?;
    questions.extend(parse_exercises_response(&exercises, file_id, page)?);
    if let Some(index) = crate::directory_index::read_saved(&get_file_storage_path(app_handle, file_id))? {
        let (chapter, section) = crate::directory_index::chapter_for_page(&index, page);
        for question in &mut questions {
            if !chapter.is_empty() { question.chapter = chapter.clone(); }
            if !section.is_empty() { question.section = section.clone(); }
        }
    }
    save_page_questions(&get_file_storage_path(app_handle, file_id).join("questions"), page, questions)
}

fn save_page_questions(directory: &std::path::Path, page: u32, questions: Vec<Question>) -> Result<Vec<Question>> {
    update_questions(directory, |existing| merge_page_questions(existing, page, questions))
}

pub fn save_auto_exercises(directory: &std::path::Path, file_id: &str, start: u32, questions: Vec<Question>) -> Result<Vec<Question>> {
    update_questions(directory, |mut existing| {
        let prefix = format!("{}_{}_auto_", file_id, start);
        existing.retain(|question| !question.id.starts_with(&prefix));
        let mut seen: std::collections::HashSet<_> = existing.iter().map(|question| (question.page_number, canonical_question_text(&question.question_text))).collect();
        existing.extend(questions.into_iter().filter(|question| seen.insert((question.page_number, canonical_question_text(&question.question_text)))));
        existing.sort_by_key(|question| question.page_number);
        existing
    })
}

fn canonical_question_text(text: &str) -> String {
    static LABEL: Lazy<regex::Regex> = Lazy::new(|| regex::Regex::new(r"^\s*(?:\d+\s*[-–－]\s*\d+\s+|\d+[.．、)）]\s*|[(（]\d+[)）]\s*)").unwrap());
    LABEL.replace(text, "").split_whitespace().collect()
}

fn update_questions(directory: &std::path::Path, change: impl FnOnce(Vec<Question>) -> Vec<Question>) -> Result<Vec<Question>> {
    use std::io::Write;
    let _guard = QUESTION_SAVE_LOCK.lock().map_err(|_| anyhow!("题库存储锁不可用"))?;
    fs::create_dir_all(directory)?;
    let path = directory.join("all_questions.json");
    let existing = if path.exists() {
        serde_json::from_str::<Vec<Question>>(&fs::read_to_string(&path)?)?
    } else {
        Vec::new()
    };
    let merged = change(existing);
    // 同目录临时文件原子替换，写入失败时保留原题库。
    let mut temp = tempfile::NamedTempFile::new_in(directory)?;
    temp.write_all(serde_json::to_string_pretty(&merged)?.as_bytes())?;
    temp.as_file().sync_all()?;
    temp.persist(path).map_err(|error| error.error)?;
    Ok(merged)
}

fn merge_page_questions(mut existing: Vec<Question>, page: u32, questions: Vec<Question>) -> Vec<Question> {
    existing.retain(|question| question.page_number != page);
    existing.extend(questions);
    existing.sort_by_key(|question| question.page_number);
    existing
}

/// 获取文件存储路径
fn get_file_storage_path(app_handle: &AppHandle, file_id: &str) -> PathBuf {
    let config = config::get_config_sync(app_handle);
    let base_path = if !config.storage_path.is_empty() {
        PathBuf::from(&config.storage_path)
    } else {
        app_handle
            .path_resolver()
            .app_data_dir()
            .unwrap()
            .join("files")
    };
    base_path.join(file_id)
}

/// 开始分析
pub async fn start_analysis(app_handle: &AppHandle, file_id: &str) -> Result<()> {
    let file_path = get_file_storage_path(app_handle, file_id);
    
    // 检查文件是否存在
    let meta_path = file_path.join("meta.json");
    if !meta_path.exists() {
        return Err(anyhow!("文件不存在"));
    }
    
    // 读取文件元数据
    let meta_content = fs::read_to_string(&meta_path)?;
    let file_info: crate::commands::FileInfo = serde_json::from_str(&meta_content)?;
    
    // 初始化分析状态
    let initial_progress = AnalysisProgress {
        file_id: file_id.to_string(),
        status: "analyzing".to_string(),
        current_page: 0,
        total_pages: file_info.total_pages,
        current_step: "初始化".to_string(),
        questions_found: 0,
        message: "正在准备分析...".to_string(),
    };
    
    {
        let mut states = ANALYSIS_STATE.lock().unwrap();
        states.insert(
            file_id.to_string(),
            AnalysisState {
                progress: initial_progress,
                should_stop: false,
            },
        );
    }
    
    // 获取配置
    let app_config = config::get_config_sync(app_handle);
    
    // 创建 RAG 存储
    let rag_path = file_path.join("rag_index.json");
    let mut rag_store = rag_service::RAGStore::new(rag_path);
    
    // 创建问题存储目录
    let questions_dir = file_path.join("questions");
    fs::create_dir_all(&questions_dir)?;
    
    // 文本分块器
    let chunker = rag_service::TextChunker::new(1000, 100);
    
    let total_pages = file_info.total_pages;
    let batch_size = if total_pages > 400 { 20 } else { total_pages };
    
    let mut all_questions: Vec<Question> = Vec::new();
    let mut current_batch_start = 1u32;
    
    // 分批处理页面
    while current_batch_start <= total_pages {
        // 检查是否需要停止
        {
            let states = ANALYSIS_STATE.lock().unwrap();
            if let Some(state) = states.get(file_id) {
                if state.should_stop {
                    return Ok(());
                }
            }
        }
        
        let batch_end = (current_batch_start + batch_size - 1).min(total_pages);
        
        // 更新进度
        update_progress(
            file_id,
            "analyzing",
            current_batch_start,
            total_pages,
            &format!("正在分析第 {} - {} 页", current_batch_start, batch_end),
            all_questions.len() as u32,
        );
        
        // 处理当前批次的页面
        for page in current_batch_start..=batch_end {
            // 检查是否需要停止
            {
                let states = ANALYSIS_STATE.lock().unwrap();
                if let Some(state) = states.get(file_id) {
                    if state.should_stop {
                        return Ok(());
                    }
                }
            }
            
            // 获取页面的 Markdown 内容
            let markdown_content = ocr_service::convert_page_to_markdown(
                app_handle,
                file_id,
                page,
            )
            .await
            .unwrap_or_default();
            
            if markdown_content.trim().is_empty() {
                continue;
            }
            
            // 将内容添加到 RAG
            let chunks = chunker.chunk_by_paragraph(&markdown_content);
            for (i, chunk) in chunks.iter().enumerate() {
                let doc = rag_service::Document {
                    id: format!("{}_{}_{}", file_id, page, i),
                    content: chunk.clone(),
                    metadata: rag_service::DocumentMetadata {
                        file_id: file_id.to_string(),
                        page_number: page,
                        chunk_index: i as u32,
                        doc_type: "knowledge".to_string(),
                        chapter: String::new(),
                        section: String::new(),
                    },
                    embedding: None,
                };
                rag_store.add_document(doc);
            }
            
            // 更新进度
            update_progress(
                file_id,
                "analyzing",
                page,
                total_pages,
                &format!("正在识别第 {} 页的题目", page),
                all_questions.len() as u32,
            );
            
            // 使用 AI 分析页面内容，提取题目
            if let Some(model) = get_analysis_model(&app_config) {
                let ai_service = ai_service::create_ai_service(
                    &model.api_url,
                    &model.api_key,
                    &model.model_name,
                );
                
                // 分析例题
                if let Ok(examples_json) = ai_service.analyze_examples(&markdown_content).await {
                    if let Ok(questions) = parse_examples_response(&examples_json, file_id, page) {
                        for q in questions {
                            // 添加例题到 RAG
                            let doc = rag_service::Document {
                                id: q.id.clone(),
                                content: format!("题目：{}\n答案：{}", q.question_text, q.answer),
                                metadata: rag_service::DocumentMetadata {
                                    file_id: file_id.to_string(),
                                    page_number: page,
                                    chunk_index: 0,
                                    doc_type: "example".to_string(),
                                    chapter: q.chapter.clone(),
                                    section: q.section.clone(),
                                },
                                embedding: None,
                            };
                            rag_store.add_document(doc);
                            all_questions.push(q);
                        }
                    }
                }
                
                // 分析课后习题（使用 RAG 上下文）
                let context = rag_store.build_context(&markdown_content, 4000);
                if let Ok(exercises_json) = ai_service.analyze_exercises(&markdown_content, &context).await {
                    if let Ok(questions) = parse_exercises_response(&exercises_json, file_id, page) {
                        for q in questions {
                            all_questions.push(q);
                        }
                    }
                }
            }
        }
        
        current_batch_start = batch_end + 1;
    }
    
    // 保存所有问题
    let questions_json = serde_json::to_string_pretty(&all_questions)?;
    fs::write(questions_dir.join("all_questions.json"), questions_json)?;
    
    // 更新最终进度
    update_progress(
        file_id,
        "completed",
        total_pages,
        total_pages,
        "分析完成",
        all_questions.len() as u32,
    );
    
    Ok(())
}

/// 停止分析
pub async fn stop_analysis(_app_handle: &AppHandle, file_id: &str) -> Result<()> {
    let mut states = ANALYSIS_STATE.lock().unwrap();
    if let Some(state) = states.get_mut(file_id) {
        state.should_stop = true;
        state.progress.status = "stopped".to_string();
        state.progress.message = "分析已停止".to_string();
    }
    Ok(())
}

/// 获取分析进度
pub async fn get_analysis_progress(_app_handle: &AppHandle, file_id: &str) -> Result<AnalysisProgress> {
    let states = ANALYSIS_STATE.lock().unwrap();
    if let Some(state) = states.get(file_id) {
        Ok(state.progress.clone())
    } else {
        Ok(AnalysisProgress {
            file_id: file_id.to_string(),
            status: "idle".to_string(),
            current_page: 0,
            total_pages: 0,
            current_step: "".to_string(),
            questions_found: 0,
            message: "未开始分析".to_string(),
        })
    }
}

/// 获取题目列表
pub async fn get_questions(app_handle: &AppHandle, file_id: &str) -> Result<Vec<Question>> {
    let file_path = get_file_storage_path(app_handle, file_id);
    let questions_file = file_path.join("questions").join("all_questions.json");
    
    if questions_file.exists() {
        let content = fs::read_to_string(&questions_file)?;
        let mut questions: Vec<Question> = serde_json::from_str(&content)?;
        questions.sort_by_key(|question| question.page_number);
        Ok(questions)
    } else {
        Ok(Vec::new())
    }
}

/// 获取题目详情
pub async fn get_question_detail(
    app_handle: &AppHandle,
    file_id: &str,
    question_id: &str,
) -> Result<Question> {
    let questions = get_questions(app_handle, file_id).await?;
    questions
        .into_iter()
        .find(|q| q.id == question_id)
        .ok_or_else(|| anyhow!("题目不存在"))
}

/// 更新进度
fn update_progress(
    file_id: &str,
    status: &str,
    current_page: u32,
    total_pages: u32,
    message: &str,
    questions_found: u32,
) {
    let mut states = ANALYSIS_STATE.lock().unwrap();
    if let Some(state) = states.get_mut(file_id) {
        state.progress.status = status.to_string();
        state.progress.current_page = current_page;
        state.progress.total_pages = total_pages;
        state.progress.message = message.to_string();
        state.progress.questions_found = questions_found;
    }
}

/// 获取分析模型配置
fn get_analysis_model(config: &crate::commands::AppConfig) -> Option<&crate::commands::ModelConfig> {
    config
        .models
        .iter()
        .find(|m| m.id == config.analysis_model)
        .or_else(|| config.models.first())
}

/// 解析例题响应
fn parse_examples_response(json_str: &str, file_id: &str, page: u32) -> Result<Vec<Question>> {
    #[derive(Deserialize)]
    struct ExamplesResponse {
        examples: Vec<ExampleItem>,
    }
    
    #[derive(Deserialize)]
    struct ExampleItem {
        question: String,
        answer: String,
        analysis: Option<String>,
        knowledge_points: Option<Vec<String>>,
        chapter: Option<String>,
        section: Option<String>,
    }
    
    // 尝试提取 JSON
    let json_str = extract_json(json_str);
    
    let response: ExamplesResponse = serde_json::from_str(&json_str)?;
    
    let questions: Vec<Question> = response
        .examples
        .into_iter()
        .enumerate()
        .map(|(i, item)| Question {
            id: format!("{}_{}_example_{}", file_id, page, i),
            file_id: file_id.to_string(),
            question_type: "example".to_string(),
            chapter: item.chapter.unwrap_or_default(),
            section: item.section.unwrap_or_default(),
            knowledge_points: item.knowledge_points.unwrap_or_default(),
            question_text: item.question,
            answer: item.answer,
            analysis: item.analysis.unwrap_or_default(),
            page_number: page,
            has_original_answer: true,
        })
        .collect();
    
    Ok(questions)
}

/// 解析习题响应
fn parse_exercises_response(json_str: &str, file_id: &str, page: u32) -> Result<Vec<Question>> {
    #[derive(Deserialize)]
    struct ExercisesResponse {
        exercises: Vec<ExerciseItem>,
    }
    
    #[derive(Deserialize)]
    struct ExerciseItem {
        question: String,
        answer: String,
        analysis: Option<String>,
        knowledge_points: Option<Vec<String>>,
        chapter: Option<String>,
        section: Option<String>,
    }
    
    // 尝试提取 JSON
    let json_str = extract_json(json_str);
    
    let response: ExercisesResponse = serde_json::from_str(&json_str)?;
    
    let questions: Vec<Question> = response
        .exercises
        .into_iter()
        .enumerate()
        .map(|(i, item)| Question {
            id: format!("{}_{}_exercise_{}", file_id, page, i),
            file_id: file_id.to_string(),
            question_type: "exercise".to_string(),
            chapter: item.chapter.unwrap_or_default(),
            section: item.section.unwrap_or_default(),
            knowledge_points: item.knowledge_points.unwrap_or_default(),
            question_text: item.question,
            answer: item.answer,
            analysis: item.analysis.unwrap_or_default(),
            page_number: page,
            has_original_answer: false,
        })
        .collect();
    
    Ok(questions)
}

/// 从字符串中提取 JSON
fn extract_json(text: &str) -> String {
    // 尝试找到 JSON 对象
    if let Some(start) = text.find('{') {
        if let Some(end) = text.rfind('}') {
            return text[start..=end].to_string();
        }
    }
    text.to_string()
}

#[cfg(test)]
mod page_question_tests {
    use super::*;

    fn question(page: u32, text: &str) -> Question {
        Question {
            id: format!("file_{}_{}", page, text), file_id: "0123456789".into(),
            question_type: "exercise".into(), chapter: String::new(), section: String::new(),
            knowledge_points: vec![], question_text: text.into(), answer: String::new(),
            analysis: String::new(), page_number: page, has_original_answer: false,
        }
    }

    #[test]
    fn pages_are_saved_in_order_and_reextraction_replaces_only_one_page() {
        let directory = tempfile::tempdir().unwrap();
        save_page_questions(directory.path(), 12, vec![question(12, "last")]).unwrap();
        save_page_questions(directory.path(), 2, vec![question(2, "first"), question(2, "second")]).unwrap();
        let result = save_page_questions(directory.path(), 12, vec![question(12, "updated")]).unwrap();
        assert_eq!(result.iter().map(|q| q.page_number).collect::<Vec<_>>(), vec![2, 2, 12]);
        let persisted: Vec<Question> = serde_json::from_slice(&fs::read(directory.path().join("all_questions.json")).unwrap()).unwrap();
        assert_eq!(persisted.iter().map(|q| q.question_text.as_str()).collect::<Vec<_>>(), vec!["first", "second", "updated"]);
        assert_eq!(fs::read_dir(directory.path()).unwrap().count(), 1);
    }

    #[test]
    fn no_questions_clears_only_the_reextracted_page() {
        let merged = merge_page_questions(vec![question(1, "keep"), question(2, "old")], 2, vec![]);
        assert_eq!(merged.len(), 1);
        assert_eq!(merged[0].page_number, 1);
    }

    #[test]
    fn corrupt_existing_storage_is_preserved_on_save_failure() {
        let directory = tempfile::tempdir().unwrap();
        let path = directory.path().join("all_questions.json");
        fs::write(&path, "invalid JSON").unwrap();
        assert!(save_page_questions(directory.path(), 1, vec![question(1, "new")]).is_err());
        assert_eq!(fs::read_to_string(path).unwrap(), "invalid JSON");
    }

    #[test]
    fn model_responses_are_assigned_the_requested_source_page() {
        let examples = parse_examples_response(r#"{"examples":[{"question":"example","answer":"42"}]}"#, "0123456789", 8).unwrap();
        let exercises = parse_exercises_response(r#"{"exercises":[{"question":"exercise","answer":"24"}]}"#, "0123456789", 8).unwrap();
        assert_eq!(examples[0].page_number, 8);
        assert_eq!(exercises[0].page_number, 8);
        assert_ne!(examples[0].id, exercises[0].id);
        assert!(parse_exercises_response("not JSON", "0123456789", 8).is_err());
    }
}
