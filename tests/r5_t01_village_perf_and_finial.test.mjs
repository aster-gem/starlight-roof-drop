import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  HOUSE_BODY_CACHE_MAX_BYTES,
  ROOF_CACHE_MAX_BYTES,
  CHIMNEY_CACHE_MAX_BYTES,
  VILLAGE_CACHE_TOTAL_MAX_BYTES,
  clearVillageCaches,
  drawSnowbank,
  drawLanterns,
  drawVillage,
} from '../src/render/village.js';
import { PALETTE } from '../src/core.js';

function createRecordingCtx() {
  const arcs = [];
  const fills = [];
  const strokes = [];
  const alphaSamples = [];
  let linearGradCount = 0;
  let radialGradCount = 0;
  let saveCount = 0;
  let restoreCount = 0;
  let lineToMoves = [];
  const noop = () => {};
  const ctx = new Proxy({
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    shadowBlur: 0,
    createLinearGradient() { linearGradCount++; return { addColorStop: noop }; },
    createRadialGradient() { radialGradCount++; return { addColorStop: noop }; },
    createPattern: () => ({}),
    measureText: (t) => ({ width: String(t || '').length * 8 }),
    getLineDash: () => [],
    setLineDash: noop,
    save() { saveCount++; },
    restore() { restoreCount++; },
    beginPath: noop,
    closePath: noop,
    moveTo(x, y) { lineToMoves.push({ op: 'M', x, y }); },
    lineTo(x, y) { lineToMoves.push({ op: 'L', x, y }); },
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    arc(x, y, r) {
      arcs.push({ x, y, r, fillStyle: ctx.fillStyle, alpha: ctx.globalAlpha });
    },
    arcTo: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    fillRect() { alphaSamples.push({ op: 'fillRect', fillStyle: ctx.fillStyle, alpha: ctx.globalAlpha }); },
    strokeRect: noop,
    clearRect: noop,
    fill() {
      fills.push(ctx.fillStyle);
      alphaSamples.push({ op: 'fill', fillStyle: ctx.fillStyle, alpha: ctx.globalAlpha });
    },
    stroke() { strokes.push(ctx.strokeStyle); },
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
    getStats: () => ({
      arcs,
      fills,
      strokes,
      alphaSamples,
      linearGradCount,
      radialGradCount,
      saveCount,
      restoreCount,
      lineToMoves,
    }),
  };
}

test('R5-T01: drawSnowbank reuses 3 full-width linear gradients and clears on resize/clearVillageCaches', () => {
  clearVillageCaches();
  const rec = createRecordingCtx();
  const vpA = { viewW: 1280, worldBottomY: 720 };

  drawSnowbank(rec.ctx, vpA);
  assert.equal(rec.getStats().linearGradCount, 3, 'First frame creates exactly 3 snowbank gradients');

  drawSnowbank(rec.ctx, vpA);
  drawSnowbank(rec.ctx, vpA);
  assert.equal(rec.getStats().linearGradCount, 3, 'Repeated frames must reuse all 3 snowbank gradients');

  drawSnowbank(rec.ctx, { viewW: 390, worldBottomY: 844 });
  assert.equal(rec.getStats().linearGradCount, 6, 'Viewport dimension change refreshes snowbank gradients');

  clearVillageCaches();
  drawSnowbank(rec.ctx, { viewW: 390, worldBottomY: 844 });
  assert.equal(rec.getStats().linearGradCount, 9, 'clearVillageCaches invalidates cached snowbank gradients');
});

test('R5-T01: drawLanterns uses glow_atlas with source-over and zero per-frame createRadialGradient', () => {
  const rec = createRecordingCtx();
  drawLanterns(rec.ctx, {
    mode: 'PLAYING',
    viewW: 800,
    lanterns: [
      { x: 200, y: 180, type: 'STARLIGHT_LANTERN', phase: 0, ringTimer: 0.2, radius: 20, hit: false, shattered: false },
      { x: 420, y: 220, type: 'WISHING_BELL', phase: 1.1, ringTimer: 0.4, radius: 20, hit: false, shattered: false },
    ],
  }, 0, 1.5, null);

  const st = rec.getStats();
  assert.equal(st.radialGradCount, 0, 'drawLanterns must not allocate per-frame radial gradients');
  assert.equal(st.saveCount, st.restoreCount, 'save/restore must stay balanced');
});

test('R5-T01: star finial elevated with #2F3658 stroke and #FFF6D6 r=1.0 core; fairy cores twinkle in [0.82, 1.0]', () => {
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
      style: i % 4 === 3 ? 'bellhouse' : (i % 4 === 0 ? 'chalet' : 'dormer'),
      wallStyle: 'plank',
      tone: i % 3,
      atticLit: true,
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
    elapsedSec: 1.25,
    titleTime: 0,
    camX: 0,
    houses,
    chimneys: [],
  }, 0, null, { isReducedMotion: () => false });

  const st = rec.getStats();
  assert.ok(st.fills.includes(PALETTE.starGold), 'Finial uses PALETTE.starGold');
  assert.ok(st.strokes.includes('#2F3658'), 'Finial uses deep indigo #2F3658 stroke');

  const finialCores = st.arcs.filter((a) => a.r === 1.0 && a.fillStyle === '#FFF6D6');
  assert.ok(finialCores.length >= 1, 'Expected at least 1 finial #FFF6D6 core highlight');

  const fairyCores = st.arcs.filter((a) => a.r === 1.0 && a.fillStyle === '#FFF7DC');
  assert.equal(fairyCores.length, 12 * 5, 'Fairy-light #FFF7DC r=1.0 count must stay 1:1');
  for (const c of fairyCores) {
    assert.ok(c.alpha >= 0.82 - 1e-6 && c.alpha <= 1.0 + 1e-6, `Fairy core alpha ${c.alpha} out of [0.82, 1.0]`);
  }

  const atticGlows = st.alphaSamples.filter((s) => s.fillStyle === '#FFE082' && s.alpha > 0 && s.alpha < 0.5);
  assert.ok(atticGlows.length >= 1, 'Expected lit attic breathing overlays when reducedMotion is false');
  for (const g of atticGlows) {
    assert.ok(g.alpha >= 0 && g.alpha <= 0.14 + 1e-6, `Attic breath alpha ${g.alpha} exceeds 0.14`);
  }
  assert.equal(st.saveCount, st.restoreCount, 'save/restore must stay balanced');

  // Reduced motion disables breathing overlay and freezes fairy-light twinkle to 1.0
  const recReduced = createRecordingCtx();
  drawVillage(recReduced.ctx, {
    mode: 'PLAYING',
    viewW: 2600,
    viewH: 720,
    dpr: 1,
    isMobile: false,
    feverActive: false,
    waveCycle: 0,
    elapsedSec: 1.25,
    titleTime: 0,
    camX: 0,
    houses,
    chimneys: [],
  }, 0, null, { isReducedMotion: () => true });

  const sr = recReduced.getStats();
  const reducedFairyCores = sr.arcs.filter((a) => a.r === 1.0 && a.fillStyle === '#FFF7DC');
  assert.ok(reducedFairyCores.every((c) => c.alpha === 1.0), 'Reduced motion freezes fairy-light core alpha at 1.0');
  const reducedAtticGlows = sr.alphaSamples.filter((s) => s.fillStyle === '#FFE082' && s.alpha > 0 && s.alpha < 0.5);
  assert.equal(reducedAtticGlows.length, 0, 'Reduced motion disables attic breathing overlay');
});

test('R5-T01: source guards — no new offscreen canvas caches, glow_atlas wired with source-over, 26MB LRU intact', () => {
  const MB = 1024 * 1024;
  assert.equal(HOUSE_BODY_CACHE_MAX_BYTES, 10 * MB);
  assert.equal(ROOF_CACHE_MAX_BYTES, 10 * MB);
  assert.equal(CHIMNEY_CACHE_MAX_BYTES, 6 * MB);
  assert.equal(VILLAGE_CACHE_TOTAL_MAX_BYTES, 26 * MB);

  const src = fs.readFileSync('src/render/village.js', 'utf8');
  assert.match(src, /import\s+\{\s*drawGlowSprite\s*\}\s+from\s+'\.\/textures\/glow_atlas\.js'/);
  assert.match(src, /compositeOperation:\s*'source-over'/);
  assert.match(src, /const tipY = peakY - size - 9\.5;/);
  assert.match(src, /peakX - 0\.9/);
  assert.match(src, /peakX \+ 0\.9/);
  assert.doesNotMatch(src, /shadowBlur\s*=\s*[1-9]/);
  assert.doesNotMatch(src, /globalCompositeOperation\s*=\s*['"]soft-light['"]/);
  assert.equal((src.match(/new OffscreenCanvas\(/g) || []).length, 1, 'Must not add any new offscreen canvas caches');
});
