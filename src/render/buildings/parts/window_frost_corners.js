/**
 * HB-34: Window Corner Condensation Frost Patterns
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 *
 * Draws semi-transparent crystalline frost rims and crisp branching dendritic
 * frost veins hugging the four inner corners of a glass pane while keeping
 * the warm-lit center generously open. Strict save()/restore() isolation and
 * structural stroke widths >= 1.25px. Zero Canvas blur filters.
 */

const FROST_PALETTES = Object.freeze({
  ice: Object.freeze({
    bodyCore: [232, 246, 255],
    bodyMid: [198, 230, 252],
    bodyEdge: [164, 212, 246],
    refraction: [108, 166, 218],
    veinCore: [248, 252, 255],
    veinRim: [212, 236, 254],
    glint: [255, 255, 255],
  }),
  warm_ice: Object.freeze({
    bodyCore: [246, 248, 254],
    bodyMid: [220, 234, 246],
    bodyEdge: [188, 214, 238],
    refraction: [130, 168, 206],
    veinCore: [255, 253, 246],
    veinRim: [224, 238, 248],
    glint: [255, 252, 242],
  }),
  glacial: Object.freeze({
    bodyCore: [222, 244, 255],
    bodyMid: [176, 222, 252],
    bodyEdge: [132, 194, 240],
    refraction: [82, 146, 206],
    veinCore: [242, 251, 255],
    veinRim: [188, 228, 252],
    glint: [246, 254, 255],
  }),
});

const MIN_STRUCTURAL_EDGE_PX = 1.25;

function rgba(rgb, alpha) {
  const a = clamp01(alpha);
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${a.toFixed(4)})`;
}

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function clampRange(value, min, max, fallback) {
  if (!Number.isFinite(value)) return fallback;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function hashSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return (seed * 2654435761) >>> 0;
  }
  const str = String(seed ?? 'hb34-frost');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function createRng(seed) {
  let s = hashSeed(seed) || 0x6d2b79f5;
  return function next() {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function randRange(rng, min, max) {
  return min + (max - min) * rng();
}

function normalizeCornerMask(corners) {
  if (!corners || typeof corners !== 'object') {
    return { tl: true, tr: true, bl: true, br: true };
  }
  return {
    tl: corners.tl !== false,
    tr: corners.tr !== false,
    bl: corners.bl !== false,
    br: corners.br !== false,
  };
}

/**
 * Generates an organic scalloped frost sheet polygon anchored at a corner.
 * In local corner space, (0, 0) is the apex and +X / +Y run inward along borders.
 */
function buildFrostFanPoints(spanX, spanY, rng, steps = 11, scaleMult = 1.0) {
  const pts = [{ x: 0, y: 0 }, { x: spanX * scaleMult, y: 0 }];

  for (let i = 1; i < steps; i += 1) {
    const t = i / steps;
    const angle = t * (Math.PI * 0.5);
    // Concave waist pulls the mid-diagonal back so the warm center stays open
    const concavePinch = 0.64 + 0.36 * Math.pow(Math.cos(angle * 2), 2);
    const facetJitter = randRange(rng, 0.84, 1.12);
    const r = concavePinch * facetJitter * scaleMult;
    pts.push({
      x: Math.cos(angle) * spanX * r,
      y: Math.sin(angle) * spanY * r,
    });
  }

  pts.push({ x: 0, y: spanY * scaleMult });
  return pts;
}

function tracePolygon(ctx, pts) {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}

function traceOpenContour(ctx, pts) {
  if (pts.length < 2) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
}

/**
 * Builds dendritic crystal rib segments in local corner space (+X/+Y inward).
 * Curves gently away from the diagonal toward the nearest glass edge for a
 * natural hoarfrost fern sweep rather than rigid straight sticks.
 */
function buildDendriteBranch(originX, originY, baseAngle, length, rng, depthScale, curveDir) {
  const segCount = Math.max(3, Math.min(4, Math.round(length / 10)));
  const spine = [{ x: originX, y: originY }];
  const barbs = [];

  let cx = originX;
  let cy = originY;
  let angle = baseAngle;
  const segLen = length / segCount;

  for (let i = 0; i < segCount; i += 1) {
    const progress = (i + 1) / segCount;
    angle += curveDir * 0.08 + randRange(rng, -0.07, 0.07);
    const step = segLen * randRange(rng, 0.88, 1.12);
    cx += Math.cos(angle) * step;
    cy += Math.sin(angle) * step;
    spine.push({ x: cx, y: cy });

    // Attach crisp angled fern barbs along interior nodes, tapering toward tip
    if (i < segCount - 1) {
      const barbLenBase = length * (0.31 - 0.12 * progress) * depthScale;
      const spreadLeft = randRange(rng, 0.54, 0.78);
      const spreadRight = randRange(rng, 0.54, 0.78);

      const drawLeft = i === 0 || rng() > 0.16;
      const drawRight = i === 0 || rng() > 0.16;

      if (drawLeft && barbLenBase >= 3.2) {
        const lenL = barbLenBase * randRange(rng, 0.82, 1.14);
        const aL = angle - spreadLeft;
        barbs.push({
          x0: cx,
          y0: cy,
          x1: cx + Math.cos(aL) * lenL,
          y1: cy + Math.sin(aL) * lenL,
        });
      }

      if (drawRight && barbLenBase >= 3.2) {
        const lenR = barbLenBase * randRange(rng, 0.82, 1.14);
        const aR = angle + spreadRight;
        barbs.push({
          x0: cx,
          y0: cy,
          x1: cx + Math.cos(aR) * lenR,
          y1: cy + Math.sin(aR) * lenR,
        });
      }
    }
  }

  return { spine, barbs };
}

/**
 * Draws a crisp four-point ice crystal diamond glint (no blur).
 */
function drawCrystalGlint(ctx, cx, cy, size, palette, alpha) {
  const s = Math.max(2.0, size);
  const w = s * 0.28;
  ctx.beginPath();
  ctx.moveTo(cx, cy - s);
  ctx.lineTo(cx + w, cy - w);
  ctx.lineTo(cx + s, cy);
  ctx.lineTo(cx + w, cy + w);
  ctx.lineTo(cx, cy + s);
  ctx.lineTo(cx - w, cy + w);
  ctx.lineTo(cx - s, cy);
  ctx.lineTo(cx - w, cy - w);
  ctx.closePath();
  ctx.fillStyle = rgba(palette.glint, alpha);
  ctx.fill();
}

function drawCornerFrost(ctx, corner, paneW, paneH, config) {
  const {
    palette,
    opacity,
    density,
    reachPx,
    showBorderRim,
    baseEdgeWidth,
    rng,
  } = config;

  // Bottom corners collect slightly thicker condensation by gravity
  const gravityBoost = corner.isBottom ? 1.10 : 0.92;
  const asymX = randRange(rng, 0.90, 1.12);
  const asymY = randRange(rng, 0.86, 1.10);

  // Keep maximum spread clamped so opposite corners never swallow the pane center
  const maxSpanX = paneW * 0.42;
  const maxSpanY = paneH * 0.42;
  const spanX = clampRange(reachPx * gravityBoost * asymX * (0.86 + 0.14 * density), 10, maxSpanX, maxSpanX * 0.72);
  const spanY = clampRange(reachPx * gravityBoost * asymY * (0.86 + 0.14 * density), 10, maxSpanY, maxSpanY * 0.72);

  ctx.save();
  ctx.translate(corner.tx, corner.ty);
  ctx.scale(corner.sx, corner.sy);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // 1) Layered semi-transparent ice-sheet body anchored strictly at corner apex
  const fanPts = buildFrostFanPoints(spanX, spanY, rng, 11, 1.0);
  const innerFanPts = buildFrostFanPoints(spanX, spanY, rng, 9, 0.64);
  const outerContour = fanPts.slice(1); // exclude (0,0) apex for outer edge stroke

  const gradRadius = Math.max(spanX, spanY) * 1.10;
  const bodyGrad = ctx.createRadialGradient(0, 0, 1, 0, 0, gradRadius);
  bodyGrad.addColorStop(0.0, rgba(palette.bodyCore, 0.68 * opacity));
  bodyGrad.addColorStop(0.32, rgba(palette.bodyMid, 0.44 * opacity));
  bodyGrad.addColorStop(0.72, rgba(palette.bodyEdge, 0.22 * opacity));
  bodyGrad.addColorStop(1.0, rgba(palette.bodyEdge, 0.0));

  tracePolygon(ctx, fanPts);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Inner dense crystalline cushion near the corner apex
  const innerGrad = ctx.createRadialGradient(0, 0, 0.5, 0, 0, Math.max(spanX, spanY) * 0.68);
  innerGrad.addColorStop(0.0, rgba(palette.glint, 0.52 * opacity));
  innerGrad.addColorStop(0.55, rgba(palette.bodyCore, 0.28 * opacity));
  innerGrad.addColorStop(1.0, rgba(palette.bodyCore, 0.0));
  tracePolygon(ctx, innerFanPts);
  ctx.fillStyle = innerGrad;
  ctx.fill();

  // 2) Delicate yet crisp structural icy rim along the inner contour (>= 1.25px)
  const rimWidth = Math.max(MIN_STRUCTURAL_EDGE_PX, baseEdgeWidth * 1.0);
  traceOpenContour(ctx, outerContour);
  ctx.strokeStyle = rgba(palette.refraction, 0.22 * opacity);
  ctx.lineWidth = rimWidth + 0.55;
  ctx.stroke();

  traceOpenContour(ctx, outerContour);
  ctx.strokeStyle = rgba(palette.veinCore, 0.54 * opacity);
  ctx.lineWidth = rimWidth;
  ctx.stroke();

  // 3) Narrow tapered frost border strips hugging both pane edges near the corner
  if (showBorderRim) {
    const stripThick = clampRange(Math.min(spanX, spanY) * 0.14, 2.2, 7.5, 4.0);
    const stripLenX = Math.min(paneW * 0.44, spanX * 1.22);
    const stripLenY = Math.min(paneH * 0.44, spanY * 1.22);

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(stripLenX, 0);
    ctx.lineTo(stripLenX * 0.78, stripThick * 0.42);
    ctx.lineTo(stripLenX * 0.34, stripThick * 0.88);
    ctx.lineTo(0, stripThick * 1.12);
    ctx.closePath();
    ctx.fillStyle = rgba(palette.bodyCore, 0.38 * opacity);
    ctx.fill();

    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(0, stripLenY);
    ctx.lineTo(stripThick * 0.42, stripLenY * 0.78);
    ctx.lineTo(stripThick * 0.88, stripLenY * 0.34);
    ctx.lineTo(stripThick * 1.12, 0);
    ctx.closePath();
    ctx.fillStyle = rgba(palette.bodyCore, 0.38 * opacity);
    ctx.fill();

    const borderLineW = Math.max(MIN_STRUCTURAL_EDGE_PX, baseEdgeWidth * 1.0);
    ctx.strokeStyle = rgba(palette.veinRim, 0.52 * opacity);
    ctx.lineWidth = borderLineW;
    ctx.beginPath();
    ctx.moveTo(0.65, stripLenY * 0.90);
    ctx.lineTo(0.65, 0.65);
    ctx.lineTo(stripLenX * 0.90, 0.65);
    ctx.stroke();
  }

  // 4) Dendritic fern-like ice crystal branches sweeping cleanly from the corner
  const baseBranchCount = density >= 1.15 ? 4 : density <= 0.55 ? 2 : 3;
  const maxDiag = Math.hypot(spanX, spanY) * 0.72;
  const branches = [];

  for (let b = 0; b < baseBranchCount; b += 1) {
    const frac = (b + 0.5) / baseBranchCount;
    const baseAngle = clampRange(
      frac * (Math.PI * 0.46) + randRange(rng, -0.07, 0.07),
      0.16,
      Math.PI * 0.5 - 0.16,
      Math.PI * 0.25
    );
    const originR = randRange(rng, 1.5, Math.min(spanX, spanY) * 0.10);
    const originX = Math.cos(baseAngle) * originR;
    const originY = Math.sin(baseAngle) * originR;
    const isCenterRib = Math.abs(baseAngle - Math.PI * 0.25) < 0.22;
    const lenFactor = isCenterRib ? randRange(rng, 0.74, 0.94) : randRange(rng, 0.62, 0.86);
    const length = clampRange(maxDiag * lenFactor, 11, Math.hypot(maxSpanX, maxSpanY) * 0.76, 22);
    const depthScale = isCenterRib ? 0.96 : 0.86;
    const curveDir = baseAngle < Math.PI * 0.25 ? -1 : 1;
    branches.push(buildDendriteBranch(originX, originY, baseAngle, length, rng, depthScale, curveDir));
  }

  const spineWidth = Math.max(MIN_STRUCTURAL_EDGE_PX, baseEdgeWidth * 1.12);
  const barbWidth = Math.max(MIN_STRUCTURAL_EDGE_PX, baseEdgeWidth * 1.0);

  // Subtle cool refraction under-stroke so white crystal veins stay legible on warm glass
  ctx.strokeStyle = rgba(palette.refraction, 0.24 * opacity);
  ctx.lineWidth = spineWidth + 0.60;
  for (const br of branches) {
    traceOpenContour(ctx, br.spine);
    ctx.stroke();
  }
  ctx.lineWidth = barbWidth + 0.50;
  for (const br of branches) {
    for (const seg of br.barbs) {
      ctx.beginPath();
      ctx.moveTo(seg.x0, seg.y0);
      ctx.lineTo(seg.x1, seg.y1);
      ctx.stroke();
    }
  }

  // Crisp luminous frost spines & angled barbs
  ctx.strokeStyle = rgba(palette.veinCore, 0.88 * opacity);
  ctx.lineWidth = spineWidth;
  for (const br of branches) {
    traceOpenContour(ctx, br.spine);
    ctx.stroke();
  }
  ctx.strokeStyle = rgba(palette.veinRim, 0.76 * opacity);
  ctx.lineWidth = barbWidth;
  for (const br of branches) {
    for (const seg of br.barbs) {
      ctx.beginPath();
      ctx.moveTo(seg.x0, seg.y0);
      ctx.lineTo(seg.x1, seg.y1);
      ctx.stroke();
    }
  }

  // 5) Crisp diamond ice-crystal glints nestled inside the corner frost body
  const glintCount = density >= 0.7 ? 2 : 1;
  for (let g = 0; g < glintCount; g += 1) {
    const gx = randRange(rng, spanX * 0.14, spanX * 0.44);
    const gy = randRange(rng, spanY * 0.14, spanY * 0.44);
    const gSize = randRange(rng, 2.4, 4.0);
    drawCrystalGlint(ctx, gx, gy, gSize, palette, (0.76 - g * 0.18) * opacity);
  }

  ctx.restore();
}

/**
 * Draws deterministic crystalline frost rims and dendritic frost veins clinging
 * to the four inner corners of a window pane.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} paneRect
 * @param {{
 *   seed?: number | string,
 *   opacity?: number,
 *   density?: number,
 *   cornerReach?: number,
 *   lineWidth?: number,
 *   tint?: 'ice' | 'warm_ice' | 'glacial',
 *   showBorderRim?: boolean,
 *   corners?: { tl?: boolean, tr?: boolean, bl?: boolean, br?: boolean },
 * }} [opts]
 */
export function drawWindowFrostCorners(ctx, paneRect, opts = {}) {
  if (!ctx || !paneRect) return;
  const { x, y, w, h } = paneRect;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) return;
  if (w <= 2 || h <= 2) return;

  const palette = FROST_PALETTES[opts.tint] || FROST_PALETTES.ice;
  const opacity = clampRange(opts.opacity, 0.08, 1.0, 0.90);
  const density = clampRange(opts.density, 0.25, 1.6, 1.0);
  const cornerReach = clampRange(opts.cornerReach, 0.18, 0.42, 0.34);
  const baseEdgeWidth = Math.max(MIN_STRUCTURAL_EDGE_PX, clampRange(opts.lineWidth, MIN_STRUCTURAL_EDGE_PX, 4.0, 1.25));
  const showBorderRim = opts.showBorderRim !== false;
  const mask = normalizeCornerMask(opts.corners);
  const rng = createRng(opts.seed ?? 3401);

  const reachPx = Math.min(w, h) * cornerReach;
  const cornerDefs = [
    { key: 'tl', tx: x, ty: y, sx: 1, sy: 1, isBottom: false },
    { key: 'tr', tx: x + w, ty: y, sx: -1, sy: 1, isBottom: false },
    { key: 'bl', tx: x, ty: y + h, sx: 1, sy: -1, isBottom: true },
    { key: 'br', tx: x + w, ty: y + h, sx: -1, sy: -1, isBottom: true },
  ];

  const config = {
    palette,
    opacity,
    density,
    reachPx,
    showBorderRim,
    baseEdgeWidth,
    rng,
  };

  ctx.save();
  try {
    // Strictly clip all frost geometry to the inner glass pane bounds
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    for (const corner of cornerDefs) {
      if (!mask[corner.key]) continue;
      drawCornerFrost(ctx, corner, w, h, config);
    }
  } finally {
    ctx.restore();
  }
}

export default drawWindowFrostCorners;
