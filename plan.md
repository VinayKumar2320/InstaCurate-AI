# InstaCurate AI — Master Architecture & Implementation Plan

> **Tagline:** *Take the memories. Let AI curate the story.*

## 1. Environment Audit (Verified Dec 1, 2026)

| Tool / SDK | Verified Version / Path | Role |
|---|---|---|
| Host | Apple MacBook Pro (arm64, macOS 26.6.2 / 25G83) | Local development, CV model conversion, iOS/Android builds |
| Node.js / pnpm | `v26.0.0` / `pnpm 11.5.0` | Monorepo workspace, TypeScript shared packages, Vite PWA |
| Python | `3.13.2` (`torch 2.6.0`, `torchvision 0.21.0`, `timm 1.0.22`, `onnx 1.20.0`, `onnxruntime 1.21.0`, `opencv-python 4.11.0.86`, `pillow 11.1.0`) | Model conversion, INT8/FP16 quantization, accuracy & latency benchmarks |
| Java | OpenJDK `17.0.16` (Temurin) | Android Gradle builds & APK signing |
| Android SDK | `~/Library/Android/sdk` (`platforms/android-30..35`, `build-tools/33.0.1`, `adb`) | Native Kotlin Android app compilation & testing |
| Xcode | `Xcode 27.2 (27B52)`, iOS SDK `27.2`, Simulator SDK `27.2` | Native SwiftUI iOS app compilation |
| Git / GitHub CLI | `git`, `gh` | Source control, GitHub Actions CI, GitHub Releases (APK) |

## 2. Architecture Strategy (Local-First, Static-First, Zero-Cost)

InstaCurate AI has **no mandatory backend, no cloud database, no cloud inference, no user accounts, no ads, and no paid APIs**.

### Shared Intelligence Layer (`packages/`)
Written in strict TypeScript with zero runtime dependencies (runs in browser main thread, Web Workers, Node.js test/benchmark runner, and serves as the canonical spec mirrored cleanly in Kotlin & Swift):
- `packages/shared-schemas`: Versioned TypeScript interfaces + JSON Schema / runtime validators for all 19 core entities (`PhotoAssetReference`, `PhotoAnalysisResult`, `PhotoEmbedding`, `DuplicateCluster`, `PhotoEvent`, `UserStyleProfile`, `UserPreference`, `CarouselDraft`, `DraftPhoto`, `EditingParameters`, `CaptionSuggestion`, `TrendRecord`, `MusicSuggestion`, `FeedbackEvent`, `ExportRecord`, `PublishingStatus`, `AnalysisJob`, `ModelRegistryEntry`, `CacheEntry`), plus schema migration helpers.
- `packages/design-tokens`: Color palette (light & dark), typography scale, spacing, radii, aesthetic preset visual tokens, and SVG icon definitions shared across the PWA and exported to Android XML / iOS Swift constants.
- `packages/shared-core`: Quality math (sharpness/Laplacian variance, exposure, contrast, highlight/shadow clipping, color temperature/saturation distribution, 64-bit dHash/aHash perceptual hashing, Hamming distance), LSH bucketed duplicate clustering, temporal + Haversine GPS + semantic nested event clustering, and resumable job state-machine definitions.
- `packages/ranking-engine`: Category-aware photo scoring with explicit weight redistribution when features (e.g., faces in landscapes) are absent, aesthetic-specific profiles, explainable selection reasons, and interpretable online linear preference learning.
- `packages/draft-generator`: Maximum Marginal Relevance (MMR) diversity-aware 3-draft generator (e.g., Cinematic Travel Story, Casual Photo Dump, Editorial Collection), aesthetic-specific carousel storytelling sequencer, "Don't repeat my last post" exclusion filter, and configurable platform limits.
- `packages/caption-engine`: Offline grammar + curated phrase + semantic tag + event-context caption generator supporting 9 tones (minimal, funny, casual, poetic, witty, storytelling, travel, lowercase, no-caption) without generic AI clichés or hallucinated facts.
- `packages/trend-engine`: Static JSON trend catalog loader, freshness decay calculator, verified vs. evergreen distinction, and music metadata matcher.

### Three Application Targets (`apps/`)
1. **Public Installable PWA (`apps/web`)**:
   - React + TypeScript + Vite + Service Worker (`vite-plugin-pwa` / custom SW) + IndexedDB + Web Workers + WebGPU/WASM (`onnxruntime-web` optional lazy-loaded model, functional mathematical/canvas CV baseline always available offline).
   - Serves both the **Landing Page** (`/`) and the full **21-screen Mobile Studio App** (`/app` or direct launch when installed as standalone PWA).
   - Uses standard `<input type="file" multiple accept="image/*">` and File System Access API (`showOpenFilePicker` where supported) — transparently states Safari/iOS PWA limitations (no full library scan, no native Apple Photos album creation, no background execution while suspended; checkpoints saved in IndexedDB for instant resume).
2. **Native Android App (`apps/android`)**:
   - Kotlin + Jetpack Compose + Material 3 + MediaStore & Android Photo Picker (`PickMultipleVisualMedia`) + Room/SQLite + WorkManager (charging/battery/storage constraints, resumable checkpoints, notifications) + LiteRT / ONNX / Camera/ImageAnalysis + MediaStore `"Next Insta Post"` collection + ShareSheet / Instagram handoff + release APK signing config.
3. **Native iOS App (`apps/ios`)**:
   - SwiftUI + PhotoKit (`PHPhotoLibrary`, limited-library aware, `"Next Insta Post"` album creation/update) + Apple Vision (`VNDetectFaceLandmarksRequest`, `VNClassifyImageRequest`, `VNGenerateImageFeaturePrintRequest`) + Core Image (hardware-accelerated nondestructive edits) + SwiftData / lightweight JSON+SQLite store + `BGTaskScheduler` (`BGProcessingTaskRequest` with expiration handler) + `UNUserNotificationCenter`.

## 3. Platform Distribution & Legal Constraints (Verified 2026)

- **Cloudflare Pages Free Tier**: Unlimited static bandwidth, 500 builds/month, **25 MiB maximum file size per static asset**. Therefore, all optional browser ONNX models distributed via Cloudflare Pages MUST stay under **25 MiB** (target: `<= 15 MiB` INT8 quantized MobileNetV3-Small / feature extractor).
- **GitHub Releases**: Free distribution of signed Android APKs (`< 2 GB` asset limit; target base APK `< 30 MB`).
- **Android Developer Verification (2026–2027)**: Enforced since Sept 30, 2026 in Brazil, Indonesia, Singapore, and Thailand, expanding globally in 2027+. Unverified APKs downloaded directly face default blocking in enforced regions unless users follow Android's "Advanced Flow" or install via `adb install`. All installation docs and the landing page will state this clearly and evaluate F-Droid (100% FOSS build, no proprietary blobs).
- **iOS Personal Team Signing**: Free Xcode personal team signing expires after 7 days (3-app limit per Apple ID). Public iPhone users are directed to the zero-cost installable Safari PWA until/unless an Apple Developer Program membership is obtained.

## 4. Storage & Performance Engineering Targets

| Metric | Engineering Target | Notes |
|---|---|---|
| PWA compressed app shell | `< 5 MB` (excl. optional ONNX) | Lazy-load ONNX Runtime WASM & quantized model only if user enables Neural Vision |
| Android base APK | `< 30 MB` | R8 shrinking + resource optimization + single ABI / split APK option |
| Optional AI model | `< 25 MB` (Cloudflare Pages safe) | INT8 MobileNetV3-Small (~2.5 MB) + optional compact projection |
| Default disposable cache | `100 MB` LRU budget | Thumbnails only (`256px` / `512px`); zero original library duplication |
| Warm startup | `<= 2.0 s` | Measured post-build |
| Screening 100 photos | `15–30 s` | Stage 1+2 thumbnail pipeline in Web Worker / background coroutine |
| Cached draft regeneration | `<= 5.0 s` | Re-runs MMR + sequencer on cached analysis results |

## 5. Phased Execution Checklist

- [x] Phase 1: Environment audit, repo initialization, `plan.md`, governance & privacy docs
- [x] Phase 2: Shared schemas, CV math, clustering, ranking, MMR draft engine, caption engine, trend engine + Vitest unit/integration suite
- [x] Phase 3: Public PWA MVP + Landing Page + 21 screens + IndexedDB checkpoints + Web Worker analyzer + Service Worker offline support
- [x] Phase 4–5: Model registry, Python MobileNetV3-Small ONNX quantization + checksums + benchmark suite (50..10,000 synthetic photos)
- [x] Phase 6–11: Native Android Kotlin Jetpack Compose app + signed 1.0 MB APK + Native iOS SwiftUI app + Trend GitHub Action
- [x] Phase 12–14: Bundle/size optimization, real-photo benchmarks, permanent Android signing, GitHub repository (`VinayKumar2320/InstaCurate-AI`), Cloudflare Pages PWA deployment (`https://instacurate-ai.pages.dev`), and live E2E browser verification
- [x] Phase 15–19 (Production QA Audit & Fixes): Cross-browser live QA (`83/83 PASS` across Chromium, Firefox, WebKit iPhone Portrait/Landscape), WebKit `IndexedDB` `ArrayBuffer` fix, `axe-core` WCAG 2.1 AA compliance (`0` violations across light/dark/mobile), `pnpm audit` `0` advisories, Android API 33 emulator instrumentation tests (`4/4 PASS`), iOS 18.6 Simulator `XCTest` suite (`6/6 PASS`), AI quality evaluation & `docs/qa/*` audit reports
- [ ] Physical-device validation: Run [docs/qa/PHYSICAL_IPHONE_CHECKLIST.md](docs/qa/PHYSICAL_IPHONE_CHECKLIST.md) and [docs/qa/PHYSICAL_ANDROID_CHECKLIST.md](docs/qa/PHYSICAL_ANDROID_CHECKLIST.md) before promoting from `v1.0.0-beta.1` to `v1.0.0`
