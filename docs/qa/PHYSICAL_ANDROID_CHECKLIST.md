# Physical Android Phone Validation Checklist (`NOT RUN` — Manual Hardware Protocol)

Use this checklist on a physical Android device (Android 12–15) before promoting `v1.0.0-beta.1` to `v1.0.0`.

---

## Part A: Signed Release APK Sideload & Regional Flows

- [ ] Download **`InstaCurate-AI-v1.0.0-beta.1-arm64-v8a.apk`** (`SHA-256: 77f1e89904210c3736c86c4f85b5c226892ee434cced583891719c43e7d3abf3`) from [GitHub Releases](https://github.com/VinayKumar2320/InstaCurate-AI/releases/tag/v1.0.0-beta.1).
- [ ] Test installation via standard Chrome/Files installer (and verify Android Advanced Flow prompt documentation if testing in an enforced Developer Verification region) or via `adb install`.
- [ ] Test Chrome PWA (`https://instacurate-ai.pages.dev`) **Install App** flow, WebAPK icon, and offline launch.

## Part B: Native Kotlin App Core Workflows & Performance

- [ ] Grant Android 13+ `READ_MEDIA_IMAGES` / **Partial Photo Access** (`READ_MEDIA_VISUAL_USER_SELECTED`) and verify **Photo Picker** (`PickMultipleVisualMedia`) + **MediaStore** scan work cleanly on 50–250 real camera photos without UI ANRs.
- [ ] Download optional **`MobileNetV3-Small INT8`** (`5.36 MB`) inside app settings, verify SHA-256 validation succeeds, then disable Wi-Fi / Cellular data and confirm 100% offline inference works cleanly.
- [ ] Verify **WorkManager** background curation under charging/battery constraints (`ProcessingMode`), force-stop mid-job (or lock screen), and confirm checkpoint resume avoids re-analyzing already indexed IDs.
- [ ] Generate **3 distinct drafts**, reorder slides, apply ColorMatrix editing preset, copy caption, and tap **Export to Next Insta Post**.
- [ ] Open Android Gallery / Google Photos → `Pictures/Next Insta Post` and confirm ordered JPEG copies are present, EXIF GPS metadata is stripped when toggled, original photos remain untouched, and Android ShareSheet opens Instagram cleanly.
- [ ] Capture cold start time (`am start -W`) and real-photo benchmark timings (50 / 100 photos) via Android Studio Profiler.
