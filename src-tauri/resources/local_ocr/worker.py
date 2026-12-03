"""Offline, app-owned OCR worker. One JSON request/response per line on stdio."""
import argparse
import atexit
import contextlib
from functools import partial
import json
import os
from pathlib import Path
import sys
import tempfile
import time


def load_pipeline(root, manifest):
    os.environ["HF_HUB_OFFLINE"] = "1"
    os.environ["TRANSFORMERS_OFFLINE"] = "1"
    os.environ["PADDLE_PDX_DISABLE_MODEL_SOURCE_CHECK"] = "True"
    os.environ["HF_HOME"] = str(root / "cache" / "huggingface")
    import torch
    from paddlex.inference import create_pipeline, load_pipeline_config
    if not torch.cuda.is_available():
        raise RuntimeError("CUDA 不可用，请检查 NVIDIA 驱动")
    torch.set_num_threads(min(os.cpu_count() or 4, 8))
    config = load_pipeline_config("PaddleOCR-VL-1.6")
    config["batch_size"] = 1
    config["use_queues"] = False
    config["SubModules"]["LayoutDetection"]["batch_size"] = 1
    config["SubModules"]["LayoutDetection"]["model_dir"] = str(root / "models" / "layout")
    config["SubModules"]["LayoutDetection"]["engine"] = "transformers"
    config["SubModules"]["LayoutDetection"]["engine_config"] = {"dtype": "float32", "device_type": "cpu"}
    config["SubModules"]["VLRecognition"]["batch_size"] = manifest["recognition_batch_size"]
    config["SubModules"]["VLRecognition"]["model_dir"] = str(root / "models" / "recognition")
    config["SubModules"]["VLRecognition"]["engine"] = "transformers"
    config["SubModules"]["VLRecognition"]["engine_config"] = {
        "dtype": "bfloat16", "device_type": "gpu", "device_id": 0,
        "attn_implementation": "sdpa", "trust_remote_code": False,
        "generation_config": {"max_new_tokens": manifest["max_new_tokens"], "do_sample": False, "use_cache": True}
    }
    # PaddleX is the official pipeline used by PaddleOCR. Passing no global device
    # preserves the per-module CPU/GPU selection instead of overriding both.
    pipeline = create_pipeline(config=config, engine="transformers", device=None)
    if manifest["recognition_batch_size"] > 1:
        # PaddleX 3.7.2 omits padding in its Transformers adapter. Image blocks
        # have different token lengths; left padding preserves decoder positions.
        pipeline.vl_rec_model.processor.tokenizer.padding_side = "left"
        pipeline.vl_rec_model.preprocess_images = partial(pipeline.vl_rec_model.preprocess_images, padding=True)
    atexit.register(pipeline.close)
    return pipeline


def recognize(pipeline, path, page_number, manifest, heading_only=False, image_output=None):
    import pymupdf
    import torch
    source = Path(path).resolve(strict=True)
    started = time.monotonic()
    torch.cuda.reset_peak_memory_stats()
    with tempfile.TemporaryDirectory(prefix="booq-ocr-") as temporary:
        if source.suffix.lower() == ".pdf":
            with pymupdf.open(source) as doc:
                if page_number < 1 or page_number > len(doc):
                    raise ValueError(f"页码超出范围：1–{len(doc)}")
                page = doc[page_number - 1]
                scale = min(manifest["render_dpi"] / 72, manifest["max_image_edge"] / max(page.rect.width, page.rect.height))
                image_path = Path(temporary) / "page.png"
                clip = page.rect
                if heading_only:
                    clip = pymupdf.Rect(clip.x0, clip.y0, clip.x1, clip.y0 + clip.height * manifest["heading_crop_ratio"])
                page.get_pixmap(matrix=pymupdf.Matrix(scale, scale), alpha=False, clip=clip).save(image_path)
        else:
            if page_number != 1:
                raise ValueError("图片文件只有一页")
            image_path = source
        options = {"max_new_tokens": manifest["heading_max_new_tokens"] if heading_only else manifest["max_new_tokens"]}
        if heading_only:
            options["markdown_ignore_labels"] = []
            options.update(use_layout_detection=False, prompt_label="ocr")
        results = list(pipeline.predict(str(image_path), **options))
        pages = [result.markdown for result in results]
        texts = [page["markdown_texts"] for page in pages]
        if image_output:
            output = Path(image_output)
            for page in pages:
                for name, image in page["markdown_images"].items():
                    relative = Path(name)
                    if relative.is_absolute() or relative.drive or ".." in relative.parts:
                        raise ValueError("OCR 返回了无效的图片路径")
                    target = output / relative
                    target.parent.mkdir(parents=True, exist_ok=True)
                    image.save(target)
        markdown = "\n\n".join(texts).strip()
        if not markdown and not heading_only:
            raise RuntimeError("本页未识别到文本")
    return {"ok": True, "markdown": markdown, "seconds": time.monotonic() - started,
            "peak_gpu_mb": round(torch.cuda.max_memory_allocated() / 1024**2),
            "peak_reserved_gpu_mb": round(torch.cuda.max_memory_reserved() / 1024**2),
            "layout_device": pipeline.layout_det_model.device,
            "recognition_device": pipeline.vl_rec_model.device,
            "gpu": torch.cuda.get_device_name(0)}


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument("--root", type=Path, required=True)
    parser.add_argument("--input", type=Path)
    parser.add_argument("--page", type=int, default=1)
    parser.add_argument("--heading", action="store_true")
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    root = args.root.resolve()
    manifest = json.loads((root / "manifest.json").read_text(encoding="utf-8"))
    with contextlib.redirect_stdout(sys.stderr):
        pipeline = load_pipeline(root, manifest)
    if args.input:
        with contextlib.redirect_stdout(sys.stderr):
            result = recognize(pipeline, args.input, args.page, manifest, args.heading)
        if args.output:
            args.output.write_text(json.dumps(result, ensure_ascii=False, indent=2), encoding="utf-8")
        print(json.dumps(result, ensure_ascii=False), flush=True)
        return
    print(json.dumps({"ok": True, "type": "ready"}), flush=True)
    for line in sys.stdin:
        try:
            request = json.loads(line)
            with contextlib.redirect_stdout(sys.stderr):
                result = recognize(pipeline, request["file_path"], int(request["page_number"]), manifest,
                                   request.get("operation") == "heading", request.get("image_output"))
        except Exception as error:
            import traceback
            traceback.print_exc(file=sys.stderr)
            result = {"ok": False, "error": str(error)}
        print(json.dumps(result, ensure_ascii=False), flush=True)


if __name__ == "__main__":
    try:
        main()
    except Exception as error:
        import traceback
        traceback.print_exc(file=sys.stderr)
        print(json.dumps({"ok": False, "error": str(error)}, ensure_ascii=False), flush=True)
        sys.exit(1)
