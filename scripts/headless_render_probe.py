#!/usr/bin/env python3
"""
R4-PROBE: Zero-dependency headless Chromium render/screenshot/FPS/asset probe.

Uses pre-installed Chromium + ChromeDriver + Python selenium + PIL.
Supports both:
  - --serve-http: spins up a temporary local 127.0.0.1 static HTTP server
    (falling back explicitly to file:// with assetDegradedWarning if blocked).
  - --url: probes an explicit HTTP/HTTPS/file URL.
  - default: loads index.html via file:// with --allow-file-access-from-files.

Captures:
  1. desktop_title_1280x720.png
  2. desktop_play_1280x720.png
  3. desktop_fever_reindeer_1280x720.png
  4. desktop_village_specials_1280x720.png
  5. desktop_ghost_sleigh_1280x720.png
  6. portrait_title_390x844.png
  7. portrait_play_390x844.png
  8. portrait_village_specials_390x844.png
  9. portrait_gameover_390x844.png

Verifies image variance (std > 5.0), console errors, PLAYING rAF FPS,
sceneChecks anti-fake receipts, and 3-layer asset authenticity:
  - Layer 1: DOM <img> complete && naturalWidth > 0
  - Layer 2: Resource timing / HTTP status entries
  - Layer 3: window.__starlight.getAssetTelemetry()
"""

from __future__ import annotations

import argparse
import functools
import http.server
import json
import math
import socketserver
import sys
import threading
import time
from pathlib import Path
from urllib.parse import urlparse

from PIL import Image, ImageStat
from selenium import webdriver
from selenium.webdriver.chrome.options import Options
from selenium.webdriver.chrome.service import Service
from selenium.webdriver.common.by import By

DEFAULT_ROOT = Path(__file__).resolve().parent.parent
DEFAULT_OUT_DIR = Path("/tmp/starlight_qa_shots")
CHROMIUM_BIN = "/usr/bin/chromium"
CHROMEDRIVER_BIN = "/usr/bin/chromedriver"


class _QuietHandler(http.server.SimpleHTTPRequestHandler):
    def log_message(self, format: str, *args) -> None:  # noqa: A002
        return


class _LocalStaticServer:
    """Ephemeral 127.0.0.1 static HTTP server scoped to a context manager."""

    def __init__(self, root_dir: Path) -> None:
        self.root_dir = root_dir
        self._httpd: socketserver.TCPServer | None = None
        self._thread: threading.Thread | None = None
        self.url: str | None = None

    def start(self) -> str:
        handler = functools.partial(_QuietHandler, directory=str(self.root_dir))
        socketserver.TCPServer.allow_reuse_address = True
        self._httpd = socketserver.TCPServer(("127.0.0.1", 0), handler)
        port = self._httpd.server_address[1]
        self._thread = threading.Thread(target=self._httpd.serve_forever, daemon=True)
        self._thread.start()
        self.url = f"http://127.0.0.1:{port}/index.html"
        return self.url

    def stop(self) -> None:
        if self._httpd is not None:
            try:
                self._httpd.shutdown()
                self._httpd.server_close()
            except Exception:
                pass
            self._httpd = None
        if self._thread is not None:
            try:
                self._thread.join(timeout=2.0)
            except Exception:
                pass
            self._thread = None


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


def inspect_asset_truthfulness(driver: webdriver.Chrome, asset_mode: str) -> dict:
    """Three-layer asset verification: DOM <img>, resource timing/HTTP, getAssetTelemetry()."""
    raw = driver.execute_script(
        """
        const imgs = Array.from(document.querySelectorAll('img')).map((img) => ({
          className: img.className || '',
          src: img.getAttribute('src') || '',
          complete: Boolean(img.complete),
          naturalWidth: Number(img.naturalWidth || 0),
          naturalHeight: Number(img.naturalHeight || 0),
        }));
        const bustImg = imgs.find((i) => i.className.includes('title-postman-bust')) || null;

        let resources = [];
        try {
          resources = performance.getEntriesByType('resource')
            .filter((e) => e.name && e.name.includes('santa_kitty'))
            .map((e) => ({
              name: e.name,
              initiatorType: e.initiatorType || '',
              durationMs: Math.round((e.duration || 0) * 100) / 100,
              transferSize: Number(e.transferSize || 0),
              encodedBodySize: Number(e.encodedBodySize || 0),
              responseStatus: typeof e.responseStatus === 'number' ? e.responseStatus : null,
            }));
        } catch (_err) {
          resources = [];
        }

        let telemetry = null;
        let telemetryPresent = false;
        try {
          if (window.__starlight && typeof window.__starlight.getAssetTelemetry === 'function') {
            telemetry = window.__starlight.getAssetTelemetry();
            telemetryPresent = Boolean(telemetry && typeof telemetry === 'object');
          }
        } catch (err) {
          telemetry = { error: String(err) };
        }

        return { imgs, bustImg, resources, telemetryPresent, telemetry };
        """
    )

    bust_img = raw.get("bustImg")
    dom_img_ok = bool(bust_img and bust_img.get("complete") and bust_img.get("naturalWidth", 0) > 0)
    resources = raw.get("resources") or []
    telemetry_present = bool(raw.get("telemetryPresent"))
    telemetry = raw.get("telemetry") if isinstance(raw.get("telemetry"), dict) else {}

    level = telemetry.get("level")
    reason = telemetry.get("reason")
    baked = bool(telemetry.get("baked"))
    fallback_rate = telemetry.get("fallbackRate")
    source = telemetry.get("source")
    cache_backend = telemetry.get("cacheBackend")
    attempts = telemetry.get("attempts")

    http_resource_ok = True
    if asset_mode == "http":
        http_resource_ok = any(
            (r.get("responseStatus") in (None, 200)) and (r.get("encodedBodySize", 0) > 0 or r.get("transferSize", 0) >= 0)
            for r in resources
        ) if resources else dom_img_ok

    if asset_mode == "http":
        fallback_zero = fallback_rate == 0
        passed = bool(dom_img_ok and http_resource_ok and telemetry_present and level == "L0" and fallback_zero and baked)
        degraded_warning = not passed
    else:
        # Offline file:// mode reports honestly without crashing.
        passed = bool(dom_img_ok and telemetry_present)
        degraded_warning = True

    return {
        "assetMode": asset_mode,
        "assetDegradedWarning": degraded_warning,
        "passed": passed,
        "layer1DomImg": {
            "ok": dom_img_ok,
            "titlePostmanBust": bust_img,
            "imgCount": len(raw.get("imgs") or []),
        },
        "layer2Resources": {
            "ok": http_resource_ok,
            "kittyEntries": resources,
        },
        "layer3Telemetry": {
            "present": telemetry_present,
            "level": level,
            "reason": reason,
            "source": source,
            "baked": baked,
            "fallbackRate": fallback_rate,
            "cacheBackend": cache_backend,
            "attempts": attempts,
            "raw": telemetry if telemetry_present else None,
        },
    }


def _wait_frames(driver: webdriver.Chrome, count: int = 8) -> None:
    driver.set_script_timeout(10)
    driver.execute_async_script(
        """
        const target = arguments[0];
        const done = arguments[1];
        let n = 0;
        function tick() {
          n += 1;
          if (n >= target) { done(n); return; }
          requestAnimationFrame(tick);
        }
        requestAnimationFrame(tick);
        """,
        count,
    )


def capture_extra_desktop_scenes(
    driver: webdriver.Chrome,
    out_dir: Path,
    screenshots: dict[str, dict],
) -> dict[str, dict]:
    """Capture Fever reindeer, special village houses, and ghost sleigh scenes with receipts."""
    scene_checks: dict[str, dict] = {}

    # 3) Fever reindeer preview
    fever_receipt = driver.execute_script(
        """
        const api = window.__starlight;
        if (!api || typeof api.setFeverPreview !== 'function') {
          return { ok: false, error: 'setFeverPreview missing' };
        }
        api.setFeverPreview();
        const st = typeof api.getState === 'function' ? api.getState() : {};
        return {
          ok: Boolean(st.feverActive),
          feverActive: Boolean(st.feverActive),
          score: st.score ?? null,
          combo: st.combo ?? null,
        };
        """
    )
    _wait_frames(driver, 10)
    fever_path = out_dir / "desktop_fever_reindeer_1280x720.png"
    driver.save_screenshot(str(fever_path))
    screenshots["desktop_fever_reindeer"] = {
        "path": str(fever_path),
        **measure_image_std(fever_path),
    }
    scene_checks["feverReindeer"] = fever_receipt

    # 4) Village specials: 901-904 + unobstructed 905 cottage in one frame (shift 901 right +40px, measure true camX AFTER rAF)
    desktop_specials_js = """
        const api = window.__starlight;
        if (!api || typeof api.setHousesForShowcase !== 'function') {
          return { ok: false, error: 'setHousesForShowcase missing' };
        }
        const offsetX = Math.round(arguments[0] || 0);
        // R7-W2-02 / R7-4-DEF-01: Shift 901 right +40px (x: 88) so 901/905/904 stay inside [0, 1280] even with scroll drift.
        const houses = [
          { id: 901, style: 'chalet',    x:   88 + offsetX, w: 186, eaveY: 575, peakY: 470, baseY: 720 },
          { id: 902, style: 'bellhouse', x:  314 + offsetX, w: 190, eaveY: 570, peakY: 452, spirePeakY: 392, baseY: 720 },
          { id: 905, style: 'cottage',   x:  544 + offsetX, w: 190, eaveY: 575, peakY: 480, baseY: 720 },
          { id: 903, style: 'cottage',   x:  774 + offsetX, w: 190, eaveY: 575, peakY: 482, baseY: 720 },
          { id: 904, style: 'dormer',    x: 1004 + offsetX, w: 196, eaveY: 572, peakY: 468, baseY: 720 },
        ];
        const chimneys = [
          {
            id: 9101, cx: 181 + offsetX, topY: 446, baseY: 560, openW: 72, outerW: 88,
            type: 'STANDARD', resolved: false, lidBroken: false, bounceTimer: 0, glowTimer: 0,
            urgencyPhase: 0.4, rimForgiveness: 8,
          },
          {
            id: 9102, cx: 869 + offsetX, topY: 456, baseY: 560, openW: 72, outerW: 88,
            type: 'GOLDEN_WISH', resolved: false, lidBroken: false, bounceTimer: 0, glowTimer: 0,
            goldenChainTimer: 2.2, urgencyPhase: 1.1, rimForgiveness: 8,
          },
          {
            id: 9103, cx: 1102 + offsetX, topY: 444, baseY: 556, openW: 72, outerW: 88,
            type: 'CLOSED_LID', resolved: false, lidBroken: false, bounceTimer: 0, glowTimer: 0,
            urgencyPhase: 0.8, rimForgiveness: 8,
          },
        ];
        api.setHousesForShowcase(houses, chimneys);
        return { ok: true, refType: chimneys[0].type, refCx: chimneys[0].cx, chimneys };
    """
    desktop_read_js = """
        const api = window.__starlight;
        const refType = arguments[0];
        const refCx = Number(arguments[1]);
        const chimneys = arguments[2] || [];
        const hSnap = typeof api.getHousesSnapshot === 'function' ? api.getHousesSnapshot() : [];
        const cSnap = typeof api.getChimneysScreen === 'function' ? api.getChimneysScreen() : [];
        const refScreen = cSnap.find((c) => c.type === refType) || cSnap[0] || null;
        const camX = refScreen ? (refCx - refScreen.sx) : 0;
        const hasBellhouse = hSnap.some((h) => h.style === 'bellhouse');
        const hasGolden = cSnap.some((c) => c.type === 'GOLDEN_WISH');
        const hasClosed = cSnap.some((c) => c.type === 'CLOSED_LID');
        const hasUnobstructedFinialHouse = hSnap.some((h) => {
          if (h.style === 'bellhouse') return false;
          const peakX = h.x + h.w * 0.5;
          return !chimneys.some((c) => Math.abs(c.cx - peakX) <= 24);
        });
        const vw = window.innerWidth || 1280;
        const showcaseHouses = hSnap.slice(0, 5);
        const showcaseChimneys = cSnap.slice(0, 3);
        const housesInViewport = showcaseHouses.length === 5 && showcaseHouses.every((h) => {
          const screenX = h.x - camX;
          return screenX >= 0 && (screenX + h.w) <= vw;
        });
        return {
          ok: Boolean(hasBellhouse && hasGolden && hasClosed && hasUnobstructedFinialHouse && housesInViewport),
          hasBellhouse,
          hasGoldenWish: hasGolden,
          hasClosedLid: hasClosed,
          hasUnobstructedFinialHouse,
          housesInViewport,
          camX: Math.round(camX),
          viewportW: vw,
          houses: showcaseHouses.map((h) => ({ style: h.style, x: h.x, screenX: Math.round(h.x - camX), w: h.w })),
          chimneys: showcaseChimneys.map((c) => ({ type: c.type, sx: c.sx, topY: c.topY })),
        };
    """
    # Warm up frames, measure 2-frame scroll drift, then re-pin compensated so all 5 houses sit cleanly inside [0, 1280].
    driver.execute_script(desktop_specials_js, 0)
    _wait_frames(driver, 4)
    d_probe = driver.execute_script(desktop_specials_js, 0)
    _wait_frames(driver, 2)
    d_drift = driver.execute_script(desktop_read_js, d_probe["refType"], d_probe["refCx"], d_probe["chimneys"]).get("camX", 0)
    d_set = driver.execute_script(desktop_specials_js, d_drift)
    _wait_frames(driver, 2)
    specials_path = out_dir / "desktop_village_specials_1280x720.png"
    driver.save_screenshot(str(specials_path))
    specials_receipt = driver.execute_script(desktop_read_js, d_set["refType"], d_set["refCx"], d_set["chimneys"])
    screenshots["desktop_village_specials"] = {
        "path": str(specials_path),
        **measure_image_std(specials_path),
    }
    scene_checks["villageSpecials"] = specials_receipt

    # 5) Ghost sleigh via injectNetPacket (requires ?room=... so main.js render() draws liveGhosts)
    ghost_screen_x = 680
    ghost_screen_y = 175
    has_room_param = bool(driver.execute_script("return new URLSearchParams(window.location.search).has('room');"))
    if not has_room_param:
        # Reload current page with ?room=PROBE so activeRoomCode is enabled in main.js
        cur_url = driver.current_url
        driver.get(_with_room_param(cur_url, "PROBE"))
        wait_for_game_ready(driver)
        try_start_game(driver, wait_sec=0.6)

    ghost_receipt = driver.execute_script(
        """
        const gx = arguments[0];
        const gy = arguments[1];
        const api = window.__starlight;
        if (!api || typeof api.injectNetPacket !== 'function') {
          return { ok: false, error: 'injectNetPacket missing' };
        }
        const statusBefore = typeof api.getRoomStatus === 'function' ? api.getRoomStatus() : {};
        const seed = Number(statusBefore.seed || 20261225);
        api.injectNetPacket({
          type: 'hello',
          seed,
          id: 'probe-ghost-1',
          name: 'MINT',
          color: '#7FE6D2',
          livery: 'mint',
        });
        api.injectNetPacket({
          type: 'state',
          seed,
          id: 'probe-ghost-1',
          name: 'MINT',
          color: '#7FE6D2',
          livery: 'mint',
          screenX: gx,
          y: gy,
          vx: 140,
          vy: 0,
          scarfAngle: 0.12,
          score: 1880,
          combo: 7,
          lives: 3,
          fever: false,
        });
        const statusAfter = typeof api.getRoomStatus === 'function' ? api.getRoomStatus() : {};
        const ghostCount = Number(statusAfter.ghostCount ?? (Array.isArray(statusAfter.ghosts) ? statusAfter.ghosts.length : 0));
        const hasRoom = new URLSearchParams(window.location.search).has('room');
        const inViewport = gx >= 18 && gx <= (window.innerWidth - 18) && gy >= 18 && gy <= (window.innerHeight - 18);
        return {
          ok: Boolean(ghostCount >= 1 && hasRoom && inViewport),
          ghostCount,
          hasRoomParam: hasRoom,
          inViewport,
          ghostScreenX: gx,
          ghostScreenY: gy,
          seed,
          roomStatus: statusAfter,
        };
        """,
        ghost_screen_x,
        ghost_screen_y,
    )
    _wait_frames(driver, 8)
    # Re-inject state right before capture to prevent fade/stale decay on slow SwiftShader frames
    driver.execute_script(
        """
        const gx = arguments[0];
        const gy = arguments[1];
        const api = window.__starlight;
        if (api && typeof api.injectNetPacket === 'function') {
          const st = typeof api.getRoomStatus === 'function' ? api.getRoomStatus() : {};
          api.injectNetPacket({
            type: 'state',
            seed: Number(st.seed || 20261225),
            id: 'probe-ghost-1',
            name: 'MINT',
            color: '#7FE6D2',
            livery: 'mint',
            screenX: gx,
            y: gy,
            vx: 140,
            vy: 0,
            scarfAngle: 0.12,
            score: 1880,
            combo: 7,
            lives: 3,
            fever: false,
          });
        }
        """,
        ghost_screen_x,
        ghost_screen_y,
    )
    _wait_frames(driver, 4)
    ghost_path = out_dir / "desktop_ghost_sleigh_1280x720.png"
    driver.save_screenshot(str(ghost_path))
    screenshots["desktop_ghost_sleigh"] = {
        "path": str(ghost_path),
        **measure_image_std(ghost_path),
    }
    scene_checks["ghostSleigh"] = ghost_receipt

    return scene_checks


def capture_extra_portrait_scenes(
    driver: webdriver.Chrome,
    out_dir: Path,
    screenshots: dict[str, dict],
) -> dict[str, dict]:
    """Capture portrait special village houses and portrait game over modal with anti-fake receipts."""
    scene_checks: dict[str, dict] = {}

    # 8) Portrait village specials: bellhouse + GOLDEN_WISH + CLOSED_LID inside 390x844 (real post-frame camX)
    portrait_specials_js = """
        const api = window.__starlight;
        if (!api || typeof api.setHousesForShowcase !== 'function') {
          return { ok: false, error: 'setHousesForShowcase missing' };
        }
        const base = Math.round(arguments[0] || 0);
        const houses = [
          { id: 921, style: 'bellhouse', x: base +   8, w: 116, eaveY: 600, peakY: 505, spirePeakY: 455, baseY: 844 },
          { id: 922, style: 'cottage',   x: base + 134, w: 118, eaveY: 605, peakY: 520, baseY: 844 },
          { id: 923, style: 'dormer',    x: base + 262, w: 118, eaveY: 602, peakY: 512, baseY: 844 },
        ];
        const chimneys = [
          {
            id: 9301, cx: base + 193, topY: 494, baseY: 590, openW: 56, outerW: 70,
            type: 'GOLDEN_WISH', resolved: false, lidBroken: false, bounceTimer: 0, glowTimer: 0,
            goldenChainTimer: 2.2, urgencyPhase: 1.1, rimForgiveness: 8,
          },
          {
            id: 9302, cx: base + 321, topY: 488, baseY: 586, openW: 56, outerW: 70,
            type: 'CLOSED_LID', resolved: false, lidBroken: false, bounceTimer: 0, glowTimer: 0,
            urgencyPhase: 0.8, rimForgiveness: 8,
          },
        ];
        api.setHousesForShowcase(houses, chimneys);
        return { ok: true, refType: chimneys[0].type, refCx: chimneys[0].cx };
    """
    portrait_read_js = """
        const api = window.__starlight;
        const refType = arguments[0];
        const refCx = Number(arguments[1]);
        const hSnap = typeof api.getHousesSnapshot === 'function' ? api.getHousesSnapshot() : [];
        const cSnap = typeof api.getChimneysScreen === 'function' ? api.getChimneysScreen() : [];
        const refScreen = cSnap.find((c) => c.type === refType) || cSnap[0] || null;
        const camX = refScreen ? (refCx - refScreen.sx) : 0;
        const hasBellhouse = hSnap.some((h) => h.style === 'bellhouse');
        const hasGolden = cSnap.some((c) => c.type === 'GOLDEN_WISH');
        const hasClosed = cSnap.some((c) => c.type === 'CLOSED_LID');
        const vw = window.innerWidth || 390;
        const showcaseHouses = hSnap.slice(0, 3);
        const showcaseChimneys = cSnap.slice(0, 2);
        const housesInViewport = showcaseHouses.length === 3 && showcaseHouses.every((h) => {
          const screenX = h.x - camX;
          return screenX >= 0 && (screenX + h.w) <= vw;
        });
        const chimneysInViewport = showcaseChimneys.length === 2 && showcaseChimneys.every((c) => c.sx >= 0 && c.sx <= vw);
        return {
          ok: Boolean(hasBellhouse && hasGolden && hasClosed && housesInViewport && chimneysInViewport),
          hasBellhouse,
          hasGoldenWish: hasGolden,
          hasClosedLid: hasClosed,
          housesInViewport,
          chimneysInViewport,
          camX: Math.round(camX),
          viewportW: vw,
          houses: showcaseHouses.map((h) => ({ style: h.style, x: h.x, screenX: Math.round(h.x - camX), w: h.w })),
          chimneys: showcaseChimneys.map((c) => ({ type: c.type, sx: c.sx, topY: c.topY })),
        };
    """
    # R7-4-DEF-01: setHousesForShowcase resets state.camX=0 synchronously, but rAF ticks keep scrolling camX.
    # Measure true scroll drift across 2 frames first, then re-pin compensated right before capture and read camX AFTER render.
    driver.execute_script(portrait_specials_js, 0)
    _wait_frames(driver, 4)
    p_specials_path = out_dir / "portrait_village_specials_390x844.png"
    p_offset = 0
    p_specials_receipt = {"ok": False}
    for _attempt in range(3):
        p_set = driver.execute_script(portrait_specials_js, p_offset)
        _wait_frames(driver, 1)
        driver.save_screenshot(str(p_specials_path))
        p_specials_receipt = driver.execute_script(portrait_read_js, p_set["refType"], p_set["refCx"])
        if p_specials_receipt.get("ok"):
            break
        measured_cam = p_specials_receipt.get("camX", 0)
        p_offset = max(0, int(round(measured_cam)))
    screenshots["portrait_village_specials"] = {
        "path": str(p_specials_path),
        **measure_image_std(p_specials_path),
    }
    scene_checks["portraitVillageSpecials"] = p_specials_receipt

    # 9) Portrait game over modal preview via triggerGameOverPreview
    p_gameover_receipt = driver.execute_script(
        """
        const api = window.__starlight;
        if (!api || typeof api.triggerGameOverPreview !== 'function') {
          return { ok: false, error: 'triggerGameOverPreview missing' };
        }
        api.triggerGameOverPreview({
          score: 2480,
          bestScore: 2880,
          perfectDrops: 9,
          lidsShattered: 4,
          bellsRung: 3,
          lanternsRung: 5,
          goldenWishHits: 2,
          maxCombo: 11,
        });
        const overlay = document.getElementById('gameover-overlay');
        const style = overlay ? window.getComputedStyle(overlay) : null;
        const overlayVisible = Boolean(
          overlay &&
          !overlay.classList.contains('hidden') &&
          style &&
          style.display !== 'none' &&
          style.visibility !== 'hidden' &&
          style.opacity !== '0'
        );
        const goScoreEl = document.getElementById('go-score');
        const goBestEl = document.getElementById('go-best');
        const postcard = document.getElementById('postcard-preview');
        const goScoreText = goScoreEl ? String(goScoreEl.textContent || '').trim() : '';
        const goBestText = goBestEl ? String(goBestEl.textContent || '').trim() : '';
        const goScoreVal = Number(goScoreText.replace(/[^0-9.-]/g, ''));
        const goBestVal = Number(goBestText.replace(/[^0-9.-]/g, ''));
        const postcardOk = Boolean(postcard && postcard.width > 0 && postcard.height > 0);
        const st = typeof api.getState === 'function' ? api.getState() : {};
        const modeOk = !st.mode || st.mode === 'GAME_OVER';
        return {
          ok: Boolean(overlayVisible && goScoreVal >= 2480 && goBestVal >= 2880 && postcardOk && modeOk),
          overlayVisible,
          mode: st.mode ?? null,
          goScoreText,
          goBestText,
          postcardOk,
        };
        """
    )
    _wait_frames(driver, 8)
    p_gameover_path = out_dir / "portrait_gameover_390x844.png"
    driver.save_screenshot(str(p_gameover_path))
    screenshots["portrait_gameover"] = {
        "path": str(p_gameover_path),
        **measure_image_std(p_gameover_path),
    }
    scene_checks["portraitGameOver"] = p_gameover_receipt

    return scene_checks


def _resolve_target_url(
    root_dir: Path,
    url_override: str | None,
    serve_http: bool,
) -> tuple[str, str, _LocalStaticServer | None, str | None]:
    if url_override:
        scheme = urlparse(url_override).scheme.lower()
        mode = "http" if scheme in ("http", "https") else "file_offline"
        return url_override, mode, None, None

    if serve_http:
        server = _LocalStaticServer(root_dir)
        try:
            http_url = server.start()
            return http_url, "http", server, None
        except Exception as exc:
            server.stop()
            return (root_dir / "index.html").as_uri(), "file_offline", None, f"http_server_start_failed: {exc}"

    return (root_dir / "index.html").as_uri(), "file_offline", None, None


def _with_room_param(url: str, room_code: str = "PROBE") -> str:
    if "room=" in url:
        return url
    sep = "&" if "?" in url else "?"
    return f"{url}{sep}room={room_code}"


def run_probe(
    root_dir: Path,
    out_dir: Path,
    sample_ms: int,
    url_override: str | None = None,
    serve_http: bool = False,
) -> int:
    out_dir.mkdir(parents=True, exist_ok=True)
    url, asset_mode, local_server, http_fallback_reason = _resolve_target_url(
        root_dir, url_override, serve_http
    )

    console_errors: list[str] = []
    screenshots: dict[str, dict] = {}
    scene_checks: dict[str, dict] = {}
    asset_truthfulness: dict = {}
    perf_desktop: dict = {}
    perf_portrait: dict = {}
    started_desktop = False
    started_portrait = False
    page_title = ""

    try:
        # 1) Desktop 1280x720
        d_driver = build_driver(1280, 720)
        try:
            try:
                d_driver.get(url)
                page_title = wait_for_game_ready(d_driver)
            except Exception as exc:
                if serve_http and local_server is not None and not url_override:
                    http_fallback_reason = f"http_navigation_blocked: {exc}"
                    local_server.stop()
                    local_server = None
                    asset_mode = "file_offline"
                    url = (root_dir / "index.html").as_uri()
                    d_driver.get(url)
                    page_title = wait_for_game_ready(d_driver)
                else:
                    raise

            desktop_title = out_dir / "desktop_title_1280x720.png"
            d_driver.save_screenshot(str(desktop_title))
            screenshots["desktop_title"] = {
                "path": str(desktop_title),
                **measure_image_std(desktop_title),
            }

            started_desktop = try_start_game(d_driver, wait_sec=0.8)
            perf_desktop = sample_raf_timings(
                d_driver, min_ms=sample_ms, max_ms=max(sample_ms + 1500, 5000)
            )
            desktop_play = out_dir / "desktop_play_1280x720.png"
            d_driver.save_screenshot(str(desktop_play))
            screenshots["desktop_play"] = {
                "path": str(desktop_play),
                "startedFromTitle": started_desktop,
                **measure_image_std(desktop_play),
            }

            # 3-layer asset authenticity verification (after PLAYING warm-up)
            asset_truthfulness = inspect_asset_truthfulness(d_driver, asset_mode)

            # Extra 3 desktop scene captures with anti-fake receipts
            scene_checks = capture_extra_desktop_scenes(d_driver, out_dir, screenshots)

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
            perf_portrait = sample_raf_timings(
                p_driver, min_ms=sample_ms, max_ms=max(sample_ms + 1500, 5000)
            )
            portrait_play = out_dir / "portrait_play_390x844.png"
            p_driver.save_screenshot(str(portrait_play))
            screenshots["portrait_play"] = {
                "path": str(portrait_play),
                "startedFromTitle": started_portrait,
                **measure_image_std(portrait_play),
            }

            # Extra 2 portrait scene captures with anti-fake receipts
            portrait_scene_checks = capture_extra_portrait_scenes(p_driver, out_dir, screenshots)
            scene_checks.update(portrait_scene_checks)

            console_errors.extend(collect_console_errors(p_driver))
        finally:
            p_driver.quit()
    finally:
        if local_server is not None:
            local_server.stop()

    min_std = min(
        max(info["grayStd"], info["rgbStdMax"]) for info in screenshots.values()
    ) if screenshots else 0.0
    std_ok = min_std > 5.0
    console_ok = len(console_errors) == 0
    started_ok = started_desktop and started_portrait
    scenes_ok = bool(scene_checks) and all(bool(v.get("ok")) for v in scene_checks.values())
    asset_ok = bool(asset_truthfulness.get("passed"))
    asset_degraded = bool(asset_truthfulness.get("assetDegradedWarning")) or (http_fallback_reason is not None)

    ok = std_ok and console_ok and started_ok and scenes_ok and asset_ok and len(screenshots) >= 9

    report = {
        "ok": ok,
        "url": url,
        "assetMode": asset_mode,
        "assetDegradedWarning": asset_degraded,
        "httpServeFallbackReason": http_fallback_reason,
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
            "scenesVerified": scenes_ok,
            "assetTruthfulnessOk": asset_ok,
            "shotsCaptured": len(screenshots),
        },
        "sceneChecks": scene_checks,
        "assetTruthfulness": asset_truthfulness,
        "screenshots": screenshots,
    }

    report_path = out_dir / "probe_report.json"
    report_path.write_text(json.dumps(report, indent=2, ensure_ascii=False), encoding="utf-8")
    print(json.dumps(report, indent=2, ensure_ascii=False))
    return 0 if ok else 1


def main() -> int:
    parser = argparse.ArgumentParser(description="R4-PROBE headless Chromium render probe")
    parser.add_argument("--root", type=Path, default=DEFAULT_ROOT, help="Project root directory")
    parser.add_argument("--out-dir", type=Path, default=DEFAULT_OUT_DIR, help="Screenshot output dir")
    parser.add_argument("--sample-ms", type=int, default=3200, help="PLAYING rAF sampling window in ms")
    parser.add_argument("--url", type=str, default=None, help="Optional explicit URL override")
    parser.add_argument(
        "--serve-http",
        action="store_true",
        help="Serve --root on a temporary local 127.0.0.1 HTTP server (with explicit file:// fallback)",
    )
    args = parser.parse_args()
    return run_probe(
        args.root.resolve(),
        args.out_dir.resolve(),
        max(3000, args.sample_ms),
        args.url,
        args.serve_http,
    )


if __name__ == "__main__":
    sys.exit(main())
