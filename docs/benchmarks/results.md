# Measured Benchmarks & Bundle Sizes

All figures below were measured directly on the development machine (`Apple MacBook Pro M1 Pro / arm64`, `macOS 26.6.2`, `Node.js v26.0.0`, `Python 3.13.2`). Simulator/mobile device tests are explicitly separated from desktop runs.

## 1. Real-World JPEG Pipeline Benchmarks (50 – 1,000 Real Photos, Desktop M1 Pro)
Measured via `python3 scripts/benchmark/run-real-photo-benchmark.py` using 50 public CC0 `1080x1350` JPEGs (`picsum.photos`) scaled to 1,000 real JPEG files on disk, including real JPEG decoding, `224x224` thumbnail generation, quality + `dHash` math, `MobileNetV3-Small` ONNX inference, LSH duplicate clustering, event clustering, 3-draft MMR generation, and 6-slide EXIF-stripped JPEG export:

| Real Photos | JPEG Decode (ms) | Thumbnail 224px (ms) | Quality + dHash (ms) | MobileNetV3 ONNX (ms) | LSH Dup (ms) | Event (ms) | Rank + 3 Drafts (ms) | Export 6 Slides (ms) | Total Pipeline (ms) | Peak RSS (MB) | Est. Thumb Cache (MB) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 50 | 829.5 | 287.4 | 43.4 | 516.5 | 1.2 | 14.5 | 3.3 | 75.8 | 1,695.8 | 95.0 | 0.86 |
| 100 | 626.9 | 471.0 | 50.7 | 562.3 | 0.7 | 13.6 | 3.4 | 73.3 | 1,728.6 | 122.7 | 1.72 |
| 250 | 1,358.3 | 1,199.0 | 132.0 | 1,501.3 | 2.0 | 13.9 | 2.8 | 71.0 | 4,209.4 | 122.7 | 4.29 |
| 500 | 2,848.5 | 2,516.6 | 292.7 | 3,123.9 | 3.7 | 16.0 | 3.9 | 77.6 | 8,805.3 | 122.7 | 8.58 |
| 1,000 | 5,035.1 | 4,635.1 | 495.1 | 5,639.0 | 9.5 | 16.9 | 4.9 | 77.8 | 15,835.5 | 122.7 | 17.17 |

*(Draft A/B overlap = `0` across all scales; model size = `5.36 MB`.)*

## 2. Synthetic Core Algorithm Scaling (50 – 10,000 Photos, Node.js Desktop)
Measured via `node --experimental-strip-types scripts/benchmark/run-ts-benchmark.ts` on `128x128` synthetic RGBA buffers (excludes JPEG decode I/O):

| Collection Size | Screening & Hash (ms) | LSH Duplicate Clustering (ms) | Event Discovery (ms) | 3-Draft MMR Generation (ms) | Cached Regeneration (ms) | Total Pipeline (ms) | Duplicate Recall | Draft A/B Overlap | Node Heap Used (MB) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 50 | 61.5 | 1.0 | 13.3 | 3.0 | 0.7 | 78.8 | 1.000 | 0 | 9.4 |
| 100 | 55.0 | 0.3 | 0.3 | 0.6 | 0.6 | 56.2 | 1.000 | 0 | 10.3 |
| 500 | 274.8 | 3.4 | 0.4 | 0.9 | 0.8 | 279.5 | 1.000 | 0 | 12.2 |
| 1,000 | 541.9 | 7.8 | 0.4 | 0.8 | 0.9 | 550.9 | 1.000 | 0 | 15.3 |
| 5,000 | 2,776.7 | 154.1 | 1.3 | 2.7 | 2.9 | 2,934.8 | 1.000 | 0 | 29.5 |
| 10,000 | 5,776.4 | 637.5 | 2.9 | 6.6 | 5.5 | 6,423.4 | 1.000 | 0 | 51.6 |

## 3. Optional MobileNetV3-Small ONNX Quantized Model
Measured via `python3 models/conversion/export_mobilenetv3.py` (`onnxruntime 1.21.0` CPU):
- **FP32 Size:** `10.18 MB`
- **Pre-processed MatMul/Gemm QUInt8 Size:** `5.36 MB` (`5,357,948 bytes`)
- **Cosine Similarity vs FP32:** `0.9998` (`Top-1 match = True`)
- **Inference Latency (50 runs, 224×224):** `p50 = 5.40 ms`, `p95 = 8.55 ms`

## 4. Application Build Sizes
- **PWA Core App Shell (`apps/web/dist`, excl. optional `.wasm` / `.onnx` / screenshots):** `~139 KB` gzipped (well under `5 MB` target)
- **Optional ONNX WASM Runtime (`/ort/ort-wasm-simd-threaded.wasm`):** `14.85 MB` raw (under Cloudflare Pages `25 MiB` file limit; loaded lazily only when Neural Vision is enabled)
- **Signed Release Android APK (`arm64-v8a`, with ONNX Runtime):** `20 MB` (`R8` minified & resource-shrunk; target `< 30 MB`)
- **Signed Release Android APK (`armeabi-v7a`, with ONNX Runtime):** `15 MB` (`R8` minified & resource-shrunk; target `< 30 MB`)
- **Native iOS App (`apps/ios`):** Compiled cleanly with `xcodebuild` (`iphonesimulator27.2`, `arm64`, zero third-party pods/packages). Physical-device iPhone & Android benchmarks remain pending user device testing.
