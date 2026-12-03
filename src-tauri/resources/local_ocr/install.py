"""Install the app-owned OCR environment without changing the user's Python packages."""
import argparse
import json
import os
from pathlib import Path
import shutil
import subprocess
import sys
import time


def emit(stage, message, **details):
    print(json.dumps({"stage": stage, "message": message, **details}, ensure_ascii=False), flush=True)


def run(arguments, stage):
    emit(stage, "正在执行：" + " ".join(map(str, arguments[:4])))
    with subprocess.Popen(list(map(str, arguments)), stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                          text=True, encoding="utf-8", errors="replace",
                          creationflags=subprocess.CREATE_NO_WINDOW if os.name == "nt" else 0) as process:
        for line in process.stdout:
            if line.strip():
                try:
                    event = json.loads(line)
                except json.JSONDecodeError:
                    event = None
                if isinstance(event, dict) and "stage" in event and "message" in event:
                    emit(event["stage"], event["message"], **{key: value for key, value in event.items() if key not in {"stage", "message"}})
                else:
                    emit(stage, line.strip())
        code = process.wait()
        if code:
            raise RuntimeError(f"{stage} 失败，退出码 {code}")


def download(root, manifest):
    from huggingface_hub import snapshot_download
    from tqdm.auto import tqdm

    class Progress(tqdm):
        last_report = 0.0

        def display(self, *args, **kwargs):
            pass  # Only structured progress is sent to the app, without terminal redraws.

        def update(self, amount=1):
            result = super().update(amount)
            now = time.monotonic()
            if now - self.last_report > 1:
                self.last_report = now
                emit("download", str(self.desc or "下载模型"), completed=self.n, total=self.total)
            return result

    for model in manifest["models"]:
        emit("download", f"从 Hugging Face 下载 {model['repo']}（固定版本 {model['revision'][:8]}）")
        snapshot_download(model["repo"], revision=model["revision"],
                          local_dir=root / "models" / model["role"], max_workers=2,
                          allow_patterns=["*.json", "*.safetensors", "*.model", "*.jinja", "*.yml", "LICENSE"],
                          tqdm_class=Progress)
    import torch
    from paddleocr import PaddleOCRVL  # validates the actual installed pipeline
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA 不可用：请检查 NVIDIA 显卡驱动，当前部署要求 NVIDIA GPU")
    tensor = torch.ones(1, device="cuda") + 1
    if tensor.item() != 2:
        raise RuntimeError("GPU 运行检查失败")
    del tensor
    torch.cuda.empty_cache()
    result = {"schema_version": manifest["schema_version"], "models": manifest["models"],
              "torch": torch.__version__, "gpu": torch.cuda.get_device_name(0), "installed_at": time.time()}
    temporary = root / "installed.json.tmp"
    temporary.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
    temporary.replace(root / "installed.json")
    emit("complete", "环境、模型和 CUDA 检查完成", gpu=result["gpu"])


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--download-only", action="store_true")
    args = parser.parse_args()
    root = args.root.resolve()
    root.mkdir(parents=True, exist_ok=True)
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
    os.environ["HF_HOME"] = str(root / "cache" / "huggingface")
    os.environ["PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK"] = "True"
    os.environ["PYTHONUTF8"] = "1"
    os.environ["PYTHONUNBUFFERED"] = "1"
    if args.download_only:
        download(root, manifest)
        return
    uv = shutil.which("uv")
    if not uv:
        raise RuntimeError("未找到 uv，请先安装 uv 并重新打开 APP")
    python = root / "venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
    if not python.exists():
        run([uv, "venv", "--python", manifest["python"], root / "venv"], "environment")
    run([uv, "pip", "install", "--python", python,
         f"torch=={manifest['torch']}", f"torchvision=={manifest['torchvision']}",
         "--index-url", manifest["torch_index"]], "pytorch")
    run([uv, "pip", "install", "--python", python, *manifest["packages"],
         "--index-url", "https://pypi.org/simple"], "dependencies")
    run([python, "-u", Path(__file__).resolve(), "--root", root, "--download-only"], "models")


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        emit("error", str(error))
        sys.exit(1)
