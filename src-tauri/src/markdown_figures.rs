use anyhow::{anyhow, Result};
use once_cell::sync::Lazy;
use regex::Regex;
use sha2::{Digest, Sha256};
use std::{fs, path::{Component, Path, PathBuf}};

use crate::directory_index::{chapter_for_page, read_saved};

static IMAGE: Lazy<Regex> = Lazy::new(|| Regex::new(r#"(?i)(?:!\[[^\]\n]*\]\(<?|<img\b[^>]*?\bsrc\s*=\s*["'])([^"'>)\s]+)"#).unwrap());
static LEGACY_CROP: Lazy<Regex> = Lazy::new(|| Regex::new(r"^imgs/img_in_[a-z_]+_box_(\d{1,4})_(\d{1,4})_(\d{1,4})_(\d{1,4})\.jpg$").unwrap());

fn local_file(root: &Path, relative: &str) -> Option<PathBuf> {
    let path = Path::new(relative.strip_prefix("./").unwrap_or(relative));
    if !path.components().all(|part| matches!(part, Component::Normal(_))) { return None; }
    let candidate = root.join(path).canonicalize().ok()?;
    (candidate.starts_with(root.canonicalize().ok()?) && candidate.is_file()).then_some(candidate)
}

fn section_folder(book: &Path, page: u32) -> Result<String> {
    let index = read_saved(book)?;
    let (title, start) = index.as_ref().and_then(|index| {
        let entry = index.entries.iter().rev().find(|entry| entry.pdf_page.is_some_and(|number| number <= page))?;
        let start = entry.pdf_page?;
        let title = if entry.kind == "exercise" {
            let (chapter, _) = chapter_for_page(index, start);
            format!("{} {}", chapter, entry.title)
        } else { entry.title.clone() };
        Some((title, start))
    }).unwrap_or_else(|| ("未归档".into(), page));
    let name: String = title.chars().take(64).map(|c| if c.is_control() || "<>:\"/\\|?*".contains(c) { '_' } else { c }).collect();
    Ok(format!("{:04}-{}", start, name.trim_matches([' ', '.'])))
}

pub fn archive(book: &Path, page: u32, source: &Path, markdown: &str) -> Result<String> {
    if !book.join("meta.json").is_file() { return Err(anyhow!("文件已删除，取消保存图片")); }
    let mut result = String::new();
    let mut cursor = 0;
    for captures in IMAGE.captures_iter(markdown) {
        let link = captures.get(1).unwrap();
        let Some(image) = local_file(source, link.as_str()) else { continue; };
        let Some(extension) = image.extension().and_then(|s| s.to_str()).map(str::to_ascii_lowercase) else { continue; };
        if !matches!(extension.as_str(), "png" | "jpg" | "jpeg" | "webp" | "gif") { continue; }
        let bytes = fs::read(image)?;
        let digest = hex::encode(Sha256::digest(&bytes));
        let folder = section_folder(book, page)?;
        let filename = format!("{:04}-{}.{}", page, &digest[..16], extension);
        let directory = book.join("markdown/images").join(&folder);
        fs::create_dir_all(&directory)?;
        let target = directory.join(&filename);
        if !target.is_file() {
            use std::io::Write;
            let mut temporary = tempfile::NamedTempFile::new_in(&directory)?;
            temporary.write_all(&bytes)?;
            temporary.persist(target).map_err(|error| error.error)?;
        }
        let mut url = reqwest::Url::parse("https://local.invalid/images/").unwrap();
        url.path_segments_mut().unwrap().pop_if_empty().push(&folder).push(&filename);
        result.push_str(&markdown[cursor..link.start()]);
        result.push_str(url.path().trim_start_matches('/'));
        cursor = link.end();
    }
    result.push_str(&markdown[cursor..]);
    Ok(result)
}

pub fn find(book: &Path, relative: &str) -> Result<PathBuf> {
    let relative = relative.strip_prefix("images/").ok_or_else(|| anyhow!("无效的图片地址"))?;
    let path = local_file(&book.join("markdown/images"), relative).ok_or_else(|| anyhow!("图片缓存不存在"))?;
    if !matches!(path.extension().and_then(|s| s.to_str()), Some("png" | "jpg" | "jpeg" | "webp" | "gif")) {
        return Err(anyhow!("不支持的图片格式"));
    }
    Ok(path)
}

fn legacy_source_page(book: &Path, first_page: u32, reference: &str) -> Result<u32> {
    let last_page = read_saved(book)?.and_then(|index| {
        index.entries.iter().filter(|entry| entry.kind == "exercise").filter_map(|entry| entry.pdf_page)
            .filter(|page| *page <= first_page)
            .rev()
            .find_map(|page| crate::exercise_ingestion::section_range(&index, page).ok()
                .filter(|(_, end)| *end >= first_page).map(|(_, end)| end))
    }).unwrap_or(first_page);
    for page in first_page..=last_page {
        for path in [
            book.join(format!("markdown/question_pages/{:04}/page.md", page)),
            book.join(format!("markdown/{:04}_page.md", page)),
        ] {
            let markdown = match fs::read_to_string(path) {
                Ok(text) => text,
                Err(error) if error.kind() == std::io::ErrorKind::NotFound => continue,
                Err(error) => return Err(error.into()),
            };
            if IMAGE.captures_iter(&markdown).any(|link| &link[1] == reference) { return Ok(page); }
        }
    }
    Err(anyhow!("旧缓存中未找到插图来源页"))
}

pub async fn restore_legacy_crop(app: &tauri::AppHandle, file: &crate::commands::FileInfo, reference: &str, first_page: u32) -> Result<PathBuf> {
    let bounds = LEGACY_CROP.captures(reference).ok_or_else(|| anyhow!("旧插图没有可用的裁剪坐标"))?;
    if file.file_type != "pdf" || !(1..=file.total_pages).contains(&first_page) {
        return Err(anyhow!("无效的教材页码"));
    }
    let bounds = [1, 2, 3, 4].map(|index| bounds[index].parse::<u32>().expect("validated numeric capture"));
    let book = Path::new(&file.path).parent().ok_or_else(|| anyhow!("教材目录不存在"))?;
    let page = legacy_source_page(book, first_page, reference)?;
    if page > file.total_pages { return Err(anyhow!("无效的插图来源页")); }
    let folder = section_folder(book, page)?;
    let digest = hex::encode(Sha256::digest(reference.as_bytes()));
    let relative = format!("images/{}/{:04}-legacy-{}.jpg", folder, page, &digest[..16]);
    if let Ok(path) = find(book, &relative) { return Ok(path); }

    let bytes = crate::local_ocr::render_legacy_crop(app, &file.path, page, bounds).await?;
    if !book.join("meta.json").is_file() { return Err(anyhow!("文件已删除，取消保存图片")); }
    let target = book.join("markdown").join(&relative);
    let directory = target.parent().unwrap();
    fs::create_dir_all(directory)?;
    use std::io::Write;
    let mut temporary = tempfile::NamedTempFile::new_in(directory)?;
    temporary.write_all(&bytes)?;
    temporary.persist(target).map_err(|error| error.error)?;
    find(book, &relative)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn legacy_image_resolves_to_its_page_even_when_question_starts_earlier() {
        let book = tempfile::tempdir().unwrap();
        fs::write(book.path().join("directory_index.json"), serde_json::json!({
            "schema_version": 2, "status": "ready", "message": "", "source": "toc",
            "total_pages": 6, "toc_pages": [1], "page_offset": 0,
            "entries": [
                {"title":"习题", "kind":"exercise", "level":1, "printed_page":2, "pdf_page":2},
                {"title":"下一章", "kind":"chapter", "level":1, "printed_page":5, "pdf_page":5}
            ]
        }).to_string()).unwrap();
        let reference = "imgs/img_in_image_box_194_783_479_952.jpg";
        let page_dir = book.path().join("markdown/question_pages/0003");
        fs::create_dir_all(&page_dir).unwrap();
        fs::write(page_dir.join("page.md"), format!("<img src=\"{}\">", reference)).unwrap();
        assert_eq!(legacy_source_page(book.path(), 2, reference).unwrap(), 3);
        assert!(legacy_source_page(book.path(), 5, reference).is_err());
        assert!(!LEGACY_CROP.is_match("../img_in_image_box_194_783_479_952.jpg"));
    }

    #[test]
    fn stores_the_referenced_crop_and_preserves_relative_links() {
        let book = tempfile::tempdir().unwrap();
        let source = tempfile::tempdir().unwrap();
        fs::write(book.path().join("meta.json"), "{}").unwrap();
        fs::create_dir(source.path().join("imgs")).unwrap();
        fs::write(source.path().join("imgs/crop.jpg"), b"crop bytes").unwrap();
        let markdown = "<img src=\"imgs/crop.jpg\">\n\n![图](imgs/crop.jpg)";
        let archived = archive(book.path(), 8, source.path(), markdown).unwrap();
        let encoded = IMAGE.captures(&archived).unwrap()[1].to_owned();
        let decoded = fs::read_dir(book.path().join("markdown/images")).unwrap().next().unwrap().unwrap().file_name();
        let key = format!("images/{}/{}", decoded.to_string_lossy(), encoded.rsplit('/').next().unwrap());
        assert_eq!(fs::read(find(book.path(), &key).unwrap()).unwrap(), b"crop bytes");
        assert_eq!(nested_links(&nested_links(&archived, true), false), archived);
        assert!(find(book.path(), "images/../../meta.json").is_err());
    }
}

pub fn nested_links(markdown: &str, to_disk: bool) -> String {
    let (from, to) = if to_disk { ("images/", "../../images/") } else { ("../../images/", "images/") };
    IMAGE.replace_all(markdown, |capture: &regex::Captures<'_>| {
        let full = capture.get(0).unwrap();
        let link = capture.get(1).unwrap();
        match link.as_str().strip_prefix(from) {
            Some(path) => format!("{}{}{}", &full.as_str()[..link.start()-full.start()], to, path),
            None => full.as_str().to_owned(),
        }
    }).into_owned()
}
