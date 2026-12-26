import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  HOUSE_BODY_CACHE_MAX_BYTES,
  ROOF_CACHE_MAX_BYTES,
  CHIMNEY_CACHE_MAX_BYTES,
  VILLAGE_CACHE_TOTAL_MAX_BYTES,
  createOffscreenLruCache,
  clearVillageCaches,
  getVillageCacheStats,
  drawVillage,
} from '../src/render/village.js';
import { createFxController } from '../src/render/fx.js';
import { DEFAULT_STRUT_ANCHORS } from '../src/render/actors/sleigh/sleigh_struts.js';
import { SLEIGH_RIVET_POINTS } from '../src/render/actors/sleigh/sleigh_trim_rivets.js';

function hexLightness(hex) {
  const clean = hex.replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16) / 255;
  const g = parseInt(clean.slice(2, 4), 16) / 255;
  const b = parseInt(clean.slice(4, 6), 16) / 255;
  return (Math.max(r, g, b) + Math.min(r, g, b)) / 2;
}

function createSpyCtx() {
  const makeGrad = () => ({ addColorStop() {} });
  const noop = () => {};
  return new Proxy({
    createLinearGradient: () => makeGrad(),
    createRadialGradient: () => makeGrad(),
    measureText: (t) => ({ width: String(t || '').length * 8 }),
    createPattern: () => ({}),
    getLineDash: () => [],
    clip: noop, save: noop, restore: noop, drawImage: noop,
    setLineDash: noop, fillRect: noop, strokeRect: noop, clearRect: noop,
    beginPath: noop, closePath: noop, moveTo: noop, lineTo: noop,
    quadraticCurveTo: noop, bezierCurveTo: noop, arc: noop, arcTo: noop,
    resetTransform: noop, ellipse: noop, rect: noop, roundRect: noop,
    fill: noop, stroke: noop, translate: noop, scale: noop, rotate: noop,
    setTransform: noop, fillText: noop, strokeText: noop,
  }, {
    get: (target, prop) => (prop in target ? target[prop] : undefined),
    set: (target, prop, val) => { target[prop] = val; return true; },
  });
}

test('R3-T05: sleigh hull/runners/struts/planks/trim unify to plum-indigo ink without dead black or shadowBlur', () => {
  const files = [
    'src/render/actors/sleigh_hull.js',
    'src/render/actors/sleigh/sleigh_runners.js',
    'src/render/actors/sleigh/sleigh_struts.js',
    'src/render/actors/sleigh/sleigh_planks.js',
    'src/render/actors/sleigh/sleigh_trim_rivets.js',
  ];
  const forbidden = ['#332210', '#121A26', '#3B250A', '#382108', '#261407', '#1A2430', '#111821'];

  for (const f of files) {
    const src = fs.readFileSync(f, 'utf8');
    const upper = src.toUpperCase();
    for (const bad of forbidden) {
      assert.ok(!upper.includes(bad.toUpperCase()), `${f} must not retain dead-black ${bad}`);
    }
    assert.ok(upper.includes('#2A1F3D') || upper.includes('#3D2E54'), `${f} should adopt plum-indigo ink`);
    assert.doesNotMatch(src, /shadowBlur\s*=\s*[1-9]/, `${f} must not use shadowBlur`);
    assert.doesNotMatch(src, /globalCompositeOperation\s*=\s*['"]soft-light['"]/, `${f} must not use soft-light`);
  }

  const hullSrc = fs.readFileSync('src/render/actors/sleigh_hull.js', 'utf8');
  assert.ok(hullSrc.includes('rgba(42, 26, 48, 0.34)'), 'hull seams should soften to rgba(42, 26, 48, 0.34)');
  assert.ok(hullSrc.includes('ctx.translate(23.8 + dispX, -10.1 + dispY);'), 'prow bell anchor must stay intact');
  assert.equal(DEFAULT_STRUT_ANCHORS.length, 3);
  assert.equal(SLEIGH_RIVET_POINTS.length, 11);
});

test('R3-T06: window frame and wreath parts lift near-black outlines above 12% lightness', () => {
  const winSrc = fs.readFileSync('src/render/buildings/parts/window_outer_frame.js', 'utf8');
  assert.ok(winSrc.includes("outerLine: '#3B2834'"));
  assert.ok(winSrc.includes("outerLine: '#2E3C56'"));
  assert.match(winSrc, /mainLw\s*=\s*isMobile\s*\?\s*1\.2\s*:\s*1\.4/);

  const ringSrc = fs.readFileSync('src/render/buildings/parts/wreath_pine_ring.js', 'utf8');
  assert.ok(ringSrc.includes("outlineDark: '#1E463A'"));
  assert.ok(ringSrc.includes("outlineDark: '#1D424A'"));

  const bowSrc = fs.readFileSync('src/render/buildings/parts/wreath_crimson_bow.js', 'utf8');
  assert.ok(bowSrc.includes("rimDark: '#521B2C'"));
  assert.ok(bowSrc.includes("rimDark: '#4E1928'"));

  const keyRegex = /\b(?:outerLine|recessDeep|pegDark|castShadow|coreDark|innerShadow|outlineDark|rimDark|occlusionDeep)\s*:\s*'(#[0-9a-fA-F]{6})'/g;
  for (const [label, src] of [
    ['window_outer_frame.js', winSrc],
    ['wreath_pine_ring.js', ringSrc],
    ['wreath_crimson_bow.js', bowSrc],
  ]) {
    let m;
    let checked = 0;
    while ((m = keyRegex.exec(src)) !== null) {
      checked++;
      const l = hexLightness(m[1]);
      assert.ok(l >= 0.12, `${label} color ${m[1]} lightness ${(l * 100).toFixed(1)}% < 12%`);
    }
    assert.ok(checked >= 3, `Expected >=3 palette entries checked in ${label}`);
  }
});

test('R3-T08: LRU byte budget evicts oldest surfaces, zeroes canvas dims, and caps village cache at 26MB', () => {
  const MB = 1024 * 1024;
  assert.equal(HOUSE_BODY_CACHE_MAX_BYTES, 10 * MB);
  assert.equal(ROOF_CACHE_MAX_BYTES, 10 * MB);
  assert.equal(CHIMNEY_CACHE_MAX_BYTES, 6 * MB);
  assert.equal(VILLAGE_CACHE_TOTAL_MAX_BYTES, 26 * MB);

  const evicted = [];
  const lru = createOffscreenLruCache({
    maxEntries: 10,
    maxBytes: 250,
    getBytes: (v) => v.canvas.width * v.canvas.height * 4,
    onEvict: (v, k) => {
      v.canvas.width = 0;
      v.canvas.height = 0;
      evicted.push(k);
    },
  });

  const makeEntry = (w, h) => ({ canvas: { width: w, height: h } });
  const a = makeEntry(5, 5); // 100 bytes
  const b = makeEntry(5, 5); // 100 bytes
  const c = makeEntry(5, 5); // 100 bytes -> evicts a
  lru.set('a', a);
  lru.set('b', b);
  lru.set('c', c);

  assert.equal(lru.get('a'), null);
  assert.deepEqual(evicted, ['a']);
  assert.equal(a.canvas.width, 0);
  assert.equal(a.canvas.height, 0);
  assert.equal(lru.stats().bytes, 200);
  assert.equal(lru.stats().maxBytes, 250);

  // High waveCycle stress test against real village caches
  const allocated = [];
  class StressOffscreenCanvas {
    constructor(w, h) {
      this.width = w;
      this.height = h;
      this._ctx = createSpyCtx();
      allocated.push(this);
    }
    getContext(type) {
      return type === '2d' ? this._ctx : null;
    }
  }

  const prevOC = globalThis.OffscreenCanvas;
  globalThis.OffscreenCanvas = StressOffscreenCanvas;
  clearVillageCaches();
  try {
    const fx = createFxController(99);
    const ctx = createSpyCtx();
    for (let waveCycle = 1; waveCycle <= 24; waveCycle++) {
      const houses = [];
      const chimneys = [];
      for (let i = 0; i < 6; i++) {
        const x = i * 260;
        const w = 220;
        const eaveY = 460;
        const peakY = 340;
        houses.push({
          id: `w${waveCycle}_h${i}`,
          x, w, eaveY, peakY, baseY: 660,
          style: i % 2 === 0 ? 'chalet' : 'bellhouse',
          wallStyle: i % 2 === 0 ? 'plank' : 'stone',
          tone: i % 3,
          houseNumber: `${waveCycle}${i}`,
          hasFairyLights: true,
          icicles: [],
          windows: [{ x: x + 36, y: eaveY + 40, w: 30, h: 40, lit: true }],
        });
        chimneys.push({
          id: waveCycle * 100 + i,
          cx: x + w * 0.65,
          baseY: peakY + 32,
          topY: peakY - 18,
          openW: 38,
          w: 48,
          type: 'STANDARD',
          resolved: false,
          lidBroken: false,
        });
      }
      drawVillage(ctx, {
        mode: 'PLAYING',
        viewW: 1600,
        viewH: 720,
        dpr: 1.5,
        isMobile: false,
        feverActive: false,
        waveCycle,
        elapsedSec: waveCycle,
        titleTime: 0,
        dawnProgress: 0.1,
        windAccel: 0,
        windDir: 1,
        scrollSpeed: 100,
        camX: 0,
        houses,
        chimneys,
        gifts: [],
        debris: [],
      }, 0, null, fx);

      const st = getVillageCacheStats();
      assert.equal(st.houseBody.maxBytes, 10 * MB);
      assert.equal(st.roof.maxBytes, 10 * MB);
      assert.equal(st.chimney.maxBytes, 6 * MB);
      assert.ok(st.houseBody.bytes <= 10 * MB);
      assert.ok(st.roof.bytes <= 10 * MB);
      assert.ok(st.chimney.bytes <= 6 * MB);
      assert.ok(st.houseBody.bytes + st.roof.bytes + st.chimney.bytes <= 26 * MB);
    }

    const finalStats = getVillageCacheStats();
    assert.ok(finalStats.houseBody.evictions > 0, 'Expected houseBody evictions under high waveCycle');
    const zeroedCount = allocated.filter((c) => c.width === 0 && c.height === 0).length;
    assert.ok(zeroedCount > 0, 'Expected evicted offscreen canvases to have width/height zeroed');
  } finally {
    if (prevOC !== undefined) globalThis.OffscreenCanvas = prevOC;
    else delete globalThis.OffscreenCanvas;
    clearVillageCaches();
  }
});
