import React, { useMemo } from 'react';
import { ShieldIcon, SparkIcon } from './Icons.js';

interface LandingPageProps {
  onLaunchApp: () => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  isStandalone: boolean;
  theme: 'light' | 'dark' | 'system';
  onToggleTheme: () => void;
}

type DetectedPlatform = 'ios' | 'android' | 'desktop';

function detectClientPlatform(): DetectedPlatform {
  if (typeof navigator === 'undefined') return 'desktop';
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return 'ios';
  if (/Android/i.test(ua)) return 'android';
  return 'desktop';
}

const APK_ARM64_URL =
  'https://github.com/VinayKumar2320/InstaCurate-AI/releases/download/v1.0.0-beta.1/InstaCurate-AI-v1.0.0-beta.1-arm64-v8a.apk';
const APK_ARM32_URL =
  'https://github.com/VinayKumar2320/InstaCurate-AI/releases/download/v1.0.0-beta.1/InstaCurate-AI-v1.0.0-beta.1-armeabi-v7a.apk';
const APK_ARM64_SHA256 = '77f1e89904210c3736c86c4f85b5c226892ee434cced583891719c43e7d3abf3';
const APK_ARM32_SHA256 = 'bdcb05e725a4af49114aa646108dcb756498df363e9bf8c58a4b29178268ce6f';

export const LandingPage: React.FC<LandingPageProps> = ({
  onLaunchApp,
  canInstallPwa,
  onInstallPwa,
  isStandalone,
  onToggleTheme,
}) => {
  const clientPlatform = useMemo(() => detectClientPlatform(), []);

  return (
    <div className="landing-shell">
      <header className="row-between" style={{ paddingBottom: 20 }}>
        <div className="brand-mark">
          <img src="/icons/icon.svg" alt="InstaCurate AI logo" />
          <span>InstaCurate AI</span>
        </div>
        <div className="row">
          <button className="btn btn-sm" onClick={onToggleTheme}>
            Theme
          </button>
          <button className="btn btn-primary btn-sm" onClick={onLaunchApp}>
            <SparkIcon size={15} /> Open Studio
          </button>
        </div>
      </header>

      <section className="hero-card" style={{ marginBottom: 20 }}>
        <div className="row" style={{ marginBottom: 12 }}>
          <span className="pill pill-accent">100% Free · On-Device AI · Zero Accounts</span>
          <span className="pill">
            Detected:{' '}
            {clientPlatform === 'ios'
              ? 'iPhone / iPad (Recommended: Safari PWA)'
              : clientPlatform === 'android'
                ? 'Android (Recommended: Signed APK or PWA)'
                : 'Desktop (Web App & Mobile Install)'}
          </span>
        </div>
        <h1
          className="serif-title"
          style={{ fontSize: 'clamp(1.9rem, 5vw, 3rem)', lineHeight: 1.12, marginBottom: 12 }}
        >
          Take the memories. Let AI curate the story.
        </h1>
        <p className="muted" style={{ maxWidth: 680, fontSize: '1.03rem', marginBottom: 20 }}>
          Returned from a trip with hundreds of photos and no time to sort bursts, balance lighting, or
          sequence a carousel? InstaCurate AI analyzes your photographs locally on your phone, groups
          memories, removes duplicate clutter, and builds three distinct Instagram drafts—without
          subscriptions, ads, accounts, or ever uploading a private photo.
        </p>

        <div className="row">
          <button className="btn btn-primary" onClick={onLaunchApp}>
            <SparkIcon size={17} /> {isStandalone ? 'Resume Curating' : 'Launch Web App Now'}
          </button>
          {canInstallPwa && (
            <button className="btn btn-soft" onClick={onInstallPwa}>
              Install Web App
            </button>
          )}
          <a
            className={`btn ${clientPlatform === 'android' ? 'btn-soft' : ''}`}
            href={APK_ARM64_URL}
            target="_blank"
            rel="noreferrer"
          >
            Download Android APK (Recommended · arm64 · 20 MB)
          </a>
          <a
            className="btn"
            href="https://github.com/VinayKumar2320/InstaCurate-AI"
            target="_blank"
            rel="noreferrer"
          >
            GitHub Repository
          </a>
        </div>
      </section>

      <section className="grid-3" style={{ marginBottom: 20 }}>
        <div className="card">
          <h3 style={{ marginBottom: 6 }}>Zero-Effort Curation</h3>
          <p className="muted" style={{ margin: 0 }}>
            Multi-stage screening filters screenshots &amp; blurry frames, clusters near-duplicates via LSH
            perceptual hashing, and optionally runs quantized MobileNetV3-Small on-device.
          </p>
        </div>
        <div className="card">
          <h3 style={{ marginBottom: 6 }}>Three Distinct Drafts</h3>
          <p className="muted" style={{ margin: 0 }}>
            Maximum Marginal Relevance (MMR) generates Cinematic Travel, Casual Photo Dump, and Editorial
            carousels with minimal overlap, captions, and music metadata.
          </p>
        </div>
        <div className="card">
          <h3 className="row" style={{ marginBottom: 6 }}>
            <ShieldIcon size={18} /> Privacy-First Architecture
          </h3>
          <p className="muted" style={{ margin: 0 }}>
            No mandatory accounts, no ads, no cloud photo uploads, and optional EXIF location stripping on
            export. Core curation works offline after initial load.
          </p>
        </div>
      </section>

      {/* Real Application Screenshots */}
      <section className="card" style={{ marginBottom: 20 }}>
        <div className="row-between" style={{ marginBottom: 12 }}>
          <div>
            <h3>Inside the Studio (Real Screenshots)</h3>
            <div className="micro">Captured using non-private public sample photographs</div>
          </div>
          <button className="btn btn-sm btn-soft" onClick={onLaunchApp}>
            Try It Now
          </button>
        </div>
        <div className="grid-3">
          <div className="card-elevated" style={{ padding: 10 }}>
            <img
              src="/screenshots/app-drafts-mobile.png"
              alt="InstaCurate AI three distinct drafts comparison"
              style={{ borderRadius: 10, border: '1px solid var(--border)', marginBottom: 8 }}
            />
            <strong style={{ fontSize: '0.88rem' }}>Three Distinct Drafts</strong>
            <div className="micro">MMR diversity selection with story roles</div>
          </div>
          <div className="card-elevated" style={{ padding: 10 }}>
            <img
              src="/screenshots/app-editor-mobile.png"
              alt="InstaCurate AI nondestructive photo editor"
              style={{ borderRadius: 10, border: '1px solid var(--border)', marginBottom: 8 }}
            />
            <strong style={{ fontSize: '0.88rem' }}>Nondestructive Photo Editor</strong>
            <div className="micro">8 presets, sliders, crop &amp; before/after</div>
          </div>
          <div className="card-elevated" style={{ padding: 10 }}>
            <img
              src="/screenshots/app-export-mobile.png"
              alt="InstaCurate AI Next Insta Post collection export"
              style={{ borderRadius: 10, border: '1px solid var(--border)', marginBottom: 8 }}
            />
            <strong style={{ fontSize: '0.88rem' }}>Next Insta Post Handoff</strong>
            <div className="micro">Ordered slides, ZIP export &amp; EXIF stripping</div>
          </div>
        </div>
      </section>

      <section className="grid-2" style={{ marginBottom: 20 }}>
        <div
          className="card"
          style={clientPlatform === 'ios' ? { borderColor: 'var(--accent)' } : undefined}
        >
          <div className="row-between" style={{ marginBottom: 8 }}>
            <h3>Install on iPhone (Public PWA)</h3>
            {clientPlatform === 'ios' && <span className="pill pill-accent">Recommended for your device</span>}
          </div>
          <ol className="muted" style={{ paddingLeft: 18, margin: 0 }}>
            <li>Open this URL in <strong>Safari</strong> on your iPhone.</li>
            <li>Tap the <strong>Share</strong> icon in Safari&apos;s bottom bar.</li>
            <li>Tap <strong>Add to Home Screen</strong>, then open InstaCurate from your home screen.</li>
          </ol>
          <p className="micro" style={{ marginTop: 10, marginBottom: 0 }}>
            Platform honesty: Safari PWAs use the native iOS photo picker—they cannot automatically scan
            your full Apple Photos library in the background, continuously process while suspended, or
            create native Apple Photos albums directly. Developers on macOS can also build the native
            SwiftUI app in <code>apps/ios</code> with a free Xcode Personal Team (7-day expiry).
          </p>
        </div>

        <div
          className="card"
          style={clientPlatform === 'android' ? { borderColor: 'var(--accent)' } : undefined}
        >
          <div className="row-between" style={{ marginBottom: 8 }}>
            <h3>Install on Android (Signed APK or PWA)</h3>
            {clientPlatform === 'android' && (
              <span className="pill pill-accent">Recommended for your device</span>
            )}
          </div>
          <p className="muted" style={{ marginTop: 0 }}>
            Download the signed beta release APK for Android 8.0+ (or tap <strong>Install App</strong> in
            Chrome for zero-sideload PWA setup):
          </p>
          <div className="row" style={{ marginBottom: 8 }}>
            <a className="btn btn-sm btn-primary" href={APK_ARM64_URL} target="_blank" rel="noreferrer">
              arm64-v8a (Recommended · 20 MB)
            </a>
            <a className="btn btn-sm" href={APK_ARM32_URL} target="_blank" rel="noreferrer">
              armeabi-v7a (Older 32-bit · 15 MB)
            </a>
          </div>
          <div className="micro" style={{ wordBreak: 'break-all', marginBottom: 8 }}>
            arm64 SHA-256: <code>{APK_ARM64_SHA256}</code>
            <br />
            armeabi-v7a SHA-256: <code>{APK_ARM32_SHA256}</code>
          </div>
          <p className="micro" style={{ marginBottom: 0 }}>
            Android verification note: Under Google&apos;s 2026–2027 Android Developer Verification rollout
            (active in Brazil, Indonesia, Singapore, and Thailand since Sept 30, 2026), certified devices in
            enforced regions prompt Android&apos;s Advanced Flow for direct APK installs outside Play Store,
            or support standard <code>adb install</code>.
          </p>
        </div>
      </section>

      <section className="card" style={{ marginBottom: 20 }}>
        <h3 style={{ marginBottom: 10 }}>Platform Capability Comparison</h3>
        <div className="table-wrap" tabIndex={0} role="region" aria-label="Platform capability comparison">
          <table>
            <thead>
              <tr>
                <th>Capability</th>
                <th>Public PWA (iPhone &amp; Android)</th>
                <th>Native Android App</th>
                <th>Native iOS (Xcode Source)</th>
              </tr>
            </thead>
            <tbody>
              <tr>
                <td>Photo Selection</td>
                <td>Native Picker / File System Access</td>
                <td>Photo Picker + MediaStore Index</td>
                <td>PhotoKit (Full or Limited Access)</td>
              </tr>
              <tr>
                <td>On-Device AI</td>
                <td>CV Baseline + Optional MobileNetV3 WASM (5.36 MB)</td>
                <td>CV Baseline + Optional MobileNetV3 ONNX</td>
                <td>Apple Vision + Core Image</td>
              </tr>
              <tr>
                <td>Background Indexing</td>
                <td>Web Worker + IndexedDB Checkpoints (active tab)</td>
                <td>WorkManager (charging/battery constraints)</td>
                <td>BGTaskScheduler (OS-scheduled)</td>
              </tr>
              <tr>
                <td>Next Insta Post Collection</td>
                <td>Ordered ZIP / Individual / Share Sheet</td>
                <td>MediaStore Collection + ShareSheet</td>
                <td>Native Apple Photos Album</td>
              </tr>
              <tr>
                <td>Cost &amp; Accounts</td>
                <td>$0 · No account required</td>
                <td>$0 · No Play Store account required</td>
                <td>$0 with Personal Team (7-day expiry)</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid-2">
        <div className="card">
          <h3 style={{ marginBottom: 8 }}>Release Notes (v1.0.0-beta.1)</h3>
          <ul className="muted" style={{ paddingLeft: 18, margin: 0 }}>
            <li>Offline-first PWA shell (~139 KB gzipped; optional MobileNetV3 ONNX 5.36 MB).</li>
            <li>Native Android signed beta APKs (20 MB arm64-v8a / 15 MB armeabi-v7a) with WorkManager &amp; ONNX Runtime.</li>
            <li>Native iOS SwiftUI project with PhotoKit, Apple Vision, Core Image &amp; BGTaskScheduler.</li>
            <li>Zero subscriptions, zero ads, zero mandatory accounts, zero automated Instagram posting.</li>
          </ul>
        </div>
        <div className="card">
          <h3 style={{ marginBottom: 8 }}>Frequently Asked Questions &amp; Privacy</h3>
          <p className="muted" style={{ marginTop: 0 }}>
            <strong>Are my private photos ever uploaded?</strong> Never. Network traffic during analysis is
            zero—verified in end-to-end browser tests. Optional EXIF stripping removes GPS coordinates before
            export.
          </p>
          <p className="muted" style={{ marginBottom: 0 }}>
            <strong>Does InstaCurate auto-post to Instagram?</strong> No. We never collect Instagram
            passwords or use unofficial APIs. You approve drafts, copy captions, and finish publishing inside
            Instagram.{' '}
            <a
              href="https://github.com/VinayKumar2320/InstaCurate-AI/blob/main/PRIVACY.md"
              target="_blank"
              rel="noreferrer"
            >
              Read Full Privacy Policy
            </a>
            .
          </p>
        </div>
      </section>
    </div>
  );
};
