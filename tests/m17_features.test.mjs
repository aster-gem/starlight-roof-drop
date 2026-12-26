import test from 'node:test';
import assert from 'node:assert/strict';

import {
  REMATCH_COUNTDOWN_SECONDS,
  createRematchController,
} from '../src/net/rematch.js';
import { sanitizeRemotePacket } from '../src/net/room.js';
import { createAudioSynth } from '../src/audio.js';

test('M17 1. Co-op rematch ready/countdown syncs 3·2·1 before restarting in unison', () => {
  const ticks = [];
  let restarts = 0;
  const ctrl = createRematchController({
    onTick: (c) => ticks.push(c),
    onRestart: () => { restarts += 1; },
  });

  // Partner clicks AGAIN first -> subtle REMATCH? prompt
  const r1 = ctrl.onPeerReady();
  assert.equal(r1.mode, 'PEER_INVITED');
  assert.equal(ctrl.getStatus().label, 'REMATCH?');
  assert.equal(restarts, 0);

  // Local clicks AGAIN -> synced 3-2-1 countdown starts
  const r2 = ctrl.requestLocalRestart({ inCoopRoom: true, hasLivePeer: true });
  assert.equal(r2.mode, 'COUNTDOWN');
  assert.equal(r2.countdown, REMATCH_COUNTDOWN_SECONDS);
  assert.deepEqual(ticks, [3]);

  // Step 1.1s -> tick 2
  for (let i = 0; i < 11; i++) ctrl.tick(0.1);
  assert.deepEqual(ticks, [3, 2]);
  assert.equal(restarts, 0);

  // Step 1.0s -> tick 1
  for (let i = 0; i < 10; i++) ctrl.tick(0.1);
  assert.deepEqual(ticks, [3, 2, 1]);
  assert.equal(restarts, 0);

  // Step remaining 1.0s -> restart fires cleanly and state resets
  for (let i = 0; i < 10; i++) ctrl.tick(0.1);
  assert.equal(restarts, 1);
  assert.equal(ctrl.getStatus().active, false);
  assert.equal(ctrl.getStatus().label, 'AGAIN');
});

test('M17 2. Solo restart (or room without live peer) bypasses rematch countdown immediately', () => {
  let restarts = 0;
  const ticks = [];
  const ctrl = createRematchController({
    onTick: (c) => ticks.push(c),
    onRestart: () => { restarts += 1; },
  });

  const solo = ctrl.requestLocalRestart({ inCoopRoom: false, hasLivePeer: false });
  assert.equal(solo.mode, 'IMMEDIATE');
  assert.equal(restarts, 1);
  assert.equal(ticks.length, 0);

  const aloneInRoom = ctrl.requestLocalRestart({ inCoopRoom: true, hasLivePeer: false });
  assert.equal(aloneInRoom.mode, 'IMMEDIATE');
  assert.equal(restarts, 2);
  assert.equal(ticks.length, 0);
});

test('M17 3. room.js allows REMATCH_READY event and audio handles REMATCH_TICK safely', () => {
  const pkt = sanitizeRemotePacket({
    type: 'event',
    seed: 20261225,
    id: 'peer-2',
    eventType: 'REMATCH_READY',
    x: 0,
    y: 0,
  });
  assert.ok(pkt);
  assert.equal(pkt.eventType, 'REMATCH_READY');

  const audio = createAudioSynth();
  assert.doesNotThrow(() => audio.handleEvents([{ type: 'REMATCH_TICK', count: 3 }], { feverActive: false }));
  audio.setMuted(true);
  assert.doesNotThrow(() => audio.handleEvents([{ type: 'REMATCH_TICK', count: 1 }], { feverActive: false }));
});
