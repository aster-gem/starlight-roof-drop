import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

import {
  TOTAL_STEPS,
  PHRASE_LENGTH,
  DEFAULT_STEP_SEC,
  SAFE_SCORE_MAX_HZ,
  PHRASE_IDS,
  FEVER_PENTATONIC_HZ,
  SCORE_BOOK,
  foldMusicalHz,
  getOrchestrationStep,
} from '../src/audio/stems/score_book.js';

import {
  STEM_IDS,
  DUCK_PROFILES,
  createCozyCabinImpulse,
  createStemMixer,
} from '../src/audio/stems/stem_mixer.js';

import {
  LAYER_IDS,
  PAUSED_LOWPASS_HZ,
  PAUSED_GAIN_SCALE,
  GAME_OVER_CHORD_HZ,
  DAWN_FINISH_RITARDANDO_STEPS,
  resolveMusicLayer,
  createBgmStateMachine,
} from '../src/audio/stems/bgm_state_machine.js';

import { createBarQuantizer, DEFAULT_MAX_SEGMENTS } from '../src/audio/core/bar_quantizer.js';
import { createReverbDryTrimController } from '../src/audio/core/reverb_dry_trim.js';
import { SAFE_LOWPASS_CUTOFF_HZ } from '../src/audio/core/voice_guard.js';
import { createAudioSynth } from '../src/audio.js';
import {
  createInputBuffer,
  queueInput,
  stepInputBuffer,
} from '../src/world/feel/input_buffer.js';

// ---------------------------------------------------------------------------
// Minimal Web Audio Mock for Node tests (records AudioParam events & nodes)
// ---------------------------------------------------------------------------
function createMockParam(initial = 0) {
  const events = [];
  const param = {
    value: initial,
    events,
    setValueAtTime(v, t) {
      events.push({ op: 'set', v, t });
      this.value = v;
    },
    linearRampToValueAtTime(v, t) {
      events.push({ op: 'linear', v, t });
      this.value = v;
    },
    exponentialRampToValueAtTime(v, t) {
      events.push({ op: 'exp', v, t });
      this.value = v;
    },
    setTargetAtTime(v, t, tc) {
      events.push({ op: 'target', v, t, tc });
      this.value = v;
    },
    cancelScheduledValues(t) {
      events.push({ op: 'cancel', t });
    },
  };
  return param;
}

function createMockAudioContext({ withConvolver = true, sampleRate = 48000 } = {}) {
  const created = {
    gains: [],
    filters: [],
    oscillators: [],
    bufferSources: [],
    convolvers: [],
    panners: [],
    compressors: [],
  };

  const ctx = {
    sampleRate,
    currentTime: 0,
    state: 'running',
    destination: { kind: 'destination', connect() {}, disconnect() {} },
    created,
    resume() {
      this.state = 'running';
      return Promise.resolve();
    },
    suspend() {
      this.state = 'suspended';
      return Promise.resolve();
    },
    close() {
      this.state = 'closed';
      return Promise.resolve();
    },
    createGain() {
      const node = { kind: 'gain', gain: createMockParam(1), connect() {}, disconnect() {} };
      created.gains.push(node);
      return node;
    },
    createBiquadFilter() {
      const node = {
        kind: 'filter',
        type: 'lowpass',
        frequency: createMockParam(1000),
        Q: createMockParam(0.707),
        connect() {},
        disconnect() {},
      };
      created.filters.push(node);
      return node;
    },
    createStereoPanner() {
      const node = { kind: 'panner', pan: createMockParam(0), connect() {}, disconnect() {} };
      created.panners.push(node);
      return node;
    },
    createDynamicsCompressor() {
      const node = {
        kind: 'compressor',
        threshold: createMockParam(-14),
        knee: createMockParam(20),
        ratio: createMockParam(3.2),
        attack: createMockParam(0.008),
        release: createMockParam(0.18),
        connect() {},
        disconnect() {},
      };
      created.compressors.push(node);
      return node;
    },
    createWaveShaper() {
      return { kind: 'waveshaper', curve: null, oversample: 'none', connect() {}, disconnect() {} };
    },
    createBuffer(channels, length, sr) {
      const data = Array.from({ length: channels }, () => new Float32Array(length));
      return {
        numberOfChannels: channels,
        length,
        sampleRate: sr,
        getChannelData: (ch) => data[ch],
      };
    },
    createOscillator() {
      const node = {
        kind: 'osc',
        type: 'sine',
        frequency: createMockParam(440),
        startedAt: null,
        stoppedAt: null,
        onended: null,
        connect() {},
        disconnect() {},
        start(t = 0) { this.startedAt = t; },
        stop(t = 0) { this.stoppedAt = t; },
      };
      created.oscillators.push(node);
      return node;
    },
    createBufferSource() {
      const node = {
        kind: 'bufferSource',
        buffer: null,
        loop: false,
        startedAt: null,
        stoppedAt: null,
        onended: null,
        connect() {},
        disconnect() {},
        start(t = 0) { this.startedAt = t; },
        stop(t = 0) { this.stoppedAt = t; },
      };
      created.bufferSources.push(node);
      return node;
    },
  };

  if (withConvolver) {
    ctx.createConvolver = function createConvolver() {
      const node = { kind: 'convolver', buffer: null, normalize: true, connect() {}, disconnect() {} };
      created.convolvers.push(node);
      return node;
    };
  }

  return ctx;
}

function phraseSignature(phrase) {
  return phrase.steps.map((st, idx) => {
    const mel = st.melody ?? '-';
    const bas = st.bass ?? '-';
    const cnt = st.counter ?? '-';
    return `${idx}:${mel}|${bas}|${cnt}`;
  });
}

// ---------------------------------------------------------------------------
// 1. score_book.js
// ---------------------------------------------------------------------------
test('R6-SCORE 1. 96 steps (>= 28s), 6 phrases, and all 5 stems non-empty in CHORUS_C', () => {
  assert.equal(TOTAL_STEPS, 96);
  assert.equal(PHRASE_IDS.length, 6);
  assert.equal(SCORE_BOOK.length, 6);
  assert.ok(TOTAL_STEPS * DEFAULT_STEP_SEC >= 28, `expected loop >= 28s, got ${TOTAL_STEPS * DEFAULT_STEP_SEC}`);

  for (const phrase of SCORE_BOOK) {
    assert.equal(phrase.steps.length, PHRASE_LENGTH);
  }

  const chorusCounts = { bass: 0, pad: 0, melody: 0, counter: 0, perc: 0 };
  for (let s = 64; s < 80; s++) {
    const st = getOrchestrationStep(s, { waveId: 'FESTIVAL_RUSH', feverActive: false });
    assert.equal(st.phraseId, 'CHORUS_C');
    for (const key of Object.keys(chorusCounts)) {
      if (st[key] !== null && st[key] !== undefined) chorusCounts[key]++;
    }
  }
  for (const [stem, count] of Object.entries(chorusCounts)) {
    assert.ok(count > 0, `CHORUS_C stem "${stem}" must have non-empty events`);
  }
});

test('R6-SCORE 2. Adjacent phrases have < 70% overlap', () => {
  for (let i = 0; i < SCORE_BOOK.length - 1; i++) {
    const a = phraseSignature(SCORE_BOOK[i]);
    const b = phraseSignature(SCORE_BOOK[i + 1]);
    let same = 0;
    for (let s = 0; s < PHRASE_LENGTH; s++) {
      if (a[s] === b[s]) same++;
    }
    const overlap = same / PHRASE_LENGTH;
    assert.ok(
      overlap < 0.7,
      `Phrases ${SCORE_BOOK[i].id} and ${SCORE_BOOK[i + 1].id} overlap too high: ${(overlap * 100).toFixed(1)}%`,
    );
  }
});

test('R6-SCORE 3. foldMusicalHz octave-folds safely <= 1760Hz and FEVER_PENTATONIC_HZ is 8 ascending < 1760Hz', () => {
  assert.equal(foldMusicalHz(0), null);
  assert.equal(foldMusicalHz(-440), null);
  assert.equal(foldMusicalHz(NaN), null);
  assert.equal(foldMusicalHz(Infinity), null);

  for (const raw of [440, 1760, 1975.53, 2637.02, 3520, 7040]) {
    const folded = foldMusicalHz(raw, SAFE_SCORE_MAX_HZ);
    assert.ok(folded !== null && folded > 0 && folded <= SAFE_SCORE_MAX_HZ);
    // Exact power-of-two octave ratio
    const ratio = raw / folded;
    const octaves = Math.log2(ratio);
    assert.ok(Math.abs(octaves - Math.round(octaves)) < 1e-3, `ratio ${ratio} should be 2^k for raw=${raw}`);
  }

  assert.equal(FEVER_PENTATONIC_HZ.length, 8);
  for (let i = 0; i < FEVER_PENTATONIC_HZ.length; i++) {
    assert.ok(FEVER_PENTATONIC_HZ[i] < SAFE_SCORE_MAX_HZ);
    if (i > 0) {
      assert.ok(FEVER_PENTATONIC_HZ[i] > FEVER_PENTATONIC_HZ[i - 1], 'FEVER_PENTATONIC_HZ must be strictly ascending');
    }
  }
});

test('R6-SCORE 4. POLAR_SQUALL applies Dorian minorMode color and micro-swing/accent vary by step', () => {
  const majorStep = getOrchestrationStep(16, { waveId: 'FESTIVAL_RUSH', weatherId: null });
  const squallStep = getOrchestrationStep(16, { waveId: 'FESTIVAL_RUSH', weatherId: 'POLAR_SQUALL' });
  assert.equal(majorStep.minorMode, false);
  assert.equal(squallStep.minorMode, true);
  assert.ok(squallStep.pad.chordName.includes('dor'));

  const evenStep = getOrchestrationStep(16, { waveId: 'FESTIVAL_RUSH' });
  const oddStep = getOrchestrationStep(17, { waveId: 'FESTIVAL_RUSH' });
  assert.equal(evenStep.swingOffsetSec, 0);
  assert.ok(oddStep.swingOffsetSec > 0);
  assert.ok(evenStep.beatAccent > oddStep.beatAccent);
});

// ---------------------------------------------------------------------------
// 2. stem_mixer.js
// ---------------------------------------------------------------------------
test('R6-MIXER 1. 7+1 buses, stereo cozy cabin IR, wet+dry=1, and safe fallback without createConvolver', () => {
  const ctx = createMockAudioContext({ withConvolver: true });
  const trim = createReverbDryTrimController();
  const mixer = createStemMixer(ctx, trim);

  for (const name of [
    'musicBassBus',
    'musicPadBus',
    'musicMelodyBus',
    'musicCounterBus',
    'musicPercBus',
    'ambienceBus',
    'sfxBus',
    'reverbSendBus',
  ]) {
    assert.ok(mixer[name], `missing bus ${name}`);
  }
  assert.equal(STEM_IDS.length, 7);
  assert.equal(ctx.created.convolvers.length, 2);

  const states = mixer.getStemStates();
  assert.ok(states.wetGain >= 0.14 && states.wetGain <= 0.36);
  assert.ok(states.dryGain >= 0.64 && states.dryGain <= 0.86);
  assert.ok(Math.abs(states.wetGain + states.dryGain - 1.0) < 1e-5);

  const ir = createCozyCabinImpulse(ctx, 1.35);
  assert.equal(ir.numberOfChannels, 2);
  const left = ir.getChannelData(0);
  assert.ok(Math.abs(left[left.length - 1]) < 1e-3, 'IR tail must fade to zero');

  // Headless fallback without createConvolver
  const headlessCtx = createMockAudioContext({ withConvolver: false });
  const headlessMixer = createStemMixer(headlessCtx, createReverbDryTrimController());
  assert.equal(headlessMixer.getStemStates().hasConvolver, false);
  assert.ok(headlessMixer.musicMelodyBus);
  headlessMixer.dispose();
  mixer.dispose();
});

test('R6-MIXER 2. Mute/Solo isolation and master lowpass clamp <= 3200Hz', () => {
  const ctx = createMockAudioContext();
  const mixer = createStemMixer(ctx, createReverbDryTrimController());

  assert.equal(mixer.setStemMute('melody', true), true);
  assert.equal(mixer.getStemStates().stems.melody.audible, false);
  assert.equal(mixer.getStemStates().stems.melody.effectiveGain, 0);

  assert.equal(mixer.setStemSolo('bass'), true);
  const soloStates = mixer.getStemStates().stems;
  for (const id of STEM_IDS) {
    assert.equal(soloStates[id].audible, id === 'bass');
    assert.equal(soloStates[id].effectiveGain > 0, id === 'bass');
  }

  assert.equal(mixer.setStemSolo(null), true);
  assert.equal(mixer.getStemStates().stems.melody.audible, false, 'mute preserved after clearing solo');
  assert.equal(mixer.getStemStates().stems.bass.audible, true);

  const clamped = mixer.setMasterLowpassHz(9999);
  assert.ok(clamped <= SAFE_LOWPASS_CUTOFF_HZ);
  assert.ok(mixer.getStemStates().masterLowpassHz <= 3200);
  mixer.dispose();
});

test('R6-MIXER 3. triggerDuck(medium|heavy) never ducks bass/perc/sfx', () => {
  const ctx = createMockAudioContext();
  const mixer = createStemMixer(ctx, createReverbDryTrimController());

  for (const level of ['medium', 'heavy']) {
    const res = mixer.triggerDuck(level);
    const states = mixer.getStemStates().stems;
    const expected = DUCK_PROFILES[level].targets;

    for (const untouched of ['bass', 'perc', 'sfx']) {
      assert.equal(res.targets[untouched], 1.0);
      assert.equal(states[untouched].duckFactor, 1.0, `${level} must not duck ${untouched}`);
    }
    assert.equal(states.pad.duckFactor, expected.pad);
    assert.equal(states.melody.duckFactor, expected.melody);
    assert.equal(states.counter.duckFactor, expected.counter);
    assert.equal(states.ambience.duckFactor, expected.ambience);
  }
  mixer.dispose();
});

// ---------------------------------------------------------------------------
// 3. bgm_state_machine.js
// ---------------------------------------------------------------------------
test('R6-FSM 1. All 11 layers including PAUSED 620Hz, DAWN_FINISH bar align, GAME_OVER chord', () => {
  assert.equal(LAYER_IDS.length, 11);

  const samples = [
    { mode: 'TITLE' },
    { mode: 'PLAYING', waveId: 'QUIET_VILLAGE' },
    { mode: 'PLAYING', waveId: 'GUSTY_RIDGE' },
    { mode: 'PLAYING', waveId: 'FESTIVAL_RUSH' },
    { mode: 'PLAYING', waveId: 'FESTIVAL_RUSH', feverActive: true },
    { mode: 'PLAYING', waveId: 'GUSTY_RIDGE', weatherId: 'POLAR_SQUALL' },
    { mode: 'PLAYING', waveId: 'GUSTY_RIDGE', weatherId: 'SILVER_STARFALL' },
    { mode: 'PLAYING', waveId: 'FESTIVAL_RUSH', weatherId: 'CHIMNEY_RUSH' },
    { mode: 'PAUSED' },
    { mode: 'DAWN_FINISH' },
    { mode: 'GAME_OVER' },
  ];

  const seen = new Set();
  for (const s of samples) {
    const layer = resolveMusicLayer(s);
    seen.add(layer.layerId);
    assert.ok(layer.lowpassHz <= 3200);
    assert.ok(layer.stepSec > 0);
  }
  for (const id of LAYER_IDS) {
    assert.ok(seen.has(id), `missing layer ${id}`);
  }

  const paused = resolveMusicLayer({ mode: 'PAUSED' });
  assert.equal(paused.lowpassHz, PAUSED_LOWPASS_HZ);
  assert.equal(paused.lowpassHz, 620);
  assert.equal(paused.gainScale, PAUSED_GAIN_SCALE);

  const dawn = resolveMusicLayer({ mode: 'DAWN_FINISH' });
  assert.equal(dawn.quantize, 'bar_start_align');
  assert.equal(dawn.resetSeqStep, true);
  assert.equal(dawn.ritardando, true);

  const over = resolveMusicLayer({ mode: 'GAME_OVER' });
  assert.deepEqual(over.endingChordHz, GAME_OVER_CHORD_HZ);
  assert.equal(over.endingChordHz.length, 4);

  const quantizer = createBarQuantizer({ bpm: 100, beatsPerBar: 4, startTime: 0, maxSegments: DEFAULT_MAX_SEGMENTS });
  const fsm = createBgmStateMachine(quantizer);
  assert.equal(fsm.getDawnRitardandoStepSec(0), DAWN_FINISH_RITARDANDO_STEPS[0]);
  assert.ok(fsm.getDawnRitardandoStepSec(99) >= DAWN_FINISH_RITARDANDO_STEPS[0]);
});

test('R6-FSM 2. 200 deterministic pseudo-random transitions never throw and keep maxSegments <= 64', () => {
  const quantizer = createBarQuantizer({ bpm: 90, beatsPerBar: 4, startTime: 0, maxSegments: DEFAULT_MAX_SEGMENTS });
  const fsm = createBgmStateMachine(quantizer);
  const waves = ['QUIET_VILLAGE', 'GUSTY_RIDGE', 'FESTIVAL_RUSH'];
  const weathers = [null, 'POLAR_SQUALL', 'SILVER_STARFALL', 'CHIMNEY_RUSH'];
  let seed = 0x12345678;
  const nextRand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  let t = 0;
  for (let i = 0; i < 200; i++) {
    t += 0.25 + nextRand() * 1.1;
    const state = {
      mode: i % 37 === 0 ? 'PAUSED' : 'PLAYING',
      waveId: waves[Math.floor(nextRand() * waves.length)],
      weatherId: weathers[Math.floor(nextRand() * weathers.length)],
      feverActive: nextRand() < 0.2,
    };
    fsm.requestState(state, t);
    fsm.tick(t);
    const barState = quantizer.getState();
    assert.ok(
      barState.segmentCount <= DEFAULT_MAX_SEGMENTS && barState.segmentCount <= 64,
      `segmentCount exceeded 64 at iter ${i}: ${barState.segmentCount}`,
    );
  }
});

// ---------------------------------------------------------------------------
// 4. src/audio.js & src/main.js wiring + P0 inputState.cooldown regression
// ---------------------------------------------------------------------------
test('R6-AUDIO 1. Event wiring (DIAL_CLICK, GOLDEN_WISH, COMBO_BREAK, SETTLEMENT dedupe, RATCHET_TICK forgeWarn, LID_SHATTERED, POLAR_SQUALL wind cap)', () => {
  const prevWindow = globalThis.window;
  const mockCtx = createMockAudioContext({ withConvolver: true });
  globalThis.window = {
    AudioContext: function MockAudioContext() { return mockCtx; },
  };

  try {
    const synth = createAudioSynth();
    synth.unlock();
    const mixer = synth.getStemMixer();
    assert.ok(mixer, 'unlocked audio synth must expose getStemMixer()');

    // DIAL_CLICK 4-step pitches
    const beforeDialOsc = mockCtx.created.oscillators.length;
    for (let idx = 0; idx < 4; idx++) {
      synth.handleEvents([{ type: 'DIAL_CLICK', index: idx }], { mode: 'PLAYING' });
    }
    const dialFreqs = mockCtx.created.oscillators
      .slice(beforeDialOsc)
      .map((o) => o.frequency.events[0]?.v ?? o.frequency.value);
    assert.deepEqual(dialFreqs.slice(0, 4), [293.66, 329.63, 392.0, 440.0]);

    // GOLDEN_WISH triggers duck + harp oscillators
    const beforeWishOsc = mockCtx.created.oscillators.length;
    synth.handleEvents([{ type: 'GIFT_SCORED', chimneyType: 'GOLDEN_WISH', combo: 2 }], { mode: 'PLAYING' });
    assert.ok(mockCtx.created.oscillators.length > beforeWishOsc + 1, 'GOLDEN_WISH should layer harp harmonics');
    assert.equal(mixer.getStemStates().stems.bass.duckFactor, 1.0);

    // RATCHET_TICK with forgeWarn
    const beforeRatchetOsc = mockCtx.created.oscillators.length;
    synth.handleEvents([{ type: 'RATCHET_TICK', progress: 0.9, forgeWarn: true }], { mode: 'PLAYING' });
    assert.ok(mockCtx.created.oscillators.length > beforeRatchetOsc, 'RATCHET_TICK forgeWarn should emit warning tones');

    // LID_SHATTERED ice crystal micro-layer
    const beforeLidOsc = mockCtx.created.oscillators.length;
    synth.handleEvents([{ type: 'LID_SHATTERED' }], { mode: 'PLAYING' });
    assert.ok(mockCtx.created.oscillators.length > beforeLidOsc, 'LID_SHATTERED should play ice crystal layer');

    // COMBO_BREAK (prevCombo >= 3)
    const beforeBreakOsc = mockCtx.created.oscillators.length;
    synth.handleEvents([{ type: 'COMBO_BREAK', prevCombo: 4 }], { mode: 'PLAYING' });
    assert.ok(mockCtx.created.oscillators.length > beforeBreakOsc, 'COMBO_BREAK should emit audible cue');

    // SETTLEMENT dedupe after DAWN_COMPLETE
    synth.handleEvents([{ type: 'DAWN_COMPLETE' }], { mode: 'GAME_OVER' });
    const afterDawnOsc = mockCtx.created.oscillators.length;
    synth.handleEvents([{ type: 'SETTLEMENT' }], { mode: 'GAME_OVER' });
    assert.equal(mockCtx.created.oscillators.length, afterDawnOsc, 'same-frame SETTLEMENT after DAWN_COMPLETE must be deduped');

    // POLAR_SQUALL wind gain cap <= 0.11 & Q <= 2.1
    synth.updateAmbience({
      mode: 'PLAYING',
      windAccel: 300,
      windTelegraphTimer: 1,
      waveId: 'FESTIVAL_RUSH',
      weatherId: 'POLAR_SQUALL',
      feverActive: false,
    });
    const windTargets = mockCtx.created.gains
      .flatMap((g) => g.gain.events)
      .filter((e) => e.op === 'target' && e.tc === 0.12);
    assert.ok(windTargets.length > 0, 'windGain target ramp should be scheduled');
    const latestWindLevel = windTargets[windTargets.length - 1].v;
    assert.ok(latestWindLevel <= 0.11, `POLAR_SQUALL wind level must be <= 0.11, got ${latestWindLevel}`);

    const windQTargets = mockCtx.created.filters
      .flatMap((f) => f.Q.events)
      .filter((e) => e.op === 'target' && e.tc === 0.16);
    assert.ok(windQTargets.length > 0);
    assert.ok(windQTargets[windQTargets.length - 1].v <= 2.1, 'POLAR_SQUALL wind Q must be <= 2.1');

    synth.dispose?.();
  } finally {
    if (prevWindow === undefined) {
      delete globalThis.window;
    } else {
      globalThis.window = prevWindow;
    }
  }
});

test('R6-MAIN 1. Static regression: no dropCooldown left, cooldown & audio events wired in src/main.js', () => {
  const mainPath = path.resolve(process.cwd(), 'src/main.js');
  const src = fs.readFileSync(mainPath, 'utf8');

  assert.equal(/\bdropCooldown\b/.test(src), false, 'src/main.js must not contain stale dropCooldown');
  assert.match(src, /stepInputBuffer\([\s\S]*?state\.inputState\.cooldown/, 'stepInputBuffer must read state.inputState.cooldown');
  assert.match(src, /type:\s*'DIAL_CLICK'/, 'src/main.js must wire DIAL_CLICK');
  assert.match(src, /forgeWarn:\s*Boolean\(ratchetStep\.forgeWarn\)/, 'src/main.js must pass forgeWarn on RATCHET_TICK');
  assert.match(src, /overcharged:\s*Boolean\(ratchetStep\.overcharged\)/, 'src/main.js must pass overcharged on RATCHET_TICK');
  assert.match(src, /prevCombo\s*>=\s*3[\s\S]*?type:\s*'COMBO_BREAK'/, 'src/main.js must guard COMBO_BREAK with prevCombo >= 3');
  assert.match(src, /setWeatherForTest[\s\S]*?type:\s*'WEATHER_START'/, 'setWeatherForTest must dispatch WEATHER_START to audio');
});

test('R6-MAIN 2. Behavioral P0 regression: real state.inputState.cooldown gates consumption while undefined bypasses cooldown', () => {
  // Old buggy path: state.inputState.dropCooldown was undefined, so default param cooldown=0 bypassed active cooldown
  const buggyBuf = createInputBuffer();
  queueInput(buggyBuf, 'press');
  const buggyRes = stepInputBuffer(buggyBuf, 0.016, undefined, { x: 100, y: 100 });
  assert.equal(buggyRes.consumed, true, 'undefined defaults to 0 and bypasses active cooldown (P0 root cause)');

  // Fixed path: passing real numeric state.inputState.cooldown holds while > 0 and consumes cleanly at 0
  const okBuf = createInputBuffer();
  queueInput(okBuf, 'press');
  const heldRes = stepInputBuffer(okBuf, 0.016, 0.2, { x: 100, y: 100 });
  assert.equal(heldRes.consumed, false, 'active cooldown (0.2s) must hold buffered press');
  const consumedRes = stepInputBuffer(okBuf, 0.016, 0, { x: 120, y: 100 });
  assert.equal(consumedRes.consumed, true, 'cooldown = 0 must consume buffered press');
  assert.equal(consumedRes.kind, 'press');
  assert.deepEqual(consumedRes.coords, { x: 120, y: 100 });
});
