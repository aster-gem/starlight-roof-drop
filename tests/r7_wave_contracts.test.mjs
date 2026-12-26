import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { createHaptics, HAPTIC_PATTERNS } from '../src/haptics.js';
import { createFxController } from '../src/render/fx.js';
import { drawSnowbank } from '../src/render/village.js';
import { CONSTANTS } from '../src/core.js';

function readText(relPath) {
  return fs.readFileSync(path.resolve(process.cwd(), relPath), 'utf8');
}

function createRecordingCtx() {
  const ops = [];
  let gradCreates = 0;
  let saveDepth = 0;
  let maxDepth = 0;

  const makeGrad = () => {
    gradCreates += 1;
    return { addColorStop() {} };
  };

  const ctx = {
    globalAlpha: 1,
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    shadowBlur: 0,
    save() {
      saveDepth += 1;
      if (saveDepth > maxDepth) maxDepth = saveDepth;
    },
    restore() {
      saveDepth -= 1;
    },
    translate() {},
    scale() {},
    rotate() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {
      ops.push({ op: 'lineTo', alpha: this.globalAlpha, strokeStyle: this.strokeStyle, lw: this.lineWidth });
    },
    quadraticCurveTo() {},
    arc() {},
    rect() {},
    fillRect(x, y, w, h) {
      ops.push({ op: 'fillRect', x, y, w, h, fillStyle: this.fillStyle, alpha: this.globalAlpha });
    },
    fill() {
      ops.push({ op: 'fill', fillStyle: this.fillStyle, alpha: this.globalAlpha });
    },
    stroke() {
      ops.push({ op: 'stroke', strokeStyle: this.strokeStyle, lw: this.lineWidth, alpha: this.globalAlpha });
    },
    drawImage() {},
    createLinearGradient() {
      return makeGrad();
    },
    createRadialGradient() {
      return makeGrad();
    },
    getStats() {
      return { ops, gradCreates, saveDepth, maxDepth };
    },
    resetOps() {
      ops.length = 0;
    },
  };
  return ctx;
}

// ---------------------------------------------------------------------------
// 1. style.css: safe-area var + pure-transform .wind-pulse + zero backdrop-filter
// ---------------------------------------------------------------------------
test('R7-CSS 1. --safe-area-inset-bottom defined, .wind-pulse is pure transform with reduced-motion disable, zero backdrop-filter', () => {
  const css = readText('style.css');
  assert.match(
    css,
    /--safe-area-inset-bottom:\s*env\(safe-area-inset-bottom,\s*0px\)/,
    'style.css must define --safe-area-inset-bottom: env(safe-area-inset-bottom, 0px)',
  );
  assert.match(css, /#hud-wind-arrow\.wind-pulse\s*\{/, 'style.css must define #hud-wind-arrow.wind-pulse');

  // Verify reduced-motion block disables .wind-pulse animation
  assert.match(
    css,
    /@media\s*\(prefers-reduced-motion:\s*reduce\)[\s\S]*?#hud-wind-arrow\.wind-pulse[\s\S]*?animation:\s*none\s*!important/,
    'prefers-reduced-motion must disable #hud-wind-arrow.wind-pulse animation',
  );

  // Zero real CSS backdrop-filter declarations (ignoring comments)
  const cssNoComments = css.replace(/\/\*[\s\S]*?\*\//g, '');
  assert.equal(/backdrop-filter\s*:/i.test(cssNoComments), false, 'style.css must contain zero backdrop-filter rules');
});

// ---------------------------------------------------------------------------
// 2. src/main.js: cached safe-area (zero getComputedStyle in pointerdown) + startRun() reset
// ---------------------------------------------------------------------------
test('R7-MAIN 1. safe-area cached outside pointerdown hot path and startRun() resets pressed/rail state', () => {
  const mainSrc = readText('src/main.js');
  assert.match(mainSrc, /let\s+_cachedSafeAreaBottom\s*=/, 'main.js must cache _cachedSafeAreaBottom');
  assert.match(
    mainSrc,
    /safeAreaBottom:\s*_cachedSafeAreaBottom/,
    'pointerdown must read cached _cachedSafeAreaBottom',
  );

  // Ensure pointerdown handlers never invoke getComputedStyle
  const pointerDownBlocks = mainSrc.match(/addEventListener\(\s*'pointerdown'[\s\S]*?\}\);/g) || [];
  assert.ok(pointerDownBlocks.length > 0, 'expected pointerdown listeners in src/main.js');
  for (const block of pointerDownBlocks) {
    assert.equal(
      /getComputedStyle/.test(block),
      false,
      'pointerdown hot path must NOT call getComputedStyle',
    );
  }

  // startRun() must clear held/pressed/rail states
  const startRunMatch = mainSrc.match(/function\s+startRun\s*\([^)]*\)\s*\{[\s\S]{0,1600}/);
  assert.ok(startRunMatch, 'startRun() function must exist in src/main.js');
  const startRunBody = startRunMatch[0];
  for (const token of [
    /keyDropHeld\s*=\s*false/,
    /pointerDropHeld\s*=\s*false/,
    /railPointerId\s*=\s*null/,
    /railMoveX\s*=\s*0/,
    /dropBtn\.classList\.remove\(\s*'pressed'\s*\)/,
    /translateX\(0px\)/,
  ]) {
    assert.match(startRunBody, token, `startRun() must reset matching pattern: ${token}`);
  }
});

// ---------------------------------------------------------------------------
// 3. src/haptics.js: WIND_SHIFT: 8 + mute/userActivation gating
// ---------------------------------------------------------------------------
test('R7-HAPTICS 1. WIND_SHIFT is 8 (< DROP_LIGHT 12) and WIND_TELEGRAPH obeys mute & userActivation gates', () => {
  assert.equal(HAPTIC_PATTERNS.WIND_SHIFT, 8);
  assert.ok(HAPTIC_PATTERNS.WIND_SHIFT < HAPTIC_PATTERNS.DROP_LIGHT);

  const calls = [];
  let muted = false;
  let hasBeenActive = true;
  const haptics = createHaptics({
    isMuted: () => muted,
    getNavigator: () => ({
      userActivation: { hasBeenActive },
      vibrate: (p) => { calls.push(p); return true; },
    }),
  });

  // Unmuted + activated -> single vibrate(8)
  haptics.handleEvents([{ type: 'WIND_TELEGRAPH' }]);
  assert.deepEqual(calls, [8]);

  // Muted -> zero calls
  muted = true;
  haptics.handleEvents([{ type: 'WIND_TELEGRAPH' }]);
  assert.deepEqual(calls, [8]);

  // Unactivated gesture -> zero calls
  muted = false;
  hasBeenActive = false;
  haptics.handleEvents([{ type: 'WIND_TELEGRAPH' }]);
  assert.deepEqual(calls, [8]);
});

// ---------------------------------------------------------------------------
// 4. src/render/village.js: A1 finial side-eave dodge + drawSnowbank contact shadow + steady-state grad cache
// ---------------------------------------------------------------------------
test('R7-VILLAGE 1. A1 rooftop star finial dodges central chimney and stays centered when unobstructed', () => {
  const villageSrc = readText('src/render/village.js');
  assert.match(villageSrc, /const\s+blocked\s*=\s*Boolean\(/, 'village.js must compute chimney blocking condition');
  assert.match(
    villageSrc,
    /const\s+side\s*=\s*chScreenX\s*>=\s*peakX\s*\?\s*-1\s*:\s*1/,
    'blocked finial must shift away from chimney side',
  );
  assert.match(
    villageSrc,
    /drawRoofStarFinial\(ctx,\s*fxPos,\s*fyPos,\s*finial\.size,\s*6\)/,
    'blocked finial must shorten stem to 6px',
  );
  assert.match(
    villageSrc,
    /else\s*\{\s*drawRoofStarFinial\(ctx,\s*peakX,\s*h\.peakY,\s*finial\.size\);/,
    'unobstructed finial must stay centered at (peakX, h.peakY)',
  );
  assert.match(villageSrc, /const\s+ctxGradCache\s*=\s*new\s+WeakMap\(\)/, 'village.js must cache fixed gradients in WeakMap');
});

test('R7-VILLAGE 2. drawSnowbank draws 6px cool-indigo contact shadow, backlight crease, and allocates 0 repeat gradients', () => {
  const ctx = createRecordingCtx();
  const vp = { viewW: 1280, worldBottomY: 720 };

  // Frame 1 (initializes WeakMap cache)
  drawSnowbank(ctx, vp);
  const firstStats = ctx.getStats();
  const shadowRect = firstStats.ops.find(
    (o) => o.op === 'fillRect' && o.fillStyle === 'rgba(24, 34, 58, 0.14)' && o.y === CONSTANTS.GROUND_Y - 2 && o.h === 6,
  );
  assert.ok(shadowRect, 'drawSnowbank must draw 6px rgba(24, 34, 58, 0.14) contact shadow band at gY - 2');

  const backlightStroke = firstStats.ops.find(
    (o) => o.op === 'stroke' && o.strokeStyle === 'rgba(155, 182, 212, 0.32)',
  );
  assert.ok(backlightStroke, 'drawSnowbank must stroke rgba(155, 182, 212, 0.32) cool-blue backlight crease');

  // Frames 2..10 must create ZERO additional gradients
  const gradCountAfterFrame1 = firstStats.gradCreates;
  for (let i = 0; i < 9; i++) {
    ctx.resetOps();
    drawSnowbank(ctx, vp);
  }
  assert.equal(
    ctx.getStats().gradCreates,
    gradCountAfterFrame1,
    'steady-state drawSnowbank must create 0 repeat gradients',
  );
});

// ---------------------------------------------------------------------------
// 5. src/render/index.js: UPDRAFT local-origin gradient cache & balanced save/restore
// ---------------------------------------------------------------------------
test('R7-INDEX 1. UPDRAFT reuses WeakMap local-origin gradient with balanced save/restore', () => {
  const indexSrc = readText('src/render/index.js');
  assert.match(indexSrc, /const\s+updraftGradCache\s*=\s*new\s+WeakMap\(\)/, 'index.js must hold updraftGradCache WeakMap');
  assert.match(
    indexSrc,
    /ctx\.createLinearGradient\(0,\s*0,\s*0,\s*-260\)/,
    'UPDRAFT gradient must use local origin (0, 0) -> (0, -260)',
  );
  assert.match(indexSrc, /ctx\.translate\(ux,\s*ch\.topY\)/, 'UPDRAFT must translate to chimney origin');
});

// ---------------------------------------------------------------------------
// 6. src/render/fx.js: squallIntensity smooth fade-in/fade-out envelope + reset()
// ---------------------------------------------------------------------------
test('R7-FX 1. squallIntensity fades in/out smoothly without popping and resets to 0', () => {
  const fx = createFxController({ reducedMotion: false });
  const ctx = createRecordingCtx();

  const makeState = (weatherId, elapsedSec = 0) => ({
    mode: 'PLAYING',
    weatherId,
    weatherEvent: weatherId ? { id: weatherId } : null,
    windDir: 1,
    windAccel: 40,
    windTelegraphTimer: 0,
    viewW: 1280,
    viewH: 720,
    elapsedSec,
    sleigh: { screenX: 200, y: 120, vx: 0 },
    chimneys: [],
    gifts: [],
  });

  // Helper: capture max alpha of snowsheet strokes in drawSnowAndConfetti
  const measureSquallAlpha = (state) => {
    ctx.resetOps();
    fx.drawSnowAndConfetti(ctx, state);
    const sheetLines = ctx.getStats().ops.filter((o) => o.op === 'lineTo' && (o.lw === 2.6 || o.lw === 1.6));
    if (sheetLines.length === 0) return 0;
    return Math.max(...sheetLines.map((o) => o.alpha));
  };

  // Frame 1 into POLAR_SQUALL (dt = 1/60s): faint, no hard pop (<= 0.05)
  const sOn = makeState('POLAR_SQUALL', 1.0);
  fx.stepFx([], sOn, 1 / 60);
  const frame1Alpha = measureSquallAlpha(sOn);
  assert.ok(frame1Alpha <= 0.05, `POLAR_SQUALL frame 1 alpha must be <= 0.05, got ${frame1Alpha}`);

  // After ~1.0s: reaches near full strength (>= 0.80 scaled by slot factor)
  for (let i = 0; i < 60; i++) {
    fx.stepFx([], sOn, 1 / 60);
  }
  const fullAlpha = measureSquallAlpha(sOn);
  assert.ok(fullAlpha >= 0.90, `POLAR_SQUALL after 1.0s should reach >= 0.90, got ${fullAlpha}`);

  // Frame 1 after ending: must NOT abruptly vanish
  const sOff = makeState(null, 2.0);
  fx.stepFx([], sOff, 1 / 60);
  const exitFrame1Alpha = measureSquallAlpha(sOff);
  assert.ok(exitFrame1Alpha > 0.70, `POLAR_SQUALL exit frame 1 must not hard-cut, got ${exitFrame1Alpha}`);

  // Within 1.2s after ending: completely faded out (<= 0.01)
  for (let i = 0; i < 72; i++) {
    fx.stepFx([], sOff, 1 / 60);
  }
  const exitDoneAlpha = measureSquallAlpha(sOff);
  assert.ok(exitDoneAlpha <= 0.01, `POLAR_SQUALL should fade out within 1.2s, got ${exitDoneAlpha}`);

  // fx.reset() immediately zeroes squallIntensity
  for (let i = 0; i < 10; i++) fx.stepFx([], sOn, 0.05);
  assert.ok(measureSquallAlpha(sOn) > 0.1);
  fx.reset();
  assert.equal(measureSquallAlpha(sOff), 0, 'fx.reset() must zero squallIntensity');
});

// ---------------------------------------------------------------------------
// 7. src/render/sky.js: CHIMNEY_RUSH bloom <= 0.14 & SILVER_STARFALL coolTintAlpha >= 0.12 (!auroraStopped)
// ---------------------------------------------------------------------------
test('R7-SKY 1. CHIMNEY_RUSH bloom <= 0.14 and SILVER_STARFALL coolTintAlpha floor 0.12 gated by !auroraStopped', () => {
  const skySrc = readText('src/render/sky.js');

  // CHIMNEY_RUSH branch gated by !auroraStopped, reusing getSunriseBloomCanvas(), alpha <= 0.14
  const rushMatch = skySrc.match(/isRush\s*&&\s*!auroraStopped[\s\S]{0,420}/);
  assert.ok(rushMatch, 'sky.js must gate CHIMNEY_RUSH bloom with !auroraStopped');
  const rushBlock = rushMatch[0];
  assert.match(rushBlock, /getSunriseBloomCanvas\(\)/, 'CHIMNEY_RUSH must reuse getSunriseBloomCanvas()');
  const alphaMatch = rushBlock.match(/globalAlpha\s*=\s*([0-9.]+)/);
  assert.ok(alphaMatch && Number(alphaMatch[1]) <= 0.14, 'CHIMNEY_RUSH bloom globalAlpha must be <= 0.14');

  // SILVER_STARFALL coolTintAlpha floor 0.12 gated by !auroraStopped
  assert.match(
    skySrc,
    /isStarfall\s*&&\s*!auroraStopped/,
    'sky.js must gate SILVER_STARFALL cool tint floor with !auroraStopped',
  );
  assert.match(
    skySrc,
    /coolMin\s*=\s*starfallCoolFloor\s*\?\s*0\.12\s*:\s*0\.08|0\.12/,
    'SILVER_STARFALL coolTintAlpha lower bound must be 0.12',
  );
});
