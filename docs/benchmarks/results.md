# Measured Benchmarks & Bundle Sizes

All figures below were measured directly on the development machine (`Apple MacBook Pro M1 Pro / arm64`, `macOS 26.6.2`, `Node.js v26.0.0`, `Python 3.13.2`).

## 1. TypeScript Core Pipeline Scaling (50 – 10,000 Photos)
Measured via `node --experimental-strip-types scripts/benchmark/run-ts-benchmark.ts` on `128x128` synthetic RGBA thumbnails (excludes image decode I/O):

| Collection Size | Screening & Hash (ms) | LSH Duplicate Clustering (ms) | Event Discovery (ms) | 3-Draft MMR Generation (ms) | Cached Regeneration (ms) | Total Pipeline (ms) | Duplicate Recall | Draft A/B Overlap | Node Heap Used (MB) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 50 | 61.5 | 1.0 | 13.3 | 3.0 | 0.7 | 78.8 | 1.000 | 0 | 9.4 |
| 100 | 55.0 | 0.3 | 0.3 | 0.6 | 0.6 | 56.2 | 1.000 | 0 | 10.3 |
| 500 | 274.8 | 3.4 | 0.4 | 0.9 | 0.8 | 279.5 | 1.000 | 0 | 12.2 |
| 1,000 | 541.9 | 7.8 | 0.4 | 0.8 | 0.9 | 550.9 | 1.000 | 0 | 15.3 |
| 5,000 | 2,776.7 | 154.1 | 1.3 | 2.7 | 2.9 | 2,934.8 | 1.000 | 0 | 29.5 |
| 10,000 | 5,776.4 | 637.5 | 2.9 | 6.6 | 5.5 | 6,423.4 | 1.000 | 0 | 51.6 |

## 2. Optional MobileNetV3-Small ONNX Quantized Model
Measured via `python3 models/conversion/export_mobilenetv3.py` (`onnxruntime 1.21.0` CPU):
- **FP32 Size:** `10.18 MB`
- **Pre-processed MatMul/Gemm QUInt8 Size:** `5.36 MB` (`5,357,948 bytes`)
- **Cosine Similarity vs FP32:** `0.9998` (`Top-1 match = True`)
- **Inference Latency (50 runs, 224×224):** `p50 = 5.40 ms`, `p95 = 8.55 ms`

## 3. PWA Bundle Size (`apps/web/dist`)
Measured via `vite build` & `scripts/release/verify-release.mjs`:
- **Total uncompressed PWA shell (excl. optional `.wasm` / `.onnx`):** `519.8 KB`
- **Gzipped core shell (`index.html` + CSS + React + JSZip + App + Worker):** `~138 KB` (well under `5 MB` target)
- **Optional ONNX WASM binary (`ort-wasm-simd-threaded.wasm`):** `14.85 MB` raw / `3.81 MB` gzipped (lazy-loaded only if Neural Vision is enabled; under Cloudflare Pages `25 MiB` file limit)

## 4. Native Android & iOS Build Sizes
- **Signed Release Android APK (`apps/android/app/build/outputs/apk/release/app-release.apk`):** `1.0 MB` (`R8` minified & resource-shrunk, `apksigner` verified; target `< 30 MB`)
- **Native iOS App (`apps/ios`):** Built cleanly with `xcodebuild` (`iphonesimulator27.2`, `arm64`) using zero third-party dependencies.

