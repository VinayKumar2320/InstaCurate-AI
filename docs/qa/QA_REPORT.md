# InstaCurate AI — Comprehensive Production QA Report

**Audit Date:** December 1, 2026  
**Repository:** https://github.com/VinayKumar2320/InstaCurate-AI  
**Live Production URL:** https://instacurate-ai.pages.dev  
**Android Release:** [`v1.0.0-beta.1`](https://github.com/VinayKumar2320/InstaCurate-AI/releases/tag/v1.0.0-beta.1)  
**Overall Release Verdict:** **PASS (Production PWA)** · **Beta Hold (`v1.0.0-beta.1` → `v1.0.0` pending physical iPhone & physical Android validation)**

---

## 1. Executive Summary

We audited all three application targets (**Web PWA**, **Native Android**, **Native iOS**) and all seven shared TypeScript packages (`packages/*`) across automated unit/integration suites, live cross-browser Playwright end-to-end runs (Chromium Desktop, Chromium Android Mobile, Firefox Desktop, WebKit iPhone Safari Portrait, WebKit iPhone Safari Landscape), `axe-core` WCAG 2.1 AA accessibility scans, Android API 33 emulator instrumentation tests, iOS Simulator `XCTest`, dependency security audits (`pnpm audit`), and AI photo-selection quality evaluations.

### Key Outcomes
- **Live Production Cross-Browser E2E (`https://instacurate-ai.pages.dev`):** **83 / 83 checks PASS** across Chromium (1280×840 & 412×915), Firefox (1280×840), and WebKit iPhone Safari (390×844 & 844×390), including offline Service Worker reload and corrupted-image error recovery.
- **Accessibility (`axe-core` 4.10.2 WCAG 2.1 AA):** **0 violations** on Landing Light, Landing Dark, Studio App, and Mobile Touch Targets (`touchTargetsUnder36px = []`).
- **Vitest Shared Engine Suite (`vitest v5.1.2`):** **4 test files, 23 / 23 tests PASS**.
- **Native iOS (`iPhone 16 Simulator, iOS 18.6`):** **6 / 6 `XCTest` cases PASS** (after fixing Core Image Retina scale preservation and test host stability).
- **Native Android (`Pixel_3a_API_33_arm64-v8a` AVD, Android 13):** Unit tests PASS + **4 / 4 Instrumentation tests PASS** (real `MediaStore` non-destructive export, `PreferenceStore`, `CurationEngine`, `WorkManager` scheduling) + release APK launch verified with 0 fatal logcat exceptions.
- **Dependency Vulnerability Scan (`pnpm audit`):** **0 known vulnerabilities** after removing unused `vite-plugin-pwa` and upgrading `vitest`.
- **Zero Photo Uploads:** Network interception verified `0` outbound photo upload requests during full local analysis, MobileNetV3 ONNX execution, editing, and ZIP export.

---

## 2. Platform Parity Audit Summary (`plan.md` & `README.md` vs. Implementation)

| Capability | PWA (`apps/web`) | Native Android (`apps/android`) | Native iOS (`apps/ios`) | Honest Parity Notes |
|---|---|---|---|---|
| **Photo Discovery** | File picker + File System Access (`showOpenFilePicker`) | Photo Picker + `MediaStore` scanner | PhotoKit (`PHPhotoLibrary`, Limited Access aware) | Browser security sandbox prevents silent full-library scanning on PWA. |
| **Stage 1 Filtering** | Screenshots, tiny frames, documents, non-images, RAW; manual recover | Screenshots, tiny frames, documents, non-images | Screenshots + `<320x480` frames | Fixed **BUG-05** so valid camera `PNG` shots (e.g. `IMG_*.png`) are preserved. |
| **On-Device AI** | CV baseline + lazy `MobileNetV3-Small INT8` via `onnxruntime-web` WASM | CV baseline + `onnxruntime-android` `MobileNetV3-Small` ONNX | `VNDetectFaceRectanglesRequest`, `VNDetectFaceLandmarksRequest`, `VNClassifyImageRequest` | Android `MainActivity` defaults to CV baseline unless model downloaded (`ModelManager`); PWA/Android lack biometric eye-blink detectors. |
| **Duplicate & Event Clustering** | 4×16-bit LSH dHash + warmth/exposure/color guard + Haversine/temporal events | LSH dHash + temporal/GPS events | LSH dHash + `CLLocation`/temporal events | Never fabricates missing GPS coordinates. |
| **3-Draft MMR & Editing** | 3 distinct drafts, reorder/swap, Canvas 2D editor, captions (9 tones), music metadata, EXIF-stripped ZIP/Share | 3 distinct drafts, ColorMatrix presets, ShareSheet + `Pictures/Next Insta Post` | 3 distinct drafts, Core Image presets, ShareSheet + `Next Insta Post` album | Captions & music are offline rule/catalog suggestions (`trends.json`), not Spotify/Instagram audio licensing APIs. |
| **Background Processing** | Web Worker + IndexedDB checkpoints (active tab) | `WorkManager` `CurationWorker` | `BGTaskScheduler` (`BGProcessingTaskRequest`) | PWA cannot run background scans when iOS Safari is closed. |

---

## 3. Defects Fixed During Audit

| Bug ID | Severity | Platform | Root Cause & Fix Summary | Status |
|---|---|---|---|---|
| **BUG-05** | High | Shared Core / PWA | `stage1Filter.ts` previously matched `img_e?\d+.*png` as screenshot, rejecting real camera PNG exports. Removed overly broad pattern. | **Fixed & Verified** |
| **BUG-08** | Critical | PWA (WebKit / Safari) | `db.ts` persisted `Blob` instances directly in IndexedDB, failing in WebKit with `DataCloneError: BlobURLs are not yet supported`. Serialized to `ArrayBuffer` + `mimeType`. | **Fixed & Verified (WebKit 390×844 & 844×390 PASS)** |
| **BUG-10** | Medium | PWA (Firefox) | `public/icons/icon.svg` lacked `width="512" height="512"` attributes, causing `naturalWidth === 0` in Firefox `<img>` sizing checks. Added explicit dimensions. | **Fixed & Verified (Firefox PASS)** |
| **BUG-11** | Medium | iOS (`VisionCurationEngine`) | `applyCinematicCoreImagePreview` dropped `UIImage.scale` and `imageOrientation`, inflating logical output dimensions on `@3x` images. Preserved scale/orientation. | **Fixed & Verified (`XCTest` PASS)** |
| **BUG-12** | Low | iOS Tests | `UInt64($0.id.hashValue)` in `InstaCurateAITests` crashed when Swift randomized hashing produced a negative integer. Switched to `UInt64(bitPattern: Int64(...))`. | **Fixed & Verified** |
| **BUG-13** | Critical (Dev) | Workspace Tooling | `pnpm audit` flagged 7 advisories in devDependencies (`vitest@3.x` / unused `vite-plugin-pwa`). Removed `vite-plugin-pwa` and upgraded to `vitest@5.1.2`. | **Fixed (0 Advisories)** |
| **BUG-14/15/16** | Medium | PWA Accessibility | Light/dark `--ink-muted`, `--accent`, unstyled `<a>` dark-mode links (`PRIVACY.md`), `.table-wrap` keyboard scroll focus, and `<36px` mobile buttons fixed. | **Fixed (0 `axe-core` WCAG 2.1 AA violations)** |
| **BUG-17** | Medium | PWA Worker / Error UX | Worker `error` messages did not surface corrupted-file errors or revoke prior `URL.createObjectURL` handles; offline cached MobileNetV3 was gated behind online network flag. Fixed in `App.tsx` & `analyzer.worker.ts`. | **Fixed & Verified (`NEG-01` PASS)** |

*(See [KNOWN_ISSUES.md](KNOWN_ISSUES.md) for open platform limitations and AI caveats.)*

---

## 4. Physical Device Boundaries

In accordance with audit integrity rules:
- **NOT EXECUTED ON PHYSICAL IPHONE OR PHYSICAL ANDROID HARDWARE:** All native tests below reflect macOS iOS Simulator (`iPhone 16`, iOS 18.6) and Android Emulator (`Pixel_3a_API_33_arm64-v8a`, Android 13), alongside live production PWA verification across headless Chrome/Firefox/WebKit. Physical device verification checklists are in [PHYSICAL_IPHONE_CHECKLIST.md](PHYSICAL_IPHONE_CHECKLIST.md) and [PHYSICAL_ANDROID_CHECKLIST.md](PHYSICAL_ANDROID_CHECKLIST.md).
