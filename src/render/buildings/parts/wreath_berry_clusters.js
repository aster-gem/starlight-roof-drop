/**
 * HB-31: Christmas Wreath Holly Berry Clusters (Isolated Berry Cluster Layer Only)
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 *
 * Draws ONLY 3-5 staggered clusters of plump red holly berries positioned around
 * an implied wreath ring `anchor = { x, y, r }`. Each berry features:
 * - Soft dark ambient occlusion / contact shadow beneath (no Canvas blur filter)
 * - Deep cool burgundy-crimson to warm bright scarlet 3D radial gradient
 * - Subtle bounce-light warmth along the shadowed rim
 * - Crisp primary bright specular highlight dot (+ secondary micro sheen)
 * - Subtle recessed calyx dimple on select front-facing berries
 * - Clean painterly dark-wine contour (>= 1.5px desktop, >= 1.25px mobile)
 *
 * Strictly excludes pine needle rings, holly leaves, and ribbon bows.
 */

const DEFAULTS = Object.freeze({
  seed: 3101,
  minDesktopStroke: 1.5,
  minMobileStroke: 1.25,
  defaultLightAngle: -Math.PI * 0.68,
});

// Warm-to-cool rich holly berry color ramp (RGB strings for Canvas 2D & PyCairo compatibility)
const PALETTE = Object.freeze({
  shadowDeep: 'rgba(18, 4, 12, 0.56)',
  shadowMid: 'rgba(34, 6, 16, 0.28)',
  shadowClear: 'rgba(34, 6, 16, 0)',
  aoBetween: 'rgba(26, 3, 10, 0.50)',
  aoClear: 'rgba(26, 3, 10, 0)',
  outline: 'rgba(42, 6, 16, 0.88)',
  calyxDark: 'rgba(32, 4, 10, 0.82)',
  calyxRim: 'rgba(255, 130, 118, 0.28)',
  specCore: 'rgba(255, 250, 244, 0.94)',
  specSoft: 'rgba(255, 232, 224, 0.52)',
  specClear: 'rgba(255, 232, 224, 0)',
  bounceWarm: 'rgba(242, 86, 68, 0.34)',
  bounceClear: 'rgba(242, 86, 68, 0)',
});

function clamp(value, min, max, fallback) {
  if (!Number.isFinite(value)) return fallback;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

/**
 * Deterministic PRNG (mulberry32) for repeatable cluster placement per seed.
 */
function createSeededRandom(seed) {
  let state = (Number.isFinite(seed) ? Math.floor(seed) : DEFAULTS.seed) >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/**
 * Normalize angle difference into [-PI, PI].
 */
function angleDist(a, b) {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return Math.abs(d);
}

/**
 * Build 3-5 asymmetric, well-spaced cluster anchor angles around the wreath ring,
 * avoiding exact bow position at 12 o'clock (-PI/2) so clusters nestle naturally.
 */
function buildClusterAngles(count, rand, avoidAngle) {
  const presets = {
    3: [-2.28, -0.48, 1.38],
    4: [-2.42, -0.72, 0.78, 2.28],
    5: [-2.52, -0.78, 0.32, 1.62, 2.52],
  };

  const base = presets[count] || presets[4];
  const jitterAmp = count === 5 ? 0.14 : 0.18;
  const globalTwist = (rand() - 0.5) * 0.24;

  return base.map((angle) => {
    let a = angle + globalTwist + (rand() - 0.5) * jitterAmp;
    // Gently push away from the reserved bow center (12 o'clock by default)
    if (angleDist(a, avoidAngle) < 0.36) {
      const sign = a >= avoidAngle ? 1 : -1;
      a = avoidAngle + sign * 0.38;
    }
    return a;
  });
}

/**
 * Generate organic staggered berries inside a single cluster, sorted back-to-front.
 */
function buildClusterBerries(cx, cy, baseBerryR, tangentAngle, rand, clusterIdx) {
  const layouts = [
    // Classic tight triad
    [
      { u: -0.92, v: 0.42, s: 0.96, z: 0 },
      { u: 0.88, v: 0.34, s: 0.92, z: 1 },
      { u: -0.02, v: -0.76, s: 1.06, z: 2 },
    ],
    // Plump quartet pyramid
    [
      { u: -1.16, v: 0.56, s: 0.88, z: 0 },
      { u: 1.12, v: 0.48, s: 0.90, z: 1 },
      { u: -0.18, v: -0.82, s: 0.98, z: 2 },
      { u: 0.24, v: 0.32, s: 1.08, z: 3 },
    ],
    // Asymmetric quintet sprig
    [
      { u: -1.42, v: 0.36, s: 0.84, z: 0 },
      { u: 1.38, v: 0.22, s: 0.86, z: 1 },
      { u: -0.44, v: -0.92, s: 0.94, z: 2 },
      { u: 0.58, v: -0.62, s: 0.96, z: 3 },
      { u: 0.04, v: 0.42, s: 1.10, z: 4 },
    ],
    // Tight sweeping quad
    [
      { u: -1.32, v: -0.18, s: 0.86, z: 0 },
      { u: 1.24, v: 0.28, s: 0.88, z: 1 },
      { u: -0.24, v: 0.68, s: 0.96, z: 2 },
      { u: 0.28, v: -0.34, s: 1.08, z: 3 },
    ],
  ];

  const chosen = layouts[(clusterIdx + Math.floor(rand() * 2)) % layouts.length];
  const cosT = Math.cos(tangentAngle);
  const sinT = Math.sin(tangentAngle);

  const berries = chosen.map((slot, idx) => {
    const jitterU = (rand() - 0.5) * 0.22;
    const jitterV = (rand() - 0.5) * 0.20;
    const u = (slot.u + jitterU) * baseBerryR;
    const v = (slot.v + jitterV) * baseBerryR;

    const bx = cx + u * cosT - v * sinT;
    const by = cy + u * sinT + v * cosT;
    const br = baseBerryR * slot.s * (0.94 + rand() * 0.14);

    // Slight hue/warmth shift per berry so clusters feel alive & hand-painted
    const warmthShift = (rand() - 0.5) * 0.16;
    const calyxRoll = rand();
    const hasCalyx = idx >= chosen.length - 2 || calyxRoll > 0.52;
    const calyxAngle = Math.PI * (0.16 + rand() * 0.28);
    const calyxDist = 0.28 + rand() * 0.20;

    return {
      x: bx,
      y: by,
      r: br,
      z: slot.z,
      warmthShift,
      hasCalyx,
      calyxAngle,
      calyxDist,
    };
  });

  // Back-to-front draw order with subtle depth nudge by screen y
  berries.sort((a, b) => a.z - b.z || a.y - b.y);
  return berries;
}

/**
 * Draw soft layered contact AO beneath the whole cluster so berries press into the wreath.
 */
function drawClusterBaseShadow(ctx, cx, cy, baseBerryR, lx, ly) {
  const sx = cx - lx * baseBerryR * 0.34;
  const sy = cy - ly * baseBerryR * 0.42 + baseBerryR * 0.24;
  const shadowR = baseBerryR * 2.55;

  const grad = ctx.createRadialGradient(sx, sy, baseBerryR * 0.22, sx, sy, shadowR);
  grad.addColorStop(0.0, PALETTE.shadowDeep);
  grad.addColorStop(0.54, PALETTE.shadowMid);
  grad.addColorStop(1.0, PALETTE.shadowClear);

  ctx.beginPath();
  ctx.arc(sx, sy, shadowR, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();
}

/**
 * Draw a single plump red holly berry with cool-to-warm 3D gradient,
 * bottom contact AO shadow, bounce rim warmth, crisp specular dot, and clean ink outline.
 */
function drawSingleBerry(ctx, berry, lx, ly, strokeWidth, isForeground) {
  const { x, y, r, warmthShift, hasCalyx, calyxAngle, calyxDist } = berry;

  // 1. Subtle bottom/underside cast shadow for depth overlap onto lower berries or wreath
  const aoOffsetX = -lx * r * 0.24;
  const aoOffsetY = -ly * r * 0.28 + r * 0.18;
  const aoR = r * (isForeground ? 1.38 : 1.24);
  const aoGrad = ctx.createRadialGradient(
    x + aoOffsetX,
    y + aoOffsetY,
    r * 0.12,
    x + aoOffsetX,
    y + aoOffsetY,
    aoR
  );
  aoGrad.addColorStop(0.0, isForeground ? PALETTE.aoBetween : PALETTE.shadowMid);
  aoGrad.addColorStop(0.68, PALETTE.shadowMid);
  aoGrad.addColorStop(1.0, PALETTE.aoClear);

  ctx.beginPath();
  ctx.arc(x + aoOffsetX, y + aoOffsetY, aoR, 0, Math.PI * 2);
  ctx.fillStyle = aoGrad;
  ctx.fill();

  // 2. Main plump berry body: deep cool burgundy -> rich crimson -> warm bright scarlet
  const hiX = x + lx * r * 0.36;
  const hiY = y + ly * r * 0.36;
  const warmR = Math.round(clamp(245 + warmthShift * 28, 224, 255, 245));
  const warmG = Math.round(clamp(72 + warmthShift * 42, 46, 98, 72));
  const warmB = Math.round(clamp(56 + warmthShift * 24, 38, 74, 56));
  const midR = Math.round(clamp(174 + warmthShift * 22, 148, 198, 174));
  const midG = Math.round(clamp(18 + warmthShift * 14, 10, 32, 18));
  const midB = Math.round(clamp(36 + warmthShift * 10, 26, 48, 36));

  const bodyGrad = ctx.createRadialGradient(hiX, hiY, r * 0.06, x, y, r * 1.06);
  bodyGrad.addColorStop(0.0, `rgb(${warmR}, ${warmG}, ${warmB})`);
  bodyGrad.addColorStop(0.32, '#DC202B');
  bodyGrad.addColorStop(0.68, `rgb(${midR}, ${midG}, ${midB})`);
  bodyGrad.addColorStop(0.90, '#6B091D');
  bodyGrad.addColorStop(1.0, '#360513');

  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // 3. Subtle warm reflected bounce light tucked near the opposite shadowed rim
  const bounceX = x - lx * r * 0.42;
  const bounceY = y - ly * r * 0.38;
  const bounceGrad = ctx.createRadialGradient(bounceX, bounceY, r * 0.02, bounceX, bounceY, r * 0.56);
  bounceGrad.addColorStop(0.0, PALETTE.bounceWarm);
  bounceGrad.addColorStop(1.0, PALETTE.bounceClear);

  ctx.beginPath();
  ctx.arc(x, y, r * 0.94, 0, Math.PI * 2);
  ctx.fillStyle = bounceGrad;
  ctx.fill();

  // 4. Optional subtle blossom-end calyx dimple on front/mid berries
  if (hasCalyx && r >= 4.2) {
    const dimpleX = x + Math.cos(calyxAngle) * r * calyxDist;
    const dimpleY = y + Math.sin(calyxAngle) * r * calyxDist;
    const dimpleR = Math.max(1.05, r * 0.14);

    ctx.beginPath();
    ctx.arc(dimpleX, dimpleY, dimpleR * 1.35, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.calyxRim;
    ctx.fill();

    ctx.beginPath();
    ctx.arc(dimpleX, dimpleY, dimpleR, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.calyxDark;
    ctx.fill();
  }

  // 5. Crisp bright specular highlight dot + soft halo seat
  const specX = x + lx * r * 0.40;
  const specY = y + ly * r * 0.40;
  const specHaloR = Math.max(1.6, r * 0.34);

  const specGrad = ctx.createRadialGradient(specX, specY, 0, specX, specY, specHaloR);
  specGrad.addColorStop(0.0, PALETTE.specSoft);
  specGrad.addColorStop(1.0, PALETTE.specClear);

  ctx.beginPath();
  ctx.arc(specX, specY, specHaloR, 0, Math.PI * 2);
  ctx.fillStyle = specGrad;
  ctx.fill();

  // Crisp glossy dot aligned perpendicular to light vector
  const dotRx = Math.max(1.1, r * 0.24);
  const dotRy = Math.max(0.85, r * 0.15);
  const dotRot = Math.atan2(ly, lx) + Math.PI * 0.5;

  ctx.save();
  ctx.translate(specX, specY);
  ctx.rotate(dotRot);
  ctx.beginPath();
  ctx.ellipse(0, 0, dotRx, dotRy, 0, 0, Math.PI * 2);
  ctx.fillStyle = PALETTE.specCore;
  ctx.fill();
  ctx.restore();

  // Secondary tiny crisp sparkle on larger foreground berries
  if (isForeground && r >= 6.0) {
    const sx2 = x + lx * r * 0.16;
    const sy2 = y + ly * r * 0.56;
    ctx.beginPath();
    ctx.arc(sx2, sy2, Math.max(1.0, r * 0.085), 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.specCore;
    ctx.fill();
  }

  // 6. Clean dark-wine contour outline (enforces >= 1.5px desktop / >= 1.25px mobile)
  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.lineWidth = strokeWidth;
  ctx.strokeStyle = PALETTE.outline;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();
}

/**
 * Draw 3-5 staggered plump holly berry clusters along an implied Christmas wreath ring.
 *
 * @param {CanvasRenderingContext2D | object} ctx Target 2D rendering context.
 * @param {{ x: number, y: number, r: number }} anchor Wreath center `(x, y)` and nominal radius `r`.
 * @param {object} [opts] Optional configuration.
 * @param {number} [opts.seed=3101] Deterministic PRNG seed.
 * @param {boolean} [opts.isMobile=false] Use mobile stroke floor (1.25px) instead of desktop (1.5px).
 * @param {number} [opts.lineWidth] Optional explicit contour line width (clamped to floor).
 * @param {number} [opts.clusterCount] Explicit cluster count clamped to [3, 5].
 * @param {number} [opts.berryScale=1] Multiplier for individual berry radius in [0.6, 1.6].
 * @param {number} [opts.ringRatio=0.84] Radial ratio of cluster anchors relative to `anchor.r`.
 * @param {number} [opts.lightAngle] Key light angle in radians (default upper-left winter light).
 * @param {number} [opts.avoidAngle=-Math.PI/2] Angle reserved for top bow (default 12 o'clock).
 * @returns {number} Total number of berries rendered across all clusters.
 */
export function drawWreathBerryClusters(ctx, anchor, opts = {}) {
  if (!ctx || !anchor) return 0;

  const { x, y, r } = anchor;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r) || r <= 0) {
    return 0;
  }

  const isMobile = Boolean(opts.isMobile || opts.mobile);
  const strokeFloor = isMobile ? DEFAULTS.minMobileStroke : DEFAULTS.minDesktopStroke;
  const computedStroke = Math.max(strokeFloor, r * (isMobile ? 0.022 : 0.028));
  const strokeWidth = Number.isFinite(opts.lineWidth)
    ? Math.max(strokeFloor, opts.lineWidth)
    : computedStroke;

  const rand = createSeededRandom(opts.seed);
  const lightAngle = Number.isFinite(opts.lightAngle)
    ? opts.lightAngle
    : DEFAULTS.defaultLightAngle;
  const lx = Math.cos(lightAngle);
  const ly = Math.sin(lightAngle);

  const avoidAngle = Number.isFinite(opts.avoidAngle) ? opts.avoidAngle : -Math.PI * 0.5;
  const berryScale = clamp(opts.berryScale, 0.6, 1.6, 1.0);
  const ringRatio = clamp(opts.ringRatio, 0.62, 1.02, 0.84);

  const clusterCount = Number.isFinite(opts.clusterCount)
    ? Math.round(clamp(opts.clusterCount, 3, 5, 4))
    : 3 + Math.floor(rand() * 3); // Deterministic 3, 4, or 5

  const angles = buildClusterAngles(clusterCount, rand, avoidAngle);

  let drawnBerries = 0;

  ctx.save();
  try {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    for (let i = 0; i < angles.length; i += 1) {
      const angle = angles[i];
      const radialJitter = (rand() - 0.5) * 0.12;
      const dist = r * clamp(ringRatio + radialJitter, 0.66, 0.96, ringRatio);
      const cx = x + Math.cos(angle) * dist;
      const cy = y + Math.sin(angle) * dist;
      const tangentAngle = angle + Math.PI * 0.5 + (rand() - 0.5) * 0.34;
      const baseBerryR = Math.max(2.6, r * (0.095 + rand() * 0.022) * berryScale);

      // Soft bottom contact AO under the entire cluster
      drawClusterBaseShadow(ctx, cx, cy, baseBerryR, lx, ly);

      // Staggered plump berries rendered back-to-front
      const berries = buildClusterBerries(cx, cy, baseBerryR, tangentAngle, rand, i);
      for (let j = 0; j < berries.length; j += 1) {
        const isForeground = j >= berries.length - 2;
        drawSingleBerry(ctx, berries[j], lx, ly, strokeWidth, isForeground);
        drawnBerries += 1;
      }
    }
  } finally {
    ctx.restore();
  }

  return drawnBerries;
}
