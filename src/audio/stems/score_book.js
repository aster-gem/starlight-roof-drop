/**
 * src/audio/stems/score_book.js
 *
 * Commercial 5-part C-Major Christmas storybook score (96 steps / 6 phrases)
 * with octave-safe pitch folding, secondary dominant tension, polyphonic
 * call-and-response counterpoint, swing/accent curves, and POLAR_SQUALL
 * Dorian color mapping.
 *
 * Pure ESM · Zero external assets · Zero runtime dependencies.
 */

export const TOTAL_STEPS = 96;
export const PHRASE_LENGTH = 16;
export const DEFAULT_STEP_SEC = 0.295; // 96 * 0.295 = 28.32s per full loop
export const SAFE_SCORE_MAX_HZ = 1760;
export const SWING_ODD_OFFSET_SEC = 0.006; // +6ms micro-swing on odd 16th steps

export const PHRASE_IDS = Object.freeze([
  'INTRO',
  'VERSE_A',
  'VERSE_A_PRIME',
  'BRIDGE_B',
  'CHORUS_C',
  'DAWN_CODA',
]);

/**
 * 8-step strictly ascending pentatonic Fever ladder (all strictly < 1760Hz).
 */
export const FEVER_PENTATONIC_HZ = Object.freeze([
  659.25,
  739.99,
  830.61,
  987.77,
  1108.73,
  1318.51,
  1479.98,
  1661.22,
]);

/**
 * Exact 16-step legacy VERSE_A patterns preserved for backward compatibility
 * with `tests/audio.test.mjs` and `getMusicboxStepInfo`.
 */
export const LEGACY_VERSE_A = Object.freeze({
  melodyHz: Object.freeze([
    523.25, null, 659.25, null, 783.99, null, 987.77, null,
    880.00, null, 783.99, 659.25, 587.33, null, 523.25, null,
  ]),
  counterHz: Object.freeze([
    null, 783.99, null, 1046.50, null, 987.77, null, 1174.66,
    null, 1046.50, null, 880.00, null, 783.99, 659.25, null,
  ]),
  bassHz: Object.freeze([
    130.81, null, null, null, 196.00, null, null, null,
    110.00, null, null, null, 174.61, null, 196.00, null,
  ]),
});

// Named pitch dictionary (equal temperament, A4 = 440Hz)
const N = Object.freeze({
  // Bass register (80Hz - 280Hz)
  E2: 82.41,
  F2: 87.31,
  G2: 98.00,
  Gs2: 103.83,
  A2: 110.00,
  Bb2: 116.54,
  B2: 123.47,
  C3: 130.81,
  D3: 146.83,
  Eb3: 155.56,
  E3: 164.81,
  F3: 174.61,
  G3: 196.00,
  Gs3: 207.65,
  A3: 220.00,
  Bb3: 233.08,
  B3: 246.94,
  C4: 261.63,
  // Mid register (pad / low counter)
  D4: 293.66,
  Eb4: 311.13,
  E4: 329.63,
  F4: 349.23,
  G4: 392.00,
  Gs4: 415.30,
  A4: 440.00,
  Bb4: 466.16,
  B4: 493.88,
  // Melody / sparkle register (strictly <= 1760Hz)
  C5: 523.25,
  D5: 587.33,
  Eb5: 622.25,
  E5: 659.25,
  F5: 698.46,
  G5: 783.99,
  Gs5: 830.61,
  A5: 880.00,
  Bb5: 932.33,
  B5: 987.77,
  C6: 1046.50,
  D6: 1174.66,
  Eb6: 1244.51,
  E6: 1318.51,
  F6: 1396.91,
  G6: 1567.98,
});

/**
 * Octave-safe pitch folding: repeatedly halves frequencies above `maxHz`,
 * preserving exact 2^k pitch-class ratios with zero detuning or flat clipping.
 * Returns `null` for non-positive or non-finite inputs.
 */
export function foldMusicalHz(freqHz, maxHz = SAFE_SCORE_MAX_HZ) {
  if (!Number.isFinite(freqHz) || freqHz <= 0) return null;
  if (!Number.isFinite(maxHz) || maxHz <= 0) return null;
  let f = freqHz;
  let guard = 0;
  while (f > maxHz && guard < 16) {
    f *= 0.5;
    guard++;
  }
  return f > maxHz ? null : Math.round(f * 100) / 100;
}

/**
 * Subtle C-Dorian / cool winter-minor color mapping for `POLAR_SQUALL`.
 * Maps E -> Eb and B -> Bb across octaves while preserving root/5th stability.
 */
export function mapToDorianColorHz(freqHz) {
  if (!Number.isFinite(freqHz) || freqHz <= 0) return null;
  const midi = 69 + 12 * Math.log2(freqHz / 440);
  const nearest = Math.round(midi);
  const pc = ((nearest % 12) + 12) % 12;
  let shift = 0;
  // E (4) -> Eb (3), B (11) -> Bb (10), G# (8) -> G (7) for cool squall cohesion
  if (pc === 4 || pc === 11 || pc === 8) shift = -1;
  if (shift === 0) return Math.round(freqHz * 100) / 100;
  return Math.round(440 * Math.pow(2, (nearest + shift - 69) / 12) * 100) / 100;
}

/**
 * Beat accent curve for musical breathing:
 * strong beats (0, 8): 1.18, weak beats (4, 12): 0.92, off-beats: 0.80.
 */
export function getBeatAccent(localStep) {
  const s = ((localStep | 0) % PHRASE_LENGTH + PHRASE_LENGTH) % PHRASE_LENGTH;
  if (s === 0 || s === 8) return 1.18;
  if (s === 4 || s === 12) return 0.92;
  return 0.80;
}

/**
 * Micro-swing timing offset: +6ms on odd 16th-note subdivisions.
 */
export function getSwingOffsetSec(localStep) {
  const s = ((localStep | 0) % PHRASE_LENGTH + PHRASE_LENGTH) % PHRASE_LENGTH;
  return s % 2 === 1 ? SWING_ODD_OFFSET_SEC : 0;
}

// Helper to build compact percussion event records
function p(sleighBell = false, brush = false, shaker = false, triangle = false, vel = 0.72) {
  if (!sleighBell && !brush && !shaker && !triangle) return null;
  return Object.freeze({ sleighBell, brush, shaker, triangle, velocity: vel });
}

// Helper to build pad chord events
function padChord(chordName, notesHz, durSteps = 4, velocity = 0.56, lowpassHz = 860) {
  return Object.freeze({
    chordName,
    notesHz: Object.freeze(notesHz),
    durSteps,
    velocity,
    lowpassHz,
  });
}

// Helper to build a 16-step phrase with symmetric structure
function buildPhrase(id, label, chords, bass, melody, counter, perc, dynamics = 1.0) {
  const steps = [];
  for (let i = 0; i < PHRASE_LENGTH; i++) {
    steps.push(Object.freeze({
      localStep: i,
      chordName: chords[i]?.chordName || (i > 0 ? steps[i - 1].chordName : 'Cmaj9'),
      bass: bass[i] !== null && bass[i] !== undefined ? bass[i] : null,
      pad: chords[i] || null,
      melody: melody[i] !== null && melody[i] !== undefined ? melody[i] : null,
      counter: counter[i] !== null && counter[i] !== undefined ? counter[i] : null,
      perc: perc[i] || null,
      dynamics,
    }));
  }
  return Object.freeze({ id, label, length: PHRASE_LENGTH, dynamics, steps: Object.freeze(steps) });
}

// ---------------------------------------------------------------------------
// 6-Phrase Storybook Score (96 steps total, C Major with secondary dominants)
// ---------------------------------------------------------------------------

// Phrase 0: INTRO (0..15) — Sparse, glowing music-box awakening
const PHRASE_INTRO = buildPhrase(
  'INTRO',
  'Snowglow Awakening (Cmaj9 -> Fmaj7/C -> Cmaj9 -> G6sus4)',
  [
    padChord('Cmaj9', [N.C4, N.E4, N.G4, N.B4, N.D5], 8, 0.44, 720), null, null, null,
    null, null, null, null,
    padChord('Fmaj7/C', [N.C4, N.F4, N.A4, N.C5, N.E5], 4, 0.46, 760), null, null, null,
    padChord('G6sus4', [N.D4, N.G4, N.C5, N.E5], 4, 0.48, 820), null, null, null,
  ],
  // Bass: gentle pedal stepping
  [N.C3, null, null, null, null, null, null, null, N.C3, null, null, null, N.G2, null, null, null],
  // Lead Melody: crystalline spaced chimes
  [N.E5, null, null, null, N.G5, null, null, null, N.A5, null, N.G5, null, N.E5, null, N.D5, null],
  // Counter-Melody: delicate twinkling answer
  [null, null, N.B5, null, null, null, N.C6, null, null, null, null, null, null, null, N.G5, null],
  // Perc: whispered triangle & breathy shaker
  [
    p(false, false, false, true, 0.36), null, null, null,
    p(false, false, true, false, 0.24), null, null, null,
    p(false, false, false, true, 0.38), null, null, null,
    p(false, false, true, false, 0.26), null, p(true, false, false, false, 0.28), null,
  ],
  0.80,
);

// Phrase 1: VERSE_A (16..31) — Classic theme, Cmaj9 -> G/B -> Am7 -> Fmaj7–G6
const PHRASE_VERSE_A = buildPhrase(
  'VERSE_A',
  'Lantern Lullaby (Cmaj9 -> G/B -> Am7 -> Fmaj7 -> G6)',
  [
    padChord('Cmaj9', [N.C4, N.E4, N.G4, N.B4, N.D5], 4, 0.52, 820), null, null, null,
    padChord('G/B', [N.B3, N.D4, N.G4, N.B4], 4, 0.52, 840), null, null, null,
    padChord('Am7', [N.A3, N.C4, N.E4, N.G4], 4, 0.54, 800), null, null, null,
    padChord('Fmaj7', [N.F4, N.A4, N.C5, N.E5], 2, 0.54, 860), null,
    padChord('G6', [N.G4, N.B4, N.D5, N.E5], 2, 0.58, 900), null,
  ],
  // Bass: stepwise walking line (Cmaj9 -> G/B -> Am7 -> Fmaj7 -> G6)
  [N.C3, null, N.D3, null, N.B2, null, N.G2, null, N.A2, null, N.C3, null, N.F2, null, N.G2, null],
  // Lead Melody: exact legacy VERSE_A motif
  [...LEGACY_VERSE_A.melodyHz],
  // Counter-Melody: exact legacy counter-melody
  [...LEGACY_VERSE_A.counterHz],
  // Perc: gentle brush & sleigh bell sway
  [
    p(true, true, false, false, 0.48), null, p(false, false, true, false, 0.34), null,
    p(false, true, false, false, 0.44), null, p(true, false, true, false, 0.50), null,
    p(true, true, false, false, 0.48), null, p(false, false, true, false, 0.36), null,
    p(false, true, false, true, 0.50), null, p(true, false, true, false, 0.48), null,
  ],
  0.94,
);

// Phrase 2: VERSE_A_PRIME (32..47) — Tail lifted a 3rd resolving to Gadd9
const PHRASE_VERSE_A_PRIME = buildPhrase(
  'VERSE_A_PRIME',
  'Rooftop Echoes (Cmaj9 -> Em7 -> Fmaj7 -> Gadd9)',
  [
    padChord('Cmaj9', [N.C4, N.E4, N.G4, N.B4, N.D5], 4, 0.54, 860), null, null, null,
    padChord('Em7', [N.E4, N.G4, N.B4, N.D5], 4, 0.56, 880), null, null, null,
    padChord('Fmaj7', [N.F4, N.A4, N.C5, N.E5], 4, 0.58, 900), null, null, null,
    padChord('Gadd9', [N.G4, N.A4, N.B4, N.D5], 4, 0.62, 940), null, null, null,
  ],
  // Bass: ascending stepwise motion
  [N.C3, null, N.D3, null, N.E3, null, N.D3, null, N.F3, null, N.E3, null, N.G2, null, N.A2, N.B2],
  // Lead Melody: answers VERSE_A with an uplifting +3rd tail to G5/A5/B5
  [N.E5, null, N.G5, null, N.B5, null, N.A5, null, N.C6, null, N.B5, N.A5, N.G5, null, N.A5, N.B5],
  // Counter-Melody: playful celesta dialogue in the gaps
  [null, N.G5, null, N.E5, null, N.D6, null, N.B5, null, N.A5, null, N.C6, null, N.D6, null, N.G5],
  // Perc: livelier syncopated sleigh groove
  [
    p(true, true, true, false, 0.54), p(false, false, true, false, 0.28),
    p(false, false, true, false, 0.38), p(true, false, false, false, 0.42),
    p(false, true, false, false, 0.50), null,
    p(true, false, true, false, 0.54), null,
    p(true, true, false, true, 0.58), null,
    p(false, false, true, false, 0.40), p(true, false, false, false, 0.44),
    p(false, true, false, false, 0.52), null,
    p(true, false, true, true, 0.58), p(false, false, true, false, 0.34),
  ],
  1.02,
);

// Phrase 3: BRIDGE_B (48..63) — Secondary dominant E7/G# -> Am7 -> Dm9 -> G13sus4->G13
const PHRASE_BRIDGE_B = buildPhrase(
  'BRIDGE_B',
  'Starlight Tension (E7/G# -> Am7 -> Dm9 -> G13sus4 -> G13)',
  [
    padChord('E7/G#', [N.Gs3, N.B3, N.D4, N.E4], 4, 0.60, 880), null, null, null,
    padChord('Am7', [N.A3, N.C4, N.E4, N.G4], 4, 0.58, 840), null, null, null,
    padChord('Dm9', [N.D4, N.F4, N.A4, N.C5, N.E5], 4, 0.60, 880), null, null, null,
    padChord('G13sus4', [N.G3, N.C4, N.D4, N.F4, N.E5], 2, 0.64, 920), null,
    padChord('G13', [N.G3, N.B3, N.D4, N.F4, N.E5], 2, 0.68, 960), null,
  ],
  // Bass: secondary dominant leading tone G#2 -> A2 -> D3 -> G2
  [N.Gs2, null, N.B2, null, N.A2, null, N.E2, N.G2, N.D3, null, N.F2, null, N.G2, null, N.D3, N.G2],
  // Lead Melody: poignant tension with G#5 -> A5 resolution, then sus4 -> 3
  [N.B5, null, N.Gs5, N.A5, N.C6, null, N.E5, null, N.F5, null, N.A5, N.G5, N.C6, null, N.B5, N.G5],
  // Counter-Melody: warm woodwind-like contrary motion
  [null, N.E5, null, N.D5, null, N.C5, N.G5, null, null, N.D5, null, N.E5, null, N.G5, null, N.D5],
  // Perc: driving anticipation into chorus
  [
    p(true, true, false, false, 0.60), null, p(false, false, true, false, 0.42), null,
    p(false, true, false, false, 0.56), p(false, false, true, false, 0.34),
    p(true, false, true, false, 0.60), null,
    p(true, true, false, false, 0.62), null, p(false, false, true, true, 0.56), null,
    p(false, true, true, false, 0.64), p(true, false, false, false, 0.50),
    p(true, true, true, true, 0.72), p(true, false, true, false, 0.56),
  ],
  1.06,
);

// Phrase 4: CHORUS_C (64..79) — Full 5-part polyphonic climax
const PHRASE_CHORUS_C = buildPhrase(
  'CHORUS_C',
  'Festival Chorus (Cmaj9 -> Gadd9/B -> Am9 -> Fmaj7 -> G6)',
  [
    padChord('Cmaj9', [N.C4, N.E4, N.G4, N.B4, N.D5], 4, 0.66, 940), null, null, null,
    padChord('Gadd9/B', [N.B3, N.D4, N.G4, N.A4], 4, 0.66, 960), null, null, null,
    padChord('Am9', [N.A3, N.C4, N.E4, N.G4, N.B4], 4, 0.68, 920), null, null, null,
    padChord('Fmaj7', [N.F4, N.A4, N.C5, N.E5], 2, 0.68, 960), null,
    padChord('G6', [N.G4, N.B4, N.D5, N.E5], 2, 0.70, 980), null,
  ],
  // Bass: energetic festival pulse in 80-280Hz
  [N.C3, null, N.G2, N.D3, N.B2, null, N.G2, null, N.A2, null, N.E3, N.G2, N.F2, null, N.G2, N.B2],
  // Lead Melody: soaring celebratory hook (all <= 1567.98Hz)
  [N.G5, N.A5, N.C6, null, N.D6, null, N.B5, N.A5, N.E6, null, N.D6, N.C6, N.A5, null, N.G5, N.E5],
  // Counter-Melody: lush interwoven polyphony filling rests & accents
  [null, N.E5, null, N.G5, N.B5, N.G5, null, N.D6, null, N.C6, null, N.A5, N.F5, N.C6, N.B5, null],
  // Perc: rich sparkling syncopated sleigh bell / brush / shaker / triangle
  [
    p(true, true, true, true, 0.76), p(false, false, true, false, 0.44),
    p(true, false, true, false, 0.62), p(false, false, true, false, 0.46),
    p(false, true, true, false, 0.68), p(true, false, false, false, 0.56),
    p(true, false, true, false, 0.66), p(false, false, true, false, 0.46),
    p(true, true, true, true, 0.78), p(false, false, true, false, 0.46),
    p(true, false, true, false, 0.64), p(false, false, true, false, 0.48),
    p(false, true, true, false, 0.68), p(true, false, false, false, 0.58),
    p(true, true, true, true, 0.76), p(false, false, true, false, 0.48),
  ],
  1.12,
);

// Phrase 5: DAWN_CODA (80..95) — Gentle decelerating homecoming to Cmaj9
const PHRASE_DAWN_CODA = buildPhrase(
  'DAWN_CODA',
  'Dawn Homecoming (Fmaj7 -> Em7 -> Dm9 -> Cmaj9)',
  [
    padChord('Fmaj7', [N.F4, N.A4, N.C5, N.E5], 4, 0.52, 780), null, null, null,
    padChord('Em7', [N.E4, N.G4, N.B4, N.D5], 4, 0.48, 740), null, null, null,
    padChord('Dm9', [N.D4, N.F4, N.A4, N.C5, N.E5], 4, 0.44, 700), null, null, null,
    padChord('Cmaj9', [N.C4, N.E4, N.G4, N.B4, N.D5], 4, 0.42, 680), null, null, null,
  ],
  // Bass: descending resolution to C3 home pedal
  [N.F2, null, null, null, N.E2, null, null, null, N.D3, null, null, null, N.C3, null, null, null],
  // Lead Melody: peaceful dawn lullaby descending home
  [N.A5, null, N.G5, null, N.E5, null, N.D5, null, N.F5, null, N.E5, null, N.C5, null, null, null],
  // Counter-Melody: floating morning bell harmonics
  [null, null, N.C6, null, null, null, N.B5, null, null, null, N.A5, null, null, N.G5, N.E5, null],
  // Perc: soft fading bell whispers
  [
    p(true, false, false, true, 0.42), null, null, null,
    p(false, false, true, false, 0.24), null, null, null,
    p(false, true, false, false, 0.30), null, null, null,
    p(true, false, false, true, 0.36), null, null, null,
  ],
  0.76,
);

export const SCORE_BOOK = Object.freeze([
  PHRASE_INTRO,
  PHRASE_VERSE_A,
  PHRASE_VERSE_A_PRIME,
  PHRASE_BRIDGE_B,
  PHRASE_CHORUS_C,
  PHRASE_DAWN_CODA,
]);

/**
 * Evaluate one step of the 96-step 5-part orchestration score.
 *
 * @param {number} globalStep - Continuous sequencer step index (wraps mod 96).
 * @param {object} [layerConfig] - Optional runtime layering & color overrides.
 * @returns {object} Structured 5-part step payload for audio synthesis & probes.
 */
export function getOrchestrationStep(globalStep = 0, layerConfig = null) {
  const cfg = layerConfig && typeof layerConfig === 'object' ? layerConfig : {};
  const idx = ((Math.floor(globalStep) % TOTAL_STEPS) + TOTAL_STEPS) % TOTAL_STEPS;
  const phraseIndex = Math.floor(idx / PHRASE_LENGTH);
  const localStep = idx % PHRASE_LENGTH;
  const phrase = SCORE_BOOK[phraseIndex];
  const raw = phrase.steps[localStep];

  const waveId = cfg.waveId || 'QUIET_VILLAGE';
  const weatherId = cfg.weatherId || null;
  const feverActive = Boolean(cfg.feverActive);
  const isQuiet = waveId === 'QUIET_VILLAGE' || waveId === 'DAWN_BREATHER';
  const isFestival = waveId === 'FESTIVAL_RUSH' || cfg.mode === 'CHIMNEY_RUSH';
  const minorMode = Boolean(cfg.minorColor || weatherId === 'POLAR_SQUALL');
  const maxHz = Number.isFinite(cfg.maxFundamentalHz) && cfg.maxFundamentalHz > 0
    ? Math.min(cfg.maxFundamentalHz, SAFE_SCORE_MAX_HZ)
    : SAFE_SCORE_MAX_HZ;

  const stepSec = Number.isFinite(cfg.stepSec) && cfg.stepSec > 0.05
    ? cfg.stepSec
    : (feverActive ? 0.245 : (isFestival ? 0.265 : (weatherId === 'SILVER_STARFALL' ? 0.325 : DEFAULT_STEP_SEC)));

  const beatAccent = getBeatAccent(localStep);
  const swingOffsetSec = getSwingOffsetSec(localStep);
  const dyn = raw.dynamics;

  const enabled = cfg.enabledStems && typeof cfg.enabledStems === 'object' ? cfg.enabledStems : null;
  const allowStem = (id) => (enabled ? enabled[id] !== false : true);

  // Pitch transform helper: optional Dorian color + Fever octave lift + safe octave fold
  const shapePitch = (hz, applyFeverLift = false) => {
    if (hz === null || hz === undefined) return null;
    const colored = minorMode ? mapToDorianColorHz(hz) : hz;
    const lifted = applyFeverLift && feverActive ? colored * 2 : colored;
    const foldedHz = foldMusicalHz(lifted, maxHz);
    return {
      rawHz: colored,
      hz: foldedHz,
      folded: foldedHz !== null && lifted > maxHz,
    };
  };

  // 1. BASS stem (80-280Hz, steady walking foundation)
  let bass = null;
  if (allowStem('bass') && raw.bass !== null && (!isQuiet || phraseIndex === 0 || phraseIndex >= 4 || localStep % 4 === 0)) {
    const bassRaw = minorMode ? mapToDorianColorHz(raw.bass) : raw.bass;
    // Keep bass strictly grounded inside 80-280Hz range
    const bassHz = bassRaw > 280 ? foldMusicalHz(bassRaw, 280) : bassRaw;
    bass = {
      hz: bassHz,
      durSec: Math.round(stepSec * (phraseIndex === 0 || phraseIndex === 5 ? 3.4 : 1.9) * 1000) / 1000,
      velocity: Math.min(1, Math.round(0.68 * dyn * (beatAccent * 0.92) * 1000) / 1000),
      articulation: phraseIndex === 4 ? 'pizz' : 'warm',
    };
  }

  // 2. PAD stem (warm sustained chords: maj7 / add9 / m7 / sus4->3)
  let pad = null;
  if (allowStem('pad') && raw.pad !== null) {
    const notesHz = raw.pad.notesHz
      .map((n) => (minorMode ? mapToDorianColorHz(n) : n))
      .map((n) => foldMusicalHz(n, maxHz))
      .filter((n) => n !== null);
    pad = {
      chordName: minorMode ? `${raw.pad.chordName} (dor)` : raw.pad.chordName,
      notesHz,
      durSec: Math.round(stepSec * raw.pad.durSteps * 0.96 * 1000) / 1000,
      velocity: Math.min(1, Math.round(raw.pad.velocity * dyn * 1000) / 1000),
      lowpassHz: minorMode ? Math.max(600, raw.pad.lowpassHz - 140) : raw.pad.lowpassHz,
    };
  }

  // 3. LEAD MELODY stem (accent curve + micro-swing + safe Fever lift)
  let melody = null;
  if (allowStem('melody') && raw.melody !== null) {
    const shaped = shapePitch(raw.melody, true);
    if (shaped && shaped.hz !== null) {
      melody = {
        hz: shaped.hz,
        rawHz: shaped.rawHz,
        folded: shaped.folded,
        octave: feverActive ? 2 : 1,
        durSec: Math.round(stepSec * (raw.localStep % 2 === 0 ? 1.55 : 1.15) * 1000) / 1000,
        velocity: Math.min(1, Math.round(0.76 * dyn * beatAccent * 1000) / 1000),
      };
    }
  }

  // 4. COUNTER-MELODY stem (celesta/soft-flute polyphonic response)
  let counter = null;
  const allowCounterByWave = isFestival || feverActive || phraseIndex >= 2 || localStep % 4 === 2;
  if (allowStem('counter') && allowCounterByWave && raw.counter !== null) {
    const shaped = shapePitch(raw.counter, feverActive && raw.counter <= 880);
    if (shaped && shaped.hz !== null) {
      counter = {
        hz: shaped.hz,
        rawHz: shaped.rawHz,
        folded: shaped.folded,
        durSec: Math.round(stepSec * 1.35 * 1000) / 1000,
        velocity: Math.min(1, Math.round(0.58 * dyn * (beatAccent * 0.9) * 1000) / 1000),
      };
    }
  }

  // 5. PERCUSSION & BELLS stem (sleighBell, brush, shaker, triangle)
  let perc = null;
  if (allowStem('perc') && raw.perc !== null) {
    perc = {
      sleighBell: Boolean(raw.perc.sleighBell),
      brush: Boolean(raw.perc.brush),
      shaker: Boolean(raw.perc.shaker),
      triangle: Boolean(raw.perc.triangle),
      velocity: Math.min(1, Math.round(raw.perc.velocity * dyn * (feverActive ? 1.12 : 1.0) * 1000) / 1000),
    };
  }

  return {
    globalStep: idx,
    phraseId: phrase.id,
    phraseIndex,
    localStep,
    chordName: raw.chordName,
    minorMode,
    stepSec,
    beatAccent,
    swingOffsetSec,
    bass,
    pad,
    melody,
    counter,
    perc,
  };
}
