# Installation Guide

## 1. iPhone & iPad (Public Zero-Cost PWA)
1. Open the live InstaCurate AI web URL in **Safari**.
2. Tap the **Share** button (square with upward arrow).
3. Tap **Add to Home Screen** and launch **InstaCurate** from your home screen.

### Honest iOS PWA Limitations
- Safari PWAs use the native iOS photo picker for privacy; they cannot automatically scan your entire Apple Photos library in the background or create native Apple Photos albums directly.
- Image analysis pauses if Safari suspends the tab; checkpoints are saved in IndexedDB so you can resume cleanly when reopened.

---

## 2. Android (Signed Free Release APK)
1. Download `InstaCurateAI-v1.0.0-release.apk` from **GitHub Releases**.
2. Note on **Android Developer Verification (2026–2027)**: Since September 30, 2026, Google enforces developer identity/key verification in Brazil, Indonesia, Singapore, and Thailand (expanding globally in 2027+). On certified devices in enforced regions, direct unverified APK installs are blocked by default unless you use Android's **Advanced Flow** (Developer Options / explicit acknowledgment) or install via ADB:
   ```bash
   adb install InstaCurateAI-v1.0.0-release.apk
   ```
3. You can also use the **PWA** in Chrome on Android (`Install App`) with zero APK friction.

### F-Droid Evaluation
InstaCurate AI (`apps/android`) uses only Apache-2.0 AndroidX/Jetpack/Kotlin dependencies and MIT-licensed app code with zero proprietary analytics, ads, or binary blobs—making it eligible for future F-Droid submission once tagged with reproducible release metadata.

---

## 3. Native iOS (Local Xcode Personal Build)
1. Open `apps/ios/InstaCurateAI.xcodeproj` in **Xcode** on macOS.
2. Select the `InstaCurateAI` target → **Signing & Capabilities** → choose your free **Personal Team** Apple ID and set a unique Bundle Identifier (e.g., `com.yourname.instacurate`).
3. Connect your iPhone and click **Run**.

### Personal Signing Restrictions
- Free Personal Team builds expire after **7 days** and are limited to 3 active sideloaded apps per Apple ID.
- Unsigned or personally signed IPAs cannot be redistributed to arbitrary iPhone users without an Apple Developer Program membership (\$99/year). Public iPhone users should use the **PWA**.
