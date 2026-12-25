import test from 'node:test';
import assert from 'node:assert/strict';

import { getMusicboxStepInfo, createAudioSynth } from '../src/audio.js';

test('audio 1. Adaptive holiday musicbox evolves cleanly across waveId & Fever', () => {
  // Quiet village is sparser than Festival Rush and has no bass or sleigh bell
  let quietNotes = 0;
  let festivalNotes = 0;
  let gustyBells = 0;
  let feverShimmer = 0;

  for (let s = 0; s < 16; s++) {
    const q = getMusicboxStepInfo(s, 'QUIET_VILLAGE', false);
    const g = getMusicboxStepInfo(s, 'GUSTY_RIDGE', false);
    const f = getMusicboxStepInfo(s, 'FESTIVAL_RUSH', false);
    const fv = getMusicboxStepInfo(s, 'FESTIVAL_RUSH', true);

    if (q.melodyHz !== null) quietNotes++;
    assert.equal(q.bassHz, null);
    assert.equal(q.counterHz, null);
    assert.equal(q.hasSleighBell, false);

    if (g.hasSleighBell) gustyBells++;

    if (f.melodyHz !== null) festivalNotes++;
    if (fv.shimmer && fv.melodyHz !== null) {
      feverShimmer++;
      // +12 semitone octave lift during STARLIGHT_FEVER
      assert.equal(fv.octave, 2);
      assert.equal(fv.melodyHz, f.melodyHz * 2);
    }
  }

  assert.ok(quietNotes > 0 && quietNotes < festivalNotes, 'Quiet village should be sparser than Festival Rush');
  assert.ok(gustyBells > 0, 'Gusty ridge should add brushed sleigh-bell pulse');
  assert.ok(feverShimmer > 0, 'Starlight Fever should enable octave-stacked shimmer chimes');
});

test('audio 2. Audio synth is safe in headless Node (no DOM/WebAudio)', () => {
  const synth = createAudioSynth();
  assert.equal(synth.isMuted(), false);
  synth.unlock();
  synth.updateAmbience({ mode: 'PLAYING', windAccel: 40, windTelegraphTimer: 0, waveId: 'GUSTY_RIDGE', feverActive: false });
  synth.handleEvents([{ type: 'GIFT_SCORED', combo: 2 }], { feverActive: false });
  synth.setMuted(true);
  assert.equal(synth.isMuted(), true);
  synth.updateAmbience({ mode: 'PAUSED', windAccel: 0, windTelegraphTimer: 0, waveId: 'QUIET_VILLAGE', feverActive: false });
});
