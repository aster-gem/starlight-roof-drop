/**
 * Atomic Part HB-24: Door Porch Snow Cap
 * Renders a rounded, thick snow cap draped over a sloped door porch canopy:
 * - Cool-to-warm snow surface gradient (cool night-blue shade to warm moonlit/cream highlight)
 * - Crisp light-facing white rim highlight along the upper ridge
 * - Soft rounded hanging snow lobes along the lower eave (no icicles)
 * - Dark compression/contact seam line along the canopy-facing underside
 *
 * Strictly excludes: canopy wood/tiles/shingles, support braces, icicles.
 * Zero-build pure ES module, Canvas 2D compatible, zero shadowBlur.
 */

function createRng(seed) {
  let s = (Number(seed) || 2407) >>> 0;
  if (s === 0) s = 2407;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/**
 * Trace a smooth open Catmull-Rom spline converted to cubic Beziers.
 */
function traceSmoothCurve(ctx, pts, moveToFirst = false) {
  if (!pts || pts.length < 2) return;
  if (moveToFirst) {
    ctx.moveTo(pts[0].x, pts[0].y);
  }
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
    return;
  }
  const tension = 0.5;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i === 0 ? i : i - 1];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2 < pts.length ? i + 2 : i + 1];

    const cp1x = p1.x + ((p2.x - p0.x) * tension) / 3;
    const cp1y = p1.y + ((p2.y - p0.y) * tension) / 3;
    const cp2x = p2.x - ((p3.x - p1.x) * tension) / 3;
    const cp2y = p2.y - ((p3.y - p1.y) * tension) / 3;

    ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
  }
}

/**
 * Build the rounded upper snow cap crest and the drooping lower eave overhang.
 */
function buildSnowCapGeometry(x, y, w, h, opts, rng) {
  const overhangX = clamp(opts.overhangX ?? Math.min(w * 0.06, 10), 2, w * 0.14);
  const drapeDepth = clamp(opts.drapeDepth ?? h * 0.36, Math.max(3, h * 0.18), h * 0.58);
  const slopeRatio = clamp(opts.slope ?? 0.12, -0.35, 0.35);
  const lobes = clamp(Math.round(opts.lobes ?? clamp(Math.round(w / 32), 3, 6)), 3, 8);

  const leftX = x - overhangX;
  const rightX = x + w + overhangX;
  const spanW = rightX - leftX;
  const slopeDrop = (t) => (t - 0.5) * h * slopeRatio;

  // Upper rounded pillow contour with plump, rounded shoulders on both sides
  const upperCount = Math.max(9, lobes * 2 + 1);
  const upperPts = [];
  for (let i = 0; i < upperCount; i++) {
    const t = i / (upperCount - 1);
    const px = leftX + t * spanW;
    const arch = Math.sin(Math.PI * t);
    const pillow = Math.pow(arch, 0.58);
    const bump =
      i === 0 || i === upperCount - 1
        ? 0
        : (i % 2 === 1 ? 0.09 + rng() * 0.09 : -0.02 + rng() * 0.04) * arch;

    const baseRoofY = y + h * 0.42 + slopeDrop(t);
    const lift = h * (0.46 * pillow + bump);
    const py = clamp(baseRoofY - lift, y - h * 0.2, y + h * 0.68);

    const jitterX =
      i === 0 || i === upperCount - 1 ? 0 : (rng() - 0.5) * (spanW / (upperCount * 3.0));

    upperPts.push({
      x: clamp(px + jitterX, leftX, rightX),
      y: py,
    });
  }

  // Round outer corners smoothly into plump overhanging snow ends
  const leftEndY = y + h * 0.6 + slopeDrop(0);
  const rightEndY = y + h * 0.6 + slopeDrop(1);
  upperPts[0] = { x: leftX, y: leftEndY };
  upperPts[1] = {
    x: leftX + spanW * 0.045,
    y: y + h * 0.29 + slopeDrop(0.045),
  };
  upperPts[upperPts.length - 2] = {
    x: rightX - spanW * 0.045,
    y: y + h * 0.29 + slopeDrop(0.955),
  };
  upperPts[upperPts.length - 1] = { x: rightX, y: rightEndY };

  // Lower drooping snow overhang (soft scalloped lobes, never sharp icicles)
  const lowerCount = lobes * 2 + 1;
  const lowerPts = [];
  for (let i = lowerCount - 1; i >= 0; i--) {
    const t = i / (lowerCount - 1);
    const px = leftX + t * spanW;
    const baseEaveY = y + h * 0.68 + slopeDrop(t);
    const isOuter = i === 0 || i === lowerCount - 1;
    const isLobe = i % 2 === 1;

    let drop;
    if (isOuter) {
      drop = h * 0.01;
    } else if (isLobe) {
      const centerWeight = 0.72 + 0.28 * Math.sin(Math.PI * t);
      drop = drapeDepth * (0.62 + rng() * 0.42) * centerWeight;
    } else {
      drop = drapeDepth * (0.14 + rng() * 0.2);
    }

    const jitterX = isOuter ? 0 : (rng() - 0.5) * (spanW / (lowerCount * 3.2));
    lowerPts.push({
      x: clamp(px + jitterX, leftX, rightX),
      y: baseEaveY + drop,
    });
  }

  lowerPts[0] = { x: rightX, y: rightEndY + h * 0.08 };
  lowerPts[lowerPts.length - 1] = { x: leftX, y: leftEndY + h * 0.08 };

  // Dark compression/contact seam line strictly tucked inside the canopy silhouette
  const seamPts = [];
  const seamCount = 7;
  const seamInset = Math.max(overhangX * 0.55, w * 0.025);
  for (let i = 0; i < seamCount; i++) {
    const t = i / (seamCount - 1);
    const px = leftX + seamInset + t * (spanW - seamInset * 2);
    const baseSeamY = y + h * 0.68 + slopeDrop(t) + Math.sin(t * Math.PI * 1.8) * (h * 0.018);
    seamPts.push({ x: px, y: baseSeamY });
  }

  // Internal ridge splitting the warm-lit upper snow pillow from the cool shaded lower belly
  const ridgePts = upperPts.map((pt, idx) => {
    const t = idx / (upperPts.length - 1);
    const eaveRefY = y + h * 0.66 + slopeDrop(t);
    const thickness = Math.max(4, eaveRefY - pt.y);
    const splitFrac = clamp(
      0.5 + Math.sin(t * Math.PI * (lobes + 0.35)) * 0.06 + (t - 0.5) * 0.08,
      0.38,
      0.66
    );
    return {
      x: pt.x,
      y: pt.y + thickness * splitFrac,
    };
  });

  // Subtle vertical crease anchors perched above the troughs between hanging snow drapes
  const troughCreases = [];
  for (let i = 1; i < lowerPts.length - 1; i++) {
    const prev = lowerPts[i - 1];
    const cur = lowerPts[i];
    const next = lowerPts[i + 1];
    // Troughs are local minima in Y (smaller y than both neighbors)
    if (cur.y < prev.y && cur.y < next.y) {
      troughCreases.push({
        x: cur.x,
        yBottom: cur.y - 1.5,
        yTop: Math.max(y + h * 0.68 + slopeDrop((cur.x - leftX) / spanW) + 1.5, cur.y - h * 0.14),
      });
    }
  }

  let capTop = Infinity;
  let capBottom = -Infinity;
  for (const p of upperPts) if (p.y < capTop) capTop = p.y;
  for (const p of lowerPts) if (p.y > capBottom) capBottom = p.y;

  return {
    upperPts,
    lowerPts,
    seamPts,
    ridgePts,
    troughCreases,
    capTop,
    capBottom,
    leftX,
    rightX,
  };
}

/**
 * Draw the thick rounded snow cap sitting atop a sloped door porch canopy.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} canopyRect
 * @param {object} [opts]
 */
export function drawDoorPorchSnowCap(ctx, canopyRect, opts = {}) {
  if (!ctx || !canopyRect) return;

  const x = Number(canopyRect.x) || 0;
  const y = Number(canopyRect.y) || 0;
  const w = Number(canopyRect.w ?? canopyRect.width) || 0;
  const h = Number(canopyRect.h ?? canopyRect.height) || 0;
  if (w <= 4 || h <= 4) return;

  const {
    seed = 2407,
    isMobile = false,
    lightSide = 'left',
    warmLitColor = '#fff7e8',
    litColor = '#eef5fc',
    midSnowColor = '#cddff2',
    coolShadeColor = '#91b1d7',
    deepShadeColor = '#6184b3',
    warmBounceColor = 'rgba(247, 206, 146, 0.30)',
    rimHighlightColor = 'rgba(255, 253, 246, 0.94)',
    outlineColor = '#274066',
    compressionLineColor = '#182946',
    troughShadeColor = 'rgba(42, 66, 102, 0.36)',
  } = opts;

  const minMainWidth = isMobile ? 1.25 : 1.5;
  const mainLineWidth = Math.max(
    minMainWidth,
    Number(opts.lineWidth ?? (isMobile ? 1.4 : 1.8))
  );
  const seamLineWidth = Math.max(
    isMobile ? 1.25 : 1.5,
    mainLineWidth * 1.12
  );
  const rimLineWidth = Math.max(
    1.15,
    Math.min(mainLineWidth * 1.15, isMobile ? 1.75 : 2.2)
  );
  const creaseLineWidth = Math.max(1.05, Math.min(1.4, mainLineWidth * 0.72));

  const rng = createRng(seed);
  const geom = buildSnowCapGeometry(x, y, w, h, opts, rng);
  const {
    upperPts,
    lowerPts,
    seamPts,
    ridgePts,
    troughCreases,
    capTop,
    capBottom,
    leftX,
    rightX,
  } = geom;

  const lightIsRight = lightSide === 'right';

  const traceFullCap = () => {
    ctx.beginPath();
    traceSmoothCurve(ctx, upperPts, true);
    ctx.lineTo(lowerPts[0].x, lowerPts[0].y);
    traceSmoothCurve(ctx, lowerPts, false);
    ctx.closePath();
  };

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 1) Base cool-to-warm snow body gradient across the entire cap silhouette
  traceFullCap();
  const bodyGrad = ctx.createLinearGradient(
    lightIsRight ? rightX : leftX,
    capTop,
    lightIsRight ? leftX : rightX,
    capBottom
  );
  bodyGrad.addColorStop(0.0, litColor);
  bodyGrad.addColorStop(0.45, midSnowColor);
  bodyGrad.addColorStop(0.78, coolShadeColor);
  bodyGrad.addColorStop(1.0, deepShadeColor);
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // 2) Clipped interior tonal planes & compression seam
  ctx.save();
  traceFullCap();
  ctx.clip();

  // 2a) Upper rounded lit facet (warm moonlit cream blending seamlessly into cool snow)
  ctx.beginPath();
  traceSmoothCurve(ctx, upperPts, true);
  ctx.lineTo(ridgePts[ridgePts.length - 1].x, ridgePts[ridgePts.length - 1].y);
  traceSmoothCurve(ctx, [...ridgePts].reverse(), false);
  ctx.closePath();

  const litGrad = ctx.createLinearGradient(
    lightIsRight ? rightX : leftX,
    capTop,
    lightIsRight ? leftX : rightX,
    capTop + (capBottom - capTop) * 0.72
  );
  litGrad.addColorStop(0.0, warmLitColor);
  litGrad.addColorStop(0.58, litColor);
  litGrad.addColorStop(1.0, midSnowColor);
  ctx.fillStyle = litGrad;
  ctx.fill();

  // 2b) Subtle warm bounce wash along the lower overhang (porch lantern reflection)
  const bounceGrad = ctx.createLinearGradient(0, capBottom - h * 0.4, 0, capBottom);
  bounceGrad.addColorStop(0.0, 'rgba(247, 206, 146, 0)');
  bounceGrad.addColorStop(1.0, warmBounceColor);
  ctx.fillStyle = bounceGrad;
  ctx.fillRect(leftX - 2, capBottom - h * 0.42, rightX - leftX + 4, h * 0.46);

  // 2c) Soft dark underside drape occlusion band below the canopy seam
  ctx.beginPath();
  traceSmoothCurve(ctx, seamPts, true);
  ctx.lineTo(lowerPts[0].x, lowerPts[0].y + 2);
  traceSmoothCurve(ctx, lowerPts, false);
  ctx.closePath();
  const underGrad = ctx.createLinearGradient(0, seamPts[0].y - 3, 0, capBottom + 2);
  underGrad.addColorStop(0.0, 'rgba(34, 56, 92, 0.28)');
  underGrad.addColorStop(1.0, 'rgba(34, 54, 88, 0.06)');
  ctx.fillStyle = underGrad;
  ctx.fill();

  // 2d) Soft trough crease ticks nestled inside the lower hanging drapes (no floating mid-pillow arcs)
  ctx.strokeStyle = troughShadeColor;
  ctx.lineWidth = creaseLineWidth;
  for (const tc of troughCreases) {
    if (tc.yBottom - tc.yTop < 1.2) continue;
    ctx.beginPath();
    ctx.moveTo(tc.x, tc.yBottom);
    ctx.lineTo(tc.x, tc.yTop);
    ctx.stroke();
  }

  // 2e) Crisp light-facing white rim highlight along the entire upper crest (fading softly into the shade side)
  const rimPts = upperPts.slice(1, upperPts.length - 1).map((pt) => ({
    x: pt.x,
    y: pt.y + rimLineWidth * 0.55,
  }));
  if (rimPts.length >= 2) {
    const rimGrad = ctx.createLinearGradient(
      lightIsRight ? rightX : leftX,
      0,
      lightIsRight ? leftX : rightX,
      0
    );
    rimGrad.addColorStop(0.0, rimHighlightColor);
    rimGrad.addColorStop(0.68, 'rgba(238, 246, 255, 0.85)');
    rimGrad.addColorStop(1.0, 'rgba(205, 223, 242, 0.15)');
    ctx.beginPath();
    traceSmoothCurve(ctx, rimPts, true);
    ctx.strokeStyle = rimGrad;
    ctx.lineWidth = rimLineWidth;
    ctx.stroke();
  }

  // 2f) Compression / contact dark seam line clipped strictly inside the snow cap outline
  ctx.beginPath();
  traceSmoothCurve(ctx, seamPts, true);
  ctx.strokeStyle = compressionLineColor;
  ctx.lineWidth = seamLineWidth;
  ctx.stroke();

  ctx.restore();

  // 3) Crisp main snow cap contour outline (desktop >= 1.5px, mobile >= 1.25px)
  traceFullCap();
  ctx.strokeStyle = outlineColor;
  ctx.lineWidth = mainLineWidth;
  ctx.stroke();

  ctx.restore();
}
