/**
 * M31-1B-01: Normal window dimming profile & wall luminance contrast guard.
 *
 * Design guarantees (Veto Officer B revision):
 *   1. ONLY dims normal window glass & warm glow spill alpha.
 *   2. NEVER dims lit wall base color (wallDimFactor is strictly locked to 1.0).
 *   3. Provides relative luminance ratio checks enforcing lit wall vs deep-blue
 *      night sky >= 1.35 (RULES.md §5).
 *   4. Exempts key landmark/target windows so players lock onto chimneys fast.
 *   5. Pure ES module with zero DOM access and zero Canvas shadowBlur.
 */

export const DEFAULT_WINDOW_DIM_PROFILE = Object.freeze({
  normalGlassAlpha: 0.42,
  normalGlowSpillAlpha: 0.24,
  exemptGlassAlpha: 0.94,
  exemptGlowSpillAlpha: 0.62,
  glowFalloffExponent: 1.85,
  minWallSkyLuminanceRatio: 1.35,
  referenceNightSkyHex: '#0b1428',
  referenceLitWallHex: '#3f4f6b',
  wallDimFactor: 1.0,
});

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

/**
 * Parse a #RGB / #RRGGBB hex string or [r, g, b] array into 0..255 RGB tuple.
 */
export function parseRgbColor(color) {
  if (Array.isArray(color) && color.length >= 3) {
    return [
      Math.max(0, Math.min(255, Number(color[0]) || 0)),
      Math.max(0, Math.min(255, Number(color[1]) || 0)),
      Math.max(0, Math.min(255, Number(color[2]) || 0)),
    ];
  }
  if (typeof color !== 'string') {
    throw new TypeError(`Unsupported color format: ${String(color)}`);
  }
  const trimmed = color.trim();
  const shortMatch = /^#([0-9a-fA-F]{3})$/.exec(trimmed);
  if (shortMatch) {
    const [r, g, b] = shortMatch[1].split('').map((ch) => parseInt(ch + ch, 16));
    return [r, g, b];
  }
  const fullMatch = /^#([0-9a-fA-F]{6})$/.exec(trimmed);
  if (fullMatch) {
    const hex = fullMatch[1];
    return [
      parseInt(hex.slice(0, 2), 16),
      parseInt(hex.slice(2, 4), 16),
      parseInt(hex.slice(4, 6), 16),
    ];
  }
  throw new TypeError(`Unsupported hex color string: ${color}`);
}

function srgbChannelToLinear(channel255) {
  const s = clamp01(channel255 / 255);
  return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
}

/**
 * Compute WCAG 2.x relative luminance in [0, 1].
 */
export function computeRelativeLuminance(color) {
  const [r, g, b] = parseRgbColor(color);
  const rl = srgbChannelToLinear(r);
  const gl = srgbChannelToLinear(g);
  const bl = srgbChannelToLinear(b);
  return 0.2126 * rl + 0.7152 * gl + 0.0722 * bl;
}

/**
 * Compute contrast/luminance ratio (L_bright + 0.05) / (L_dark + 0.05).
 */
export function computeLuminanceRatio(colorA, colorB) {
  const lumA = computeRelativeLuminance(colorA);
  const lumB = computeRelativeLuminance(colorB);
  const lighter = Math.max(lumA, lumB);
  const darker = Math.min(lumA, lumB);
  return (lighter + 0.05) / (darker + 0.05);
}

/**
 * Verify that a lit house wall maintains >= minRatio against the night sky.
 */
export function assertWallLuminanceGuard(
  wallColor = DEFAULT_WINDOW_DIM_PROFILE.referenceLitWallHex,
  skyColor = DEFAULT_WINDOW_DIM_PROFILE.referenceNightSkyHex,
  minRatio = DEFAULT_WINDOW_DIM_PROFILE.minWallSkyLuminanceRatio
) {
  const wallLuminance = computeRelativeLuminance(wallColor);
  const skyLuminance = computeRelativeLuminance(skyColor);
  const ratio = (Math.max(wallLuminance, skyLuminance) + 0.05) /
    (Math.min(wallLuminance, skyLuminance) + 0.05);
  const safeMin = Number.isFinite(minRatio) && minRatio > 0
    ? minRatio
    : DEFAULT_WINDOW_DIM_PROFILE.minWallSkyLuminanceRatio;
  return {
    ok: ratio >= safeMin,
    ratio,
    minRatio: safeMin,
    wallLuminance,
    skyLuminance,
  };
}

/**
 * Returns true if the window belongs to a landmark/target/exempt fixture
 * and must keep full readability instead of being dimmed.
 */
export function isWindowExempt(winMeta) {
  if (!winMeta || typeof winMeta !== 'object') return false;
  if (winMeta.exempt === true || winMeta.isLandmark === true || winMeta.isTarget === true) {
    return true;
  }
  const role = winMeta.role;
  return role === 'landmark' || role === 'target' || role === 'hearth';
}

/**
 * Smooth falloff curve for warm light spill around a dimmed or active window.
 */
export function getWarmGlowAttenuation(distanceRatio, options = {}) {
  const exponent = Number.isFinite(options.glowFalloffExponent) && options.glowFalloffExponent > 0
    ? options.glowFalloffExponent
    : DEFAULT_WINDOW_DIM_PROFILE.glowFalloffExponent;
  const d = clamp01(distanceRatio);
  return Math.pow(1 - d, exponent);
}

/**
 * Compute per-window dimming parameters.
 * Strictly leaves wall base color untouched (`wallDimFactor === 1.0`).
 */
export function evaluateWindowDimProfile(winMeta = {}, options = {}) {
  const profile = options && typeof options === 'object'
    ? { ...DEFAULT_WINDOW_DIM_PROFILE, ...options }
    : DEFAULT_WINDOW_DIM_PROFILE;

  const exempt = isWindowExempt(winMeta);
  const baseGlass = Number.isFinite(winMeta.baseGlassAlpha)
    ? clamp01(winMeta.baseGlassAlpha)
    : 1.0;
  const baseGlow = Number.isFinite(winMeta.baseGlowAlpha)
    ? clamp01(winMeta.baseGlowAlpha)
    : 1.0;

  const targetGlass = exempt
    ? clamp01(profile.exemptGlassAlpha)
    : clamp01(profile.normalGlassAlpha);
  const targetGlow = exempt
    ? clamp01(profile.exemptGlowSpillAlpha)
    : clamp01(profile.normalGlowSpillAlpha);

  return {
    exempt,
    dimApplied: !exempt,
    glassAlpha: baseGlass * targetGlass,
    glowSpillAlpha: baseGlow * targetGlow,
    // Hard invariant: never dim lit wall base color
    wallDimFactor: 1.0,
  };
}
