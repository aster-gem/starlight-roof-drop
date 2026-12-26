/**
 * HB-30: Wreath Crimson Velvet Bow (Standalone Bow Only)
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 * Renders only: plush double-loop velvet bow ears, wrapped center knot,
 * two gracefully drooping ribbon tails with crisp swallowtail V-notches,
 * velvet warm-to-cool fold shading, light-facing sheen edges, and
 * pressed occlusion contact edges.
 * Strictly no pine wreath ring, no foliage, no berries, and no blur filters.
 */

const VELVET_PALETTES = {
  crimson: {
    rimDark: '#521B2C',
    occlusionDeep: '#3E1526',
    shadowCool: '#3a0d22',
    shadowCoolSoft: '#59132b',
    midDark: '#7a1226',
    midCrimson: '#9c1b2e',
    warmRuby: '#be2637',
    sheenRose: '#dc4e57',
    sheenWarm: '#ef867e',
    specHighlight: '#f9c2b3',
    innerCavity: '#2a0918',
    innerBackEdge: '#4c1125',
    foldCreaseCool: '#320a1d',
    castShadow: '#1b243b',
  },
  ruby: {
    rimDark: '#521B2C',
    occlusionDeep: '#401524',
    shadowCool: '#420d20',
    shadowCoolSoft: '#63142a',
    midDark: '#871426',
    midCrimson: '#ac1d30',
    warmRuby: '#cc2b3b',
    sheenRose: '#e4585e',
    sheenWarm: '#f3948a',
    specHighlight: '#fcd0c0',
    innerCavity: '#2f0916',
    innerBackEdge: '#551226',
    foldCreaseCool: '#380b1c',
    castShadow: '#1b243b',
  },
  wine: {
    rimDark: '#4E1928',
    occlusionDeep: '#3B1424',
    shadowCool: '#310c21',
    shadowCoolSoft: '#4c132d',
    midDark: '#681126',
    midCrimson: '#85182e',
    warmRuby: '#a42337',
    sheenRose: '#c44551',
    sheenWarm: '#de7876',
    specHighlight: '#f0b2a8',
    innerCavity: '#230817',
    innerBackEdge: '#401024',
    foldCreaseCool: '#28091b',
    castShadow: '#1b243b',
  },
};

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function hashSeed(input) {
  if (typeof input === 'number' && Number.isFinite(input)) {
    return (Math.imul(Math.floor(input) ^ 0x9e3779b9, 0x85ebca6b) >>> 0) || 1;
  }
  const str = String(input ?? 'hb30-wreath-crimson-bow');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function createRng(seed) {
  let state = hashSeed(seed);
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgba(hex, alpha) {
  const clean = String(hex || '').replace('#', '');
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${clamp(alpha, 0, 1).toFixed(3)})`;
}

function traceTailPath(ctx, geom) {
  const {
    rootX,
    rootY,
    topW,
    midX,
    midY,
    midW,
    endX,
    endY,
    endW,
    notchDepth,
  } = geom;

  const halfTop = topW * 0.5;
  const halfMid = midW * 0.5;
  const halfEnd = endW * 0.5;

  // Unit tangent pointing downward along the ribbon centerline at the tip
  const dx = endX - midX;
  const dy = endY - midY;
  const len = Math.hypot(dx, dy) || 1;
  const tx = dx / len;
  const ty = dy / len;

  // Perpendicular right-hand normal across the ribbon width
  const nx = ty;
  const ny = -tx;

  // Symmetric outer/inner swallowtail tips & centered V-notch pulled back along tangent
  const leftTipX = endX - nx * halfEnd;
  const leftTipY = endY - ny * halfEnd;
  const rightTipX = endX + nx * halfEnd;
  const rightTipY = endY + ny * halfEnd;

  const notchX = endX - tx * notchDepth;
  const notchY = endY - ty * notchDepth;

  // Clean tangent-aligned mid edges for smooth non-pinching S-curve
  const outerMidX = midX - nx * halfMid;
  const outerMidY = midY - ny * halfMid;
  const innerMidX = midX + nx * halfMid;
  const innerMidY = midY + ny * halfMid;

  ctx.beginPath();
  ctx.moveTo(rootX - halfTop, rootY);
  ctx.bezierCurveTo(
    rootX - halfTop + (outerMidX - (rootX - halfTop)) * 0.35,
    rootY + (outerMidY - rootY) * 0.55,
    outerMidX + (leftTipX - outerMidX) * 0.15,
    outerMidY + (leftTipY - outerMidY) * 0.45,
    leftTipX,
    leftTipY
  );
  ctx.quadraticCurveTo(
    (leftTipX + notchX) * 0.5 + tx * notchDepth * 0.08,
    (leftTipY + notchY) * 0.5 + ty * notchDepth * 0.08,
    notchX,
    notchY
  );
  ctx.quadraticCurveTo(
    (rightTipX + notchX) * 0.5 + tx * notchDepth * 0.08,
    (rightTipY + notchY) * 0.5 + ty * notchDepth * 0.08,
    rightTipX,
    rightTipY
  );
  ctx.bezierCurveTo(
    innerMidX + (rightTipX - innerMidX) * 0.15,
    innerMidY + (rightTipY - innerMidY) * 0.45,
    rootX + halfTop + (innerMidX - (rootX + halfTop)) * 0.35,
    rootY + (innerMidY - rootY) * 0.55,
    rootX + halfTop,
    rootY
  );
  ctx.closePath();

  return {
    leftTipX,
    leftTipY,
    rightTipX,
    rightTipY,
    notchX,
    notchY,
    halfTop,
    halfMid,
    halfEnd,
  };
}

function traceBowLoopOuter(ctx, cx, cy, side, s, jitter) {
  const sx = side; // -1 left, +1 right
  const jx = jitter.tipX;
  const jy = jitter.tipY;
  const droop = jitter.droop;
  const puff = jitter.puff;

  const p0 = { x: cx + sx * 0.05 * s, y: cy - 0.08 * s };
  const c1 = { x: cx + sx * (0.24 + puff * 0.03) * s, y: cy - (0.34 + puff * 0.03) * s };
  const c2 = { x: cx + sx * (0.49 + jx * 0.04) * s, y: cy - (0.29 + jy * 0.03) * s };
  const pOuter = { x: cx + sx * (0.50 + jx * 0.04) * s, y: cy - (0.04 - droop * 0.03) * s };
  const c3 = { x: cx + sx * (0.51 + jx * 0.03) * s, y: cy + (0.19 + droop * 0.03) * s };
  const c4 = { x: cx + sx * (0.28 + puff * 0.02) * s, y: cy + (0.26 + droop * 0.03) * s };
  const pBot = { x: cx + sx * 0.05 * s, y: cy + 0.08 * s };

  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, pOuter.x, pOuter.y);
  ctx.bezierCurveTo(c3.x, c3.y, c4.x, c4.y, pBot.x, pBot.y);
  ctx.closePath();

  return { p0, c1, c2, pOuter, c3, c4, pBot };
}

function traceBowLoopInner(ctx, cx, cy, side, s, jitter) {
  const sx = side;
  const jx = jitter.tipX;
  const droop = jitter.droop;

  const p0 = { x: cx + sx * 0.13 * s, y: cy - 0.03 * s };
  const c1 = { x: cx + sx * 0.25 * s, y: cy - 0.15 * s };
  const c2 = { x: cx + sx * (0.37 + jx * 0.025) * s, y: cy - 0.10 * s };
  const pTip = { x: cx + sx * (0.39 + jx * 0.025) * s, y: cy + (0.00 + droop * 0.02) * s };
  const c3 = { x: cx + sx * (0.38 + jx * 0.02) * s, y: cy + (0.10 + droop * 0.02) * s };
  const c4 = { x: cx + sx * 0.25 * s, y: cy + (0.13 + droop * 0.02) * s };
  const pBot = { x: cx + sx * 0.13 * s, y: cy + 0.03 * s };

  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.bezierCurveTo(c1.x, c1.y, c2.x, c2.y, pTip.x, pTip.y);
  ctx.bezierCurveTo(c3.x, c3.y, c4.x, c4.y, pBot.x, pBot.y);
  ctx.closePath();

  return { p0, c1, c2, pTip, c3, c4, pBot };
}

function traceCenterKnot(ctx, cx, cy, s, jitter) {
  const w = 0.125 * s * (1 + jitter.knotW * 0.06);
  const hTop = 0.115 * s * (1 + jitter.knotH * 0.05);
  const hBot = 0.125 * s * (1 + jitter.knotH * 0.04);

  ctx.beginPath();
  ctx.moveTo(cx - w * 0.72, cy - hTop);
  ctx.bezierCurveTo(
    cx - w * 0.22,
    cy - hTop * 1.16,
    cx + w * 0.22,
    cy - hTop * 1.16,
    cx + w * 0.72,
    cy - hTop
  );
  ctx.bezierCurveTo(
    cx + w * 1.14,
    cy - hTop * 0.45,
    cx + w * 1.12,
    cy + hBot * 0.45,
    cx + w * 0.70,
    cy + hBot
  );
  ctx.bezierCurveTo(
    cx + w * 0.22,
    cy + hBot * 1.14,
    cx - w * 0.22,
    cy + hBot * 1.14,
    cx - w * 0.70,
    cy + hBot
  );
  ctx.bezierCurveTo(
    cx - w * 1.12,
    cy + hBot * 0.45,
    cx - w * 1.14,
    cy - hTop * 0.45,
    cx - w * 0.72,
    cy - hTop
  );
  ctx.closePath();

  return { w, hTop, hBot };
}

function drawRibbonTail(ctx, geom, pal, mainLineWidth, innerLineWidth, lightBias) {
  ctx.save();

  // Subtle hard-edged cast offset shadow behind the tail (zero blur filters)
  ctx.save();
  ctx.translate(geom.shadowDx, geom.shadowDy);
  traceTailPath(ctx, geom);
  ctx.fillStyle = hexToRgba(pal.castShadow, 0.36);
  ctx.fill();
  ctx.restore();

  // Main velvet ribbon body gradient (cool-to-warm across width + vertical falloff)
  const pts = traceTailPath(ctx, geom);
  const gradX1 = geom.rootX - pts.halfMid * 1.15;
  const gradX2 = geom.rootX + pts.halfMid * 1.15;
  const grad = ctx.createLinearGradient(gradX1, geom.rootY, gradX2, geom.endY * 0.65 + geom.rootY * 0.35);

  if (lightBias > 0) {
    grad.addColorStop(0.0, pal.sheenWarm);
    grad.addColorStop(0.14, pal.warmRuby);
    grad.addColorStop(0.42, pal.midCrimson);
    grad.addColorStop(0.74, pal.midDark);
    grad.addColorStop(1.0, pal.shadowCool);
  } else {
    grad.addColorStop(0.0, pal.sheenRose);
    grad.addColorStop(0.18, pal.midCrimson);
    grad.addColorStop(0.50, pal.midDark);
    grad.addColorStop(0.82, pal.shadowCoolSoft);
    grad.addColorStop(1.0, pal.shadowCool);
  }
  ctx.fillStyle = grad;
  ctx.fill();

  // Clip interior for velvet longitudinal fold shading, sheen ridges, and knot occlusion
  ctx.save();
  traceTailPath(ctx, geom);
  ctx.clip();

  // Top-to-bottom vertical velvet depth wash
  const vGrad = ctx.createLinearGradient(geom.rootX, geom.rootY, geom.endX, geom.endY);
  vGrad.addColorStop(0.0, hexToRgba(pal.occlusionDeep, 0.72));
  vGrad.addColorStop(0.18, hexToRgba(pal.shadowCool, 0.24));
  vGrad.addColorStop(0.48, hexToRgba(pal.warmRuby, 0.14));
  vGrad.addColorStop(0.84, hexToRgba(pal.shadowCool, 0.22));
  vGrad.addColorStop(1.0, hexToRgba(pal.occlusionDeep, 0.42));
  ctx.fillStyle = vGrad;
  ctx.fillRect(
    Math.min(geom.rootX, geom.endX) - geom.endW * 1.4,
    geom.rootY - geom.topW * 0.5,
    Math.abs(geom.endX - geom.rootX) + geom.endW * 2.8,
    (geom.endY - geom.rootY) + geom.endW * 1.6
  );

  // Soft longitudinal cool crease fold down the ribbon belly
  ctx.beginPath();
  ctx.moveTo(geom.rootX + geom.dir * pts.halfTop * 0.12, geom.rootY);
  ctx.bezierCurveTo(
    geom.midX - geom.dir * pts.halfMid * 0.18,
    geom.midY - (geom.endY - geom.rootY) * 0.08,
    geom.midX + geom.dir * pts.halfMid * 0.16,
    geom.midY + (geom.endY - geom.rootY) * 0.24,
    pts.notchX,
    pts.notchY - geom.notchDepth * 0.08
  );
  ctx.lineWidth = Math.max(innerLineWidth * 2.4, geom.midW * 0.19);
  ctx.lineCap = 'round';
  ctx.strokeStyle = hexToRgba(pal.foldCreaseCool, 0.42);
  ctx.stroke();

  // Velvet warm sheen ribbon wave running beside the fold crease
  ctx.beginPath();
  ctx.moveTo(geom.rootX - pts.halfTop * 0.34, geom.rootY + (geom.endY - geom.rootY) * 0.08);
  ctx.bezierCurveTo(
    geom.midX - pts.halfMid * 0.42,
    geom.midY - (geom.endY - geom.rootY) * 0.04,
    geom.midX - pts.halfMid * 0.24,
    geom.midY + (geom.endY - geom.rootY) * 0.28,
    (pts.leftTipX + pts.notchX) * 0.5,
    (pts.leftTipY + pts.notchY) * 0.5 - geom.notchDepth * 0.15
  );
  ctx.lineWidth = Math.max(innerLineWidth * 1.8, geom.midW * 0.14);
  ctx.lineCap = 'round';
  ctx.strokeStyle = hexToRgba(lightBias > 0 ? pal.sheenWarm : pal.sheenRose, 0.44);
  ctx.stroke();

  // Secondary cool underside bounce ridge near inner side
  ctx.beginPath();
  ctx.moveTo(geom.rootX + pts.halfTop * 0.52, geom.rootY + (geom.endY - geom.rootY) * 0.12);
  ctx.quadraticCurveTo(
    geom.midX + pts.halfMid * 0.48,
    geom.midY + (geom.endY - geom.rootY) * 0.14,
    (pts.rightTipX + pts.notchX) * 0.52,
    (pts.rightTipY + pts.notchY) * 0.52 - geom.notchDepth * 0.18
  );
  ctx.lineWidth = Math.max(innerLineWidth * 1.2, geom.midW * 0.09);
  ctx.lineCap = 'round';
  ctx.strokeStyle = hexToRgba(pal.shadowCoolSoft, 0.48);
  ctx.stroke();

  // Crisp light-facing velvet edge highlight on left/upper outer edge
  ctx.beginPath();
  ctx.moveTo(geom.rootX - pts.halfTop * 0.90, geom.rootY + (geom.endY - geom.rootY) * 0.05);
  ctx.bezierCurveTo(
    geom.rootX - pts.halfTop + (geom.midX - geom.rootX) * 0.36 + geom.endW * 0.07,
    geom.rootY + (geom.midY - geom.rootY) * 0.46,
    geom.midX - pts.halfMid * 0.92 - geom.dir * geom.sway * 0.10,
    geom.midY + (geom.endY - geom.midY) * 0.50,
    pts.leftTipX + geom.endW * 0.07,
    pts.leftTipY - geom.notchDepth * 0.10
  );
  ctx.lineWidth = Math.max(innerLineWidth * 1.05, 1.15);
  ctx.lineCap = 'round';
  ctx.strokeStyle = hexToRgba(lightBias > 0 ? pal.specHighlight : pal.sheenWarm, 0.68);
  ctx.stroke();

  // Pressed dark occlusion band directly beneath the center knot overhang
  ctx.beginPath();
  ctx.ellipse(
    geom.rootX,
    geom.rootY + geom.topW * 0.12,
    geom.topW * 0.78,
    geom.topW * 0.44,
    0,
    0,
    Math.PI * 2
  );
  ctx.fillStyle = hexToRgba(pal.occlusionDeep, 0.78);
  ctx.fill();

  // Crisp pressed crease line right along the swallowtail notch edge
  ctx.beginPath();
  ctx.moveTo(pts.leftTipX, pts.leftTipY);
  ctx.lineTo(pts.notchX, pts.notchY);
  ctx.lineTo(pts.rightTipX, pts.rightTipY);
  ctx.lineWidth = Math.max(innerLineWidth * 1.15, 1.2);
  ctx.lineJoin = 'round';
  ctx.strokeStyle = hexToRgba(pal.occlusionDeep, 0.65);
  ctx.stroke();

  ctx.restore(); // end clip

  // Outer crisp velvet contour stroke
  traceTailPath(ctx, geom);
  ctx.lineWidth = mainLineWidth;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = pal.rimDark;
  ctx.stroke();

  ctx.restore();
}

function drawBowLoop(ctx, cx, cy, side, s, jitter, pal, mainLineWidth, innerLineWidth) {
  const isLeft = side < 0;
  ctx.save();

  // Subtle hard-edged cast offset shadow behind each bow ear (zero blur filters)
  ctx.save();
  ctx.translate(s * 0.018, s * 0.032);
  traceBowLoopOuter(ctx, cx, cy, side, s, jitter);
  ctx.fillStyle = hexToRgba(pal.castShadow, 0.34);
  ctx.fill();
  ctx.restore();

  // 1. Back / inner folded wall of the plush loop cavity
  traceBowLoopOuter(ctx, cx, cy, side, s, jitter);
  const outerGrad = ctx.createLinearGradient(
    cx + side * 0.08 * s,
    cy - 0.30 * s,
    cx + side * 0.44 * s,
    cy + 0.24 * s
  );
  if (isLeft) {
    outerGrad.addColorStop(0.0, pal.sheenWarm);
    outerGrad.addColorStop(0.18, pal.warmRuby);
    outerGrad.addColorStop(0.46, pal.midCrimson);
    outerGrad.addColorStop(0.76, pal.midDark);
    outerGrad.addColorStop(1.0, pal.shadowCool);
  } else {
    outerGrad.addColorStop(0.0, pal.sheenRose);
    outerGrad.addColorStop(0.22, pal.warmRuby);
    outerGrad.addColorStop(0.54, pal.midCrimson);
    outerGrad.addColorStop(0.84, pal.midDark);
    outerGrad.addColorStop(1.0, pal.shadowCool);
  }
  ctx.fillStyle = outerGrad;
  ctx.fill();

  // Clip interior for plush shading, pleats, cavity, and rim sheen
  ctx.save();
  traceBowLoopOuter(ctx, cx, cy, side, s, jitter);
  ctx.clip();

  // Cool lower-side belly shadow for plush pillow roundness
  const bellyGrad = ctx.createRadialGradient(
    cx + side * 0.30 * s,
    cy + 0.16 * s,
    s * 0.02,
    cx + side * 0.28 * s,
    cy + 0.12 * s,
    s * 0.36
  );
  bellyGrad.addColorStop(0.0, hexToRgba(pal.occlusionDeep, 0.62));
  bellyGrad.addColorStop(0.58, hexToRgba(pal.shadowCool, 0.32));
  bellyGrad.addColorStop(1.0, hexToRgba(pal.shadowCool, 0.0));
  ctx.fillStyle = bellyGrad;
  ctx.fillRect(cx - s * 0.6, cy - s * 0.45, s * 1.2, s * 0.9);

  // Inner velvet hollow cavity (shows folded back layer inside loop)
  traceBowLoopInner(ctx, cx, cy, side, s, jitter);
  const cavityGrad = ctx.createLinearGradient(
    cx + side * 0.14 * s,
    cy - 0.12 * s,
    cx + side * 0.36 * s,
    cy + 0.12 * s
  );
  cavityGrad.addColorStop(0.0, pal.occlusionDeep);
  cavityGrad.addColorStop(0.45, pal.innerCavity);
  cavityGrad.addColorStop(1.0, pal.innerBackEdge);
  ctx.fillStyle = cavityGrad;
  ctx.fill();

  // Crisp inner cavity pressed fold edge
  traceBowLoopInner(ctx, cx, cy, side, s, jitter);
  ctx.lineWidth = Math.max(innerLineWidth * 1.25, 1.25);
  ctx.strokeStyle = hexToRgba(pal.rimDark, 0.80);
  ctx.stroke();

  // Warm crescent rim inside bottom lip of the cavity (velvet edge thickness)
  ctx.beginPath();
  ctx.moveTo(cx + side * 0.15 * s, cy + 0.055 * s);
  ctx.quadraticCurveTo(
    cx + side * 0.28 * s,
    cy + (0.125 + jitter.droop * 0.02) * s,
    cx + side * (0.37 + jitter.jxOffset) * s,
    cy + (0.045 + jitter.droop * 0.02) * s
  );
  ctx.lineWidth = Math.max(innerLineWidth * 1.15, 1.15);
  ctx.lineCap = 'round';
  ctx.strokeStyle = hexToRgba(isLeft ? pal.sheenRose : pal.warmRuby, 0.56);
  ctx.stroke();

  // Upper plush velvet crown sheen arc (catches overhead moon/porch light)
  ctx.beginPath();
  ctx.moveTo(cx + side * 0.11 * s, cy - 0.125 * s);
  ctx.bezierCurveTo(
    cx + side * 0.24 * s,
    cy - (0.28 + jitter.puff * 0.025) * s,
    cx + side * (0.42 + jitter.tipX * 0.03) * s,
    cy - (0.23 + jitter.tipY * 0.02) * s,
    cx + side * (0.465 + jitter.tipX * 0.035) * s,
    cy - (0.06 - jitter.droop * 0.02) * s
  );
  ctx.lineWidth = Math.max(innerLineWidth * 3.1, s * 0.042);
  ctx.lineCap = 'round';
  ctx.strokeStyle = hexToRgba(isLeft ? pal.sheenWarm : pal.sheenRose, 0.42);
  ctx.stroke();

  // Crisp bright light-facing rim highlight stroke along top outer crown
  ctx.beginPath();
  ctx.moveTo(cx + side * 0.13 * s, cy - 0.155 * s);
  ctx.bezierCurveTo(
    cx + side * 0.26 * s,
    cy - (0.295 + jitter.puff * 0.025) * s,
    cx + side * (0.42 + jitter.tipX * 0.03) * s,
    cy - (0.24 + jitter.tipY * 0.02) * s,
    cx + side * (0.46 + jitter.tipX * 0.03) * s,
    cy - (0.10 - jitter.droop * 0.02) * s
  );
  ctx.lineWidth = Math.max(innerLineWidth * 1.15, 1.2);
  ctx.lineCap = 'round';
  ctx.strokeStyle = hexToRgba(isLeft ? pal.specHighlight : pal.sheenWarm, 0.80);
  ctx.stroke();

  // Radiating velvet gather pleat creases pinched into the center knot
  const pleats = [
    { startY: -0.055, endX: 0.24, endY: -0.17, color: pal.foldCreaseCool, alpha: 0.68, wMul: 1.35 },
    { startY: -0.015, endX: 0.21, endY: -0.08, color: pal.occlusionDeep, alpha: 0.72, wMul: 1.2 },
    { startY: 0.035, endX: 0.23, endY: 0.11, color: pal.foldCreaseCool, alpha: 0.70, wMul: 1.35 },
    { startY: 0.068, endX: 0.27, endY: 0.19, color: pal.occlusionDeep, alpha: 0.62, wMul: 1.15 },
  ];
  for (let i = 0; i < pleats.length; i++) {
    const p = pleats[i];
    ctx.beginPath();
    ctx.moveTo(cx + side * 0.06 * s, cy + p.startY * s);
    ctx.quadraticCurveTo(
      cx + side * 0.14 * s,
      cy + (p.startY * 0.4 + p.endY * 0.6) * s,
      cx + side * p.endX * s,
      cy + p.endY * s
    );
    ctx.lineWidth = Math.max(innerLineWidth * p.wMul, 1.15);
    ctx.lineCap = 'round';
    ctx.strokeStyle = hexToRgba(p.color, p.alpha);
    ctx.stroke();
  }

  // Deep pressed occlusion pocket next to the center knot
  ctx.beginPath();
  ctx.ellipse(
    cx + side * 0.085 * s,
    cy + 0.005 * s,
    0.055 * s,
    0.135 * s,
    side * -0.12,
    0,
    Math.PI * 2
  );
  ctx.fillStyle = hexToRgba(pal.occlusionDeep, 0.70);
  ctx.fill();

  ctx.restore(); // end clip

  // Outer crisp velvet contour stroke
  traceBowLoopOuter(ctx, cx, cy, side, s, jitter);
  ctx.lineWidth = mainLineWidth;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = pal.rimDark;
  ctx.stroke();

  ctx.restore();
}

function drawCenterKnot(ctx, cx, cy, s, jitter, pal, mainLineWidth, innerLineWidth) {
  ctx.save();

  // Hard-edged contact shadow beneath knot over the pinched loops and tails
  ctx.save();
  ctx.translate(s * 0.010, s * 0.026);
  traceCenterKnot(ctx, cx, cy, s, jitter);
  ctx.fillStyle = hexToRgba(pal.occlusionDeep, 0.56);
  ctx.fill();
  ctx.restore();

  // Main pillowy knot gradient (warm top-left crown -> cool bottom-right shadow)
  const knotGeom = traceCenterKnot(ctx, cx, cy, s, jitter);
  const kGrad = ctx.createLinearGradient(
    cx - knotGeom.w * 0.85,
    cy - knotGeom.hTop * 0.95,
    cx + knotGeom.w * 0.90,
    cy + knotGeom.hBot * 1.05
  );
  kGrad.addColorStop(0.0, pal.sheenWarm);
  kGrad.addColorStop(0.18, pal.warmRuby);
  kGrad.addColorStop(0.48, pal.midCrimson);
  kGrad.addColorStop(0.78, pal.midDark);
  kGrad.addColorStop(1.0, pal.shadowCool);
  ctx.fillStyle = kGrad;
  ctx.fill();

  // Interior clip for velvet wrap creases & top crown highlight
  ctx.save();
  traceCenterKnot(ctx, cx, cy, s, jitter);
  ctx.clip();

  // Subtle horizontal wrap fold bands across the knot face
  ctx.beginPath();
  ctx.moveTo(cx - knotGeom.w * 1.1, cy - knotGeom.hTop * 0.34);
  ctx.quadraticCurveTo(cx, cy - knotGeom.hTop * 0.14, cx + knotGeom.w * 1.1, cy - knotGeom.hTop * 0.30);
  ctx.lineWidth = Math.max(innerLineWidth * 1.25, 1.15);
  ctx.lineCap = 'round';
  ctx.strokeStyle = hexToRgba(pal.foldCreaseCool, 0.34);
  ctx.stroke();

  ctx.beginPath();
  ctx.moveTo(cx - knotGeom.w * 1.1, cy + knotGeom.hBot * 0.42);
  ctx.quadraticCurveTo(cx, cy + knotGeom.hBot * 0.62, cx + knotGeom.w * 1.1, cy + knotGeom.hBot * 0.40);
  ctx.lineWidth = Math.max(innerLineWidth * 1.45, 1.25);
  ctx.lineCap = 'round';
  ctx.strokeStyle = hexToRgba(pal.occlusionDeep, 0.42);
  ctx.stroke();

  // Pressed dark edge along the bottom curve of the knot
  ctx.beginPath();
  ctx.ellipse(
    cx,
    cy + knotGeom.hBot * 0.96,
    knotGeom.w * 1.15,
    knotGeom.hBot * 0.42,
    0,
    0,
    Math.PI * 2
  );
  ctx.fillStyle = hexToRgba(pal.occlusionDeep, 0.58);
  ctx.fill();

  // Broad warm velvet sheen cushion on top-left crown
  ctx.beginPath();
  ctx.ellipse(
    cx - knotGeom.w * 0.16,
    cy - knotGeom.hTop * 0.42,
    knotGeom.w * 0.62,
    knotGeom.hTop * 0.42,
    -0.22,
    0,
    Math.PI * 2
  );
  ctx.fillStyle = hexToRgba(pal.sheenWarm, 0.38);
  ctx.fill();

  // Crisp light-facing rim highlight stroke along top-left edge of knot
  ctx.beginPath();
  ctx.moveTo(cx - knotGeom.w * 0.72, cy - knotGeom.hTop * 0.48);
  ctx.quadraticCurveTo(
    cx - knotGeom.w * 0.18,
    cy - knotGeom.hTop * 0.98,
    cx + knotGeom.w * 0.48,
    cy - knotGeom.hTop * 0.78
  );
  ctx.lineWidth = Math.max(innerLineWidth * 1.15, 1.2);
  ctx.lineCap = 'round';
  ctx.strokeStyle = hexToRgba(pal.specHighlight, 0.85);
  ctx.stroke();

  ctx.restore(); // end clip

  // Outer crisp velvet knot contour stroke
  traceCenterKnot(ctx, cx, cy, s, jitter);
  ctx.lineWidth = mainLineWidth;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.strokeStyle = pal.rimDark;
  ctx.stroke();

  ctx.restore();
}

/**
 * Draw a standalone plush crimson velvet wreath bow.
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x?: number, y?: number, size?: number }} anchor
 * @param {{
 *   seed?: number | string,
 *   isMobile?: boolean,
 *   mobile?: boolean,
 *   palette?: 'crimson' | 'ruby' | 'wine',
 *   rotation?: number,
 *   scaleX?: number,
 *   scaleY?: number
 * }} [opts]
 */
export function drawWreathCrimsonBow(ctx, anchor = {}, opts = {}) {
  if (!ctx) return;

  const ax = Number.isFinite(anchor?.x) ? anchor.x : 0;
  const ay = Number.isFinite(anchor?.y) ? anchor.y : 0;
  const s = Math.max(16, Number.isFinite(anchor?.size) ? anchor.size : 96);

  const isMobile = Boolean(opts.isMobile ?? opts.mobile);
  const minMainStroke = isMobile ? 1.25 : 1.5;
  const mainLineWidth = Math.max(minMainStroke, s * (isMobile ? 0.018 : 0.022));
  const innerLineWidth = Math.max(1.0, mainLineWidth * 0.72);

  const paletteKey = VELVET_PALETTES[opts.palette] ? opts.palette : 'crimson';
  const pal = VELVET_PALETTES[paletteKey];

  const rng = createRng(opts.seed ?? 30);

  const rotation = Number.isFinite(opts.rotation)
    ? opts.rotation
    : (rng() - 0.5) * 0.04;
  const scaleX = Number.isFinite(opts.scaleX) ? opts.scaleX : 1;
  const scaleY = Number.isFinite(opts.scaleY) ? opts.scaleY : 1;

  const leftJitter = {
    tipX: rng() * 0.9 - 0.45,
    tipY: rng() * 0.8 - 0.4,
    droop: rng() * 0.7 - 0.35,
    puff: rng() * 0.8 - 0.4,
    jxOffset: (rng() - 0.5) * 0.015,
  };
  const rightJitter = {
    tipX: rng() * 0.9 - 0.45,
    tipY: rng() * 0.8 - 0.4,
    droop: rng() * 0.7 - 0.35,
    puff: rng() * 0.8 - 0.4,
    jxOffset: (rng() - 0.5) * 0.015,
  };
  const knotJitter = {
    knotW: rng() * 0.8 - 0.4,
    knotH: rng() * 0.8 - 0.4,
  };

  const leftTailLen = (0.56 + (rng() - 0.5) * 0.06) * s;
  const rightTailLen = (0.60 + (rng() - 0.5) * 0.06) * s;
  const leftSpread = (0.24 + (rng() - 0.5) * 0.04) * s;
  const rightSpread = (0.26 + (rng() - 0.5) * 0.04) * s;

  const leftTail = {
    rootX: -0.055 * s,
    rootY: 0.07 * s,
    topW: 0.145 * s,
    midX: -leftSpread * 0.62,
    midY: 0.07 * s + leftTailLen * 0.48,
    midW: 0.175 * s,
    endX: -leftSpread,
    endY: 0.07 * s + leftTailLen,
    endW: 0.215 * s,
    notchDepth: 0.115 * s,
    dir: -1,
    sway: (0.04 + rng() * 0.03) * s,
    tilt: 0.26 + (rng() - 0.5) * 0.06,
    shadowDx: 0.016 * s,
    shadowDy: 0.028 * s,
  };

  const rightTail = {
    rootX: 0.055 * s,
    rootY: 0.07 * s,
    topW: 0.145 * s,
    midX: rightSpread * 0.58,
    midY: 0.07 * s + rightTailLen * 0.50,
    midW: 0.18 * s,
    endX: rightSpread,
    endY: 0.07 * s + rightTailLen,
    endW: 0.22 * s,
    notchDepth: 0.12 * s,
    dir: 1,
    sway: (0.04 + rng() * 0.03) * s,
    tilt: -0.27 + (rng() - 0.5) * 0.06,
    shadowDx: 0.016 * s,
    shadowDy: 0.028 * s,
  };

  ctx.save();
  ctx.translate(ax, ay);
  if (rotation !== 0) ctx.rotate(rotation);
  if (scaleX !== 1 || scaleY !== 1) ctx.scale(scaleX, scaleY);

  // Layer 1: Drooping swallowtail ribbon tails (back layer)
  drawRibbonTail(ctx, leftTail, pal, mainLineWidth, innerLineWidth, 1);
  drawRibbonTail(ctx, rightTail, pal, mainLineWidth, innerLineWidth, -1);

  // Layer 2: Plush double-loop velvet bow ears (middle layer)
  drawBowLoop(ctx, 0, 0, -1, s, leftJitter, pal, mainLineWidth, innerLineWidth);
  drawBowLoop(ctx, 0, 0, 1, s, rightJitter, pal, mainLineWidth, innerLineWidth);

  // Layer 3: Wrapped pillowy center knot (front locking layer)
  drawCenterKnot(ctx, 0, 0, s, knotJitter, pal, mainLineWidth, innerLineWidth);

  ctx.restore();
}

export default drawWreathCrimsonBow;
