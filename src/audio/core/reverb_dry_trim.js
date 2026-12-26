/**
 * M31-1B-02: Reverb dry/wet trim & tail decay ceiling controller.
 *
 * Boundary guarantee (Veto Officer B revision):
 *   - Strictly scoped to convolution reverb wet/dry balance and decaySec ceiling.
 *   - NEVER touches src/audio/core/voice_guard.js or limiter thresholds.
 *   - Preserves warm storybook reverb presence (never collapses to dry sine).
 */

export const REVERB_DRY_TRIM_DEFAULTS = Object.freeze({
  minWetGain: 0.14,
  maxWetGain: 0.36,
  minDryGain: 0.64,
  maxDryGain: 0.86,
  minDecaySec: 0.72,
  maxDecaySec: 1.65,
  targetSum: 1.0,
  densitySoftKnee: 0.65,
  smoothingRate: 6.0,
});

function clamp(value, min, max) {
  if (!Number.isFinite(value)) return min;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function clamp01(value) {
  return clamp(value, 0, 1);
}

/**
 * Clamp and normalize explicit wetGain / dryGain / decaySec parameters.
 */
export function clampReverbTrim(params = {}, config = {}) {
  const cfg = { ...REVERB_DRY_TRIM_DEFAULTS, ...config };
  const rawWet = Number.isFinite(params.wetGain) ? params.wetGain : cfg.maxWetGain;
  const rawDry = Number.isFinite(params.dryGain) ? params.dryGain : cfg.minDryGain;
  const rawDecay = Number.isFinite(params.decaySec) ? params.decaySec : cfg.maxDecaySec;

  const clampedWet = clamp(rawWet, cfg.minWetGain, cfg.maxWetGain);
  const clampedDry = clamp(rawDry, cfg.minDryGain, cfg.maxDryGain);
  const clampedDecay = clamp(rawDecay, cfg.minDecaySec, cfg.maxDecaySec);

  const rawSum = clampedWet + clampedDry;
  const scale = rawSum > 1e-6 ? cfg.targetSum / rawSum : 1;
  const wetGain = clampedWet * scale;
  const dryGain = clampedDry * scale;

  return {
    wetGain,
    dryGain,
    decaySec: clampedDecay,
    sum: wetGain + dryGain,
    clamped:
      rawWet !== clampedWet ||
      rawDry !== clampedDry ||
      rawDecay !== clampedDecay ||
      Math.abs(rawSum - cfg.targetSum) > 1e-6,
  };
}

/**
 * Compute reverb wet/dry ratio & decay ceiling from normalized scene density [0..1+].
 * High consecutive drop density converges wetGain downward and shortens decaySec
 * so tails stay crisp while retaining storybook warmth.
 */
export function computeReverbDryTrim(sceneDensity = 0, config = {}) {
  const cfg = { ...REVERB_DRY_TRIM_DEFAULTS, ...config };
  const density = Number.isFinite(sceneDensity) ? Math.max(0, sceneDensity) : 0;
  // Soft-knee curve maps [0, +inf) smoothly into [0, 1)
  const pressure = density / (density + cfg.densitySoftKnee);
  const clampedPressure = clamp01(pressure);

  const wetTarget = cfg.maxWetGain - (cfg.maxWetGain - cfg.minWetGain) * clampedPressure;
  const dryTarget = cfg.targetSum - wetTarget;
  const decayTarget = cfg.maxDecaySec - (cfg.maxDecaySec - cfg.minDecaySec) * clampedPressure;

  const normalized = clampReverbTrim(
    {
      wetGain: wetTarget,
      dryGain: dryTarget,
      decaySec: decayTarget,
    },
    cfg
  );

  return {
    ...normalized,
    density,
  };
}

/**
 * Optional stateful smoother to avoid zipper/pop jumps between scene density changes.
 */
export function createReverbDryTrimController(config = {}) {
  const cfg = { ...REVERB_DRY_TRIM_DEFAULTS, ...config };
  let state = computeReverbDryTrim(0, cfg);

  return {
    update(sceneDensity, dt = 0) {
      const target = computeReverbDryTrim(sceneDensity, cfg);
      const safeDt = Number.isFinite(dt) && dt > 0 ? dt : 0;
      if (safeDt === 0) {
        return { ...state };
      }
      const alpha = clamp01(1 - Math.exp(-cfg.smoothingRate * safeDt));
      state = clampReverbTrim(
        {
          wetGain: state.wetGain + (target.wetGain - state.wetGain) * alpha,
          dryGain: state.dryGain + (target.dryGain - state.dryGain) * alpha,
          decaySec: state.decaySec + (target.decaySec - state.decaySec) * alpha,
        },
        cfg
      );
      state.density = target.density;
      return { ...state };
    },
    getParams() {
      return { ...state };
    },
    reset() {
      state = computeReverbDryTrim(0, cfg);
      return { ...state };
    },
  };
}
