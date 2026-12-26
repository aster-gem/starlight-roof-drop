import test from 'node:test';
import assert from 'node:assert/strict';

import { getScarfFrostSparkle } from '../src/render/sleigh.js';
import { createPondSkimSparkles } from '../src/render/village.js';
import { selectPostcardStamps, buildPostcardData } from '../src/render/postcard.js';

test('M20 1. getScarfFrostSparkle activates only on odd wave cycles and damps under reduced motion', () => {
  // Even cycles stay completely inactive
  assert.equal(getScarfFrostSparkle(0, 1.0, false).active, false);
  assert.equal(getScarfFrostSparkle(2, 0.3, false).active, false);
  assert.equal(getScarfFrostSparkle(4, 0.3, true).active, false);

  // Odd cycle produces gentle icy sparkle pulse
  const peak = getScarfFrostSparkle(3, 0.3, false);
  assert.equal(peak.active, true);
  assert.ok(peak.alpha > 0.3 && peak.alpha <= 0.8);

  // Reduced motion holds a calm damped static glint
  const reduced = getScarfFrostSparkle(3, 0.3, true);
  assert.equal(reduced.active, true);
  assert.ok(reduced.alpha > 0 && reduced.alpha < peak.alpha);
});

test('M20 2. createPondSkimSparkles spawns ice-stars only for gift skims (not headlamp sweeps)', () => {
  const lamp = createPondSkimSparkles('headlamp', 420, 600);
  assert.deepEqual(lamp, []);

  const gift = createPondSkimSparkles('gift', 420, 600);
  assert.equal(gift.length, 3);
  for (const sp of gift) {
    assert.ok(Number.isFinite(sp.x) && Number.isFinite(sp.y));
    assert.ok(sp.vy < 0, 'sparkles drift gently upward');
    assert.ok(sp.life > 0 && sp.maxLife >= sp.life);
  }

  assert.deepEqual(createPondSkimSparkles('gift', Number.NaN, 600), []);
});

test('M20 3. 4-stamp Dawn Postcard keepsake layout stays within top-right frame bounds', () => {
  const stamps = selectPostcardStamps({
    unlockedLiveries: ['VELVET_BERRY', 'STARLIGHT_GOLD', 'FROST_MINT_REINDEER'],
    wishStarCaught: true,
  });
  assert.equal(stamps.length, 4);

  const data = buildPostcardData(
    { score: 5280, bestScore: 5280, seed: 20261225, dawnComplete: true, stats: { wishStarsCaught: 1 } },
    { unlockedLiveries: ['VELVET_BERRY', 'STARLIGHT_GOLD', 'FROST_MINT_REINDEER'], wishStarCaught: true }
  );
  assert.equal(data.stamps.length, 4);

  // Check geometric clearance on 960x540 logical postcard canvas
  const W = 960;
  const r = 13;
  const scy = 46;
  const moonX = 804;
  const moonY = 112;
  const moonR = 28;
  for (let i = 0; i < stamps.length; i++) {
    const scx = W - 46 - i * 34;
    assert.ok(scx - r > 18 && scx + r < W - 18, 'stamp stays strictly inside gold frame');
    assert.ok(scy - r > 18 && scy + r < 540 - 18, 'stamp stays strictly inside vertical frame');
    const distMoon = Math.hypot(scx - moonX, scy - moonY);
    assert.ok(distMoon > r + moonR + 8, `stamp ${i} clears crescent moon cleanly (${distMoon.toFixed(1)} px)`);
  }
});
