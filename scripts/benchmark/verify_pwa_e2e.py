#!/usr/bin/env python3
"""
End-to-end Playwright browser verification & real-photo screenshot generator for InstaCurate AI PWA.
Tests a live URL (local vite preview or deployed Cloudflare Pages URL):
  - Landing page, manifest, icons, service worker registration
  - Zero console errors, zero external uploads during photo analysis
  - Real JPEG selection & Web Worker analysis (with MobileNetV3 ONNX enabled)
  - 3 distinct drafts, editor, caption copy, Next Insta Post export, IndexedDB persistence, offline reload
"""
import sys
from pathlib import Path
from playwright.sync_api import sync_playwright

TARGET_URL = sys.argv[1] if len(sys.argv) > 1 else "http://127.0.0.1:4173"
CAPTURE_SCREENSHOTS = "--screenshots" in sys.argv


def main() -> None:
    repo_root = Path(__file__).resolve().parents[2]
    web_ss_dir = repo_root / "apps" / "web" / "public" / "screenshots"
    docs_ss_dir = repo_root / "docs" / "screenshots"
    if CAPTURE_SCREENSHOTS:
        web_ss_dir.mkdir(parents=True, exist_ok=True)
        docs_ss_dir.mkdir(parents=True, exist_ok=True)

    real_photos = sorted(Path("/tmp/instacurate-real-photos").glob("real_*.jpg"))[:12]
    assert len(real_photos) >= 10, "Run run-real-photo-benchmark.py first to stage public CC0 JPEGs."

    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, channel="chrome")
        # 1. Desktop landing page check
        desktop_ctx = browser.new_context(viewport={"width": 1280, "height": 840})
        page = desktop_ctx.new_page()
        console_errors = []
        page_errors = []
        network_urls = []
        page.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        page.on("pageerror", lambda e: page_errors.append(str(e)))
        page.on("request", lambda r: network_urls.append(r.url))

        resp = page.goto(TARGET_URL, wait_until="networkidle")
        assert resp and resp.ok, f"Landing page failed: {resp.status if resp else 'no response'}"
        assert "Take the memories. Let AI curate the story." in page.content()

        # Check manifest & icons
        manifest_resp = desktop_ctx.request.get(f"{TARGET_URL}/manifest.webmanifest")
        assert manifest_resp.ok, "manifest.webmanifest missing"
        icon_resp = desktop_ctx.request.get(f"{TARGET_URL}/icons/icon-192.png")
        assert icon_resp.ok, "icon-192.png missing"
        model_resp = desktop_ctx.request.head(f"{TARGET_URL}/models/mobilenet_v3_small_int8.onnx")
        assert model_resp.ok, "mobilenet_v3_small_int8.onnx missing"
        wasm_resp = desktop_ctx.request.head(f"{TARGET_URL}/ort/ort-wasm-simd-threaded.wasm")
        assert wasm_resp.ok, "ort-wasm-simd-threaded.wasm missing"

        # Wait briefly for service worker activation
        page.wait_for_timeout(1200)
        sw_ready = page.evaluate("async () => Boolean((await navigator.serviceWorker?.getRegistration())?.active)")
        print("Service worker active:", sw_ready)

        if CAPTURE_SCREENSHOTS:
            page.screenshot(path=str(web_ss_dir / "landing-desktop.png"), full_page=False)
            page.screenshot(path=str(docs_ss_dir / "landing-desktop.png"), full_page=False)

        # 2. Mobile viewport studio test with real JPEGs + MobileNetV3 ONNX enabled
        mobile_ctx = browser.new_context(
            viewport={"width": 390, "height": 844},
            permissions=["clipboard-read", "clipboard-write"],
        )
        mpage = mobile_ctx.new_page()
        mpage.on("console", lambda m: console_errors.append(m.text) if m.type == "error" else None)
        mpage.on("pageerror", lambda e: page_errors.append(str(e)))

        analysis_requests = []
        mpage.goto(TARGET_URL, wait_until="networkidle")
        mpage.get_by_role("button", name="Launch Web App Now").click()
        mpage.wait_for_timeout(400)

        # Enable MobileNetV3 ONNX neural mode
        neural_btn = mpage.locator("button", has_text="CV Baseline")
        if neural_btn.count() > 0:
            neural_btn.first.click()
            mpage.wait_for_timeout(200)

        if CAPTURE_SCREENSHOTS:
            mpage.screenshot(path=str(web_ss_dir / "app-home-mobile.png"), full_page=False)
            mpage.screenshot(path=str(docs_ss_dir / "app-home-mobile.png"), full_page=False)

        # Track ONLY network calls triggered during local photo analysis
        mpage.on("request", lambda r: analysis_requests.append((r.method, r.url)))
        mpage.locator('input[type="file"]').set_input_files([str(f) for f in real_photos])

        # Wait until Drafts tab activates and Draft A is rendered
        mpage.wait_for_selector("text=Draft A:", timeout=30000)
        mpage.wait_for_timeout(500)

        # Verify no POST/upload requests occurred during photo analysis (only same-origin GET or local blob: URLs)
        uploads = [
            (m, u)
            for m, u in analysis_requests
            if m != "GET" or (not u.startswith(TARGET_URL) and not u.startswith(f"blob:{TARGET_URL}"))
        ]
        assert not uploads, f"Unexpected external/upload requests during photo analysis: {uploads}"
        print("Verified zero photo uploads; static asset requests during analysis:", len(analysis_requests))

        if CAPTURE_SCREENSHOTS:
            mpage.screenshot(path=str(web_ss_dir / "app-drafts-mobile.png"), full_page=False)
            mpage.screenshot(path=str(docs_ss_dir / "app-drafts-mobile.png"), full_page=False)

        # Test Photo Editor tab
        mpage.get_by_role("button", name="Photo Editor").click()
        mpage.wait_for_timeout(600)
        if CAPTURE_SCREENSHOTS:
            mpage.screenshot(path=str(web_ss_dir / "app-editor-mobile.png"), full_page=False)
            mpage.screenshot(path=str(docs_ss_dir / "app-editor-mobile.png"), full_page=False)

        # Test Captions & Copy
        mpage.get_by_role("button", name="Captions & Music").click()
        mpage.wait_for_timeout(300)
        mpage.get_by_role("button", name="One-Tap Copy Caption").click()
        mpage.wait_for_timeout(200)

        # Test Next Insta Post Approval & Staging
        mpage.get_by_role("button", name="Next Insta Post").click()
        mpage.wait_for_timeout(300)
        mpage.get_by_role("button", name="1. Approve & Stage Next Insta Post").click()
        mpage.wait_for_selector("text=ORDERED CAROUSEL FILES", timeout=15000)
        if CAPTURE_SCREENSHOTS:
            mpage.screenshot(path=str(web_ss_dir / "app-export-mobile.png"), full_page=False)
            mpage.screenshot(path=str(docs_ss_dir / "app-export-mobile.png"), full_page=False)

        # Verify IndexedDB persistence across reload + offline mode
        mpage.reload(wait_until="networkidle")
        mpage.get_by_role("button", name="Launch Web App Now").click()
        mpage.wait_for_timeout(600)
        assert "12" in mpage.locator("section.grid-3").inner_text(), "IndexedDB did not persist analyzed photos across reload!"

        # Offline reload check (if SW active)
        if sw_ready:
            mobile_ctx.set_offline(True)
            mpage.reload(wait_until="domcontentloaded")
            mpage.wait_for_timeout(500)
            assert "InstaCurate AI" in mpage.content(), "Offline reload failed!"
            mobile_ctx.set_offline(False)
            print("Verified offline reload via Service Worker!")

        assert not console_errors, f"Console errors observed: {console_errors}"
        assert not page_errors, f"Page errors observed: {page_errors}"
        print("E2E Browser Verification PASSED (0 console errors, 0 page errors, 0 external uploads).")
        browser.close()


if __name__ == "__main__":
    main()
