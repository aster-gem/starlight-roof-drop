import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  FACADE_ARCHETYPES,
  resolveHouseFacadeArchetype,
  buildHouseBodyCacheKey,
  HOUSE_BODY_CACHE_MAX_BYTES,
  ROOF_CACHE_MAX_BYTES,
  CHIMNEY_CACHE_MAX_BYTES,
  VILLAGE_CACHE_TOTAL_MAX_BYTES,
} from '../src/render/village.js';
import {
  getPaperCanvas,
  getPaperPattern,
  getSmokeSprites,
  getGlowSprites,
  drawGlow,
  drawPaperOverlay,
} from '../src/render/textures.js';

function createRecordingCtx() {
  const calls = [];
  const ops = [];
  const noop = () => {};
  const ctx = new Proxy({
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    createRadialGradient: () => ({ addColorStop() {} }),
    drawImage(img, x, y, w, h) {
      calls.push({ img, x, y, w, h, op: ctx.globalCompositeOperation, alpha: ctx.globalAlpha });
    },
    save() { ops.push('save'); },
    restore() { ops.push('restore'); },
    fillRect: noop,
    clearRect: noop,
    createPattern: () => ({}),
  }, {
    get: (target, prop) => (prop in target ? target[prop] : undefined),
    set: (target, prop, val) => { target[prop] = val; return true; },
  });
  return { ctx, calls, ops };
}

test('R3-T11: 4 deterministic facade archetypes unlock stucco, rotate parts, and append a0..a3 to LRU key', () => {
  assert.equal(FACADE_ARCHETYPES.length, 4);
  assert.ok(FACADE_ARCHETYPES.some((a) => a.wallStyle === 'stucco'), 'stucco facade must be unlocked');
  const codes = FACADE_ARCHETYPES.map((a) => a.code);
  assert.deepEqual(codes, ['a0', 'a1', 'a2', 'a3']);

  // Distinct rotation across doorSide/wreath/downspout/belt/shutters
  assert.ok(new Set(FACADE_ARCHETYPES.map((a) => a.doorSide)).size >= 3);
  assert.ok(FACADE_ARCHETYPES.some((a) => a.showWreath) && FACADE_ARCHETYPES.some((a) => !a.showWreath));
  assert.ok(FACADE_ARCHETYPES.some((a) => a.showDownspout) && FACADE_ARCHETYPES.some((a) => !a.showDownspout));
  assert.ok(FACADE_ARCHETYPES.some((a) => a.showBeltBeam) && FACADE_ARCHETYPES.some((a) => !a.showBeltBeam));
  assert.ok(FACADE_ARCHETYPES.some((a) => a.shutters) && FACADE_ARCHETYPES.some((a) => !a.shutters));

  // Consecutive houses with sequential numeric ids never repeat back-to-back
  const seq = [
    { id: 1, style: 'cottage', tone: 0 },
    { id: 2, style: 'cottage', tone: 1 },
    { id: 3, style: 'cottage', tone: 2 },
    { id: 4, style: 'cottage', tone: 3 },
  ].map(resolveHouseFacadeArchetype);
  assert.equal(new Set(seq.map((a) => a.code)).size, 4);

  // Explicit h.wallStyle is preserved when provided
  assert.equal(resolveHouseFacadeArchetype({ id: 1, style: 'cottage', wallStyle: 'stone' }).wallStyle, 'stone');

  // Cache key includes discrete a0..a3 token
  const key = buildHouseBodyCacheKey({ id: 1, x: 0, w: 180, style: 'cottage', windows: [] }, {
    wallStyle: 'stucco',
    archetypeCode: 'a0',
    wallH: 160,
    dpr: 1,
  });
  assert.match(key, /\|a0\|/);

  // R3-T08 26MB budget remains intact
  const MB = 1024 * 1024;
  assert.equal(HOUSE_BODY_CACHE_MAX_BYTES, 10 * MB);
  assert.equal(ROOF_CACHE_MAX_BYTES, 10 * MB);
  assert.equal(CHIMNEY_CACHE_MAX_BYTES, 6 * MB);
  assert.equal(VILLAGE_CACHE_TOTAL_MAX_BYTES, 26 * MB);
});

test('R3-T11: village.js uses generator towerW (default 36) and lifts dead-black window/lantern strokes to #3A324C', () => {
  const src = fs.readFileSync('src/render/village.js', 'utf8');
  assert.match(src, /const tw = Number\.isFinite\(h\.towerW\) && h\.towerW > 0 \? h\.towerW : 36;/);
  assert.doesNotMatch(src, /const tw = 44;/);
  assert.ok(src.includes("ctx.strokeStyle = '#3A324C';"));
  assert.doesNotMatch(src, /ctx\.strokeStyle = '#182034'/);
  assert.doesNotMatch(src, /ctx\.strokeStyle = '#1D2538'/);
  assert.doesNotMatch(src, /ctx\.fillStyle = '#151C2E'/);
});

test('R3-T12: textures.js keeps all exports, has zero soft-light, and proxies drawGlow to glow_atlas.js', () => {
  assert.equal(typeof getPaperCanvas, 'function');
  assert.equal(typeof getPaperPattern, 'function');
  assert.equal(typeof getSmokeSprites, 'function');
  assert.equal(typeof getGlowSprites, 'function');
  assert.equal(typeof drawGlow, 'function');
  assert.equal(typeof drawPaperOverlay, 'function');

  const src = fs.readFileSync('src/render/textures.js', 'utf8');
  assert.doesNotMatch(src, /globalCompositeOperation\s*=\s*['"]soft-light['"]/);
  assert.match(src, /from\s+['"]\.\/textures\/glow_atlas\.js['"]/);
  assert.match(src, /ice:\s*['"]ice_cyan['"]/);
  assert.match(src, /amber:\s*['"]amber['"]/);
  assert.match(src, /crimson:\s*['"]crimson['"]/);
  assert.match(src, /drawGlowSprite\(/);

  // Mock OffscreenCanvas to verify actual drawGlow proxy invocation uses source-over
  class MockCanvas {
    constructor(w, h) {
      this.width = w;
      this.height = h;
      this._ctx = createRecordingCtx().ctx;
    }
    getContext(t) { return t === '2d' ? this._ctx : null; }
  }
  const prevOC = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = MockCanvas;
  try {
    const rec = createRecordingCtx();
    drawGlow(rec.ctx, 'ice', 100, 120, 32, 0.7);
    drawGlow(rec.ctx, 'amber', 100, 120, 24, 0.5);
    drawGlow(rec.ctx, 'crimson', 100, 120, 20, 0.6);
    assert.equal(rec.calls.length, 3);
    for (const c of rec.calls) {
      assert.equal(c.op, 'source-over');
    }
  } finally {
    if (prevOC !== undefined) globalThis.OffscreenCanvas = prevOC;
    else delete globalThis.OffscreenCanvas;
  }
});
