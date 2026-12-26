import test from 'node:test';
import assert from 'node:assert/strict';
import { setTimeout as delay } from 'node:timers/promises';

import {
  createVoiceGuard,
  MAX_ACTIVE_VOICES,
  MIN_FADE_OUT_SEC,
} from '../src/audio/core/voice_guard.js';

function createMockGainNode(initialValue = 0.8, currentTime = 1.0) {
  const calls = [];
  return {
    context: { currentTime },
    calls,
    gain: {
      value: initialValue,
      cancelScheduledValues(t) {
        calls.push({ op: 'cancelScheduledValues', t });
      },
      setValueAtTime(v, t) {
        calls.push({ op: 'setValueAtTime', v, t });
      },
      linearRampToValueAtTime(v, t) {
        calls.push({ op: 'linearRampToValueAtTime', v, t });
      },
    },
  };
}

function createMockVoice(id, { priority = 0, startedAt = 0, initialGain = 0.8 } = {}) {
  const gainNode = createMockGainNode(initialGain, startedAt);
  const stopCalls = [];
  const stopFn = (stopAt) => {
    stopCalls.push({ stopAt, atMs: Date.now() });
  };
  return {
    id,
    priority,
    startedAt,
    gainNode,
    stopFn,
    stopCalls,
  };
}

test('60 音符连发压测：峰值活跃数严格 <= 18，且全部淘汰/拒收声部经 >=15ms 线性淡出回收，零硬截断', async () => {
  const guard = createVoiceGuard({ maxVoices: 18, fadeOutSec: 0.015 });
  const voices = [];

  for (let i = 0; i < 60; i++) {
    const voice = createMockVoice(`n_${i}`, {
      priority: i % 3,
      startedAt: i * 0.01,
      initialGain: 0.75,
    });
    voices.push(voice);
    guard.acquire(voice);

    const stats = guard.getStats();
    assert.ok(stats.active <= MAX_ACTIVE_VOICES, `活跃声部超出上限: ${stats.active}`);
    assert.ok(stats.peakActive <= MAX_ACTIVE_VOICES, `峰值声部超出上限: ${stats.peakActive}`);
  }

  // 同步阶段严禁直接硬 stop()
  const syncStopTotal = voices.reduce((acc, v) => acc + v.stopCalls.length, 0);
  assert.equal(syncStopTotal, 0, '严禁在 acquire 淘汰瞬间同步硬 stop()');

  const statsAfterBurst = guard.getStats();
  assert.equal(statsAfterBurst.active, 18);
  assert.equal(statsAfterBurst.peakActive, 18);
  assert.equal(
    statsAfterBurst.totalAcquired + statsAfterBurst.totalRejected,
    60,
    '所有 60 个请求必须被明确接纳或按低优先级拒收'
  );
  assert.equal(
    statsAfterBurst.totalEvicted,
    statsAfterBurst.totalAcquired - 18,
    '淘汰数必须等于接纳总数减去活跃上限'
  );
  assert.equal(
    statsAfterBurst.fadeOutCount,
    statsAfterBurst.totalEvicted + statsAfterBurst.totalRejected,
    '所有被淘汰或拒收声部必须执行线性淡出'
  );
  assert.equal(statsAfterBurst.hardStopCount, 0);

  // 所有被淘汰/拒收的声部都必须执行 cancelScheduledValues -> setValueAtTime -> linearRampToValueAtTime(0, now + fadeOutSec)
  const fadedVoices = voices.filter((v) => v.gainNode.calls.length > 0);
  assert.equal(fadedVoices.length, statsAfterBurst.fadeOutCount);
  for (const v of fadedVoices) {
    const ops = v.gainNode.calls.map((c) => c.op);
    assert.deepEqual(ops, [
      'cancelScheduledValues',
      'setValueAtTime',
      'linearRampToValueAtTime',
    ]);
    const ramp = v.gainNode.calls[2];
    const set = v.gainNode.calls[1];
    assert.equal(ramp.v, 0);
    assert.ok(
      ramp.t - set.t >= MIN_FADE_OUT_SEC - 1e-9,
      `淡出时长不足 15ms: ${ramp.t - set.t}`
    );
  }

  // 等待延时 stop 触发
  await delay(30);
  const delayedStopTotal = voices.reduce((acc, v) => acc + v.stopCalls.length, 0);
  assert.equal(
    delayedStopTotal,
    statsAfterBurst.fadeOutCount,
    '所有被淘汰/拒收声部应在淡出后完成延时 stop'
  );
});

test('优先级保护：高优先级声部不被低优先级新声部挤掉；同级按最早 startedAt 淘汰', () => {
  const guard = createVoiceGuard({ maxVoices: 18, fadeOutSec: 0.015 });

  // 填满 18 个高优先级声部
  for (let i = 0; i < 18; i++) {
    const res = guard.acquire(
      createMockVoice(`hi_${i}`, { priority: 10, startedAt: 1 + i * 0.01 })
    );
    assert.equal(res.accepted, true);
  }

  // 低优先级尝试入池：不得挤掉高优先级
  const lowVoice = createMockVoice('low_intruder', { priority: 1, startedAt: 2.0 });
  const lowRes = guard.acquire(lowVoice);
  assert.equal(lowRes.accepted, false);
  assert.equal(lowRes.reason, 'lower_priority');
  assert.equal(lowRes.evictedId, null);
  assert.equal(lowVoice.gainNode.calls[2].op, 'linearRampToValueAtTime');

  // 高优先级入池：应淘汰最早 startedAt 的 hi_0
  const hiNew = createMockVoice('hi_new', { priority: 10, startedAt: 3.0 });
  const hiRes = guard.acquire(hiNew);
  assert.equal(hiRes.accepted, true);
  assert.equal(hiRes.evictedId, 'hi_0');

  const stats = guard.getStats();
  assert.equal(stats.active, 18);
  assert.equal(stats.totalRejected, 1);
  assert.equal(stats.totalEvicted, 1);
});

test('release(id) 与 releaseAll(nowSec) 均执行淡出回收，fadeOutSec 下限锁定 15ms', async () => {
  // 故意传入过小的 fadeOutSec，守卫应强制钳制到 >= 0.015s
  const guard = createVoiceGuard({ maxVoices: 4, fadeOutSec: 0.002 });
  assert.equal(guard.getStats().fadeOutSec, MIN_FADE_OUT_SEC);

  const v1 = createMockVoice('v1', { priority: 1, startedAt: 0.1 });
  const v2 = createMockVoice('v2', { priority: 2, startedAt: 0.2 });
  const v3 = createMockVoice('v3', { priority: 3, startedAt: 0.3 });

  guard.acquire(v1);
  guard.acquire(v2);
  guard.acquire(v3);

  assert.equal(guard.release('v2', 1.5), true);
  assert.equal(guard.release('v2', 1.6), false); // 幂等
  assert.equal(v2.gainNode.calls[2].t - v2.gainNode.calls[1].t >= 0.015 - 1e-9, true);
  assert.equal(v2.stopCalls.length, 0);

  const releasedCount = guard.releaseAll(2.0);
  assert.equal(releasedCount, 2);
  assert.equal(guard.getStats().active, 0);
  assert.equal(guard.getStats().totalReleased, 3);
  assert.equal(guard.getStats().fadeOutCount, 3);

  await delay(30);
  assert.equal(guard.getStats().delayedStopCount, 3);
});
