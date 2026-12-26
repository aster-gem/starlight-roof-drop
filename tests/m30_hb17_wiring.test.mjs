import test from 'node:test';
import assert from 'node:assert/strict';

import { drawVillage } from '../src/render/village.js';

function createMockCtx() {
  let depth = 0;
  let maxShadowBlur = 0;
  const nonFinite = [];
  const checkNums = (name, args) => {
    for (const v of args) {
      if (typeof v === 'number' && !Number.isFinite(v)) {
        nonFinite.push(`${name}(${v})`);
      }
    }
  };
  const noop = () => {};
  const grad = () => ({ addColorStop: noop });
  return {
    get depth() { return depth; },
    get maxShadowBlur() { return maxShadowBlur; },
    get nonFinite() { return nonFinite; },
    get shadowBlur() { return 0; },
    set shadowBlur(v) {
      if (v > maxShadowBlur) maxShadowBlur = v;
    },
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() { depth += 1; },
    restore() { depth -= 1; },
    translate(...a) { checkNums('translate', a); },
    rotate(...a) { checkNums('rotate', a); },
    scale(...a) { checkNums('scale', a); },
    setTransform: noop,
    beginPath: noop,
    closePath: noop,
    moveTo(...a) { checkNums('moveTo', a); },
    lineTo(...a) { checkNums('lineTo', a); },
    arc(...a) { checkNums('arc', a); },
    arcTo(...a) { checkNums('arcTo', a); },
    ellipse(...a) { checkNums('ellipse', a); },
    rect(...a) { checkNums('rect', a); },
    roundRect(...a) { checkNums('roundRect', a); },
    quadraticCurveTo(...a) { checkNums('quadraticCurveTo', a); },
    bezierCurveTo(...a) { checkNums('bezierCurveTo', a); },
    clip: noop,
    fill: noop,
    stroke: noop,
    fillRect(...a) { checkNums('fillRect', a); },
    strokeRect(...a) { checkNums('strokeRect', a); },
    clearRect: noop,
    fillText: noop,
    strokeText: noop,
    setLineDash: noop,
    drawImage: noop,
    createLinearGradient: grad,
    createRadialGradient: grad,
  };
}

test('M30 village.js HB-17 drawHouseBody wiring: zero errors, zero shadowBlur, zero NaN, balanced save/restore', () => {
  const styles = ['chalet', 'dormer', 'cottage', 'bellhouse'];
  const houses = styles.map((style, i) => ({
    id: 9000 + i,
    x: 80 + i * 240,
    w: 180,
    eaveY: 560,
    peakY: style === 'cottage' ? 515 : 490,
    baseY: 720,
    style,
    tone: i % 3,
    atticLit: true,
    hasFairyLights: true,
    icicles: [{ x: 110 + i * 240, len: 10 }, { x: 190 + i * 240, len: 12 }],
    windows: [
      { x: 112 + i * 240, y: 584, w: 22, h: 28, lit: true, arch: style === 'cottage', shutters: style === 'cottage' },
      { x: 186 + i * 240, y: 584, w: 22, h: 28, lit: true, arch: style === 'cottage', shutters: style === 'cottage' },
    ],
    towerX: 170 + i * 240,
    towerRise: 56,
    spirePeakY: 420,
    lanternSide: i % 2 === 0 ? 1 : -1,
  }));

  const chimneys = styles.map((_, i) => ({
    id: 100 + i,
    cx: 130 + i * 240,
    topY: 465,
    baseY: 565,
    openW: 48,
    outerW: 62,
    type: i === 0 ? 'GOLDEN_WISH' : 'STANDARD',
    resolved: false,
    bounceTimer: 0,
    urgencyPhase: 0,
  }));

  const state = {
    viewW: 1280,
    feverActive: false,
    waveCycle: 0,
    elapsedSec: 3.5,
    titleTime: 0,
    inputState: { holding: false, forgeReady: false, holdTime: 0 },
    houses,
    chimneys,
  };

  const ctx = createMockCtx();
  drawVillage(ctx, state, 0, null, null);

  assert.equal(ctx.depth, 0, `drawVillage left unbalanced save/restore depth: ${ctx.depth}`);
  assert.equal(ctx.maxShadowBlur, 0, `drawVillage used shadowBlur=${ctx.maxShadowBlur}`);
  assert.deepEqual(ctx.nonFinite, [], `drawVillage emitted non-finite coords: ${ctx.nonFinite.slice(0, 5)}`);
});
