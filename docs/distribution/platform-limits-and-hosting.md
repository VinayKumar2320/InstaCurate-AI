# Hosting Quotas, Distribution Limits & Zero-Cost Analysis

| Provider | What It Hosts | Free Tier Quotas (Verified Dec 2026) | Project Compliance |
|---|---|---|---|
| **Cloudflare Pages** | Static PWA (`apps/web/dist`), landing page, `trends.json`, optional `mobilenet_v3_small_int8.onnx` | Unlimited static asset bandwidth; 500 builds/month; 1 concurrent build; 20,000 files max; **25 MiB max per individual file** | App shell is ~138 KB gzipped; `ort-wasm-simd-threaded.wasm` is 14 MB; `mobilenet_v3_small_int8.onnx` is 5.36 MB (all safely `< 25 MiB`) |
| **GitHub Releases** | Signed Android APK (`apps/android`) | Free public hosting; up to 2 GB per release asset | Android APK is `< 15 MB` |
| **GitHub Actions** | CI tests, Android APK build, weekly static `trends.json` link check | Free for public repositories (standard runner minutes) | Lightweight runs under ~3–4 minutes |

## Future Cost & Scaling Notes
- Because all photo inference, perceptual hashing, thumbnail generation, and draft assembly execute **on the user's phone**, adding 10x or 100x more users does **not** increase compute or database costs.
- Hosting providers can revise free-tier policies over time; because `apps/web/dist` is pure static files, it can be mirrored to GitHub Pages, Netlify, or any static CDN in minutes with zero code changes.
