# InstaCurate AI — Full QA Test Matrix

All automated results below were executed after the final bug-fix pass against live `https://instacurate-ai.pages.dev`, local packages, Android Emulator, and iOS Simulator.

---

## 1. Live Production PWA Cross-Browser Matrix (`tests/e2e/qa_production_pwa.py`)

**Result:** **83 PASS, 0 FAIL** out of 83 checks (`models/benchmarks/qa_browser_results.json`).

| Test ID | Feature Verified | Chromium Desktop (1280×840) | Chromium Mobile (412×915 Pixel 7) | Firefox Desktop (1280×840) | WebKit Mobile Portrait (390×844) | WebKit Mobile Landscape (844×390) |
|---|---|---|---|---|---|---|
| `LP-01` | Landing Page HTTP 200 & Images Loaded (`broken imgs=[]`) | PASS | PASS | PASS | PASS | PASS |
| `UI-01` | Theme Toggle (`data-theme=dark`) | PASS | PASS | PASS | PASS | PASS |
| `ONB-01` | Onboarding Aesthetic Profile Persist | PASS | PASS | PASS | PASS | PASS |
| `DEMO-01` | Demo Pack Local Worker Analysis & 3 Drafts | PASS | PASS | PASS | PASS | PASS |
| `STG1-01` | Stage 1 Screenshot Exclusion & Manual Recover | PASS | PASS | PASS | PASS | PASS |
| `AI-01` | 10 Real JPEGs + MobileNetV3 + Zero External Uploads | PASS | PASS | PASS | PASS | PASS |
| `EVT-01` | Memories Tab & Event Detail Navigation | PASS | PASS | PASS | PASS | PASS |
| `DRF-01` | Three Distinct Drafts (A/B/C) Displayed | PASS | PASS | PASS | PASS | PASS |
| `EDT-01` | Carousel Slide Reordering | PASS | PASS | PASS | PASS | PASS |
| `EDT-02` | Nondestructive Photo Editor Presets, Original Toggle, Reset | PASS | PASS | PASS | PASS | PASS |
| `CAP-01` | Caption Generator & Music Metadata Suggestions | PASS | PASS | PASS | PASS | PASS |
| `EXP-01` | Ordered ZIP Export & Path-Safe Filenames | PASS | PASS | PASS | PASS | PASS |
| `SET-01` | Profile, Trend Explorer & Storage Management | PASS | PASS | PASS | PASS | PASS |
| `PER-01` | IndexedDB Persistence Across Warm Reload (`count=20`) | PASS | PASS | PASS | PASS | PASS |
| `NEG-01` | Corrupted Image Upload Graceful Error Recovery | PASS | N/A | N/A | N/A | N/A |
| `UX-01` | Zero Horizontal Overflow Responsive Layout | PASS | PASS | PASS | PASS | PASS |
| `OFF-01` | Service Worker Active & Offline App Reload | PASS | PASS | N/A (Chromium SW focus) | N/A | N/A |
| `ERR-01` | Zero Browser Console / Uncaught Page Errors | PASS | PASS | PASS | PASS | PASS |

---

## 2. Accessibility & Mobile Touch-Target Matrix (`tests/e2e/qa_accessibility_perf.py`)

| Audit Scope | Engine / Standard | Violations | Details |
|---|---|---|---|
| Landing Page — Light Mode (`390×844`) | `axe-core 4.10.2` (`wcag2a`, `wcag2aa`) | **0** | Passed contrast, headings, landmarks, keyboard-focusable comparison table region. |
| Landing Page — Dark Mode (`390×844`) | `axe-core 4.10.2` (`wcag2a`, `wcag2aa`) | **0** | Fixed `a { color: var(--accent) }` & dark muted contrast tokens. |
| Studio App (`390×844`) | `axe-core 4.10.2` (`wcag2a`, `wcag2aa`) | **0** | Zero WCAG 2.1 AA failures. |
| Interactive Targets Height Check | DOM `getBoundingClientRect().height < 36px` | **0** | Fixed `.btn-sm` (`min-height: 40px`) and `button.pill` (`min-height: 38px`). |
| Keyboard Focus Progression | `Tab` × 2 | **PASS** | `activeElement.tagName = BUTTON`. |

---

## 3. Shared Intelligence Packages (`vitest v5.1.2`)

| Suite File | Cases | Result | Key Assertions |
|---|---|---|---|
| `tests/unit/shared-core.test.ts` | 9 | PASS | Stage 1 filter rules, EXIF orientation/GPS safety, quality math, LSH clustering, event discovery without synthetic GPS |
| `tests/integration/ranking-and-drafts.test.ts` | 6 | PASS | Face-absent weight redistribution, MMR cross-draft diversity, aesthetic sequencing, export exclusion, caption/trend engines |
| `tests/unit/edge-cases.test.ts` | 4 | PASS | Empty input handling, non-ASCII filenames, missing GPS (`undefined`), `IMG_*.png` preservation (**BUG-05**) |
| `tests/unit/qa-regressions.test.ts` | 4 | PASS | Overexposed vs normal landscape non-merge, square vivid plated food classification, RAW `.dng` rejection, pinned LRU eviction |
| **Total** | **23** | **23 PASS** | Clean `pnpm typecheck`, `pnpm build`, and `node scripts/release/verify-release.mjs` |

---

## 4. Native Android & Native iOS Automated Suites

| Platform | Target / Environment | Suite & Result | Scope Covered |
|---|---|---|---|
| **Android** | JVM Unit Tests (`./gradlew test`) | **PASS** | `CurationEngineTest` (Stage 1, 3 drafts w/ export exclusion, preference weight bounds) |
| **Android** | `Pixel_3a_API_33_arm64-v8a` (AVD, Android 13) (`./gradlew connectedDebugAndroidTest`) | **4 / 4 PASS** | `CurationEngine.analyzeBitmap`, `PreferenceStore` round-trip, `MediaRepository.exportToNextInstaPostCollection` via `MediaStore`, `CurationWorker` `WorkManager` scheduling |
| **Android** | Emulator Release Install (`app-arm64-v8a-release.apk`) | **PASS** | Cold launch `TotalTime=4185ms`, resumed activity verified, 0 `AndroidRuntime:E` crashes |
| **iOS** | `iPhone 16 Simulator` (iOS 18.6, `xcodebuild test`) | **6 / 6 PASS** | Stage 1 exclusions, event GPS non-fabrication, 3 distinct drafts + exclusion, Core Image dimension/scale preservation (**BUG-11**), duplicate burst grouping, `BGProcessingTask` identifier match |
| **Physical iPhone** | Real Hardware (`iOS` PhotoKit / Safari PWA) | **NOT RUN (USB device absent)** | See [PHYSICAL_IPHONE_CHECKLIST.md](PHYSICAL_IPHONE_CHECKLIST.md) |
| **Physical Android** | Real Hardware (`Android 13–15` Sideload / Advanced Flow) | **NOT RUN (Hardware absent)** | See [PHYSICAL_ANDROID_CHECKLIST.md](PHYSICAL_ANDROID_CHECKLIST.md) |
