use anyhow::{anyhow, Context, Result};
use lopdf::{Document, Object, Outline};
use once_cell::sync::Lazy;
use regex::Regex;
use serde::{Deserialize, Serialize};
use std::{collections::{BTreeMap, HashSet}, fs, io::Write, path::{Path, PathBuf}};
use tauri::AppHandle;

const SCHEMA_VERSION: u32 = 2;
static BUILD_LOCK: tokio::sync::Mutex<()> = tokio::sync::Mutex::const_new(());
static HEADING: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?i)^(?:第\s*[0-9一二三四五六七八九十百]+\s*章|chapter\s+\d+|\d+(?:\s*\.\s*\d+)+)").unwrap());
static PAGE_SUFFIX: Lazy<Regex> = Lazy::new(|| Regex::new(r"(?:\s|\.{2,}|…|\(|\|)(\d{1,5})\)?\s*\|?\s*$").unwrap());

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DirectoryEntry {
    pub title: String,
    #[serde(default = "chapter_kind")]
    pub kind: String,
    pub level: u32,
    pub printed_page: Option<u32>,
    pub pdf_page: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct DirectoryIndex {
    pub schema_version: u32,
    pub status: String,
    pub message: String,
    pub source: String,
    pub total_pages: u32,
    pub toc_pages: Vec<u32>,
    pub page_offset: Option<i32>,
    pub entries: Vec<DirectoryEntry>,
}

fn chapter_kind() -> String { "chapter".into() }

// lopdf 0.31 的 extract_text 不处理 T* / Td 换行；目录条目需要保留这些行边界。
fn extract_index_text(doc: &Document, page: u32) -> Result<String> {
    let pages = doc.get_pages();
    let page_id = *pages.get(&page).ok_or_else(|| anyhow!("页码超出范围"))?;
    let fonts = doc.get_page_fonts(page_id);
    let encodings = fonts.iter().map(|(name, font)| (name.clone(), font.get_font_encoding())).collect::<BTreeMap<_, _>>();
    let content = lopdf::content::Content::decode(&doc.get_page_content(page_id)?)?;
    let mut text = String::new();
    let mut encoding = None;
    let mut baseline: Option<f32> = None;
    fn collect(text: &mut String, encoding: Option<&str>, objects: &[Object]) {
        for object in objects {
            match object {
                Object::String(bytes, _) => text.push_str(&Document::decode_text(encoding, bytes)),
                Object::Array(items) => collect(text, encoding, items),
                _ => {},
            }
        }
    }
    for operation in content.operations {
        let mut newline = false;
        match operation.operator.as_str() {
            "Tf" => encoding = operation.operands.first().and_then(|font| font.as_name().ok()).and_then(|name| encodings.get(name).copied()),
            "Tj" | "TJ" => collect(&mut text, encoding, &operation.operands),
            "T*" | "ET" => newline = true,
            "Td" | "TD" => newline = operation.operands.get(1).and_then(|y| y.as_float().ok()).is_some_and(|y| y.abs() > 1.0),
            "Tm" => {
                if let Some(y) = operation.operands.get(5).and_then(|y| y.as_float().ok()) {
                    newline = baseline.is_some_and(|previous| (previous - y).abs() > 2.0);
                    baseline = Some(y);
                }
            }
            "'" | "\"" => {
                if !text.ends_with('\n') { text.push('\n'); }
                collect(&mut text, encoding, &operation.operands);
            }
            _ => {},
        }
        if newline && !text.ends_with('\n') { text.push('\n'); }
    }
    Ok(text)
}

fn index_path(file_path: &str) -> Result<PathBuf> {
    Ok(Path::new(file_path).parent().ok_or_else(|| anyhow!("文件存储目录不存在"))?.join("directory_index.json"))
}

pub fn read_saved(directory: &Path) -> Result<Option<DirectoryIndex>> {
    let path = directory.join("directory_index.json");
    if !path.exists() { return Ok(None); }
    let index: DirectoryIndex = serde_json::from_str(&fs::read_to_string(path)?)?;
    Ok((index.schema_version == SCHEMA_VERSION).then_some(index))
}

fn save(path: &Path, index: &DirectoryIndex) -> Result<()> {
    let parent = path.parent().ok_or_else(|| anyhow!("索引目录不存在"))?;
    if !parent.join("meta.json").exists() { return Err(anyhow!("文件已删除，取消保存目录索引")); }
    let mut file = tempfile::NamedTempFile::new_in(parent)?;
    file.write_all(serde_json::to_string_pretty(index)?.as_bytes())?;
    file.as_file().sync_all()?;
    file.persist(path).map_err(|error| error.error)?;
    Ok(())
}

pub async fn get_or_build(app: &AppHandle, file_id: &str, rebuild: bool) -> Result<DirectoryIndex> {
    build_from(app, file_id, rebuild, None).await
}

pub async fn build_from(app: &AppHandle, file_id: &str, rebuild: bool, start_page: Option<u32>) -> Result<DirectoryIndex> {
    if file_id.len() != 10 || !file_id.bytes().all(|byte| byte.is_ascii_hexdigit()) { return Err(anyhow!("无效的文件 ID")); }
    let file = crate::file_manager::get_file_info(app, file_id).await?;
    if file.file_type != "pdf" { return Err(anyhow!("章节目录索引目前支持 PDF 文件")); }
    let path = index_path(&file.path)?;
    if !rebuild {
        if let Some(index) = read_saved(path.parent().unwrap())? { return Ok(index); }
    }
    let _guard = BUILD_LOCK.lock().await;
    if !rebuild {
        if let Some(index) = read_saved(path.parent().unwrap())? { return Ok(index); }
    }
    let source = file.path.clone();
    let (doc, offset) = tauri::async_runtime::spawn_blocking(move || -> Result<_> {
        let doc = Document::load(source)?;
        let offset = bookmark_offset(&doc);
        Ok((std::sync::Arc::new(doc), offset))
    }).await??;
    let config = crate::config::get_config_sync(app);
    let total = doc.get_pages().len() as u32;
    let mut index = empty_index(total, offset);
    if start_page.is_some_and(|page| !(1..=total).contains(&page)) {
        return Err(anyhow!("目录页码必须在 1–{} 之间", total));
    }
    let mut start = start_page;
    let scan_limit = total.min(24);
    for page in 1..=if start_page.is_none() { scan_limit } else { 0 } {
        crate::book_jobs::ensure_active(file_id)?;
        if !path.parent().unwrap().join("meta.json").exists() { return Err(anyhow!("文件已删除")); }
        crate::book_jobs::progress(file_id, "locating_directory", page, format!("正在查找目录 · PDF 第 {}/{} 页", page, scan_limit));
        let heading = if config.local_ocr_enabled {
            crate::local_ocr::recognize_heading(app, &file.path, page).await?
        } else {
            let doc = doc.clone();
            let text = tauri::async_runtime::spawn_blocking(move || extract_index_text(&doc, page)).await??;
            if text.trim().is_empty() {
                crate::ocr_service::get_question_page_markdown(app, file_id, page).await
                    .with_context(|| format!("检查第 {} 页页首失败，请确认 OCR 已配置", page))?
            } else { text }
        };
        if starts_with_directory(&heading) { start = Some(page); break; }
    }
    let Some(start) = start else {
        index.message = format!("在前 {} 页未识别到目录。可重试，或输入目录所在 PDF 页码。", scan_limit);
        save(&path, &index)?;
        return Ok(index);
    };
    let mut reference_found = false;
    for page in start..=total {
        crate::book_jobs::ensure_active(file_id)?;
        crate::book_jobs::progress(file_id, "reading_directory", page, format!("已找到目录，正在识别 PDF 第 {} 页", page));
        let markdown = if config.local_ocr_enabled || config.use_paddle_ocr {
            crate::ocr_service::get_question_page_markdown(app, file_id, page).await?
        } else {
            let doc = doc.clone();
            let text = tauri::async_runtime::spawn_blocking(move || extract_index_text(&doc, page)).await??;
            if text.trim().is_empty() { crate::ocr_service::get_question_page_markdown(app, file_id, page).await? } else { text }
        };
        crate::book_jobs::ensure_active(file_id)?;
        let entries = parse_toc(&markdown);
        reference_found = has_reference_end(&markdown);
        // 没有“参考文献”结束项时，遇到无目录条目的正文页即可结束，避免把整书当目录。
        if entries.is_empty() && !starts_with_directory(&markdown) && !reference_found { break; }
        index.toc_pages.push(page);
        index.entries.extend(entries);
        if reference_found { break; }
    }
    if index.page_offset.is_none() {
        if let Some(first) = index.entries.iter().find(|entry| entry.kind == "chapter" && entry.level == 1 && entry.printed_page == Some(1)) {
            let title = first.title.split_whitespace().collect::<String>();
            let body_page = index.toc_pages.last().copied().unwrap_or(start) + 1;
            if body_page <= total {
                let doc = doc.clone();
                let text = tauri::async_runtime::spawn_blocking(move || extract_index_text(&doc, body_page)).await??;
                if text.lines().any(|line| line.split_whitespace().collect::<String>() == title) { index.page_offset = Some(body_page as i32 - 1); }
            }
        }
    }
    if !index.entries.is_empty() {
        finish(&mut index);
        if !reference_found { index.message.push_str(" 未发现“参考文献”结束项，已在目录条目结束处停止。"); }
    } else {
        index.message = format!("从 PDF 第 {} 页未识别到目录条目。请检查页码后重试。", start);
    }
    save(&path, &index)?;
    Ok(index)
}

fn empty_index(total_pages: u32, page_offset: Option<i32>) -> DirectoryIndex {
    DirectoryIndex { schema_version: SCHEMA_VERSION, status: "not_found".into(), message: "逐页检查完成，未找到以“目录”开头的页面".into(),
        source: "toc".into(), total_pages, toc_pages: vec![], page_offset, entries: vec![] }
}

fn starts_with_directory(text: &str) -> bool {
    text.chars().filter(|character| !character.is_whitespace() && !"#*`\u{feff}".contains(*character)).take(2).collect::<String>() == "目录"
}

fn has_reference_end(text: &str) -> bool {
    text.lines().any(|line| line.trim_start_matches(|c: char| c.is_whitespace() || "#*|".contains(c)).split_whitespace().collect::<String>().starts_with("参考文献"))
}

pub async fn set_offset(app: &AppHandle, file_id: &str, offset: i32) -> Result<DirectoryIndex> {
    if file_id.len() != 10 || !file_id.bytes().all(|byte| byte.is_ascii_hexdigit()) { return Err(anyhow!("无效的文件 ID")); }
    let _guard = BUILD_LOCK.lock().await;
    let file = crate::file_manager::get_file_info(app, file_id).await?;
    let path = index_path(&file.path)?;
    let mut index = read_saved(path.parent().unwrap())?.ok_or_else(|| anyhow!("请先识别目录"))?;
    if index.entries.is_empty() || index.source == "bookmarks" { return Err(anyhow!("当前索引不需要印刷页码校正")); }
    if i64::from(offset).abs() > i64::from(index.total_pages) { return Err(anyhow!("页码偏移超出范围")); }
    index.page_offset = Some(offset);
    finish(&mut index);
    if index.entries.iter().any(|entry| entry.pdf_page.is_none()) { return Err(anyhow!("部分目录页码超出 PDF 范围，请检查页码偏移")); }
    save(&path, &index)?;
    Ok(index)
}

fn decode_title(value: &Object) -> Result<String> {
    let bytes = value.as_str()?;
    if bytes.starts_with(&[0xfe, 0xff]) {
        Ok(String::from_utf16_lossy(&bytes[2..].chunks_exact(2).map(|pair| u16::from_be_bytes([pair[0], pair[1]])).collect::<Vec<_>>()))
    } else { Ok(Document::decode_text(None, bytes)) }
}

fn numeric_labels(doc: &Document, outlines: &[Outline], labels: &mut Vec<(u32, u32)>) {
    let pages = doc.get_pages();
    for outline in outlines {
        match outline {
            Outline::SubOutlines(children) => numeric_labels(doc, children, labels),
            Outline::Destination(dest) => {
                let printed = dest.title().and_then(|title| decode_title(title).ok()).and_then(|title| title.trim().parse::<u32>().ok());
                let pdf = dest.page().and_then(|target| match target {
                    Object::Reference(id) => pages.iter().find(|(_, page_id)| *page_id == id).map(|(page, _)| *page),
                    Object::Integer(index) if *index >= 0 => u32::try_from(*index).ok().and_then(|index| index.checked_add(1)),
                    _ => None,
                });
                if let (Some(printed), Some(pdf)) = (printed, pdf) { labels.push((printed, pdf)); }
            }
        }
    }
}

fn bookmark_offset(doc: &Document) -> Option<i32> {
    let mut labels = Vec::new();
    if doc.catalog().is_ok_and(|catalog| catalog.has(b"Outlines")) {
        match doc.get_outlines(None, None, &mut BTreeMap::new()) {
            Ok(Some(outlines)) => numeric_labels(doc, &outlines, &mut labels),
            Ok(None) => {},
            Err(error) => crate::logger::warn("directory", &format!("无法读取页码书签：{}", error)),
        }
    }
    infer_offset(&labels)
}

fn infer_offset(labels: &[(u32, u32)]) -> Option<i32> {
    let mut offsets = BTreeMap::<i32, usize>::new();
    for &(printed, pdf) in labels {
        if let Ok(offset) = i32::try_from(i64::from(pdf) - i64::from(printed)) { *offsets.entry(offset).or_default() += 1; }
    }
    offsets.into_iter().find(|(_, count)| *count >= 3 && *count * 10 >= labels.len() * 9).map(|(offset, _)| offset)
}

fn parse_toc(text: &str) -> Vec<DirectoryEntry> {
    let mut entries = Vec::new();
    for line in text.lines() {
        let line = line.trim().trim_matches('|').trim().replace("**", "").replace('（', "(").replace('）', ")").replace('．', ".");
        let clean = line.trim_start_matches('#').trim();
        let exercise = ["习题", "练习题", "复习题", "思考题"].iter().any(|label| clean.starts_with(label)) && !clean.contains("答案") && !clean.contains("解答");
        let reference = clean.starts_with("参考文献");
        if !HEADING.is_match(clean) && !exercise && !reference { continue; }
        if let Some(capture) = PAGE_SUFFIX.captures(&line) {
            let Some(page) = capture[1].parse::<u32>().ok().filter(|page| *page > 0) else { continue; };
            let title = line[..capture.get(0).unwrap().start()].trim_start_matches('#').trim().trim_end_matches(|c: char| c.is_whitespace() || ".·…|(".contains(c)).trim().to_string();
            if title.is_empty() { continue; }
            let level = heading_level(&title);
            let kind = if exercise { "exercise" } else if reference { "reference" } else { "chapter" };
            entries.push(DirectoryEntry { title, kind: kind.into(), level, printed_page: Some(page), pdf_page: None });
        }
    }
    entries
}

fn heading_level(title: &str) -> u32 {
    if title.starts_with('第') || title.to_lowercase().starts_with("chapter") { 1 }
    else { HEADING.find(title).map(|heading| heading.as_str().matches('.').count() as u32 + 1).unwrap_or(1) }
}

fn finish(index: &mut DirectoryIndex) {
    let mut seen = HashSet::new();
    index.entries.retain(|entry| seen.insert((entry.title.clone(), entry.printed_page, entry.pdf_page)));
    for entry in &mut index.entries {
        if let Some(printed) = entry.printed_page {
            entry.pdf_page = index.page_offset.and_then(|offset| {
                let page = i64::from(printed) + i64::from(offset);
                (page > 0 && page <= i64::from(index.total_pages)).then_some(page as u32)
            });
        }
    }
    index.entries.sort_by_key(|entry| entry.pdf_page.or(entry.printed_page).unwrap_or(u32::MAX));
    let mapped = index.entries.iter().all(|entry| entry.pdf_page.is_some());
    index.status = if mapped { "ready" } else { "needs_offset" }.into();
    index.message = if mapped { format!("已保存 {} 条目录索引，点击条目跳转。", index.entries.len()) }
        else { "目录已识别，尚未确认印刷页码对应关系，请校正页码偏移后跳转。".into() };
}

pub fn chapter_for_page(index: &DirectoryIndex, page: u32) -> (String, String) {
    let mut chapter = String::new();
    let mut section = String::new();
    for entry in &index.entries {
        if entry.kind != "chapter" { continue; }
        if !entry.pdf_page.is_some_and(|start| start <= page) { continue; }
        if entry.level == 1 { chapter = entry.title.clone(); section.clear(); }
        else if entry.level == 2 { section = entry.title.clone(); }
    }
    (chapter, section)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_chapters_sections_parentheses_and_markdown_tables() {
        let entries = parse_toc("目 录\n第1章 操作系统概论............（1）\n1.1 定义 …… (1)\n1.1.1 调度 ··· (3)\n| 第2章 进程管理 | 27 |\n正文描述不属于目录\n第3章 没有页码");
        assert_eq!(entries.len(), 4);
        assert_eq!(entries.iter().map(|entry| entry.level).collect::<Vec<_>>(), vec![1, 2, 3, 1]);
        assert_eq!(entries.iter().map(|entry| entry.printed_page.unwrap()).collect::<Vec<_>>(), vec![1, 1, 3, 27]);
        assert_eq!(entries[0].title, "第1章 操作系统概论");
    }

    #[test]
    fn numeric_bookmarks_require_consistent_evidence_for_offset() {
        assert_eq!(infer_offset(&[(1, 12), (2, 13), (3, 14)]), Some(11));
        assert_eq!(infer_offset(&[(1, 12)]), None);
        assert_eq!(infer_offset(&[(1, 12), (2, 15), (3, 30)]), None);
        assert_eq!(infer_offset(&[(u32::MAX, 1)]), None);
    }

    fn index() -> DirectoryIndex {
        DirectoryIndex { schema_version: SCHEMA_VERSION, status: String::new(), message: String::new(),
            source: "toc".into(), total_pages: 100, toc_pages: vec![6], page_offset: None,
            entries: parse_toc("第1章 概论 ... (1)\n1.1 定义 ... (2)\n第2章 进程 ... (27)") }
    }

    #[test]
    fn uncertain_pages_do_not_get_fabricated_navigation_targets() {
        let mut index = index();
        finish(&mut index);
        assert_eq!(index.status, "needs_offset");
        assert!(index.entries.iter().all(|entry| entry.pdf_page.is_none()));
        index.page_offset = Some(11);
        finish(&mut index);
        assert_eq!(index.status, "ready");
        assert_eq!(index.entries[0].pdf_page, Some(12));
        assert_eq!(chapter_for_page(&index, 11), (String::new(), String::new()));
        assert_eq!(chapter_for_page(&index, 14), ("第1章 概论".into(), "1.1 定义".into()));
        assert_eq!(chapter_for_page(&index, 38), ("第2章 进程".into(), String::new()));
        index.page_offset = Some(-10);
        finish(&mut index);
        assert_eq!(index.status, "needs_offset");
    }

    #[test]
    fn directory_cache_round_trips_and_cannot_resurrect_deleted_files() {
        let temp = tempfile::tempdir().unwrap();
        let path = temp.path().join("directory_index.json");
        assert!(save(&path, &index()).is_err());
        fs::write(temp.path().join("meta.json"), "{}").unwrap();
        save(&path, &index()).unwrap();
        assert_eq!(read_saved(temp.path()).unwrap().unwrap().entries.len(), 3);
        fs::remove_file(temp.path().join("meta.json")).unwrap();
        assert!(save(&path, &index()).is_err());
    }

    #[test]
    fn directory_start_uses_only_the_first_two_visible_characters() {
        assert!(starts_with_directory("# 目 录\n第1章 概论 ... (1)"));
        assert!(!starts_with_directory("前言\n本书的目录在后面"));
        assert!(!starts_with_directory("第1章 目录管理"));
        assert!(has_reference_end("## 参考文献 ..... (350)"));
        assert!(!has_reference_end("1.1 参考文献管理 ..... (20)"));
    }

    #[test]
    fn exercise_and_reference_entries_are_kept_in_the_directory() {
        let entries = parse_toc("第1章 概论 ... (1)\n习题 ..... (25)\n第2章 进程 ..... (27)\n参考文献 ..... (350)");
        assert_eq!(entries.iter().map(|entry| entry.kind.as_str()).collect::<Vec<_>>(), vec!["chapter", "exercise", "chapter", "reference"]);
        assert_eq!(entries[1].printed_page, Some(25));
    }

    #[test]
    #[ignore = "set BOOQ_TEST_BOOK_DIR and BOOQ_TEST_OCR_OUTPUT to compare actual OCR runs"]
    fn optimized_ocr_preserves_directory_targets() {
        let original = PathBuf::from(std::env::var("BOOQ_TEST_BOOK_DIR").unwrap());
        let optimized = PathBuf::from(std::env::var("BOOQ_TEST_OCR_OUTPUT").unwrap());
        let index = read_saved(&original).unwrap().unwrap();
        let mut actual = empty_index(index.total_pages, index.page_offset);
        for page in &index.toc_pages {
            let text = fs::read_to_string(optimized.join(format!("markdown/question_pages/{:04}/page.md", page))).unwrap();
            actual.entries.extend(parse_toc(&text));
        }
        finish(&mut actual);
        let targets = |index: &DirectoryIndex| index.entries.iter().map(|entry| (entry.kind.clone(), entry.level, entry.printed_page, entry.pdf_page)).collect::<Vec<_>>();
        assert_eq!(targets(&index), targets(&actual));
        println!("Verified {} chapter/exercise directory targets", actual.entries.len());
    }

    #[test]
    #[ignore = "set BOOQ_TEST_PDF to inspect a real local PDF"]
    fn inspect_real_pdf_directory() {
        let path = std::env::var("BOOQ_TEST_PDF").unwrap();
        let offset = bookmark_offset(&Document::load(path).unwrap());
        println!("Verified printed-to-PDF offset: {:?}", offset);
        assert!(offset.is_some());
    }
}
