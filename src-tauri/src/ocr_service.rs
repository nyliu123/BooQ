// OCR 服务模块 - 处理文字识别和 Markdown 转换
// 支持 PaddleOCR-VL API

#![allow(dead_code)]

use anyhow::{anyhow, Result};
use std::env;
use std::fs;
use std::path::PathBuf;
use tauri::AppHandle;
use base64::{Engine as _, engine::general_purpose};
use reqwest::Client;
use serde::{Deserialize, Serialize};
use lopdf::Document;

// ==================== PaddleOCR-VL API 数据结构 ====================

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PaddleOCRRequest {
    pub file: String,  // base64 encoded file
    pub file_type: i32,  // 0 for PDF, 1 for image
    #[serde(skip_serializing_if = "Option::is_none")]
    pub use_doc_orientation_classify: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub use_doc_unwarping: Option<bool>,
    #[serde(skip_serializing_if = "Option::is_none")]
    pub use_chart_recognition: Option<bool>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct PaddleOCRResponse {
    pub result: PaddleOCRResult,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct PaddleOCRResult {
    pub layout_parsing_results: Vec<LayoutParsingResult>,
}

#[derive(Debug, Clone, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct LayoutParsingResult {
    pub markdown: MarkdownResult,
    #[serde(default)]
    pub output_images: std::collections::HashMap<String, String>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct MarkdownResult {
    pub text: String,
    #[serde(default)]
    pub images: std::collections::HashMap<String, String>,
}

// ==================== 旧版 OCR 数据结构（兼容） ====================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OCRRequest {
    pub image: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OCRResult {
    pub text: String,
    pub confidence: f32,
    pub boxes: Vec<Vec<i32>>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct OCRResponse {
    pub results: Vec<OCRResult>,
}

// ==================== PaddleOCR-VL 客户端 ====================

pub struct PaddleOCRClient {
    client: Client,
    api_url: String,
    token: String,
}

impl PaddleOCRClient {
    /// 从环境变量创建客户端
    pub fn from_env() -> Result<Self> {
        // 加载 .env 文件（如果存在）
        let _ = dotenvy::dotenv();
        
        let api_url = env::var("PADDLE_OCR_API_URL")
            .map_err(|_| anyhow!("未设置 PADDLE_OCR_API_URL 环境变量"))?;
        let token = env::var("PADDLE_OCR_TOKEN")
            .map_err(|_| anyhow!("未设置 PADDLE_OCR_TOKEN 环境变量"))?;
        
        Ok(Self {
            client: Client::new(),
            api_url,
            token,
        })
    }
    
    /// 使用指定的 URL 和 Token 创建客户端
    pub fn new(api_url: &str, token: &str) -> Self {
        Self {
            client: Client::new(),
            api_url: api_url.to_string(),
            token: token.to_string(),
        }
    }
    
    /// 检查 API 配置是否可用
    pub fn is_configured() -> bool {
        let _ = dotenvy::dotenv();
        env::var("PADDLE_OCR_API_URL").is_ok() && env::var("PADDLE_OCR_TOKEN").is_ok()
    }
    
    /// 解析 PDF 文件，返回 Markdown 内容
    pub async fn parse_pdf(&self, file_path: &str) -> Result<Vec<LayoutParsingResult>> {
        let file_bytes = fs::read(file_path)?;
        self.parse_file_bytes(&file_bytes, 0).await
    }
    
    /// 解析 PDF 单页，返回 Markdown 内容
    pub async fn parse_pdf_page(&self, file_path: &str, page_number: u32) -> Result<LayoutParsingResult> {
        // 提取单页 PDF
        let single_page_bytes = extract_pdf_single_page(file_path, page_number)?;
        
        // 发送给 OCR API
        let results = self.parse_file_bytes(&single_page_bytes, 0).await?;
        
        // 返回第一个结果（单页 PDF 只有一个结果）
        results.into_iter().next()
            .ok_or_else(|| anyhow!("OCR 返回结果为空"))
    }
    
    /// 解析图片文件，返回 Markdown 内容
    pub async fn parse_image(&self, file_path: &str) -> Result<Vec<LayoutParsingResult>> {
        let file_bytes = fs::read(file_path)?;
        self.parse_file_bytes(&file_bytes, 1).await
    }
    
    /// 解析文件字节数据
    pub async fn parse_file_bytes(&self, file_bytes: &[u8], file_type: i32) -> Result<Vec<LayoutParsingResult>> {
        let file_data = general_purpose::STANDARD.encode(file_bytes);
        
        let request = PaddleOCRRequest {
            file: file_data,
            file_type,
            use_doc_orientation_classify: Some(false),
            use_doc_unwarping: Some(false),
            use_chart_recognition: Some(false),
        };
        
        let response = self
            .client
            .post(&self.api_url)
            .header("Authorization", format!("token {}", self.token))
            .header("Content-Type", "application/json")
            .json(&request)
            .send()
            .await?;
        
        if !response.status().is_success() {
            let status = response.status();
            let error_text = response.text().await.unwrap_or_default();
            return Err(anyhow!("PaddleOCR API 请求失败: {} - {}", status, error_text));
        }
        
        let ocr_response: PaddleOCRResponse = response.json().await?;
        Ok(ocr_response.result.layout_parsing_results)
    }
    
    /// 解析 PDF 并保存 Markdown 和图片
    pub async fn parse_and_save(&self, file_path: &str, output_dir: &PathBuf) -> Result<Vec<String>> {
        let results = self.parse_pdf(file_path).await?;
        let mut markdown_files = Vec::new();
        
        fs::create_dir_all(output_dir)?;
        
        for (i, res) in results.iter().enumerate() {
            // 保存 Markdown 文件
            let md_filename = output_dir.join(format!("{:04}_page.md", i + 1));
            fs::write(&md_filename, &res.markdown.text)?;
            markdown_files.push(md_filename.to_string_lossy().to_string());
            
            // 下载并保存 Markdown 中的图片
            for (img_path, img_url) in &res.markdown.images {
                let full_img_path = output_dir.join(img_path);
                if let Some(parent) = full_img_path.parent() {
                    fs::create_dir_all(parent)?;
                }
                
                if let Ok(img_response) = self.client.get(img_url).send().await {
                    if let Ok(img_bytes) = img_response.bytes().await {
                        let _ = fs::write(&full_img_path, &img_bytes);
                    }
                }
            }
            
            // 下载并保存输出图片
            for (img_name, img_url) in &res.output_images {
                let filename = output_dir.join(format!("{}_{}.jpg", img_name, i));
                if let Ok(img_response) = self.client.get(img_url).send().await {
                    if let Ok(img_bytes) = img_response.bytes().await {
                        let _ = fs::write(&filename, &img_bytes);
                    }
                }
            }
        }
        
        Ok(markdown_files)
    }
}

// ==================== 辅助函数 ====================

/// 从 PDF 中提取单页，返回单页 PDF 的字节数据
fn extract_pdf_single_page(file_path: &str, page_number: u32) -> Result<Vec<u8>> {
    let mut doc = Document::load(file_path)?;
    let pages = doc.get_pages();
    let total_pages = pages.len() as u32;
    if page_number == 0 || page_number > total_pages {
        return Err(anyhow!("页码 {} 超出范围 (1-{})", page_number, total_pages));
    }
    // 保留原页面树的继承资源和循环引用，由 lopdf 删除其他页面。
    let removed_pages: Vec<u32> = pages.keys().copied().filter(|page| *page != page_number).collect();
    doc.delete_pages(&removed_pages);
    doc.prune_objects();
    let mut buffer = Vec::new();
    doc.save_to(&mut buffer)?;
    Ok(buffer)
}

/// 获取文件存储路径
fn get_file_storage_path(app_handle: &AppHandle, file_id: &str) -> PathBuf {
    let config = crate::config::get_config_sync(app_handle);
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

/// 为题目提取读取指定页面，避免整书转换或整书缓存混入。
pub async fn get_question_page_markdown(
    app_handle: &AppHandle,
    file_id: &str,
    page_number: u32,
) -> Result<String> {
    let file = crate::file_manager::get_file_info(app_handle, file_id).await?;
    if file.file_type != "pdf" {
        if file.file_type == "txt" { return Ok(fs::read_to_string(file.path)?); }
        return Err(anyhow!("不支持的文件类型: {}", file.file_type));
    }
    let output_dir = get_file_storage_path(app_handle, file_id)
        .join("markdown").join("question_pages").join(format!("{:04}", page_number));
    let cached = output_dir.join("page.md");
    if cached.exists() {
        return Ok(crate::markdown_figures::nested_links(&fs::read_to_string(cached)?, false));
    }
    let content = recognize_pdf_page(app_handle, &file.path, page_number).await?;
    if !std::path::Path::new(&file.path).parent().is_some_and(|book| book.join("meta.json").is_file()) {
        return Err(anyhow!("文件已删除，取消保存页面识别缓存"));
    }
    fs::create_dir_all(&output_dir)?;
    fs::write(cached, crate::markdown_figures::nested_links(&content, true))?;
    Ok(content)
}

async fn recognize_pdf_page(app_handle: &AppHandle, file_path: &str, page_number: u32) -> Result<String> {
    let book = std::path::Path::new(file_path).parent().ok_or_else(|| anyhow!("文件存储目录不存在"))?;
    let work = tempfile::tempdir()?;
    let mut work_output = work.path().join("output");
    let config = crate::config::get_config_sync(app_handle);
    let storage_path = if config.storage_path.is_empty() { None } else { Some(config.storage_path.as_str()) };
    let content = if config.local_ocr_enabled {
        crate::local_ocr::recognize_with_images(app_handle, file_path, page_number, &work_output).await?
    } else if config.use_paddle_ocr && is_paddle_ocr_configured(&config) {
        convert_pdf_with_paddle_ocr_config(file_path, &work_output, page_number, &config).await?
    } else if crate::mineru_service::MineruService::check_command_available_with_storage(storage_path) {
        // MinerU 仅接收这一页的 PDF，不读取可能无法正确分页的整书 Markdown。
        let source_path = file_path.to_owned();
        let single_page = tauri::async_runtime::spawn_blocking(move || {
            extract_pdf_single_page(&source_path, page_number)
        }).await??;
        let input = work.path().join("page.pdf");
        fs::write(&input, single_page)?;
        let results = crate::mineru_service::MineruService::new()
            .convert_pdf_full_with_storage(&input.to_string_lossy(), &work_output, storage_path).await?;
        let markdown_path = results.first().ok_or_else(|| anyhow!("当前页转换未返回内容"))?;
        work_output = std::path::Path::new(markdown_path).parent().ok_or_else(|| anyhow!("转换输出目录不存在"))?.to_path_buf();
        fs::read_to_string(markdown_path)?
    } else {
        let source_path = file_path.to_owned();
        tauri::async_runtime::spawn_blocking(move || -> Result<String> {
            let doc = lopdf::Document::load(source_path)?;
            let text = doc.extract_text(&[page_number])?;
            if text.trim().is_empty() {
                return Err(anyhow!("当前页没有可提取的文本，请在设置中配置 OCR 后重试"));
            }
            Ok(format_as_markdown(&text))
        }).await??
    };
    crate::markdown_figures::archive(book, page_number, &work_output, &content)
}

/// 将页面转换为 Markdown（使用 PaddleOCR-VL）
pub async fn convert_page_to_markdown(
    app_handle: &AppHandle,
    file_id: &str,
    page_number: u32,
) -> Result<String> {
    use crate::logger;
    
    logger::info("ocr", &format!("开始转换页面 {} - file_id: {}", page_number, file_id));
    
    let file_path = get_file_storage_path(app_handle, file_id);
    let markdown_dir = file_path.join("markdown");
    
    // 检查是否已有缓存的 Markdown
    let md_file_name = format!("{:04}_page.md", page_number);
    let md_file_path = markdown_dir.join(&md_file_name);
    
    if md_file_path.exists() {
        logger::debug("ocr", "使用缓存的 Markdown 文件");
        return fs::read_to_string(&md_file_path).map_err(|e| anyhow!("读取缓存失败: {}", e));
    }
    
    // 读取文件元数据
    let meta_path = file_path.join("meta.json");
    let meta_content = fs::read_to_string(&meta_path)?;
    let file_info: crate::commands::FileInfo = serde_json::from_str(&meta_content)?;
    
    // 根据文件类型进行处理
    let markdown_content = match file_info.file_type.as_str() {
        "pdf" => get_question_page_markdown(app_handle, file_id, page_number).await?,
        "txt" => {
            logger::debug("ocr", "读取纯文本文件");
            let content = fs::read_to_string(&file_info.path)?;
            content
        }
        _ => {
            logger::error("ocr", &format!("不支持的文件类型: {}", file_info.file_type));
            return Err(anyhow!("不支持的文件类型"));
        }
    };
    
    // 保存 Markdown 到缓存
    if !meta_path.is_file() { return Err(anyhow!("文件已删除，取消保存 Markdown")); }
    fs::create_dir_all(&markdown_dir)?;
    fs::write(&md_file_path, &markdown_content)?;
    logger::info("ocr", &format!("页面 {} 转换完成，已保存到缓存", page_number));
    
    Ok(markdown_content)
}

/// 检查 PaddleOCR 是否已配置（通过配置文件）
fn is_paddle_ocr_configured(config: &crate::commands::AppConfig) -> bool {
    !config.paddle_ocr_url.is_empty() && !config.paddle_ocr_token.is_empty()
}

/// 使用配置中的 PaddleOCR 信息进行转换
async fn convert_pdf_with_paddle_ocr_config(
    file_path: &str,
    output_dir: &PathBuf,
    page_number: u32,
    config: &crate::commands::AppConfig,
) -> Result<String> {
    let client = PaddleOCRClient::new(&config.paddle_ocr_url, &config.paddle_ocr_token);
    
    // 只解析请求的单页
    let result = client.parse_pdf_page(file_path, page_number).await?;
    
    // 规范化 LaTeX 代码
    let normalized_content = normalize_latex(&result.markdown.text);
    
    // 保存当前页面（规范化后的内容）
    fs::create_dir_all(output_dir)?;
    let md_filename = output_dir.join(format!("{:04}_page.md", page_number));
    fs::write(&md_filename, &normalized_content)?;
    
    for (img_path, img_url) in &result.markdown.images {
        let relative = std::path::Path::new(img_path);
        if !relative.components().all(|part| matches!(part, std::path::Component::Normal(_))) {
            return Err(anyhow!("OCR 返回了无效的图片路径"));
        }
        let target = output_dir.join(relative);
        if let Some(parent) = target.parent() { fs::create_dir_all(parent)?; }
        let bytes = client.client.get(img_url).send().await?.error_for_status()?.bytes().await?;
        fs::write(target, &bytes)?;
    }

    Ok(normalized_content)
}

/// 使用 MinerU 转换 PDF 单页
async fn convert_pdf_with_mineru(
    _app_handle: &AppHandle,
    file_path: &str,
    output_dir: &PathBuf,
    page_number: u32,
    storage_path: Option<&str>,
) -> Result<String> {
    use crate::mineru_service::MineruService;
    use crate::logger;
    
    let service = MineruService::new();
    
    logger::info("ocr", &format!("使用 MinerU 转换 PDF 第 {} 页: {}", page_number, file_path));
    
    // 获取 MinerU 输出目录
    let mineru_output = output_dir.parent()
        .map(|p| p.join("mineru_output"))
        .unwrap_or_else(|| output_dir.clone());
    
    // 检查是否已有缓存的完整转换结果
    let pdf_name = std::path::Path::new(file_path)
        .file_stem()
        .and_then(|s| s.to_str())
        .unwrap_or("output");
    
    let cached_md = mineru_output.join(pdf_name).join("auto").join(format!("{}.md", pdf_name));
    
    let full_content = if cached_md.exists() {
        logger::debug("ocr", &format!("使用缓存的 Markdown 文件: {}", cached_md.display()));
        fs::read_to_string(&cached_md)?
    } else {
        logger::info("ocr", "缓存不存在，开始完整转换");
        // 需要先转换整个 PDF，传入存储路径
        let result = service.convert_pdf_full_with_storage(file_path, &mineru_output, storage_path).await?;
        if let Some(md_file) = result.first() {
            logger::info("ocr", &format!("MinerU 转换成功: {}", md_file));
            fs::read_to_string(md_file)?
        } else {
            logger::error("ocr", "MinerU 转换失败：未生成 Markdown 文件");
            return Err(anyhow!("MinerU 转换失败：未生成 Markdown 文件"));
        }
    };
    
    // 按页面分割内容
    let pages = crate::mineru_service::split_markdown_by_pages(&full_content);
    logger::debug("ocr", &format!("分割得到 {} 个页面", pages.len()));
    
    // 获取指定页面
    let page_content = if page_number as usize <= pages.len() {
        pages[page_number as usize - 1].clone()
    } else {
        // 如果页码超出范围，返回完整内容（可能是单页或未正确分割）
        if pages.len() == 1 {
            pages[0].clone()
        } else {
            logger::error("ocr", &format!("页码 {} 超出范围，总共 {} 页", page_number, pages.len()));
            return Err(anyhow!("页码 {} 超出范围", page_number));
        }
    };
    
    // 保存到缓存
    fs::create_dir_all(output_dir)?;
    let md_filename = output_dir.join(format!("{:04}_page.md", page_number));
    fs::write(&md_filename, &page_content)?;
    
    Ok(page_content)
}

/// 使用 PaddleOCR-VL 转换 PDF 单页
async fn convert_pdf_with_paddle_ocr(
    file_path: &str,
    output_dir: &PathBuf,
    page_number: u32,
) -> Result<String> {
    let client = PaddleOCRClient::from_env()?;
    
    // 只解析请求的单页
    let result = client.parse_pdf_page(file_path, page_number).await?;
    
    // 规范化 LaTeX 代码
    let normalized_content = normalize_latex(&result.markdown.text);
    
    // 保存当前页面（规范化后的内容）
    fs::create_dir_all(output_dir)?;
    let md_filename = output_dir.join(format!("{:04}_page.md", page_number));
    fs::write(&md_filename, &normalized_content)?;
    
    // 下载并保存图片
    for (img_path, img_url) in &result.markdown.images {
        let full_img_path = output_dir.join(img_path);
        if let Some(parent) = full_img_path.parent() {
            fs::create_dir_all(parent)?;
        }
        
        if let Ok(img_response) = client.client.get(img_url).send().await {
            if let Ok(img_bytes) = img_response.bytes().await {
                let _ = fs::write(&full_img_path, &img_bytes);
            }
        }
    }
    
    Ok(normalized_content)
}

/// 规范化 LaTeX 代码
fn normalize_latex(markdown: &str) -> String {
    use regex::Regex;
    
    let mut result = markdown.to_string();
    
    // 1. 修复独立的 \begin{...} 块，确保被 $$ 包裹
    let block_envs = ["aligned", "equation", "gather", "align", "split", "cases", "matrix", "pmatrix", "bmatrix", "vmatrix", "array"];
    
    for env in block_envs {
        // 匹配 \begin{env}...\end{env} 块
        let pattern = format!(r"\\begin\{{{}\}}([\s\S]*?)\\end\{{{}\}}", env, env);
        if let Ok(re) = Regex::new(&pattern) {
            result = re.replace_all(&result, |caps: &regex::Captures| {
                let content = &caps[0];
                // 检查是否已经被 $$ 包裹
                let before_pos = result.find(content).unwrap_or(0);
                let before = &result[..before_pos];
                let is_wrapped = before.ends_with("$$") || before.ends_with("$$ ") || before.ends_with("$$\n");
                
                if !is_wrapped {
                    format!("\n$$\n{}\n$$\n", content)
                } else {
                    content.to_string()
                }
            }).to_string();
        }
    }
    
    // 2. 清理多余的 $$ 符号
    result = result.replace("$$$$", "$$");
    result = result.replace("$$\n$$", "$$");
    
    // 3. 修复公式中的中文标点
    if let Ok(re) = Regex::new(r"(\$[^$]+)。([^$]*\$)") {
        result = re.replace_all(&result, "$1.$2").to_string();
    }
    if let Ok(re) = Regex::new(r"(\$[^$]+)，([^$]*\$)") {
        result = re.replace_all(&result, "$1,$2").to_string();
    }
    
    // 4. 修复百分号（在数字后）
    if let Ok(re) = Regex::new(r"(\d)%(?!\s*\$)") {
        result = re.replace_all(&result, r"$1\%").to_string();
    }
    if let Ok(re) = Regex::new(r"(\d)％") {
        result = re.replace_all(&result, r"$1\%").to_string();
    }
    
    // 5. 确保 $$ 块前后有换行
    if let Ok(re) = Regex::new(r"([^\n\s])\$\$") {
        result = re.replace_all(&result, "$1\n$$").to_string();
    }
    if let Ok(re) = Regex::new(r"\$\$([^\n\s$])") {
        result = re.replace_all(&result, "$$\n$1").to_string();
    }
    
    // 6. 清理多余的空行
    if let Ok(re) = Regex::new(r"\n{3,}") {
        result = re.replace_all(&result, "\n\n").to_string();
    }
    
    // 7. 修复 \times 格式
    if let Ok(re) = Regex::new(r"\\times(\d)") {
        result = re.replace_all(&result, r"\times $1").to_string();
    }
    if let Ok(re) = Regex::new(r"(\d)\\times") {
        result = re.replace_all(&result, r"$1 \times").to_string();
    }
    
    result
}

/// 将 PDF 页面转换为 Markdown（简单文本提取，不使用 OCR）
async fn convert_pdf_page_to_markdown(file_path: &str, page_number: u32) -> Result<String> {
    // 尝试提取 PDF 文本
    let doc = lopdf::Document::load(file_path)?;
    let pages = doc.get_pages();
    
    if let Some((_, &page_id)) = pages.iter().nth(page_number as usize - 1) {
        let text = extract_pdf_text(&doc, page_id)?;
        if !text.trim().is_empty() {
            return Ok(format_as_markdown(&text));
        }
    }
    
    // 如果无法提取文本，返回提示
    Ok(format!(
        "# 第 {} 页\n\n> 此页面需要 OCR 识别。\n\n*提示：请在 `.env` 文件中配置 PaddleOCR-VL API 以启用智能文档解析。*\n\n```\nPADDLE_OCR_API_URL=your-api-url\nPADDLE_OCR_TOKEN=your-token\n```",
        page_number
    ))
}

/// 提取 PDF 文本
fn extract_pdf_text(doc: &lopdf::Document, page_id: lopdf::ObjectId) -> Result<String> {
    let mut text = String::new();
    
    if let Ok(content) = doc.get_page_content(page_id) {
        let content_str = String::from_utf8_lossy(&content);
        
        for line in content_str.lines() {
            if line.contains("Tj") || line.contains("TJ") {
                if let Some(start) = line.find('(') {
                    if let Some(end) = line.rfind(')') {
                        let extracted = &line[start + 1..end];
                        text.push_str(extracted);
                        text.push('\n');
                    }
                }
            }
        }
    }
    
    Ok(text)
}

/// 格式化为 Markdown
fn format_as_markdown(text: &str) -> String {
    let mut markdown = String::new();
    let lines: Vec<&str> = text.lines().collect();
    
    for line in lines {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            markdown.push_str("\n\n");
            continue;
        }
        
        // 识别标题
        if trimmed.len() < 50 && !trimmed.ends_with('。') && !trimmed.ends_with(',') {
            if trimmed.starts_with("第") && (trimmed.contains("章") || trimmed.contains("节")) {
                markdown.push_str(&format!("## {}\n\n", trimmed));
            } else {
                markdown.push_str(trimmed);
                markdown.push('\n');
            }
        } else {
            markdown.push_str(trimmed);
            markdown.push('\n');
        }
    }
    
    markdown
}

/// 获取已缓存的 Markdown 内容
pub async fn get_markdown_content(
    app_handle: &AppHandle,
    file_id: &str,
    page_number: u32,
) -> Result<String> {
    let file_path = get_file_storage_path(app_handle, file_id);
    let markdown_dir = file_path.join("markdown");
    let md_file_name = format!("{:04}_page.md", page_number);
    let md_file_path = markdown_dir.join(&md_file_name);
    
    if md_file_path.exists() {
        fs::read_to_string(&md_file_path).map_err(|e| anyhow!("读取失败: {}", e))
    } else {
        convert_page_to_markdown(app_handle, file_id, page_number).await
    }
}

/// 获取 Markdown 源码
pub async fn get_markdown_source(
    app_handle: &AppHandle,
    file_id: &str,
    page_number: u32,
) -> Result<String> {
    get_markdown_content(app_handle, file_id, page_number).await
}

/// 清除 Markdown 缓存
pub async fn clear_markdown_cache(
    app_handle: &AppHandle,
    file_id: &str,
    page_number: Option<u32>,
) -> Result<()> {
    let file_path = get_file_storage_path(app_handle, file_id);
    let markdown_dir = file_path.join("markdown");
    
    if !markdown_dir.exists() {
        return Ok(());
    }
    
    match page_number {
        Some(page) => {
            // 删除指定页面的缓存
            let md_file_name = format!("{:04}_page.md", page);
            let md_file_path = markdown_dir.join(&md_file_name);
            if md_file_path.exists() {
                fs::remove_file(&md_file_path)?;
            }
            let question_page_dir = markdown_dir.join("question_pages").join(format!("{:04}", page));
            if question_page_dir.exists() {
                fs::remove_dir_all(question_page_dir)?;
            }
        }
        None => {
            // 删除所有缓存
            fs::remove_dir_all(&markdown_dir)?;
        }
    }
    
    Ok(())
}

/// 旧版 OCR 服务客户端（兼容保留）
pub struct OCRClient {
    client: Client,
    api_url: String,
}

impl OCRClient {
    pub fn new(api_url: &str) -> Self {
        Self {
            client: Client::new(),
            api_url: api_url.to_string(),
        }
    }
    
    pub async fn recognize(&self, image_data: &[u8]) -> Result<Vec<OCRResult>> {
        let base64_image = general_purpose::STANDARD.encode(image_data);
        
        let request = OCRRequest {
            image: base64_image,
        };
        
        let response = self
            .client
            .post(&self.api_url)
            .json(&request)
            .send()
            .await?;
        
        if !response.status().is_success() {
            return Err(anyhow!("OCR 请求失败"));
        }
        
        let ocr_response: OCRResponse = response.json().await?;
        Ok(ocr_response.results)
    }
}

#[cfg(test)]
mod question_page_tests {
    use super::*;
    use lopdf::{dictionary, Object, Stream};

    #[test]
    fn single_page_pdf_preserves_inherited_font_and_excludes_other_page() {
        let mut doc = Document::with_version("1.5");
        let pages_id = doc.new_object_id();
        let font_id = doc.add_object(dictionary! {"Type" => "Font", "Subtype" => "Type1", "BaseFont" => "Helvetica"});
        let mut kids = Vec::new();
        for text in ["first page", "second page"] {
            let content = doc.add_object(Stream::new(dictionary! {}, format!("BT /F1 12 Tf ({}) Tj ET", text).into_bytes()));
            let page = doc.add_object(dictionary! {"Type" => "Page", "Parent" => pages_id, "Contents" => content});
            kids.push(Object::Reference(page));
        }
        doc.objects.insert(pages_id, dictionary! {
            "Type" => "Pages", "Kids" => kids, "Count" => 2,
            "MediaBox" => vec![0.into(), 0.into(), 600.into(), 800.into()],
            "Resources" => dictionary! {"Font" => dictionary! {"F1" => font_id}},
        }.into());
        let catalog = doc.add_object(dictionary! {"Type" => "Catalog", "Pages" => pages_id});
        doc.trailer.set("Root", catalog);
        let directory = tempfile::tempdir().unwrap();
        let source = directory.path().join("source.pdf");
        doc.save(&source).unwrap();
        let bytes = extract_pdf_single_page(source.to_str().unwrap(), 2).unwrap();
        let page = Document::load_mem(&bytes).unwrap();
        assert_eq!(page.get_pages().len(), 1);
        let text = page.extract_text(&[1]).unwrap();
        assert!(text.contains("second page"), "{}", text);
        assert!(!text.contains("first page"));
        assert!(extract_pdf_single_page(source.to_str().unwrap(), 0).is_err());
        assert!(extract_pdf_single_page(source.to_str().unwrap(), 3).is_err());
    }
}
