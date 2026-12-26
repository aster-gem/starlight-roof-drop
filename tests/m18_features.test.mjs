import test from 'node:test';
import assert from 'node:assert/strict';

import { createRematchController } from '../src/net/rematch.js';
import { computeWinterDepth } from '../src/render/village.js';

test('M18 1. WAITING_PEER double-tap escape hatch bypasses directly into IMMEDIATE restart', () => {
  let restarts = 0;
  const ticks = [];
  const ctrl = createRematchController({
    onTick: (c) => ticks.push(c),
    onRestart: () => { restarts += 1; },
  });

  // First click in co-op with live peer enters WAITING_PEER ("READY…")
  const first = ctrl.requestLocalRestart({ inCoopRoom: true, hasLivePeer: true });
  assert.equal(first.mode, 'WAITING_PEER');
  assert.equal(ctrl.getStatus().selfReady, true);
  assert.equal(ctrl.getStatus().peerReady, false);
  assert.equal(ctrl.getStatus().label, 'READY…');
  assert.equal(restarts, 0);

  // Second click escapes WAITING_PEER directly to IMMEDIATE restart & resets state
  const second = ctrl.requestLocalRestart({ inCoopRoom: true, hasLivePeer: true });
  assert.equal(second.mode, 'IMMEDIATE');
  assert.equal(second.countdown, 0);
  assert.equal(restarts, 1);
  assert.equal(ticks.length, 0);
  assert.equal(ctrl.getStatus().selfReady, false);
  assert.equal(ctrl.getStatus().peerReady, false);
  assert.equal(ctrl.getStatus().active, false);
  assert.equal(ctrl.getStatus().label, 'AGAIN');
});

test('M18 2. WAITING_PEER still enters synced COUNTDOWN if partner clicks before second local tap', () => {
  let restarts = 0;
  const ticks = [];
  const ctrl = createRematchController({
    onTick: (c) => ticks.push(c),
    onRestart: () => { restarts += 1; },
  });

  const first = ctrl.requestLocalRestart({ inCoopRoom: true, hasLivePeer: true });
  assert.equal(first.mode, 'WAITING_PEER');

  const peer = ctrl.onPeerReady();
  assert.equal(peer.mode, 'COUNTDOWN');
  assert.equal(peer.countdown, 3);
  assert.deepEqual(ticks, [3]);

  // Clicking during active countdown stays in COUNTDOWN (does not trigger escape hatch)
  const during = ctrl.requestLocalRestart({ inCoopRoom: true, hasLivePeer: true });
  assert.equal(during.mode, 'COUNTDOWN');
  assert.equal(restarts, 0);
});

test('M18 3. computeWinterDepth grows monotonically with waveCycle and clamps cleanly', () => {
  const c0 = computeWinterDepth(0);
  const c2 = computeWinterDepth(2);
  const c6 = computeWinterDepth(6);
  const c99 = computeWinterDepth(99);
  const bad = computeWinterDepth(Number.NaN);
  const neg = computeWinterDepth(-5);

  assert.equal(c0.snowcapBonus, 0);
  assert.equal(c0.icicleScale, 1);
  assert.equal(c0.extraIcicles, 0);

  assert.ok(c2.snowcapBonus > c0.snowcapBonus);
  assert.ok(c2.icicleScale > c0.icicleScale);
  assert.ok(c2.extraIcicles >= 1);

  assert.ok(c6.snowcapBonus > c2.snowcapBonus);
  assert.equal(c6.snowcapBonus, c99.snowcapBonus);
  assert.equal(c6.icicleScale, c99.icicleScale);
  assert.equal(c6.extraIcicles, 3);
  assert.equal(c99.extraIcicles, 3);

  assert.deepEqual(bad, c0);
  assert.deepEqual(neg, c0);
});
