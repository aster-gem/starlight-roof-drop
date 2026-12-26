/**
 * tests/r3_t10_chimney_painter.test.mjs — R3-T10 unit tests
 * Covers tapered visual shaft bounds, GOLDEN_WISH de-fortress crown + 13-14px mortar,
 * CLOSED_LID Nordic dome + 2 rivets + curved charge crack,
 * lightened hue-shifted ink (zero shadowBlur / soft-light), and cottage/dormer ridge batten.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { CHIMNEY_SPECS } from '../src/core.js';
import {
  computeVisualShaftWidths,
  drawGouacheChimney,
  drawGouacheRoof,
} from '../src/render/buildings/roof_chimney_painter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC_PATH = path.join(ROOT, 'src/render/buildings/roof_chimney_painter.js');

function makeSpyCtx() {
  let depth = 0;
  let fillStyle = '#000';
  let strokeStyle = '#000';
  let lineWidth = 1.5;
  const calls = [];
  const noop = () => {};
  const grad = () => ({ addColorStop: noop });
  return {
    calls,
    get depth() { return depth; },
    get fillStyle() { return fillStyle; },
    set fillStyle(v) { fillStyle = v; },
    get strokeStyle() { return strokeStyle; },
    set strokeStyle(v) { strokeStyle = v; },
    get lineWidth() { return lineWidth; },
    set lineWidth(v) { lineWidth = v; },
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    save() { depth++; },
    restore() { depth--; },
    beginPath: noop,
    closePath: noop,
    moveTo(...a) { calls.push({ fn: 'moveTo', args: a, strokeStyle, lineWidth }); },
    lineTo(...a) { calls.push({ fn: 'lineTo', args: a, strokeStyle, lineWidth }); },
    quadraticCurveTo(...a) { calls.push({ fn: 'quadraticCurveTo', args: a, fillStyle, strokeStyle, lineWidth }); },
    arc(...a) { calls.push({ fn: 'arc', args: a, fillStyle, strokeStyle, lineWidth }); },
    ellipse(...a) { calls.push({ fn: 'ellipse', args: a, strokeStyle, lineWidth }); },
    roundRect(...a) { calls.push({ fn: 'roundRect', args: a, fillStyle, strokeStyle, lineWidth }); },
    clip: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    strokeRect(...a) { calls.push({ fn: 'strokeRect', args: a, strokeStyle, lineWidth }); },
    createLinearGradient: grad,
    createRadialGradient: grad,
  };
}

test('R3-T10: tapered visual shaft respects r3-2 lower bounds without mutating physical specs', () => {
  const std = { type: 'STANDARD', openW: CHIMNEY_SPECS.STANDARD.openW, outerW: CHIMNEY_SPECS.STANDARD.outerW };
  const twStd = computeVisualShaftWidths(std);
  assert.ok(twStd.topW >= std.openW * 0.88, `STANDARD topW ${twStd.topW} < openW*0.88`);
  assert.ok(twStd.botW >= std.openW * 0.84, `STANDARD botW ${twStd.botW} < openW*0.84`);
  assert.ok(twStd.topW >= twStd.botW, 'shaft should taper lightly downward');
  assert.equal(std.openW, CHIMNEY_SPECS.STANDARD.openW);
  assert.equal(std.outerW, CHIMNEY_SPECS.STANDARD.outerW);

  const wide = { type: 'WIDE', openW: CHIMNEY_SPECS.WIDE.openW, outerW: CHIMNEY_SPECS.WIDE.outerW };
  const twWide = computeVisualShaftWidths(wide);
  assert.ok(twWide.topW >= 86 && twWide.botW >= 86, 'WIDE visual shaft must be >= 86px');
  assert.ok(twWide.topW >= wide.openW * 0.88);
  assert.ok(twWide.botW >= wide.openW * 0.84);

  const wideCompact = { type: 'WIDE', openW: 62, outerW: 78 };
  const twWideCompact = computeVisualShaftWidths(wideCompact);
  assert.ok(twWideCompact.topW >= 86 && twWideCompact.botW >= 86, 'WIDE floor 86px holds even for compact input');
});

test('R3-T10: GOLDEN_WISH uses single rounded brass rim & brick mortar courseH is 13-14px', () => {
  const src = fs.readFileSync(SRC_PATH, 'utf8');
  const courseMatch = src.match(/const courseH\s*=\s*([0-9.]+);/);
  assert.ok(courseMatch, 'courseH constant must exist');
  const courseH = Number(courseMatch[1]);
  assert.ok(courseH >= 13 && courseH <= 14, `Expected courseH in [13, 14], got ${courseH}`);

  const goldBranch = src.match(/if \(c\.type === 'GOLDEN_WISH'\) \{([\s\S]*?)\} else if \(c\.type === 'WIDE'\)/);
  assert.ok(goldBranch, 'GOLDEN_WISH branch must exist');
  const goldRoundRects = goldBranch[1].match(/ctx\.roundRect\(/g) || [];
  assert.equal(goldRoundRects.length, 1, 'GOLDEN_WISH crown must use 1 slim rounded brass rim, not 2 beams');
});

test('R3-T10: CLOSED_LID renders low Nordic quadratic dome with 2 rivets and zero pyramid strokeRect', () => {
  const house = { id: 10, style: 'cottage', x: 100, w: 180, peakY: 465, eaveY: 560, baseY: 700 };
  const ch = {
    id: 21,
    cx: 190,
    topY: 445,
    baseY: 550,
    openW: 72,
    outerW: 88,
    type: 'CLOSED_LID',
    lidBroken: false,
    resolved: false,
  };

  const ctxNormal = makeSpyCtx();
  const rNormal = drawGouacheChimney(
    ctxNormal,
    ch,
    0,
    { viewW: 1280, isMobile: false, inputState: { holding: false, forgeReady: false, holdTime: 0 } },
    null,
    null,
    house,
  );
  assert.equal(rNormal.ok, true);
  assert.equal(ctxNormal.depth, 0);
  const quadCalls = ctxNormal.calls.filter((c) => c.fn === 'quadraticCurveTo');
  assert.ok(quadCalls.length >= 2, 'CLOSED_LID must draw quadratic Bezier dome');
  const strokeRects = ctxNormal.calls.filter((c) => c.fn === 'strokeRect');
  assert.equal(strokeRects.length, 0, 'CLOSED_LID must not use angular strokeRect box');
  const rivets = ctxNormal.calls.filter((c) => c.fn === 'arc' && c.fillStyle === '#E8C67A');
  assert.equal(rivets.length, 2, 'CLOSED_LID must render 2 warm-gold rivets');

  const ctxCharge = makeSpyCtx();
  drawGouacheChimney(
    ctxCharge,
    ch,
    0,
    { viewW: 1280, isMobile: false, inputState: { holding: true, forgeReady: true, holdTime: 0.9 } },
    null,
    null,
    house,
  );
  assert.ok(
    ctxCharge.calls.some((c) => c.fn === 'lineTo' && c.strokeStyle === '#FFF3B0'),
    'CLOSED_LID must render crack hint along dome when charging heavy',
  );
});

test('R3-T10: hue-shifted lightened ink, reduced snow outline weight, cottage/dormer ridge batten, zero shadowBlur/soft-light', () => {
  const src = fs.readFileSync(SRC_PATH, 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

  assert.equal(/shadowBlur/.test(code), false, 'zero shadowBlur allowed');
  assert.equal(/soft-light/.test(code), false, 'zero soft-light allowed');
  assert.ok(code.includes("const INK_COLOR = '#2F3658';"), 'INK_COLOR must be lifted to #2F3658');
  assert.equal(code.includes('#1B2030'), false, 'dead-black snow outline #1B2030 must be removed');
  assert.equal(code.includes('#161217'), false, 'dead-black ink #161217 must be removed');
  assert.ok(code.includes('capW + inkW * 0.7'), 'snow cap outer outline must be slimmed to capW + inkW * 0.7');
  assert.ok(code.includes('rgba(30, 38, 72, 0.28)'), 'roof ridge AO must use rgba(30, 38, 72, 0.28)');

  const ctx = makeSpyCtx();
  for (const style of ['cottage', 'dormer']) {
    const res = drawGouacheRoof(
      ctx,
      { id: 3, style, x: 100, w: 180, peakY: 465, eaveY: 560 },
      0,
      { isMobile: false },
    );
    assert.equal(res.ok, true);
  }
  assert.equal(ctx.depth, 0);
  assert.ok(code.includes("house.style === 'cottage' || house.style === 'dormer'"), 'ridge batten branch must cover cottage & dormer');
});
