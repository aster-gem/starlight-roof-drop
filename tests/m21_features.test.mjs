import test from 'node:test';
import assert from 'node:assert/strict';

import { computeHearthBeatPulse } from '../src/render/village.js';
import { shouldShowRematchSkySpark } from '../src/render/fx.js';

test('M21 1. computeHearthBeatPulse handles inactive, active beat oscillation, reduced motion, and NaN', () => {
  assert.equal(computeHearthBeatPulse(1.0, false, false), 0);
  assert.equal(computeHearthBeatPulse(1.0, false, true), 0);
  assert.equal(computeHearthBeatPulse(Number.NaN, true, false), 0);

  // Active reduced-motion returns calm damped static warmth
  assert.equal(computeHearthBeatPulse(0.5, true, true), 0.32);

  // Active normal mode oscillates cleanly within [0.22, 1.0]
  let minVal = 2;
  let maxVal = -1;
  for (let i = 0; i < 40; i++) {
    const v = computeHearthBeatPulse(i * 0.05, true, false);
    assert.ok(v >= 0.22 && v <= 1.0, `beat pulse out of range: ${v}`);
    if (v < minVal) minVal = v;
    if (v > maxVal) maxVal = v;
  }
  assert.ok(maxVal - minVal > 0.65, 'beat pulse oscillates visibly');
});

test('M21 2. shouldShowRematchSkySpark activates only for PEER_INVITED in a live co-op room', () => {
  assert.equal(
    shouldShowRematchSkySpark({ inCoopRoom: true, peerReady: true, selfReady: false, active: false }),
    true
  );
  // Solo never shows rematch sky spark
  assert.equal(
    shouldShowRematchSkySpark({ inCoopRoom: false, peerReady: true, selfReady: false, active: false }),
    false
  );
  // Local already ready (countdown or waiting) hides invite spark
  assert.equal(
    shouldShowRematchSkySpark({ inCoopRoom: true, peerReady: true, selfReady: true, active: false }),
    false
  );
  // Active countdown hides invite spark
  assert.equal(
    shouldShowRematchSkySpark({ inCoopRoom: true, peerReady: true, selfReady: false, active: true }),
    false
  );
});
