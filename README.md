# InstaCurate AI

> **Take the memories. Let AI curate the story.**

InstaCurate AI is a free, local-first, privacy-first mobile photography assistant that turns hundreds of trip and lifestyle photographs into three distinct Instagram carousel drafts—without mandatory accounts, subscriptions, advertisements, or cloud photo uploads.

- **Live Web App & Landing Page (PWA):** https://instacurate-ai.pages.dev
- **Android APK Download (v1.0.0-beta.1):** https://github.com/VinayKumar2320/InstaCurate-AI/releases/tag/v1.0.0-beta.1
  - **Recommended (arm64-v8a, 20 MB):** [InstaCurate-AI-v1.0.0-beta.1-arm64-v8a.apk](https://github.com/VinayKumar2320/InstaCurate-AI/releases/download/v1.0.0-beta.1/InstaCurate-AI-v1.0.0-beta.1-arm64-v8a.apk)
  - **32-bit Legacy (armeabi-v7a, 15 MB):** [InstaCurate-AI-v1.0.0-beta.1-armeabi-v7a.apk](https://github.com/VinayKumar2320/InstaCurate-AI/releases/download/v1.0.0-beta.1/InstaCurate-AI-v1.0.0-beta.1-armeabi-v7a.apk)

---

## Screenshots (Non-Private Sample Photography)

| Three Distinct Drafts | Nondestructive Editor | Next Insta Post Handoff |
| :---: | :---: | :---: |
| <img src="docs/screenshots/app-drafts-mobile.png" width="230" alt="Three Distinct Drafts" /> | <img src="docs/screenshots/app-editor-mobile.png" width="230" alt="Nondestructive Photo Editor" /> | <img src="docs/screenshots/app-export-mobile.png" width="230" alt="Next Insta Post Export" /> |

---

## Feature Overview
- **Zero-Effort Curation:** Multi-stage local pipeline filters screenshots, tiny images, and document-like frames while preserving original files untouched and allowing manual recovery.
- **LSH Duplicate Clustering:** 4×16-bit Locality-Sensitive Hashing over 64-bit `dHash` avoids $O(N^2)$ comparisons across large libraries, grouping bursts/near-duplicates and selecting the sharpest shot.
- **Nested Trip & Event Discovery:** Clusters outings and multi-day trips using capture timestamps and EXIF GPS (only when real GPS exists; never fabricated).
- **Category-Aware Ranking & MMR Drafts:** Proportionally redistributes facial weights when photos contain no faces (e.g., landscapes/food), and applies Maximum Marginal Relevance (MMR) with cross-draft penalties to generate three distinct carousels (*Cinematic Travel Story*, *Casual Photo Dump*, *Editorial Collection*).
- **Nondestructive Photo Editor, Captions & Music:** 8 aesthetic presets, exposure/contrast/warmth/grain/vignette/crop adjustments, 9-tone offline caption engine, curated music metadata suggestions, and explicit EXIF-stripped export to **Next Insta Post**.
- **On-Device Preference Learning:** Adapts from approvals, removals, cover swaps, and edits; includes *"Don't repeat my last post"* and one-tap reset.

---

## Platform Comparison

| Capability | Public PWA (`https://instacurate-ai.pages.dev`) | Native Android (`apps/android`) | Native iOS (`apps/ios`) |
|---|---|---|---|
| Photo Access | Native Picker / File System Access | Photo Picker + MediaStore Index | PhotoKit (Full or Limited Access) |
| On-Device AI | CV Baseline + Optional MobileNetV3 WASM (5.36 MB) | CV Baseline + Optional MobileNetV3 ONNX | Apple Vision + Core Image |
| Background Work | Web Worker + IndexedDB checkpoints (active tab) | WorkManager (battery/charging constraints) | `BGTaskScheduler` (OS-scheduled) |
| Next Insta Post | Ordered ZIP / Individual / Share Sheet | `Pictures/Next Insta Post` + ShareSheet | Native Apple Photos Album |
| Cost & Accounts | \$0 · No account required | \$0 · Signed GitHub Release APK | \$0 with Xcode Personal Team (7-day expiry) |

---

## Architecture & Local AI Pipeline

```mermaid
flowchart LR
    A["Photo Selection / MediaStore / PhotoKit"] --> B["Stage 1: Metadata & Screenshot Filter"]
    B --> C["Stage 2: Thumbnail Quality, Exposure & 64-bit dHash"]
    C --> D["Stage 3: CV Baseline or Quantized MobileNetV3 / Apple Vision"]
    D --> E["Stage 4: 4x16-bit LSH Duplicate Clustering & Event Discovery"]
    E --> F["Stage 5: Category-Aware Ranking & MMR 3-Draft Sequencer"]
    F --> G["Explicit Approval -> Next Insta Post & Manual Instagram Handoff"]
```

### Technology Stack
- **Shared Core (`packages/*`):** TypeScript (`shared-schemas`, `design-tokens`, `shared-core`, `ranking-engine`, `draft-generator`, `caption-engine`, `trend-engine`).
- **PWA (`apps/web`):** React 19, Vite 6, Web Workers, IndexedDB (100 MB LRU thumbnail budget), Service Worker, Canvas 2D editor, `jszip`, lazy-loaded `onnxruntime-web/wasm`.
- **Android (`apps/android`):** Kotlin, Jetpack Compose, Material 3, WorkManager, `ExifInterface`, `onnxruntime-android:1.21.0`.
- **iOS (`apps/ios`):** SwiftUI, PhotoKit, Apple Vision (`VNClassifyImageRequest`, `VNDetectFaceLandmarksRequest`, `VNGenerateImageFeaturePrintRequest`), Core Image, `BGTaskScheduler`, `UNUserNotificationCenter`.

---

## Privacy Architecture
- **No Accounts, Ads, or Trackers:** Zero authentication, zero ad SDKs, zero behavioral telemetry.
- **Zero Photo Uploads:** Verified in automated browser E2E testing against the live deployment—zero outbound network requests carry user photographs.
- **EXIF Stripping:** Exported carousel derivatives strip GPS coordinates and camera EXIF metadata by default.
- See [PRIVACY.md](PRIVACY.md) for full details.

---

## Actual Measured Sizes & Benchmarks

### Application & Model Sizes
- **PWA Core App Shell (gzipped):** `~140 KB` (`index.html` 0.58 KB + CSS 1.84 KB + React 4.42 KB + JSZip 30.02 KB + App/Shared Core 99.33 KB + Worker ~3.8 KB; well below 5 MB target).
- **Optional ONNX WASM Runtime (`/ort/ort-wasm-simd-threaded.wasm`):** `14.85 MB` raw (`3.81 MB` gzipped), loaded on demand only when Neural Vision is enabled.
- **Optional `mobilenet_v3_small_int8.onnx`:** `5.36 MB` (`5,357,948 bytes`, SHA-256 `ad4a68661dd5d68b923f47cc33529dd75237a5168575cf401dfec84db40b9e10`).
- **Signed Android APKs (`v1.0.0-beta.1`):** `20 MB` (`arm64-v8a`), `15 MB` (`armeabi-v7a`).

### Real-World JPEG Pipeline Benchmarks (Apple M1 Pro Desktop, `1080x1350` Public Sample JPEGs)
Full measurements in [docs/benchmarks/results.md](docs/benchmarks/results.md):

| Real Photos | JPEG Decode (ms) | Thumbnail 224px (ms) | Quality + dHash (ms) | MobileNetV3 ONNX (ms) | LSH + Events + 3 Drafts (ms) | Export 6 Slides (ms) | Total End-to-End (ms) | Peak RSS (MB) |
|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 50 | 829.5 | 287.4 | 43.4 | 516.5 | 19.0 | 75.8 | 1,695.8 | 95.0 |
| 100 | 626.9 | 471.0 | 50.7 | 562.3 | 17.7 | 73.3 | 1,728.6 | 122.7 |
| 250 | 1,358.3 | 1,199.0 | 132.0 | 1,501.3 | 18.7 | 71.0 | 4,209.4 | 122.7 |
| 500 | 2,848.5 | 2,516.6 | 292.7 | 3,123.9 | 23.6 | 77.6 | 8,805.3 | 122.7 |
| 1,000 | 5,035.1 | 4,635.1 | 495.1 | 5,639.0 | 31.3 | 77.8 | 15,835.5 | 122.7 |

*(Physical iPhone & Android device benchmarks remain pending user hardware testing.)*

---

## Installation Instructions

### iPhone (Recommended: Safari PWA)
1. Open **https://instacurate-ai.pages.dev** in **Safari**.
2. Tap **Share** → **Add to Home Screen**.
3. Launch **InstaCurate** from your home screen.
- Developers on macOS can also build the native SwiftUI target via Xcode ([docs/installation/ios-physical-device.md](docs/installation/ios-physical-device.md)). Free Apple Personal Team builds expire after 7 days.

### Android (Signed APK or Chrome PWA)
- Download **`InstaCurate-AI-v1.0.0-beta.1-arm64-v8a.apk`** (recommended for modern Android phones) from [GitHub Releases](https://github.com/VinayKumar2320/InstaCurate-AI/releases/tag/v1.0.0-beta.1), or install via `adb install InstaCurate-AI-v1.0.0-beta.1-arm64-v8a.apk`.
- Under Google's 2026–2027 Android Developer Verification rollout (enforced in Brazil, Indonesia, Singapore, and Thailand since Sept 30, 2026), direct unverified APKs prompt Android's Advanced Flow on certified devices in enforced regions.
- Alternatively, open **https://instacurate-ai.pages.dev** in Chrome and tap **Install App**.

---

## Platform & Publishing Limitations
- **Safari / iOS PWA:** Cannot scan the full Apple Photos library automatically, run background analysis while Safari is suspended, or directly create native Apple Photos albums. Use the native picker and export via ordered ZIP / Share Sheet.
- **Instagram Publishing:** InstaCurate AI never uses unofficial Instagram APIs or collects Instagram credentials. After approving a draft and copying your caption, complete final posting inside Instagram.

---

## Development, QA & Audit Reports

Full production QA reports covering live cross-browser E2E (`83/83 PASS`), accessibility (`0` WCAG 2.1 AA violations), dependency & CSP security (`0` advisories), AI evaluation, and hardware validation checklists:
- [docs/qa/QA_REPORT.md](docs/qa/QA_REPORT.md) · [TEST_MATRIX.md](docs/qa/TEST_MATRIX.md) · [KNOWN_ISSUES.md](docs/qa/KNOWN_ISSUES.md)
- [docs/qa/AI_QUALITY_EVALUATION.md](docs/qa/AI_QUALITY_EVALUATION.md) · [SECURITY_AUDIT.md](docs/qa/SECURITY_AUDIT.md) · [PERFORMANCE_REPORT.md](docs/qa/PERFORMANCE_REPORT.md)
- Physical hardware checklists (`NOT RUN` locally): [PHYSICAL_IPHONE_CHECKLIST.md](docs/qa/PHYSICAL_IPHONE_CHECKLIST.md) · [PHYSICAL_ANDROID_CHECKLIST.md](docs/qa/PHYSICAL_ANDROID_CHECKLIST.md)

```bash
pnpm install
pnpm typecheck
pnpm build
pnpm test
node scripts/release/verify-release.mjs
cd apps/android && ./gradlew test assembleRelease
```

## License & Contributing
MIT License — see [LICENSE](LICENSE), [CONTRIBUTING.md](CONTRIBUTING.md), and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
