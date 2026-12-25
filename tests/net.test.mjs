import test from 'node:test';
import assert from 'node:assert/strict';

import {
  normalizeRoomCode,
  hashRoomCode,
  sanitizeRemotePacket,
  createGhostStore,
  createRoomClient,
} from '../src/net/room.js';
import { createInitialState, resetRunState } from '../src/core.js';
import { ensureWorldAhead } from '../src/world/index.js';

test('net 1. Room-code normalization & deterministic shared seed hashing', () => {
  assert.equal(normalizeRoomCode(' xmas! '), 'XMAS');
  assert.equal(normalizeRoomCode('winter-2026_extra_long'), 'WINTER-2026_');
  assert.equal(normalizeRoomCode(''), '');

  const seedA = hashRoomCode('XMAS');
  const seedB = hashRoomCode('xmas');
  const seedC = hashRoomCode('  xmas! ');
  const seedOther = hashRoomCode('XMAT');

  assert.equal(seedA, seedB);
  assert.equal(seedB, seedC);
  assert.notEqual(seedA, seedOther);
  assert.ok(seedA > 0 && Number.isInteger(seedA));

  // Verify two worlds seeded by hashRoomCode('XMAS') generate identical villages
  const w1 = createInitialState(seedA, 'desktop', 1280);
  const w2 = createInitialState(seedB, 'desktop', 1280);
  resetRunState(w1, seedA);
  resetRunState(w2, seedB);
  ensureWorldAhead(w1);
  ensureWorldAhead(w2);

  assert.deepEqual(
    w1.chimneys.map((c) => ({ type: c.type, cx: c.cx, topY: c.topY })),
    w2.chimneys.map((c) => ({ type: c.type, cx: c.cx, topY: c.topY }))
  );
  assert.deepEqual(
    w1.houses.map((h) => ({ style: h.style, x: h.x, w: h.w, peakY: h.peakY })),
    w2.houses.map((h) => ({ style: h.style, x: h.x, w: h.w, peakY: h.peakY }))
  );
});

test('net 2. Packet validation & sanitization ignores malformed/NaN/self packets', () => {
  const validState = {
    type: 'state',
    seed: 12345,
    id: 'peer-1',
    name: 'NOEL',
    color: '#7FC8F8',
    screenX: 420,
    y: 118,
    vx: 120,
    vy: 0,
    scarfAngle: -3.1,
    score: 880,
    combo: 4,
    fever: true,
    lives: 3,
  };

  const clean = sanitizeRemotePacket(validState, 'self-1');
  assert.ok(clean);
  assert.equal(clean.id, 'peer-1');
  assert.equal(clean.score, 880);
  assert.equal(clean.fever, true);

  // Self packet rejected
  assert.equal(sanitizeRemotePacket(validState, 'peer-1'), null);

  // Malformed JSON / wrong type / oversized / array / null
  assert.equal(sanitizeRemotePacket('{bad json', 'self-1'), null);
  assert.equal(sanitizeRemotePacket(null, 'self-1'), null);
  assert.equal(sanitizeRemotePacket([], 'self-1'), null);
  assert.equal(sanitizeRemotePacket('x'.repeat(2000), 'self-1'), null);
  assert.equal(sanitizeRemotePacket({ ...validState, type: 'exploit' }, 'self-1'), null);

  // NaN / Infinity / missing required fields rejected
  assert.equal(sanitizeRemotePacket({ ...validState, screenX: NaN }, 'self-1'), null);
  assert.equal(sanitizeRemotePacket({ ...validState, y: Infinity }, 'self-1'), null);
  assert.equal(sanitizeRemotePacket({ ...validState, score: '999' }, 'self-1'), null);
  assert.equal(sanitizeRemotePacket({ ...validState, scarfAngle: NaN }, 'self-1'), null);
  assert.equal(sanitizeRemotePacket({ ...validState, seed: -1 }, 'self-1'), null);

  // Out-of-bounds clamping & color sanitization
  const clamped = sanitizeRemotePacket({
    ...validState,
    color: 'javascript:alert(1)',
    screenX: 99999,
    score: -50,
    lives: 99,
    name: 'A_VERY_LONG_PLAYER_NAME_OVER_LIMIT',
  }, 'self-1');
  assert.equal(clamped.color, '#5CE6C0');
  assert.equal(clamped.screenX, 3200);
  assert.equal(clamped.score, 0);
  assert.equal(clamped.lives, 5);
  assert.equal(clamped.name.length, 16);

  // Valid event vs invalid event
  const evOk = sanitizeRemotePacket({
    type: 'event',
    seed: 123,
    id: 'peer-1',
    eventType: 'LID_SHATTERED',
    x: 200,
    y: 120,
    points: 120,
  }, 'self-1');
  assert.ok(evOk);
  assert.equal(evOk.eventType, 'LID_SHATTERED');
  assert.equal(sanitizeRemotePacket({
    type: 'event',
    seed: 123,
    id: 'peer-1',
    eventType: 'DROP_TABLE',
  }, 'self-1'), null);
});

test('net 3. Ghost interpolation & stale expiry (> 2.5s fades and removes cleanly)', () => {
  const store = createGhostStore({ staleMs: 2500, fadeStartMs: 1500, lerpRate: 12 });
  let now = 1000;

  store.upsertState({
    id: 'p2',
    name: 'ELF',
    color: '#5CE6C0',
    seed: 42,
    screenX: 200,
    y: 110,
    vx: 0,
    vy: 0,
    scarfAngle: -3.0,
    score: 100,
    combo: 1,
    fever: false,
    lives: 3,
  }, now);

  // Target jumps to x=400; exponential interpolation should glide smoothly between 200 and 400
  store.upsertState({
    id: 'p2',
    name: 'ELF',
    color: '#5CE6C0',
    seed: 42,
    screenX: 400,
    y: 110,
    vx: 150,
    vy: 0,
    scarfAngle: -3.0,
    score: 200,
    combo: 2,
    fever: false,
    lives: 3,
  }, now);

  now += 50;
  store.tick(0.05, now);
  let [g] = store.getGhosts();
  assert.ok(g.screenX > 240 && g.screenX < 395, `Expected smooth lerp, got ${g.screenX}`);
  assert.equal(g.alpha, 1);

  // At 2000ms stale (halfway between 1500ms and 2500ms), alpha should fade to ~0.5
  now = 3000;
  store.tick(0.05, now);
  [g] = store.getGhosts();
  assert.ok(g, 'Ghost should still exist at 2000ms age');
  assert.ok(g.alpha > 0.45 && g.alpha < 0.55, `Expected ~0.5 fade alpha, got ${g.alpha}`);

  // Past 2500ms stale, ghost is removed cleanly
  now = 3550;
  store.tick(0.05, now);
  assert.equal(store.getGhosts().length, 0);
});

test('net 4. Two room clients sync via BroadcastChannel mock at 20 Hz with identical seed', () => {
  const buses = new Map();
  function createMockChannel(name) {
    if (!buses.has(name)) buses.set(name, new Set());
    const peers = buses.get(name);
    const ch = {
      onmessage: null,
      postMessage(data) {
        for (const peer of peers) {
          if (peer !== ch && typeof peer.onmessage === 'function') {
            peer.onmessage({ data });
          }
        }
      },
      close() {
        peers.delete(ch);
      },
    };
    peers.add(ch);
    return ch;
  }

  let clock = 10_000;
  const eventsSeenByB = [];

  const a = createRoomClient({
    roomCode: 'XMAS',
    id: 'tab-a',
    nowFn: () => clock,
    broadcastFactory: createMockChannel,
  });
  const b = createRoomClient({
    roomCode: 'xmas',
    id: 'tab-b',
    nowFn: () => clock,
    broadcastFactory: createMockChannel,
    onRemoteEvent: (ev) => eventsSeenByB.push(ev),
  });

  a.start();
  b.start();
  assert.equal(a.seed, b.seed);

  // First send succeeds; second send 10ms later is throttled (< 50ms for 20 Hz)
  assert.equal(a.sendState({ screenX: 300, y: 112, vx: 80, vy: 0, scarfAngle: -3.1, score: 500, combo: 3, fever: false, lives: 3 }), true);
  clock += 10;
  assert.equal(a.sendState({ screenX: 310, y: 112, vx: 80, vy: 0, scarfAngle: -3.1, score: 550, combo: 3, fever: false, lives: 3 }), false);
  clock += 45;
  assert.equal(a.sendState({ screenX: 320, y: 112, vx: 80, vy: 0, scarfAngle: -3.1, score: 600, combo: 4, fever: true, lives: 3 }), true);

  a.sendEvent('PERFECT_DROP', 320, 112, 250);

  b.tick(0.05);
  const ghosts = b.getGhosts();
  assert.equal(ghosts.length, 1);
  assert.equal(ghosts[0].id, 'tab-a');
  assert.equal(ghosts[0].score, 600);
  assert.equal(ghosts[0].fever, true);
  assert.equal(eventsSeenByB.length, 1);
  assert.equal(eventsSeenByB[0].eventType, 'PERFECT_DROP');

  a.close();
  b.close();
});
