/**
 * HB-26: Vertical Brass / Wrought-Iron Door Lock Escutcheon & Keyhole
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 * Pure lock hardware only: strictly no door panel, no handle, no knocker, no hinges.
 * Zero canvas blur filter usage (pure layered geometry, gradients, and crisp strokes).
 */

const MATERIAL_PRESETS = {
  brass: {
    lit: '#f6d88a',
    mid: '#d4a345',
    deep: '#875c18',
    edgeDark: '#362107',
    outline: '#1d1205',
    groove: '#54380c',
    rimHighlight: '#fff0bd',
    bevelLit: '#fbe29e',
    bevelDark: '#4a300b',
    screwLit: '#fce5a2',
    screwMid: '#c99538',
    screwDeep: '#6c4711',
    screwSlot: '#231606',
    patina: 'rgba(110, 72, 18, 0.22)',
    sheen: 'rgba(255, 245, 200, 0.34)',
    cavityRimLit: '#e8c068',
    cavityWall: '#1b1409',
    cavityVoid: '#05070c',
    scuff: 'rgba(255, 232, 168, 0.24)',
    contactShadow: 'rgba(5, 9, 18, 0.56)',
  },
  agedBrass: {
    lit: '#dfc27c',
    mid: '#b08438',
    deep: '#694916',
    edgeDark: '#2c1c07',
    outline: '#181005',
    groove: '#432d0d',
    rimHighlight: '#f5dca0',
    bevelLit: '#e9cf8e',
    bevelDark: '#3d280b',
    screwLit: '#e8cc88',
    screwMid: '#a17730',
    screwDeep: '#543910',
    screwSlot: '#1e1305',
    patina: 'rgba(65, 86, 62, 0.26)',
    sheen: 'rgba(248, 230, 178, 0.26)',
    cavityRimLit: '#cfab5e',
    cavityWall: '#171209',
    cavityVoid: '#05070c',
    scuff: 'rgba(240, 214, 150, 0.20)',
    contactShadow: 'rgba(5, 9, 18, 0.58)',
  },
  wroughtIron: {
    lit: '#828b9c',
    mid: '#4d5563',
    deep: '#272c36',
    edgeDark: '#12151b',
    outline: '#090b10',
    groove: '#1b1f27',
    rimHighlight: '#b9c4d6',
    bevelLit: '#9aa5b8',
    bevelDark: '#181c24',
    screwLit: '#97a1b3',
    screwMid: '#525a69',
    screwDeep: '#22262f',
    screwSlot: '#0c0e13',
    patina: 'rgba(22, 26, 34, 0.34)',
    sheen: 'rgba(205, 220, 245, 0.22)',
    cavityRimLit: '#8d98ab',
    cavityWall: '#11141a',
    cavityVoid: '#04060a',
    scuff: 'rgba(190, 206, 230, 0.20)',
    contactShadow: 'rgba(3, 6, 14, 0.62)',
  },
  bronze: {
    lit: '#d49a70',
    mid: '#9b6440',
    deep: '#5a341d',
    edgeDark: '#26140a',
    outline: '#160b05',
    groove: '#3b2112',
    rimHighlight: '#f0c4a0',
    bevelLit: '#dfb08a',
    bevelDark: '#361d0f',
    screwLit: '#e3b28c',
    screwMid: '#915a37',
    screwDeep: '#4a2916',
    screwSlot: '#1c0e07',
    patina: 'rgba(72, 42, 24, 0.28)',
    sheen: 'rgba(255, 218, 186, 0.26)',
    cavityRimLit: '#c98e64',
    cavityWall: '#1a1009',
    cavityVoid: '#05060b',
    scuff: 'rgba(240, 198, 162, 0.20)',
    contactShadow: 'rgba(5, 9, 18, 0.58)',
  },
};

function mulberry32(seed) {
  let a = (seed >>> 0) || 1;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(input) {
  if (typeof input === 'number' && Number.isFinite(input)) {
    return (Math.floor(input * 2654435761) ^ 0x9e3779b9) >>> 0;
  }
  const str = String(input ?? 'hb26-escutcheon');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function resolvePalette(opts, rng) {
  const key = opts.variant || opts.material || opts.tone;
  if (key && MATERIAL_PRESETS[key]) return MATERIAL_PRESETS[key];
  const roll = rng();
  if (roll < 0.62) return MATERIAL_PRESETS.brass;
  if (roll < 0.82) return MATERIAL_PRESETS.agedBrass;
  return MATERIAL_PRESETS.wroughtIron;
}

/**
 * Traces the vertical escutcheon plate silhouette centered at (0, 0).
 * Supports 'arch', 'shield', and 'beveled' vertical heritage profiles.
 */
function traceEscutcheonPath(ctx, w, h, shape, inset = 0) {
  const hw = Math.max(2, w * 0.5 - inset);
  const hh = Math.max(4, h * 0.5 - inset);

  ctx.beginPath();

  if (shape === 'beveled') {
    const cx = Math.min(hw * 0.42, hh * 0.16);
    const cy = Math.min(hh * 0.18, hw * 0.58);
    ctx.moveTo(0, -hh);
    ctx.lineTo(hw - cx * 0.45, -hh + cy * 0.55);
    ctx.lineTo(hw, -hh + cy * 1.45);
    ctx.lineTo(hw, hh - cy * 1.45);
    ctx.lineTo(hw - cx * 0.45, hh - cy * 0.55);
    ctx.lineTo(0, hh);
    ctx.lineTo(-hw + cx * 0.45, hh - cy * 0.55);
    ctx.lineTo(-hw, hh - cy * 1.45);
    ctx.lineTo(-hw, -hh + cy * 1.45);
    ctx.lineTo(-hw + cx * 0.45, -hh + cy * 0.55);
    ctx.closePath();
    return;
  }

  if (shape === 'shield') {
    const neckY = hh * 0.68;
    const crownY = -hh * 0.72;
    const shoulderX = hw * 0.96;
    const waistX = hw * 0.86;
    ctx.moveTo(0, -hh);
    ctx.bezierCurveTo(
      hw * 0.56, -hh * 0.94,
      shoulderX, crownY - hh * 0.12,
      shoulderX, crownY + hh * 0.14
    );
    ctx.bezierCurveTo(
      hw * 1.02, -hh * 0.24,
      waistX, 0,
      waistX, hh * 0.08
    );
    ctx.bezierCurveTo(
      waistX, hh * 0.34,
      shoulderX, hh * 0.52,
      shoulderX * 0.92, neckY
    );
    ctx.bezierCurveTo(
      hw * 0.80, hh * 0.88,
      hw * 0.38, hh * 0.96,
      0, hh
    );
    ctx.bezierCurveTo(
      -hw * 0.38, hh * 0.96,
      -hw * 0.80, hh * 0.88,
      -shoulderX * 0.92, neckY
    );
    ctx.bezierCurveTo(
      -shoulderX, hh * 0.52,
      -waistX, hh * 0.34,
      -waistX, hh * 0.08
    );
    ctx.bezierCurveTo(
      -waistX, 0,
      -hw * 1.02, -hh * 0.24,
      -shoulderX, crownY + hh * 0.14
    );
    ctx.bezierCurveTo(
      -shoulderX, crownY - hh * 0.12,
      -hw * 0.56, -hh * 0.94,
      0, -hh
    );
    ctx.closePath();
    return;
  }

  // Default: 'arch' — classic rounded vertical pill with subtle pointed crest
  const r = hw;
  const straightTop = -hh + r * 1.08;
  const straightBottom = hh - r * 1.08;
  ctx.moveTo(0, -hh);
  ctx.bezierCurveTo(
    hw * 0.68, -hh * 0.98,
    hw, straightTop - r * 0.42,
    hw, straightTop
  );
  ctx.lineTo(hw, straightBottom);
  ctx.bezierCurveTo(
    hw, straightBottom + r * 0.42,
    hw * 0.68, hh * 0.98,
    0, hh
  );
  ctx.bezierCurveTo(
    -hw * 0.68, hh * 0.98,
    -hw, straightBottom + r * 0.42,
    -hw, straightBottom
  );
  ctx.lineTo(-hw, straightTop);
  ctx.bezierCurveTo(
    -hw, straightTop - r * 0.42,
    -hw * 0.68, -hh * 0.98,
    0, -hh
  );
  ctx.closePath();
}

/**
 * Traces a classic skeleton-key keyhole path centered around (0, ky).
 */
function traceKeyholePath(ctx, ky, kr, slotTopHalf, slotBottomHalf, slotLen) {
  const sinAngle = clamp(slotTopHalf / kr, 0.2, 0.85);
  const cosAngle = Math.sqrt(Math.max(0.01, 1 - sinAngle * sinAngle));
  const joinY = ky + kr * cosAngle;
  const bottomY = ky + slotLen;
  const startAngle = Math.atan2(cosAngle, sinAngle);
  const endAngle = Math.PI - startAngle;

  ctx.beginPath();
  ctx.arc(0, ky, kr, startAngle, endAngle, true);
  ctx.lineTo(-slotBottomHalf, bottomY - slotBottomHalf * 0.24);
  ctx.quadraticCurveTo(0, bottomY + slotBottomHalf * 0.14, slotBottomHalf, bottomY - slotBottomHalf * 0.24);
  ctx.lineTo(slotTopHalf, joinY);
  ctx.closePath();
}

function drawScrew(ctx, sx, sy, sr, angle, palette, mainLw, detailLw) {
  // Recessed countersink ring
  ctx.beginPath();
  ctx.arc(sx, sy, sr * 1.24, 0, Math.PI * 2);
  ctx.fillStyle = palette.edgeDark;
  ctx.fill();

  // Subtle lit bottom-right rim of the countersink recess
  ctx.beginPath();
  ctx.arc(sx, sy, sr * 1.22, Math.PI * 0.12, Math.PI * 0.88);
  ctx.strokeStyle = palette.rimHighlight;
  ctx.lineWidth = detailLw;
  ctx.globalAlpha = 0.45;
  ctx.stroke();
  ctx.globalAlpha = 1;

  // Dome metallic screw head
  const sg = ctx.createRadialGradient(
    sx - sr * 0.34,
    sy - sr * 0.36,
    sr * 0.12,
    sx,
    sy,
    sr * 1.05
  );
  sg.addColorStop(0, palette.screwLit);
  sg.addColorStop(0.55, palette.screwMid);
  sg.addColorStop(1, palette.screwDeep);

  ctx.beginPath();
  ctx.arc(sx, sy, sr, 0, Math.PI * 2);
  ctx.fillStyle = sg;
  ctx.fill();

  // Screw head outer contour
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = Math.max(1.0, mainLw * 0.68);
  ctx.stroke();

  // Slotted screwdriver groove
  const cosA = Math.cos(angle);
  const sinA = Math.sin(angle);
  const halfLen = sr * 0.72;
  ctx.beginPath();
  ctx.moveTo(sx - cosA * halfLen, sy - sinA * halfLen);
  ctx.lineTo(sx + cosA * halfLen, sy + sinA * halfLen);
  ctx.strokeStyle = palette.screwSlot;
  ctx.lineWidth = Math.max(1.05, sr * 0.34);
  ctx.lineCap = 'round';
  ctx.stroke();

  // Crisp lit lip along one edge of the slot
  const nx = -sinA * Math.max(0.7, sr * 0.18);
  const ny = cosA * Math.max(0.7, sr * 0.18);
  ctx.beginPath();
  ctx.moveTo(sx - cosA * halfLen * 0.82 + nx, sy - sinA * halfLen * 0.82 + ny);
  ctx.lineTo(sx + cosA * halfLen * 0.82 + nx, sy + sinA * halfLen * 0.82 + ny);
  ctx.strokeStyle = palette.rimHighlight;
  ctx.lineWidth = Math.max(1.0, detailLw * 0.9);
  ctx.globalAlpha = 0.55;
  ctx.stroke();
  ctx.globalAlpha = 1;
}

/**
 * Draws a vertical brass or wrought-iron door lock escutcheon with top/bottom screws,
 * pressed dark bevel edge, and deep skeleton-key keyhole.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, size: number }} anchor
 * @param {object} [opts]
 * @returns {{ x: number, y: number, width: number, height: number, variant: string, shape: string }}
 */
export function drawDoorLockEscutcheon(ctx, anchor, opts = {}) {
  if (!ctx || !anchor) return null;

  const x = Number.isFinite(anchor.x) ? anchor.x : 0;
  const y = Number.isFinite(anchor.y) ? anchor.y : 0;
  const size = Math.max(16, Number.isFinite(anchor.size) ? anchor.size : 64);
  const rng = mulberry32(hashSeed(opts.seed));

  const isMobile = Boolean(opts.mobile || opts.isMobile);
  const minMainLw = isMobile ? 1.25 : 1.5;
  const mainLw = Math.max(minMainLw, Number.isFinite(opts.lineWidth) ? opts.lineWidth : size * 0.030);
  const detailLw = Math.max(1.0, Math.min(mainLw * 0.78, Math.max(1.0, size * 0.018)));

  const palette = resolvePalette(opts, rng);
  const variantName =
    (opts.variant && MATERIAL_PRESETS[opts.variant] && opts.variant) ||
    (opts.material && MATERIAL_PRESETS[opts.material] && opts.material) ||
    Object.keys(MATERIAL_PRESETS).find((k) => MATERIAL_PRESETS[k] === palette) ||
    'brass';

  const shapePool = ['arch', 'shield', 'beveled'];
  const shape = shapePool.includes(opts.shape)
    ? opts.shape
    : shapePool[Math.floor(rng() * shapePool.length)];

  const h = size;
  const aspect = clamp(Number.isFinite(opts.aspect) ? opts.aspect : 0.38 + (rng() - 0.5) * 0.04, 0.32, 0.46);
  const w = h * aspect;
  const rotation = Number.isFinite(opts.rotation) ? opts.rotation : 0;
  const alpha = clamp(Number.isFinite(opts.alpha) ? opts.alpha : 1, 0, 1);

  ctx.save();
  ctx.translate(x, y);
  if (rotation !== 0) ctx.rotate(rotation);
  if (alpha < 1) ctx.globalAlpha *= alpha;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 1) Pressed-on offset contact shadow (pure geometry, zero blur)
  const offX = Math.max(1.2, size * 0.036);
  const offY = Math.max(1.6, size * 0.046);
  ctx.save();
  ctx.translate(offX, offY);
  traceEscutcheonPath(ctx, w, h, shape, -Math.max(0.5, size * 0.008));
  ctx.fillStyle = palette.contactShadow;
  ctx.fill();
  ctx.restore();

  // 2) Pressed outer dark rim skirt (压合暗边) giving physical thickness
  const skirtOffset = Math.max(1.0, size * 0.022);
  ctx.save();
  ctx.translate(skirtOffset * 0.45, skirtOffset * 0.68);
  traceEscutcheonPath(ctx, w, h, shape, -skirtOffset * 0.32);
  ctx.fillStyle = palette.edgeDark;
  ctx.fill();
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = mainLw;
  ctx.stroke();
  ctx.restore();

  // 3) Main plate base fill with metallic gradient
  const plateGrad = ctx.createLinearGradient(-w * 0.52, -h * 0.5, w * 0.56, h * 0.52);
  plateGrad.addColorStop(0.0, palette.lit);
  plateGrad.addColorStop(0.28, palette.mid);
  plateGrad.addColorStop(0.62, palette.mid);
  plateGrad.addColorStop(0.86, palette.deep);
  plateGrad.addColorStop(1.0, palette.edgeDark);

  traceEscutcheonPath(ctx, w, h, shape, 0);
  ctx.fillStyle = plateGrad;
  ctx.fill();

  // 4) Clipped surface detailing: chamfer bevels, vertical sheen, deterministic patina
  ctx.save();
  traceEscutcheonPath(ctx, w, h, shape, 0);
  ctx.clip();

  // Diagonal brushed metallic specular ribbon
  const sheenGrad = ctx.createLinearGradient(-w * 0.55, -h * 0.32, w * 0.52, h * 0.08);
  sheenGrad.addColorStop(0.0, 'rgba(255,255,255,0)');
  sheenGrad.addColorStop(0.38, palette.sheen);
  sheenGrad.addColorStop(0.54, 'rgba(255,255,255,0)');
  ctx.fillStyle = sheenGrad;
  ctx.fillRect(-w * 0.6, -h * 0.55, w * 1.2, h * 1.1);

  // Inner raised face plateau (creates crisp chamfered bevel border)
  const bevelInset = Math.max(2.0, w * 0.14);
  traceEscutcheonPath(ctx, w, h, shape, bevelInset);
  const faceGrad = ctx.createLinearGradient(-w * 0.35, -h * 0.44, w * 0.40, h * 0.46);
  faceGrad.addColorStop(0.0, palette.bevelLit);
  faceGrad.addColorStop(0.22, palette.mid);
  faceGrad.addColorStop(0.76, palette.deep);
  faceGrad.addColorStop(1.0, palette.bevelDark);
  ctx.globalAlpha = 0.72;
  ctx.fillStyle = faceGrad;
  ctx.fill();
  ctx.globalAlpha = 1;

  // Crisp top-left specular bevel stroke & bottom-right shadow bevel stroke
  ctx.save();
  ctx.translate(-Math.max(0.8, size * 0.012), -Math.max(0.8, size * 0.012));
  traceEscutcheonPath(ctx, w, h, shape, bevelInset * 0.85);
  ctx.strokeStyle = palette.rimHighlight;
  ctx.lineWidth = detailLw;
  ctx.globalAlpha = 0.62;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(Math.max(0.8, size * 0.012), Math.max(0.8, size * 0.012));
  traceEscutcheonPath(ctx, w, h, shape, bevelInset * 0.85);
  ctx.strokeStyle = palette.edgeDark;
  ctx.lineWidth = detailLw;
  ctx.globalAlpha = 0.78;
  ctx.stroke();
  ctx.restore();

  // Deterministic subtle hammered patina marks (no sub-1px noise)
  const markCount = 2 + Math.floor(rng() * 3);
  ctx.strokeStyle = palette.patina;
  ctx.lineWidth = Math.max(1.0, detailLw * 0.95);
  for (let i = 0; i < markCount; i += 1) {
    const mx = (rng() - 0.5) * w * 0.48;
    const my = (rng() - 0.5) * h * 0.62;
    const mr = Math.max(1.4, w * (0.07 + rng() * 0.07));
    const a0 = rng() * Math.PI * 2;
    ctx.beginPath();
    ctx.arc(mx, my, mr, a0, a0 + Math.PI * (0.65 + rng() * 0.55));
    ctx.stroke();
  }

  // Soft pressed groove frame inside the chamfer
  const grooveInset = bevelInset + Math.max(1.2, w * 0.055);
  traceEscutcheonPath(ctx, w, h, shape, grooveInset);
  ctx.strokeStyle = palette.groove;
  ctx.lineWidth = Math.max(1.0, detailLw * 0.92);
  ctx.globalAlpha = 0.72;
  ctx.stroke();
  ctx.globalAlpha = 1;

  ctx.restore();

  // 5) Crisp main outer contour
  traceEscutcheonPath(ctx, w, h, shape, 0);
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = mainLw;
  ctx.stroke();

  // Top-left crisp outer specular rim highlight clipped to plate silhouette
  ctx.save();
  traceEscutcheonPath(ctx, w, h, shape, Math.max(0.6, mainLw * 0.42));
  ctx.clip();
  ctx.save();
  ctx.translate(Math.max(1.0, size * 0.015), Math.max(1.0, size * 0.015));
  traceEscutcheonPath(ctx, w, h, shape, Math.max(0.6, mainLw * 0.42));
  ctx.strokeStyle = palette.rimHighlight;
  ctx.lineWidth = Math.max(1.0, detailLw * 1.15);
  ctx.globalAlpha = 0.62;
  ctx.stroke();
  ctx.restore();
  ctx.restore();

  // 6) Top & bottom mounting screws
  const screwOffsetY = h * 0.355;
  const screwR = clamp(w * 0.145, 2.2, 16);
  const topScrewAngle = (rng() - 0.5) * Math.PI * 0.95;
  const botScrewAngle = (rng() - 0.5) * Math.PI * 0.95;

  drawScrew(ctx, 0, -screwOffsetY, screwR, topScrewAngle, palette, mainLw, detailLw);
  drawScrew(ctx, 0, screwOffsetY, screwR, botScrewAngle, palette, mainLw, detailLw);

  // 7) Deep keyhole assembly in center
  const ky = -h * 0.045;
  const kr = clamp(w * 0.215, 2.8, 22);
  const slotTopHalf = kr * 0.46;
  const slotBottomHalf = kr * 0.66;
  const slotLen = h * 0.205;

  // Raised keyhole collar bevel shadow & lit ring
  ctx.save();
  ctx.translate(0.9, 1.1);
  traceKeyholePath(ctx, ky, kr + Math.max(1.2, w * 0.055), slotTopHalf + 0.9, slotBottomHalf + 0.9, slotLen + 1.0);
  ctx.strokeStyle = palette.cavityRimLit;
  ctx.lineWidth = detailLw;
  ctx.globalAlpha = 0.62;
  ctx.stroke();
  ctx.restore();

  ctx.save();
  ctx.translate(-0.7, -0.9);
  traceKeyholePath(ctx, ky, kr + Math.max(1.0, w * 0.045), slotTopHalf + 0.7, slotBottomHalf + 0.7, slotLen + 0.8);
  ctx.strokeStyle = palette.edgeDark;
  ctx.lineWidth = Math.max(1.0, detailLw * 1.1);
  ctx.globalAlpha = 0.78;
  ctx.stroke();
  ctx.restore();

  // Inner stepped wall depth fill
  traceKeyholePath(ctx, ky, kr, slotTopHalf, slotBottomHalf, slotLen);
  const wallGrad = ctx.createLinearGradient(-kr, ky - kr, kr, ky + slotLen);
  wallGrad.addColorStop(0.0, palette.cavityVoid);
  wallGrad.addColorStop(0.45, palette.cavityWall);
  wallGrad.addColorStop(1.0, palette.edgeDark);
  ctx.fillStyle = wallGrad;
  ctx.fill();

  // Deep inner void cavity (offset slightly up-left to expose lit inner thickness on bottom-right)
  ctx.save();
  traceKeyholePath(ctx, ky, kr, slotTopHalf, slotBottomHalf, slotLen);
  ctx.clip();

  const innerScale = 0.84;
  ctx.translate(-Math.max(0.6, kr * 0.12), -Math.max(0.7, kr * 0.14));
  traceKeyholePath(
    ctx,
    ky,
    kr * innerScale,
    slotTopHalf * innerScale,
    slotBottomHalf * innerScale,
    slotLen * 0.96
  );
  ctx.fillStyle = palette.cavityVoid;
  ctx.fill();

  // Deepest ward-back vertical slot hint inside the barrel
  ctx.fillStyle = '#010205';
  ctx.fillRect(-slotTopHalf * 0.36, ky - kr * 0.35, slotTopHalf * 0.72, slotLen * 1.12);

  ctx.restore();

  // Crisp keyhole rim outline
  traceKeyholePath(ctx, ky, kr, slotTopHalf, slotBottomHalf, slotLen);
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = Math.max(1.1, mainLw * 0.85);
  ctx.stroke();

  // Subtle key-wear scuff arcs around the barrel rim (>= 1.0px)
  ctx.beginPath();
  ctx.arc(0, ky, kr * 1.38, Math.PI * 0.72, Math.PI * 1.18);
  ctx.strokeStyle = palette.scuff;
  ctx.lineWidth = Math.max(1.0, detailLw * 0.92);
  ctx.stroke();

  ctx.restore();

  return {
    x,
    y,
    width: w,
    height: h,
    variant: variantName,
    shape,
  };
}

export default drawDoorLockEscutcheon;
