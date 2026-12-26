/**
 * tests/r4_t03_chimney_slim.test.mjs — R4-T03 unit tests
 * Verifies visual slimming of roof_chimney_painter.js without touching physical specs:
 *  - Tightened computeVisualShaftWidths() within R3-T10 floors
 *  - Slimmed WIDE & STANDARD crowns and snow lips
 *  - Fine 4-column bricks with brickW >= 12px and courseH in [13, 14]
 *  - Enhanced right-side cylindrical shade wash & left vertical lit rim
 *  - Zero shadowBlur, zero soft-light, balanced save/restore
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
} from '../src/render/buildings/roof_chimney_painter.js';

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
  const gradStops = [];
  const fillRects = [];
  const roundRects = [];
  const nonFinite = [];
  const noop = () => {};

  const checkNums = (name, args) => {
    for (const v of args) {
      if (typeof v === 'number' && !Number.isFinite(v)) {
        nonFinite.push(`${name}(${v})`);
      }
    }
  };

  return {
    gradStops,
    fillRects,
    roundRects,
    nonFinite,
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
    beginPath: noop,
    closePath: noop,
    moveTo(...a) { checkNums('moveTo', a); },
    lineTo(...a) { checkNums('lineTo', a); },
    quadraticCurveTo(...a) { checkNums('quadraticCurveTo', a); },
    arc(...a) { checkNums('arc', a); },
    ellipse(...a) { checkNums('ellipse', a); },
    roundRect(...a) {
      checkNums('roundRect', a);
      roundRects.push({ args: a, fillStyle, strokeStyle });
    },
    clip: noop,
    fill: noop,
    stroke: noop,
    fillRect(...a) {
      checkNums('fillRect', a);
      fillRects.push({ args: a, fillStyle, globalAlpha });
    },
    strokeRect(...a) { checkNums('strokeRect', a); },
    createLinearGradient() {
      const stops = [];
      gradStops.push(stops);
      return {
        addColorStop(offset, color) { stops.push({ offset, color }); },
      };
    },
    createRadialGradient() {
      return { addColorStop: noop };
    },
  };
}

test('R4-T03: tightened computeVisualShaftWidths() stays slimmer while respecting R3-T10 lower bounds', () => {
  const stdOpenW = CHIMNEY_SPECS.STANDARD.openW;
  const std = { type: 'STANDARD', openW: stdOpenW, outerW: CHIMNEY_SPECS.STANDARD.outerW };
  const twStd = computeVisualShaftWidths(std);

  assert.ok(twStd.topW >= stdOpenW * 0.88, `STANDARD topW ${twStd.topW} < openW*0.88`);
  assert.ok(twStd.botW >= stdOpenW * 0.84, `STANDARD botW ${twStd.botW} < openW*0.84`);
  assert.ok(twStd.topW < (stdOpenW + 10) * 0.94, 'STANDARD topW should be slimmer than R3 baseline');
  assert.ok(twStd.botW < (stdOpenW + 10) * 0.88, 'STANDARD botW should be slimmer than R3 baseline');
  assert.ok(twStd.topW > twStd.botW, 'STANDARD shaft should show clear downward taper');
  assert.ok(Math.abs(twStd.topW - stdOpenW * 0.92) < 1e-6);
  assert.ok(Math.abs(twStd.botW - stdOpenW * 0.85) < 1e-6);

  const wideOpenW = CHIMNEY_SPECS.WIDE.openW;
  const wide = { type: 'WIDE', openW: wideOpenW, outerW: CHIMNEY_SPECS.WIDE.outerW };
  const twWide = computeVisualShaftWidths(wide);

  assert.ok(twWide.topW >= 86 && twWide.botW >= 86, 'WIDE visual shaft must remain >= 86px');
  assert.ok(twWide.topW >= wideOpenW * 0.88);
  assert.ok(twWide.botW >= wideOpenW * 0.84);
  assert.ok(twWide.topW < (wideOpenW + 10) * 0.94, 'WIDE topW should be slimmer than R3 baseline');
  assert.ok(twWide.botW < (wideOpenW + 10) * 0.88, 'WIDE botW should be slimmer than R3 baseline');

  // Physical specs remain completely untouched
  assert.equal(std.openW, CHIMNEY_SPECS.STANDARD.openW);
  assert.equal(wide.openW, CHIMNEY_SPECS.WIDE.openW);
});

test('R4-T03: fine 4-column bricks (>=12px), courseH 13-14px, slimmed crowns/snow lips, enhanced cylindrical lighting', () => {
  const src = fs.readFileSync(SRC_PATH, 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');

  // Hard rendering bans
  assert.equal(/shadowBlur/.test(code), false, 'zero shadowBlur allowed');
  assert.equal(/soft-light/.test(code), false, 'zero soft-light allowed');

  // Brick sizing rules
  const courseMatch = code.match(/const courseH\s*=\s*([0-9.]+);/);
  assert.ok(courseMatch, 'courseH constant must exist');
  const courseH = Number(courseMatch[1]);
  assert.ok(courseH >= 13 && courseH <= 14, `Expected courseH in [13, 14], got ${courseH}`);

  const brickMatch = code.match(/const brickW\s*=\s*Math\.max\((\d+),\s*Math\.round\(\(shaftRight - shaftLeft\)\s*\/\s*4\)\);/);
  assert.ok(brickMatch, 'brickW must use 4-column division with Math.max floor');
  assert.ok(Number(brickMatch[1]) >= 12, `brickW floor ${brickMatch[1]} must be >= 12px`);

  // Enhanced cylindrical shade wash & left lit rim
  assert.ok(code.includes("rgba(8, 10, 20, 0.42)"), 'right-side shade wash must be deepened to 0.42');
  assert.ok(code.includes("ctx.globalAlpha = 0.36;"), 'left vertical lit rim alpha must be boosted to 0.36');
  assert.ok(code.includes("ctx.fillRect(shaftLeft + 2.0, shaftTop + 2, 2.8, seatY - shaftTop);"), 'left vertical lit rim width must be 2.8px');

  // Slimmed WIDE & STANDARD crowns / snow lips verified via spy context
  const house = { id: 12, style: 'cottage', x: 100, w: 180, peakY: 465, eaveY: 560, baseY: 700 };

  const wideCtx = makeSpyCtx();
  const wideRes = drawGouacheChimney(
    wideCtx,
    {
      id: 31,
      cx: 190,
      topY: 445,
      baseY: 550,
      openW: CHIMNEY_SPECS.WIDE.openW,
      outerW: CHIMNEY_SPECS.WIDE.outerW,
      type: 'WIDE',
      resolved: false,
    },
    0,
    { viewW: 1280, isMobile: false },
    null,
    null,
    house,
  );
  assert.equal(wideRes.ok, true);
  assert.equal(wideCtx.depth, 0);
  assert.equal(wideCtx.maxShadowBlur, 0);
  assert.deepEqual(wideCtx.nonFinite, []);
  assert.ok(
    wideCtx.roundRects.some((r) => r.args[2] === CHIMNEY_SPECS.WIDE.outerW && r.args[3] === 10),
    'WIDE crown height should be slimmed to 10px',
  );
  assert.ok(
    wideCtx.roundRects.some((r) => r.args[2] === CHIMNEY_SPECS.WIDE.outerW + 3 && r.args[3] === 6),
    'WIDE snow lip should be trimmed to outerW+3 x 6px',
  );

  const stdCtx = makeSpyCtx();
  const stdRes = drawGouacheChimney(
    stdCtx,
    {
      id: 32,
      cx: 190,
      topY: 445,
      baseY: 550,
      openW: CHIMNEY_SPECS.STANDARD.openW,
      outerW: CHIMNEY_SPECS.STANDARD.outerW,
      type: 'STANDARD',
      resolved: false,
      glowTimer: 0,
    },
    0,
    { viewW: 1280, isMobile: false },
    null,
    null,
    house,
  );
  assert.equal(stdRes.ok, true);
  assert.equal(stdCtx.depth, 0);
  assert.equal(stdCtx.maxShadowBlur, 0);
  assert.deepEqual(stdCtx.nonFinite, []);
  assert.ok(
    stdCtx.roundRects.some((r) => r.args[2] === CHIMNEY_SPECS.STANDARD.outerW && r.args[3] === 9.5),
    'STANDARD crown height should be slimmed to 9.5px',
  );
  assert.ok(
    stdCtx.roundRects.some((r) => r.args[2] === CHIMNEY_SPECS.STANDARD.outerW + 3 && r.args[3] === 5.5),
    'STANDARD snow lip should be trimmed to outerW+3 x 5.5px',
  );
});
