import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  VILLAGE_CACHE_MAX_DPR,
  resolveVillageCacheDpr,
  createOffscreenLruCache,
  clearVillageCaches,
  getVillageCacheStats,
  buildHouseBodyCacheKey,
  buildRoofCacheKey,
  buildChimneyCacheKey,
  drawVillage,
} from '../src/render/village.js';
import { drawSkyAndBackdrop } from '../src/render/sky.js';
import { createFxController } from '../src/render/fx.js';

function createSpyCtx() {
  const counts = {
    createLinearGradient: 0,
    createRadialGradient: 0,
    addColorStop: 0,
    clip: 0,
    save: 0,
    restore: 0,
    drawImage: 0,
  };
  const makeGrad = () => ({ addColorStop() { counts.addColorStop++; } });
  const noop = () => {};
  const ctx = new Proxy({
    createLinearGradient() { counts.createLinearGradient++; return makeGrad(); },
    createRadialGradient() { counts.createRadialGradient++; return makeGrad(); },
    clip() { counts.clip++; },
    save() { counts.save++; },
    restore() { counts.restore++; },
    drawImage() { counts.drawImage++; },
    measureText(t) { return { width: String(t || '').length * 8 }; },
    createPattern() { return {}; },
    setLineDash: noop,
    getLineDash() { return []; },
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc: noop,
    arcTo: noop,
    resetTransform: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    fill: noop,
    stroke: noop,
    translate: noop,
    scale: noop,
    rotate: noop,
    setTransform: noop,
    fillText: noop,
    strokeText: noop,
  }, {
    get(target, prop) { return prop in target ? target[prop] : undefined; },
    set(target, prop, val) { target[prop] = val; return true; },
  });
  return { ctx, counts };
}

function makeVillageFixture() {
  const styles = ['chalet', 'cottage', 'dormer', 'bellhouse', 'cottage'];
  const wallStyles = ['plank', 'stone', 'mixed', 'stone', 'plank'];
  const houses = [];
  const chimneys = [];
  let x = 80;
  for (let i = 0; i < 5; i++) {
    const w = 180 + (i % 3) * 24;
    const eaveY = 470 + (i % 2) * 18;
    const peakY = eaveY - (styles[i] === 'chalet' ? 110 : styles[i] === 'bellhouse' ? 92 : 74);
    const baseY = 640;
    houses.push({
      id: `h_${i + 1}`,
      x,
      w,
      eaveY,
      peakY,
      baseY,
      style: styles[i],
      wallStyle: wallStyles[i],
      tone: i % 3,
      houseNumber: `${10 + i}`,
      hasFairyLights: true,
      atticLit: i % 2 === 0,
      icicles: [{ x: x + 28, len: 12 }, { x: x + 76, len: 16 }, { x: x + 132, len: 10 }],
      windows: [
        { x: x + 28, y: eaveY + 34, w: 28, h: 36, lit: true, arch: i % 2 === 0, shutters: i % 2 === 1 },
        { x: x + w - 56, y: eaveY + 34, w: 28, h: 36, lit: i % 2 === 0, arch: false, shutters: true },
      ],
    });
    chimneys.push({
      id: i + 1,
      cx: x + w * 0.68,
      baseY: peakY + 28,
      topY: peakY - 18,
      openW: 36,
      w: 44,
      type: i === 2 ? 'GOLDEN_WISH' : (i === 4 ? 'CLOSED_LID' : 'STANDARD'),
      resolved: false,
      lidBroken: false,
    });
    x += w + 100;
  }
  return {
    mode: 'PLAYING',
    viewW: 1580,
    viewH: 720,
    dpr: 2.5,
    isMobile: false,
    feverActive: false,
    waveCycle: 1,
    elapsedSec: 12.5,
    titleTime: 0,
    dawnProgress: 0.1,
    windAccel: 18,
    windDir: 1,
    scrollSpeed: 120,
    camX: 0,
    houses,
    chimneys,
    gifts: [],
    debris: [],
  };
}

class MockOffscreenCanvas {
  constructor(w, h) {
    this.width = w;
    this.height = h;
    this._spy = createSpyCtx();
  }
  getContext(type) {
    return type === '2d' ? this._spy.ctx : null;
  }
}

test('PERF-T01: cache DPR is strictly capped <= 1.5 and quantized', () => {
  assert.equal(VILLAGE_CACHE_MAX_DPR, 1.5);
  assert.equal(resolveVillageCacheDpr(3.0), 1.5);
  assert.equal(resolveVillageCacheDpr(2.5), 1.5);
  assert.equal(resolveVillageCacheDpr(1.5), 1.5);
  assert.equal(resolveVillageCacheDpr(1.25), 1.25);
  assert.equal(resolveVillageCacheDpr(1.0), 1);
  assert.equal(resolveVillageCacheDpr(0.5), 1);
});

test('PERF-T01: LRU cache promotes hits and evicts oldest entry at cap', () => {
  const lru = createOffscreenLruCache(2);
  lru.set('a', 1);
  lru.set('b', 2);
  assert.equal(lru.get('a'), 1); // 'a' becomes MRU, 'b' becomes LRU
  lru.set('c', 3); // evicts 'b'
  assert.equal(lru.get('b'), null);
  assert.equal(lru.get('a'), 1);
  assert.equal(lru.get('c'), 3);
  const st = lru.stats();
  assert.equal(st.size, 2);
  assert.equal(st.evictions, 1);
  assert.ok(st.hits >= 3);
  assert.equal(st.misses, 1);
});

test('PERF-T01: cache keys separate house id, size, wallStyle, roofStyle, snowcap, fever, and dpr', () => {
  const base = { id: 'h1', x: 0, w: 180, eaveY: 470, peakY: 380, style: 'cottage', windows: [{ lit: true }] };
  const kBase = buildHouseBodyCacheKey(base, { wallStyle: 'plank', wallH: 170, snowAmount: 0.72, fever: false, dpr: 1.0 });
  assert.notEqual(kBase, buildHouseBodyCacheKey({ ...base, id: 'h2' }, { wallStyle: 'plank', wallH: 170, snowAmount: 0.72, fever: false, dpr: 1.0 }));
  assert.notEqual(kBase, buildHouseBodyCacheKey({ ...base, w: 200 }, { wallStyle: 'plank', wallH: 170, snowAmount: 0.72, fever: false, dpr: 1.0 }));
  assert.notEqual(kBase, buildHouseBodyCacheKey(base, { wallStyle: 'stone', wallH: 170, snowAmount: 0.72, fever: false, dpr: 1.0 }));
  assert.notEqual(kBase, buildHouseBodyCacheKey({ ...base, style: 'chalet' }, { wallStyle: 'plank', wallH: 170, snowAmount: 0.72, fever: false, dpr: 1.0 }));
  assert.notEqual(kBase, buildHouseBodyCacheKey(base, { wallStyle: 'plank', wallH: 170, snowAmount: 1.0, fever: false, dpr: 1.0 }));
  assert.notEqual(kBase, buildHouseBodyCacheKey(base, { wallStyle: 'plank', wallH: 170, snowAmount: 0.72, fever: true, dpr: 1.0 }));
  assert.notEqual(kBase, buildHouseBodyCacheKey(base, { wallStyle: 'plank', wallH: 170, snowAmount: 0.72, fever: false, dpr: 1.5 }));

  const rBase = buildRoofCacheKey(base, { snowcapBonus: 0, fever: false, dpr: 1.0 });
  assert.notEqual(rBase, buildRoofCacheKey({ ...base, id: 'h2' }, { snowcapBonus: 0, fever: false, dpr: 1.0 }));
  assert.notEqual(rBase, buildRoofCacheKey({ ...base, style: 'chalet' }, { snowcapBonus: 0, fever: false, dpr: 1.0 }));
  assert.notEqual(rBase, buildRoofCacheKey(base, { snowcapBonus: 2, fever: false, dpr: 1.0 }));
  // R8-W1-01: fever does not affect roof baking, so roof key stays identical across fever toggles
  assert.equal(rBase, buildRoofCacheKey(base, { snowcapBonus: 0, fever: true, dpr: 1.0 }));

  const ch = { id: 1, cx: 120, topY: 360, baseY: 420, openW: 36, type: 'STANDARD', resolved: false };
  const cBase = buildChimneyCacheKey(ch, base, { snowcapBonus: 0, fever: false, dpr: 1.0 });
  assert.notEqual(cBase, buildChimneyCacheKey({ ...ch, id: 2 }, base, { snowcapBonus: 0, fever: false, dpr: 1.0 }));
  assert.notEqual(cBase, buildChimneyCacheKey({ ...ch, type: 'GOLDEN_WISH' }, base, { snowcapBonus: 0, fever: false, dpr: 1.0 }));
  assert.notEqual(cBase, buildChimneyCacheKey({ ...ch, resolved: true }, base, { snowcapBonus: 0, fever: false, dpr: 1.0 }));
});

test('PERF-T01: pure Node without OffscreenCanvas/document falls back cleanly to direct draw', () => {
  const prevOC = globalThis.OffscreenCanvas;
  delete globalThis.OffscreenCanvas;
  clearVillageCaches();
  try {
    const state = makeVillageFixture();
    const fx = createFxController(7);
    const spy = createSpyCtx();
    drawVillage(spy.ctx, state, 0, null, fx);
    assert.ok(spy.counts.createLinearGradient > 100, 'Direct draw fallback should still paint village');
    assert.equal(spy.counts.drawImage, 0);
  } finally {
    if (prevOC !== undefined) globalThis.OffscreenCanvas = prevOC;
  }
});

test('PERF-T01: steady-state drawVillage hits offscreen caches and slashes per-frame gradients/clips/saves', () => {
  const prevOC = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = MockOffscreenCanvas;
  clearVillageCaches();
  try {
    const state = makeVillageFixture();
    const fx = createFxController(42);
    // R8-W1-01: Cold frame enforces MAX_OFFSCREEN_BAKES_PER_FRAME = 1 quota
    const f1 = createSpyCtx();
    drawVillage(f1.ctx, state, 0, null, fx);
    const coldStats = getVillageCacheStats();
    const coldTotalBakes = coldStats.houseBody.size + coldStats.roof.size + coldStats.chimney.size;
    assert.equal(coldTotalBakes, 1, 'cold frame shares MAX_OFFSCREEN_BAKES_PER_FRAME = 1 quota across caches');

    // Warm remaining frames (5 houses * 3 cache layers = 15 total bakes) so all caches are ready
    for (let i = 0; i < 16; i++) {
      drawVillage(createSpyCtx().ctx, state, 0, null, fx);
    }
    const warmStats = getVillageCacheStats();
    const hitsBeforeSteady = {
      hb: warmStats.houseBody.hits,
      rf: warmStats.roof.hits,
      ch: warmStats.chimney.hits,
    };

    const f2 = createSpyCtx();
    drawVillage(f2.ctx, state, 0, null, fx);

    const st = getVillageCacheStats();
    assert.equal(st.houseBody.size, 5);
    assert.equal(st.roof.size, 5);
    assert.equal(st.chimney.size, 5);
    assert.equal(st.houseBody.hits - hitsBeforeSteady.hb, 5);
    assert.equal(st.roof.hits - hitsBeforeSteady.rf, 5);
    assert.equal(st.chimney.hits - hitsBeforeSteady.ch, 5);

    assert.equal(f2.counts.drawImage, 15, '5 bodies + 5 roofs + 5 chimneys drawn from cache');
    assert.ok(f2.counts.createLinearGradient < 20, `Expected <20 linear gradients on cached frame, got ${f2.counts.createLinearGradient}`);
    assert.ok(f2.counts.createRadialGradient <= 4, `Expected <=4 radial gradients on cached frame, got ${f2.counts.createRadialGradient}`);
    assert.equal(f2.counts.clip, 0);
    assert.ok(f2.counts.save < 60, `Expected <60 saves on cached frame, got ${f2.counts.save}`);
  } finally {
    if (prevOC !== undefined) globalThis.OffscreenCanvas = prevOC;
    else delete globalThis.OffscreenCanvas;
    clearVillageCaches();
  }
});

test('PERF-T02: desktop DPR <= 1.5, zero soft-light blend, sky gradient caching & star/particle save trim', () => {
  const mainSrc = fs.readFileSync('src/main.js', 'utf8');
  assert.match(mainSrc, /Math\.min\(\s*1\.5\s*,\s*window\.devicePixelRatio/);
  assert.doesNotMatch(mainSrc, /Math\.min\(\s*2\.5\s*,\s*window\.devicePixelRatio/);

  const texSrc = fs.readFileSync('src/render/textures.js', 'utf8');
  assert.doesNotMatch(texSrc, /globalCompositeOperation\s*=\s*['"]soft-light['"]/);

  const sleighSrc = fs.readFileSync('src/render/sleigh.js', 'utf8');
  assert.doesNotMatch(sleighSrc, /globalCompositeOperation\s*=\s*['"]soft-light['"]/);
  assert.match(sleighSrc, /globalCompositeOperation\s*=\s*['"]source-over['"]/);

  const skySrc = fs.readFileSync('src/render/sky.js', 'utf8');
  assert.doesNotMatch(skySrc, /const\s+halo\s*=\s*ctx\.createRadialGradient/);

  const state = makeVillageFixture();
  const vp = { viewW: 1580, viewH: 720, worldTopY: 0, worldBottomY: 720, dpr: 1.5, scale: 1, mode: 'desktop' };
  const fx = createFxController(42);
  const skySpy = createSpyCtx();
  drawSkyAndBackdrop(skySpy.ctx, state, vp, 0, fx);
  const skyF1 = { ...skySpy.counts };
  drawSkyAndBackdrop(skySpy.ctx, state, vp, 0, fx);
  const skyF2Saves = skySpy.counts.save - skyF1.save;
  const skyF2Lin = skySpy.counts.createLinearGradient - skyF1.createLinearGradient;
  // Frame 2 reuses cached aurora/mist/mountain gradients; star loop uses 1 save/restore instead of 48
  assert.ok(skyF2Saves <= 12, `Expected <=12 saves on sky frame 2, got ${skyF2Saves}`);
  assert.ok(skyF2Lin <= 1, `Expected <=1 linear gradient on sky frame 2 (pure Node sky fallback), got ${skyF2Lin}`);

  const fxSpy = createSpyCtx();
  fx.drawSnowAndConfetti(fxSpy.ctx, state);
  assert.ok(fxSpy.counts.save <= 3, `Expected <=3 saves for 64 snowflakes, got ${fxSpy.counts.save}`);
});
