/**
 * Atomic Part HB-14: Eave Corbels (屋檐下方成排木制雕花托架)
 * Renders an evenly spaced, symmetrically aligned row of carved wooden eave
 * corbels beneath an eave seating line: stepped crown/tail molding, S-curve
 * ogee belly profile, recessed shadow side plane, light-facing bevel highlights,
 * subtle wood grain, and tight individual top compression seams.
 *
 * Strictly excludes: roof eaves/soffit board, wall surface, fascia, snow,
 * icicles, or continuous cast shadow bands under the eave.
 * Zero-build pure ES module, Canvas 2D compatible, strictly no blur effects.
 */

const DEFAULT_PALETTE = {
  // Front timber face (warm oak lit from upper-left)
  woodTopLit: '#BE8F61',
  woodLight: '#A8794E',
  woodMid: '#764B2B',
  woodDark: '#472B18',
  woodDeep: '#2C180C',

  // Shadowed right side plane (3D extrusion)
  sideTop: '#56341F',
  sideMid: '#3B2213',
  sideDark: '#231309',
  sideDeep: '#180C05',

  // Carved grooves, compression seams & outer ink
  compressionDark: 'rgba(14, 7, 3, 0.88)',
  grooveDark: '#24130A',
  outline: '#1A0E07',

  // Grain & timber joinery
  grainDark: 'rgba(32, 16, 8, 0.42)',
  grainLight: 'rgba(218, 178, 136, 0.30)',
  pegLight: '#CFA274',
  pegDark: '#25140B',

  // Moonlit light-facing bevel highlights
  moonWhite: 'rgba(242, 247, 255, 0.90)',
  moonIce: 'rgba(207, 224, 250, 0.72)',
  bevelWarm: 'rgba(232, 198, 158, 0.62)',
  sideRim: 'rgba(166, 194, 232, 0.36)',
};

function createRng(seed) {
  let s = (Number(seed) || 1409) >>> 0;
  if (s === 0) s = 1409;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function resolveLineWidths(opts) {
  const isMobile = Boolean(opts.mobile || opts.isMobile);
  const minMain = isMobile ? 1.25 : 1.5;
  const rawMain = Number(opts.lineWidth);
  const main = Number.isFinite(rawMain) ? Math.max(minMain, rawMain) : isMobile ? 1.35 : 1.65;
  const detail = Math.max(1.0, Math.min(main * 0.76, 1.35));
  const grain = 1.0;
  const highlight = Math.max(1.0, Math.min(main * 0.72, 1.3));
  return { main, detail, grain, highlight, isMobile };
}

function resolvePalette(overrides) {
  if (!overrides || typeof overrides !== 'object') {
    return DEFAULT_PALETTE;
  }
  return { ...DEFAULT_PALETTE, ...overrides };
}

/**
 * Traces the front silhouette of a single carved corbel (stepped crown cap,
 * subtly tapered sculpted waist, and stepped lower drop tail).
 */
function traceFrontSilhouette(ctx, left, topY, fw, h, variant) {
  const capH = h * 0.17;
  const filletH = h * 0.08;
  const tailStepH = h * 0.14;
  const tailH = h * 0.12;
  const bodyTop = topY + capH + filletH;
  const bodyBot = topY + h - tailStepH - tailH;
  const midY = bodyTop + (bodyBot - bodyTop) * 0.56;

  // Stepped inward widths for carved silhouette
  const filletInset = fw * 0.09;
  const bellyInset = fw * 0.04;
  const waistInset = fw * (variant.waistFactor);
  const tailInset = fw * 0.16;
  const tipInset = fw * 0.28;

  ctx.beginPath();
  // Crown top edge (flush with eave line)
  ctx.moveTo(left, topY);
  ctx.lineTo(left + fw, topY);

  // Crown right vertical step
  ctx.lineTo(left + fw, topY + capH);
  // First step inward to fillet
  ctx.lineTo(left + fw - filletInset, topY + capH);
  ctx.lineTo(left + fw - filletInset, bodyTop);

  // Right S-curve edge (belly -> waist -> lower flare)
  ctx.bezierCurveTo(
    left + fw - bellyInset * 0.35,
    bodyTop + (midY - bodyTop) * 0.42,
    left + fw - waistInset,
    midY - (midY - bodyTop) * 0.12,
    left + fw - waistInset,
    midY
  );
  ctx.bezierCurveTo(
    left + fw - waistInset * 0.9,
    midY + (bodyBot - midY) * 0.52,
    left + fw - filletInset * 1.1,
    bodyBot - (bodyBot - midY) * 0.18,
    left + fw - tailInset,
    bodyBot
  );

  // Stepped lower tail
  ctx.lineTo(left + fw - tailInset, topY + h - tailH);
  ctx.lineTo(left + fw - tipInset, topY + h - tailH);
  ctx.lineTo(left + fw - tipInset, topY + h);

  // Bottom horizontal cut
  ctx.lineTo(left + tipInset, topY + h);

  // Left stepped lower tail
  ctx.lineTo(left + tipInset, topY + h - tailH);
  ctx.lineTo(left + tailInset, topY + h - tailH);
  ctx.lineTo(left + tailInset, bodyBot);

  // Left S-curve edge (mirror of right edge)
  ctx.bezierCurveTo(
    left + filletInset * 1.1,
    bodyBot - (bodyBot - midY) * 0.18,
    left + waistInset * 0.9,
    midY + (bodyBot - midY) * 0.52,
    left + waistInset,
    midY
  );
  ctx.bezierCurveTo(
    left + waistInset,
    midY - (midY - bodyTop) * 0.12,
    left + bellyInset * 0.35,
    bodyTop + (midY - bodyTop) * 0.42,
    left + filletInset,
    bodyTop
  );

  // Left fillet & crown step
  ctx.lineTo(left + filletInset, topY + capH);
  ctx.lineTo(left, topY + capH);
  ctx.closePath();
}

/**
 * Traces the extruded right-hand side shadow plane showcasing the full
 * carved S-curve (ogee) and stepped profile of the bracket cheek.
 */
function traceSideShadowPlane(ctx, left, topY, fw, h, depth, variant) {
  const capH = h * 0.17;
  const filletH = h * 0.08;
  const tailStepH = h * 0.14;
  const tailH = h * 0.12;
  const bodyTop = topY + capH + filletH;
  const bodyBot = topY + h - tailStepH - tailH;
  const midY = bodyTop + (bodyBot - bodyTop) * 0.56;

  const filletInset = fw * 0.09;
  const bellyInset = fw * 0.04;
  const waistInset = fw * variant.waistFactor;
  const tailInset = fw * 0.16;
  const tipInset = fw * 0.28;

  // Front-right seam coordinates (matching right edge of front face)
  const fx0 = left + fw;
  const fxFillet = left + fw - filletInset;
  const fxBelly = left + fw - bellyInset * 0.35;
  const fxWaist = left + fw - waistInset;
  const fxTail = left + fw - tailInset;
  const fxTip = left + fw - tipInset;

  // Outer carved profile extrusion (distinct S-curve swell at top, tuck at waist, scroll curl at tail)
  const dCap = depth * 1.08;
  const dFillet = depth * 0.94;
  const dBelly = depth * variant.bellyProj;
  const dWaist = depth * variant.waistProj;
  const dScroll = depth * variant.scrollProj;
  const dTail = depth * 0.54;
  const dTip = depth * 0.38;

  ctx.beginPath();
  // Start top-left of side face (top-right corner of front crown)
  ctx.moveTo(fx0, topY);
  // Top edge extending back-right along the eave contact line
  ctx.lineTo(fx0 + dCap, topY);
  // Outer crown vertical face
  ctx.lineTo(fx0 + dCap, topY + capH * 0.92);
  // Stepped crown molding inward
  ctx.lineTo(fxFillet + dFillet, topY + capH * 0.96);
  ctx.lineTo(fxFillet + dFillet, bodyTop - h * 0.01);

  // Outer carved S-curve ogee cheek: convex upper belly -> concave waist -> lower scroll
  ctx.bezierCurveTo(
    fxBelly + dBelly,
    bodyTop + (midY - bodyTop) * 0.30,
    fxWaist + dWaist,
    midY - (midY - bodyTop) * 0.18,
    fxWaist + dWaist * 0.95,
    midY + h * 0.02
  );
  ctx.bezierCurveTo(
    fxWaist + dScroll,
    midY + (bodyBot - midY) * 0.48,
    fxTail + dScroll * 0.72,
    bodyBot - h * 0.04,
    fxTail + dTail,
    bodyBot
  );

  // Outer stepped lower tail drop
  ctx.lineTo(fxTail + dTail, topY + h - tailH);
  ctx.lineTo(fxTip + dTip, topY + h - tailH);
  ctx.lineTo(fxTip + dTip, topY + h - h * 0.02);

  // Bottom return to front face tip
  ctx.lineTo(fxTip, topY + h);

  // Return back up along the front-right seam (closing the 3D cheek cleanly)
  ctx.lineTo(fxTip, topY + h - tailH);
  ctx.lineTo(fxTail, topY + h - tailH);
  ctx.lineTo(fxTail, bodyBot);
  ctx.bezierCurveTo(
    left + fw - filletInset * 1.1,
    bodyBot - (bodyBot - midY) * 0.18,
    left + fw - waistInset * 0.9,
    midY + (bodyBot - midY) * 0.52,
    fxWaist,
    midY
  );
  ctx.bezierCurveTo(
    fxWaist,
    midY - (midY - bodyTop) * 0.12,
    fxBelly,
    bodyTop + (midY - bodyTop) * 0.42,
    fxFillet,
    bodyTop
  );
  ctx.lineTo(fxFillet, topY + capH);
  ctx.lineTo(fx0, topY + capH);
  ctx.closePath();

  return {
    fx0,
    fxFillet,
    fxBelly,
    fxWaist,
    fxTail,
    fxTip,
    dCap,
    dFillet,
    dBelly,
    dWaist,
    dScroll,
    dTail,
    dTip,
    capH,
    filletH,
    bodyTop,
    midY,
    bodyBot,
    tailH,
  };
}

/**
 * Draws a single carved wooden eave corbel anchored with its top flush at `topY`.
 */
function drawSingleCorbel(ctx, cx, topY, fw, h, depth, palette, lw, variant, showGrain) {
  const left = cx - fw * 0.5;
  const capH = h * 0.17;
  const filletH = h * 0.08;
  const tailStepH = h * 0.14;
  const tailH = h * 0.12;
  const bodyTop = topY + capH + filletH;
  const bodyBot = topY + h - tailStepH - tailH;
  const midY = bodyTop + (bodyBot - bodyTop) * 0.56;
  const filletInset = fw * 0.09;
  const waistInset = fw * variant.waistFactor;
  const tailInset = fw * 0.16;
  const tipInset = fw * 0.28;

  // 1. Extruded right side shadow plane (drawn first so front face edge overlaps cleanly)
  const side = traceSideShadowPlane(ctx, left, topY, fw, h, depth, variant);
  const sideGrad = ctx.createLinearGradient(side.fx0, topY, side.fx0 + side.dCap, topY + h);
  sideGrad.addColorStop(0.0, palette.sideTop);
  sideGrad.addColorStop(0.35, palette.sideMid);
  sideGrad.addColorStop(0.75, palette.sideDark);
  sideGrad.addColorStop(1.0, palette.sideDeep);
  ctx.fillStyle = sideGrad;
  ctx.fill();

  // Subtle carved spiral crease & compression ticks on the shadowed side cheek
  ctx.save();
  ctx.clip();

  // Tight top compression dark band directly under the eave seat on the side plane
  ctx.fillStyle = palette.compressionDark;
  ctx.fillRect(side.fx0 - 1, topY, side.dCap + 3, Math.max(2.0, h * 0.085));

  // Soft step under-shadow beneath crown cap on side cheek
  ctx.fillStyle = 'rgba(12, 6, 2, 0.55)';
  ctx.fillRect(side.fxFillet - 1, topY + capH, side.dCap + 3, Math.max(1.5, filletH * 0.65));

  // Side scroll volute groove line echoing the S-curve swell
  const grooveStartX = side.fxFillet + side.dFillet * 0.48;
  const grooveMidX = side.fxWaist + side.dWaist * 0.55;
  const grooveEndX = side.fxTail + side.dTail * 0.52;
  ctx.strokeStyle = palette.grooveDark;
  ctx.lineWidth = lw.grain;
  ctx.beginPath();
  ctx.moveTo(grooveStartX, bodyTop + h * 0.02);
  ctx.bezierCurveTo(
    grooveStartX + depth * 0.14,
    bodyTop + (midY - bodyTop) * 0.36,
    grooveMidX,
    midY - h * 0.04,
    grooveMidX,
    midY + h * 0.03
  );
  ctx.bezierCurveTo(
    grooveMidX + depth * 0.12,
    midY + (bodyBot - midY) * 0.45,
    grooveEndX,
    bodyBot - h * 0.08,
    grooveEndX,
    bodyBot - h * 0.01
  );
  ctx.stroke();

  // Soft cool moonlit rim hugging the convex upper belly on the side cheek
  ctx.strokeStyle = palette.sideRim;
  ctx.lineWidth = lw.grain;
  ctx.beginPath();
  ctx.moveTo(side.fxFillet + side.dFillet - 0.5, bodyTop + h * 0.01);
  ctx.bezierCurveTo(
    side.fxBelly + side.dBelly - 0.5,
    bodyTop + (midY - bodyTop) * 0.30,
    side.fxWaist + side.dWaist * 0.92,
    midY - (midY - bodyTop) * 0.22,
    side.fxWaist + side.dWaist * 0.88,
    midY - h * 0.01
  );
  ctx.stroke();

  ctx.restore();

  // Side plane outer ink stroke
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = lw.main;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();

  // 2. Front carved face (warm timber gradient lit from upper-left)
  traceFrontSilhouette(ctx, left, topY, fw, h, variant);
  const frontGrad = ctx.createLinearGradient(left, topY, left + fw, topY + h);
  frontGrad.addColorStop(0.0, variant.tintTop || palette.woodTopLit);
  frontGrad.addColorStop(0.18, variant.tintLight || palette.woodLight);
  frontGrad.addColorStop(0.56, palette.woodMid);
  frontGrad.addColorStop(0.86, palette.woodDark);
  frontGrad.addColorStop(1.0, palette.woodDeep);
  ctx.fillStyle = frontGrad;
  ctx.fill();

  // Interior details clipped strictly to front silhouette
  ctx.save();
  ctx.clip();

  // Tight top compression dark line directly beneath the eave seating line
  const compH = Math.max(2.0, h * 0.09);
  ctx.fillStyle = palette.compressionDark;
  ctx.fillRect(left - 1, topY, fw + 2, compH);

  // Subtle horizontal step-shadow under the crown cap
  ctx.strokeStyle = palette.grooveDark;
  ctx.lineWidth = lw.detail;
  ctx.beginPath();
  ctx.moveTo(left + filletInset * 0.5, topY + capH);
  ctx.lineTo(left + fw - filletInset * 0.5, topY + capH);
  ctx.stroke();

  // Crisp light-facing top step catch-light directly below the fillet seam
  ctx.strokeStyle = palette.bevelWarm;
  ctx.lineWidth = lw.grain;
  ctx.beginPath();
  ctx.moveTo(left + filletInset + 0.5, topY + capH + lw.grain * 1.15);
  ctx.lineTo(left + fw - filletInset - 0.5, topY + capH + lw.grain * 1.15);
  ctx.stroke();

  // Subtle second step-line dividing fillet from sculpted S-belly
  ctx.strokeStyle = 'rgba(28, 14, 6, 0.72)';
  ctx.lineWidth = lw.grain;
  ctx.beginPath();
  ctx.moveTo(left + filletInset, bodyTop);
  ctx.lineTo(left + fw - filletInset, bodyTop);
  ctx.stroke();

  // Subtle wood grain streaks inside front face (strictly >= 1.0px)
  if (showGrain) {
    const gxBase = left + fw * (0.28 + variant.grainShift * 0.24);
    ctx.strokeStyle = variant.grainIsLight ? palette.grainLight : palette.grainDark;
    ctx.lineWidth = lw.grain;
    ctx.beginPath();
    ctx.moveTo(gxBase, bodyTop + h * 0.04);
    ctx.bezierCurveTo(
      gxBase - fw * 0.04,
      midY - h * 0.05,
      gxBase + fw * 0.05,
      midY + h * 0.06,
      gxBase + fw * 0.01,
      bodyBot - h * 0.04
    );
    ctx.stroke();
  }

  // Carved front scroll flute / central bead molding
  const fluteW = Math.max(2.2, fw * 0.24);
  const fluteTop = bodyTop + h * 0.06;
  const fluteBot = bodyBot - h * 0.06;
  ctx.strokeStyle = palette.grooveDark;
  ctx.lineWidth = lw.grain;
  ctx.beginPath();
  ctx.moveTo(cx + fluteW * 0.5, fluteTop);
  ctx.lineTo(cx + fluteW * 0.5, fluteBot);
  ctx.stroke();

  // Left light-catching edge of the central carved flute
  ctx.strokeStyle = palette.moonIce;
  ctx.lineWidth = lw.grain;
  ctx.beginPath();
  ctx.moveTo(cx - fluteW * 0.5, fluteTop);
  ctx.lineTo(cx - fluteW * 0.5, fluteBot);
  ctx.stroke();

  // Stepped lower tail shadow groove and drop bevel
  ctx.strokeStyle = palette.grooveDark;
  ctx.lineWidth = lw.detail;
  ctx.beginPath();
  ctx.moveTo(left + tailInset, bodyBot);
  ctx.lineTo(left + fw - tailInset, bodyBot);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(20, 10, 4, 0.72)';
  ctx.lineWidth = lw.grain;
  ctx.beginPath();
  ctx.moveTo(left + tipInset, topY + h - tailH);
  ctx.lineTo(left + fw - tipInset, topY + h - tailH);
  ctx.stroke();

  // Soft lower tail drop shading
  ctx.fillStyle = 'rgba(18, 9, 4, 0.42)';
  ctx.fillRect(left + tipInset, topY + h - tailH, fw - tipInset * 2, tailH);

  // Small timber dowel peg centered on the upper crown (matches sibling timber parts)
  if (fw >= 10) {
    const pegR = clamp(fw * 0.10, 1.3, 2.2);
    const pegX = cx + variant.pegOffsetX * fw;
    const pegY = topY + capH * 0.58;
    ctx.fillStyle = palette.pegDark;
    ctx.beginPath();
    ctx.arc(pegX, pegY + 0.35, pegR + 0.3, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.pegLight;
    ctx.beginPath();
    ctx.arc(pegX, pegY, pegR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Right-side inner bevel darkening to separate front face from dark cheek
  ctx.fillStyle = 'rgba(20, 10, 4, 0.30)';
  ctx.fillRect(left + fw * 0.78, topY, fw * 0.24, h);

  // Left moonlit bevel wash on crown & upper belly
  const bevelGrad = ctx.createLinearGradient(left, topY, left + fw * 0.36, topY);
  bevelGrad.addColorStop(0.0, 'rgba(207, 224, 250, 0.26)');
  bevelGrad.addColorStop(1.0, 'rgba(207, 224, 250, 0.0)');
  ctx.fillStyle = bevelGrad;
  ctx.fillRect(left, topY + compH, fw * 0.36, h - compH);

  ctx.restore();

  // 3. Outer front silhouette ink contour (main lineWidth >= 1.5 desktop / >= 1.25 mobile)
  traceFrontSilhouette(ctx, left, topY, fw, h, variant);
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = lw.main;
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.stroke();

  // 4. Light-facing moonlit prism edge highlights (upper-left crown, left S-edge, belly ridge)
  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Left crown edge highlight
  ctx.strokeStyle = palette.moonWhite;
  ctx.lineWidth = lw.highlight;
  ctx.beginPath();
  ctx.moveTo(left + 0.9, topY + Math.max(2.2, compH * 0.9));
  ctx.lineTo(left + 0.9, topY + capH - 0.8);
  ctx.stroke();

  // Left sculpted S-curve ridge catch-light
  ctx.strokeStyle = palette.moonIce;
  ctx.lineWidth = lw.grain;
  ctx.beginPath();
  ctx.moveTo(left + filletInset + 0.7, bodyTop + 0.8);
  ctx.bezierCurveTo(
    left + fw * 0.04 + 0.7,
    bodyTop + (midY - bodyTop) * 0.42,
    left + waistInset + 0.7,
    midY - (midY - bodyTop) * 0.12,
    left + waistInset + 0.7,
    midY
  );
  ctx.stroke();

  // Crisp top seating compression line right on the corbel cap width
  ctx.strokeStyle = palette.compressionDark;
  ctx.lineWidth = Math.max(1.5, lw.main);
  ctx.beginPath();
  ctx.moveTo(left - 0.4, topY + 0.6);
  ctx.lineTo(side.fx0 + side.dCap + 0.4, topY + 0.6);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draw an evenly spaced, symmetrical row of carved wooden eave corbels.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number }} eaveLine
 * @param {object} [opts]
 * @param {number} [opts.seed=1409] Deterministic PRNG seed
 * @param {number} [opts.count] Optional explicit number of corbels
 * @param {number} [opts.spacing] Target center-to-center spacing when count is omitted
 * @param {number} [opts.corbelHeight] Vertical drop height of each corbel
 * @param {number} [opts.corbelWidth] Front face width of each corbel
 * @param {number} [opts.depth] Extruded right-side shadow depth
 * @param {number} [opts.edgePad] Symmetric horizontal inset from eaveLine ends
 * @param {boolean} [opts.mobile=false] Enforce mobile line-width floor (1.25px)
 * @param {number} [opts.lineWidth] Optional override for main contour width
 * @param {boolean} [opts.showGrain=true] Draw subtle vertical wood grain (>= 1.0px)
 * @param {object} [opts.palette] Optional color palette overrides
 */
export function drawEaveCorbels(ctx, eaveLine, opts = {}) {
  if (!ctx || !eaveLine) return;

  const x = Number(eaveLine.x);
  const y = Number(eaveLine.y);
  const w = Number(eaveLine.w);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || w <= 16) {
    return;
  }

  const rng = createRng(opts.seed);
  const lw = resolveLineWidths(opts);
  const palette = resolvePalette(opts.palette);
  const showGrain = opts.showGrain !== false;

  // Dimensions scaled cleanly from eave span unless explicitly supplied
  const corbelHeight = Number.isFinite(Number(opts.corbelHeight))
    ? clamp(Number(opts.corbelHeight), 14, 72)
    : clamp(w * 0.095, 22, 34);
  const corbelWidth = Number.isFinite(Number(opts.corbelWidth))
    ? clamp(Number(opts.corbelWidth), 8, 36)
    : clamp(corbelHeight * 0.46, 11, 18);
  const depth = Number.isFinite(Number(opts.depth))
    ? clamp(Number(opts.depth), 3.5, 18)
    : clamp(corbelWidth * 0.48, 5.5, 9.5);

  const defaultEdgePad = Math.max(corbelWidth * 0.85, depth + 4);
  const edgePad = Number.isFinite(Number(opts.edgePad))
    ? clamp(Number(opts.edgePad), corbelWidth * 0.5, w * 0.35)
    : Math.min(defaultEdgePad, w * 0.16);

  const usableSpan = Math.max(0, w - edgePad * 2 - depth * 0.45);
  let count;
  if (Number.isFinite(Number(opts.count)) && Number(opts.count) >= 1) {
    count = Math.round(Number(opts.count));
  } else {
    const targetSpacing = Number.isFinite(Number(opts.spacing))
      ? Math.max(corbelWidth + depth + 6, Number(opts.spacing))
      : clamp(corbelWidth * 2.55, 28, 46);
    count = Math.max(2, Math.round(usableSpan / targetSpacing) + 1);
  }

  // Compute exact symmetric center positions centered around x + w / 2
  const spanMidX = x + w * 0.5 - depth * 0.22;
  const centers = [];
  if (count === 1) {
    centers.push(spanMidX);
  } else {
    const actualSpan = usableSpan;
    const step = actualSpan / (count - 1);
    const startCx = spanMidX - actualSpan * 0.5;
    for (let i = 0; i < count; i++) {
      centers.push(startCx + i * step);
    }
  }

  ctx.save();
  try {
    // Draw left-to-right; each corbel is an independent carved unit (no shared wall/eave/shadow bar)
    for (let i = 0; i < centers.length; i++) {
      const cx = centers[i];
      // Deterministic micro-variation keeping strict silhouette symmetry
      const waistJitter = (rng() - 0.5) * 0.03;
      const bellyJitter = (rng() - 0.5) * 0.06;
      const toneShift = rng();
      const variant = {
        waistFactor: 0.20 + waistJitter,
        bellyProj: 1.02 + bellyJitter,
        waistProj: 0.56 + (rng() - 0.5) * 0.05,
        scrollProj: 0.88 + (rng() - 0.5) * 0.06,
        grainShift: rng(),
        grainIsLight: rng() > 0.55,
        pegOffsetX: (rng() - 0.5) * 0.08,
        tintTop: toneShift > 0.65 ? '#C49566' : toneShift < 0.3 ? '#B48456' : palette.woodTopLit,
        tintLight: toneShift > 0.65 ? '#AE7F52' : toneShift < 0.3 ? '#9E6F44' : palette.woodLight,
      };

      drawSingleCorbel(ctx, cx, y, corbelWidth, corbelHeight, depth, palette, lw, variant, showGrain);
    }
  } finally {
    ctx.restore();
  }
}
