import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  computeValleyWidthPx,
  generateTownRhythmSequence,
  getTownRhythmGrammar,
} from '../src/world/generator/town_rhythm_grammar.js';
import {
  HEARTH_CHIMNEY_KIND,
  HEARTH_MIN_INTERVAL_SEC,
  computeHearthSafeDistPx,
  evaluateHearthSpacing,
  isHearthChimney,
} from '../src/world/hazards/hearth_chimney_rule.js';
import {
  HEARTH_MIN_OPENING_VISIBILITY,
  HEARTH_SMOKE_MAX_ALPHA,
  buildHearthAuraPlan,
  clampHearthSmokeAlpha,
  drawHearthChimneyAura,
} from '../src/render/buildings/hearth_chimney_aura.js';
import { enforcePacingSafetyGate } from '../src/world/generator/pacing_safety_gate.js';
import { ensureChimneyClearance } from '../src/render/village.js';
import { createRng } from '../src/core.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');

test('M31-1C-01: three towns produce distinct rhythm waveforms and exclude removed modes', () => {
  const scrollSpeed = 240;
  const cedar = generateTownRhythmSequence({ mapId: 'CEDAR_TOWN', seed: 101, scrollSpeed, segmentCount: 10 });
  const bay = generateTownRhythmSequence({ mapId: 'LIGHTHOUSE_BAY', seed: 101, scrollSpeed, segmentCount: 10 });
  const alpine = generateTownRhythmSequence({ mapId: 'ALPINE_VALLEY', seed: 101, scrollSpeed, segmentCount: 10 });

  assert.equal(cedar.length, 10);
  assert.equal(bay.length, 10);
  assert.equal(alpine.length, 10);

  const cedarSig = cedar.map((s) => s.pattern).join('|');
  const baySig = bay.map((s) => s.pattern).join('|');
  const alpineSig = alpine.map((s) => s.pattern).join('|');
  assert.notEqual(cedarSig, baySig);
  assert.notEqual(baySig, alpineSig);
  assert.notEqual(cedarSig, alpineSig);

  // Breather frequencies differ across the three towns.
  assert.notEqual(
    getTownRhythmGrammar('CEDAR_TOWN').breatherEvery,
    getTownRhythmGrammar('LIGHTHOUSE_BAY').breatherEvery,
  );
  assert.notEqual(
    getTownRhythmGrammar('LIGHTHOUSE_BAY').breatherEvery,
    getTownRhythmGrammar('ALPINE_VALLEY').breatherEvery,
  );

  // No removed express contract / co-op sync nodes.
  const allPatterns = `${cedarSig}|${baySig}|${alpineSig}`;
  assert.ok(!/CONTRACT|COOP_SYNC|MIDNIGHT_EXPRESS/i.test(allPatterns));
});

test('M31-1C-01: breather valley width scales linearly with scrollSpeed (error <= 1e-6) and is deterministic', () => {
  const speeds = [140, 220, 340];
  for (const speed of speeds) {
    const seqA = generateTownRhythmSequence({ mapId: 'LIGHTHOUSE_BAY', seed: 20261225, scrollSpeed: speed, segmentCount: 12 });
    const seqB = generateTownRhythmSequence({ mapId: 'LIGHTHOUSE_BAY', seed: 20261225, scrollSpeed: speed, segmentCount: 12 });
    assert.deepEqual(seqA, seqB, 'Same seed and speed must yield identical sequence');

    const breathers = seqA.filter((s) => s.role === 'BREATHER_VALLEY');
    assert.ok(breathers.length >= 2, 'Expected multiple breather valleys');
    for (const b of breathers) {
      const expectedPx = computeValleyWidthPx(b.durationSec, speed);
      assert.ok(Math.abs(b.widthPx - expectedPx) <= 1e-6);
      assert.ok(Math.abs(b.widthPx / speed - b.durationSec) <= 1e-6);
    }
  }
});

test('M31-1C-02: hearth safe spacing locks >= 2.0s across low/mid/high speeds and omits dormant/chain-smoke', () => {
  const speeds = [100, 180, 260, 420];
  for (const speed of speeds) {
    const safeDist = computeHearthSafeDistPx(speed);
    assert.ok(
      safeDist / speed + 1e-9 >= HEARTH_MIN_INTERVAL_SEC,
      `Expected safeDist/speed >= 2.0s at speed=${speed}, got ${safeDist / speed}`,
    );
    const tooClose = evaluateHearthSpacing(0, speed * 1.9, speed, 0);
    assert.equal(tooClose.allowed, false);
    const exactOk = evaluateHearthSpacing(0, speed * 2.0, speed, 0);
    assert.equal(exactOk.allowed, true);
  }

  assert.equal(isHearthChimney({ kind: HEARTH_CHIMNEY_KIND }), true);
  assert.equal(isHearthChimney({ type: 'hearth' }), true);
  assert.equal(isHearthChimney({ type: 'NORMAL' }), false);

  const ruleSource = fs.readFileSync(path.join(ROOT, 'src/world/hazards/hearth_chimney_rule.js'), 'utf8');
  assert.ok(!/dormant|休眠|chainSmoke|chain_smoke|串烟|doublePuff/i.test(ruleSource), 'No dormant or chain-smoke branches allowed');
});

test('M31-1C-03: warm-gold smoke aura caps alpha <= 0.16, honors BAL-02 clearance, and uses zero shadowBlur', () => {
  assert.equal(HEARTH_SMOKE_MAX_ALPHA, 0.16);
  assert.equal(clampHearthSmokeAlpha(0.5), 0.16);
  assert.equal(clampHearthSmokeAlpha(0.12), 0.12);
  assert.equal(clampHearthSmokeAlpha(-0.2), 0);

  const chalet = { style: 'chalet', x: 200, w: 180, peakY: 420 };
  const blockedChimney = { cx: 290, topY: 432, outerW: 88, openW: 48 };
  const plan = buildHearthAuraPlan(chalet, blockedChimney, 1.25, { baseAlpha: 0.9 });
  assert.equal(plan.cleared, false, 'Should report clearance correction was required');
  assert.ok(plan.topY <= chalet.peakY - 14, `Expected topY <= ${chalet.peakY - 14}, got ${plan.topY}`);
  assert.ok(plan.openingVisibility >= HEARTH_MIN_OPENING_VISIBILITY);
  assert.ok(plan.puffs.length >= 1);
  for (const puff of plan.puffs) {
    assert.ok(puff.alpha <= 0.16, `Expected puff alpha <= 0.16, got ${puff.alpha}`);
    assert.ok(puff.y < plan.topY, 'Smoke puffs must stay above chimney rim');
  }

  // Mock 2D context to verify save/restore pairing and alpha clamping during draw.
  let saveDepth = 0;
  let maxDrawnAlpha = 0;
  let drawCount = 0;
  const mockCtx = {
    globalAlpha: 1,
    strokeStyle: '',
    lineWidth: 0,
    save() { saveDepth += 1; },
    restore() { saveDepth -= 1; },
    drawImage() {
      drawCount += 1;
      maxDrawnAlpha = Math.max(maxDrawnAlpha, this.globalAlpha);
    },
    beginPath() {},
    moveTo() {},
    quadraticCurveTo() {},
    stroke() {
      maxDrawnAlpha = Math.max(maxDrawnAlpha, this.globalAlpha);
    },
  };
  drawHearthChimneyAura(mockCtx, chalet, blockedChimney, 100, 2.0, {
    baseAlpha: 0.85,
    smokeSprites: { gold: { mock: true } },
  });
  assert.equal(saveDepth, 0, 'ctx.save() and ctx.restore() must be balanced');
  assert.ok(drawCount >= 1);
  assert.ok(maxDrawnAlpha <= 0.16, `Expected max drawn alpha <= 0.16, got ${maxDrawnAlpha}`);

  const auraSource = fs.readFileSync(path.join(ROOT, 'src/render/buildings/hearth_chimney_aura.js'), 'utf8');
  assert.equal((auraSource.match(/shadowBlur/g) || []).length, 0, 'Strictly zero shadowBlur in hearth_chimney_aura.js');
});

test('M31-1C-04: pacing safety gate fixes violations explicitly without mutating inputs (100 seeds)', () => {
  const original = [
    { cx: 100, topY: 430, outerW: 88, kind: 'HEARTH', house: { style: 'chalet', x: 10, w: 180, peakY: 420 } },
    { cx: 220, topY: 435, outerW: 88, kind: 'HEARTH', house: { style: 'chalet', x: 130, w: 180, peakY: 420 } },
  ];
  const res = enforcePacingSafetyGate(original, { scrollSpeed: 200, hearthViolationMode: 'downgrade' });
  assert.equal(res.ok, false);
  assert.equal(res.hearthViolations, 1);
  assert.equal(res.clearanceAdjustments, 2);
  assert.equal(res.warningCount, 3);
  assert.equal(res.items[1].kind, 'NORMAL');
  // Original caller objects must remain unmutated.
  assert.equal(original[0].topY, 430);
  assert.equal(original[1].kind, 'HEARTH');

  // 100-seed fuzz verification across dynamic scroll speeds (both downgrade and push modes).
  const speeds = [140, 220, 320];
  for (let seed = 1; seed <= 100; seed++) {
    const rng = createRng(seed * 7919);
    const speed = speeds[seed % speeds.length];
    let x = 0;
    const raw = [];
    for (let j = 0; j < 8; j++) {
      x += rng.range(80, 520);
      raw.push({
        cx: x,
        topY: rng.range(410, 445),
        outerW: 88,
        kind: rng.next() < 0.7 ? 'HEARTH' : 'NORMAL',
        house: { style: 'chalet', x: x - 90, w: 180, peakY: 420 },
      });
    }

    const mode = seed % 2 === 0 ? 'push' : 'downgrade';
    const gated = enforcePacingSafetyGate(raw, { scrollSpeed: speed, hearthViolationMode: mode });

    // Re-check every output item satisfies BAL-02 and >= 2.0s hearth spacing.
    let prevHearthX = NaN;
    for (const item of gated.items) {
      const checkChimney = { cx: item.cx, topY: item.topY, outerW: item.outerW };
      assert.equal(ensureChimneyClearance(item.house, checkChimney), true);
      if (isHearthChimney(item)) {
        if (Number.isFinite(prevHearthX)) {
          assert.ok(
            (item.cx - prevHearthX) / speed + 1e-9 >= HEARTH_MIN_INTERVAL_SEC,
            `Seed ${seed} violated 2.0s hearth spacing in ${mode} mode`,
          );
        }
        prevHearthX = item.cx;
      }
    }
  }
});
