#!/usr/bin/env python3
"""
R3-PROBE: Zero-dependency headless Chromium render/screenshot/FPS probe.

Uses pre-installed Chromium + ChromeDriver + Python selenium + PIL.
Loads index.html via file:// with --allow-file-access-from-files (because container
Chromium policy blocks http://127.0.0.1 / http://localhost).
Captures desktop (1280x720) and portrait (390x844) title + PLAYING PNG screenshots into
/tmp/starlight_qa_shots/, verifies game DOM + image variance (std > 5.0), collects console
errors, and measures real PLAYING rAF frame timings over >= 3 seconds.
"""

from __future__ import annotations

import argparse
import json
import math
import sys
import time
from pathlib import Path

from PIL import Image, ImageStat
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By

DEFAULT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT_DIR = Path("/tmp/starlight_qa_shots")
CHROMIUM_BIN = "/usr/bin/chromium"
CHROMEDRIVER_BIN = "/usr/bin/chromedriver"


def build_driver(width: int, height: int) -> webdriver.Chrome:
    opts = Options()
    opts.binary_location = CHROMIUM_BIN
    opts.add_argument("--headless=new")
    opts.add_argument("--no-sandbox")
    opts.add_argument("--disable-dev-shm-usage")
    opts.add_argument("--disable-gpu-sandbox")
    opts.add_argument("--use-gl=angle")
    opts.add_argument("--use-angle=swiftshader")
    opts.add_argument("--enable-unsafe-swiftshader")
    opts.add_argument("--allow-file-access-from-files")
    opts.add_argument("--disable-extensions")
    opts.add_argument("--mute-audio")
    opts.add_argument("--hide-scrollbars")
    opts.add_argument(f"--window-size={width},{height}")
    opts.set_capability("goog:loggingPrefs", {"browser": "ALL"})
    service = Service(executable_path=CHROMEDRIVER_BIN)
    driver = webdriver.Chrome(service=service, options=opts)
    driver.set_page_load_timeout(20)
    driver.execute_cdp_cmd(
        "Emulation.setDeviceMetricsOverride",
        {
            "width": width,
            "height": height,
            "deviceScaleFactor": 1,
            "mobile": width < 600,
        },
    )
    return driver


def measure_image_std(png_path: Path) -> dict:
    with Image.open(png_path) as img:
        rgb = img.convert("RGB")
        gray = img.convert("L")
        rgb_stat = ImageStat.Stat(rgb)
        gray_stat = ImageStat.Stat(gray)
        return {
            "width": img.width,
            "height": img.height,
            "grayStd": round(float(gray_stat.stddev[0]), 3),
            "rgbStdMax": round(float(max(rgb_stat.stddev)), 3),
        }


def collect_console_errors(driver: webdriver.Chrome) -> list[str]:
    errors = []
    try:
        logs = driver.get_log("browser")
    except Exception:
        return errors
    for entry in logs:
        level = entry.get("level", "")
        msg = entry.get("message", "")
        if level == "SEVERE" or "console.error" in msg:
            errors.append(msg)
    return errors


def is_playing_ui_visible(driver: webdriver.Chrome) -> bool:
    return bool(
        driver.execute_script(
            """
            const btn = document.getElementById('btn-start');
            if (!btn) return false;
            const style = window.getComputedStyle(btn);
            const btnHidden = style.display === 'none' || style.visibility === 'hidden' || style.opacity === '0' || btn.offsetParent === null;
            const hud = document.getElementById('hud');
            const hudVisible = hud ? !hud.classList.contains('hidden') : true;
            return btnHidden && hudVisible;
            """
        )
    )


def try_start_game(driver: webdriver.Chrome, wait_sec: float = 0.8) -> bool:
    clicked = False
    for selector in ("#btn-start", ".title-play", "#btn-play", "[data-action='play']"):
        try:
            els = driver.find_elements(By.CSS_SELECTOR, selector)
            for el in els:
                if el.is_displayed():
                    el.click()
                    clicked = True
                    break
            if clicked:
                break
        except Exception:
            continue
    if not clicked:
        return False

    deadline = time.time() + 3.0
    while time.time() < deadline:
        if is_playing_ui_visible(driver):
            time.sleep(wait_sec)
            return True
        time.sleep(0.1)
    return is_playing_ui_visible(driver)


def sample_raf_timings(driver: webdriver.Chrome, min_ms: int = 3200, max_ms: int = 5000, max_frames: int = 360) -> dict:
    script = """
    const minMs = arguments[0];
    const maxMs = arguments[1];
    const maxFrames = arguments[2];
    const done = arguments[3];
    const deltas = [];
    let last = performance.now();
    const start = last;
    function tick(now) {
      const dt = now - last;
      last = now;
      if (dt > 0) deltas.push(dt);
      const elapsed = now - start;
      if ((elapsed >= minMs && deltas.length >= 30) || elapsed >= maxMs || deltas.length >= maxFrames) {
        done({ deltas, elapsedMs: elapsed });
        return;
      }
      requestAnimationFrame(tick);
    }
    requestAnimationFrame(tick);
    """
    driver.set_script_timeout(20)
    raw = driver.execute_async_script(script, min_ms, max_ms, max_frames)
    deltas = sorted(float(d) for d in raw.get("deltas", []) if d > 0)
    elapsed_ms = float(raw.get("elapsedMs", 0.0))
    if not deltas:
        return {
            "frames": 0,
            "elapsedMs": round(elapsed_ms, 2),
            "avgFps": 0.0,
            "p95FrameMs": 0.0,
            "maxFrameMs": 0.0,
        }
    total_ms = sum(deltas)
    avg_fps = (len(deltas) * 1000.0 / total_ms) if total_ms > 0 else 0.0
    p95_idx = min(len(deltas) - 1, math.ceil(len(deltas) * 0.95) - 1)
    return {
        "frames": len(deltas),
        "elapsedMs": round(elapsed_ms, 2),
        "avgFps": round(avg_fps, 2),
        "p95FrameMs": round(deltas[p95_idx], 2),
        "maxFrameMs": round(deltas[-1], 2),
    }


def wait_for_game_ready(driver: webdriver.Chrome, timeout_sec: float = 10.0) -> str:
    deadline = time.time() + timeout_sec
    while time.time() < deadline:
        info = driver.execute_script(
            """
            return {
              ready: document.readyState === 'complete',
              hasCanvas: Boolean(document.querySelector('canvas')),
              hasStart: Boolean(document.getElementById('btn-start')),
              title: document.title || ''
            };
            """
        )
        if info["ready"] and info["hasCanvas"] and info["hasStart"]:
            time.sleep(0.8)
            return info["title"]
        time.sleep(0.15)
    raise RuntimeError("Game DOM did not become ready (#btn-start + <canvas> missing)")


def run_probe(root_dir: Path, out_dir: Path, sample_ms: int, url_override: str | None = None) -> int:
    out_dir.mkdir(parents=True, exist_ok=True)
    url = url_override or (root_dir / "index.html").as_uri()
    console_errors: list[str] = []
    screenshots: dict[str, dict] = {}
    perf_desktop: dict = {}
    perf_portrait: dict = {}
    started_desktop = False
    started_portrait = False
    page_title = ""

    # 1) Desktop 1280x720
    d_driver = build_driver(1280, 720)
    try:
        d_driver.get(url)
        page_title = wait_for_game_ready(d_driver)
        desktop_title = out_dir / "desktop_title_1280x720.png"
        d_driver.save_screenshot(str(desktop_title))
        screenshots["desktop_title"] = {
            "path": str(desktop_title),
            **measure_image_std(desktop_title),
        }

        started_desktop = try_start_game(d_driver, wait_sec=0.8)
        perf_desktop = sample_raf_timings(d_driver, min_ms=sample_ms, max_ms=max(sample_ms + 1500, 5000))
        desktop_play = out_dir / "desktop_play_1280x720.png"
        d_driver.save_screenshot(str(desktop_play))
        screenshots["desktop_play"] = {
            "path": str(desktop_play),
            "startedFromTitle": started_desktop,
            **measure_image_std(desktop_play),
        }

        console_errors.extend(collect_console_errors(d_driver))
    finally:
        d_driver.quit()

    # 2) Portrait 390x844
    p_driver = build_driver(390, 844)
    try:
        p_driver.get(url)
        wait_for_game_ready(p_driver)
        portrait_title = out_dir / "portrait_title_390x844.png"
        p_driver.save_screenshot(str(portrait_title))
        screenshots["portrait_title"] = {
            "path": str(portrait_title),
            **measure_image_std(portrait_title),
        }

        started_portrait = try_start_game(p_driver, wait_sec=0.8)
        perf_portrait = sample_raf_timings(p_driver, min_ms=sample_ms, max_ms=max(sample_ms + 1500, 5000))
        portrait_play = out_dir / "portrait_play_390x844.png"
        p_driver.save_screenshot(str(portrait_play))
        screenshots["portrait_play"] = {
            "path": str(portrait_play),
            "startedFromTitle": started_portrait,
            **measure_image_std(portrait_play),
        }

        console_errors.extend(collect_console_errors(p_driver))
    finally:
        p_driver.quit()

    min_std = min(
        max(info["grayStd"], info["rgbStdMax"]) for info in screenshots.values()
    ) if screenshots else 0.0
    std_ok = min_std > 5.0
    console_ok = len(console_errors) == 0
    started_ok = started_desktop and started_portrait
    ok = std_ok and console_ok and started_ok and len(screenshots) >= 4

    report = {
        "ok": ok,
        "url": url,
        "pageTitle": page_title,
        "startedFromTitle": started_ok,
        "startedDesktop": started_desktop,
        "startedPortrait": started_portrait,
        "consoleErrors": len(console_errors),
        "consoleErrorMessages": console_errors,
        "avgFps": perf_desktop.get("avgFps", 0.0),
        "p95FrameMs": perf_desktop.get("p95FrameMs", 0.0),
        "maxFrameMs": perf_desktop.get("maxFrameMs", 0.0),
        "framesSampled": perf_desktop.get("frames", 0),
        "elapsedMs": perf_desktop.get("elapsedMs", 0.0),
        "portraitPerf": perf_portrait,
        "minStd": round(min_std, 3),
        "checks": {
            "stdAbove5": std_ok,
            "zeroConsoleErrors": console_ok,
            "startedFromTitle": started_ok,
            "shotsCaptured": len(screenshots),
        },
        "screenshots": screenshots,
    }

    report_path = out_dir / "probe_report.json"
    report_path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0 if ok else 1


def main() -> int:
    parser = argparse.ArgumentParser(description="R3-PROBE headless Chromium render probe")
    parser.add_argument("--root", type=Path, default=DEFAULT_ROOT, help="Project root directory")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR, help="Screenshot output dir")
    parser.add_argument("--sample-ms", type=int, default=3200, help="PLAYING rAF sampling window in ms")
    parser.add_argument("--url", type=str, default=None, help="Optional URL override")
    args = parser.parse_args()
    return run_probe(args.root.resolve(), args.out_dir.resolve(), max(3000, args.sample_ms), args.url)


if __name__ == "__main__":
    sys.exit(main())
