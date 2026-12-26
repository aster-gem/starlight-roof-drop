/**
 * REF-SUB-SL-02: Atomic Sleigh Forged Support Struts & Brass Foot Collars
 *
 * Unified local coordinate system:
 *  - Origin (0, 0): Hull bottom midpoint
 *  - Hull length: x in [-36, +36]
 *  - Hull underside contact plane: y = 0
 *  - Runner ice-contact plane: y = +10
 *
 * Pure zero-build ES module. Strictly NO ctx.shadowBlur usage.
 */

export const DEFAULT_STRUT_ANCHORS = Object.freeze([
  Object.freeze({
    id: 'rear',
    topX: -19,
    topY: 0,
    bottomX: -21.5,
    bottomY: 8.8,
    ctrlX: -17.6,
    ctrlY: 4.5,
    width: 3.1,
    collarWidth: 6.0,
    topAngle: -0.14,
    bottomAngle: 0.04,
  }),
  Object.freeze({
    id: 'center',
    topX: -1,
    topY: 0,
    bottomX: -1.5,
    bottomY: 8.8,
    ctrlX: 1.8,
    ctrlY: 4.4,
    width: 3.0,
    collarWidth: 5.8,
    topAngle: 0.0,
    bottomAngle: 0.0,
  }),
  Object.freeze({
    id: 'front',
    topX: 17,
    topY: 0,
    bottomX: 19.5,
    bottomY: 8.8,
    ctrlX: 20.8,
    ctrlY: 4.3,
    width: 3.2,
    collarWidth: 6.2,
    topAngle: 0.14,
    bottomAngle: -0.05,
  }),
]);

export const DEFAULT_STRUT_PALETTE = Object.freeze({
  near: Object.freeze({
    ironOutline: '#2A1F3D',
    ironCore: '#3B4F66',
    ironMid: '#647D99',
    ironHighlight: '#DCEBFF',
    ironInnerShade: '#3D2E54',
    brassEdge: '#2A1F3D',
    brassDark: '#6A4414',
    brassMid: '#B8832B',
    brassBright: '#F4CF74',
    brassSpec: '#FFF3C4',
    rivetHole: '#3D2E54',
    rivetDome: '#E9BE62',
    rivetSpec: '#FFF9DE',
  }),
  far: Object.freeze({
    ironOutline: '#3D2E54',
    ironCore: '#263342',
    ironMid: '#3E5166',
    ironHighlight: 'rgba(182, 208, 234, 0.48)',
    ironInnerShade: '#3D2E54',
    brassEdge: '#3D2E54',
    brassDark: '#472E0E',
    brassMid: '#7D581F',
    brassBright: '#B08A42',
    brassSpec: '#D4B774',
    rivetHole: '#3D2E54',
    rivetDome: '#9D7935',
    rivetSpec: '#D6BD81',
  }),
});

function buildRoundedRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.arcTo(x + w, y, x + w, y + radius, radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.arcTo(x + w, y + h, x + w - radius, y + h, radius);
  ctx.lineTo(x + radius, y + h);
  ctx.arcTo(x, y + h, x, y + h - radius, radius);
  ctx.lineTo(x, y + radius);
  ctx.arcTo(x, y, x + radius, y, radius);
  ctx.closePath();
}

function normalizeAnchor(raw, index) {
  const topX = typeof raw.topX === 'number' ? raw.topX : 0;
  const topY = typeof raw.topY === 'number' ? raw.topY : 0;
  const bottomX = typeof raw.bottomX === 'number' ? raw.bottomX : topX;
  const bottomY = typeof raw.bottomY === 'number' ? raw.bottomY : 8.8;
  const spanX = bottomX - topX;
  const spanY = bottomY - topY;
  const defaultBend = spanX >= 0 ? 2.1 : 2.3;
  return {
    id: raw.id || `strut_${index}`,
    topX,
    topY,
    bottomX,
    bottomY,
    ctrlX: typeof raw.ctrlX === 'number' ? raw.ctrlX : topX + spanX * 0.5 + defaultBend,
    ctrlY: typeof raw.ctrlY === 'number' ? raw.ctrlY : topY + spanY * 0.5,
    width: typeof raw.width === 'number' ? raw.width : 3.0,
    collarWidth: typeof raw.collarWidth === 'number' ? raw.collarWidth : 5.8,
    topAngle: typeof raw.topAngle === 'number' ? raw.topAngle : 0,
    bottomAngle: typeof raw.bottomAngle === 'number' ? raw.bottomAngle : 0,
  };
}

const _strutsGradCache = new WeakMap();

function getUnitBrassGradient(ctx, palette) {
  if (typeof ctx.createLinearGradient !== 'function') return palette.brassMid;
  let byPal = _strutsGradCache.get(ctx);
  if (!byPal) {
    byPal = new Map();
    _strutsGradCache.set(ctx, byPal);
  }
  const key = `${palette.brassDark}|${palette.brassMid}|${palette.brassSpec}|${palette.brassBright}`;
  let grad = byPal.get(key);
  if (grad) return grad;
  grad = ctx.createLinearGradient(-1, 0, 1, 0);
  grad.addColorStop(0.0, palette.brassDark);
  grad.addColorStop(0.24, palette.brassMid);
  grad.addColorStop(0.45, palette.brassSpec);
  grad.addColorStop(0.66, palette.brassBright);
  grad.addColorStop(0.86, palette.brassMid);
  grad.addColorStop(1.0, palette.brassDark);
  byPal.set(key, grad);
  return grad;
}

function fillBrassScaled(ctx, halfSpan, palette) {
  const grad = getUnitBrassGradient(ctx, palette);
  ctx.save();
  ctx.scale(halfSpan || 1, 1);
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.restore();
}

function drawRivet(ctx, cx, cy, r, palette) {
  ctx.save();
  // Recessed collar ring
  ctx.beginPath();
  ctx.arc(cx, cy, r + 0.22, 0, Math.PI * 2);
  ctx.fillStyle = palette.rivetHole;
  ctx.fill();

  // Warm brass dome
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fillStyle = palette.rivetDome;
  ctx.fill();

  // Tiny upper-left specular pinpoint
  ctx.beginPath();
  ctx.arc(cx - r * 0.32, cy - r * 0.32, Math.max(0.24, r * 0.34), 0, Math.PI * 2);
  ctx.fillStyle = palette.rivetSpec;
  ctx.fill();
  ctx.restore();
}

function drawForgedStrutBar(ctx, anchor, palette, isFar) {
  const { topX, topY, bottomX, bottomY, ctrlX, ctrlY, width } = anchor;
  const strokeScale = isFar ? 0.86 : 1.0;
  const w = width * strokeScale;

  ctx.save();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'round';

  // 1) Dark forged outer bevel (ends tucked inside upper/lower brass collars)
  ctx.beginPath();
  ctx.moveTo(topX, topY + 0.35);
  ctx.quadraticCurveTo(ctrlX, ctrlY, bottomX, bottomY - 0.35);
  ctx.strokeStyle = palette.ironOutline;
  ctx.lineWidth = w + 0.75;
  ctx.stroke();

  // 2) Main wrought-iron core
  ctx.beginPath();
  ctx.moveTo(topX, topY + 0.35);
  ctx.quadraticCurveTo(ctrlX, ctrlY, bottomX, bottomY - 0.35);
  ctx.strokeStyle = palette.ironCore;
  ctx.lineWidth = w;
  ctx.stroke();

  // 3) Mid-tone forged bevel slightly offset toward light
  const shadeOffset = isFar ? -0.25 : -0.35;
  ctx.beginPath();
  ctx.moveTo(topX + shadeOffset, topY + 0.45);
  ctx.quadraticCurveTo(ctrlX + shadeOffset, ctrlY, bottomX + shadeOffset, bottomY - 0.45);
  ctx.strokeStyle = palette.ironMid;
  ctx.lineWidth = w * 0.52;
  ctx.stroke();

  // 4) Cold-steel specular ridge along the front edge of the arc
  const specOffset = isFar ? 0.48 : 0.62;
  ctx.beginPath();
  ctx.moveTo(topX + specOffset, topY + 1.55);
  ctx.quadraticCurveTo(ctrlX + specOffset, ctrlY, bottomX + specOffset, bottomY - 1.55);
  ctx.strokeStyle = palette.ironHighlight;
  ctx.lineWidth = isFar ? 0.42 : 0.62;
  ctx.stroke();

  // 5) Subtle dark inner groove under the upper collar and above the foot collar
  ctx.beginPath();
  ctx.moveTo(topX - 0.65, topY + 2.15);
  ctx.lineTo(topX + 0.65, topY + 2.15);
  ctx.strokeStyle = palette.ironInnerShade;
  ctx.lineWidth = 0.5;
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(bottomX - 0.72, bottomY - 2.25);
  ctx.lineTo(bottomX + 0.72, bottomY - 2.25);
  ctx.strokeStyle = palette.ironInnerShade;
  ctx.lineWidth = 0.5;
  ctx.stroke();

  ctx.restore();
}

function drawBrassCollar(ctx, cx, cy, width, height, angle, isTop, palette, isFar) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  const halfW = width / 2;
  const bandY = isTop ? 0 : -height;

  // Flange lip gripping hull underside (top) or runner saddle (bottom)
  const flangeW = width + (isFar ? 0.9 : 1.3);
  const flangeH = isFar ? 0.95 : 1.1;
  const flangeY = isTop ? 0 : -flangeH;
  buildRoundedRectPath(ctx, -flangeW / 2, flangeY, flangeW, flangeH, 0.45);
  fillBrassScaled(ctx, flangeW / 2, palette);
  ctx.strokeStyle = palette.brassEdge;
  ctx.lineWidth = isFar ? 0.42 : 0.55;
  ctx.stroke();

  // Cylindrical sleeve collar body
  buildRoundedRectPath(ctx, -halfW, bandY, width, height, 0.65);
  fillBrassScaled(ctx, halfW, palette);
  ctx.strokeStyle = palette.brassEdge;
  ctx.lineWidth = isFar ? 0.45 : 0.6;
  ctx.stroke();

  // Subtle horizontal specular lip along the upper rim of the collar
  const lipY = isTop ? bandY + 0.52 : bandY + 0.58;
  ctx.beginPath();
  ctx.moveTo(-halfW + 0.7, lipY);
  ctx.lineTo(halfW - 0.7, lipY);
  ctx.strokeStyle = isFar ? 'rgba(225, 198, 130, 0.48)' : 'rgba(255, 246, 206, 0.85)';
  ctx.lineWidth = isFar ? 0.36 : 0.48;
  ctx.stroke();

  // Paired fastening rivets centered on the sleeve
  const rivetY = bandY + height * (isTop ? 0.58 : 0.42);
  const rivetSpread = width * 0.28;
  const rivetR = isFar ? 0.42 : 0.52;
  drawRivet(ctx, -rivetSpread, rivetY, rivetR, palette);
  drawRivet(ctx, rivetSpread, rivetY, rivetR, palette);

  ctx.restore();
}

function drawStrutRow(ctx, anchors, offsetX, offsetY, palette, isFar) {
  ctx.save();
  ctx.translate(offsetX, offsetY);
  const collarScale = isFar ? 0.9 : 1.0;

  for (let i = 0; i < anchors.length; i += 1) {
    const a = anchors[i];
    // Draw forged bar first, then clamp top & bottom brass collars over ends
    drawForgedStrutBar(ctx, a, palette, isFar);

    const cw = a.collarWidth * collarScale;
    const topH = isFar ? 2.0 : 2.25;
    const botH = isFar ? 2.1 : 2.35;

    // Upper brass collar flush against hull bottom (topY)
    drawBrassCollar(ctx, a.topX, a.topY, cw, topH, a.topAngle, true, palette, isFar);
    // Lower brass foot collar flush against runner saddle (bottomY)
    drawBrassCollar(ctx, a.bottomX, a.bottomY, cw + 0.55, botH, a.bottomAngle, false, palette, isFar);
  }

  ctx.restore();
}

/**
 * Draw sleigh forged support struts & brass foot collars (far + near rows).
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {object} [opts]
 * @param {number} [opts.x=0] - Translation X in parent context
 * @param {number} [opts.y=0] - Translation Y in parent context
 * @param {number} [opts.scale=1] - Uniform scale factor
 * @param {Array<object>} [opts.strutAnchors] - Custom anchor list overriding defaults
 * @param {'all'|'far'|'near'} [opts.layer='all'] - Which row(s) to render
 * @param {{x?:number,y?:number}} [opts.farOffset] - Depth offset for far-side row
 * @param {object} [opts.palette] - Optional palette override ({ near, far })
 */
export function drawSleighStruts(ctx, opts = {}) {
  const {
    x = 0,
    y = 0,
    scale = 1,
    strutAnchors = null,
    layer = 'all',
    farOffset = null,
    palette = null,
  } = opts;

  const sourceAnchors = Array.isArray(strutAnchors) && strutAnchors.length > 0
    ? strutAnchors
    : DEFAULT_STRUT_ANCHORS;
  const anchors = sourceAnchors.map(normalizeAnchor);

  const farX = farOffset && typeof farOffset.x === 'number' ? farOffset.x : -2.1;
  const farY = farOffset && typeof farOffset.y === 'number' ? farOffset.y : -1.6;

  const nearPalette = palette && palette.near
    ? { ...DEFAULT_STRUT_PALETTE.near, ...palette.near }
    : DEFAULT_STRUT_PALETTE.near;
  const farPalette = palette && palette.far
    ? { ...DEFAULT_STRUT_PALETTE.far, ...palette.far }
    : DEFAULT_STRUT_PALETTE.far;

  ctx.save();
  ctx.translate(x, y);
  if (scale !== 1) {
    ctx.scale(scale, scale);
  }

  if (layer === 'all' || layer === 'far') {
    drawStrutRow(ctx, anchors, farX, farY, farPalette, true);
  }
  if (layer === 'all' || layer === 'near') {
    drawStrutRow(ctx, anchors, 0, 0, nearPalette, false);
  }

  ctx.restore();
}
