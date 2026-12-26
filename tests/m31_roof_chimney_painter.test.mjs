import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  MIN_DESKTOP_LINE_W,
  MIN_MOBILE_LINE_W,
  MIN_OPENING_VISIBILITY,
  computeChimneyAnchor,
  drawGouacheChimney,
  drawGouacheRoof,
  findSupportingHouse,
  getRoofSlopeY,
} from '../src/render/buildings/roof_chimney_painter.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

function createAuditCtx() {
  let depth = 0;
  let maxShadowBlur = 0;
  let minLineWidth = Infinity;
  const nonFinite = [];
  const subPixelStrokes = [];
  let lineWidth = 1.5;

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
    get minLineWidth() { return minLineWidth; },
    get nonFinite() { return nonFinite; },
    get subPixelStrokes() { return subPixelStrokes; },
    get shadowBlur() { return 0; },
    set shadowBlur(v) {
      if (v > maxShadowBlur) maxShadowBlur = v;
    },
    get lineWidth() { return lineWidth; },
    set lineWidth(v) {
      lineWidth = v;
      if (typeof v === 'number' && Number.isFinite(v) && v > 0) {
        if (v < minLineWidth) minLineWidth = v;
      }
    },
    fillStyle: '#000',
    strokeStyle: '#000',
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    save() { depth += 1; },
    restore() { depth -= 1; },
    beginPath: noop,
    closePath: noop,
    moveTo(...a) { checkNums('moveTo', a); },
    lineTo(...a) { checkNums('lineTo', a); },
    arc(...a) { checkNums('arc', a); },
    ellipse(...a) { checkNums('ellipse', a); },
    roundRect(...a) { checkNums('roundRect', a); },
    quadraticCurveTo(...a) { checkNums('quadraticCurveTo', a); },
    clip: noop,
    fill: noop,
    stroke() {
      if (lineWidth < 1.0) subPixelStrokes.push(lineWidth);
    },
    fillRect(...a) { checkNums('fillRect', a); },
    strokeRect(...a) {
      checkNums('strokeRect', a);
      if (lineWidth < 1.0) subPixelStrokes.push(lineWidth);
    },
    createLinearGradient: grad,
    createRadialGradient: grad,
  };
}

test('M31 roof_chimney_painter: zero errors, zero shadowBlur, zero NaN/Infinity, balanced save/restore, no <1px strokes', () => {
  const styles = ['chalet', 'cottage', 'dormer', 'bellhouse'];
  const chimneyTypes = ['STANDARD', 'WIDE', 'GOLDEN_WISH', 'ICE_SEALED', 'CLOSED_LID'];

  for (const isMobile of [false, true]) {
    const ctx = createAuditCtx();
    const state = {
      viewW: isMobile ? 390 : 1280,
      isMobile,
      feverActive: false,
      elapsedSec: 2.4,
      titleTime: 0,
      inputState: { holding: false, forgeReady: false, holdTime: 0 },
    };

    const houses = styles.map((style, i) => ({
      id: 4500 + i,
      x: 40 + i * 220,
      w: 180,
      eaveY: 560,
      peakY: style === 'cottage' ? 515 : 465,
      baseY: 720,
      style,
    }));

    for (const h of houses) {
      const rr = drawGouacheRoof(ctx, h, 0, { isMobile, snowcapBonus: 1.5, bevelOffset: 0.8 });
      assert.equal(rr.ok, true);
      const expectedMin = isMobile ? MIN_MOBILE_LINE_W : MIN_DESKTOP_LINE_W;
      assert.ok(rr.outlineWidth >= expectedMin, `Expected outline >= ${expectedMin}, got ${rr.outlineWidth}`);
    }

    for (let i = 0; i < chimneyTypes.length; i++) {
      const house = houses[i % houses.length];
      const ch = {
        id: 700 + i,
        cx: house.x + (i % 2 === 0 ? 48 : house.w - 48),
        topY: house.peakY - 22,
        baseY: house.eaveY + 12,
        openW: chimneyTypes[i] === 'WIDE' ? 62 : 48,
        outerW: chimneyTypes[i] === 'WIDE' ? 78 : 64,
        type: chimneyTypes[i],
        resolved: false,
        lidBroken: false,
        bounceTimer: 0,
        glowTimer: i === 0 ? 0.4 : 0,
        goldenChainTimer: i === 2 ? 2.5 : 0,
        urgencyPhase: 1.2,
      };
      const cr = drawGouacheChimney(
        ctx,
        ch,
        0,
        state,
        { hitChimneyId: ch.id, isPerfectZone: i === 2 },
        null,
        house,
      );
      assert.equal(cr.ok, true);
      assert.ok(cr.openingVisibility >= MIN_OPENING_VISIBILITY);
      if (!cr.skipped) assert.equal(cr.seatedOnRoof, true);
    }

    assert.equal(ctx.depth, 0, `Unbalanced save/restore depth: ${ctx.depth}`);
    assert.equal(ctx.maxShadowBlur, 0, `Unexpected shadowBlur: ${ctx.maxShadowBlur}`);
    assert.deepEqual(ctx.nonFinite, [], `Non-finite coordinates: ${ctx.nonFinite.slice(0, 5)}`);
    assert.deepEqual(ctx.subPixelStrokes, [], `Sub-pixel <1.0px strokes found: ${ctx.subPixelStrokes.slice(0, 5)}`);
  }

  const src = fs.readFileSync(path.join(ROOT, 'src/render/buildings/roof_chimney_painter.js'), 'utf8');
  assert.equal((src.match(/shadowBlur/g) || []).length, 0, 'Zero shadowBlur allowed in roof_chimney_painter.js');
});

test('M31 roof_chimney_painter: anchor seats chimney cleanly on chalet slope above eave with >=85% opening visibility', () => {
  const chalet = { id: 1, style: 'chalet', x: 200, w: 180, peakY: 440, eaveY: 560, baseY: 700 };
  const chimney = { id: 11, cx: 245, topY: 424, baseY: 575, openW: 48, outerW: 64 };

  const found = findSupportingHouse([chalet], chimney);
  assert.equal(found, chalet);

  const slopeY = getRoofSlopeY(chalet, chimney.cx);
  assert.ok(Number.isFinite(slopeY) && slopeY > chalet.peakY && slopeY < chalet.eaveY + 12);

  const anchor = computeChimneyAnchor(chalet, chimney);
  assert.equal(anchor.seatedOnRoof, true);
  assert.ok(anchor.openingVisibility >= 0.85, `Opening visibility ${anchor.openingVisibility} < 0.85`);
  assert.ok(anchor.seatY <= chalet.eaveY + 2, `Chimney seatY ${anchor.seatY} must stay above eave line`);
  assert.ok(anchor.rightSlopeY < anchor.leftSlopeY, 'Left-side chalet chimney should slant right-up matching slope');
});
