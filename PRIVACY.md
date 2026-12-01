# Privacy Policy — InstaCurate AI

**Last Updated:** December 1, 2026

InstaCurate AI is built on a **local-first, privacy-by-architecture** guarantee: your photographs never leave your device unless you explicitly choose to share or export them.

## 1. Data Collection & Processing
- **No Accounts Required:** InstaCurate AI does not require registration, email addresses, phone numbers, or Instagram credentials.
- **On-Device Photo Analysis:** All image screening, perceptual hashing, duplicate clustering, aesthetic scoring, caption generation, and nondestructive photo editing run locally inside your browser (Web Workers / WebAssembly / WebGPU) or native app (Android Kotlin / iOS Swift).
- **No Photo Uploads:** We operate no central servers that receive, store, or analyze your photographs.
- **No Advertising or Analytics SDKs:** InstaCurate AI includes zero third-party ad networks, behavioral trackers, or telemetry beacons.
- **No Remote Facial Recognition:** Optional "This is me" or local face-presence checks never transmit facial data or templates off your device and can be cleared at any time.

## 2. Optional Network Requests
Network access is used solely for:
1. Initial loading and updates of the application shell.
2. Optional user-initiated downloads of compact open-source CV models (verified via SHA-256 checksum).
3. Optional fetching of the static, non-personalized `trends.json` aesthetic catalog.

You can disable all optional network requests in **Settings → Privacy & Network**.

## 3. Location & Metadata
- GPS coordinates embedded in your photo EXIF are read **only locally** to group trips/events (e.g., clustering nearby photos) and are never logged, transmitted, or fabricated.
- On export, you can toggle **Strip EXIF metadata** so exported derivatives exclude GPS coordinates and camera serial details.

## 4. User Controls
Inside **Settings → Privacy & Storage**, you can at any time:
- Clear thumbnail & analysis caches.
- Remove downloaded AI models.
- Reset learned aesthetic preferences.
- Delete all drafts and local database records.
- Revoke photo permissions via your operating system settings.
