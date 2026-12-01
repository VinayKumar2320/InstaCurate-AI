# InstaCurate AI

> **Take the memories. Let AI curate the story.**

InstaCurate AI is a free, local-first, privacy-first mobile photography assistant that turns hundreds of trip and lifestyle photographs into three distinct, ready-to-publish Instagram carousel drafts—without accounts, ads, subscriptions, or cloud photo uploads.

## Key Features
- **Zero-Effort Curation:** Multi-stage on-device screening removes screenshots, blurry frames, and burst clutter without altering original photographs.
- **LSH Duplicate Clustering:** 4×16-bit Locality-Sensitive Hashing over 64-bit `dHash` groups near-duplicates and picks the sharpest frame while keeping alternatives accessible.
- **Nested Trip & Event Discovery:** Clusters memories using capture timestamps and EXIF GPS (only when present; never fabricated).
- **Category-Aware Ranking & MMR Drafts:** Redistributes facial weights proportionally for landscapes/food, and uses Maximum Marginal Relevance (MMR) to generate three distinct drafts (e.g., *Cinematic Travel Story*, *Casual Photo Dump*, *Editorial Collection*).
- **Nondestructive Editor, Captions & Music:** Hardware/Canvas preview editing, offline 9-tone caption generator, curated music metadata suggestions, and explicit EXIF-stripped export into **Next Insta Post**.
- **On-Device Preference Learning:** Adapts from your approvals, removals, cover swaps, and caption choices; includes *"Don't repeat my last post"* and one-tap reset.

## Architecture & Repository Layout
- `packages/shared-schemas` — Versioned TypeScript schemas & migration helpers for 19 core domain entities
- `packages/shared-core` — Stage 1 filter, Stage 2 pixel quality & `dHash`/`aHash`, LSH duplicate detection, nested event clustering, resumable job queue & LRU cache eviction
- `packages/ranking-engine` — Category-aware scoring, weight redistribution, and adaptive preference learning
- `packages/draft-generator` — MMR diversity-aware 3-draft builder & storytelling carousel sequencer
- `packages/caption-engine` & `packages/trend-engine` — Offline caption engine & static trend/music matcher
- `apps/web` — Offline-first React/Vite Progressive Web App + Landing Page (IndexedDB + Web Workers + optional SHA-256 verified MobileNetV3 ONNX)
- `apps/android` — Native Kotlin + Jetpack Compose + Material 3 + Photo Picker + MediaStore + WorkManager + `"Next Insta Post"` MediaStore collection
- `apps/ios` — Native SwiftUI + PhotoKit + Apple Vision + Core Image + `BGTaskScheduler` + `"Next Insta Post"` Apple Photos album
- `models/` — MobileNetV3-Small ONNX export & quantization pipeline, checksum registry, and 50–10,000-photo benchmark suite

## Installation & Platform Honesty
- **Public iPhone & Android Web App (PWA):** Open in Safari (iOS) → Share → **Add to Home Screen**, or Chrome (Android) → **Install App**. Safari PWAs use the native iOS picker and cannot scan the full Apple Photos library in the background or directly create Apple Photos albums; exports download as ordered files/ZIP or use the Share Sheet.
- **Native Android APK:** Built cleanly with R8 minification and release signing support (`apps/android`). See [Installation Guide](docs/installation/guide.md) for Google's 2026–2027 Android Developer Verification / Advanced Flow & `adb install` notes.
- **Native iOS Source:** Open `apps/ios/InstaCurateAI.xcodeproj` in Xcode with a free Personal Team (Apple enforces a 7-day expiry on personal builds).

## Local Development & Verification
```bash
pnpm install
pnpm build
pnpm test
node scripts/release/verify-release.mjs
node --experimental-strip-types scripts/benchmark/run-ts-benchmark.ts
```

## Documentation
- [Architecture Overview](docs/architecture/overview.md)
- [Installation Guide](docs/installation/guide.md)
- [Privacy Policy](PRIVACY.md)
- [Measured Benchmarks](docs/benchmarks/results.md)
- [Hosting & Distribution Limits](docs/distribution/platform-limits-and-hosting.md)
- [MobileNetV3-Small Model Card](docs/model-cards/mobilenet_v3_small_int8.md)

## License
MIT License — see [LICENSE](LICENSE) and [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).
