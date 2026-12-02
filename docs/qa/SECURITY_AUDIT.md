# InstaCurate AI — Security & Privacy Audit Report

**Audit Date:** December 1, 2026  
**Scope:** Deployed PWA (`https://instacurate-ai.pages.dev`), Web Worker + IndexedDB Storage, Android APKs (`v1.0.0-beta.1`), iOS SwiftUI Source, Dependency Graph (`pnpm audit`), and CI/Release Artifacts.

---

## 1. Security Controls Verified

| Control Domain | Implementation & Verification | Result |
|---|---|---|
| **HTTP Security Headers (`apps/web/public/_headers`)** | `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: no-referrer`, `Permissions-Policy: camera=(), microphone=(), geolocation=()`, strict `Content-Security-Policy` (`default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; object-src 'none'; frame-ancestors 'none'`). | **PASS** |
| **Zero Outbound Photo Uploads** | Automated Playwright request interception across 5 browser configs (`qa_production_pwa.py` `AI-01`) confirmed **0 external uploads** (`external uploads=0`) while decoding real JPEGs and running `MobileNetV3-Small` ONNX. | **PASS** |
| **AI Model Integrity (SHA-256)** | Both Web Worker (`analyzer.worker.ts`) and Android (`ModelManager.kt`) verify `mobilenet_v3_small_int8.onnx` (`5,357,948` bytes) against `ad4a68661dd5d68b923f47cc33529dd75237a5168575cf401dfec84db40b9e10` before initializing an ONNX Runtime session; verified in CI and `scripts/release/verify-release.mjs`. | **PASS** |
| **EXIF Metadata Stripping on Export** | Exported slides are re-encoded cleanly via Canvas 2D `toBlob` (PWA), `Bitmap.compress` (Android), and UIImage/Core Image renderers (iOS) when EXIF stripping is enabled (default `ON`), dropping embedded GPS and camera serial tags. | **PASS** |
| **Ordered ZIP Filename Sanitization** | Inspected ZIP entries in live Chromium/Firefox/WebKit downloads (`EXP-01`): zero path traversal segments (`..` or leading `/`) verified cleanly (`safe_names=True`). | **PASS** |
| **Dependency Vulnerability Scan** | Initial `pnpm audit` reported 7 advisories strictly inside devDependencies (`vitest@3.x` / unused `vite-plugin-pwa`). Removed `vite-plugin-pwa` and upgraded `vitest` to `5.1.2`. Re-ran `pnpm audit --audit-level=low` → **`No known vulnerabilities found`**. | **PASS** |
| **Release Signing & Secret Hygiene** | Permanent Android release keystore stored outside repository (`~/.instacurate-signing/`); no keystore files, passwords, or Wrangler OAuth tokens committed in git or release artifacts. | **PASS** |
| **APK Verification (`SHA256SUMS.txt`)** | `arm64-v8a`: `77f1e89904210c3736c86c4f85b5c226892ee434cced583891719c43e7d3abf3`; `armeabi-v7a`: `bdcb05e725a4af49114aa646108dcb756498df363e9bf8c58a4b29178268ce6f`. | **PASS** |

---

## 2. Privacy Guarantees & User Controls

- **Zero accounts, zero analytics/telemetry SDKs, zero ad SDKs, zero Instagram credentials collected.**
- **Data Deletion:** `Settings → Wipe All Analysis & Draft Data` clears all IndexedDB stores and revokes object URLs in memory cleanly without ever altering user camera-roll originals.
- **Permission Boundaries:**
  - Browser sandbox restricts access strictly to user-picked files.
  - Android exports only write newly created copies to `Pictures/Next Insta Post`.
  - iOS creates copies inside a `"Next Insta Post"` album and handles Limited Photo Library selection cleanly.
