# Physical iPhone Validation Checklist (`NOT RUN` — Manual User Hardware Protocol)

Use this checklist on a physical iPhone (iOS 17/18+) before removing the beta designation for iOS.

---

## Part A: Installable Safari PWA (`https://instacurate-ai.pages.dev`)

- [ ] Open `https://instacurate-ai.pages.dev` in **iOS Safari** and confirm zero layout clipping around the notch / Dynamic Island / home indicator.
- [ ] Tap **Share → Add to Home Screen**, open the installed **InstaCurate** icon, and verify standalone launch without Safari address bar.
- [ ] Pick **20–50 real camera roll JPEGs & HEICs** via the native photo picker (including portrait, group, food, landscape, screenshot, and burst photos).
- [ ] Toggle **Neural Vision (`MobileNetV3 5.36 MB`)**, complete analysis, enable Airplane Mode, force-close & reopen the Home Screen PWA, and verify offline reload + IndexedDB persisted drafts and thumbnails display cleanly (**BUG-08** verification on real iOS WebKit!).
- [ ] Verify non-destructive Photo Editor presets (`vintage film`, crop toggle, Hold/Toggle Original, Reset), copy caption + check music suggestion, tap **Approve & Stage Next Insta Post**, download Ordered ZIP / tap native iOS Share Sheet, and confirm **original Apple Photos items remain untouched**.
- [ ] Run **Profile → Wipe All Analysis & Draft Data** and verify clean state & zero storage leaks.

## Part B: Native SwiftUI iOS App (`apps/ios/InstaCurateAI.xcodeproj`)

*(See [../installation/ios-physical-device.md](../installation/ios-physical-device.md) for Xcode Personal Team signing steps.)*

- [ ] Connect physical iPhone via USB, trust Mac, build & run target `InstaCurateAI` in **Release** mode from Xcode (`Cmd+R`).
- [ ] Test **Limited Photo Library Access** ("Select Photos...") AND **Full Access** permissions (`PHPhotoLibrary`).
- [ ] Verify real `VNDetectFaceRectanglesRequest`, `VNDetectFaceLandmarksRequest`, and `VNClassifyImageRequest` results on camera photos.
- [ ] Verify Core Image filters preserve Retina `@2x`/`@3x` resolution & EXIF orientation cleanly on HEIC/JPEG photos (**BUG-11**).
- [ ] Stage carousel to **Next Insta Post** album in Apple Photos, verify EXIF GPS stripping works when toggle is enabled, verify Share Sheet handoff opens cleanly with copied caption, and confirm originals are never altered or deleted.
- [ ] Measure wall-clock time & peak memory (Xcode Memory Gauge) for 50 and 100 real photos.
