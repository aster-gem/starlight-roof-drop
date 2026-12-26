import test from 'node:test';
import assert from 'node:assert/strict';

import { ZeroAllocPool, createZeroAllocPool } from '../src/core/robustness/zero_alloc_pool.js';
import { CircuitBreaker, createCircuitBreaker } from '../src/core/robustness/circuit_breaker.js';
import { LifecycleLedger, createLifecycleLedger } from '../src/core/robustness/lifecycle_ledger.js';

function makeBreakerConfig() {
  return {
    levels: [
      { label: 'L0_FULL', maxLayer: 5, maxParticles: 120, maxSmoke: 40, alphaScale: 1.0 },
      { label: 'L1_TRIM_DECOR', maxLayer: 4, maxParticles: 80, maxSmoke: 24, alphaScale: 0.85 },
      { label: 'L2_CAP_FX', maxLayer: 3, maxParticles: 40, maxSmoke: 12, alphaScale: 0.65 },
      { label: 'L3_CORE_SAFE', maxLayer: 2, maxParticles: 16, maxSmoke: 6, alphaScale: 0.5 },
    ],
    thresholds: {
      downgradeFrameMs: 22,
      recoverFrameMs: 16,
      downgradeHoldSec: 0.5,
      recoverHoldSec: 1.0,
    },
  };
}

// ---------- M31-1D-01: ZeroAllocPool ----------

test('M31-1D-01: 10,000 acquire/release cycles keep constant capacity and reset cleanly', () => {
  let created = 0;
  const pool = createZeroAllocPool({
    capacity: 16,
    createSlot: () => {
      created += 1;
      return { x: 0, y: 0, life: 0 };
    },
    resetSlot: (slot) => {
      slot.x = 0;
      slot.y = 0;
      slot.life = 0;
    },
  });

  assert.equal(created, 16);
  assert.equal(pool.capacity, 16);

  for (let i = 0; i < 10_000; i++) {
    const slot = pool.acquire();
    assert.ok(slot !== null);
    slot.x = i;
    slot.y = i + 1;
    slot.life = 1;
    assert.equal(pool.release(slot), true);
    assert.equal(slot.x, 0);
    assert.equal(slot.y, 0);
    assert.equal(slot.life, 0);
  }

  assert.equal(created, 16, 'zero new slots allocated on hot path');
  assert.equal(pool.activeCount, 0);
  assert.equal(pool.freeCount, 16);
  assert.equal(pool.highWaterMark, 1);
  assert.equal(pool.overflowCount, 0);
  assert.equal(pool.totalAcquired, 10_000);
  assert.equal(pool.totalReleased, 10_000);
});

test('M31-1D-01: null overflow policy returns null and counts overflows', () => {
  const events = [];
  const pool = new ZeroAllocPool({
    capacity: 2,
    createSlot: (i) => ({ id: i, v: 0 }),
    overflowPolicy: 'null',
    onOverflow: (info) => events.push(info.overflowCount),
  });

  const a = pool.acquire();
  const b = pool.acquire();
  assert.ok(a && b);
  assert.equal(pool.acquire(), null);
  assert.equal(pool.acquire(), null);
  assert.equal(pool.overflowCount, 2);
  assert.deepEqual(events, [1, 2]);

  assert.equal(pool.release(a), true);
  assert.equal(pool.release(a), false, 'double release is idempotent');
  assert.equal(pool.activeCount, 1);
  assert.equal(pool.highWaterMark, 2);

  pool.reset();
  assert.equal(pool.activeCount, 0);
  assert.equal(pool.freeCount, 2);
});

test('M31-1D-01: evictOldestNonCore protects core slots and recycles oldest non-core', () => {
  const pool = createZeroAllocPool({
    capacity: 3,
    overflowPolicy: 'evictOldestNonCore',
    createSlot: (i) => ({ id: i, tag: '' }),
    resetSlot: (slot) => { slot.tag = ''; },
  });

  const core = pool.acquire(true);
  core.tag = 'core';
  const oldest = pool.acquire(false);
  oldest.tag = 'oldest';
  const newer = pool.acquire(false);
  newer.tag = 'newer';

  const reused = pool.acquire(false);
  assert.equal(reused, oldest, 'evicts oldest non-core rather than core slot');
  assert.equal(reused.tag, '', 'evicted slot is reset before reuse');
  assert.equal(core.tag, 'core');
  assert.equal(pool.overflowCount, 1);
});

test('M31-1D-01: rejects invalid capacity and overflowPolicy', () => {
  assert.throws(() => createZeroAllocPool({ capacity: 0, createSlot: () => ({}) }), RangeError);
  assert.throws(() => createZeroAllocPool({ capacity: 4, createSlot: null }), TypeError);
  assert.throws(
    () => createZeroAllocPool({ capacity: 4, createSlot: () => ({}), overflowPolicy: 'grow' }),
    RangeError,
  );
});

// ---------- M31-1D-02: CircuitBreaker ----------

test('M31-1D-02: degrades L0 -> L1 -> L2 -> L3 using injected alpha table and alerts in testMode', () => {
  const alerts = [];
  const config = makeBreakerConfig();
  const breaker = createCircuitBreaker({
    config,
    testMode: true,
    onAlert: (a) => alerts.push(a),
  });

  assert.equal(breaker.level, 0);
  assert.equal(breaker.getState().alphaScale, 1.0);

  // Escalate L0 -> L1 -> L2 -> L3
  breaker.update(25, 0.5);
  assert.equal(breaker.level, 1);
  assert.equal(breaker.getState().alphaScale, 0.85);

  breaker.update(25, 0.5);
  assert.equal(breaker.level, 2);
  assert.equal(breaker.getState().alphaScale, 0.65);

  breaker.update(25, 0.5);
  assert.equal(breaker.level, 3);
  assert.equal(breaker.getState().alphaScale, 0.5);

  // Stay capped at L3
  const capped = breaker.update(30, 0.5);
  assert.equal(capped.level, 3);
  assert.equal(capped.changed, false);

  assert.equal(alerts.length, 3, 'testMode emits one alert per degradation step');
  assert.deepEqual(
    alerts.map((a) => `${a.fromLevel}->${a.toLevel}`),
    ['0->1', '1->2', '2->3'],
  );
});

test('M31-1D-02: hysteresis deadband prevents L0 <-> L1 oscillation', () => {
  const breaker = new CircuitBreaker({ config: makeBreakerConfig(), testMode: false });

  breaker.update(24, 0.3);
  assert.equal(breaker.level, 0, 'hold time not yet reached');
  // Frame drops into deadband (between 16ms and 22ms), resetting timers
  breaker.update(18, 0.4);
  breaker.update(24, 0.3);
  assert.equal(breaker.level, 0, 'deadband reset over-budget timer');

  // Escalate to L1
  breaker.update(24, 0.3);
  assert.equal(breaker.level, 1);

  // Brief healthy frame below recoverHoldSec must not immediately recover
  breaker.update(14, 0.5);
  assert.equal(breaker.level, 1);
  breaker.update(14, 0.5);
  assert.equal(breaker.level, 0);
});

test('M31-1D-02: rejects missing config, invalid alphaScale, and non-finite inputs', () => {
  assert.throws(() => createCircuitBreaker({}), TypeError);
  const bad = makeBreakerConfig();
  bad.levels[1].alphaScale = 1.5;
  assert.throws(() => createCircuitBreaker({ config: bad }), RangeError);

  const breaker = createCircuitBreaker({ config: makeBreakerConfig() });
  assert.throws(() => breaker.update(NaN, 0.016), RangeError);
  assert.throws(() => breaker.update(16, Infinity), RangeError);
});

// ---------- M31-1D-03: LifecycleLedger ----------

test('M31-1D-03: re-registering same key disposes old resource first and disposeAll runs LIFO', () => {
  const log = [];
  const ledger = createLifecycleLedger();

  ledger.register('raf', () => log.push('raf_v1'));
  ledger.register('timer', () => log.push('timer_v1'));
  ledger.register('audio', () => log.push('audio_v1'));
  assert.equal(ledger.activeCount(), 3);

  // Re-registering 'raf' must dispose old 'raf_v1' immediately
  ledger.register('raf', () => log.push('raf_v2'));
  assert.deepEqual(log, ['raf_v1']);
  assert.equal(ledger.activeCount(), 3);

  const disposed = ledger.disposeAll();
  assert.equal(disposed, 3);
  assert.equal(ledger.activeCount(), 0);
  // LIFO order: raf_v2 (seq 4) -> audio_v1 (seq 3) -> timer_v1 (seq 2)
  assert.deepEqual(log, ['raf_v1', 'raf_v2', 'audio_v1', 'timer_v1']);
});

test('M31-1D-03: single disposer error does not block remaining cleanups and is recorded', () => {
  const log = [];
  const caught = [];
  const ledger = new LifecycleLedger({ onError: (rec) => caught.push(rec) });

  ledger.register('first', () => log.push('first'));
  ledger.register('boom', () => {
    log.push('boom');
    throw new Error('cleanup failed');
  });
  ledger.register('last', () => log.push('last'));

  ledger.disposeAll();
  assert.equal(ledger.activeCount(), 0);
  assert.deepEqual(log, ['last', 'boom', 'first']);
  assert.equal(caught.length, 1);
  assert.equal(caught[0].key, 'boom');
  assert.equal(ledger.getErrors().length, 1);
});
