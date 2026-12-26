/**
 * tests/m31_feel_ratchet_buffer.test.mjs — M31-1A-06
 * Standalone unit tests for 1A Game Feel atomic modules:
 *   - M31-1A-01: ratchet_charge.js
 *   - M31-1A-02: static shadowBlur guard on charge_ratchet_arc.js
 *   - M31-1A-03: input_buffer.js (zero fake coyote, BAL-06b safe)
 *   - M31-1A-04: hitstop_tiers.js (upgrade-only cap)
 *   - M31-1A-05: mobile_blind_zone.js (390x844 gesture bar + micro deadzone)
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { CONSTANTS } from '../src/core.js';
import {
  evaluateRatchetCharge,
  createRatchetChargeState,
  stepRatchetCharge,
} from '../src/world/feel/ratchet_charge.js';
import {
  createInputBuffer,
  queueInput,
  stepInputBuffer,
  clearBuffer,
  hasBufferedInput,
} from '../src/world/feel/input_buffer.js';
import {
  HITSTOP_DURATIONS,
  HITSTOP_MAX_CAP,
  createHitstopState,
  triggerHitstop,
  stepHitstop,
} from '../src/world/feel/hitstop_tiers.js';
import {
  filterTouchPoint,
  applyMicroDeadzone,
  isInSystemGestureBar,
} from '../src/input/mobile_blind_zone.js';

// --- M31-1A-01: Ratchet Charge ---
test('M31-1A-01: short tap (< 0.4s) never triggers sweet spot or heavy (BAL-06a)', () => {
  const res = evaluateRatchetCharge(0.39, 0);
  assert.equal(res.tier, 0);
  assert.equal(res.sweetSpot, false);
  assert.equal(res.allowHeavy, false);
});

test('M31-1A-01: sweet spot [FORGE_MIN_HOLD, FORGE_FULL_HOLD] & full hold boundaries', () => {
  const sweet = evaluateRatchetCharge(CONSTANTS.FORGE_MIN_HOLD, 0);
  assert.equal(sweet.tier, 1);
  assert.equal(sweet.sweetSpot, true);
  assert.equal(sweet.allowHeavy, true);

  const full = evaluateRatchetCharge(CONSTANTS.FORGE_FULL_HOLD + 0.05, 0);
  assert.equal(full.tier, 2);
  assert.equal(full.sweetSpot, false);
  assert.equal(full.allowHeavy, true);
});

test('M31-1A-01: heavyCooldown > 0 downgrades sweet spot / full hold to normal (BAL-06c)', () => {
  const cooled = evaluateRatchetCharge(CONSTANTS.FORGE_MIN_HOLD + 0.05, 1.2);
  assert.equal(cooled.tier, 0);
  assert.equal(cooled.sweetSpot, false);
  assert.equal(cooled.allowHeavy, false);
  assert.equal(cooled.downgradedByCooldown, true);
});

test('M31-1A-01: ratchetTick fires once on tier transition and ignores NaN/non-positive dt', () => {
  const st = createRatchetChargeState();
  const bad = stepRatchetCharge(st, true, Number.NaN, 0);
  assert.equal(bad.ratchetTick, false);
  assert.equal(st.holdSec, 0);

  const badZero = stepRatchetCharge(st, true, 0, 0);
  assert.equal(badZero.ratchetTick, false);
  assert.equal(st.holdSec, 0);

  // Advance across FORGE_MIN_HOLD
  let ticks = 0;
  for (let i = 0; i < 40; i += 1) {
    const out = stepRatchetCharge(st, true, 1 / 60, 0);
    if (out.ratchetTick) ticks += 1;
  }
  assert.equal(ticks, 1, 'Expected exactly 1 ratchetTick entering tier 1');
});

// --- M31-1A-02: Render Guard ---
test('M31-1A-02: charge_ratchet_arc.js has zero shadowBlur occurrences', () => {
  const src = fs.readFileSync(
    new URL('../src/render/actors/sleigh/charge_ratchet_arc.js', import.meta.url),
    'utf8',
  );
  assert.equal(/shadowBlur/.test(src), false);
});

// --- M31-1A-03: Two-Layer Input Buffer (zero fake coyote) ---
test('M31-1A-03: pre-input buffer waits strictly until cooldown <= 0 (BAL-06b)', () => {
  const buf = createInputBuffer({ preBufferSec: 0.08, releaseGraceSec: 0.08 });
  queueInput(buf, 'press');

  // While cooldown > 0, never fire early
  const early = stepInputBuffer(buf, 0.05, 0.05);
  assert.equal(early.consumed, false);
  assert.equal(hasBufferedInput(buf), true);

  // Once cooldown hits 0 within window, consume once and clear immediately
  const fire = stepInputBuffer(buf, 0.02, 0);
  assert.equal(fire.consumed, true);
  assert.equal(fire.kind, 'press');
  assert.equal(hasBufferedInput(buf), false);

  // Subsequent step yields nothing
  const empty = stepInputBuffer(buf, 0.02, 0);
  assert.equal(empty.consumed, false);
});

test('M31-1A-03: expired buffer discards cleanly (zero fake coyote)', () => {
  const buf = createInputBuffer({ preBufferSec: 0.08 });
  queueInput(buf, 'press');
  const expired = stepInputBuffer(buf, 0.12, 0.25);
  assert.equal(expired.consumed, false);
  assert.equal(expired.expired, true);
  assert.equal(buf.droppedExpired, 1);

  // Even when cooldown later hits 0, no free drop is conjured
  const later = stepInputBuffer(buf, 0.016, 0);
  assert.equal(later.consumed, false);
});

test('M31-1A-03: 12 rapid taps inside 0.40s yield strictly 1 delivery with DROP_COOLDOWN', () => {
  const buf = createInputBuffer({ preBufferSec: 0.08 });
  let cooldown = 0;
  let drops = 0;
  const dt = 1 / 60;

  // Initial tap fires immediately -> cooldown = DROP_COOLDOWN (0.42s)
  for (let i = 0; i < 12; i += 1) {
    queueInput(buf, 'press');
    const step1 = stepInputBuffer(buf, dt, cooldown);
    if (step1.consumed) {
      drops += 1;
      cooldown = CONSTANTS.DROP_COOLDOWN;
    }
    cooldown = Math.max(0, cooldown - dt);
    const step2 = stepInputBuffer(buf, dt, cooldown);
    if (step2.consumed) {
      drops += 1;
      cooldown = CONSTANTS.DROP_COOLDOWN;
    }
    cooldown = Math.max(0, cooldown - dt);
  }
  assert.equal(drops, 1);
  clearBuffer(buf);
  assert.equal(hasBufferedInput(buf), false);
});

// --- M31-1A-04: Tiered Hitstop ---
test('M31-1A-04: 10-frame combo streak never exceeds heavy cap and decays cleanly to 0', () => {
  const hs = createHitstopState();
  for (let i = 0; i < 10; i += 1) {
    const out = triggerHitstop(hs, i % 3 === 0 ? 'heavy' : 'medium');
    assert.ok(out.remaining <= HITSTOP_MAX_CAP);
    assert.equal(out.allowInputSampling, true);
  }
  assert.equal(hs.remaining, HITSTOP_DURATIONS.heavy);

  // Invalid dt safely ignored
  const bad = stepHitstop(hs, Number.NaN);
  assert.equal(bad.remaining, HITSTOP_DURATIONS.heavy);

  // Decays cleanly to 0
  for (let i = 0; i < 10; i += 1) {
    stepHitstop(hs, 0.01);
  }
  assert.equal(hs.remaining, 0);
  assert.equal(hs.active, false);
});

// --- M31-1A-05: Mobile Blind Zone ---
test('M31-1A-05: 390x844 bottom gesture bar blocks touches; safe zone & desktop pass', () => {
  assert.equal(isInSystemGestureBar(830, 844, { isTouch: true, safeAreaBottom: 34 }), true);
  const blocked = filterTouchPoint({ x: 195, y: 825 }, { isTouch: true, viewportHeight: 844, safeAreaBottom: 34 });
  assert.equal(blocked.allowed, false);
  assert.equal(blocked.reason, 'system_gesture_bar');

  const safe = filterTouchPoint({ x: 195, y: 600 }, { isTouch: true, viewportHeight: 844, safeAreaBottom: 34 });
  assert.equal(safe.allowed, true);

  const desktop = filterTouchPoint({ x: 195, y: 840 }, { isTouch: false, viewportHeight: 844, safeAreaBottom: 34 });
  assert.equal(desktop.allowed, true);
  assert.equal(desktop.reason, 'desktop_passthrough');
});

test('M31-1A-05: micro deadzone filters thumb jitter while allowing intentional drag', () => {
  const jitter = applyMicroDeadzone(2, 3, { isTouch: true, deadzonePx: 6 });
  assert.equal(jitter.active, false);
  assert.equal(jitter.dx, 0);
  assert.equal(jitter.dy, 0);

  const drag = applyMicroDeadzone(20, 0, { isTouch: true, deadzonePx: 6 });
  assert.equal(drag.active, true);
  assert.equal(drag.dx, 14);
  assert.equal(drag.dy, 0);

  const desk = applyMicroDeadzone(2, 3, { isTouch: false, deadzonePx: 6 });
  assert.equal(desk.active, true);
  assert.equal(desk.dx, 2);
  assert.equal(desk.dy, 3);
});
