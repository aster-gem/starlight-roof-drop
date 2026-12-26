import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

import {
  createVoiceGuard,
  MAX_FUNDAMENTAL_HZ,
  SAFE_LOWPASS_CUTOFF_HZ,
  SAFE_GAIN_PEAK_CAP,
  MIN_FADE_OUT_SEC,
  clampFundamentalHz,
  clampLowpassCutoffHz,
  clampSafeGainPeak,
  shouldDropOvertone,
  applyLowpassGuard,
} from '../src/audio/core/voice_guard.js';

import {
  createBarQuantizer,
  DEFAULT_MAX_SEGMENTS,
  MIN_MAX_SEGMENTS,
} from '../src/audio/core/bar_quantizer.js';

function createScheduledGainNode(initialValue, currentTime = 1.0) {
  const calls = [];
  const gain = {
    value: initialValue,
    setValueAtTime(v, t) {
      calls.push({ op: 'setValueAtTime', v, t });
    },
    cancelScheduledValues(t) {
      calls.push({ op: 'cancelScheduledValues', t });
    },
    linearRampToValueAtTime(v, t) {
      calls.push({ op: 'linearRampToValueAtTime', v, t });
    },
  };
  return { context: { currentTime }, calls, gain };
}

function createMockFilterNode(initialFreq = 7048, currentTime = 1.0) {
  const calls = [];
  return {
    context: { currentTime },
    type: 'peaking',
    calls,
    frequency: {
      value: initialFreq,
      setValueAtTime(v, t) {
        calls.push({ op: 'setValueAtTime', v, t });
        this.value = v;
      },
    },
  };
}

test('R2-SFX-01: 统一低通与增益上限彻底压住 4180Hz / 4435Hz / 5274Hz / 7048Hz 刺耳峰', () => {
  assert.equal(MAX_FUNDAMENTAL_HZ, 1760);
  assert.equal(SAFE_LOWPASS_CUTOFF_HZ, 3200);
  assert.equal(SAFE_GAIN_PEAK_CAP, 0.28);

  const harshPeaks = [4180, 4435, 5274, 7047.96];
  for (const peakHz of harshPeaks) {
    assert.equal(shouldDropOvertone(peakHz), true, `${peakHz}Hz 必须被判定为超限泛音`);
    assert.ok(
      clampLowpassCutoffHz(peakHz) <= SAFE_LOWPASS_CUTOFF_HZ,
      `${peakHz}Hz 低通截止必须 <= ${SAFE_LOWPASS_CUTOFF_HZ}Hz`
    );
    assert.ok(
      clampFundamentalHz(peakHz) <= MAX_FUNDAMENTAL_HZ,
      `${peakHz}Hz 基频必须 <= ${MAX_FUNDAMENTAL_HZ}Hz`
    );
  }

  assert.equal(shouldDropOvertone(2800), false);
  assert.equal(shouldDropOvertone(3200), false);
  assert.equal(clampLowpassCutoffHz(1800), 1800);
  assert.equal(clampLowpassCutoffHz(9999), 3200);
  assert.equal(clampLowpassCutoffHz(-50), 20);

  assert.equal(clampSafeGainPeak(0.95), 0.28);
  assert.equal(clampSafeGainPeak(0.22), 0.22);
  assert.equal(clampSafeGainPeak(-0.5), 0);

  const filter = createMockFilterNode(7048, 2.5);
  const clamped = applyLowpassGuard(filter, 7048, { atTimeSec: 2.5 });
  assert.equal(clamped, 3200);
  assert.equal(filter.type, 'lowpass');
  assert.equal(filter.frequency.value, 3200);
  assert.deepEqual(filter.calls, [{ op: 'setValueAtTime', v: 3200, t: 2.5 }]);
});

test('R2-SFX-01: acquire() 使用 setValueAtTime 限幅不直写 gain.value，并自动挂载低通保护', () => {
  const guard = createVoiceGuard();
  const sfxGain = createScheduledGainNode(0.9, 3.0);
  const filter = createMockFilterNode(4435, 3.0);

  const res = guard.acquire({
    id: 'bell_fever',
    channel: 'sfx',
    priority: 8,
    nowSec: 3.0,
    gainNode: sfxGain,
    filterNode: filter,
    filterCutoffHz: 4435,
  });

  assert.equal(res.accepted, true);
  // 不直接改写 gain.value（避免与 Web Audio linearRampToValueAtTime 冲突）
  assert.equal(sfxGain.gain.value, 0.9);
  assert.deepEqual(sfxGain.calls, [{ op: 'setValueAtTime', v: 0.28, t: 3.0 }]);
  assert.equal(filter.type, 'lowpass');
  assert.equal(filter.frequency.value, 3200);

  // release 淡出锚点必须按限幅上限 0.28 起算，不得回弹到 0.9
  assert.equal(guard.release('bell_fever', 3.1), true);
  const releaseCalls = sfxGain.calls.slice(1);
  assert.deepEqual(releaseCalls, [
    { op: 'cancelScheduledValues', t: 3.1 },
    { op: 'setValueAtTime', v: 0.28, t: 3.1 },
    { op: 'linearRampToValueAtTime', v: 0, t: 3.1 + MIN_FADE_OUT_SEC },
  ]);

  const stats = guard.getStats();
  assert.equal(stats.lowpassCutoffHz, 3200);
  assert.equal(stats.maxFundamentalHz, 1760);
  assert.equal(stats.safeGainPeakCap, 0.28);
  assert.equal(stats.lowpassGuardCount, 1);
});

test('R2-SFX-01: 以 Web Audio sourceNode.stop(stopAt) 为主时钟，setTimeout 仅作 disconnect() 兜底', async () => {
  const guard = createVoiceGuard({ fadeOutSec: 0.015 });
  const stopCalls = [];
  let disconnectCount = 0;

  const sourceNode = {
    stop(stopAt) {
      stopCalls.push(stopAt);
    },
    disconnect() {
      disconnectCount += 1;
    },
  };

  guard.acquire({
    id: 'chime_1',
    channel: 'overtone',
    nowSec: 4.0,
    nowMs: 4000,
    gainNode: createScheduledGainNode(0.6, 4.0),
    sourceNode,
  });

  guard.release('chime_1', 4.5);

  // 同步阶段：Web Audio 主时钟 stop(stopAt) 立即排程，disconnect 尚未触发
  assert.equal(stopCalls.length, 1);
  assert.ok(Math.abs(stopCalls[0] - (4.5 + MIN_FADE_OUT_SEC)) < 1e-9);
  assert.equal(disconnectCount, 0);
  assert.equal(guard.getStats().audioClockStopCount, 1);

  // 等待延时清理兜底完成 disconnect()
  await delay(30);
  assert.equal(disconnectCount, 1);
  assert.equal(guard.getStats().delayedStopCount, 1);
});

test('R2-BGM-01: bar_quantizer segments 数组在无尽模式高频变速下严格受上限保护', () => {
  assert.equal(DEFAULT_MAX_SEGMENTS, 64);
  assert.equal(MIN_MAX_SEGMENTS, 2);

  // 验证非法/过小 maxSegments 被安全钳制
  const tiny = createBarQuantizer({ maxSegments: 0 });
  assert.equal(tiny.getState().maxSegments, MIN_MAX_SEGMENTS);
  tiny.setBpm(100, 1);
  tiny.setBpm(120, 2);
  tiny.setBpm(140, 3);
  assert.equal(tiny.getState().segmentCount, 2);
  assert.equal(tiny.getState().trimmedSegmentCount, 2);

  // 默认上限 64：模拟无尽模式 1000 次变速切换
  const q = createBarQuantizer({ bpm: 100, beatsPerBar: 4, startTime: 0 });
  let t = 0;
  let prevBeatTime = -Infinity;
  let prevBarTime = -Infinity;
  let prevBarIndex = 0;
  for (let i = 1; i <= 1000; i++) {
    t += 0.37;
    const nextBpm = 92 + ((i * 13) % 52);
    const s = q.setBpm(nextBpm, t);
    assert.ok(
      s.segmentCount <= DEFAULT_MAX_SEGMENTS,
      `segments 越界: ${s.segmentCount} > ${DEFAULT_MAX_SEGMENTS}`
    );
    const queryT = t + 0.05;
    const bt = q.getNextBeatTime(queryT);
    const barT = q.getNextBarTime(queryT);
    const barIdx = q.getBarIndex(queryT);
    assert.ok(Number.isFinite(bt) && bt >= queryT - 1e-12);
    assert.ok(Number.isFinite(barT) && barT >= queryT - 1e-12);
    assert.ok(barIdx >= prevBarIndex);
    prevBeatTime = bt;
    prevBarTime = barT;
    prevBarIndex = barIdx;
  }

  const endState = q.getState();
  assert.equal(endState.segmentCount, DEFAULT_MAX_SEGMENTS);
  assert.equal(endState.trimmedSegmentCount, 1 + 1000 - DEFAULT_MAX_SEGMENTS);

  // reset() cleanly clears history back to 1 segment at new tempo
  const resetState = q.reset({ bpm: 112, startTime: 500 });
  assert.equal(resetState.bpm, 112);
  assert.equal(resetState.startTime, 500);
  assert.equal(resetState.anchorTime, 500);
  assert.equal(resetState.anchorBeat, 0);
  assert.equal(resetState.segmentCount, 1);
});
