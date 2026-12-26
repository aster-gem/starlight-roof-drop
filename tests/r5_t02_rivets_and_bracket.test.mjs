/**
 * tests/r5_t02_rivets_and_bracket.test.mjs — R5-T02 unit tests
 * Covers:
 *  - CLOSED_LID two 3-layer rivets at domeBaseY - 1.4:
 *      seat ring r=2.6 (#232B3D normal / #6E4612 charging)
 *      body      r=2.0 (#E8C67A, strictly 2 arcs)
 *      highlight r=0.9 (#FFF3C4, offset -0.5, -0.5)
 *  - isTargeted lock-on roundRect + outer L-corner markers pre-stroked with
 *      rgba(18, 24, 40, 0.68) at lineWidth + 2.0
 *  - Zero shadowBlur, zero soft-light, zero strokeRect, balanced save/restore
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { drawGouacheChimney } from '../src/render/buildings/roof_chimney_painter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC_PATH = path.join(ROOT, 'src/render/buildings/roof_chimney_painter.js');

function makeSpyCtx() {
  let depth = 0;
  let fillStyle = '#000';
  let strokeStyle = '#000';
  let lineWidth = 1.5;
  let globalAlpha = 1;
  let maxShadowBlur = 0;
  let currentPathOps = [];
  const arcs = [];
  const strokes = [];
  const strokeRects = [];
  const noop = () => {};
  const grad = () => ({ addColorStop: noop });

  return {
    arcs,
    strokes,
    strokeRects,
    get depth() { return depth; },
    get maxShadowBlur() { return maxShadowBlur; },
    get shadowBlur() { return 0; },
    set shadowBlur(v) { if (v > maxShadowBlur) maxShadowBlur = v; },
    get fillStyle() { return fillStyle; },
    set fillStyle(v) { fillStyle = v; },
    get strokeStyle() { return strokeStyle; },
    set strokeStyle(v) { strokeStyle = v; },
    get lineWidth() { return lineWidth; },
    set lineWidth(v) { lineWidth = v; },
    get globalAlpha() { return globalAlpha; },
    set globalAlpha(v) { globalAlpha = v; },
    lineCap: 'butt',
    lineJoin: 'miter',
    save() { depth += 1; },
    restore() { depth -= 1; },
    beginPath() { currentPathOps = []; },
    closePath() { currentPathOps.push('closePath'); },
    moveTo(...a) { currentPathOps.push({ op: 'moveTo', args: a }); },
    lineTo(...a) { currentPathOps.push({ op: 'lineTo', args: a }); },
    quadraticCurveTo(...a) { currentPathOps.push({ op: 'quadraticCurveTo', args: a }); },
    arc(...a) {
      currentPathOps.push({ op: 'arc', args: a });
      arcs.push({ args: a, fillStyle });
    },
    ellipse(...a) { currentPathOps.push({ op: 'ellipse', args: a }); },
    roundRect(...a) { currentPathOps.push({ op: 'roundRect', args: a }); },
    clip: noop,
    fill: noop,
    stroke() {
      strokes.push({ strokeStyle, lineWidth, ops: [...currentPathOps] });
    },
    fillRect: noop,
    strokeRect(...a) { strokeRects.push(a); },
    createLinearGradient: grad,
    createRadialGradient: grad,
  };
}

const HOUSE = { id: 10, style: 'cottage', x: 100, w: 180, peakY: 465, eaveY: 560, baseY: 700 };

function makeClosedLid() {
  return {
    id: 21,
    cx: 190,
    topY: 445,
    baseY: 550,
    openW: 72,
    outerW: 88,
    rimForgiveness: 6,
    type: 'CLOSED_LID',
    lidBroken: false,
    resolved: false,
  };
}

test('R5-T02: CLOSED_LID renders 2 three-layer rivets at domeBaseY - 1.4', () => {
  const ch = makeClosedLid();
  const expectedY = ch.topY + 4 - 1.4;

  // Normal state
  const ctxNormal = makeSpyCtx();
  const resN = drawGouacheChimney(
    ctxNormal,
    ch,
    0,
    { viewW: 1280, isMobile: false, inputState: { holding: false, forgeReady: false, holdTime: 0 } },
    null,
    null,
    HOUSE,
  );
  assert.equal(resN.ok, true);
  assert.equal(ctxNormal.depth, 0);
  assert.equal(ctxNormal.maxShadowBlur, 0);
  assert.equal(ctxNormal.strokeRects.length, 0);

  const seatsN = ctxNormal.arcs.filter((a) => a.fillStyle === '#232B3D' && a.args[2] === 2.6);
  const bodiesN = ctxNormal.arcs.filter((a) => a.fillStyle === '#E8C67A' && a.args[2] === 2.0);
  const highlightsN = ctxNormal.arcs.filter((a) => a.fillStyle === '#FFF3C4' && a.args[2] === 0.9);
  const allGoldBodyN = ctxNormal.arcs.filter((a) => a.fillStyle === '#E8C67A');

  assert.equal(seatsN.length, 2, 'normal CLOSED_LID must have 2 #232B3D seat rings (r=2.6)');
  assert.equal(bodiesN.length, 2, 'normal CLOSED_LID must have 2 #E8C67A rivet bodies (r=2.0)');
  assert.equal(allGoldBodyN.length, 2, 'strict r3_t10 invariant: #E8C67A arc count === 2');
  assert.equal(highlightsN.length, 2, 'normal CLOSED_LID must have 2 #FFF3C4 highlights (r=0.9)');

  for (let i = 0; i < 2; i++) {
    assert.ok(Math.abs(seatsN[i].args[1] - expectedY) < 1e-6);
    assert.ok(Math.abs(bodiesN[i].args[1] - expectedY) < 1e-6);
    assert.ok(Math.abs(highlightsN[i].args[1] - (expectedY - 0.5)) < 1e-6);
    assert.ok(Math.abs(highlightsN[i].args[0] - (bodiesN[i].args[0] - 0.5)) < 1e-6);
  }

  // Verify layer ordering: seat -> body -> highlight
  const firstSeatIdx = ctxNormal.arcs.indexOf(seatsN[0]);
  const firstBodyIdx = ctxNormal.arcs.indexOf(bodiesN[0]);
  const firstHiIdx = ctxNormal.arcs.indexOf(highlightsN[0]);
  assert.ok(firstSeatIdx < firstBodyIdx && firstBodyIdx < firstHiIdx, 'rivet layer order must be seat -> body -> highlight');

  // Charging heavy state
  const ctxCharge = makeSpyCtx();
  drawGouacheChimney(
    ctxCharge,
    ch,
    0,
    { viewW: 1280, isMobile: false, inputState: { holding: true, forgeReady: true, holdTime: 0.9 } },
    null,
    null,
    HOUSE,
  );
  assert.equal(ctxCharge.depth, 0);
  const seatsC = ctxCharge.arcs.filter((a) => a.fillStyle === '#6E4612' && a.args[2] === 2.6);
  const bodiesC = ctxCharge.arcs.filter((a) => a.fillStyle === '#E8C67A');
  assert.equal(seatsC.length, 2, 'charging CLOSED_LID seat rings must switch to #6E4612');
  assert.equal(bodiesC.length, 2, 'charging CLOSED_LID must still preserve #E8C67A arc count === 2');
});

test('R5-T02: isTargeted lock-on bracket and outer L corners have +2.0px rgba(18, 24, 40, 0.68) backing', () => {
  const ch = {
    id: 42,
    cx: 190,
    topY: 445,
    baseY: 550,
    openW: 48,
    outerW: 62,
    rimForgiveness: 6,
    type: 'STANDARD',
    resolved: false,
  };

  // Normal targeted aim (bracketW = 3.2, cornerW = 2.6)
  const ctxStd = makeSpyCtx();
  drawGouacheChimney(
    ctxStd,
    ch,
    0,
    { viewW: 1280, isMobile: false },
    { hitChimneyId: ch.id, isPerfectZone: false },
    null,
    HOUSE,
  );
  assert.equal(ctxStd.depth, 0);
  const last4 = ctxStd.strokes.slice(-4);
  assert.equal(last4.length, 4, 'expected 2 backing + 2 bright strokes for bracket and L corners');
  assert.equal(last4[0].strokeStyle, 'rgba(18, 24, 40, 0.68)');
  assert.ok(Math.abs(last4[0].lineWidth - 5.2) < 1e-6);
  assert.ok(last4[0].ops.some((o) => o.op === 'roundRect'));
  assert.notEqual(last4[1].strokeStyle, 'rgba(18, 24, 40, 0.68)');
  assert.ok(Math.abs(last4[1].lineWidth - 3.2) < 1e-6);

  assert.equal(last4[2].strokeStyle, 'rgba(18, 24, 40, 0.68)');
  assert.ok(Math.abs(last4[2].lineWidth - 4.6) < 1e-6);
  assert.equal(last4[2].ops.filter((o) => o.op === 'moveTo').length, 2);
  assert.notEqual(last4[3].strokeStyle, 'rgba(18, 24, 40, 0.68)');
  assert.ok(Math.abs(last4[3].lineWidth - 2.6) < 1e-6);

  // Perfect aim (bracketW = 4.2 -> backing 6.2)
  const ctxPerfect = makeSpyCtx();
  drawGouacheChimney(
    ctxPerfect,
    ch,
    0,
    { viewW: 1280, isMobile: false },
    { hitChimneyId: ch.id, isPerfectZone: true },
    null,
    HOUSE,
  );
  const pLast4 = ctxPerfect.strokes.slice(-4);
  assert.equal(pLast4[0].strokeStyle, 'rgba(18, 24, 40, 0.68)');
  assert.ok(Math.abs(pLast4[0].lineWidth - 6.2) < 1e-6);
  assert.ok(Math.abs(pLast4[1].lineWidth - 4.2) < 1e-6);
});

test('R5-T02: source stays free of shadowBlur and soft-light', () => {
  const src = fs.readFileSync(SRC_PATH, 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
  assert.equal(/shadowBlur/.test(code), false, 'zero shadowBlur allowed');
  assert.equal(/soft-light/.test(code), false, 'zero soft-light allowed');
});
