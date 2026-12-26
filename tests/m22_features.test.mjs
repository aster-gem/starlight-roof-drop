import test from 'node:test';
import assert from 'node:assert/strict';

import { isAuroraStopped, computeAuroraSafeBand } from '../src/render/sky.js';
import {
  AURORA_ALPHA_CAPS,
  AURORA_SLICE_COUNT,
  drawAuroraRibbons,
  resetAuroraTemplates,
} from '../src/render/sky/aurora_ribbons.js';
import { createInitialState } from '../src/core.js';
import { stepSimulation } from '../src/world/index.js';

function createMockCanvasFactory() {
  return (w, h) => ({
    width: w,
    height: h,
    getContext() {
      return {
        globalAlpha: 1,
        fillStyle: '',
        createLinearGradient() {
          return { addColorStop() {} };
        },
        save() {},
        restore() {},
        fillRect() {},
      };
    },
  });
}

function createMockCtx() {
  return {
    globalAlpha: 1,
    drawCalls: 0,
    save() {},
    restore() {},
    drawImage() {
      this.drawCalls += 1;
    },
  };
}

test('M22 1. Aurora contract enforces DAWN_FINISH cutoff, safe band bounds, alpha caps, and reduced motion', () => {
  // isAuroraStopped: normal vs DAWN_FINISH / completion / null safety
  assert.equal(isAuroraStopped(null), false);
  assert.equal(isAuroraStopped({ mode: 'PLAYING', dawnProgress: 0.4 }), false);
  assert.equal(isAuroraStopped({ mode: 'PLAYING', dawnProgress: Number.NaN }), false);
  assert.equal(isAuroraStopped({ phase: 'DAWN_FINISH' }), true);
  assert.equal(isAuroraStopped({ mode: 'DAWN_FINISH' }), true);
  assert.equal(isAuroraStopped({ dawnComplete: true }), true);
  assert.equal(isAuroraStopped({ dawnProgress: 1 }), true);

  // computeAuroraSafeBand: desktop, portrait, and extreme tight viewports
  const desktopBand = computeAuroraSafeBand({ mode: 'desktop', worldTopY: 0, roofPeakY: 420 });
  assert.equal(desktopBand.topY, 56);
  assert.equal(desktopBand.bottomY, 240);
  assert.ok(desktopBand.maxHeight >= 24);
  assert.ok(desktopBand.ribbonCount >= 1);

  const portraitBand = computeAuroraSafeBand({ mode: 'portrait', worldTopY: -120, roofPeakY: 200 });
  assert.equal(portraitBand.topY, -32);
  assert.equal(portraitBand.bottomY, 160);
  assert.ok(portraitBand.maxHeight >= 24);

  const tightBand = computeAuroraSafeBand({ mode: 'portrait', worldTopY: 100, roofPeakY: 120 });
  assert.equal(tightBand.topY, 188);
  assert.equal(tightBand.bottomY, 220);
  assert.equal(tightBand.maxHeight, 32);

  // AURORA_ALPHA_CAPS and drawAuroraRibbons behavior
  assert.equal(AURORA_SLICE_COUNT, 4);
  assert.equal(AURORA_ALPHA_CAPS.normalRibbon, 0.36);
  assert.equal(AURORA_ALPHA_CAPS.feverRibbon, 0.48);
  assert.equal(AURORA_ALPHA_CAPS.combinedPeak, 0.56);

  resetAuroraTemplates();
  const makeCanvas = createMockCanvasFactory();

  // Normal frame
  const normalCtx = createMockCtx();
  const normalRes = drawAuroraRibbons(normalCtx, {
    viewW: 1280,
    safeBand: desktopBand,
    timeSec: 1.3,
    fever: false,
    reducedMotion: false,
    auroraStopped: false,
    createCanvasFn: makeCanvas,
  });
  assert.equal(normalRes.drawn, 2);
  assert.ok(normalRes.peakAlpha > 0 && normalRes.peakAlpha <= AURORA_ALPHA_CAPS.combinedPeak);
  assert.ok(normalCtx.drawCalls > 0);

  // Fever frame stays within combined peak cap
  const feverCtx = createMockCtx();
  const feverRes = drawAuroraRibbons(feverCtx, {
    viewW: 1280,
    safeBand: desktopBand,
    timeSec: 1.3,
    fever: true,
    auroraBoost: 1,
    reducedMotion: false,
    auroraStopped: false,
    createCanvasFn: makeCanvas,
  });
  assert.equal(feverRes.drawn, 2);
  assert.ok(feverRes.peakAlpha <= AURORA_ALPHA_CAPS.combinedPeak);

  // DAWN_FINISH cutoff draws nothing with zero alpha
  const stopCtx = createMockCtx();
  const stopRes = drawAuroraRibbons(stopCtx, {
    viewW: 1280,
    safeBand: desktopBand,
    timeSec: 1.3,
    fever: true,
    auroraStopped: isAuroraStopped({ phase: 'DAWN_FINISH' }),
    createCanvasFn: makeCanvas,
  });
  assert.deepEqual(stopRes, { drawn: 0, peakAlpha: 0 });
  assert.equal(stopCtx.drawCalls, 0);

  // Reduced motion still renders cleanly within caps
  const reducedCtx = createMockCtx();
  const reducedRes = drawAuroraRibbons(reducedCtx, {
    viewW: 390,
    safeBand: portraitBand,
    timeSec: 5.0,
    fever: false,
    reducedMotion: true,
    auroraStopped: false,
    createCanvasFn: makeCanvas,
  });
  assert.equal(reducedRes.drawn, 2);
  assert.ok(reducedRes.peakAlpha <= AURORA_ALPHA_CAPS.combinedPeak);
  assert.ok(reducedCtx.drawCalls > 0);

  resetAuroraTemplates();
});

test('M22 2. computeAuroraSafeBand clears portrait top bar and stays above roof peaks', () => {
  const desktop = computeAuroraSafeBand({ mode: 'desktop', worldTopY: 0, roofPeakY: 420 });
  assert.equal(desktop.topY, 56);
  assert.ok(desktop.bottomY <= 380);

  const portrait = computeAuroraSafeBand({ mode: 'portrait', worldTopY: -160, roofPeakY: 320 });
  assert.equal(portrait.topY, -72);
  assert.ok(portrait.bottomY <= 240);
  assert.ok(portrait.maxHeight >= 24);
});

test('M22 3. lantern/bell swayAngle swings and decays cleanly under calm and rung states', () => {
  const state = createInitialState(20261225, 'desktop', 1280);
  state.mode = 'PLAYING';
  state.lanterns = [
    {
      id: 1,
      type: 'WISHING_BELL',
      x: 400,
      y: 260,
      baseY: 260,
      phase: 0,
      swayAngle: 0,
      ringTimer: 1.2,
      radius: 20,
      resolved: false,
    },
  ];
  state.windAccel = 0;

  let maxRung = 0;
  for (let i = 0; i < 20; i++) {
    stepSimulation(state, { move: 0, holding: false }, 0.05);
    assert.ok(Number.isFinite(state.lanterns[0].swayAngle));
    maxRung = Math.max(maxRung, Math.abs(state.lanterns[0].swayAngle));
  }
  assert.ok(maxRung > 0.15 && maxRung <= 0.281, `unexpected rung swayAngle peak: ${maxRung}`);

  state.lanterns[0].ringTimer = 0;
  let maxCalm = 0;
  for (let i = 0; i < 20; i++) {
    stepSimulation(state, { move: 0, holding: false }, 0.05);
    maxCalm = Math.max(maxCalm, Math.abs(state.lanterns[0].swayAngle));
  }
  assert.ok(maxCalm > 0.01 && maxCalm <= 0.081, `unexpected calm swayAngle peak: ${maxCalm}`);
  assert.ok(maxCalm < maxRung);
});
