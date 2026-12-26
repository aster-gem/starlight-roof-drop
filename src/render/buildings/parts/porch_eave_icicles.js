/**
 * Atomic Part HB-36: Porch Eave Hanging Icicles
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 *
 * Renders ONLY varied-length translucent hanging icicles clinging along a
 * porch canopy eave line:
 * - Sculpted root ice-ridge transition bridging neighboring icicles
 * - Multi-faceted cool-blue refractive bodies with slight drip-ring taper
 * - Crisp light-facing moonlight highlight lines and delicate crystal glints
 *
 * Strictly excludes: canopy body, snow cap, support braces.
 * Strict save()/restore() isolation, structural stroke >= 1.5px (desktop)
 * or >= 1.25px (mobile), zero sub-pixel (< 1.0px) strokes or noise.
 */

const MIN_DESKTOP_STROKE_PX = 1.5;
const MIN_MOBILE_STROKE_PX = 1.25;
const MIN_ANY_STROKE_PX = 1.0;

function clamp(v, min, max) {
  if (!Number.isFinite(v)) return min;
  return v < min ? min : v > max ? max : v;
}

function hashSeed(seed) {
  if (typeof seed === 'number' && Number.isFinite(seed)) {
    return (seed * 2654435761) >>> 0;
  }
  const str = String(seed ?? 'hb36-icicles');
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i += 1) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h >>> 0;
}

function createRng(seed) {
  let s = hashSeed(seed) || 0x36a7c91d;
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

function normalizeEaveLine(eaveLine) {
  const x = Number.isFinite(eaveLine?.x) ? eaveLine.x : 0;
  const y = Number.isFinite(eaveLine?.y) ? eaveLine.y : 0;
  const w = Number.isFinite(eaveLine?.w) ? Math.max(0, eaveLine.w) : 0;
  return { x, y, w };
}

/**
 * Generates deterministic icicle layout descriptors along the eave line.
 */
function buildIcicles(eave, opts, rng) {
  const { x, y, w } = eave;
  if (w < 8) return [];

  const maxLenBase = Number.isFinite(opts.maxLength)
    ? clamp(opts.maxLength, 14, 140)
    : clamp(w * 0.25, 26, 56);
  const minLenBase = Number.isFinite(opts.minLength)
    ? clamp(opts.minLength, 8, maxLenBase * 0.7)
    : clamp(maxLenBase * 0.28, 11, 18);

  const density = clamp(Number.isFinite(opts.density) ? opts.density : 1.0, 0.55, 1.5);
  const lightDir = opts.lightDir === 'right' || opts.lightDir === 1 ? 1 : -1;

  // Leave a subtle inset from exact eave corners so root flares stay grounded
  const inset = Math.min(w * 0.045, 7);
  const spanW = Math.max(4, w - inset * 2);
  const startX = x + inset;

  const nominalSpacing = clamp(16.5 / density, 10, 26);
  const targetCount = Number.isFinite(opts.count)
    ? clamp(Math.round(opts.count), 2, 28)
    : clamp(Math.round(spanW / nominalSpacing), 3, 22);

  const step = spanW / targetCount;
  const items = [];

  for (let i = 0; i < targetCount; i += 1) {
    const t = targetCount === 1 ? 0.5 : i / (targetCount - 1);
    const jitter = (rng() - 0.5) * step * 0.28;
    const cx = clamp(startX + (i + 0.5) * step + jitter, startX + 3, startX + spanW - 3);

    // Balanced asymmetric storybook rhythm (alternates clusters across the eave)
    const wave = 0.5 + 0.5 * Math.sin(t * Math.PI * 3.1 + 0.35);
    const endTaper = 0.74 + 0.26 * Math.sin(Math.PI * t);
    const tierRoll = rng();

    let tier = 'short';
    let lenFactor = randRange(rng, 0.14, 0.34);
    if (tierRoll > 0.68 || (wave > 0.76 && tierRoll > 0.34)) {
      tier = 'hero';
      lenFactor = randRange(rng, 0.72, 1.02);
    } else if (tierRoll > 0.28 || wave > 0.52) {
      tier = 'medium';
      lenFactor = randRange(rng, 0.40, 0.68);
    }

    // Prevent trailing runs of 3+ short icicles on the edges
    if (i >= 2 && tier === 'short' && items[i - 1].tier === 'short' && items[i - 2].tier === 'short') {
      tier = 'medium';
      lenFactor = randRange(rng, 0.46, 0.66);
    }

    const length = clamp(
      (minLenBase + (maxLenBase - minLenBase) * lenFactor) * endTaper,
      minLenBase,
      maxLenBase * 1.06
    );

    const halfWidth = clamp(
      step *
        (tier === 'hero'
          ? randRange(rng, 0.40, 0.52)
          : tier === 'medium'
          ? randRange(rng, 0.33, 0.44)
          : randRange(rng, 0.27, 0.38)),
      3.4,
      tier === 'hero' ? 9.8 : 7.8
    );

    const tipLean = randRange(rng, -1.0, 1.0) + lightDir * 0.2;
    const ridgeOffset = lightDir * halfWidth * randRange(rng, 0.16, 0.26);

    const ringCount = tier === 'hero' ? (rng() > 0.35 ? 2 : 1) : tier === 'medium' ? 1 : 0;
    const rings = [];
    for (let r = 0; r < ringCount; r += 1) {
      rings.push({
        t: clamp(0.27 + r * 0.28 + randRange(rng, -0.04, 0.04), 0.22, 0.66),
        bulge: randRange(rng, 0.10, 0.19),
      });
    }

    items.push({
      cx,
      topY: y,
      length,
      halfWidth,
      tipX: cx + tipLean,
      tipY: y + length,
      ridgeOffset,
      tier,
      rings,
      lightDir,
      rootFlare: halfWidth * randRange(rng, 0.26, 0.46),
      highlightRatio: randRange(rng, 0.72, 0.86),
      facetSplitT: randRange(rng, 0.36, 0.56),
      glintAlpha: randRange(rng, 0.72, 0.94),
    });
  }

  items.sort((a, b) => a.cx - b.cx);
  return items;
}

/**
 * Sample left/right outer contour points for one tapered faceted icicle.
 */
function buildIcicleContour(icicle) {
  const { cx, topY, length, halfWidth, tipX, tipY, rings, lightDir } = icicle;
  const segments = icicle.tier === 'hero' ? 7 : icicle.tier === 'medium' ? 5 : 4;

  const leftPts = [];
  const rightPts = [];
  const spinePts = [];

  for (let i = 0; i <= segments; i += 1) {
    const t = i / segments;
    const py = topY + length * t;
    const centerX = cx + (tipX - cx) * t;

    let taper;
    if (t === 0) {
      taper = 1.0;
    } else if (t === 1) {
      taper = 0.0;
    } else {
      taper = Math.pow(1 - t, 0.93) * (1 + 0.10 * Math.pow(1 - t, 3));
    }

    let ringBoost = 0;
    for (let r = 0; r < rings.length; r += 1) {
      const dist = (t - rings[r].t) / 0.10;
      ringBoost += rings[r].bulge * Math.exp(-dist * dist);
    }

    const hw = t === 1 ? 0 : Math.max(0.55, halfWidth * taper * (1 + ringBoost));
    const microFacet =
      t > 0 && t < 1
        ? Math.sin(t * Math.PI * (icicle.tier === 'hero' ? 3 : 2)) * 0.045 * halfWidth * (1 - t)
        : 0;

    leftPts.push({ x: centerX - hw - microFacet, y: py });
    rightPts.push({ x: centerX + hw + microFacet * 0.6, y: py });

    const ridgeShift = t === 1 ? 0 : icicle.ridgeOffset * Math.pow(1 - t, 0.82);
    spinePts.push({
      x: centerX + ridgeShift,
      y: py,
    });
  }

  leftPts[segments] = { x: tipX, y: tipY };
  rightPts[segments] = { x: tipX, y: tipY };
  spinePts[segments] = { x: tipX, y: tipY };

  const lightSidePts = lightDir < 0 ? leftPts : rightPts;
  return { leftPts, rightPts, spinePts, lightSidePts };
}

/**
 * Trace the unified scalloped root ice-ridge connecting all icicles along eaveLine.y.
 */
function traceRootIceRidge(ctx, eave, icicles, bridgeThickness) {
  const { x, y, w } = eave;
  const startX = x;
  const endX = x + w;

  ctx.beginPath();
  ctx.moveTo(startX, y);
  ctx.lineTo(endX, y);

  const last = icicles[icicles.length - 1];
  const lastRightX = Math.min(endX, last.cx + last.halfWidth + last.rootFlare);
  ctx.quadraticCurveTo(endX, y + bridgeThickness * 0.95, lastRightX, y + bridgeThickness * 0.78);

  for (let i = icicles.length - 1; i >= 0; i -= 1) {
    const cur = icicles[i];
    const curLeftX = Math.max(startX, cur.cx - cur.halfWidth - cur.rootFlare * 0.8);

    ctx.quadraticCurveTo(
      cur.cx,
      y + bridgeThickness * 2.0,
      curLeftX,
      y + bridgeThickness * 0.82
    );

    if (i > 0) {
      const prev = icicles[i - 1];
      const prevRightX = Math.min(endX, prev.cx + prev.halfWidth + prev.rootFlare * 0.8);
      const midX = (curLeftX + prevRightX) * 0.5;
      const gap = Math.max(0, curLeftX - prevRightX);
      const sag = bridgeThickness * clamp(0.56 + gap * 0.035, 0.56, 1.24);

      if (curLeftX > prevRightX) {
        ctx.quadraticCurveTo(midX, y + sag, prevRightX, y + bridgeThickness * 0.82);
      } else {
        ctx.lineTo(prevRightX, y + bridgeThickness * 0.88);
      }
    } else {
      ctx.quadraticCurveTo(startX, y + bridgeThickness * 0.95, startX, y);
    }
  }

  ctx.closePath();
}

/**
 * Trace closed polygon path for an icicle body strictly at or below eaveLine.y.
 */
function traceIcicleBody(ctx, contour, rootInset = 0.6) {
  const { leftPts, rightPts } = contour;
  ctx.beginPath();
  ctx.moveTo(leftPts[0].x, leftPts[0].y + rootInset);

  for (let i = 1; i < leftPts.length - 1; i += 1) {
    ctx.lineTo(leftPts[i].x, leftPts[i].y);
  }
  const tip = leftPts[leftPts.length - 1];
  ctx.lineTo(tip.x, tip.y);

  for (let i = rightPts.length - 2; i >= 1; i -= 1) {
    ctx.lineTo(rightPts[i].x, rightPts[i].y);
  }
  ctx.lineTo(rightPts[0].x, rightPts[0].y + rootInset);
  ctx.closePath();
}

/**
 * Draw one translucent faceted icicle with clipped refractive internal cuts and rim highlight.
 */
function drawSingleIcicle(ctx, icicle, mainStrokePx, highlightPx, opacity) {
  const contour = buildIcicleContour(icicle);
  const { leftPts, rightPts, spinePts, lightSidePts } = contour;
  const { topY, tipY, lightDir } = icicle;

  // 1) Translucent ice body base gradient
  const bodyGrad = ctx.createLinearGradient(icicle.cx, topY, icicle.tipX, tipY);
  bodyGrad.addColorStop(0.0, `rgba(216, 242, 255, ${(0.90 * opacity).toFixed(3)})`);
  bodyGrad.addColorStop(0.24, `rgba(154, 214, 248, ${(0.76 * opacity).toFixed(3)})`);
  bodyGrad.addColorStop(0.64, `rgba(98, 174, 230, ${(0.62 * opacity).toFixed(3)})`);
  bodyGrad.addColorStop(1.0, `rgba(180, 230, 255, ${(0.84 * opacity).toFixed(3)})`);

  traceIcicleBody(ctx, contour, 0.7);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // 2) Internal refractive facets strictly clipped to the icicle silhouette
  ctx.save();
  traceIcicleBody(ctx, contour, 0.7);
  ctx.clip();

  // Shadow-side cool-blue facet
  const shadowPts = lightDir < 0 ? rightPts : leftPts;
  ctx.beginPath();
  ctx.moveTo(spinePts[0].x, spinePts[0].y + 0.5);
  for (let i = 1; i < spinePts.length; i += 1) {
    ctx.lineTo(spinePts[i].x, spinePts[i].y);
  }
  for (let i = shadowPts.length - 2; i >= 0; i -= 1) {
    ctx.lineTo(shadowPts[i].x, shadowPts[i].y);
  }
  ctx.closePath();

  const shadowGrad = ctx.createLinearGradient(
    icicle.cx - lightDir * icicle.halfWidth,
    topY,
    icicle.tipX,
    tipY
  );
  shadowGrad.addColorStop(0.0, `rgba(46, 108, 176, ${(0.58 * opacity).toFixed(3)})`);
  shadowGrad.addColorStop(0.55, `rgba(30, 78, 142, ${(0.64 * opacity).toFixed(3)})`);
  shadowGrad.addColorStop(1.0, `rgba(58, 128, 198, ${(0.42 * opacity).toFixed(3)})`);
  ctx.fillStyle = shadowGrad;
  ctx.fill();

  // Upper bright glacial refraction wedge on the light-facing facet
  const lightFacetEndIdx = Math.max(2, Math.floor((spinePts.length - 1) * icicle.facetSplitT));
  const midInner = spinePts[lightFacetEndIdx];
  const upperLight = lightSidePts[0];
  const upperSpine = spinePts[0];
  const midLight = lightSidePts[Math.max(1, lightFacetEndIdx - 1)];

  ctx.beginPath();
  ctx.moveTo(upperSpine.x, upperSpine.y + 1.4);
  ctx.lineTo(upperLight.x * 0.58 + upperSpine.x * 0.42, upperLight.y + 1.6);
  ctx.lineTo(midLight.x * 0.52 + midInner.x * 0.48, midLight.y);
  ctx.lineTo(midInner.x, midInner.y);
  ctx.closePath();
  ctx.fillStyle = `rgba(226, 248, 255, ${(0.52 * opacity).toFixed(3)})`;
  ctx.fill();

  // Secondary lower counter-refraction slice inside hero/medium icicles
  if (icicle.tier !== 'short' && spinePts.length >= 5) {
    const startIdx = Math.max(1, Math.floor(spinePts.length * 0.42));
    const midIdx = Math.min(spinePts.length - 2, startIdx + 1);
    const endIdx = Math.min(spinePts.length - 1, startIdx + 2);
    ctx.beginPath();
    ctx.moveTo(spinePts[startIdx].x, spinePts[startIdx].y);
    ctx.lineTo(
      spinePts[midIdx].x + (shadowPts[midIdx].x - spinePts[midIdx].x) * 0.58,
      spinePts[midIdx].y
    );
    ctx.lineTo(spinePts[endIdx].x, spinePts[endIdx].y);
    ctx.closePath();
    ctx.fillStyle = `rgba(184, 234, 255, ${(0.38 * opacity).toFixed(3)})`;
    ctx.fill();
  }

  ctx.restore();

  // 3) Structural outer silhouette contour (>= 1.5px desktop / >= 1.25px mobile)
  traceIcicleBody(ctx, contour, 0.9);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.lineWidth = mainStrokePx;
  ctx.strokeStyle = `rgba(112, 184, 238, ${(0.78 * opacity).toFixed(3)})`;
  ctx.stroke();

  // 4) Crisp internal facet ridge line separating lit vs cool-blue faces
  if (icicle.tier !== 'short') {
    const ridgeEnd = Math.max(2, Math.floor((spinePts.length - 1) * 0.78));
    ctx.beginPath();
    ctx.moveTo(spinePts[0].x, spinePts[0].y + 2.2);
    for (let i = 1; i <= ridgeEnd; i += 1) {
      ctx.lineTo(spinePts[i].x, spinePts[i].y);
    }
    ctx.lineWidth = Math.max(MIN_ANY_STROKE_PX, highlightPx * 0.92);
    ctx.strokeStyle = `rgba(214, 242, 255, ${(0.60 * opacity).toFixed(3)})`;
    ctx.stroke();
  }

  // 5) Light-facing moonlight highlight thin line (strictly >= 1.0px)
  const hlCount = Math.max(2, Math.ceil(lightSidePts.length * icicle.highlightRatio));
  ctx.beginPath();
  for (let i = 0; i < hlCount; i += 1) {
    const p = lightSidePts[i];
    const inset = i === 0 ? 1.0 : 0.55;
    const hx = p.x - lightDir * inset;
    const hy = i === 0 ? p.y + 2.4 : p.y;
    if (i === 0) ctx.moveTo(hx, hy);
    else ctx.lineTo(hx, hy);
  }
  ctx.lineWidth = highlightPx;
  ctx.strokeStyle = `rgba(244, 253, 255, ${(0.92 * opacity).toFixed(3)})`;
  ctx.stroke();

  // 6) Delicate diamond specular glint near the tip of hero icicles
  if (icicle.tier === 'hero') {
    const gx = icicle.tipX - lightDir * 0.25;
    const gy = icicle.tipY - Math.min(4.2, icicle.length * 0.10);
    const rx = 1.05;
    const ry = 2.1;
    ctx.beginPath();
    ctx.moveTo(gx, gy - ry);
    ctx.lineTo(gx + rx, gy);
    ctx.lineTo(gx, gy + ry);
    ctx.lineTo(gx - rx, gy);
    ctx.closePath();
    ctx.fillStyle = `rgba(248, 254, 255, ${(icicle.glintAlpha * opacity).toFixed(3)})`;
    ctx.fill();
  }
}

/**
 * Draw hanging translucent porch eave icicles along a horizontal eave line.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number }} eaveLine
 * @param {Object} [opts]
 * @param {number|string} [opts.seed=3601] - Deterministic PRNG seed
 * @param {boolean} [opts.isMobile=false] - Uses >=1.25px main line floor on mobile, >=1.5px desktop
 * @param {number} [opts.lineWidth] - Optional override (clamped to platform minimum)
 * @param {number} [opts.maxLength] - Max icicle hang length in px
 * @param {number} [opts.minLength] - Min icicle hang length in px
 * @param {number} [opts.count] - Explicit icicle count override
 * @param {number} [opts.density=1.0] - Relative icicle density (0.55..1.5)
 * @param {'left'|'right'|number} [opts.lightDir='left'] - Incoming moonlight side
 * @param {number} [opts.opacity=1.0] - Overall opacity multiplier (0.25..1.0)
 * @returns {{ count: number, lineWidth: number, highlightWidth: number }}
 */
export function drawPorchEaveIcicles(ctx, eaveLine, opts = {}) {
  if (!ctx) return { count: 0, lineWidth: MIN_DESKTOP_STROKE_PX, highlightWidth: MIN_ANY_STROKE_PX };

  const eave = normalizeEaveLine(eaveLine);
  if (eave.w <= 0) {
    return { count: 0, lineWidth: MIN_DESKTOP_STROKE_PX, highlightWidth: MIN_ANY_STROKE_PX };
  }

  const isMobile = Boolean(opts.isMobile);
  const minMainStroke = isMobile ? MIN_MOBILE_STROKE_PX : MIN_DESKTOP_STROKE_PX;
  const mainStrokePx = Math.max(
    minMainStroke,
    Number.isFinite(opts.lineWidth) ? opts.lineWidth : minMainStroke
  );
  const highlightPx = Math.max(MIN_ANY_STROKE_PX, isMobile ? 1.05 : 1.15);
  const opacity = clamp(Number.isFinite(opts.opacity) ? opts.opacity : 1.0, 0.25, 1.0);

  const rng = createRng(opts.seed ?? 3601);
  const icicles = buildIcicles(eave, opts, rng);
  if (icicles.length === 0) {
    return { count: 0, lineWidth: mainStrokePx, highlightWidth: highlightPx };
  }

  ctx.save();
  try {
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';

    // Draw individual translucent faceted icicles first so root bridge welds seamlessly over seams
    for (let i = 0; i < icicles.length; i += 1) {
      drawSingleIcicle(ctx, icicles[i], mainStrokePx, highlightPx, opacity);
    }

    // Draw unified sculpted root ice-ridge transition along eaveLine.y
    const bridgeThickness = clamp(eave.w * 0.019, 3.0, 5.4);
    traceRootIceRidge(ctx, eave, icicles, bridgeThickness);

    const ridgeGrad = ctx.createLinearGradient(eave.x, eave.y, eave.x, eave.y + bridgeThickness * 2.1);
    ridgeGrad.addColorStop(0.0, `rgba(228, 247, 255, ${(0.95 * opacity).toFixed(3)})`);
    ridgeGrad.addColorStop(0.48, `rgba(164, 218, 250, ${(0.86 * opacity).toFixed(3)})`);
    ridgeGrad.addColorStop(1.0, `rgba(88, 158, 222, ${(0.72 * opacity).toFixed(3)})`);
    ctx.fillStyle = ridgeGrad;
    ctx.fill();

    // Crisp rim outline on the root ice ridge
    ctx.lineWidth = mainStrokePx;
    ctx.strokeStyle = `rgba(128, 198, 246, ${(0.84 * opacity).toFixed(3)})`;
    ctx.stroke();

    // Bright frozen meniscus highlight along the upper eave-facing ice edge
    ctx.beginPath();
    ctx.moveTo(eave.x + 1.5, eave.y + 0.9);
    ctx.lineTo(eave.x + eave.w - 1.5, eave.y + 0.9);
    ctx.lineWidth = highlightPx;
    ctx.strokeStyle = `rgba(246, 253, 255, ${(0.90 * opacity).toFixed(3)})`;
    ctx.stroke();
  } finally {
    ctx.restore();
  }

  return {
    count: icicles.length,
    lineWidth: mainStrokePx,
    highlightWidth: highlightPx,
  };
}

export default drawPorchEaveIcicles;
