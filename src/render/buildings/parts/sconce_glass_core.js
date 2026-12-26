/**
 * HB-28: Wall Sconce Interior Glowing Glass Shade & Wick Flame (Atomic Part)
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 *
 * Strictly renders ONLY:
 *   1. Translucent warm yellow glass shade body (tapered vintage lantern profile)
 *   2. Vertical curved fluted glass ribs (with recessed edge + bright edge)
 *   3. Center tiny wick base & multi-layer teardrop micro-flame
 *   4. Top cool (moonlight) + warm (internal bounce) glass specular reflections
 *
 * Strictly EXCLUDES wrought iron brackets/caps and large wide outer glow halos.
 * Reuses `drawGlowSprite` from `../../textures/glow_atlas.js` when available.
 * Zero Canvas shadow-blur usage.
 *
 * Export:
 *   export function drawSconceGlassCore(ctx, anchor, opts = {})
 */

import { drawGlowSprite } from '../../textures/glow_atlas.js';

const TONES = Object.freeze({
  warm: Object.freeze({
    glassBaseTop: 'rgba(138, 92, 34, 0.72)',
    glassBaseMid: 'rgba(214, 152, 54, 0.78)',
    glassBaseBot: 'rgba(122, 68, 22, 0.80)',
    innerAmber: [255, 178, 66],
    innerGold: [255, 232, 148],
    innerCore: [255, 249, 220],
    ribShadow: 'rgba(118, 62, 18, 0.56)',
    ribHighlight: 'rgba(255, 241, 194, 0.48)',
    rimOuter: 'rgba(246, 198, 108, 0.88)',
    rimInnerDark: 'rgba(110, 56, 16, 0.62)',
    coolReflect: 'rgba(202, 228, 255, 0.72)',
    coolReflectSoft: 'rgba(176, 214, 255, 0.34)',
    warmReflect: 'rgba(255, 244, 206, 0.78)',
    warmReflectSoft: 'rgba(255, 216, 132, 0.40)',
    flameOuter: 'rgba(255, 158, 38, 0.90)',
    flameMid: 'rgba(255, 220, 92, 0.96)',
    flameCore: 'rgba(255, 252, 232, 0.98)',
    flameBaseBlue: 'rgba(148, 204, 255, 0.62)',
    wickBody: '#3B281B',
    wickTip: '#F59E42',
    wickCollar: '#7A542E',
  }),
  amber: Object.freeze({
    glassBaseTop: 'rgba(128, 72, 26, 0.74)',
    glassBaseMid: 'rgba(206, 128, 42, 0.80)',
    glassBaseBot: 'rgba(108, 52, 18, 0.82)',
    innerAmber: [255, 156, 48],
    innerGold: [255, 212, 118],
    innerCore: [255, 244, 206],
    ribShadow: 'rgba(104, 48, 14, 0.60)',
    ribHighlight: 'rgba(255, 226, 166, 0.46)',
    rimOuter: 'rgba(238, 174, 86, 0.88)',
    rimInnerDark: 'rgba(96, 44, 14, 0.66)',
    coolReflect: 'rgba(196, 224, 255, 0.66)',
    coolReflectSoft: 'rgba(170, 208, 255, 0.30)',
    warmReflect: 'rgba(255, 234, 184, 0.76)',
    warmReflectSoft: 'rgba(255, 196, 106, 0.38)',
    flameOuter: 'rgba(255, 138, 28, 0.92)',
    flameMid: 'rgba(255, 208, 76, 0.96)',
    flameCore: 'rgba(255, 248, 222, 0.98)',
    flameBaseBlue: 'rgba(138, 196, 255, 0.58)',
    wickBody: '#352216',
    wickTip: '#F0882E',
    wickCollar: '#6D4724',
  }),
  candle: Object.freeze({
    glassBaseTop: 'rgba(132, 92, 42, 0.68)',
    glassBaseMid: 'rgba(222, 174, 78, 0.74)',
    glassBaseBot: 'rgba(118, 74, 28, 0.76)',
    innerAmber: [255, 194, 82],
    innerGold: [255, 238, 172],
    innerCore: [255, 252, 230],
    ribShadow: 'rgba(112, 68, 24, 0.52)',
    ribHighlight: 'rgba(255, 246, 208, 0.52)',
    rimOuter: 'rgba(250, 212, 128, 0.88)',
    rimInnerDark: 'rgba(104, 62, 22, 0.58)',
    coolReflect: 'rgba(210, 232, 255, 0.76)',
    coolReflectSoft: 'rgba(182, 218, 255, 0.36)',
    warmReflect: 'rgba(255, 248, 216, 0.82)',
    warmReflectSoft: 'rgba(255, 224, 148, 0.42)',
    flameOuter: 'rgba(255, 168, 48, 0.88)',
    flameMid: 'rgba(255, 228, 108, 0.96)',
    flameCore: 'rgba(255, 253, 236, 0.99)',
    flameBaseBlue: 'rgba(154, 210, 255, 0.66)',
    wickBody: '#3E2B1E',
    wickTip: '#F7AC54',
    wickCollar: '#845F38',
  }),
});

function clampRange(value, min, max, fallback) {
  if (!Number.isFinite(value)) return fallback;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Deterministic 32-bit PRNG (mulberry32).
 */
function createSeededRandom(seed) {
  let state = (Number.isFinite(seed) ? Math.floor(seed) : 2828) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Resolve line width respecting hard floor (desktop >= 1.5px, mobile >= 1.25px).
 * Never emits sub-1.0px strokes.
 */
function pickLineWidth(desired, minFloor) {
  const floor = Math.max(1.25, minFloor);
  if (!Number.isFinite(desired)) return floor;
  return Math.max(floor, desired);
}

/**
 * Compute shade geometry metrics centered at (cx, cy).
 */
function buildShadeMetrics(cx, cy, size) {
  const h = size;
  const wTop = size * 0.66;
  const wBelly = size * 0.80;
  const wBot = size * 0.44;
  const topY = cy - h * 0.46;
  const shoulderY = cy - h * 0.24;
  const bellyY = cy - h * 0.04;
  const botY = cy + h * 0.46;

  return {
    cx,
    cy,
    h,
    wTop,
    wBelly,
    wBot,
    topY,
    shoulderY,
    bellyY,
    botY,
    halfTop: wTop * 0.5,
    halfBelly: wBelly * 0.5,
    halfBot: wBot * 0.5,
    crownLift: h * 0.075,
    baseDip: h * 0.055,
  };
}

/**
 * Trace the tapered vintage glass sconce shade silhouette.
 */
function traceGlassShade(ctx, m) {
  const { cx, topY, shoulderY, bellyY, botY, halfTop, halfBelly, halfBot, crownLift, baseDip } = m;

  ctx.beginPath();
  // Top crown arch (left -> right)
  ctx.moveTo(cx - halfTop, topY + crownLift * 0.35);
  ctx.quadraticCurveTo(cx, topY - crownLift, cx + halfTop, topY + crownLift * 0.35);

  // Right wall: shoulder flare -> gently tapering waist -> lower neck
  ctx.bezierCurveTo(
    cx + halfBelly * 1.06, shoulderY,
    cx + halfBelly * 0.96, bellyY + (botY - bellyY) * 0.28,
    cx + halfBot, botY - baseDip * 0.35
  );

  // Bottom curved rim (right -> left)
  ctx.quadraticCurveTo(cx, botY + baseDip, cx - halfBot, botY - baseDip * 0.35);

  // Left wall: lower neck -> belly -> shoulder arch
  ctx.bezierCurveTo(
    cx - halfBelly * 0.96, bellyY + (botY - bellyY) * 0.28,
    cx - halfBelly * 1.06, shoulderY,
    cx - halfTop, topY + crownLift * 0.35
  );

  ctx.closePath();
}

/**
 * Draw interior warm luminescence strictly inside the clipped glass shade.
 * Uses `drawGlowSprite` from `glow_atlas.js` as primary, with a radial gradient
 * fallback for headless contexts without OffscreenCanvas.
 */
function drawInteriorGlow(ctx, m, tone, flameX, flameY, intensity, atlas) {
  const spriteOpts = atlas ? { atlas, compositeOperation: 'lighter' } : { compositeOperation: 'lighter' };

  // Tight internal amber fill glow centered near the flame (confined inside clip)
  const rAmber = m.h * 0.50;
  const rGold = m.h * 0.34;
  const rCore = m.h * 0.20;

  const drewAmber = drawGlowSprite(
    ctx,
    'amber',
    flameX,
    flameY - m.h * 0.03,
    rAmber,
    clampRange(0.76 * intensity, 0, 1, 0.76),
    spriteOpts
  );
  const drewGold = drawGlowSprite(
    ctx,
    'warm_gold',
    flameX,
    flameY - m.h * 0.05,
    rGold,
    clampRange(0.84 * intensity, 0, 1, 0.84),
    spriteOpts
  );
  const drewCore = drawGlowSprite(
    ctx,
    'warm_gold',
    flameX,
    flameY - m.h * 0.07,
    rCore,
    clampRange(0.68 * intensity, 0, 1, 0.68),
    spriteOpts
  );

  if (!drewAmber || !drewGold || !drewCore) {
    // Graceful radial gradient fallback strictly clipped to the glass shade
    const [ar, ag, ab] = tone.innerAmber;
    const [gr, gg, gb] = tone.innerGold;
    const [cr, cg, cb] = tone.innerCore;

    const grad = ctx.createRadialGradient(
      flameX,
      flameY - m.h * 0.04,
      m.h * 0.02,
      flameX,
      flameY - m.h * 0.02,
      m.h * 0.54
    );
    grad.addColorStop(0.0, `rgba(${cr}, ${cg}, ${cb}, ${clampRange(0.92 * intensity, 0, 1, 0.92)})`);
    grad.addColorStop(0.28, `rgba(${gr}, ${gg}, ${gb}, ${clampRange(0.80 * intensity, 0, 1, 0.80)})`);
    grad.addColorStop(0.64, `rgba(${ar}, ${ag}, ${ab}, ${clampRange(0.46 * intensity, 0, 1, 0.46)})`);
    grad.addColorStop(1.0, `rgba(${ar}, ${ag}, ${ab}, 0.0)`);

    ctx.fillStyle = grad;
    ctx.fillRect(m.cx - m.halfBelly * 1.3, m.topY - m.crownLift * 1.5, m.wBelly * 1.3, m.h * 1.25);
  }
}

/**
 * Draw vertical curved fluted glass ribs across the shade interior.
 * Normalized rib positions u in [-1, 1] converge naturally toward top and bottom.
 */
function drawVerticalRibs(ctx, m, tone, minLineWidth, ribCount) {
  const count = Math.max(3, Math.min(7, ribCount));
  const halfStep = (count - 1) * 0.5;
  const topAnchorY = m.topY + m.crownLift * 0.10;
  const botAnchorY = m.botY + m.baseDip * 0.15;
  const midY = (topAnchorY + botAnchorY) * 0.5;
  const bulgeOffset = m.h * 0.028;

  const shadowLW = pickLineWidth(m.h * 0.026, minLineWidth);
  const highlightLW = pickLineWidth(m.h * 0.020, minLineWidth);

  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  for (let i = 0; i < count; i++) {
    const u = (i - halfStep) / (halfStep + 0.55); // roughly -0.78..+0.78
    const absU = Math.abs(u);
    const xTop = m.cx + u * m.halfTop * 0.90;
    const xCtrl = m.cx + u * m.halfBelly * 1.02;
    const xBot = m.cx + u * m.halfBot * 0.90;
    const yCtrl = midY - (1 - absU * 0.4) * bulgeOffset;

    // Rib recessed amber seam
    ctx.beginPath();
    ctx.moveTo(xTop, topAnchorY - Math.cos(u * 1.3) * m.crownLift * 0.5);
    ctx.quadraticCurveTo(xCtrl, yCtrl, xBot, botAnchorY + Math.cos(u * 1.2) * m.baseDip * 0.4);
    ctx.strokeStyle = tone.ribShadow;
    ctx.lineWidth = shadowLW;
    ctx.stroke();

    // Adjacent warm glass specular flute highlight (shifted slightly toward center light)
    const dirToLight = u >= 0 ? -1 : 1;
    const shift = Math.max(1.15, m.h * 0.022) * dirToLight;

    ctx.beginPath();
    ctx.moveTo(xTop + shift * 0.72, topAnchorY + m.h * 0.03);
    ctx.quadraticCurveTo(xCtrl + shift, yCtrl, xBot + shift * 0.68, botAnchorY - m.h * 0.03);
    ctx.strokeStyle = tone.ribHighlight;
    ctx.lineWidth = highlightLW;
    ctx.stroke();
  }
}

/**
 * Draw tiny internal wick stub and multi-layered teardrop micro-flame.
 */
function drawWickAndFlame(ctx, m, tone, flameX, flameBaseY, lean, flickerScale, minLineWidth) {
  const wickW = Math.max(minLineWidth * 1.15, m.h * 0.032);
  const wickH = m.h * 0.085;
  const collarW = m.h * 0.14;
  const collarH = Math.max(minLineWidth * 1.4, m.h * 0.038);

  // Small internal wick collar / wax pool nub at lower center (NOT an exterior bracket)
  ctx.beginPath();
  ctx.ellipse(flameX, flameBaseY + wickH + collarH * 0.25, collarW * 0.5, collarH * 0.5, 0, 0, Math.PI * 2);
  ctx.fillStyle = tone.wickCollar;
  ctx.fill();
  ctx.strokeStyle = tone.rimInnerDark;
  ctx.lineWidth = pickLineWidth(m.h * 0.018, minLineWidth);
  ctx.stroke();

  // Wick stem
  ctx.beginPath();
  ctx.moveTo(flameX, flameBaseY + wickH);
  ctx.quadraticCurveTo(flameX + lean * 0.18, flameBaseY + wickH * 0.45, flameX + lean * 0.25, flameBaseY);
  ctx.strokeStyle = tone.wickBody;
  ctx.lineWidth = wickW;
  ctx.lineCap = 'round';
  ctx.stroke();

  // Ember tip
  ctx.beginPath();
  ctx.arc(flameX + lean * 0.25, flameBaseY, Math.max(1.2, wickW * 0.55), 0, Math.PI * 2);
  ctx.fillStyle = tone.wickTip;
  ctx.fill();

  // Teardrop flame dimensions
  const fH = m.h * 0.30 * flickerScale;
  const fW = m.h * 0.135 * flickerScale;
  const tipX = flameX + lean;
  const tipY = flameBaseY - fH;
  const baseY = flameBaseY + m.h * 0.015;

  // Outer amber flame envelope
  ctx.beginPath();
  ctx.moveTo(flameX, baseY);
  ctx.bezierCurveTo(
    flameX + fW * 0.95, baseY - fH * 0.20,
    flameX + fW * 0.65 + lean * 0.55, baseY - fH * 0.68,
    tipX, tipY
  );
  ctx.bezierCurveTo(
    flameX - fW * 0.65 + lean * 0.55, baseY - fH * 0.68,
    flameX - fW * 0.95, baseY - fH * 0.20,
    flameX, baseY
  );
  ctx.closePath();
  ctx.fillStyle = tone.flameOuter;
  ctx.fill();

  // Mid vivid gold tongue
  const mH = fH * 0.78;
  const mW = fW * 0.72;
  ctx.beginPath();
  ctx.moveTo(flameX, baseY - fH * 0.04);
  ctx.bezierCurveTo(
    flameX + mW * 0.95, baseY - mH * 0.22,
    flameX + mW * 0.60 + lean * 0.45, baseY - mH * 0.68,
    flameX + lean * 0.72, baseY - mH
  );
  ctx.bezierCurveTo(
    flameX - mW * 0.60 + lean * 0.45, baseY - mH * 0.68,
    flameX - mW * 0.95, baseY - mH * 0.22,
    flameX, baseY - fH * 0.04
  );
  ctx.closePath();
  ctx.fillStyle = tone.flameMid;
  ctx.fill();

  // Bright pale cream inner core
  const cH = fH * 0.48;
  const cW = fW * 0.44;
  ctx.beginPath();
  ctx.moveTo(flameX, baseY - fH * 0.09);
  ctx.bezierCurveTo(
    flameX + cW * 0.95, baseY - cH * 0.28,
    flameX + cW * 0.50 + lean * 0.30, baseY - cH * 0.72,
    flameX + lean * 0.42, baseY - cH - fH * 0.06
  );
  ctx.bezierCurveTo(
    flameX - cW * 0.50 + lean * 0.30, baseY - cH * 0.72,
    flameX - cW * 0.95, baseY - cH * 0.28,
    flameX, baseY - fH * 0.09
  );
  ctx.closePath();
  ctx.fillStyle = tone.flameCore;
  ctx.fill();

  // Subtle cool-blue flame root kiss right above wick tip
  ctx.beginPath();
  ctx.ellipse(flameX + lean * 0.12, baseY - fH * 0.055, fW * 0.30, Math.max(1.2, fH * 0.065), 0, 0, Math.PI * 2);
  ctx.fillStyle = tone.flameBaseBlue;
  ctx.fill();
}

/**
 * Draw top cool moonlight reflection and top warm internal bounce highlights.
 */
function drawTopReflections(ctx, m, tone, minLineWidth) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Soft cool moonlight wash arc on upper-left shoulder
  ctx.beginPath();
  ctx.moveTo(m.cx - m.halfTop * 0.80, m.topY + m.h * 0.09);
  ctx.quadraticCurveTo(
    m.cx - m.halfBelly * 0.82, m.shoulderY + m.h * 0.02,
    m.cx - m.halfBelly * 0.66, m.bellyY + m.h * 0.08
  );
  ctx.strokeStyle = tone.coolReflectSoft;
  ctx.lineWidth = pickLineWidth(m.h * 0.072, minLineWidth * 1.4);
  ctx.stroke();

  // Crisp cool moonlight specular glint on upper-left shoulder
  ctx.beginPath();
  ctx.moveTo(m.cx - m.halfTop * 0.76, m.topY + m.h * 0.11);
  ctx.quadraticCurveTo(
    m.cx - m.halfBelly * 0.79, m.shoulderY + m.h * 0.01,
    m.cx - m.halfBelly * 0.68, m.bellyY + m.h * 0.02
  );
  ctx.strokeStyle = tone.coolReflect;
  ctx.lineWidth = pickLineWidth(m.h * 0.032, minLineWidth);
  ctx.stroke();

  // Secondary cool dot glint on upper-left glass lip
  ctx.beginPath();
  ctx.arc(m.cx - m.halfTop * 0.42, m.topY + m.h * 0.055, Math.max(1.2, m.h * 0.026), 0, Math.PI * 2);
  ctx.fillStyle = tone.coolReflect;
  ctx.fill();

  // Warm internal bounce wash across upper crown / upper-right curve
  ctx.beginPath();
  ctx.moveTo(m.cx - m.halfTop * 0.18, m.topY + m.h * 0.015);
  ctx.quadraticCurveTo(
    m.cx + m.halfTop * 0.42, m.topY - m.crownLift * 0.12,
    m.cx + m.halfTop * 0.76, m.topY + m.h * 0.12
  );
  ctx.strokeStyle = tone.warmReflectSoft;
  ctx.lineWidth = pickLineWidth(m.h * 0.062, minLineWidth * 1.3);
  ctx.stroke();

  // Crisp warm top specular rim highlight
  ctx.beginPath();
  ctx.moveTo(m.cx - m.halfTop * 0.08, m.topY + m.h * 0.018);
  ctx.quadraticCurveTo(
    m.cx + m.halfTop * 0.40, m.topY + m.h * 0.004,
    m.cx + m.halfTop * 0.68, m.topY + m.h * 0.105
  );
  ctx.strokeStyle = tone.warmReflect;
  ctx.lineWidth = pickLineWidth(m.h * 0.028, minLineWidth);
  ctx.stroke();

  // Warm lower-right inner glass bounce curve (subtle depth counter-glint)
  ctx.beginPath();
  ctx.moveTo(m.cx + m.halfBelly * 0.54, m.bellyY + m.h * 0.14);
  ctx.quadraticCurveTo(
    m.cx + m.halfBot * 0.72, m.botY - m.h * 0.14,
    m.cx + m.halfBot * 0.46, m.botY - m.h * 0.055
  );
  ctx.strokeStyle = tone.warmReflectSoft;
  ctx.lineWidth = pickLineWidth(m.h * 0.026, minLineWidth);
  ctx.stroke();
}

/**
 * Draw crisp translucent glass rim bevels around the silhouette.
 */
function drawGlassRim(ctx, m, tone, minLineWidth) {
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Inner dark glass thickness bevel
  traceGlassShade(ctx, m);
  ctx.strokeStyle = tone.rimInnerDark;
  ctx.lineWidth = pickLineWidth(m.h * 0.044, minLineWidth * 1.25);
  ctx.stroke();

  // Main warm golden glass rim stroke
  traceGlassShade(ctx, m);
  ctx.strokeStyle = tone.rimOuter;
  ctx.lineWidth = pickLineWidth(m.h * 0.026, minLineWidth);
  ctx.stroke();

  // Upper lip edge thickness crescent
  ctx.beginPath();
  ctx.moveTo(m.cx - m.halfTop * 0.92, m.topY + m.crownLift * 0.42);
  ctx.quadraticCurveTo(m.cx, m.topY + m.crownLift * 1.35, m.cx + m.halfTop * 0.92, m.topY + m.crownLift * 0.42);
  ctx.strokeStyle = tone.warmReflect;
  ctx.lineWidth = pickLineWidth(m.h * 0.022, minLineWidth);
  ctx.stroke();
}

/**
 * Draw an atomic wall-sconce interior glowing glass shade and wick micro-flame.
 *
 * @param {CanvasRenderingContext2D | object} ctx
 * @param {{ x: number, y: number, size: number }} anchor Center (x, y) and shade height (size)
 * @param {object} [opts]
 * @param {number} [opts.seed=2828] Deterministic variation seed
 * @param {'warm'|'amber'|'candle'} [opts.tone='warm'] Glass & flame palette variant
 * @param {number} [opts.intensity=1] Internal luminance multiplier [0.2, 1.3]
 * @param {boolean} [opts.mobile=false] If true, line-width floor is 1.25px; desktop is 1.5px
 * @param {number} [opts.phase] Optional deterministic sway phase in radians
 * @param {number} [opts.ribs=5] Number of vertical fluted glass ribs (3..7)
 * @param {object} [opts.atlas] Optional pre-baked glow atlas for `drawGlowSprite`
 */
export function drawSconceGlassCore(ctx, anchor, opts = {}) {
  if (!ctx || !anchor) return;
  const cx = Number.isFinite(anchor.x) ? anchor.x : 0;
  const cy = Number.isFinite(anchor.y) ? anchor.y : 0;
  const size = clampRange(anchor.size, 8, 512, 36);

  const isMobile = Boolean(opts.mobile || opts.isMobile);
  const minLineWidth = isMobile ? 1.25 : 1.5;
  const tone = TONES[opts.tone] || TONES.warm;
  const intensity = clampRange(opts.intensity, 0.2, 1.3, 1.0);
  const rng = createSeededRandom(opts.seed);

  const ribCount = Number.isFinite(opts.ribs)
    ? Math.round(opts.ribs)
    : 5;

  const baseLean = (rng() - 0.5) * size * 0.085;
  const phaseLean = Number.isFinite(opts.phase) ? Math.sin(opts.phase) * size * 0.025 : 0;
  const flameLean = baseLean + phaseLean;
  const flickerScale = (0.95 + rng() * 0.12) * (0.90 + intensity * 0.10);

  const m = buildShadeMetrics(cx, cy, size);
  const flameX = cx + (rng() - 0.5) * size * 0.022;
  const flameBaseY = cy + size * 0.16;

  ctx.save();
  try {
    // 1. Clip strictly to the glass shade silhouette so NO wide outer glow leaks
    ctx.save();
    traceGlassShade(ctx, m);
    ctx.clip();

    // Translucent warm yellow glass base gradient
    const baseGrad = ctx.createLinearGradient(cx, m.topY - m.crownLift, cx, m.botY + m.baseDip);
    baseGrad.addColorStop(0.0, tone.glassBaseTop);
    baseGrad.addColorStop(0.46, tone.glassBaseMid);
    baseGrad.addColorStop(1.0, tone.glassBaseBot);
    ctx.fillStyle = baseGrad;
    ctx.fillRect(cx - m.halfBelly * 1.25, m.topY - m.crownLift * 1.4, m.wBelly * 1.25, m.h * 1.25);

    // Internal warm glow strictly inside glass silhouette
    drawInteriorGlow(ctx, m, tone, flameX, flameBaseY - size * 0.12, intensity, opts.atlas);

    // Center tiny wick nub & teardrop micro-flame
    drawWickAndFlame(ctx, m, tone, flameX, flameBaseY, flameLean, flickerScale, minLineWidth);

    // Vertical fluted glass ribs across the front face
    drawVerticalRibs(ctx, m, tone, minLineWidth, ribCount);

    // Top cool moonlight & warm internal bounce specular reflections
    drawTopReflections(ctx, m, tone, minLineWidth);

    ctx.restore();

    // 2. Crisp glass shade outer rim & upper lip thickness
    drawGlassRim(ctx, m, tone, minLineWidth);
  } finally {
    ctx.restore();
  }
}
