import test from 'node:test';
import assert from 'node:assert/strict';
import { createBarQuantizer } from '../src/audio/core/bar_quantizer.js';

const ONE_MS = 0.001;

function assertNear(actual, expected, tolerance = ONE_MS, msg = '') {
  const diff = Math.abs(actual - expected);
  assert.ok(
    diff < tolerance,
    `${msg ? msg + ': ' : ''}expected ${expected}, got ${actual} (diff ${diff * 1000}ms >= ${tolerance * 1000}ms)`,
  );
}

test('default configuration and basic 120 BPM 4/4 quantization', () => {
  const q = createBarQuantizer();
  const state = q.getState();

  assert.equal(state.bpm, 120);
  assert.equal(state.beatsPerBar, 4);
  assert.equal(state.startTime, 0);
  assertNear(state.secondsPerBeat, 0.5, 1e-9);
  assertNear(state.secondsPerBar, 2.0, 1e-9);

  // Beat boundaries at 0.0, 0.5, 1.0, 1.5, 2.0...
  assertNear(q.getNextBeatTime(0.0), 0.0);
  assertNear(q.getNextBeatTime(0.01), 0.5);
  assertNear(q.getNextBeatTime(0.499), 0.5);
  assertNear(q.getNextBeatTime(0.5), 0.5);
  assertNear(q.getNextBeatTime(1.25), 1.5);

  // Bar boundaries at 0.0, 2.0, 4.0, 6.0...
  assertNear(q.getNextBarTime(0.0), 0.0);
  assertNear(q.getNextBarTime(0.01), 2.0);
  assertNear(q.getNextBarTime(1.999), 2.0);
  assertNear(q.getNextBarTime(2.0), 2.0);
  assertNear(q.getNextBarTime(2.001), 4.0);
  assertNear(q.getNextBarTime(5.1), 6.0);

  // Bar index
  assert.equal(q.getBarIndex(-1.0), 0);
  assert.equal(q.getBarIndex(0.0), 0);
  assert.equal(q.getBarIndex(1.999), 0);
  assert.equal(q.getBarIndex(2.0), 1);
  assert.equal(q.getBarIndex(3.999), 1);
  assert.equal(q.getBarIndex(4.0), 2);
});

test('non-zero startTime and 3/4 time signature', () => {
  const q = createBarQuantizer({ bpm: 90, beatsPerBar: 3, startTime: 10.0 });
  const beatDur = 60 / 90; // 0.666666...
  const barDur = beatDur * 3; // 2.0

  // Pre-start queries snap to startTime without going backwards
  assertNear(q.getNextBeatTime(5.0), 10.0);
  assertNear(q.getNextBarTime(5.0), 10.0);
  assert.equal(q.getBarIndex(5.0), 0);

  // Inside bar 0
  assertNear(q.getNextBeatTime(10.2), 10.0 + beatDur);
  assertNear(q.getNextBarTime(10.2), 10.0 + barDur);
  assert.equal(q.getBarIndex(10.2), 0);

  // Bar 2
  assertNear(q.getNextBarTime(12.5), 10.0 + 2 * barDur);
  assert.equal(q.getBarIndex(14.0), 2);
});

test('dynamic BPM transitions 100 -> 132 -> 90 remain accurate (< 1ms) and monotonic', () => {
  const startTime = 1.0;
  const beatsPerBar = 4;
  const q = createBarQuantizer({ bpm: 100, beatsPerBar, startTime });

  // Segment 1: 100 BPM from t=1.0s to t=4.6s (elapsed 3.6s = 6.0 beats)
  const switch1Time = 4.6;
  const beatAtSwitch1 = 6.0;
  assertNear(q.getNextBeatTime(2.0), startTime + 2 * (60 / 100), ONE_MS, 'seg1 beat 2');
  assertNear(q.getNextBarTime(2.0), startTime + 4 * (60 / 100), ONE_MS, 'seg1 bar 1');
  assert.equal(q.getBarIndex(3.4), 1);

  const s1 = q.setBpm(132, switch1Time);
  assert.equal(s1.bpm, 132);
  assertNear(s1.anchorBeat, beatAtSwitch1, 1e-9, 'anchorBeat at switch1');

  // Segment 2: 132 BPM starting at t=4.6s (beat 6.0).
  // Next bar is beat 8.0 -> +2 beats at 132 BPM = 2 * (60/132) s
  const beatDur132 = 60 / 132;
  const expectedBar2Time = switch1Time + (8.0 - beatAtSwitch1) * beatDur132;
  assertNear(q.getNextBarTime(switch1Time), expectedBar2Time, ONE_MS, 'seg2 bar 2');
  assertNear(q.getNextBeatTime(4.8), switch1Time + 1 * beatDur132, ONE_MS, 'seg2 beat 7');
  assert.equal(q.getBarIndex(expectedBar2Time), 2);

  // Switch 2: 90 BPM at t=7.1s
  const switch2Time = 7.1;
  const beatAtSwitch2 = beatAtSwitch1 + ((switch2Time - switch1Time) * 132) / 60;
  const s2 = q.setBpm(90, switch2Time);
  assert.equal(s2.bpm, 90);
  assertNear(s2.anchorBeat, beatAtSwitch2, 1e-9, 'anchorBeat at switch2');

  // Segment 3: 90 BPM starting at t=7.1s
  const beatDur90 = 60 / 90;
  const nextBarIdxAfterSwitch2 = Math.ceil(beatAtSwitch2 / beatsPerBar - 1e-9);
  const expectedNextBarTime3 = switch2Time + (nextBarIdxAfterSwitch2 * beatsPerBar - beatAtSwitch2) * beatDur90;
  assertNear(q.getNextBarTime(switch2Time), expectedNextBarTime3, ONE_MS, 'seg3 next bar');

  const nextBeatAfterSwitch2 = Math.ceil(beatAtSwitch2 - 1e-9);
  const expectedNextBeatTime3 = switch2Time + (nextBeatAfterSwitch2 - beatAtSwitch2) * beatDur90;
  assertNear(q.getNextBeatTime(switch2Time), expectedNextBeatTime3, ONE_MS, 'seg3 next beat');

  // Verify dense monotonic sweep across all three segments (0.0 -> 15.0s)
  let prevBeatTime = -Infinity;
  let prevBarTime = -Infinity;
  let prevBarIndex = -1;

  for (let i = 0; i <= 1500; i++) {
    const t = i * 0.01;
    const bt = q.getNextBeatTime(t);
    const barT = q.getNextBarTime(t);
    const barIdx = q.getBarIndex(t);

    assert.ok(Number.isFinite(bt) && Number.isFinite(barT), `non-finite time at t=${t}`);
    assert.ok(bt >= prevBeatTime - 1e-12, `beat time reversed at t=${t}: ${bt} < ${prevBeatTime}`);
    assert.ok(barT >= prevBarTime - 1e-12, `bar time reversed at t=${t}: ${barT} < ${prevBarTime}`);
    assert.ok(barIdx >= prevBarIndex, `bar index reversed at t=${t}: ${barIdx} < ${prevBarIndex}`);
    if (t >= startTime) {
      assert.ok(bt >= t - 1e-12, `beat time in past at t=${t}: ${bt}`);
      assert.ok(barT >= t - 1e-12, `bar time in past at t=${t}: ${barT}`);
    }

    prevBeatTime = bt;
    prevBarTime = barT;
    prevBarIndex = barIdx;
  }
});

test('guards against zero, negative, NaN, Infinity BPM and backward anchor jumps', () => {
  const q = createBarQuantizer({ bpm: 0, beatsPerBar: -4, startTime: NaN });
  const initState = q.getState();
  assert.equal(initState.bpm, 120);
  assert.equal(initState.beatsPerBar, 4);
  assert.equal(initState.startTime, 0);

  // Invalid BPM updates are ignored safely with zero division-by-zero / NaN
  for (const badBpm of [0, -100, NaN, Infinity, -Infinity, '120', null]) {
    const s = q.setBpm(badBpm, 2.0);
    assert.equal(s.bpm, 120);
    assert.ok(Number.isFinite(s.secondsPerBeat) && s.secondsPerBeat > 0);
    assert.ok(Number.isFinite(q.getNextBarTime(2.5)));
    assert.ok(Number.isFinite(q.getNextBeatTime(2.5)));
  }

  // Forward switch to 150 BPM at t=4.0, then attempt backward switch at t=1.0
  const forward = q.setBpm(150, 4.0);
  assert.equal(forward.anchorTime, 4.0);

  const clamped = q.setBpm(100, 1.0);
  assert.equal(clamped.anchorTime, 4.0, 'anchorTime must never move backwards');
  assert.equal(clamped.anchorBeat, forward.anchorBeat, 'anchorBeat must stay continuous');
  assert.equal(clamped.bpm, 100);
});

test('getState returns an immutable snapshot copy', () => {
  const q = createBarQuantizer({ bpm: 120 });
  const snap = q.getState();
  snap.bpm = 999;
  snap.anchorTime = 999;
  assert.equal(q.getState().bpm, 120);
  assert.equal(q.getState().anchorTime, 0);
});
