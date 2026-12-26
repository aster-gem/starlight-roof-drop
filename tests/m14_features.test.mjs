import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  EMOTE_ORDER,
  EMOTE_COOLDOWN_MS,
  sanitizeEmoteId,
} from '../src/core.js';
import {
  sanitizeRemotePacket,
  createRoomClient,
} from '../src/net/room.js';
import { createHaptics } from '../src/haptics.js';
import {
  quantizeSample,
  sanitizePbGhostData,
  createPbGhostRecorder,
  samplePbGhost,
  loadPbGhost,
  savePbGhost,
} from '../src/pb_ghost.js';

function makeMockStorage() {
  const map = new Map();
  return {
    getItem: (k) => (map.has(k) ? map.get(k) : null),
    setItem: (k, v) => { map.set(k, String(v)); },
    removeItem: (k) => { map.delete(k); },
  };
}

test('M14 1. Emote sanitization, serialization, and room broadcast rate-limiting', () => {
  assert.deepEqual(EMOTE_ORDER, ['SPARK', 'HEART', 'NOTE']);
  assert.equal(sanitizeEmoteId('SPARK'), 'SPARK');
  assert.equal(sanitizeEmoteId('HEART'), 'HEART');
  assert.equal(sanitizeEmoteId('NOTE'), 'NOTE');
  assert.equal(sanitizeEmoteId('SPAM'), null);

  const valid = sanitizeRemotePacket({
    type: 'event',
    seed: 20261225,
    id: 'peer-1',
    eventType: 'EMOTE',
    x: 420,
    y: 150,
    emote: 'HEART',
  });
  assert.ok(valid);
  assert.equal(valid.eventType, 'EMOTE');
  assert.equal(valid.emote, 'HEART');

  const invalid = sanitizeRemotePacket({
    type: 'event',
    seed: 20261225,
    id: 'peer-1',
    eventType: 'EMOTE',
    x: 420,
    y: 150,
    emote: 'INVALID',
  });
  assert.ok(invalid);
  assert.equal(invalid.emote, undefined);

  // Rate limit check via mock nowFn
  let fakeNow = 1000;
  const sent = [];
  const client = createRoomClient({
    roomCode: 'M14T',
    id: 'self-1',
    broadcastFactory: () => ({
      onmessage: null,
      postMessage(msg) { sent.push(msg); },
      close() {},
    }),
    nowFn: () => fakeNow,
  });
  try {
    client.start();
    sent.length = 0;

    assert.equal(client.sendEvent('EMOTE', 100, 140, 0, { emote: 'SPARK' }), true);
    // Immediately firing again inside cooldown window must be rejected
    fakeNow += 120;
    assert.equal(client.sendEvent('EMOTE', 100, 140, 0, { emote: 'HEART' }), false);
    // After cooldown passes, broadcast succeeds
    fakeNow += EMOTE_COOLDOWN_MS;
    assert.equal(client.sendEvent('EMOTE', 100, 140, 0, { emote: 'NOTE' }), true);
    assert.equal(sent.length, 2);
    assert.equal(sent[0].emote, 'SPARK');
    assert.equal(sent[1].emote, 'NOTE');
  } finally {
    client.close();
  }
});

test('M14 2. Haptics helper safely no-ops without navigator.vibrate and respects mute state', () => {
  const calls = [];
  let muted = false;
  const fakeNav = { vibrate: (p) => { calls.push(p); return true; } };
  const h = createHaptics({ isMuted: () => muted, getNavigator: () => fakeNav });

  h.handleEvents([
    { type: 'GIFT_DROPPED', giftType: 'STANDARD_RED' },
    { type: 'GIFT_DROPPED', giftType: 'HEAVY_GOLD' },
    { type: 'LID_SHATTERED' },
    { type: 'BELL_RUNG' },
    { type: 'FEVER_START' },
    { type: 'ECHO_CATCH' },
  ]);
  assert.equal(calls.length, 6);

  muted = true;
  h.handleEvents([{ type: 'LID_SHATTERED' }, { type: 'FEVER_START' }]);
  assert.equal(calls.length, 6, 'muted haptics must not fire');

  // Safe headless no-op when navigator is missing
  const safeH = createHaptics({ isMuted: () => false, getNavigator: () => null });
  assert.equal(safeH.vibrate(20), false);
});

test('M14 3. PB Ghost recording, quantization, persistence, and interpolation', () => {
  const q = quantizeSample(1.2345, 345.7, 148.2, 120.8);
  assert.deepEqual(q, [1235, 346, 148, 121]);

  const rec = createPbGhostRecorder();
  rec.record(0, 200, 148, 0, 0, true);
  // Too soon (< 1/6s) -> skipped
  assert.equal(rec.record(0.05, 220, 148, 50, 0.05), false);
  // After ~0.2s -> recorded
  assert.equal(rec.record(0.2, 260, 148, 100, 0.2), true);
  rec.record(1.0, 460, 152, 400, 0.8);

  const pb = rec.finalize(400, 'VELVET_BERRY');
  assert.ok(pb);
  assert.equal(pb.score, 400);
  assert.equal(pb.livery, 'VELVET_BERRY');
  assert.equal(pb.samples.length, 3);

  const store = makeMockStorage();
  assert.equal(savePbGhost(pb, undefined, store), true);
  const loaded = loadPbGhost(undefined, store);
  assert.deepEqual(loaded, pb);

  // Midpoint interpolation check between t=0.2 (260, 100) and t=1.0 (460, 400)
  const mid = samplePbGhost(loaded, 0.6);
  assert.ok(mid);
  assert.equal(mid.isPB, true);
  assert.equal(mid.name, 'PB');
  assert.equal(Math.round(mid.screenX), 360);
  assert.equal(Math.round(mid.score), 250);

  // Reject malformed data
  assert.equal(sanitizePbGhostData({ score: 100, samples: [[0, NaN, 148, 0]] }), null);
  // Past end fades cleanly to null
  assert.equal(samplePbGhost(loaded, 5.0), null);
});

test('M14 4. README.md exists and documents GitHub Pages URL and test command', () => {
  const readmePath = path.resolve('README.md');
  assert.ok(fs.existsSync(readmePath), 'README.md should exist');
  const txt = fs.readFileSync(readmePath, 'utf-8');
  assert.ok(txt.includes('https://aster-gem.github.io/starlight-roof-drop/'));
  assert.ok(txt.includes('node --test tests/*.test.mjs'));
});
