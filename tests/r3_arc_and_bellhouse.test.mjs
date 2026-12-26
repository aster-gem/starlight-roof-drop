import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import { CONSTANTS, createInitialState, resetRunState } from '../src/core.js';
import {
  predictCameraArcPoints,
  getRoofTopYAt,
  validateGeneratorFairness,
} from '../src/world/index.js';
import { spawnNextChimney } from '../src/world/generator.js';

function makeState(seed = 20261226) {
  const s = createInitialState(seed, 'desktop', 1280);
  resetRunState(s, seed);
  s.mode = 'PLAYING';
  s.windAccel = 0;
  s.sleigh.vx = 0;
  s.sleigh.screenX = 320;
  s.camX = 100;
  s.sleigh.worldX = s.camX + s.sleigh.screenX;
  s.houses = [];
  s.chimneys = [];
  return s;
}

test('R3-T04: predictCameraArcPoints truncates at unresolved chimney mouth c.topY and preserves {x,y} shape', () => {
  const s = makeState();
  const cTopY = 390;
  s.chimneys.push({
    id: 1,
    type: 'STANDARD',
    cx: s.sleigh.worldX,
    topY: cTopY,
    openW: 52,
    outerW: 68,
    rimForgiveness: 8,
    resolved: false,
    lidBroken: false,
  });

  const pts = predictCameraArcPoints(s, 'STANDARD_RED', 1.5);
  assert.ok(Array.isArray(pts));
  assert.ok(pts.length >= 2);
  const last = pts[pts.length - 1];
  assert.equal(typeof last.x, 'number');
  assert.equal(typeof last.y, 'number');
  assert.deepEqual(Object.keys(last).sort(), ['x', 'y']);
  assert.ok(last.y <= cTopY + 1, `Expected endY ${last.y} <= ${cTopY + 1}`);
  assert.equal(pts.hitKind, 'CHIMNEY');
});

test('R3-T04: predictCameraArcPoints ignores resolved chimneys and truncates at roof surface via getRoofTopYAt', () => {
  const s = makeState();
  // Tall roof right underneath the sleigh
  s.houses.push({
    id: 10,
    x: s.sleigh.worldX - 100,
    w: 200,
    peakY: 360,
    eaveY: 460,
    style: 'chalet',
  });
  // Resolved chimney above roof should be ignored
  s.chimneys.push({
    id: 2,
    type: 'STANDARD',
    cx: s.sleigh.worldX,
    topY: 320,
    openW: 52,
    outerW: 68,
    rimForgiveness: 8,
    resolved: true,
    lidBroken: false,
  });

  const pts = predictCameraArcPoints(s, 'STANDARD_RED', 1.5);
  const last = pts[pts.length - 1];
  const surfaceY = getRoofTopYAt(s, s.camX + last.x);
  assert.ok(last.y <= surfaceY + 1, `Expected endY ${last.y} <= roof surface ${surfaceY + 1}`);
  assert.equal(pts.hitKind, 'ROOF');
});

test('R3-T04: default maxDuration 0.55 caps simulation steps <= 33', () => {
  const s = makeState();
  const pts = predictCameraArcPoints(s, 'STANDARD_RED');
  // 1 initial point + up to 33 steps
  assert.ok(pts.length - 1 <= 33, `Expected <= 33 steps, got ${pts.length - 1}`);
  assert.ok(pts.every((p) => Number.isFinite(p.x) && Number.isFinite(p.y)));
});

test('R3-T04: render/index.js removes hard-coded M27 CANDY_BOUNCE/PARACHUTE bezier curves and adds end halo ring', () => {
  const src = fs.readFileSync(path.resolve('src/render/index.js'), 'utf8');
  assert.equal(src.includes('quadraticCurveTo(px + 18, py + 115, px + 52, py + 188)'), false);
  assert.equal(src.includes('quadraticCurveTo(px + windShift * 0.45, py + 95, px + windShift, py + 185)'), false);
  // R8-W1-09: 3-state aiming reticle (normal / perfect / CLOSED_LID warning excluding HEAVY_GOLD)
  assert.ok(src.includes("const isChimneyHit = cameraArc.hitKind === 'CHIMNEY';"));
  assert.ok(src.includes("const ringColor = isBlockedLid ? '#FFB46B' : (isChimneyHit ? '#6BCFC4' : '#F3EDE2');"));
  assert.ok(src.includes("const coreColor = isPerfect ? '#FFE6A7' : ringColor;"));
  assert.ok(src.includes('isCharging ? 4.5 : 3.5'));
});

test('R3-T07: bellhouse width, 0.29w tower offset, 36px towerW, >=40px clearance, and >=0.85 mouth readability', () => {
  const s = makeState(20261225);
  s.elapsedSec = 55;
  let bellCount = 0;

  for (let i = 0; i < 400; i++) {
    const c = spawnNextChimney(s);
    const h = s.houses[s.houses.length - 1];
    if (h.style === 'bellhouse') {
      bellCount += 1;
      const minW = Math.max(c.outerW + 148, 232);
      assert.ok(h.w >= minW, `bellhouse width ${h.w} < ${minW} (outerW=${c.outerW})`);
      assert.equal(h.towerW, 36);
      assert.ok(h.towerX >= h.x + 30 && h.towerX <= h.x + h.w - 30);

      // Tower offset from house center matches 0.29w (when not clamped)
      const center = h.x + h.w * 0.5;
      const expectedDist = h.w * 0.29;
      const actualDist = Math.abs(h.towerX - center);
      assert.ok(Math.abs(actualDist - expectedDist) < 0.01 || h.towerX === h.x + 30 || h.towerX === h.x + h.w - 30);

      // Clearance between chimney outer edge and tower eave corner (towerW=36 -> half=18)
      const chimneyHalf = c.outerW * 0.5;
      const towerHalf = h.towerW * 0.5;
      const clearance = Math.abs(h.towerX - c.cx) - chimneyHalf - towerHalf;
      assert.ok(clearance >= 40, `bellhouse clearance ${clearance.toFixed(1)}px < 40px`);

      // Top clearance above ridge peak
      assert.ok(c.topY <= h.peakY - 14, `chimney topY ${c.topY} > peakY - 14 (${h.peakY - 14})`);

      // Chimney opening readability ratio >= 0.85
      const openLeft = c.cx - c.openW * 0.5;
      const openRight = c.cx + c.openW * 0.5;
      const towerLeft = h.towerX - towerHalf;
      const towerRight = h.towerX + towerHalf;
      const overlap = Math.max(0, Math.min(openRight, towerRight) - Math.max(openLeft, towerLeft));
      const readability = (c.openW - overlap) / c.openW;
      assert.ok(readability >= 0.85, `readability ${readability.toFixed(2)} < 0.85`);
    }
    if (s.chimneys.length > 16) s.chimneys.shift();
    if (s.houses.length > 16) s.houses.shift();
  }

  assert.ok(bellCount >= 20, `Expected sufficient bellhouse samples, got ${bellCount}`);
  const fairness = validateGeneratorFairness(20261225, 1000);
  assert.equal(fairness.pass, true);
});
