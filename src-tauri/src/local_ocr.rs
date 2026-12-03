use anyhow::{anyhow, Context, Result};
use once_cell::sync::Lazy;
use serde::Serialize;
use serde_json::{json, Value};
use std::{fs, io::{BufRead, BufReader, Write}, path::{Path, PathBuf}, process::{Child, ChildStdin, ChildStdout, Command, Stdio}, sync::{Mutex, atomic::{AtomicBool, Ordering}}};
use tauri::AppHandle;

const MANIFEST: &str = include_str!("../resources/local_ocr/manifest.json");
const INSTALLER: &str = include_str!("../resources/local_ocr/install.py");
const WORKER: &str = include_str!("../resources/local_ocr/worker.py");
static INSTALL: Lazy<Mutex<Option<Child>>> = Lazy::new(|| Mutex::new(None));
static PROCESS: Lazy<Mutex<Option<Child>>> = Lazy::new(|| Mutex::new(None));
static IO: Lazy<Mutex<Option<WorkerIo>>> = Lazy::new(|| Mutex::new(None));
static PROGRESS: Lazy<Mutex<Progress>> = Lazy::new(|| Mutex::new(Progress::default()));
static CLOSING: AtomicBool = AtomicBool::new(false);

struct WorkerIo { pid: u32, input: ChildStdin, output: BufReader<ChildStdout> }

#[derive(Default, Clone, Serialize)]
pub struct Progress {
    deploying: bool,
    stage: String,
    message: String,
    logs: Vec<String>,
    completed: Option<f64>,
    total: Option<f64>,
}

#[derive(Serialize)]
pub struct LocalOcrStatus {
    installed: bool,
    enabled: bool,
    running: bool,
    directory: String,
    model: String,
    gpu: String,
    progress: Progress,
}

fn command(program: impl AsRef<std::ffi::OsStr>) -> Command {
    let mut command = Command::new(program);
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::process::CommandExt;
        command.creation_flags(0x08000000);
    }
    command
}

fn root(app: &AppHandle) -> PathBuf {
    let config = crate::config::get_config_sync(app);
    if config.local_ocr_directory.is_empty() {
        app.path_resolver().app_data_dir().unwrap().join("local-ocr")
    } else { PathBuf::from(config.local_ocr_directory) }
}

fn python(directory: &Path) -> PathBuf {
    directory.join("venv").join(if cfg!(windows) { "Scripts/python.exe" } else { "bin/python" })
}

fn installed(directory: &Path) -> bool {
    let Ok(text) = fs::read_to_string(directory.join("installed.json")) else { return false; };
    let Ok(record) = serde_json::from_str::<Value>(&text) else { return false; };
    let manifest: Value = serde_json::from_str(MANIFEST).unwrap();
    record["models"] == manifest["models"] && python(directory).exists()
        && ["layout", "recognition"].iter().all(|role| directory.join("models").join(role).join("model.safetensors").is_file())
        && ["layout/config.json", "layout/preprocessor_config.json", "layout/inference.yml",
            "recognition/config.json", "recognition/tokenizer.json", "recognition/tokenizer_config.json",
            "recognition/preprocessor_config.json", "recognition/inference.yml"]
            .iter().all(|file| directory.join("models").join(file).is_file())
}

fn write_scripts(directory: &Path) -> Result<()> {
    fs::create_dir_all(directory)?;
    for (name, content) in [("manifest.json", MANIFEST), ("install.py", INSTALLER), ("worker.py", WORKER)] {
        fs::write(directory.join(name), content)?;
    }
    Ok(())
}

fn update(stage: &str, message: &str, completed: Option<f64>, total: Option<f64>) {
    let mut progress = PROGRESS.lock().unwrap();
    progress.stage = stage.into();
    progress.message = message.into();
    progress.completed = completed;
    progress.total = total;
    progress.logs.push(message.into());
    if progress.logs.len() > 200 { progress.logs.remove(0); }
}

fn running() -> bool {
    let mut process = PROCESS.lock().unwrap();
    process.as_mut().is_some_and(|child| matches!(child.try_wait(), Ok(None)))
}

pub fn status(app: &AppHandle) -> LocalOcrStatus {
    let directory = root(app);
    let gpu = command("nvidia-smi").args(["--query-gpu=name,memory.total,memory.free", "--format=csv,noheader"])
        .output().ok().filter(|output| output.status.success())
        .map(|output| String::from_utf8_lossy(&output.stdout).trim().to_string()).unwrap_or_else(|| "未检测到 NVIDIA GPU".into());
    LocalOcrStatus { installed: installed(&directory), enabled: crate::config::get_config_sync(app).local_ocr_enabled,
        running: running(), directory: directory.to_string_lossy().into_owned(), model: "PaddleOCR-VL-1.6 + PP-DocLayoutV3".into(),
        gpu, progress: PROGRESS.lock().unwrap().clone() }
}

pub fn install(app: AppHandle) -> Result<()> {
    let mut progress = PROGRESS.lock().unwrap();
    if progress.deploying { return Err(anyhow!("部署正在进行中")); }
    let directory = root(&app);
    write_scripts(&directory)?;
    stop_worker()?;
    let mut child = command("python").args(["-u"]).arg(directory.join("install.py")).arg("--root").arg(&directory)
        .env("PYTHONUTF8", "1").env("PYTHONUNBUFFERED", "1").stdin(Stdio::null()).stdout(Stdio::piped())
        .stderr(Stdio::from(fs::File::create(directory.join("install-error.log"))?)).spawn().context("无法启动 Python 部署程序")?;
    let stdout = child.stdout.take().unwrap();
    *INSTALL.lock().unwrap() = Some(child);
    *progress = Progress { deploying: true, stage: "environment".into(), message: "正在准备本地 OCR 部署...".into(), ..Progress::default() };
    drop(progress);
    tauri::async_runtime::spawn(async move {
        let result = tauri::async_runtime::spawn_blocking(move || -> Result<()> {
            for line in BufReader::new(stdout).lines() {
                let line = line?;
                if let Ok(event) = serde_json::from_str::<Value>(&line) {
                    update(event["stage"].as_str().unwrap_or("install"), event["message"].as_str().unwrap_or(&line), event["completed"].as_f64(), event["total"].as_f64());
                } else { update("install", &line, None, None); }
            }
            let mut child = INSTALL.lock().unwrap().take().ok_or_else(|| anyhow!("部署已取消"))?;
            let result = child.wait()?;
            if !result.success() { return Err(anyhow!("部署失败（退出码 {:?}），请查看部署日志后重试", result.code())); }
            Ok(())
        }).await;
        match result {
            Ok(Ok(())) => {
                let mut config = crate::config::get_config_sync(&app);
                config.local_ocr_enabled = true;
                match crate::config::save_config(&app, config).await {
                    Ok(()) => update("complete", "部署完成并已启用；模型会在识别时按需加载", None, None),
                    Err(error) => update("error", &format!("模型已安装，但启用配置保存失败：{}", error), None, None),
                }
            }
            Ok(Err(error)) => update("error", &error.to_string(), None, None),
            Err(error) => update("error", &error.to_string(), None, None),
        }
        PROGRESS.lock().unwrap().deploying = false;
    });
    Ok(())
}

fn kill(child: &mut Child) -> Result<()> {
    if child.try_wait()?.is_some() { return Ok(()); }
    #[cfg(target_os = "windows")]
    {
        let status = command("taskkill").args(["/PID", &child.id().to_string(), "/T", "/F"]).stdout(Stdio::null()).stderr(Stdio::null()).status()?;
        if !status.success() && child.try_wait()?.is_none() { return Err(anyhow!("无法停止本 APP 启动的 OCR 进程")); }
    }
    #[cfg(not(target_os = "windows"))]
    child.kill()?;
    child.wait()?;
    Ok(())
}

pub fn cancel_install() -> Result<()> {
    let mut slot = INSTALL.lock().unwrap();
    if let Some(child) = slot.as_mut() { kill(child)?; }
    slot.take();
    drop(slot);
    update("cancelled", "部署已取消，已下载文件保留，可再次部署继续下载", None, None);
    Ok(())
}

pub fn stop_worker() -> Result<()> {
    let mut process = PROCESS.lock().unwrap();
    if let Some(child) = process.as_mut() { kill(child)?; }
    process.take();
    if let Ok(mut io) = IO.try_lock() { io.take(); }
    Ok(())
}

pub fn shutdown() {
    CLOSING.store(true, Ordering::Release);
    if let Err(error) = cancel_install() { crate::logger::warn("local-ocr", &error.to_string()); }
    if let Err(error) = stop_worker() { crate::logger::warn("local-ocr", &error.to_string()); }
}

pub async fn set_enabled(app: &AppHandle, enabled: bool) -> Result<()> {
    if enabled && !installed(&root(app)) { return Err(anyhow!("请先完成本地 OCR 部署")); }
    if !enabled { stop_worker()?; }
    let mut config = crate::config::get_config_sync(app);
    config.local_ocr_enabled = enabled;
    crate::config::save_config(app, config).await
}

fn response(output: &mut BufReader<ChildStdout>) -> Result<Value> {
    let mut line = String::new();
    if output.read_line(&mut line)? == 0 { return Err(anyhow!("本地 OCR 进程已退出，请查看部署目录的 worker.log")); }
    let response: Value = serde_json::from_str(&line).context("本地 OCR 返回了无效响应")?;
    if response["ok"] != true { return Err(anyhow!("{}", response["error"].as_str().unwrap_or("本地 OCR 识别失败"))); }
    Ok(response)
}

pub async fn recognize(app: &AppHandle, file_path: &str, page_number: u32) -> Result<String> {
    request(app, file_path, page_number, "page", None).await
}

pub async fn recognize_heading(app: &AppHandle, file_path: &str, page_number: u32) -> Result<String> {
    request(app, file_path, page_number, "heading", None).await
}

pub async fn recognize_with_images(app: &AppHandle, file_path: &str, page_number: u32, output: &Path) -> Result<String> {
    request(app, file_path, page_number, "page", Some(output.to_path_buf())).await
}

pub async fn render_pdf_page(app: &AppHandle, file_path: &str, page_number: u32) -> Result<String> {
    use base64::{engine::general_purpose::STANDARD, Engine};
    let interpreter = python(&root(app));
    if !interpreter.is_file() { return Err(anyhow!("请先在工具部署中安装本地 OCR 的 PDF 渲染环境")); }
    let file_path = file_path.to_owned();
    tauri::async_runtime::spawn_blocking(move || -> Result<String> {
        let output = command(interpreter).args(["-c", r#"
import sys
import pymupdf
with pymupdf.open(sys.argv[1]) as document:
    page = document[int(sys.argv[2]) - 1]
    scale = min(3, 2200 / max(page.rect.width, page.rect.height))
    bitmap = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
    sys.stdout.buffer.write(bitmap.tobytes("jpeg", jpg_quality=88))
"#, &file_path, &page_number.to_string()]).output()?;
        if !output.status.success() || output.stdout.is_empty() {
            return Err(anyhow!("无法渲染教材第 {} 页", page_number));
        }
        Ok(format!("data:image/jpeg;base64,{}", STANDARD.encode(output.stdout)))
    }).await?
}

pub async fn render_legacy_crop(app: &AppHandle, file_path: &str, page: u32, bounds: [u32; 4]) -> Result<Vec<u8>> {
    let interpreter = python(&root(app));
    if !interpreter.is_file() { return Err(anyhow!("请先安装本地 OCR 的 PDF 渲染环境")); }
    let file_path = file_path.to_owned();
    // Legacy PaddleOCR paths encode pixel coordinates in its 220 DPI, 2600 px input.
    tauri::async_runtime::spawn_blocking(move || -> Result<Vec<u8>> {
        let output = command(interpreter).args(["-c", r#"
import sys
import pymupdf
from PIL import Image
with pymupdf.open(sys.argv[1]) as document:
    page = document[int(sys.argv[2]) - 1]
    scale = min(220 / 72, 2600 / max(page.rect.width, page.rect.height))
    pix = page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False)
    x0, y0, x1, y1 = map(int, sys.argv[3:])
    if not (0 <= x0 < x1 <= pix.width and 0 <= y0 < y1 <= pix.height):
        raise ValueError("invalid legacy crop")
    image = Image.frombytes("RGB", (pix.width, pix.height), pix.samples)
    image.crop((x0, y0, x1, y1)).save(sys.stdout.buffer, format="JPEG", quality=92)
"#, &file_path, &page.to_string()])
            .args(bounds.map(|value| value.to_string())).output()?;
        if !output.status.success() || !output.stdout.starts_with(&[0xff, 0xd8]) {
            return Err(anyhow!("无法恢复第 {} 页的旧插图", page));
        }
        Ok(output.stdout)
    }).await?
}

async fn request(app: &AppHandle, file_path: &str, page_number: u32, operation: &str, image_output: Option<PathBuf>) -> Result<String> {
    if CLOSING.load(Ordering::Acquire) { return Err(anyhow!("应用正在关闭")); }
    if !crate::config::get_config_sync(app).local_ocr_enabled { return Err(anyhow!("本地 OCR 尚未启用")); }
    let directory = root(app);
    if !installed(&directory) { return Err(anyhow!("本地 OCR 文件不完整，请在工具部署中重新部署")); }
    let file_path = file_path.to_string();
    let operation = operation.to_string();
    tauri::async_runtime::spawn_blocking(move || -> Result<String> {
        let mut slot = IO.lock().unwrap();
        if CLOSING.load(Ordering::Acquire) { return Err(anyhow!("应用正在关闭")); }
        let pid = PROCESS.lock().unwrap().as_ref().map(|child| child.id());
        if !running() || slot.as_ref().map(|io| io.pid) != pid {
            slot.take();
            write_scripts(&directory)?;
            let log = fs::OpenOptions::new().create(true).append(true).open(directory.join("worker.log"))?;
            let mut child = command(python(&directory)).arg("-u").arg(directory.join("worker.py")).arg("--root").arg(&directory)
                .env("PYTHONUTF8", "1").stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::from(log)).spawn()?;
            let input = child.stdin.take().unwrap();
            let output = BufReader::new(child.stdout.take().unwrap());
            let pid = child.id();
            *PROCESS.lock().unwrap() = Some(child);
            *slot = Some(WorkerIo { pid, input, output });
            response(&mut slot.as_mut().unwrap().output).map_err(|error| anyhow!("加载本地 OCR 模型失败：{:#}", error))?;
        }
        let io = slot.as_mut().unwrap();
        writeln!(io.input, "{}", json!({"file_path": file_path, "page_number": page_number, "operation": operation, "image_output": image_output}))?;
        io.input.flush()?;
        let result = response(&mut io.output)?;
        result["markdown"].as_str().map(str::to_string).ok_or_else(|| anyhow!("本地 OCR 返回内容为空"))
    }).await?
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn partial_download_is_not_reported_as_installed() {
        let temp = tempfile::tempdir().unwrap();
        assert!(!installed(temp.path()));
        let manifest: Value = serde_json::from_str(MANIFEST).unwrap();
        fs::write(temp.path().join("installed.json"), json!({"models": manifest["models"]}).to_string()).unwrap();
        assert!(!installed(temp.path()));
        let python = python(temp.path());
        fs::create_dir_all(python.parent().unwrap()).unwrap();
        fs::write(python, "test fixture").unwrap();
        for file in ["layout/model.safetensors", "recognition/model.safetensors", "layout/config.json", "layout/preprocessor_config.json", "layout/inference.yml",
            "recognition/config.json", "recognition/tokenizer.json", "recognition/tokenizer_config.json", "recognition/preprocessor_config.json", "recognition/inference.yml"] {
            let path = temp.path().join("models").join(file);
            fs::create_dir_all(path.parent().unwrap()).unwrap();
            fs::write(path, "test fixture").unwrap();
        }
        assert!(installed(temp.path()));
        fs::remove_file(temp.path().join("models/recognition/tokenizer.json")).unwrap();
        assert!(!installed(temp.path()));
    }
}
