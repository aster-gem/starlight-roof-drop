/**
 * HB-20: Window Curtain Drapes (Left & Right Silhouettes Inside Window Opening)
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 * Clipped strictly to the window opening; draws semi-transparent hanging or
 * tied-back fabric drapes with smooth, backlit fold arcs.
 */

const PALETTE_PRESETS = {
  crimson: {
    deep: 'rgba(42, 12, 22, 0.88)',
    mid: 'rgba(92, 24, 34, 0.68)',
    edge: 'rgba(156, 52, 46, 0.36)',
    backlit: 'rgba(255, 198, 122, 0.36)',
    foldShadow: 'rgba(24, 6, 14, 0.42)',
    foldHighlight: 'rgba(248, 178, 114, 0.24)',
    contour: 'rgba(24, 6, 14, 0.56)',
    hem: 'rgba(22, 6, 12, 0.52)',
  },
  plum: {
    deep: 'rgba(30, 14, 40, 0.88)',
    mid: 'rgba(72, 32, 78, 0.68)',
    edge: 'rgba(132, 66, 108, 0.36)',
    backlit: 'rgba(255, 200, 134, 0.34)',
    foldShadow: 'rgba(18, 8, 28, 0.42)',
    foldHighlight: 'rgba(236, 180, 142, 0.22)',
    contour: 'rgba(16, 8, 24, 0.56)',
    hem: 'rgba(16, 6, 22, 0.52)',
  },
  teal: {
    deep: 'rgba(14, 30, 40, 0.88)',
    mid: 'rgba(28, 66, 76, 0.68)',
    edge: 'rgba(68, 118, 112, 0.36)',
    backlit: 'rgba(248, 208, 142, 0.32)',
    foldShadow: 'rgba(8, 18, 26, 0.42)',
    foldHighlight: 'rgba(220, 204, 158, 0.22)',
    contour: 'rgba(8, 18, 24, 0.56)',
    hem: 'rgba(8, 16, 24, 0.52)',
  },
  amber: {
    deep: 'rgba(46, 24, 14, 0.86)',
    mid: 'rgba(96, 52, 26, 0.66)',
    edge: 'rgba(166, 102, 50, 0.34)',
    backlit: 'rgba(255, 218, 140, 0.38)',
    foldShadow: 'rgba(28, 14, 8, 0.40)',
    foldHighlight: 'rgba(255, 218, 150, 0.26)',
    contour: 'rgba(24, 12, 6, 0.54)',
    hem: 'rgba(22, 12, 6, 0.50)',
  },
  slate: {
    deep: 'rgba(20, 26, 40, 0.88)',
    mid: 'rgba(48, 56, 78, 0.68)',
    edge: 'rgba(102, 98, 118, 0.36)',
    backlit: 'rgba(250, 204, 136, 0.32)',
    foldShadow: 'rgba(12, 16, 26, 0.42)',
    foldHighlight: 'rgba(228, 196, 150, 0.22)',
    contour: 'rgba(12, 14, 24, 0.56)',
    hem: 'rgba(10, 12, 22, 0.52)',
  },
  cream: {
    deep: 'rgba(78, 58, 44, 0.74)',
    mid: 'rgba(146, 112, 84, 0.52)',
    edge: 'rgba(218, 184, 140, 0.30)',
    backlit: 'rgba(255, 234, 182, 0.42)',
    foldShadow: 'rgba(56, 38, 28, 0.34)',
    foldHighlight: 'rgba(255, 238, 194, 0.32)',
    contour: 'rgba(48, 34, 24, 0.46)',
    hem: 'rgba(46, 32, 24, 0.42)',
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
    return (Math.floor(input * 2654435761) >>> 0) || 1;
  }
  const str = String(input ?? 'hb20');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 1;
}

function clamp(value, min, max) {
  return value < min ? min : value > max ? max : value;
}

function clampStroke(width) {
  return width < 1.0 ? 1.0 : width;
}

function buildClipPath(ctx, x, y, w, h, shape) {
  ctx.beginPath();
  if (shape === 'arch' && h > w * 0.45) {
    const r = w * 0.5;
    const archTop = y + r;
    ctx.moveTo(x, y + h);
    ctx.lineTo(x, archTop);
    ctx.arc(x + r, archTop, r, Math.PI, 0, false);
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
  } else {
    ctx.rect(x, y, w, h);
  }
}

/**
 * Build smooth cubic bezier control points for one drape panel.
 * Upper and lower curves share a vertical tangent at the waist gather
 * so silhouettes and internal folds flow smoothly without sharp kinks.
 */
function buildPanelProfile(w, h, side, rng, style, openness) {
  const dir = side === 'left' ? 1 : -1;
  const edgeX = side === 'left' ? 0 : w;
  const baseWidthRatio = clamp((1 - openness) * 0.5 + 0.14, 0.18, 0.46);

  if (style === 'hanging') {
    const topWidth = w * (baseWidthRatio + (rng() - 0.5) * 0.04);
    const midWidth = w * clamp(baseWidthRatio * (0.94 + rng() * 0.10), 0.16, 0.44);
    const botWidth = w * clamp(baseWidthRatio * (1.03 + rng() * 0.12), 0.18, 0.48);
    const waistY = h * (0.48 + (rng() - 0.5) * 0.06);
    const sway = w * ((rng() - 0.5) * 0.03);

    const waistX = edgeX + dir * midWidth + sway;
    return {
      isTied: false,
      dir,
      edgeX,
      topX: edgeX + dir * topWidth,
      waistY,
      waistX,
      botX: edgeX + dir * botWidth,
      upperCp1X: edgeX + dir * (topWidth * 0.96),
      upperCp1Y: waistY * 0.42,
      upperCp2X: waistX,
      upperCp2Y: waistY * 0.76,
      lowerCp1X: waistX,
      lowerCp1Y: waistY + (h - waistY) * 0.34,
      lowerCp2X: edgeX + dir * (botWidth * 0.98),
      lowerCp2Y: waistY + (h - waistY) * 0.72,
      hemLift: h * (0.012 + rng() * 0.014),
    };
  }

  // 'tied': gracefully gathered/tied-back drape with smooth tangent continuity at waistY
  const topSpread = w * clamp(baseWidthRatio + 0.09 + (rng() - 0.5) * 0.03, 0.28, 0.49);
  const waistY = h * (0.58 + (rng() - 0.5) * 0.05);
  const waistWidth = w * clamp(baseWidthRatio * (0.46 + rng() * 0.10), 0.11, 0.23);
  const botWidth = w * clamp(baseWidthRatio * (0.94 + rng() * 0.12), 0.20, 0.42);
  const waistX = edgeX + dir * waistWidth;

  return {
    isTied: true,
    dir,
    edgeX,
    topX: edgeX + dir * topSpread,
    waistY,
    waistX,
    botX: edgeX + dir * botWidth,
    upperCp1X: edgeX + dir * (topSpread * 0.90),
    upperCp1Y: waistY * 0.36,
    upperCp2X: waistX + dir * (w * 0.018),
    upperCp2Y: waistY * 0.74,
    lowerCp1X: waistX + dir * (w * 0.012),
    lowerCp1Y: waistY + (h - waistY) * 0.32,
    lowerCp2X: edgeX + dir * (botWidth * 0.92),
    lowerCp2Y: waistY + (h - waistY) * 0.74,
    hemLift: h * (0.018 + rng() * 0.02),
  };
}

function traceInnerEdge(ctx, h, p, frac = 1.0, xShift = 0) {
  const interp = (val) => p.edgeX + (val - p.edgeX) * frac + xShift;
  ctx.moveTo(interp(p.topX), -2);
  ctx.bezierCurveTo(
    interp(p.upperCp1X),
    p.upperCp1Y,
    interp(p.upperCp2X),
    p.upperCp2Y,
    interp(p.waistX),
    p.waistY
  );
  ctx.bezierCurveTo(
    interp(p.lowerCp1X),
    p.lowerCp1Y,
    interp(p.lowerCp2X),
    p.lowerCp2Y,
    interp(p.botX),
    h + 1 - p.hemLift * frac
  );
}

function tracePanelSilhouette(ctx, h, p) {
  ctx.beginPath();
  ctx.moveTo(p.edgeX, -2);
  ctx.lineTo(p.topX, -2);
  ctx.bezierCurveTo(
    p.upperCp1X,
    p.upperCp1Y,
    p.upperCp2X,
    p.upperCp2Y,
    p.waistX,
    p.waistY
  );
  ctx.bezierCurveTo(
    p.lowerCp1X,
    p.lowerCp1Y,
    p.lowerCp2X,
    p.lowerCp2Y,
    p.botX,
    h + 1 - p.hemLift
  );
  ctx.quadraticCurveTo(
    (p.edgeX + p.botX) * 0.5,
    h + 2,
    p.edgeX,
    h + 1
  );
  ctx.closePath();
}

function drawPanel(ctx, w, h, side, rng, palette, style, openness, opacity) {
  const p = buildPanelProfile(w, h, side, rng, style, openness);
  const maxReach = Math.max(
    Math.abs(p.topX - p.edgeX),
    Math.abs(p.botX - p.edgeX)
  );

  ctx.save();
  ctx.globalAlpha = opacity;

  // 1. Soft inner shadow transition onto the warm glass behind the drape.
  ctx.save();
  tracePanelSilhouette(ctx, h, p);
  const haloGrad = ctx.createLinearGradient(
    p.edgeX,
    0,
    p.edgeX + p.dir * (maxReach + w * 0.08),
    0
  );
  haloGrad.addColorStop(0.0, 'rgba(18, 8, 14, 0.30)');
  haloGrad.addColorStop(0.75, 'rgba(18, 8, 14, 0.14)');
  haloGrad.addColorStop(1.0, 'rgba(18, 8, 14, 0.0)');
  ctx.fillStyle = haloGrad;
  ctx.fill();
  ctx.restore();

  // 2. Main curtain body clipped to itself for soft, clean internal pleats.
  ctx.save();
  tracePanelSilhouette(ctx, h, p);
  ctx.clip();

  const bodyGrad = ctx.createLinearGradient(
    p.edgeX,
    0,
    p.edgeX + p.dir * (maxReach * 1.04),
    h * 0.10
  );
  bodyGrad.addColorStop(0.0, palette.deep);
  bodyGrad.addColorStop(0.55, palette.mid);
  bodyGrad.addColorStop(1.0, palette.edge);
  ctx.fillStyle = bodyGrad;
  ctx.fillRect(0, -2, w, h + 4);

  // 3. Subtle vertical depth shading at top edge and bottom hem.
  const vertGrad = ctx.createLinearGradient(0, 0, 0, h);
  vertGrad.addColorStop(0.0, 'rgba(10, 6, 14, 0.28)');
  vertGrad.addColorStop(0.24, 'rgba(10, 6, 14, 0.0)');
  vertGrad.addColorStop(0.76, 'rgba(10, 6, 14, 0.0)');
  vertGrad.addColorStop(1.0, palette.hem);
  ctx.fillStyle = vertGrad;
  ctx.fillRect(0, -2, w, h + 4);

  // 4. Warm backlit translucent glow along the inner draped edge.
  ctx.beginPath();
  traceInnerEdge(ctx, h, p, 1.0, 0);
  ctx.strokeStyle = palette.backlit;
  ctx.lineWidth = clampStroke(Math.max(2.2, w * 0.056));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  // 5. Smooth cubic-bezier draped fold arcs (proportionally scaled from inner edge).
  const foldCount = w >= 46 ? 3 : 2;
  for (let i = 1; i <= foldCount; i += 1) {
    const frac = i / (foldCount + 1);
    const jitter = (rng() - 0.5) * 0.035;
    const f = clamp(frac + jitter, 0.18, 0.84);

    // Shadow trough
    ctx.beginPath();
    traceInnerEdge(ctx, h, p, f, 0);
    ctx.strokeStyle = palette.foldShadow;
    ctx.lineWidth = clampStroke(Math.max(1.2, w * (0.020 + (foldCount - i) * 0.004)));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Adjacent warm highlight crest
    const hlOffset = p.dir * Math.max(1.3, w * 0.018);
    ctx.beginPath();
    traceInnerEdge(ctx, h, p, f, hlOffset);
    ctx.strokeStyle = palette.foldHighlight;
    ctx.lineWidth = clampStroke(Math.max(1.0, w * 0.012));
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.stroke();
  }

  // 6. Soft fabric gather crease at waist (pure cloth contour, no hardware).
  if (p.isTied) {
    const tieY = p.waistY;
    ctx.beginPath();
    ctx.moveTo(p.edgeX, tieY + h * 0.028);
    ctx.quadraticCurveTo(
      (p.edgeX + p.waistX) * 0.52,
      tieY + h * 0.010,
      p.waistX,
      tieY
    );
    ctx.strokeStyle = palette.foldShadow;
    ctx.lineWidth = clampStroke(Math.max(1.4, h * 0.020));
    ctx.lineCap = 'round';
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(p.edgeX, tieY + h * 0.015);
    ctx.quadraticCurveTo(
      (p.edgeX + p.waistX) * 0.52,
      tieY - h * 0.002,
      p.waistX,
      tieY - h * 0.006
    );
    ctx.strokeStyle = palette.foldHighlight;
    ctx.lineWidth = clampStroke(Math.max(1.0, h * 0.010));
    ctx.lineCap = 'round';
    ctx.stroke();
  }

  ctx.restore();

  // 7. Crisp inner silhouette contour line (>= 1.0px).
  ctx.beginPath();
  traceInnerEdge(ctx, h, p, 1.0, 0);
  ctx.strokeStyle = palette.contour;
  ctx.lineWidth = clampStroke(Math.max(1.0, Math.min(1.8, w * 0.016)));
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.stroke();

  ctx.restore();
}

/**
 * Draw left and right semi-transparent window curtain drapes clipped to anchor.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} anchor
 * @param {object} [opts]
 * @param {number|string} [opts.seed=1] Deterministic seed for subtle asymmetry
 * @param {'tied'|'hanging'|'auto'} [opts.style='tied'] Drape silhouette style
 * @param {'crimson'|'plum'|'teal'|'amber'|'slate'|'cream'} [opts.palette='crimson'] Color preset
 * @param {'rect'|'arch'} [opts.shape='rect'] Window opening clip shape
 * @param {number} [opts.openness=0.52] Fraction of window center left open (0.25..0.85)
 * @param {number} [opts.opacity=0.92] Overall drape opacity (0.25..1.0)
 */
export function drawWindowCurtainDrapes(ctx, anchor, opts = {}) {
  if (!ctx || !anchor) return;
  const { x = 0, y = 0, w = 0, h = 0 } = anchor;
  if (!(w > 1 && h > 1)) return;

  const seed = hashSeed(opts.seed ?? 1);
  const rng = mulberry32(seed);

  const style =
    opts.style === 'auto'
      ? rng() < 0.72
        ? 'tied'
        : 'hanging'
      : opts.style === 'hanging'
        ? 'hanging'
        : 'tied';

  const paletteName =
    opts.palette && PALETTE_PRESETS[opts.palette] ? opts.palette : 'crimson';
  const palette = PALETTE_PRESETS[paletteName];
  const shape = opts.shape === 'arch' ? 'arch' : 'rect';
  const openness = clamp(
    typeof opts.openness === 'number' && Number.isFinite(opts.openness)
      ? opts.openness
      : 0.52,
    0.25,
    0.85
  );
  const opacity = clamp(
    typeof opts.opacity === 'number' && Number.isFinite(opts.opacity)
      ? opts.opacity
      : 0.92,
    0.25,
    1.0
  );

  ctx.save();
  buildClipPath(ctx, x, y, w, h, shape);
  ctx.clip();
  ctx.translate(x, y);

  drawPanel(ctx, w, h, 'left', rng, palette, style, openness, opacity);
  drawPanel(ctx, w, h, 'right', rng, palette, style, openness, opacity);

  ctx.restore();
}
