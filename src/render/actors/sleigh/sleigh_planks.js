/**
 * src/render/actors/sleigh/sleigh_planks.js — Atomic sleigh plank side-panel component (REF-SUB-SL-03)
 *
 * Zero-build pure ES module. Strictly NO ctx.shadowBlur usage.
 * Unified local coordinate frame:
 *   - Origin (0, 0): hull bottom midpoint
 *   - Length: x ∈ [-36, +36]
 *   - Height: y ∈ [-20, 0]
 *
 * Features:
 *   - 4-layer arched jointed wooden plank strakes with stepped wood-tone transitions
 *   - Recessed dark seam grooves between all 4 courses + staggered butt-joints
 *   - Slightly arched wood grain fibers & subtle wood knot details per plank
 *   - Lit upper bevel highlights & lower edge undercut bevels catching overhead light
 *   - Livery variant support (named presets or custom livery color object)
 *   - Strict ctx.save()/restore() state isolation
 */

const LIVERY_PRESETS = {
  classic: {
    sleighBody: '#5E2D1E',
    sleighBodyLight: '#8F4B30',
    sleighBodyDark: '#2E130B',
    grainColor: '#3D2E54',
    bevelLight: '#E8B88A',
    plankGap: '#2A1F3D',
  },
  walnut: {
    sleighBody: '#4A2F22',
    sleighBodyLight: '#7A513B',
    sleighBodyDark: '#24150E',
    grainColor: '#3D2E54',
    bevelLight: '#DFC0A0',
    plankGap: '#2A1F3D',
  },
  royal: {
    sleighBody: '#6E1E2C',
    sleighBodyLight: '#A23546',
    sleighBodyDark: '#350B14',
    grainColor: '#3D2E54',
    bevelLight: '#F0B6A2',
    plankGap: '#2A1F3D',
  },
  arctic: {
    sleighBody: '#355068',
    sleighBodyLight: '#5C82A0',
    sleighBodyDark: '#192938',
    grainColor: '#3D2E54',
    bevelLight: '#C6E0F5',
    plankGap: '#2A1F3D',
  },
  pine: {
    sleighBody: '#7D4E29',
    sleighBodyLight: '#B87A46',
    sleighBodyDark: '#422510',
    grainColor: '#3D2E54',
    bevelLight: '#F5D3A3',
    plankGap: '#2A1F3D',
  },
  midnight: {
    sleighBody: '#2E304F',
    sleighBodyLight: '#4F5380',
    sleighBodyDark: '#17182B',
    grainColor: '#3D2E54',
    bevelLight: '#BCC2EB',
    plankGap: '#2A1F3D',
  },
};

const DEFAULT_LIVERY = LIVERY_PRESETS.classic;
const _planksGradCache = new WeakMap();

function getPlankGradients(ctx, resolved, pal) {
  let byLivery = _planksGradCache.get(ctx);
  if (!byLivery) {
    byLivery = new Map();
    _planksGradCache.set(ctx, byLivery);
  }
  const key = `${resolved.sleighBody}|${resolved.sleighBodyLight}|${resolved.sleighBodyDark}|${resolved.grainColor}|${resolved.bevelLight}|${resolved.plankGap}`;
  let entry = byLivery.get(key);
  if (entry) return entry;

  const vertical = [];
  for (let p = 0; p < 4; p++) {
    const midTop = seamY(0, p);
    const midBot = seamY(0, p + 1);
    const grad = ctx.createLinearGradient(0, midTop - 2.2, 0, midBot + 0.6);
    grad.addColorStop(0, toRgba(pal.top[p], 1));
    grad.addColorStop(0.24, toRgba(pal.base[p], 1));
    grad.addColorStop(0.82, toRgba(pal.base[p], 1));
    grad.addColorStop(1, toRgba(pal.bottom[p], 1));
    vertical.push(grad);
  }

  const horizontal = ctx.createLinearGradient(-36, 0, 36, 0);
  horizontal.addColorStop(0, toRgba(pal.dark, 0.24));
  horizontal.addColorStop(0.45, toRgba(pal.light, 0.06));
  horizontal.addColorStop(0.86, toRgba(pal.bevelLight, 0.073));
  horizontal.addColorStop(1, toRgba(pal.dark, 0.18));

  const ao = ctx.createLinearGradient(0, -20, 0, 0);
  ao.addColorStop(0, toRgba(pal.bevelLight, 0.10));
  ao.addColorStop(0.28, toRgba(pal.light, 0));
  ao.addColorStop(0.76, toRgba(pal.dark, 0.08));
  ao.addColorStop(1, 'rgba(42, 26, 48, 0.34)');

  entry = { vertical, horizontal, ao };
  byLivery.set(key, entry);
  return entry;
}

function parseHex(color) {
  if (typeof color !== 'string') return null;
  const clean = color.trim().replace(/^#/, '');
  if (clean.length === 3) {
    const r = parseInt(clean[0] + clean[0], 16);
    const g = parseInt(clean[1] + clean[1], 16);
    const b = parseInt(clean[2] + clean[2], 16);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : [r, g, b];
  }
  if (clean.length === 6) {
    const r = parseInt(clean.slice(0, 2), 16);
    const g = parseInt(clean.slice(2, 4), 16);
    const b = parseInt(clean.slice(4, 6), 16);
    return Number.isNaN(r) || Number.isNaN(g) || Number.isNaN(b) ? null : [r, g, b];
  }
  return null;
}

function clampByte(n) {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function mixRgb(a, b, t) {
  const k = Math.max(0, Math.min(1, t));
  return [
    clampByte(a[0] + (b[0] - a[0]) * k),
    clampByte(a[1] + (b[1] - a[1]) * k),
    clampByte(a[2] + (b[2] - a[2]) * k),
  ];
}

function toRgba(rgb, alpha = 1) {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${alpha})`;
}

function resolveLivery(livery) {
  if (typeof livery === 'string') {
    const key = livery.trim().toLowerCase();
    return { ...(LIVERY_PRESETS[key] || DEFAULT_LIVERY) };
  }
  if (livery && typeof livery === 'object') {
    const basePreset =
      typeof livery.id === 'string' && LIVERY_PRESETS[livery.id.toLowerCase()]
        ? LIVERY_PRESETS[livery.id.toLowerCase()]
        : DEFAULT_LIVERY;
    return {
      sleighBody: livery.sleighBody || basePreset.sleighBody,
      sleighBodyLight: livery.sleighBodyLight || basePreset.sleighBodyLight,
      sleighBodyDark: livery.sleighBodyDark || basePreset.sleighBodyDark,
      grainColor: livery.grainColor || basePreset.grainColor,
      bevelLight: livery.bevelLight || basePreset.bevelLight,
      plankGap: livery.plankGap || basePreset.plankGap,
    };
  }
  return { ...DEFAULT_LIVERY };
}

/**
 * Arched sheer curve offset along hull length x ∈ [-36, +36].
 * Positive values curve slightly downward in the middle (classic sleigh belly arc),
 * while bow/stern sweep upward toward the gunwale corners.
 */
function sheerOffset(x, strength = 1) {
  const t = x / 36; // [-1, +1]
  // Slight asymmetric lift: prow (+1) sweeps up higher than stern (-1)
  const asym = t > 0 ? 1.15 * t * t * t : 0.7 * Math.abs(t) * t * t;
  const bell = -2.4 * (t * t);
  return (bell - asym) * strength;
}

/**
 * Traces the outer sleigh hull side-panel silhouette strictly inside
 * x ∈ [-36, +36], y ∈ [-20, 0], with origin (0, 0) at bottom midpoint.
 */
function traceHullSilhouette(ctx) {
  ctx.beginPath();
  // Stern upper lip
  ctx.moveTo(-36, -18.8);
  // Upper gunwale sweeping down slightly across cabin, then rising to prow crest
  ctx.bezierCurveTo(-28, -19.8, -19, -15.6, -8, -14.6);
  ctx.bezierCurveTo(6, -13.4, 21, -15.2, 36, -19.6);
  // Prow stem curving downward to upturned chine toe
  ctx.bezierCurveTo(35.8, -13.2, 32.2, -7.2, 24.5, -3.1);
  // Bottom belly passing through hull bottom midpoint (0, 0)
  ctx.bezierCurveTo(16.2, -0.4, 7.8, 0, 0, 0);
  ctx.bezierCurveTo(-11.5, 0, -23.4, -1.6, -30.5, -5.2);
  // Stern heel sweeping back up to rear lip
  ctx.bezierCurveTo(-34.6, -8.4, -36, -13.2, -36, -18.8);
  ctx.closePath();
}

/**
 * Evaluates the y coordinate of horizontal seam index i ∈ [0..4] at x ∈ [-36, +36].
 * Seam 0 is above the top plank; seam 4 is below the bottom plank.
 */
function seamY(x, seamIndex) {
  const baseYs = [-19.8, -14.7, -9.8, -4.9, 0.2];
  const archStrengths = [0.65, 0.9, 1.0, 0.85, 0.55];
  // Slight gentle upward camber in center on seam lines for hand-bent timber feel
  const t = x / 36;
  const bend = -1.15 * (t * t) * archStrengths[seamIndex];
  const prowLift = t > 0 ? -0.95 * t * t * archStrengths[seamIndex] : -0.35 * t * t * archStrengths[seamIndex];
  return baseYs[seamIndex] + sheerOffset(x, archStrengths[seamIndex] * 0.55) + bend + prowLift;
}

/**
 * Traces the closed band polygon for plank course index p ∈ [0..3].
 */
function tracePlankBand(ctx, plankIndex) {
  const steps = 18;
  const xMin = -37;
  const xMax = 37;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const x = xMin + ((xMax - xMin) * i) / steps;
    const y = seamY(x, plankIndex);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  for (let i = steps; i >= 0; i--) {
    const x = xMin + ((xMax - xMin) * i) / steps;
    const y = seamY(x, plankIndex + 1);
    ctx.lineTo(x, y);
  }
  ctx.closePath();
}

/**
 * Draws a single curved seam curve across the hull for seam index i ∈ [1..3].
 */
function traceSeamCurve(ctx, seamIndex, yOffset = 0) {
  const steps = 20;
  const xMin = -37;
  const xMax = 37;
  ctx.beginPath();
  for (let i = 0; i <= steps; i++) {
    const x = xMin + ((xMax - xMin) * i) / steps;
    const y = seamY(x, seamIndex) + yOffset;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
}

/**
 * Computes per-plank tonal variation so all 4 courses show distinct, natural wood transition
 * from sunlit top strake to grounded dark bilge strake.
 */
function buildPlankPalette(livery) {
  const mid = parseHex(livery.sleighBody) || [94, 45, 30];
  const light = parseHex(livery.sleighBodyLight) || [143, 75, 48];
  const dark = parseHex(livery.sleighBodyDark) || [46, 19, 11];
  const grain = parseHex(livery.grainColor) || [38, 14, 7];
  const bevelLight = parseHex(livery.bevelLight) || [232, 184, 138];
  const gap = parseHex(livery.plankGap) || [23, 8, 4];

  // Top-to-bottom strake shift factors
  const strakeBaseMix = [
    mixRgb(mid, light, 0.72), // Plank 0: top lit strake
    mixRgb(mid, light, 0.30), // Plank 1: upper-mid warm strake
    mixRgb(mid, dark, 0.22),  // Plank 2: lower-mid rich strake
    mixRgb(mid, dark, 0.68),  // Plank 3: bottom shaded strake
  ];

  const strakeTopEdge = [
    mixRgb(strakeBaseMix[0], bevelLight, 0.38),
    mixRgb(strakeBaseMix[1], light, 0.42),
    mixRgb(strakeBaseMix[2], light, 0.24),
    mixRgb(strakeBaseMix[3], mid, 0.30),
  ];

  const strakeBottomEdge = [
    mixRgb(strakeBaseMix[0], dark, 0.32),
    mixRgb(strakeBaseMix[1], dark, 0.40),
    mixRgb(strakeBaseMix[2], dark, 0.48),
    mixRgb(strakeBaseMix[3], gap, 0.45),
  ];

  return {
    base: strakeBaseMix,
    top: strakeTopEdge,
    bottom: strakeBottomEdge,
    grain,
    bevelLight,
    gap,
    light,
    dark,
  };
}

// Deterministic staggered butt-joint positions (x) per plank course
const BUTT_JOINTS = [
  [-11.5, 16.0],   // Plank 0
  [-21.0, 4.2],    // Plank 1
  [-6.0, 19.5],    // Plank 2
  [-15.5, 9.0],    // Plank 3
];

// Deterministic subtle wood-knot positions: [plankIndex, x, yFrac, rx, ry, angle]
const WOOD_KNOTS = [
  [0, -24.0, 0.56, 2.3, 0.72, -0.06],
  [1, 13.5, 0.44, 2.6, 0.80, 0.05],
  [2, -16.8, 0.60, 2.1, 0.68, -0.04],
  [3, 1.8, 0.48, 2.5, 0.70, 0.03],
];

/**
 * Draws the 4-layer jointed wooden sleigh side panel inside local frame
 * x ∈ [-36, +36], y ∈ [-20, 0].
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} [opts]
 * @param {string|object|null} [opts.livery=null] Livery preset name or custom color object
 * @param {number} [opts.alpha=1] Global opacity multiplier
 * @param {number} [opts.offsetX=0] Local X offset
 * @param {number} [opts.offsetY=0] Local Y offset
 * @param {number} [opts.scaleX=1] Local X scale
 * @param {number} [opts.scaleY=1] Local Y scale
 * @param {boolean} [opts.showOuterRim=true] Whether to draw the subtle hull rim bevel stroke
 */
export function drawSleighPlanks(ctx, opts = {}) {
  const {
    livery = null,
    alpha = 1,
    offsetX = 0,
    offsetY = 0,
    scaleX = 1,
    scaleY = 1,
    showOuterRim = true,
  } = opts;

  const resolved = resolveLivery(livery);
  const pal = buildPlankPalette(resolved);
  const grads = typeof ctx.createLinearGradient === 'function'
    ? getPlankGradients(ctx, resolved, pal)
    : null;

  ctx.save();
  if (alpha !== 1) ctx.globalAlpha *= alpha;
  if (offsetX !== 0 || offsetY !== 0) ctx.translate(offsetX, offsetY);
  if (scaleX !== 1 || scaleY !== 1) ctx.scale(scaleX, scaleY);

  // Clip strictly to the sleigh hull side-panel silhouette
  ctx.save();
  traceHullSilhouette(ctx);
  ctx.clip();

  // Base deep shadow backing behind all planks so seams never leak background
  ctx.fillStyle = toRgba(pal.gap, 1);
  ctx.fillRect(-38, -22, 76, 24);

  // Draw the 4 stacked arched plank courses from top (0) to bottom (3)
  for (let p = 0; p < 4; p++) {
    ctx.save();
    tracePlankBand(ctx, p);
    ctx.clip();

    // Vertical wood-tone gradient per plank (cached per ctx & livery)
    ctx.fillStyle = grads ? grads.vertical[p] : toRgba(pal.base[p], 1);
    ctx.fillRect(-38, -22, 76, 24);

    // Subtle alternating board-section tonal shifts separated by butt joints
    const joints = BUTT_JOINTS[p];
    const segBounds = [-38, ...joints, 38];
    for (let s = 0; s < segBounds.length - 1; s++) {
      if (s % 2 === 1) {
        ctx.fillStyle = toRgba(pal.light, 0.08 + p * 0.015);
        ctx.fillRect(segBounds[s], -22, segBounds[s + 1] - segBounds[s], 24);
      } else if (s === 2) {
        ctx.fillStyle = toRgba(pal.dark, 0.11);
        ctx.fillRect(segBounds[s], -22, segBounds[s + 1] - segBounds[s], 24);
      }
    }

    // Horizontal bow-to-stern starlight sheen wash (cached per ctx & livery)
    if (grads) {
      ctx.fillStyle = grads.horizontal;
      ctx.fillRect(-38, -22, 76, 24);
    }

    // Slightly arched wood grain fibers inside this plank
    const grainLines = [0.18, 0.34, 0.52, 0.69, 0.85];
    for (let g = 0; g < grainLines.length; g++) {
      const frac = grainLines[g];
      const wobble = (g % 2 === 0 ? 1 : -1) * (0.28 + (p * 0.05));
      ctx.beginPath();
      const steps = 16;
      for (let i = 0; i <= steps; i++) {
        const x = -36 + (72 * i) / steps;
        const yTop = seamY(x, p);
        const yBot = seamY(x, p + 1);
        const archWave = Math.sin((x + p * 9 + g * 5) * 0.14) * wobble;
        const y = yTop + (yBot - yTop) * frac + archWave;
        if (i === 0) ctx.moveTo(x, y);
        else ctx.lineTo(x, y);
      }
      ctx.strokeStyle =
        g % 2 === 0
          ? toRgba(pal.grain, 0.26 + p * 0.04)
          : toRgba(pal.bevelLight, 0.14 - p * 0.018);
      ctx.lineWidth = g === 2 ? 0.52 : 0.32;
      ctx.lineCap = 'round';
      ctx.stroke();
    }

    // Subtle wood knot ellipse if assigned to this plank
    for (let k = 0; k < WOOD_KNOTS.length; k++) {
      const [kp, kx, kyFrac, rx, ry, ang] = WOOD_KNOTS[k];
      if (kp !== p) continue;
      const kyTop = seamY(kx, p);
      const kyBot = seamY(kx, p + 1);
      const ky = kyTop + (kyBot - kyTop) * kyFrac;

      ctx.save();
      ctx.translate(kx, ky);
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.ellipse(0, 0, rx, ry, 0, 0, Math.PI * 2);
      ctx.strokeStyle = toRgba(pal.grain, 0.34);
      ctx.lineWidth = 0.38;
      ctx.stroke();
      ctx.beginPath();
      ctx.ellipse(0, 0, rx * 0.45, ry * 0.45, 0, 0, Math.PI * 2);
      ctx.fillStyle = toRgba(pal.grain, 0.26);
      ctx.fill();
      ctx.restore();
    }

    // Staggered vertical butt-joint seam grooves & edge bevels
    for (let j = 0; j < joints.length; j++) {
      const jx = joints[j];
      const jyTop = seamY(jx, p);
      const jyBot = seamY(jx, p + 1);

      // Dark recessed vertical seam
      ctx.beginPath();
      ctx.moveTo(jx, jyTop);
      ctx.lineTo(jx, jyBot);
      ctx.strokeStyle = 'rgba(42, 26, 48, 0.34)';
      ctx.lineWidth = 0.72;
      ctx.stroke();

      // Subtle lit edge bevel on right side of butt joint
      ctx.beginPath();
      ctx.moveTo(jx + 0.58, jyTop + 0.25);
      ctx.lineTo(jx + 0.58, jyBot - 0.25);
      ctx.strokeStyle = toRgba(pal.bevelLight, 0.24 - p * 0.03);
      ctx.lineWidth = 0.36;
      ctx.stroke();
    }

    ctx.restore();
  }

  // Draw the 3 main horizontal recessed seam grooves & lit plank bevels
  for (let s = 1; s <= 3; s++) {
    // Upper edge undercut shadow just above the seam groove
    traceSeamCurve(ctx, s, -0.58);
    ctx.strokeStyle = toRgba(pal.dark, 0.55);
    ctx.lineWidth = 0.75;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Deep dark recessed seam groove
    traceSeamCurve(ctx, s, 0);
    ctx.strokeStyle = 'rgba(42, 26, 48, 0.34)';
    ctx.lineWidth = 0.88;
    ctx.lineCap = 'round';
    ctx.stroke();

    // Crisp sunlit top bevel highlight on the plank immediately below the seam
    traceSeamCurve(ctx, s, 0.64);
    ctx.strokeStyle = toRgba(pal.bevelLight, 0.42 - s * 0.055);
    ctx.lineWidth = 0.48;
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  // Top gunwale inner specular bevel along upper silhouette edge
  ctx.save();
  traceHullSilhouette(ctx);
  ctx.strokeStyle = toRgba(pal.bevelLight, 0.38);
  ctx.lineWidth = 1.05;
  ctx.stroke();
  ctx.restore();

  // Inner ambient occlusion vignette around hull perimeter (no shadowBlur, cached)
  if (grads) {
    ctx.fillStyle = grads.ao;
    ctx.fillRect(-38, -22, 76, 24);
  }

  ctx.restore(); // end hull clip

  // Subtle crisp outer contour rim bevel so the 4-layer panel reads cleanly on dark skies
  if (showOuterRim) {
    traceHullSilhouette(ctx);
    ctx.strokeStyle = 'rgba(42, 26, 48, 0.34)';
    ctx.lineWidth = 0.85;
    ctx.stroke();
  }

  ctx.restore();
}

export { LIVERY_PRESETS };
