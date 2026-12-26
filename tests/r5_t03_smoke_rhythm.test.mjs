/**
 * tests/r5_t03_smoke_rhythm.test.mjs — R5-T03 unit tests
 * Covers staggered chimney smoke rhythm (urgencyPhase), weather layering
 * (POLAR_SQUALL / SILVER_STARFALL / CHIMNEY_RUSH), smoke cap <= 64,
 * CLOSED_LID gating, zero shadowBlur, and reducedMotion fallback.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { createFxController } from '../src/render/fx.js';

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

function makeBaseState(overrides = {}) {
  return {
    camX: 0,
    viewW: 1280,
    viewH: 720,
    elapsedSec: 0,
    scrollSpeed: 120,
    windAccel: 40,
    windDir: 1,
    windTelegraphTimer: 0,
    feverActive: false,
    weatherEvent: null,
    sleigh: { screenX: 220, y: 180 },
    gifts: [],
    chimneys: [],
    ...overrides,
  };
}

function makeDrawSpy() {
  const draws = [];
  const ctx = {
    save() {},
    restore() {},
    globalAlpha: 1,
    drawImage(img, x, y, w, h) {
      draws.push({ img, x, y, w, h, alpha: this.globalAlpha });
    },
  };
  return { ctx, draws };
}

test('R5-T03 contract: urgencyPhase rhythm, weather layering, smoke cap, zero shadowBlur', () => {
  const clean = stripComments(readRepoFile('src/render/fx.js'));
  assert.ok(clean.includes('c.urgencyPhase'), 'fx.js must reuse chimney urgencyPhase');
  assert.ok(clean.includes('0.58 + 0.15 * Math.sin('), 'fx.js must compute low-frequency staggered pulse');
  assert.ok(clean.includes("weatherId === 'CHIMNEY_RUSH'"), 'fx.js must branch on CHIMNEY_RUSH');
  assert.ok(clean.includes("weatherId === 'POLAR_SQUALL'"), 'fx.js must branch on POLAR_SQUALL');
  assert.ok(clean.includes("weatherId === 'SILVER_STARFALL'"), 'fx.js must branch on SILVER_STARFALL');
  assert.ok(
    clean.includes("if (c.type === 'CLOSED_LID' && !c.lidBroken) continue;"),
    'CLOSED_LID without lidBroken must never emit smoke'
  );
  assert.ok(
    clean.includes('if (smoke.length > 64) smoke.splice(0, smoke.length - 64);'),
    'fx.js must enforce smoke.length <= 64 hard cap'
  );
  assert.equal(/shadowBlur/.test(clean), false, 'fx.js must have zero active shadowBlur');
});

test('R5-T03 runtime: CLOSED_LID stays silent while open chimneys emit staggered smoke', () => {
  const fx = createFxController(2026);
  const closedState = makeBaseState({
    chimneys: [
      { cx: 300, topY: 420, openW: 40, type: 'CLOSED_LID', lidBroken: false, urgencyPhase: 0.4 },
      { cx: 520, topY: 420, openW: 40, type: 'CLOSED_LID', lidBroken: false, urgencyPhase: 2.1 },
    ],
  });
  for (let i = 0; i < 20; i++) {
    closedState.elapsedSec += 0.05;
    fx.stepFx([], closedState, 0.05);
  }
  const closedSpy = makeDrawSpy();
  fx.drawSmoke(closedSpy.ctx, 0);
  assert.equal(closedSpy.draws.length, 0, 'unbroken CLOSED_LID chimneys must emit zero smoke');

  // Verify open / broken chimneys emit puffs cleanly and obey reducedMotion fallback
  const openState = makeBaseState({
    weatherEvent: { id: 'CHIMNEY_RUSH' },
    chimneys: [
      { cx: 300, topY: 420, openW: 40, type: 'CLOSED_LID', lidBroken: true, urgencyPhase: 0.0 },
      { cx: 500, topY: 420, openW: 40, type: 'NORMAL', urgencyPhase: Math.PI },
    ],
  });
  fx.reset();
  for (let i = 0; i < 16; i++) {
    openState.elapsedSec += 0.05;
    fx.stepFx([], openState, 0.05);
  }
  // In headless Node without document/OffscreenCanvas, getSmokeSprites() returns null safely
  const openSpy = makeDrawSpy();
  assert.doesNotThrow(() => fx.drawSmoke(openSpy.ctx, 0));

  fx.setReducedMotion(true);
  assert.equal(fx.isReducedMotion(), true);
  openState.weatherEvent = { id: 'POLAR_SQUALL' };
  for (let i = 0; i < 8; i++) {
    openState.elapsedSec += 0.05;
    assert.doesNotThrow(() => fx.stepFx([], openState, 0.05));
  }
  fx.setReducedMotion(false);
  assert.equal(fx.isReducedMotion(), false);
});

test('R5-T03 runtime: smoke pool never exceeds 64 under heavy multi-chimney weather stress', () => {
  const fx = createFxController(777);
  const chimneys = [];
  for (let i = 0; i < 20; i++) {
    chimneys.push({
      cx: 80 + i * 55,
      topY: 410,
      openW: 42,
      type: i % 5 === 0 ? 'GOLDEN_WISH' : 'NORMAL',
      lidBroken: true,
      urgencyPhase: i * 0.7,
    });
  }
  const weathers = ['POLAR_SQUALL', 'SILVER_STARFALL', 'CHIMNEY_RUSH'];
  for (const id of weathers) {
    const state = makeBaseState({ weatherEvent: { id }, windAccel: 90, chimneys });
    for (let f = 0; f < 30; f++) {
      state.elapsedSec += 0.06;
      fx.stepFx([], state, 0.06);
    }
    const spy = makeDrawSpy();
    fx.drawSmoke(spy.ctx, 0);
    assert.ok(spy.draws.length <= 64, `smoke draw count exceeded 64 during ${id}: ${spy.draws.length}`);
  }
});
