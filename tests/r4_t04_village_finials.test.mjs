import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  FACADE_ARCHETYPES,
  HOUSE_BODY_CACHE_MAX_BYTES,
  ROOF_CACHE_MAX_BYTES,
  CHIMNEY_CACHE_MAX_BYTES,
  VILLAGE_CACHE_TOTAL_MAX_BYTES,
  resolveRoofStarFinial,
  clearVillageCaches,
  drawVillage,
} from '../src/render/village.js';
import { PALETTE } from '../src/core.js';

function createRecordingCtx() {
  const arcs = [];
  const fills = [];
  let quadCount = 0;
  let gradientCount = 0;
  let saveCount = 0;
  let restoreCount = 0;
  const noop = () => {};
  const ctx = new Proxy({
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowBlur: 0,
    createLinearGradient() { gradientCount++; return { addColorStop: noop }; },
    createRadialGradient() { gradientCount++; return { addColorStop: noop }; },
    createPattern: () => ({}),
    measureText: (t) => ({ width: String(t || '').length * 8 }),
    getLineDash: () => [],
    setLineDash: noop,
    save() { saveCount++; },
    restore() { restoreCount++; },
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo() { quadCount++; },
    bezierCurveTo: noop,
    arc(x, y, r) { arcs.push({ x, y, r, fillStyle: ctx.fillStyle }); },
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    fill() { fills.push(ctx.fillStyle); },
    stroke: noop,
    clip: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    setTransform: noop,
    resetTransform: noop,
    fillText: noop,
    strokeText: noop,
  }, {
    get: (target, prop) => (prop in target ? target[prop] : undefined),
    set: (target, prop, val) => { target[prop] = val; return true; },
  });
  return {
    ctx,
    getStats: () => ({ arcs, fills, quadCount, gradientCount, saveCount, restoreCount }),
  };
}

test('R4-T04: resolveRoofStarFinial skips bellhouse, forbids consecutive houses, stays 30%-35% and 4.5-5.5px', () => {
  // Always skips bellhouse
  assert.deepEqual(resolveRoofStarFinial({ id: 0, style: 'bellhouse' }, false), { draw: false, size: 0 });
  assert.deepEqual(resolveRoofStarFinial({ id: 42, style: 'bellhouse' }, false), { draw: false, size: 0 });

  // Always skips when previous house had a finial
  for (let id = 0; id < 100; id++) {
    assert.deepEqual(resolveRoofStarFinial({ id, style: 'chalet' }, true), { draw: false, size: 0 });
  }

  // Deterministic sequence density over 300 ordinary pitched houses
  const styles = ['cottage', 'chalet', 'dormer'];
  let prev = false;
  let count = 0;
  for (let i = 0; i < 300; i++) {
    const h = { id: i + 1000, style: styles[i % styles.length], x: i * 240 };
    const res = resolveRoofStarFinial(h, prev);
    if (prev) {
      assert.equal(res.draw, false, 'Consecutive houses must never both have finials');
    }
    if (res.draw) {
      count++;
      assert.ok(res.size >= 4.5 && res.size <= 5.5, `Finial size ${res.size} out of [4.5, 5.5]`);
    }
    prev = res.draw;
  }
  const density = count / 300;
  assert.ok(density >= 0.28 && density <= 0.38, `Expected ~30%-35% density, got ${(density * 100).toFixed(1)}%`);
});

test('R4-T04: drawVillage paints brass 4-point star finials and r=1.0px warm-white fairy-light cores', () => {
  clearVillageCaches();
  const houses = [];
  for (let i = 0; i < 12; i++) {
    houses.push({
      id: i + 10,
      x: 40 + i * 200,
      w: 160,
      eaveY: 480,
      peakY: 390,
      baseY: 640,
      style: i % 4 === 3 ? 'bellhouse' : 'chalet',
      wallStyle: 'plank',
      tone: i % 3,
      hasFairyLights: true,
      icicles: [],
      windows: [],
    });
  }

  const rec = createRecordingCtx();
  drawVillage(rec.ctx, {
    mode: 'PLAYING',
    viewW: 2600,
    viewH: 720,
    dpr: 1,
    isMobile: false,
    feverActive: false,
    waveCycle: 0,
    elapsedSec: 1,
    titleTime: 0,
    camX: 0,
    houses,
    chimneys: [],
  }, 0, null, null);

  const st = rec.getStats();
  // Verify at least one star finial was drawn with PALETTE.starGold
  assert.ok(st.fills.includes(PALETTE.starGold), 'Expected brass PALETTE.starGold finial fill');
  // Verify 12 houses x 5 fairy-light bulbs each receive a 1.0px warm-white highlight core (#FFF7DC)
  const expectedBulbs = 12 * 5;
  const bulbArcs = st.arcs.filter((a) => a.r === 2.3);
  const coreArcs = st.arcs.filter((a) => a.r === 1.0 && a.fillStyle === '#FFF7DC');
  assert.ok(bulbArcs.length >= expectedBulbs, `Expected at least ${expectedBulbs} fairy-light bulbs, got ${bulbArcs.length}`);
  assert.equal(coreArcs.length, expectedBulbs, 'Every fairy-light bulb must have a 1.0px warm-white core');
  assert.equal(st.saveCount, st.restoreCount, 'save/restore must stay balanced');
});

test('R4-T04: village.js preserves R3-T08 26MB LRU budget, R3-T11 presets, and bans shadowBlur / soft-light', () => {
  const MB = 1024 * 1024;
  assert.equal(HOUSE_BODY_CACHE_MAX_BYTES, 10 * MB);
  assert.equal(ROOF_CACHE_MAX_BYTES, 10 * MB);
  assert.equal(CHIMNEY_CACHE_MAX_BYTES, 6 * MB);
  assert.equal(VILLAGE_CACHE_TOTAL_MAX_BYTES, 26 * MB);
  assert.equal(FACADE_ARCHETYPES.length, 4);

  const src = fs.readFileSync('src/render/village.js', 'utf8');
  assert.doesNotMatch(src, /shadowBlur\s*=\s*[1-9]/);
  assert.doesNotMatch(src, /globalCompositeOperation\s*=\s*['"]soft-light['"]/);
});
