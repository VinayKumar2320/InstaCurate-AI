import React from 'react';
import { ShieldIcon, SparkIcon } from './Icons.js';

interface LandingPageProps {
  onLaunchApp: () => void;
  canInstallPwa: boolean;
  onInstallPwa: () => void;
  isStandalone: boolean;
  theme: 'light' | 'dark' | 'system';
  onToggleTheme: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  onLaunchApp,
  canInstallPwa,
  onInstallPwa,
  isStandalone,
  onToggleTheme,
}) => {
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
        <span className="pill pill-accent" style={{ marginBottom: 12 }}>
          100% Free · On-Device AI · Zero Accounts
        </span>
        <h1 className="serif-title" style={{ fontSize: 'clamp(1.9rem, 5vw, 3rem)', lineHeight: 1.12, marginBottom: 12 }}>
          Take the memories. Let AI curate the story.
        </h1>
        <p className="muted" style={{ maxWidth: 680, fontSize: '1.03rem', marginBottom: 20 }}>
          Returned from a trip with 800 photos and no time to sort bursts, fix lighting, or sequence a carousel?
          InstaCurate AI analyzes your photographs locally on your phone, groups events, removes duplicate clutter,
          and prepares three distinct Instagram drafts—without ever uploading a single photo.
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
            className="btn"
            href="https://github.com/VinayKumar2320/InstaCurate-AI/releases"
            target="_blank"
            rel="noreferrer"
          >
            Download Android APK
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
            Multi-stage screening filters screenshots & blurry frames, clusters near-duplicates via LSH perceptual hashing, and ranks shots by category-aware quality.
          </p>
        </div>
        <div className="card">
          <h3 style={{ marginBottom: 6 }}>Three Distinct Drafts</h3>
          <p className="muted" style={{ margin: 0 }}>
            Maximum Marginal Relevance (MMR) generates Cinematic Travel, Casual Photo Dump, and Editorial carousels with minimal overlap, captions, and music metadata.
          </p>
        </div>
        <div className="card">
          <h3 className="row" style={{ marginBottom: 6 }}>
            <ShieldIcon size={18} /> Privacy-First Architecture
          </h3>
          <p className="muted" style={{ margin: 0 }}>
            No mandatory accounts, no ads, no cloud photo uploads, and optional EXIF location stripping on export. Works offline after initial load.
          </p>
        </div>
      </section>

      <section className="grid-2" style={{ marginBottom: 20 }}>
        <div className="card">
          <h3 style={{ marginBottom: 8 }}>iPhone Installation (Public PWA)</h3>
          <ol className="muted" style={{ paddingLeft: 18, margin: 0 }}>
            <li>Open this site in <strong>Safari</strong> on iPhone.</li>
            <li>Tap the <strong>Share</strong> button at the bottom bar.</li>
            <li>Choose <strong>Add to Home Screen</strong>, then launch InstaCurate from your home screen.</li>
          </ol>
          <p className="micro" style={{ marginTop: 10, marginBottom: 0 }}>
            Honest PWA scope: Safari web apps use the native iOS photo picker for privacy—they cannot automatically scan your entire Apple Photos library in the background or directly create native Apple Photos albums. Use Export / Share to save your ordered <strong>Next Insta Post</strong> set.
          </p>
        </div>

        <div className="card">
          <h3 style={{ marginBottom: 8 }}>Android & Native iOS Source</h3>
          <p className="muted" style={{ marginTop: 0 }}>
            <strong>Android APK:</strong> Download the free signed release APK from GitHub Releases. Note: Under Google’s 2026–2027 Android Developer Verification rollout (enforced in Brazil, Indonesia, Singapore, and Thailand since Sept 30, 2026), unverified direct APKs use Android’s Advanced Flow or <code>adb install</code>.
          </p>
          <p className="muted" style={{ marginBottom: 0 }}>
            <strong>Native iOS (Developer / Personal Build):</strong> Open <code>apps/ios</code> in Xcode on macOS and sign with a free Personal Team (Apple enforces a 7-day certificate expiration for free personal builds).
          </p>
        </div>
      </section>

      <section className="card" style={{ marginBottom: 20 }}>
        <h3 style={{ marginBottom: 10 }}>Platform Capability Comparison</h3>
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Capability</th>
                <th>Public PWA (iPhone & Android)</th>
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
                <td>Background Indexing</td>
                <td>Web Worker + IndexedDB Checkpoints (active tab)</td>
                <td>WorkManager (charging/battery constraints)</td>
                <td>BGTaskScheduler (OS-scheduled)</td>
              </tr>
              <tr>
                <td>Next Insta Post Collection</td>
                <td>Ordered ZIP / Individual / Web Share</td>
                <td>MediaStore Collection + ShareSheet</td>
                <td>Native Apple Photos Album</td>
              </tr>
              <tr>
                <td>Cost & Accounts</td>
                <td>$0 · No account required</td>
                <td>$0 · No Play Store account required</td>
                <td>$0 with Personal Team (7-day expiry)</td>
              </tr>
            </tbody>
          </table>
        </div>
      </section>

      <section className="grid-2" style={{ marginBottom: 20 }}>
        <div className="card">
          <h3 style={{ marginBottom: 8 }}>Frequently Asked Questions</h3>
          <p className="muted" style={{ marginTop: 0 }}>
            <strong>Are my photos ever sent to a server?</strong><br />
            No. Analysis runs in local Web Workers (PWA), Kotlin/LiteRT (Android), or Vision/Core ML (iOS).
          </p>
          <p className="muted" style={{ marginBottom: 0 }}>
            <strong>Does InstaCurate auto-post to Instagram?</strong><br />
            No. We avoid unofficial APIs and never ask for Instagram passwords. You review, approve, copy your caption, and finish publishing inside Instagram.
          </p>
        </div>
        <div className="card">
          <h3 style={{ marginBottom: 8 }}>Privacy Policy & Architecture Budgets</h3>
          <p className="muted" style={{ marginTop: 0 }}>
            Target PWA shell: <strong>&lt; 5 MB</strong> compressed · Target Android APK: <strong>&lt; 30 MB</strong> · Default LRU cache budget: <strong>100 MB</strong> (thumbnails only, never duplicates originals).
          </p>
          <p className="micro" style={{ marginBottom: 0 }}>
            MIT Licensed · Zero ad SDKs · Zero third-party analytics · See <code>PRIVACY.md</code> and <code>docs/benchmarks/</code> in the repository for measured numbers.
          </p>
        </div>
      </section>
    </div>
  );
};
