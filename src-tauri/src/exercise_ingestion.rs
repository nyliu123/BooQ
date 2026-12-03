use anyhow::{anyhow, Result};
use once_cell::sync::Lazy;
use regex::Regex;
use serde::{Deserialize, Serialize};
use sha2::{Digest, Sha256};
use std::{collections::HashSet, fs, io::Write, path::Path};
use tauri::AppHandle;
use crate::{commands::Question, directory_index::DirectoryIndex};

static DASH_NUMBER: Lazy<Regex> = Lazy::new(|| Regex::new(r"^\s*(?:#{1,6}\s*)?(\d{1,3}\s*[-－–]\s*\d{1,3})(?:\s+(.*))?$").unwrap());
static PLAIN_NUMBER: Lazy<Regex> = Lazy::new(|| Regex::new(r"^\s*(?:#{1,6}\s*)?(\d{1,3})[.．、)）]\s*(.*)$").unwrap());
static PAREN_NUMBER: Lazy<Regex> = Lazy::new(|| Regex::new(r"^\s*[(（](\d{1,3})[)）]\s*(.*)$").unwrap());
static DECIMAL_SECTION: Lazy<Regex> = Lazy::new(|| Regex::new(r"^\d+(?:\.\d+)*(?:\s|$)").unwrap());
static CHAPTER_START: Lazy<Regex> = Lazy::new(|| Regex::new(r"^第\s*[一二三四五六七八九十百\d]+\s*章").unwrap());

#[derive(Debug, Clone)]
pub struct PageText { pub page: u32, pub text: String }

#[derive(Debug)]
struct ExtractedExercise { page: u32, text: String }

#[derive(Serialize, Deserialize, Default)]
struct IngestionRecord { schema_version: u32, completed: HashSet<String> }

fn compact_heading(line: &str) -> String {
    line.trim_start_matches(|character: char| character.is_whitespace() || "#*".contains(character)).split_whitespace().collect()
}

fn is_exercise_heading(line: &str) -> bool {
    matches!(line, "习题" | "练习题" | "复习题" | "思考题" | "课后习题")
}

fn split_exercises(pages: &[PageText]) -> Vec<ExtractedExercise> {
    let mut relevant = Vec::new();
    'pages: for (index, page) in pages.iter().enumerate() {
        let lines: Vec<&str> = page.text.lines().collect();
        let beginning = if index == 0 { lines.iter().position(|line| is_exercise_heading(&compact_heading(line))).map_or(0, |line| line + 1) } else { 0 };
        for line in lines.into_iter().skip(beginning) {
            let heading = compact_heading(line);
            if heading.starts_with("参考文献") || CHAPTER_START.is_match(&heading) { break 'pages; }
            relevant.push((page.page, line));
        }
    }
    // 只用习题正文中首先出现的顶层题号确定样式，不能被章节总结或题内编号误导。
    let (pattern, plain_numbering) = relevant.iter().find_map(|(_, line)| {
        if DASH_NUMBER.is_match(line) { Some((&*DASH_NUMBER, false)) }
        else if PLAIN_NUMBER.captures(line).is_some_and(|capture| !DECIMAL_SECTION.is_match(capture.get(2).map_or("", |body| body.as_str()))) { Some((&*PLAIN_NUMBER, true)) }
        else if PAREN_NUMBER.is_match(line) { Some((&*PAREN_NUMBER, false)) }
        else { None }
    }).unwrap_or((&*DASH_NUMBER, false));
    let mut result = Vec::new();
    let mut current: Option<ExtractedExercise> = None;
    for (page, line) in relevant {
        let heading = compact_heading(line);
        if is_exercise_heading(&heading) { continue; }
        if let Some(capture) = pattern.captures(line) {
            if plain_numbering && DECIMAL_SECTION.is_match(capture.get(2).map_or("", |body| body.as_str())) {
                if let Some(question) = current.as_mut() { question.text.push_str(&format!("\n{}", line)); }
                continue;
            }
            if let Some(question) = current.take() { result.push(question); }
            current = Some(ExtractedExercise { page, text: line.trim().to_string() });
        } else if let Some(question) = current.as_mut() {
            question.text.push('\n');
            question.text.push_str(line);
        }
    }
    if let Some(question) = current { result.push(question); }
    for question in &mut result { question.text = question.text.trim().to_string(); }
    result
}

fn ranges(index: &DirectoryIndex) -> Vec<(u32, u32)> {
    let mut ranges = Vec::new();
    for (position, entry) in index.entries.iter().enumerate() {
        if entry.kind != "exercise" { continue; }
        let Some(start) = entry.pdf_page else { continue; };
        let next = index.entries.iter().skip(position + 1).filter_map(|next| next.pdf_page).find(|page| *page >= start);
        let end = next.map_or(index.total_pages, |page| page.saturating_sub(1).max(start)).min(index.total_pages);
        if !ranges.contains(&(start, end)) { ranges.push((start, end)); }
    }
    ranges
}

fn save_record(path: &Path, record: &IngestionRecord) -> Result<()> {
    let mut temporary = tempfile::NamedTempFile::new_in(path.parent().ok_or_else(|| anyhow!("题库目录不存在"))?)?;
    temporary.write_all(serde_json::to_string_pretty(record)?.as_bytes())?;
    temporary.as_file().sync_all()?;
    temporary.persist(path).map_err(|error| error.error)?;
    Ok(())
}

pub fn section_range(index: &DirectoryIndex, page: u32) -> Result<(u32, u32)> {
    if index.status != "ready" { return Err(anyhow!("请先确认目录页码对应关系")); }
    ranges(index).into_iter().find(|(start, _)| *start == page).ok_or_else(|| anyhow!("所选条目不是可识别的习题章节"))
}

pub fn chapter_tail(index: &DirectoryIndex, chapter_page: u32) -> Result<(u32, u32)> {
    if index.status != "ready" { return Err(anyhow!("请先确认目录页码对应关系")); }
    let position = index.entries.iter().position(|entry| entry.kind == "chapter"
        && entry.level == 1 && entry.pdf_page == Some(chapter_page)).ok_or_else(|| anyhow!("未找到所选章节"))?;
    let entries = &index.entries[position + 1..];
    let boundary = entries.iter().position(|entry| entry.kind == "reference" || (entry.kind == "chapter" && entry.level == 1));
    let own_entries = &entries[..boundary.unwrap_or(entries.len())];
    let last_section = own_entries.iter().rev().find_map(|entry| entry.pdf_page).unwrap_or(chapter_page);
    let end = boundary.and_then(|position| entries[position].pdf_page)
        .map_or(index.total_pages, |page| page.saturating_sub(1)).min(index.total_pages);
    if end < last_section || end < chapter_page { return Err(anyhow!("目录中的章节页码有重叠，无法确认本章末尾")); }
    // No reliable end for the final chapter without a following indexed item.
    let end = if boundary.is_none() { end.min(last_section.saturating_add(3)) } else { end };
    Ok((end.saturating_sub(3).max(last_section), end))
}

pub async fn discover_at_tail(app: &AppHandle, file_id: &str, start: u32, end: u32) -> Result<Option<u32>> {
    for page in start..=end {
        crate::book_jobs::ensure_active(file_id)?;
        crate::book_jobs::progress(file_id, "extracting_exercises", page, format!("正在章末查找习题 · PDF 第 {} 页", page));
        let text = crate::ocr_service::get_question_page_markdown(app, file_id, page).await?;
        if text.lines().any(|line| is_exercise_heading(&compact_heading(line))) {
            return Ok(Some(page));
        }
    }
    Ok(None)
}

pub async fn ingest_section(app: &AppHandle, file_id: &str, index: &DirectoryIndex, page: u32) -> Result<usize> {
    let selected = section_range(index, page)?;
    ingest_range(app, file_id, index, selected).await
}

pub async fn ingest_range(app: &AppHandle, file_id: &str, index: &DirectoryIndex, selected: (u32, u32)) -> Result<usize> {
    let file = crate::file_manager::get_file_info(app, file_id).await?;
    let directory = Path::new(&file.path).parent().ok_or_else(|| anyhow!("文件目录不存在"))?;
    let record_path = directory.join("questions/auto_exercises.json");
    let mut record = if record_path.exists() { serde_json::from_str::<IngestionRecord>(&fs::read_to_string(&record_path)?)? } else { IngestionRecord::default() };
    if record.schema_version != 1 { record = IngestionRecord { schema_version: 1, ..IngestionRecord::default() }; }
    for (start, end) in [selected] {
        crate::book_jobs::ensure_active(file_id)?;
        if !directory.join("meta.json").exists() { return Err(anyhow!("文件已删除")); }
        let key = format!("{}:{}", start, end);
        if record.completed.contains(&key) { continue; }
        let mut pages = Vec::new();
        for page in start..=end {
            crate::book_jobs::ensure_active(file_id)?;
            crate::book_jobs::progress(file_id, "extracting_exercises", page, format!("正在自动提取习题页 {}（本节 {}–{} 页）", page, start, end));
            let text = crate::ocr_service::get_question_page_markdown(app, file_id, page).await?;
            pages.push(PageText { page, text });
        }
        crate::book_jobs::ensure_active(file_id)?;
        let extracted = split_exercises(&pages);
        if extracted.is_empty() { return Err(anyhow!("PDF 第 {}–{} 页未识别到顶层题号，请检查该页 OCR 内容后重新识别", start, end)); }
        let section = index.entries.iter().find(|entry| entry.kind == "exercise" && entry.pdf_page == Some(start))
            .map(|entry| entry.title.clone()).unwrap_or_else(|| "习题".into());
        let questions = extracted.into_iter().map(|exercise| {
            let hash = hex::encode(Sha256::digest(exercise.text.as_bytes()));
            let (chapter, _) = crate::directory_index::chapter_for_page(index, exercise.page);
            Question { id: format!("{}_{}_auto_{}", file_id, start, &hash[..16]), file_id: file_id.into(),
                question_type: "exercise".into(), chapter, section: section.clone(), knowledge_points: vec![], question_text: exercise.text,
                answer: String::new(), analysis: String::new(), page_number: exercise.page, has_original_answer: false }
        }).collect();
        let saved = crate::question_analyzer::save_auto_exercises(&directory.join("questions"), file_id, start, questions)?;
        crate::question_conversations::ensure_all(&file, &saved)?;
        record.completed.insert(key);
        save_record(&record_path, &record)?;
        crate::book_jobs::questions_saved(file_id, saved.len());
    }
    let saved = crate::question_analyzer::get_questions(app, file_id).await?;
    crate::question_conversations::ensure_all(&file, &saved)?;
    crate::book_jobs::questions_saved(file_id, saved.len());
    Ok(saved.len())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_exercise_search_stays_at_the_chapter_tail() {
        let entry = |title: &str, level, page| crate::directory_index::DirectoryEntry {
            title: title.into(), kind: "chapter".into(), level, printed_page: Some(page), pdf_page: Some(page)
        };
        let index = DirectoryIndex { schema_version: 2, status: "ready".into(), message: String::new(), source: "toc".into(),
            total_pages: 100, toc_pages: vec![1], page_offset: Some(0), entries: vec![
                entry("第1章", 1, 3), entry("1.2 小结", 2, 17), entry("第2章", 1, 22), entry("2.4 小结", 2, 35)
            ] };
        assert_eq!(chapter_tail(&index, 3).unwrap(), (18, 21));
        assert_eq!(chapter_tail(&index, 22).unwrap(), (35, 38));
        assert!(chapter_tail(&index, 17).is_err());
        assert!(is_exercise_heading(&compact_heading("## 课 后 习 题")));
        assert!(!is_exercise_heading(&compact_heading("本章习题详见附录")));
    }

    #[test]
    fn selecting_one_exercise_section_never_includes_other_sections() {
        let entry = |kind: &str, page| crate::directory_index::DirectoryEntry { title: kind.into(), kind: kind.into(), level: 1, printed_page: Some(page), pdf_page: Some(page) };
        let mut index = DirectoryIndex { schema_version: 2, status: "ready".into(), message: String::new(), source: "toc".into(),
            total_pages: 100, toc_pages: vec![1], page_offset: Some(0), entries: vec![entry("chapter", 2), entry("exercise", 10), entry("chapter", 12), entry("exercise", 20), entry("reference", 23)] };
        assert_eq!(section_range(&index, 10).unwrap(), (10, 11));
        assert_eq!(section_range(&index, 20).unwrap(), (20, 22));
        assert!(section_range(&index, 2).is_err());
        assert!(section_range(&index, 11).is_err());
        index.status = "needs_offset".into();
        assert!(section_range(&index, 10).is_err());
    }

    #[test]
    fn splits_chapter_numbered_questions_and_keeps_subquestions_and_continuations() {
        let pages = vec![PageText { page: 36, text: "章节总结，不属于习题\n## 习 题\n1-1 如何定义操作系统？\n\n1-2 说明以下问题：\n(1) 实时性\n(2) 可靠性".into() },
            PageText { page: 37, text: "上一道题的续文。\n1-3 比较两种系统。\n第2章 进程管理\n正文不应提取".into() }];
        let result = split_exercises(&pages);
        assert_eq!(result.len(), 3);
        assert_eq!(result[1].page, 36);
        assert!(result[1].text.contains("(2) 可靠性\n上一道题的续文。"));
        assert!(!result[2].text.contains("正文"));
    }

    #[test]
    fn parenthesized_primary_questions_work_without_splitting_decimal_sections() {
        assert_eq!(split_exercises(&[PageText { page: 1, text: "习题\n(1) 第一题\n(2) 第二题".into() }]).len(), 2);
        let result = split_exercises(&[PageText { page: 1, text: "习题\n1. 第一题\n3.3 管程（属于题干）\n2. 第二题".into() }]);
        assert_eq!(result.len(), 2);
        assert!(result[0].text.contains("3.3 管程"));
    }

    #[test]
    fn numbering_before_exercise_heading_does_not_change_question_splitting() {
        let result = split_exercises(&[PageText { page: 1, text: "1-1 这是正文的图号\n1.1 章节总结\n## 习题\n(1) 第一题\n(2) 第二题".into() }]);
        assert_eq!(result.len(), 2);
        assert!(result[0].text.starts_with("(1)"));
        assert!(!result[0].text.contains("章节总结"));
    }

    #[test]
    #[ignore = "set BOOQ_TEST_BOOK_DIR and BOOQ_TEST_OCR_OUTPUT to compare actual OCR runs"]
    fn optimized_ocr_preserves_all_exercise_numbers_and_source_pages() {
        let original = std::path::PathBuf::from(std::env::var("BOOQ_TEST_BOOK_DIR").unwrap());
        let optimized = std::path::PathBuf::from(std::env::var("BOOQ_TEST_OCR_OUTPUT").unwrap());
        let index: DirectoryIndex = serde_json::from_str(&fs::read_to_string(original.join("directory_index.json")).unwrap()).unwrap();
        let mut total = 0;
        for (start, end) in ranges(&index) {
            let extract = |root: &Path| {
                let pages = (start..=end).map(|page| PageText { page, text: fs::read_to_string(root.join(format!("markdown/question_pages/{:04}/page.md", page))).unwrap() }).collect::<Vec<_>>();
                split_exercises(&pages)
            };
            let before = extract(&original);
            let after = extract(&optimized);
            let numbers = |exercises: &[ExtractedExercise]| exercises.iter().map(|exercise| {
                let number = DASH_NUMBER.captures(exercise.text.lines().next().unwrap()).unwrap()[1].split_whitespace().collect::<String>();
                (exercise.page, number)
            }).collect::<Vec<_>>();
            assert_eq!(numbers(&before), numbers(&after), "exercise range {}–{}", start, end);
            total += after.len();
        }
        println!("Verified {} exercise numbers and source pages against the previous real OCR run", total);
    }

    #[test]
    #[ignore = "set BOOQ_TEST_BOOK_DIR to audit an actually recognized book"]
    fn audit_real_cached_exercises() {
        let directory = std::path::PathBuf::from(std::env::var("BOOQ_TEST_BOOK_DIR").unwrap());
        let file: crate::commands::FileInfo = serde_json::from_str(&fs::read_to_string(directory.join("meta.json")).unwrap()).unwrap();
        let index: DirectoryIndex = serde_json::from_str(&fs::read_to_string(directory.join("directory_index.json")).unwrap()).unwrap();
        let saved: Vec<Question> = serde_json::from_str(&fs::read_to_string(directory.join("questions/all_questions.json")).unwrap()).unwrap();
        let mut ids = HashSet::new();
        for (start, end) in ranges(&index) {
            let pages = (start..=end).map(|page| PageText { page, text: fs::read_to_string(directory.join(format!("markdown/question_pages/{:04}/page.md", page))).unwrap() }).collect::<Vec<_>>();
            for exercise in split_exercises(&pages) {
                let hash = hex::encode(Sha256::digest(exercise.text.as_bytes()));
                let id = format!("{}_{}_auto_{}", file.id, start, &hash[..16]);
                let original = saved.iter().find(|question| question.id == id).unwrap();
                assert_eq!(original.page_number, exercise.page);
                assert_eq!(original.question_text, exercise.text);
                ids.insert(id);
            }
        }
        assert_eq!(ids.len(), saved.len());
        println!("Verified {} real extracted questions without modifying saved conversations", ids.len());
    }
}
