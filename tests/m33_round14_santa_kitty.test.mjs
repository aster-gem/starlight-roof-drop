/**
 * tests/m33_round14_santa_kitty.test.mjs — R14-T13
 * Round 14 contract unit tests covering all 12 kept items (R14-T01 .. R14-T12)
 * and zero-smuggling checks for the 4 vetoed blacklist items.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CONSTANTS } from '../src/core.js';
import { scanSvgParts } from '../scripts/ci_contract_gate.mjs';
import {
  ASSET_TIMEOUT_MAX_MS,
  MAX_TRANSIENT_RETRIES,
  KITTY_ASSEMBLED_SVG_URL,
  KITTY_ASSET_MANIFEST,
  createKittyAssetLoader,
} from '../src/render/actors/sleigh/kitty_asset_loader.js';
import {
  TUCK_PULSE_MAX,
  evaluateRatchetCharge,
  createRatchetChargeState,
  stepRatchetCharge,
} from '../src/world/feel/ratchet_charge.js';
import {
  CHARGE_RATCHET_ARC_META,
  drawChargeRatchetArc,
} from '../src/render/actors/sleigh/charge_ratchet_arc.js';
import {
  MAX_INPUT_BUFFER_MS,
  MAX_INPUT_BUFFER_SEC,
  createInputBuffer,
  queueInput,
  stepInputBuffer,
} from '../src/world/feel/input_buffer.js';
import {
  DEFAULT_SAFE_AREA_BOTTOM,
  isInSystemGestureBar,
  applyMicroDeadzone,
} from '../src/input/mobile_blind_zone.js';
import {
  HITSTOP_MAX_CAP,
  HITSTOP_DURATIONS,
  createHitstopState,
  triggerHitstop,
  stepHitstop,
  getHighComboVisualScale,
} from '../src/world/feel/hitstop_tiers.js';
import {
  KITTY_QUIP_MAX_PER_RUN,
  KITTY_QUIP_MAX_CHARS,
  KITTY_QUIP_DISPLAY_MS,
  KITTY_QUIP_COOLDOWN_MS,
  KITTY_QUIP_LINES,
  MULTIPLAYER_ALLOWED_EVENTS,
  createKittyQuipTracker,
  tryTriggerKittyQuip,
  stepKittyQuip,
} from '../src/world/kitty_quip.js';
import {
  CLASSIC_ERRAND_MAP_IDS,
  DAILY_ERRAND_MAX_GOAL_CHARS,
  DAILY_ERRAND_MAX_REMARK_CHARS,
  DAILY_ERRAND_DISPLAY_MS,
  DAILY_ERRAND_DEFS,
  createDailyErrandForRun,
  isDailyErrandIntroVisible,
  consumeDailyErrandRemark,
} from '../src/world/daily_errand.js';
import {
  BUST_CACHE_SIZE,
  CACHE_SLOT_COUNT,
  MAX_CACHE_DPR,
  MAX_VRAM_BYTES,
  PAPER_TEXTURE_ALPHA,
  clampCacheDpr,
  createKittyBustCache,
} from '../src/render/actors/sleigh/kitty_bust_cache.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

function stripComments(src) {
  return src
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

function makeMockCtx() {
  const drawImageCalls = [];
  const lineWidths = [];
  const strokeStyles = [];
  const compositeOps = [];
  const alphas = [];
  let _lineWidth = 1;
  let _strokeStyle = '';
  let _globalCompositeOperation = 'source-over';
  let _globalAlpha = 1;

  return {
    shadowBlur: 0,
    lineCap: 'butt',
    lineJoin: 'miter',
    get lineWidth() { return _lineWidth; },
    set lineWidth(v) { _lineWidth = v; lineWidths.push(v); },
    get strokeStyle() { return _strokeStyle; },
    set strokeStyle(v) { _strokeStyle = v; strokeStyles.push(v); },
    get globalCompositeOperation() { return _globalCompositeOperation; },
    set globalCompositeOperation(v) { _globalCompositeOperation = v; compositeOps.push(v); },
    get globalAlpha() { return _globalAlpha; },
    set globalAlpha(v) { _globalAlpha = v; alphas.push(v); },
    save() {},
    restore() {},
    beginPath() {},
    arc() {},
    moveTo() {},
    lineTo() {},
    stroke() {},
    clearRect() {},
    drawImage(...args) { drawImageCalls.push(args); },
    _calls: { drawImageCalls, lineWidths, strokeStyles, compositeOps, alphas },
  };
}

// ---------------------------------------------------------------------------
// 1. R14-T01 / R14-T02: SVG Parts uniqueness, zero dangling refs & CI gate
// ---------------------------------------------------------------------------
test('R14-T01/T02: 19 SVG parts have 141/141 unique IDs, zero dangling refs, and CI scanSvgParts() passes', () => {
  const res = scanSvgParts(ROOT);
  assert.equal(res.ok, true, `scanSvgParts failed: ${res.violations.join('; ')}`);
  assert.equal(res.violations.length, 0);
  assert.equal(res.stats.count, 19);
  assert.equal(res.stats.idCount, 141);
  assert.equal(res.stats.duplicateIdCount, 0);
  assert.equal(res.stats.danglingRefCount, 0);
  assert.ok(res.stats.totalBytes <= 32768, `totalBytes ${res.stats.totalBytes} > 32768`);

  // Verify no runtime XML sanitizer / id rewriter was added
  const loaderSrc = readRepoFile('src/render/actors/sleigh/kitty_asset_loader.js');
  assert.equal(/DOMParser|sanitizeSvg|rewriteId/i.test(loaderSrc), false);
});

test('R14-T02: scanSvgParts() fails closed on duplicate IDs and forbidden attributes', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'r14-svg-gate-'));
  try {
    const partsDir = path.join(tmpDir, 'assets', 'santa_kitty_chibi_svg', 'parts');
    fs.mkdirSync(partsDir, { recursive: true });
    for (let i = 0; i < 19; i++) {
      const id = i < 2 ? 'dup-group' : `part-${i}`;
      const extra = i === 0 ? ' onclick="alert(1)"' : '';
      fs.writeFileSync(
        path.join(partsDir, `p_${String(i).padStart(2, '0')}.svg`),
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 256 256" width="256" height="256"><g id="${id}"${extra}><path d="M0 0L1 1"/></g></svg>`
      );
    }
    const res = scanSvgParts(tmpDir);
    assert.equal(res.ok, false);
    assert.ok(res.stats.duplicateIdCount >= 1);
    assert.ok(res.violations.some((v) => v.includes('duplicate id')));
    assert.ok(res.violations.some((v) => v.includes('on*=')));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

// ---------------------------------------------------------------------------
// 2. R14-T03: Relative-path two-tier loader (L0 -> L1, no data URI, no 404 retry)
// ---------------------------------------------------------------------------
test('R14-T03: loader uses relative import.meta.url, two tiers only, zero data:image/svg+xml', () => {
  const loaderSrc = readRepoFile('src/render/actors/sleigh/kitty_asset_loader.js');
  assert.match(loaderSrc, /new URL\(\s*'[^']*assets\/santa_kitty_chibi_svg\/santa_kitty_chibi_assembled\.svg'\s*,\s*import\.meta\.url\s*\)/);
  assert.equal(/data:image\/svg\+xml/i.test(loaderSrc), false);
  assert.deepEqual(KITTY_ASSET_MANIFEST.tiers, ['L0', 'L1']);
  assert.equal(ASSET_TIMEOUT_MAX_MS, 1500);
  assert.equal(MAX_TRANSIENT_RETRIES, 1);
  assert.ok(KITTY_ASSEMBLED_SVG_URL instanceof URL);
});

test('R14-T03: HTTP 404 never retries (attempts === 1) and reports exact fallbackRate', async () => {
  let calls = 0;
  const reported = [];
  const loader = createKittyAssetLoader({
    url: 'https://example.invalid/game/assets/kitty.svg',
    fetchImpl: async () => {
      calls += 1;
      return { ok: false, status: 404, text: async () => '' };
    },
    circuitBreaker: {
      reportFallbackRate(rate, payload) {
        reported.push({ rate, payload });
      },
    },
  });

  const res = await loader.load();
  assert.equal(calls, 1);
  assert.equal(res.level, 'L1');
  assert.equal(res.attempts, 1);
  assert.equal(res.status, 404);
  assert.equal(res.fallbackRate, 1);
  assert.equal(reported.length, 1);
  assert.equal(reported[0].rate, 1);
});

test('R14-T03: timeout caps <= 1500ms, retries at most once (<= 2 attempts), reports exact fallbackRate', async () => {
  let calls = 0;
  const loader = createKittyAssetLoader({
    url: 'https://example.invalid/game/assets/kitty.svg',
    timeoutMs: 9999, // must clamp down to 1500ms
    maxRetries: 5, // must clamp down to 1
    fetchImpl: async (_url, init) => {
      calls += 1;
      return new Promise((_, reject) => {
        init?.signal?.addEventListener('abort', () => {
          const err = new Error('aborted');
          err.name = 'AbortError';
          reject(err);
        });
      });
    },
  });

  assert.equal(loader.timeoutMs, 1500);
  assert.equal(loader.maxRetries, 1);

  // Use a short timeout to keep the test fast while validating retry & exact rate math
  let fastCalls = 0;
  const fastLoader = createKittyAssetLoader({
    url: 'https://example.invalid/game/assets/kitty.svg',
    timeoutMs: 20,
    fetchImpl: async (_url, init) => {
      fastCalls += 1;
      if (fastCalls <= 2) {
        return new Promise((_, reject) => {
          init?.signal?.addEventListener('abort', () => {
            const err = new Error('aborted');
            err.name = 'AbortError';
            reject(err);
          });
        });
      }
      return { ok: true, status: 200, text: async () => '<svg></svg>' };
    },
  });

  const first = await fastLoader.load();
  assert.equal(first.level, 'L1');
  assert.equal(first.attempts, 2);
  assert.equal(fastCalls, 2);
  assert.equal(first.fallbackRate, 1);

  const second = await fastLoader.load();
  assert.equal(second.level, 'L0');
  assert.equal(second.fallbackRate, 0.5);
});

// ---------------------------------------------------------------------------
// 3. R14-T04 / R14-T05 / R14-T06: Feel, Buffer, Blind Zone & Hitstop
// ---------------------------------------------------------------------------
test('R14-T04: ratchet forgeWarn, tuckPulse <= 0.18, no delayed ratchetTick after cooldown', () => {
  assert.equal(TUCK_PULSE_MAX, 0.18);
  assert.equal(CHARGE_RATCHET_ARC_META.maxTuckPulse, 0.18);
  assert.ok(CHARGE_RATCHET_ARC_META.desktopMinLineWidth >= 1.5);
  assert.ok(CHARGE_RATCHET_ARC_META.mobileMinLineWidth >= 1.25);

  const over = evaluateRatchetCharge(1.35, 0);
  assert.equal(over.forgeWarn, true);
  assert.equal(over.overcharged, true);
  assert.ok(over.tuckPulse <= 0.18);

  const ctx = makeMockCtx();
  const drawn = drawChargeRatchetArc(ctx, {
    x: 100,
    y: 100,
    progress: 1,
    sweetStart: 0.5,
    heavyCooldownMax: 2.5,
    overcharged: true,
    forgeWarn: true,
    warnProgress: 0.5,
    tuckPulse: 0.99,
    timeSec: 0.25,
  });
  assert.equal(drawn, true);
  assert.equal(ctx.shadowBlur, 0);
  assert.ok(ctx._calls.lineWidths.every((w) => w >= 1.5));

  // Holding continuously across heavyCooldown -> 0 must NEVER emit a delayed ratchetTick
  const st = createRatchetChargeState();
  for (let i = 0; i < 45; i++) {
    const out = stepRatchetCharge(st, true, 1 / 60, 0.5);
    assert.equal(out.ratchetTick, false);
  }
  const afterCooldown = stepRatchetCharge(st, true, 1 / 60, 0);
  assert.equal(afterCooldown.ratchetTick, false, 'Delayed ratchetTick must be suppressed on cooldown expiry');
});

test('R14-T05: INPUT_BUFFER_SEC === 0.08, press not overwritten by release, tap/click bypass deadzone', () => {
  assert.equal(CONSTANTS.INPUT_BUFFER_SEC, 0.08);
  assert.equal(MAX_INPUT_BUFFER_MS, 80);
  assert.equal(MAX_INPUT_BUFFER_SEC, 0.08);
  assert.equal(DEFAULT_SAFE_AREA_BOTTOM, 0);

  const buf = createInputBuffer();
  assert.equal(buf.preBufferSec, 0.08);
  assert.equal(queueInput(buf, 'press'), true);
  // Incoming release must NOT overwrite an unconsumed press
  assert.equal(queueInput(buf, 'release'), false);
  const consumed = stepInputBuffer(buf, 0.01, 0, { x: 10, y: 20 });
  assert.equal(consumed.consumed, true);
  assert.equal(consumed.kind, 'press');

  // Default safeAreaBottom === 0 must never block bottom 1..34px
  assert.equal(isInSystemGestureBar(830, 844, { isTouch: true }), false);
  assert.equal(isInSystemGestureBar(830, 844, { isTouch: true, safeAreaBottom: 34 }), true);

  // Micro deadzone must pass through tap/click immediately
  const tap = applyMicroDeadzone(1, 1, { isTouch: true, eventType: 'tap', deadzonePx: 6 });
  assert.equal(tap.active, true);
  assert.equal(tap.dx, 1);
  assert.equal(tap.dy, 1);

  const click = applyMicroDeadzone(2, 0, { isTouch: true, eventType: 'click', deadzonePx: 6 });
  assert.equal(click.active, true);
  assert.equal(click.dx, 2);
});

test('R14-T06: bell_shatter === 0.035, shatter <= 0.045, multiplayer pauseMotion === false', () => {
  assert.equal(HITSTOP_DURATIONS.bell_shatter, 0.035);
  assert.ok(HITSTOP_DURATIONS.shatter <= 0.045);
  assert.equal(HITSTOP_MAX_CAP, 0.045);

  const mp = createHitstopState({ multiplayer: true });
  const trig = triggerHitstop(mp, 'bell_shatter', { multiplayer: true });
  assert.equal(trig.pauseMotion, false);
  assert.equal(trig.allowInputSampling, true);
  const step = stepHitstop(mp, 0.016, { multiplayer: true });
  assert.equal(step.pauseMotion, false);
  assert.equal(step.allowInputSampling, true);

  assert.equal(getHighComboVisualScale(8, { reducedMotion: true }), 1.0);
  assert.ok(getHighComboVisualScale(8, { reducedMotion: false }) <= 1.12);
});

// ---------------------------------------------------------------------------
// 4. R14-T07 / R14-T08: Kitty Quip & Daily Errand
// ---------------------------------------------------------------------------
test('R14-T07: kitty_quip zero DOM, <=2/run, <=6 chars, >=12s cooldown, HUD yield', () => {
  const quipSrc = stripComments(readRepoFile('src/world/kitty_quip.js'));
  assert.equal(/\bdocument\b|\bwindow\b|localStorage/i.test(quipSrc), false);
  assert.equal(KITTY_QUIP_MAX_PER_RUN, 2);
  assert.equal(KITTY_QUIP_MAX_CHARS, 6);
  assert.equal(KITTY_QUIP_DISPLAY_MS, 1500);
  assert.equal(KITTY_QUIP_COOLDOWN_MS, 12000);

  for (const lines of Object.values(KITTY_QUIP_LINES)) {
    for (const line of lines) {
      assert.ok(line.length <= 6, `Quip too long: "${line}"`);
      assert.equal(line.includes('旗子被抢走'), false);
    }
  }
  assert.deepEqual([...MULTIPLAYER_ALLOWED_EVENTS], ['BELL_FIRST_CAPTURE', 'FINAL_LEAD_FLIP']);

  const tracker = createKittyQuipTracker();
  assert.equal(tryTriggerKittyQuip(tracker, 'PERFECT_STREAK', 0, { weatherBadgeActive: true }), null);
  assert.equal(tryTriggerKittyQuip(tracker, 'PERFECT_STREAK', 0, { versusActive: true }), null);
  assert.equal(tryTriggerKittyQuip(tracker, 'PERFECT_STREAK', 0, { puzzleHudActive: true }), null);

  const q1 = tryTriggerKittyQuip(tracker, 'PERFECT_STREAK', 1000);
  assert.ok(q1);
  assert.equal(tryTriggerKittyQuip(tracker, 'CLOSE_CALL', 5000), null); // < 12s cooldown
  const q2 = tryTriggerKittyQuip(tracker, 'CLOSE_CALL', 13000);
  assert.ok(q2);
  assert.equal(tryTriggerKittyQuip(tracker, 'DAWN_CLEAR', 30000), null); // capped at 2
  assert.equal(stepKittyQuip(tracker, 14500), null); // expired at 1500ms
});

test('R14-T08: daily_errand classic 3 maps only, 2s fade-out, <=8 char remark, zero persistence', () => {
  const errandSrc = readRepoFile('src/world/daily_errand.js');
  assert.equal(/localStorage|stamp|邮戳/i.test(errandSrc), false);
  assert.deepEqual([...CLASSIC_ERRAND_MAP_IDS], ['CEDAR_TOWN', 'LIGHTHOUSE_BAY', 'ALPINE_VALLEY']);
  assert.equal(DAILY_ERRAND_MAX_GOAL_CHARS, 10);
  assert.equal(DAILY_ERRAND_MAX_REMARK_CHARS, 8);
  assert.equal(DAILY_ERRAND_DISPLAY_MS, 2000);

  for (const defs of Object.values(DAILY_ERRAND_DEFS)) {
    for (const d of defs) {
      assert.ok(d.goal.length <= 10);
      assert.ok(d.remark.length <= 8);
    }
  }

  assert.equal(createDailyErrandForRun({ mode: 'express', mapId: 'CEDAR_TOWN' }), null);
  assert.equal(createDailyErrandForRun({ mode: 'puzzle', mapId: 'CEDAR_TOWN' }), null);
  assert.equal(createDailyErrandForRun({ mode: 'classic', mapId: 'CEDAR_TOWN', isMultiplayer: true }), null);

  const errand = createDailyErrandForRun({ mode: 'classic', mapId: 'CEDAR_TOWN', seed: 0, startedAtMs: 100 });
  assert.ok(errand);
  assert.equal(isDailyErrandIntroVisible(errand, 1500), true);
  assert.equal(isDailyErrandIntroVisible(errand, 2100), false);
  const remark = consumeDailyErrandRemark(errand, { bankShots: 1 });
  assert.ok(remark && remark.length <= 8);
  assert.equal(consumeDailyErrandRemark(errand, { bankShots: 2 }), null); // burn after reading
});

// ---------------------------------------------------------------------------
// 5. R14-T09 / T10 / T11 / T12 + 4 Vetoed Blacklist Zero-Smuggling Checks
// ---------------------------------------------------------------------------
test('R14-T09: kitty_bust_cache single 128x128 slot, VRAM <= 4.0 MiB, dpr <= 2, zero paper texture', async () => {
  const cacheSrc = stripComments(readRepoFile('src/render/actors/sleigh/kitty_bust_cache.js'));
  assert.equal(/buildPaperCanvas/.test(cacheSrc), false);
  assert.equal(BUST_CACHE_SIZE, 128);
  assert.equal(CACHE_SLOT_COUNT, 1);
  assert.equal(MAX_CACHE_DPR, 2);
  assert.equal(MAX_VRAM_BYTES, 4 * 1024 * 1024);
  assert.equal(PAPER_TEXTURE_ALPHA, 0);
  assert.equal(clampCacheDpr(3), 2);

  let disposedInLedger = false;
  const ledger = {
    register(_key, fn) {
      this._fn = fn;
      return () => { disposedInLedger = true; };
    },
  };

  const backingCtx = makeMockCtx();
  const cache = createKittyBustCache({
    dpr: 3,
    lifecycleLedger: ledger,
    loader: { load: async () => ({ level: 'L0', image: { width: 256, height: 256 }, fallbackRate: 0 }) },
    createCanvas: (w, h) => ({ width: w, height: h, getContext: () => backingCtx }),
  });

  const warm = await cache.warm();
  assert.equal(warm.ok, true);
  const stats = cache.getStats();
  assert.equal(stats.slotCount, 1);
  assert.equal(stats.logicalWidth, 128);
  assert.equal(stats.logicalHeight, 128);
  assert.equal(stats.dpr, 2);
  assert.ok(stats.vramBytes <= 4 * 1024 * 1024);
  assert.equal(stats.paperTextureAlpha, 0);

  const targetCtx = makeMockCtx();
  assert.equal(cache.draw(targetCtx, -25, -28, 40, 40), true);
  assert.equal(targetCtx._calls.drawImageCalls.length, 1);

  cache.dispose();
  assert.equal(disposedInLedger, true);
  assert.equal(cache.getCanvas(), null);
  assert.equal(cache.getStats().vramBytes, 0);
});

test('R14-T10: title postman bust <= 72px, static (zero animation/backdrop-filter/drop-shadow)', () => {
  const html = readRepoFile('index.html');
  const css = readRepoFile('style.css');
  assert.match(html, /class="title-postman-bust"[^>]*width="72"[^>]*height="72"/);
  assert.match(html, /assets\/santa_kitty_chibi_svg\/santa_kitty_chibi_assembled\.svg/);

  const bustBlock = css.match(/\.title-postman-bust\s*\{[^}]*\}/);
  assert.ok(bustBlock, 'Missing .title-postman-bust CSS block');
  assert.equal(/animation\s*:|backdrop-filter\s*:|drop-shadow/i.test(bustBlock[0]), false);
  assert.match(bustBlock[0], /max-width:\s*72px/);
  assert.match(bustBlock[0], /max-height:\s*72px/);
  assert.match(css, /padding-top:\s*max\(28px,\s*4\.5vh\)/);
});

test('R14-T11 (migrated R4-T05): sleigh bust rect 38-42px, right <= 16, cap >= -28, warm rim <= 0.14, ghost reuses single slot at low cool alpha', () => {
  const sleighSrc = readRepoFile('src/render/sleigh.js');
  const rectMatch = sleighSrc.match(/const KITTY_BUST_RECT\s*=\s*Object\.freeze\(\{\s*x:\s*(-?\d+),\s*y:\s*(-?\d+),\s*w:\s*(\d+),\s*h:\s*(\d+)\s*\}\)/);
  assert.ok(rectMatch, 'Missing KITTY_BUST_RECT in src/render/sleigh.js');
  const [, xStr, yStr, wStr, hStr] = rectMatch;
  const x = Number(xStr);
  const y = Number(yStr);
  const w = Number(wStr);
  const h = Number(hStr);
  assert.ok(h >= 38 && h <= 42, `bust height ${h} outside [38, 42]`);
  assert.ok(x + w <= 16, `bust right edge ${x + w} > 16`);
  assert.ok(y >= -28, `bust cap top ${y} < -28`);

  const rimMatch = sleighSrc.match(/const KITTY_WARM_RIM\s*=\s*Object\.freeze\(\{[^}]*alpha:\s*([0-9.]+)/);
  assert.ok(rimMatch, 'Missing KITTY_WARM_RIM in src/render/sleigh.js');
  const rimAlpha = Number(rimMatch[1]);
  assert.ok(rimAlpha <= 0.14, `warm rim alpha ${rimAlpha} > 0.14`);
  assert.match(sleighSrc, /globalCompositeOperation\s*=\s*'(?:soft-light|source-over)'/);
  assert.equal(/globalCompositeOperation\s*=\s*'(?:lighter|screen)'/.test(sleighSrc.slice(sleighSrc.indexOf('KITTY_WARM_RIM'))), false);

  // R4-T05 migrated guard: drawGhostSleigh reuses single shared slot (zero new cache),
  // enforces low cool alpha <= 0.44, source-over glow <= 0.20, zero forbidden blend modes, and preserves !bustDrawn fallback.
  const ghostStart = sleighSrc.indexOf('export function drawGhostSleigh');
  const ghostEnd = sleighSrc.indexOf('export function drawCameraGuideStub', ghostStart);
  assert.ok(ghostStart !== -1 && ghostEnd > ghostStart);
  const ghostBody = sleighSrc.slice(ghostStart, ghostEnd);
  assert.equal(/getKittyBustCache\(\)\.draw/.test(ghostBody), true, 'ghost must reuse shared bust cache');
  assert.equal(/createKittyBustCache/.test(ghostBody), false, 'ghost must allocate zero new cache slots');
  assert.match(ghostBody, /ghostAlphaBase\s*\*\s*0\.44/, 'ghost alpha capped at 0.44');
  assert.match(ghostBody, /getGlowSprites\(\)\?\.cyan\s*\|\|\s*getGlowSprites\(\)\?\.mint/, 'ghost uses cool cyan/mint glow');
  assert.match(ghostBody, /globalCompositeOperation\s*=\s*'source-over'/, 'ghost glow uses source-over');
  assert.equal(/globalCompositeOperation\s*=\s*'(?:lighter|screen|soft-light)'/.test(ghostBody), false, 'forbidden blend mode in ghost');
  assert.equal(/shadowBlur/.test(stripComments(ghostBody)), false, 'zero shadowBlur in ghost');
  assert.match(ghostBody, /if\s*\(!bustDrawn\)/, 'ghost preserves !bustDrawn fallback branch');
});

test('R14 Blacklist Guard: all 4 vetoed items absent and postcard.js untouched for kitty stamps', () => {
  const postcardSrc = readRepoFile('src/render/postcard.js');
  assert.equal(/santa_kitty|kitty_bust|KITTY_BUST|猫耳邮戳|小信物/.test(postcardSrc), false);

  const bustCacheSrc = stripComments(readRepoFile('src/render/actors/sleigh/kitty_bust_cache.js'));
  assert.equal(/SK-02|SK-06C|SK-11A|SK-11B|giftBox/.test(bustCacheSrc), false);

  const mainSrc = readRepoFile('src/main.js');
  assert.equal(/猫耳邮戳|小信物|keepsakeBook|collectibleTrinket/i.test(mainSrc), false);
});
