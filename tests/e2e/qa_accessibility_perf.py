#!/usr/bin/env python3
"""
Phase 14 & 15 Automated Accessibility (axe-core), Touch Target, Keyboard & Repeated Performance QA
against https://instacurate-ai.pages.dev
"""
import json
import statistics
import time
from pathlib import Path
from playwright.sync_api import sync_playwright

PROD_URL = "https://instacurate-ai.pages.dev"
AXE_URL = "https://cdnjs.cloudflare.com/ajax/libs/axe-core/4.10.2/axe.min.js"
OUT_PATH = Path(__file__).resolve().parents[2] / "models" / "benchmarks" / "qa_a11y_perf_results.json"


def pct(vals, p):
    if not vals:
        return 0.0
    s = sorted(vals)
    k = (len(s) - 1) * (p / 100.0)
    f = int(k)
    c = min(f + 1, len(s) - 1)
    return round(s[f] + (s[c] - s[f]) * (k - f), 1)


def main():
    with sync_playwright() as p:
        browser = p.chromium.launch(headless=True, channel="chrome")

        # 1. Repeated Cold & Warm Startup Benchmarks (5 trials)
        cold_times = []
        warm_times = []
        for i in range(5):
            ctx = browser.new_context(viewport={"width": 390, "height": 844})
            pg = ctx.new_page()
            t0 = time.perf_counter()
            pg.goto(PROD_URL, wait_until="load")
            cold_times.append((time.perf_counter() - t0) * 1000.0)
            t1 = time.perf_counter()
            pg.reload(wait_until="load")
            warm_times.append((time.perf_counter() - t1) * 1000.0)
            ctx.close()

        # 2. Browser 50-photo Web Worker benchmark + JS Heap
        real_50 = sorted(Path("/tmp/instacurate-real-photos").glob("real_*.jpg"))[:50]
        ctx50 = browser.new_context(viewport={"width": 390, "height": 844})
        pg50 = ctx50.new_page()
        pg50.goto(PROD_URL, wait_until="networkidle")
        pg50.get_by_role("button", name="Launch Web App Now").click()
        t_50 = time.perf_counter()
        pg50.locator('input[type="file"]').set_input_files([str(f) for f in real_50])
        pg50.wait_for_selector("text=Draft A:", timeout=60000)
        browser_50_ms = round((time.perf_counter() - t_50) * 1000.0, 1)
        heap_info = pg50.evaluate("() => performance.memory ? { usedMb: +(performance.memory.usedJSHeapSize / 1048576).toFixed(1), totalMb: +(performance.memory.totalJSHeapSize / 1048576).toFixed(1) } : null")
        ctx50.close()

        # 3. Accessibility Audit (bypass_csp ONLY in QA harness to inject axe-core)
        a11y_ctx = browser.new_context(viewport={"width": 390, "height": 844}, bypass_csp=True)
        apage = a11y_ctx.new_page()
        apage.goto(PROD_URL, wait_until="networkidle")
        apage.add_script_tag(url=AXE_URL)
        landing_axe = apage.evaluate("async () => await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })")

        # Dark mode landing
        apage.get_by_role("button", name="Theme").click()
        apage.wait_for_timeout(150)
        landing_dark_axe = apage.evaluate("async () => await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })")

        # Studio App audit
        apage.get_by_role("button", name="Launch Web App Now").click()
        apage.wait_for_timeout(300)
        app_axe = apage.evaluate("async () => await axe.run(document, { runOnly: ['wcag2a', 'wcag2aa'] })")

        # Touch target size audit on 390x844 mobile
        small_targets = apage.evaluate("""() => {
            const items = Array.from(document.querySelectorAll('button, a'));
            return items.map(el => {
                const r = el.getBoundingClientRect();
                return { text: (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 30), w: Math.round(r.width), h: Math.round(r.height) };
            }).filter(x => x.w > 0 && x.h > 0 && x.h < 36);
        }""")

        # Keyboard Tab focus check
        apage.keyboard.press("Tab")
        apage.keyboard.press("Tab")
        focused_tag = apage.evaluate("document.activeElement?.tagName")

        a11y_ctx.close()
        browser.close()

    report = {
        "startupLatencyMs": {
            "cold_p50": pct(cold_times, 50),
            "cold_p95": pct(cold_times, 95),
            "warm_p50": pct(warm_times, 50),
            "warm_p95": pct(warm_times, 95),
        },
        "browser50RealJpegsMs": browser_50_ms,
        "browserHeapMb": heap_info,
        "accessibility": {
            "landingLightViolations": [
                {"id": v["id"], "impact": v["impact"], "nodes": len(v["nodes"]), "help": v["help"]}
                for v in landing_axe["violations"]
            ],
            "landingDarkViolations": [
                {"id": v["id"], "impact": v["impact"], "nodes": len(v["nodes"]), "help": v["help"]}
                for v in landing_dark_axe["violations"]
            ],
            "studioAppViolations": [
                {"id": v["id"], "impact": v["impact"], "nodes": len(v["nodes"]), "help": v["help"]}
                for v in app_axe["violations"]
            ],
            "touchTargetsUnder36px": small_targets,
            "keyboardFocusedTagAfterTab": focused_tag,
        },
    }
    OUT_PATH.write_text(json.dumps(report, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
