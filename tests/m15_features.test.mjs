import test from 'node:test';
import assert from 'node:assert/strict';

import {
  EMOTE_DUET_WINDOW_MS,
  checkEmoteDuet,
} from '../src/core.js';
import {
  createFxController,
  getMotionScale,
} from '../src/render/fx.js';
import { createAudioSynth } from '../src/audio.js';

test('M15 1. checkEmoteDuet matches replies within 3s window and rejects stale/invalid times', () => {
  assert.equal(EMOTE_DUET_WINDOW_MS, 3000);
  assert.equal(checkEmoteDuet(-Infinity, 1000), false);
  assert.equal(checkEmoteDuet(NaN, 1000), false);
  assert.equal(checkEmoteDuet(1000, 1000), true);
  assert.equal(checkEmoteDuet(1000, 3999), true);
  assert.equal(checkEmoteDuet(1000, 4000), true);
  assert.equal(checkEmoteDuet(1000, 4001), false);
  assert.equal(checkEmoteDuet(5000, 4000), false);
});

test('M15 2. getMotionScale dampens shake, flash, and squall streak density in reduced-motion mode', () => {
  const normal = getMotionScale(false);
  const reduced = getMotionScale(true);

  assert.equal(normal.shakeScale, 1.0);
  assert.equal(normal.flashScale, 1.0);
  assert.equal(normal.squallStep, 1);

  assert.ok(reduced.shakeScale > 0 && reduced.shakeScale < 0.5);
  assert.ok(reduced.flashScale > 0 && reduced.flashScale < 0.6);
  assert.ok(reduced.squallStep >= 2);

  const fx = createFxController(42);
  assert.equal(fx.isReducedMotion(), false);
  fx.setReducedMotion(true);
  assert.equal(fx.isReducedMotion(), true);
  assert.doesNotThrow(() => fx.triggerEmoteShimmer(300, 148, 'HEART'));
  assert.doesNotThrow(() => fx.triggerEmoteDuetFlourish(300, 148));
});

test('M15 3. audio handles EMOTE_DUET cleanly in headless Node and respects mute state', () => {
  const audio = createAudioSynth();
  assert.doesNotThrow(() => audio.handleEvents([{ type: 'EMOTE_DUET', emote: 'SPARK' }], { feverActive: false }));
  audio.setMuted(true);
  assert.doesNotThrow(() => audio.handleEvents([{ type: 'EMOTE_DUET', emote: 'NOTE' }], { feverActive: true }));
});
