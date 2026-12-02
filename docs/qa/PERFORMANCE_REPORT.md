# InstaCurate AI — Performance & Resource Report

**Measurement Environment:** Apple MacBook Pro (`arm64`, macOS `26.6.2`), Chrome headless + Chromium/Firefox/WebKit (`https://instacurate-ai.pages.dev`), Node.js `v26.0.0`, Python `3.13.2` (`onnxruntime 1.21.0`).  
*(Physical mobile phone timings remain `NOT RUN` pending hardware access; emulator/simulator runs noted separately.)*

---

## 1. Live Production PWA Metrics (`tests/e2e/qa_accessibility_perf.py`)

Measured across repeated mobile viewport (`390×844`) sessions against `https://instacurate-ai.pages.dev`:
- **Cold Startup (`goto`, 5 trials):** `p50 = 368.2 ms`, `p95 = 3,542.9 ms` *(including edge warmup tail on 1 trial)*
- **Warm Reload (`reload`, 5 trials):** `p50 = 96.4 ms`, `p95 = 394.0 ms` *(Target: `<= 2,000 ms` — **PASS**)*
- **50 Real `1080×1350` JPEGs End-to-End inside Browser Web Worker:** **`1,849.1 ms`** (~`37 ms / photo`, including `createImageBitmap`, WebP thumbnail generation, `224×224` pixel/quality math, IndexedDB persistence, LSH clustering, event discovery, and 3-draft MMR generation!)
- **Chrome JS Heap After 50-Photo Batch:** `28.8 MB used` / `32.7 MB total`
- **PWA Core App Shell Size:** `~140 KB` gzipped (`1,033.9 KB` uncompressed via `verify-release.mjs`; well under `5 MB` target and Cloudflare Pages `25 MiB` per-file ceiling).

---

## 2. Updated TypeScript Core Scaling (`scripts/benchmark/run-ts-benchmark.ts`)

Re-run after final `duplicateDetection.ts` and `pixelAnalysis.ts` edits (`128×128` synthetic RGBA buffers):

| Photos | Analyze (ms) | LSH Dup (ms) | Event (ms) | 3 Drafts (ms) | Cached Regen (ms) | Total (ms) | Dup Recall | Draft A/B Overlap | Node Heap (MB) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 50 | 62.6 | 0.9 | 13.1 | 2.8 | 1.5 | **79.4** | 1.000 | 0 | 8.5 |
| 100 | 54.7 | 0.4 | 0.2 | 0.8 | 0.6 | **56.2** | 1.000 | 0 | 9.6 |
| 500 | 276.2 | 4.2 | 0.4 | 0.9 | 0.9 | **281.8** | 1.000 | 0 | 12.2 |
| 1,000 | 559.9 | 8.9 | 0.4 | 0.9 | 0.8 | **570.1** | 1.000 | 0 | 15.6 |
| 5,000 | 2,873.5 | 168.9 | 1.3 | 2.6 | 2.5 | **3,046.3** | 1.000 | 0 | 28.2 |
| 10,000 | 5,749.0 | 722.8 | 2.5 | 5.9 | 7.1 | **6,480.2** | 1.000 | 0 | 53.3 |

---

## 3. Real-World JPEG Pipeline (`1080×1350`, `mobilenet_v3_small_int8.onnx`)

Measured via `scripts/benchmark/run-real-photo-benchmark.py` (`docs/benchmarks/results.md`):
- **50 Real JPEGs:** `1,695.8 ms` (`decode=829.5`, `thumb=287.4`, `quality=43.4`, `onnx=516.5`), Peak RSS `95.0 MB`
- **250 Real JPEGs:** `4,209.4 ms`, Peak RSS `122.7 MB`
- **1,000 Real JPEGs:** `15,835.5 ms` (`5,035.1ms` decode, `5,639.0ms` MobileNetV3 ONNX, `9.5ms` LSH, `16.9ms` events, `4.9ms` 3 drafts, `77.8ms` 6-slide EXIF-stripped JPEG export), Peak RSS `122.7 MB`
- **Cached Draft Regeneration:** `<= 7.1 ms` even at `10,000` indexed entries (Target: `<= 5,000 ms` — **PASS**).

---

## 4. Emulator / Simulator Benchmarks (Non-Physical Native)

- **Android (`Pixel_3a_API_33_arm64-v8a` AVD):** Cold launch `TotalTime = 4,185 ms`; release `arm64-v8a` APK size `20 MB` (`armeabi-v7a` `15 MB`, target `< 30 MB`).
- **iOS (`iPhone 16 Simulator`, iOS 18.6):** Complete 6-test `XCTest` execution `1.05 s` (`testCoreImagePreviewPreservesDimensions` `1.04 s` including Core Image context initialization).
