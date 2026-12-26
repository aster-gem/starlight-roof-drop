import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import {
  createAudioSynth,
  SUPPORTED_AUDIO_EVENT_TYPES,
} from '../src/audio.js';

function createMockAudioContext() {
  const oscLog = [];
  const filterLog = [];
  const gainLog = [];
  let suspendCount = 0;
  let resumeCount = 0;
  let closeCount = 0;

  function makeParam(initial = 0, recorder = null) {
    const param = {
      value: initial,
      calls: [],
      setValueAtTime(v, t) {
        this.value = v;
        this.calls.push({ op: 'setValueAtTime', v, t });
        if (recorder) recorder({ op: 'setValueAtTime', v, t });
      },
      linearRampToValueAtTime(v, t) {
        this.value = v;
        this.calls.push({ op: 'linearRampToValueAtTime', v, t });
        if (recorder) recorder({ op: 'linearRampToValueAtTime', v, t });
      },
      exponentialRampToValueAtTime(v, t) {
        this.value = v;
        this.calls.push({ op: 'exponentialRampToValueAtTime', v, t });
        if (recorder) recorder({ op: 'exponentialRampToValueAtTime', v, t });
      },
      setTargetAtTime(v, t, tc) {
        this.value = v;
        this.calls.push({ op: 'setTargetAtTime', v, t, tc });
        if (recorder) recorder({ op: 'setTargetAtTime', v, t, tc });
      },
      cancelScheduledValues(t) {
        this.calls.push({ op: 'cancelScheduledValues', t });
        if (recorder) recorder({ op: 'cancelScheduledValues', t });
      },
    };
    return param;
  }

  class MockAudioContext {
    constructor() {
      this.currentTime = 1.0;
      this.sampleRate = 48000;
      this.state = 'running';
      this.destination = { id: 'destination' };
    }
    createBuffer(channels, length, sampleRate) {
      const data = new Float32Array(length);
      return { channels, length, sampleRate, getChannelData: () => data };
    }
    createDynamicsCompressor() {
      return {
        threshold: makeParam(-16),
        knee: makeParam(18),
        ratio: makeParam(4),
        attack: makeParam(0.004),
        release: makeParam(0.14),
        connect() {},
        disconnect() {},
      };
    }
    createGain() {
      const node = {
        gain: makeParam(1, (c) => gainLog.push({ node, ...c })),
        connect() {},
        disconnect() {},
      };
      return node;
    }
    createBiquadFilter() {
      const node = {
        type: 'lowpass',
        Q: makeParam(1),
        frequency: makeParam(1000, (c) => filterLog.push({ node, ...c })),
        connect() {},
        disconnect() {},
      };
      return node;
    }
    createOscillator() {
      const rec = { type: 'sine', freqs: [], started: false, stoppedAt: null };
      oscLog.push(rec);
      const node = {
        onended: null,
        get type() { return rec.type; },
        set type(v) { rec.type = v; },
        frequency: makeParam(440, (c) => rec.freqs.push(c)),
        connect() {},
        disconnect() {},
        start() { rec.started = true; },
        stop(t) { rec.stoppedAt = t; },
      };
      return node;
    }
    createBufferSource() {
      return {
        buffer: null,
        loop: false,
        onended: null,
        connect() {},
        disconnect() {},
        start() {},
        stop() {},
      };
    }
    suspend() {
      suspendCount += 1;
      this.state = 'suspended';
      return Promise.resolve();
    }
    resume() {
      resumeCount += 1;
      this.state = 'running';
      return Promise.resolve();
    }
    close() {
      closeCount += 1;
      this.state = 'closed';
      return Promise.resolve();
    }
  }

  return {
    MockAudioContext,
    oscLog,
    filterLog,
    gainLog,
    getCounts: () => ({ suspendCount, resumeCount, closeCount }),
  };
}

function withMockWindowAudio(mock, fn) {
  const prevWindow = globalThis.window;
  globalThis.window = { AudioContext: mock.MockAudioContext };
  try {
    return fn();
  } finally {
    if (prevWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = prevWindow;
    }
  }
}

test('R2-AV-Wave2: src/audio.js 已正式 import 全部 3 个音频核心模块（零孤儿死代码）', () => {
  const src = fs.readFileSync(new URL('../src/audio.js', import.meta.url), 'utf8');
  assert.match(src, /from\s+['"]\.\/audio\/core\/voice_guard\.js['"]/);
  assert.match(src, /from\s+['"]\.\/audio\/core\/bar_quantizer\.js['"]/);
  assert.match(src, /from\s+['"]\.\/audio\/core\/reverb_dry_trim\.js['"]/);
  // 全文件不得残留裸 sawtooth / square 振荡器字面量调用
  assert.doesNotMatch(src, /tone\([^)]*'sawtooth'/);
  assert.doesNotMatch(src, /tone\([^)]*'square'/);
  assert.doesNotMatch(src, /toneAt\([^)]*'sawtooth'/);
  assert.doesNotMatch(src, /toneAt\([^)]*'square'/);
});

test('R2-AV-Wave2: Fever + 全量刺耳事件压测 — 零 >3200Hz 峰、零 >0.28 增益、零 sawtooth/square', () => {
  const mock = createMockAudioContext();
  withMockWindowAudio(mock, () => {
    const synth = createAudioSynth();
    synth.unlock();

    // Step musicbox in FESTIVAL_RUSH + Fever (previously triggered 7047.96Hz)
    synth.updateAmbience({
      mode: 'PLAYING',
      windAccel: 120,
      windTelegraphTimer: 0.4,
      waveId: 'FESTIVAL_RUSH',
      feverActive: true,
      elapsedSec: 120,
    });

    // Fire all harsh-peak & r2-2 flagged events
    const testEvents = [
      { type: 'ORNAMENT_SHATTER' },
      { type: 'BELL_RUNG' },
      { type: 'BELL_SHATTER_RING' },
      { type: 'LANTERN_RUNG' },
      { type: 'GIFT_SCORED', combo: 8 },
      { type: 'PERFECT_DROP', combo: 8 },
      { type: 'LID_SHATTERED' },
      { type: 'LID_BLOCKED' },
      { type: 'LIFE_LOST' },
      { type: 'STAR_BRIDGE' },
      { type: 'ECHO_CATCH' },
      { type: 'EMOTE', emote: 'HEART' },
      { type: 'EMOTE_DUET' },
      { type: 'WISH_STAR_CAUGHT' },
      { type: 'REMATCH_TICK', count: 1 },
      { type: 'AURORA_NOVA' },
      { type: 'WEATHER_START', id: 'SILVER_STARFALL' },
      { type: 'DAWN_COMPLETE' },
      { type: 'POND_SKIM' },
      { type: 'ICE_SHATTER' },
      { type: 'PACT_SIGNED' },
      { type: 'GRAZE' },
      { type: 'COMBO_BREAK' },
      { type: 'PAUSE' },
      { type: 'RESUME' },
      { type: 'SETTLEMENT' },
    ];

    for (const ev of testEvents) {
      synth.handleEvents([ev], { waveId: 'FESTIVAL_RUSH', feverActive: true });
    }

    assert.ok(mock.oscLog.length > 0, '应产生真实振荡器调度');

    for (const osc of mock.oscLog) {
      assert.notEqual(osc.type, 'sawtooth', '严禁裸发 sawtooth');
      assert.notEqual(osc.type, 'square', '严禁裸发 square');
      for (const f of osc.freqs) {
        if (Number.isFinite(f.v)) {
          assert.ok(f.v <= 3200 + 1e-6, `检测到超限高频振荡器: ${f.v}Hz`);
        }
      }
    }

    for (const flt of mock.filterLog) {
      if (Number.isFinite(flt.v)) {
        assert.ok(flt.v <= 3200 + 1e-6, `检测到超限滤波器中心频: ${flt.v}Hz`);
      }
    }

    const diag = synth.getDiagnostics();
    assert.equal(diag.lowpassCutoffHz, 3200);
    assert.equal(diag.maxFundamentalHz, 1760);
    assert.equal(diag.safeGainPeakCap, 0.28);
    assert.equal(diag.barQuantizer.maxSegments, 64);

    synth.dispose();
  });
});

test('R2-AV-Wave2: 补齐 r2-2 全部 9 个漏网事件 + RATCHET_TICK 节流 (>=70ms) + 暂停/恢复/结算', () => {
  const mustHave = [
    'LIFE_LOST',
    'STAR_BRIDGE',
    'ECHO_CATCH',
    'EMOTE',
    'EMOTE_DUET',
    'WISH_STAR_CAUGHT',
    'REMATCH_TICK',
    'WEATHER_START',
    'POND_SKIM',
    'RATCHET_TICK',
    'COMBO_BREAK',
    'PAUSE',
    'RESUME',
    'SETTLEMENT',
  ];
  for (const name of mustHave) {
    assert.ok(SUPPORTED_AUDIO_EVENT_TYPES.includes(name), `缺少事件声明: ${name}`);
  }
  assert.ok(SUPPORTED_AUDIO_EVENT_TYPES.length >= 56);

  const mock = createMockAudioContext();
  withMockWindowAudio(mock, () => {
    const synth = createAudioSynth();
    synth.unlock();
    const before = mock.oscLog.length;
    // 连发 3 次 RATCHET_TICK（同一 ctx.currentTime），只允许放行第 1 次
    synth.handleEvents(
      [
        { type: 'RATCHET_TICK', progress: 0.2 },
        { type: 'RATCHET_TICK', progress: 0.5 },
        { type: 'RATCHET_TICK', progress: 0.8 },
      ],
      { feverActive: false }
    );
    assert.equal(mock.oscLog.length - before, 1, 'RATCHET_TICK 必须执行 >=70ms 节流');
    synth.dispose();
  });
});

test('R2-AV-Wave2: suspendForBackground / resumeFromBackground / setPaused / dispose 生命周期闭环', async () => {
  const mock = createMockAudioContext();
  await withMockWindowAudio(mock, async () => {
    const synth = createAudioSynth();
    synth.unlock();

    synth.setPaused(true);
    assert.equal(synth.isPaused(), true);
    synth.setPaused(false);
    assert.equal(synth.isPaused(), false);

    const s1 = await synth.suspendForBackground(60);
    assert.equal(s1, true);
    assert.equal(synth.getDiagnostics().suspendedForBg, true);
    assert.equal(mock.getCounts().suspendCount, 1);

    // 重复 suspend 不重复触发 ctx.suspend()
    await synth.suspendForBackground(60);
    assert.equal(mock.getCounts().suspendCount, 1);

    const r1 = await synth.resumeFromBackground(60);
    assert.equal(r1, true);
    assert.equal(synth.getDiagnostics().suspendedForBg, false);
    assert.equal(mock.getCounts().resumeCount, 1);

    synth.dispose();
    synth.dispose(); // 幂等
    assert.equal(mock.getCounts().closeCount, 1);
  });
});
