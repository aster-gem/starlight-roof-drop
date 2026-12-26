import test from 'node:test';
import assert from 'node:assert/strict';

import {
  getFrozenPondX,
  shouldSkipCornerPine,
  checkPondSkim,
} from '../src/render/village.js';
import { selectPostcardStamps, buildPostcardData } from '../src/render/postcard.js';
import { createAudioSynth } from '../src/audio.js';

test('M19 1. shouldSkipCornerPine excludes foreground pine overlapping odd-cycle frozen pond', () => {
  const pondX = getFrozenPondX(1280, 0);
  assert.equal(shouldSkipCornerPine(pondX + 40, pondX, true), true);
  assert.equal(shouldSkipCornerPine(pondX - 120, pondX, true), true);
  assert.equal(shouldSkipCornerPine(pondX - 320, pondX, true), false);
  // Hidden pond (even cycle lighthouse) never hides corner pines
  assert.equal(shouldSkipCornerPine(pondX + 10, pondX, false), false);
});

test('M19 2. checkPondSkim triggers on gift or headlamp sweep with cooldown and safe audio cue', () => {
  // Hidden pond never triggers
  const hidden = checkPondSkim({
    pondX: 500,
    sleighScreenX: 442,
    nowSec: 10,
    lastSkimSec: -999,
    isPondVisible: false,
  });
  assert.equal(hidden.triggered, false);

  // Headlamp sweep triggers when pond is visible
  const headlamp = checkPondSkim({
    pondX: 500,
    sleighScreenX: 442, // +58 headlamp beam = 500
    nowSec: 10,
    lastSkimSec: -999,
    isPondVisible: true,
  });
  assert.equal(headlamp.triggered, true);
  assert.equal(headlamp.source, 'headlamp');

  // Cooldown suppresses immediate repeat
  const cooled = checkPondSkim({
    pondX: 500,
    sleighScreenX: 442,
    nowSec: 11.2,
    lastSkimSec: 10,
    cooldownSec: 2.6,
    isPondVisible: true,
  });
  assert.equal(cooled.triggered, false);

  // Low falling gift over pond triggers once cooldown expires
  const giftHit = checkPondSkim({
    pondX: 500,
    pondHalfW: 132,
    sleighScreenX: 100,
    gifts: [{ x: 640, y: 540, resolved: false }],
    camX: 100,
    nowSec: 14,
    lastSkimSec: 10,
    cooldownSec: 2.6,
    isPondVisible: true,
    groundY: 600,
  });
  assert.equal(giftHit.triggered, true);
  assert.equal(giftHit.source, 'gift');
  assert.equal(giftHit.hitX, 540);

  // Audio cue safe in headless Node and when muted
  const audio = createAudioSynth();
  assert.doesNotThrow(() => audio.handleEvents([{ type: 'POND_SKIM' }], { feverActive: false }));
  audio.setMuted(true);
  assert.doesNotThrow(() => audio.handleEvents([{ type: 'POND_SKIM' }], { feverActive: false }));
});

test('M19 3. selectPostcardStamps maps unlocked keepsakes and Wish Star cleanly', () => {
  const none = selectPostcardStamps({ unlockedLiveries: [], wishStarCaught: false });
  assert.deepEqual(none, []);

  const all = selectPostcardStamps({
    unlockedLiveries: ['CLASSIC_CRIMSON', 'VELVET_BERRY', 'STARLIGHT_GOLD', 'FROST_MINT_REINDEER'],
    wishStarCaught: true,
  });
  assert.deepEqual(
    all.map((s) => s.id),
    ['VELVET_BERRY', 'STARLIGHT_GOLD', 'FROST_MINT_REINDEER', 'WISH_STAR']
  );

  const data = buildPostcardData(
    { score: 1200, bestScore: 1500, seed: 20261225, stats: {} },
    { unlockedLiveries: ['VELVET_BERRY', 'STARLIGHT_GOLD'], wishStarCaught: true }
  );
  assert.equal(data.stamps.length, 3);
  assert.deepEqual(data.stamps.map((s) => s.glyph), ['♥', '✦', '★']);
});
