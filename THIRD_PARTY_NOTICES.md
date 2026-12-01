# Third-Party Notices & Licenses

InstaCurate AI uses only permissively licensed open-source software and models.

## Web & Shared Packages
- **React & React DOM** — MIT License (Meta Platforms, Inc.)
- **Vite** — MIT License (Evan You & Vite contributors)
- **TypeScript** — Apache-2.0 License (Microsoft Corporation)
- **Vitest** — MIT License (Vitest contributors)
- **ONNX Runtime Web** (`onnxruntime-web`, optional lazy-loaded inference) — MIT License (Microsoft Corporation)
- **JSZip** (optional ordered carousel zip export) — MIT / GPLv3 dual-licensed (chosen under MIT)

## Computer Vision Models (Optional On-Demand)
- **MobileNetV3-Small** (ImageNet-1K pretrained weights via `torchvision`, exported & INT8 quantized to ONNX) — BSD-3-Clause License (`torchvision`) / Apache-2.0 (Google MobileNetV3 architecture).

## Native Android (`apps/android`)
- **AndroidX / Jetpack Compose / Material 3 / WorkManager / Room / ExifInterface** — Apache-2.0 License (Google LLC / AOSP)
- **Kotlin & Kotlin Coroutines** — Apache-2.0 License (JetBrains)

## Native iOS (`apps/ios`)
- **Apple System Frameworks** (SwiftUI, PhotoKit, Vision, CoreImage, BackgroundTasks, UserNotifications) — Apple SDK License (built into iOS).

## Icons & Fonts
- All UI icons are custom inline SVGs created for InstaCurate AI (MIT License).
- Typography uses native system font stacks (`-apple-system`, `SF Pro`, `Roboto`, `Inter` fallback) with zero external font tracking requests.
