/**
 * Atomic Part HB-07: Base Snow Drift
 * Renders an irregular, gently undulating snow drift resting strictly along
 * a building's wall footing without intruding upward into stone masonry joints.
 *
 * Pure ES module, zero-build, Canvas 2D compatible.
 */

function createRng(seed) {
  let s = (Number(seed) || 137) >>> 0;
  if (s === 0) s = 137;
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
 * First point is expected to have been moved to via moveTo or handled here.
 */
function traceSmoothCurve(ctx, pts, moveToFirst = false) {
  if (pts.length < 2) return;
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
 * Clamp all intermediate y coordinates strictly inside [minY, maxY].
 */
function buildCrestPoints(x, y, w, h, rng, lobes, overhangX, taperEnds) {
  const count = Math.max(5, lobes * 2 + 1);
  const startX = x - overhangX;
  const endX = x + w + overhangX;
  const spanW = endX - startX;

  const pts = [];
  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const px = startX + t * spanW;

    // Taper smoothly down at the outer ends so the drift sits naturally on the ground.
    const edgeFade = taperEnds ? Math.sin(Math.PI * t) : 1;
    const isPeak = i % 2 === 1;

    // Organic height ratio inside [0.06, 0.92] of h so it never violates bounds.y.
    let heightFrac;
    if (i === 0 || i === count - 1) {
      heightFrac = 0.08 + rng() * 0.1;
    } else if (isPeak) {
      heightFrac = (0.62 + rng() * 0.28) * (0.55 + 0.45 * edgeFade);
    } else {
      heightFrac = (0.28 + rng() * 0.24) * (0.5 + 0.5 * edgeFade);
    }

    const jitterX =
      i === 0 || i === count - 1 ? 0 : (rng() - 0.5) * (spanW / (count * 2.2));
    const py = clamp(y + h - h * heightFrac, y + h * 0.06, y + h - h * 0.04);

    pts.push({
      x: clamp(px + jitterX, startX, endX),
      y: py,
    });
  }

  return pts;
}

/**
 * Draw an irregular, dual-tone (lit cool-white + shaded pale-blue) snow drift
 * hugging the wall footing strictly within the supplied bounds.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} bounds
 * @param {object} [opts]
 */
export function drawBaseSnowDrift(ctx, bounds, opts = {}) {
  if (!ctx || !bounds) return;

  const x = Number(bounds.x);
  const y = Number(bounds.y);
  const w = Number(bounds.w ?? bounds.width);
  const h = Number(bounds.h ?? bounds.height);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h) || w <= 2 || h <= 2) return;

  const isMobile = Boolean(opts.isMobile || opts.mobile || opts.device === 'mobile');
  const mainLw = isMobile ? 1.25 : 1.5;

  const {
    seed = 137,
    lightSide = 'left',
    litColor = '#eef5fc',
    litPeakColor = '#ffffff',
    shadeColor = '#b4cde8',
    deepShadeColor = '#89aad0',
    rimHighlightColor = 'rgba(255, 255, 255, 0.88)',
    contactColor = 'rgba(22, 42, 74, 0.28)',
    lobes = clamp(Math.round(w / 46), 3, 7),
    overhang = Math.min(w * 0.03, 6),
    includeContact = true,
    includeSecondary = true,
    includeSparkles = true,
    outlineColor = 'rgba(116, 149, 186, 0.45)',
    outlineWidth = 0,
  } = opts;

  const rng = createRng(seed);
  const baseY = y + h;
  const lightDir = lightSide === 'right' ? 1 : -1;

  // Main upper crest contour (strictly >= y + 0.06*h so it stays below stone joints).
  const crest = buildCrestPoints(x, y, w, h, rng, lobes, overhang, true);

  // Subtle curved bottom edge so the snow drift never looks like a rigid horizontal bar.
  const bottomPts = [
    { x: crest[crest.length - 1].x, y: baseY - h * (0.02 + rng() * 0.03) },
    { x: x + w * 0.76, y: baseY + h * (0.01 + rng() * 0.02) },
    { x: x + w * 0.52, y: baseY - h * (0.01 + rng() * 0.02) },
    { x: x + w * 0.24, y: baseY + h * (0.01 + rng() * 0.02) },
    { x: crest[0].x, y: baseY - h * (0.02 + rng() * 0.03) },
  ];

  // Ridge dividing the upper lit cool-white facet from the lower shaded pale-blue facet.
  const ridge = crest.map((pt, idx) => {
    const t = idx / (crest.length - 1);
    const localDepth = baseY - pt.y;
    const wave = Math.sin(t * Math.PI * (lobes + 0.6) + rng() * 0.55) * 0.09;
    const dropFrac = clamp(0.38 + wave + (lightDir < 0 ? t * 0.14 : (1 - t) * 0.14), 0.22, 0.68);
    const rx = clamp(pt.x - lightDir * Math.min(w * 0.012, 3), crest[0].x, crest[crest.length - 1].x);
    const ry = clamp(pt.y + localDepth * dropFrac, pt.y + 1, baseY - 1);
    return { x: rx, y: ry };
  });

  ctx.save();

  // 1) Ground contact pocket under the drift (pure filled curve, crisp non-blurred AO).
  if (includeContact) {
    const aoPts = bottomPts.map((pt, idx) => ({
      x: pt.x,
      y: pt.y + (idx === 0 || idx === bottomPts.length - 1 ? 0 : Math.min(h * 0.12, 3.2)),
    }));
    ctx.beginPath();
    traceSmoothCurve(ctx, bottomPts, true);
    ctx.lineTo(aoPts[aoPts.length - 1].x, aoPts[aoPts.length - 1].y);
    traceSmoothCurve(ctx, [...aoPts].reverse(), false);
    ctx.closePath();
    ctx.fillStyle = contactColor;
    ctx.fill();
  }

  // 2) Full drift silhouette filled with shaded pale-blue slope gradient.
  const buildDriftPath = () => {
    ctx.beginPath();
    traceSmoothCurve(ctx, crest, true);
    ctx.lineTo(bottomPts[0].x, bottomPts[0].y);
    traceSmoothCurve(ctx, bottomPts, false);
    ctx.closePath();
  };

  buildDriftPath();
  const shadeGrad = ctx.createLinearGradient(0, y, 0, baseY);
  shadeGrad.addColorStop(0, shadeColor);
  shadeGrad.addColorStop(1, deepShadeColor);
  ctx.fillStyle = shadeGrad;
  ctx.fill();

  // Clip internal facets strictly inside the organic drift silhouette.
  ctx.save();
  buildDriftPath();
  ctx.clip();

  // 3) Upper lit cool-white facet (dual-tone cel/painterly split).
  ctx.beginPath();
  traceSmoothCurve(ctx, crest, true);
  ctx.lineTo(ridge[ridge.length - 1].x, ridge[ridge.length - 1].y);
  traceSmoothCurve(ctx, [...ridge].reverse(), false);
  ctx.closePath();

  const litGrad = ctx.createLinearGradient(
    lightDir < 0 ? x : x + w,
    y,
    lightDir < 0 ? x + w * 0.4 : x + w * 0.6,
    baseY
  );
  litGrad.addColorStop(0, litPeakColor);
  litGrad.addColorStop(0.55, litColor);
  litGrad.addColorStop(1, '#dce9f7');
  ctx.fillStyle = litGrad;
  ctx.fill();

  // 4) Soft curved secondary pocket lobe in the foreground for layered drift volume.
  if (includeSecondary && w >= 40) {
    const secStart = x + w * (0.14 + rng() * 0.16);
    const secEnd = x + w * (0.68 + rng() * 0.18);
    const secW = secEnd - secStart;
    const secH = h * (0.34 + rng() * 0.14);
    const secY = baseY - secH;
    const secCrest = [
      { x: secStart, y: baseY - 1 },
      { x: secStart + secW * 0.28, y: secY + secH * 0.26 },
      { x: secStart + secW * 0.56, y: secY + secH * 0.08 },
      { x: secStart + secW * 0.82, y: secY + secH * 0.42 },
      { x: secEnd, y: baseY - 1 },
    ];
    ctx.beginPath();
    traceSmoothCurve(ctx, secCrest, true);
    ctx.lineTo(secEnd, baseY + 2);
    ctx.lineTo(secStart, baseY + 2);
    ctx.closePath();

    const secGrad = ctx.createLinearGradient(0, secY, 0, baseY);
    secGrad.addColorStop(0, 'rgba(244, 249, 255, 0.92)');
    secGrad.addColorStop(0.52, 'rgba(218, 234, 249, 0.86)');
    secGrad.addColorStop(1, 'rgba(146, 179, 214, 0.8)');
    ctx.fillStyle = secGrad;
    ctx.fill();

    // Subtle crisp blue shadow tuck directly under the upper ridge of the foreground lobe.
    const tuckRidge = secCrest.map((pt, i) => ({
      x: pt.x,
      y: i === 0 || i === secCrest.length - 1 ? pt.y : pt.y + secH * 0.36,
    }));
    ctx.beginPath();
    traceSmoothCurve(ctx, tuckRidge, true);
    ctx.lineTo(secEnd, baseY + 2);
    ctx.lineTo(secStart, baseY + 2);
    ctx.closePath();
    ctx.fillStyle = 'rgba(137, 170, 208, 0.55)';
    ctx.fill();
  }

  ctx.restore(); // end clip

  // 5) Crisp sunlit crest rim highlight along the windward top curve.
  ctx.beginPath();
  traceSmoothCurve(ctx, crest, true);
  ctx.lineWidth = clamp(h * 0.08, mainLw, 2.0);
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.strokeStyle = rimHighlightColor;
  ctx.stroke();

  if (outlineWidth > 0) {
    buildDriftPath();
    ctx.lineWidth = Math.max(mainLw, outlineWidth);
    ctx.strokeStyle = outlineColor;
    ctx.stroke();
  }

  // 6) Restrained ice-crystal sparkles on the lit crest slopes.
  if (includeSparkles && crest.length >= 3) {
    const sparkleCount = clamp(Math.floor(w / 55), 2, 5);
    ctx.fillStyle = 'rgba(255, 255, 255, 0.92)';
    for (let i = 0; i < sparkleCount; i++) {
      const idx = 1 + Math.floor(rng() * (crest.length - 2));
      const p = crest[idx];
      const sx = p.x + (rng() - 0.5) * Math.min(w * 0.05, 8);
      const sy = clamp(p.y + (baseY - p.y) * (0.14 + rng() * 0.2), y + 1, baseY - 2);
      const r = 0.8 + rng() * 0.9;
      ctx.beginPath();
      ctx.moveTo(sx, sy - r);
      ctx.lineTo(sx + r * 0.55, sy);
      ctx.lineTo(sx, sy + r);
      ctx.lineTo(sx - r * 0.55, sy);
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.restore();
}
