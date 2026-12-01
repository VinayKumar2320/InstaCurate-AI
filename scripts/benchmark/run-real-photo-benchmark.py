#!/usr/bin/env python3
"""
Real-world JPEG benchmark for InstaCurate AI across 50, 100, 250, 500, and 1,000 real photographs.
Downloads 50 public CC0 sample JPEGs (picsum.photos) into /tmp/instacurate-real-photos/ (never committed),
creates realistic test sets up to 1,000 JPEGs, and measures every stage separately:
decode, thumbnail resize, quality analysis, ONNX inference, duplicate detection, event clustering,
ranking/3-draft generation (via Node TypeScript engine), export rendering, peak memory, and storage.
"""
import json
import os
import platform
import resource
import subprocess
import time
import urllib.request
from pathlib import Path

import numpy as np
import onnxruntime as ort
from PIL import Image, ImageFilter

BENCH_DIR = Path("/tmp/instacurate-real-photos")
SCALES = [50, 100, 250, 500, 1000]


def ensure_50_real_jpegs() -> list[Path]:
    BENCH_DIR.mkdir(parents=True, exist_ok=True)
    paths = []
    for i in range(1, 51):
        p = BENCH_DIR / f"real_{i:03d}.jpg"
        if not p.exists() or p.stat().st_size < 5000:
            # Stable seed URLs from picsum.photos (public sample photography)
            url = f"https://picsum.photos/seed/instacurate{i}/1080/1350.jpg"
            req = urllib.request.Request(url, headers={"User-Agent": "InstaCurateAI-Benchmark/1.0"})
            with urllib.request.urlopen(req, timeout=20) as resp:
                p.write_bytes(resp.read())
        paths.append(p)
    return paths


def prepare_scale_files(base50: list[Path], count: int) -> list[Path]:
    if count <= len(base50):
        return base50[:count]
    scale_dir = BENCH_DIR / f"set_{count}"
    scale_dir.mkdir(exist_ok=True)
    out = []
    for i in range(count):
        src = base50[i % len(base50)]
        if i < 50:
            out.append(src)
        else:
            dst = scale_dir / f"img_{i:04d}.jpg"
            if not dst.exists():
                # Create slightly distinct JPEG variant (or exact copy every 10th as realistic burst)
                if i % 10 == 0:
                    dst.write_bytes(src.read_bytes())
                else:
                    with Image.open(src) as im:
                        # Subtle crop/shift so perceptual hash differs like distinct shots
                        shift = (i % 7) * 8
                        cropped = im.crop((shift, shift, im.width - shift, im.height - shift)).resize(
                            (im.width, im.height), Image.Resampling.BILINEAR
                        )
                        cropped.save(dst, "JPEG", quality=88)
            out.append(dst)
    return out


def compute_quality_and_dhash_np(thumb_rgb: np.ndarray) -> dict:
    gray = 0.299 * thumb_rgb[:, :, 0] + 0.587 * thumb_rgb[:, :, 1] + 0.114 * thumb_rgb[:, :, 2]
    lap = (
        gray[:-2, 1:-1]
        + gray[2:, 1:-1]
        + gray[1:-1, :-2]
        + gray[1:-1, 2:]
        - 4.0 * gray[1:-1, 1:-1]
    )
    sharpness = float(min(1.0, np.log1p(np.var(lap)) / 7.2))
    mean_luma = float(np.mean(gray))
    exposure = float(max(0.0, 1.0 - abs(mean_luma / 255.0 - 0.48) * 1.9))
    contrast = float(min(1.0, np.std(gray) / 70.0))
    # 9x8 dHash
    small = Image.fromarray(gray.astype(np.uint8)).resize((9, 8), Image.Resampling.BILINEAR)
    arr = np.asarray(small)
    bits = (arr[:, :-1] > arr[:, 1:]).flatten()
    h = 0
    for b in bits:
        h = (h << 1) | int(b)
    return {
        "sharpness": sharpness,
        "exposure": exposure,
        "contrast": contrast,
        "dHashHex": f"{h:016x}",
    }


def main() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    model_path = repo_root / "apps" / "web" / "public" / "models" / "mobilenet_v3_small_int8.onnx"
    sess = ort.InferenceSession(str(model_path), providers=["CPUExecutionProvider"])
    input_name = sess.get_inputs()[0].name
    mean = np.array([0.485, 0.456, 0.406], dtype=np.float32).reshape(1, 3, 1, 1)
    std = np.array([0.229, 0.224, 0.225], dtype=np.float32).reshape(1, 3, 1, 1)

    print("Preparing 50 real public sample JPEG photographs...")
    base50 = ensure_50_real_jpegs()
    results = []

    for count in SCALES:
        files = prepare_scale_files(base50, count)
        decode_ms = 0.0
        thumb_ms = 0.0
        quality_ms = 0.0
        infer_ms = 0.0
        metadata = []
        thumb_cache_bytes = 0

        for idx, fpath in enumerate(files):
            t0 = time.perf_counter()
            im = Image.open(fpath)
            im.load()
            w, h = im.size
            t1 = time.perf_counter()

            thumb = im.convert("RGB").resize((224, 224), Image.Resampling.BILINEAR)
            arr = np.asarray(thumb, dtype=np.uint8)
            t2 = time.perf_counter()

            q = compute_quality_and_dhash_np(arr)
            t3 = time.perf_counter()

            # MobileNetV3-Small INT8 ONNX inference
            x = arr.transpose(2, 0, 1).astype(np.float32)[None, :, :, :] / 255.0
            x = (x - mean) / std
            logits = sess.run(None, {input_name: x})[0][0]
            top_cls = int(np.argmax(logits))
            t4 = time.perf_counter()

            decode_ms += (t1 - t0) * 1000.0
            thumb_ms += (t2 - t1) * 1000.0
            quality_ms += (t3 - t2) * 1000.0
            infer_ms += (t4 - t3) * 1000.0
            thumb_cache_bytes += 18_000  # approx compressed 360px WebP thumbnail size
            metadata.append({
                "id": f"real_{count}_{idx}",
                "fileName": fpath.name,
                "width": w,
                "height": h,
                "fileSizeBytes": fpath.stat().st_size,
                "createdAt": 1780000000000 + idx * 1800000,
                "topClass": top_cls,
                **q,
            })
            im.close()

        # Run Node TypeScript duplicate + event + ranking + 3-draft generation on these real measurements
        meta_json = BENCH_DIR / f"meta_{count}.json"
        meta_json.write_text(json.dumps(metadata), encoding="utf-8")
        node_out = subprocess.check_output(
            [
                "node",
                "--experimental-strip-types",
                str(repo_root / "scripts" / "benchmark" / "real_photo_ts_stage.ts"),
                str(meta_json),
            ],
            cwd=str(repo_root),
            text=True,
        )
        ts_stats = json.loads(node_out.strip().splitlines()[-1])

        # Export rendering benchmark (6 slides rendered to full JPEG without EXIF)
        export_dir = BENCH_DIR / f"export_{count}"
        export_dir.mkdir(exist_ok=True)
        t_exp0 = time.perf_counter()
        for s_idx in range(6):
            with Image.open(files[s_idx]) as sim:
                rgb = sim.convert("RGB")
                # 4:5 crop
                target_w = min(rgb.width, int(rgb.height * 0.8))
                left = (rgb.width - target_w) // 2
                cropped = rgb.crop((left, 0, left + target_w, rgb.height))
                cropped.save(export_dir / f"0{s_idx+1}_slide.jpg", "JPEG", quality=92)
        export_ms = (time.perf_counter() - t_exp0) * 1000.0

        peak_rss_mb = resource.getrusage(resource.RUSAGE_SELF).ru_maxrss / (1024.0 * 1024.0)
        row = {
            "count": count,
            "decodeMs": round(decode_ms, 1),
            "thumbMs": round(thumb_ms, 1),
            "qualityMs": round(quality_ms, 1),
            "onnxInferMs": round(infer_ms, 1),
            "dupMs": ts_stats["dupMs"],
            "eventMs": ts_stats["eventMs"],
            "rankAnd3DraftsMs": ts_stats["rankAndDraftMs"],
            "export6SlidesMs": round(export_ms, 1),
            "totalEndToEndMs": round(
                decode_ms + thumb_ms + quality_ms + infer_ms + ts_stats["dupMs"] + ts_stats["eventMs"] + ts_stats["rankAndDraftMs"],
                1,
            ),
            "peakRssMb": round(peak_rss_mb, 1),
            "estimatedThumbCacheMb": round(thumb_cache_bytes / (1024 * 1024), 2),
            "modelDownloadMb": round(model_path.stat().st_size / (1024 * 1024), 2),
            "clustersFound": ts_stats["clustersFound"],
            "draftOverlapAB": ts_stats["draftOverlapAB"],
        }
        results.append(row)
        print(f"Scale {count}: {json.dumps(row)}")

    out_path = repo_root / "models" / "benchmarks" / "real_photo_benchmark_results.json"
    out_path.write_text(
        json.dumps(
            {
                "measuredAt": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
                "environment": f"Desktop ({platform.machine()} / {platform.system()} {platform.release()})",
                "dataset": "50 unique public-domain/CC0 1080x1350 JPEGs (picsum.photos) scaled up to 1,000 real JPEG files on disk",
                "model": "mobilenet_v3_small_int8.onnx (5.36 MB)",
                "results": results,
            },
            indent=2,
        )
        + "\n",
        encoding="utf-8",
    )
    print(f"Saved real-photo benchmark results to {out_path}")


if __name__ == "__main__":
    main()
