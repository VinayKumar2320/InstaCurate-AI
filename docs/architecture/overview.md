# InstaCurate AI — Architecture Overview

## Local-First, Static-First Design
InstaCurate AI requires **zero central servers, zero databases, zero cloud inference, and zero user accounts**. Public hosting distributes only static HTML/JS/CSS, optional quantized ONNX models (`< 6 MB`), and the static `trends.json` catalog.

## Multi-Stage On-Device Intelligence Pipeline
1. **Stage 1 — Metadata Filter:** Fast screening of screenshots, tiny images (`< 320px`), document-like filenames, and unsupported media without decoding full bitmaps. Users can recover excluded candidates anytime.
2. **Stage 2 — Fast Thumbnail Screening:** Computes Laplacian variance sharpness, exposure, contrast, highlight/shadow clipping, Hasler-Süsstrunk colorfulness, warmth, dominant 3-color palette, rule-of-thirds edge energy, Instagram crop compatibility (`4:5`, `1:1`, `1.91:1`), and 64-bit `dHash`/`aHash` on small thumbnails (`96x96`–`224x224`).
3. **Stage 3 — Semantic Understanding:**
   - **PWA:** Heuristic baseline always available offline, plus optional lazy-loaded MobileNetV3-Small (`5.36 MB`, SHA-256 verified) via ONNX Runtime Web WASM inside a dedicated Web Worker.
   - **Android:** Local Bitmap CV + `ExifInterface` + Coroutines + WorkManager.
   - **iOS:** Apple Vision (`VNClassifyImageRequest`, `VNDetectFaceRectanglesRequest`) + Core Image hardware-accelerated rendering + PhotoKit.
4. **Stage 4 — LSH Duplicate Clustering & Event Discovery:** 4×16-bit multi-band Locality-Sensitive Hashing avoids $O(N^2)$ comparisons across 10,000+ photos, grouping bursts and near-duplicates while picking the sharpest representative. Temporal gaps + Haversine GPS distance (only when real EXIF GPS exists) cluster nested trips and outings.
5. **Stage 5 — Category-Aware Ranking & MMR Draft Generation:** Redistributes the 20% facial weight proportionally when photos have no faces (e.g. landscapes/food), applies Maximum Marginal Relevance (MMR) with cross-draft overlap penalties to produce three distinct carousels, and learns online linear preference biases locally.
