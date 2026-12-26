/**
 * HB-27: Eave Cast Wall Shadow (deep multi-layer linear gradient shadow & crisp contact line).
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 * Sole subject: multi-layer linear gradient shadow cast by a roof eave onto the
 * top strip of the wall, plus a sharp contact dark line hugging the eave underside.
 * Strictly NO canvas blur filters, NO brackets, NO fascia boards, and NO wall surface fill.
 */

const DEFAULT_UMBRA_RGB = [5, 9, 20];
const DEFAULT_PENUMBRA_RGB = [12, 20, 42];
const DEFAULT_CONTACT_RGB = [2, 3, 10];

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function rgba(rgb, alpha) {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${clamp(alpha, 0, 1).toFixed(4)})`;
}

function parseRgb(color, fallback) {
  if (Array.isArray(color) && color.length >= 3) {
    return [
      Math.round(clamp(color[0], 0, 255)),
      Math.round(clamp(color[1], 0, 255)),
      Math.round(clamp(color[2], 0, 255)),
    ];
  }
  if (typeof color === 'string') {
    const hex = color.trim().replace(/^#/, '');
    if (hex.length === 6) {
      const r = parseInt(hex.slice(0, 2), 16);
      const g = parseInt(hex.slice(2, 4), 16);
      const b = parseInt(hex.slice(4, 6), 16);
      if (Number.isFinite(r) && Number.isFinite(g) && Number.isFinite(b)) {
        return [r, g, b];
      }
    }
  }
  return fallback;
}

/**
 * Deterministic low-amplitude edge contour modulation so the cast shadow feels
 * organically grounded on hand-troweled plaster without introducing noise or randomness.
 */
function contourWave(u, amplitude) {
  if (amplitude <= 0) return 0;
  const w1 = Math.sin(u * Math.PI * 3.0 + 0.4) * 0.50;
  const w2 = Math.sin(u * Math.PI * 7.0 - 1.1) * 0.30;
  const w3 = Math.sin(u * Math.PI * 13.0 + 2.2) * 0.20;
  return (w1 + w2 + w3) * amplitude;
}

function sampleEaveContour(x, y, w, segments, slopeFn) {
  const pts = [];
  const hasSlope = typeof slopeFn === 'function';
  for (let i = 0; i <= segments; i += 1) {
    const u = i / segments;
    const px = x + w * u;
    let dy = 0;
    if (hasSlope) {
      const raw = slopeFn(u, px);
      if (Number.isFinite(raw)) dy = raw;
    }
    pts.push([px, y + dy, u]);
  }
  return pts;
}

/**
 * Splits a sampled polyline into minimal monotonic/piecewise-linear runs so each
 * straight roof face receives one seamless edge-normal linear gradient with zero
 * vertical seam artifacts.
 */
function simplifySlopeRuns(pts, tolerance = 1.0) {
  if (pts.length <= 2) return [[pts[0], pts[pts.length - 1]]];
  const keyIndices = [0];
  let startIdx = 0;

  while (startIdx < pts.length - 1) {
    let bestEnd = startIdx + 1;
    // Grow segment as far as all interior points stay within tolerance of line(start, end)
    for (let endIdx = startIdx + 2; endIdx < pts.length; endIdx += 1) {
      const [x0, y0] = pts[startIdx];
      const [x1, y1] = pts[endIdx];
      const dx = x1 - x0;
      const dy = y1 - y0;
      const len = Math.hypot(dx, dy) || 1;
      let maxErr = 0;
      for (let k = startIdx + 1; k < endIdx; k += 1) {
        const [px, py] = pts[k];
        const err = Math.abs(dy * (px - x0) - dx * (py - y0)) / len;
        if (err > maxErr) maxErr = err;
      }
      if (maxErr <= tolerance) {
        bestEnd = endIdx;
      } else {
        break;
      }
    }
    keyIndices.push(bestEnd);
    startIdx = bestEnd;
  }

  const runs = [];
  for (let i = 0; i < keyIndices.length - 1; i += 1) {
    const a = keyIndices[i];
    const b = keyIndices[i + 1];
    runs.push(pts.slice(a, b + 1));
  }
  return runs;
}

function makeLinearGradient(ctx, x0, y0, x1, y1, stops) {
  const grad = ctx.createLinearGradient(x0, y0, x1, y1);
  for (let i = 0; i < stops.length; i += 1) {
    grad.addColorStop(clamp(stops[i][0], 0, 1), stops[i][1]);
  }
  return grad;
}

/**
 * Draws the deep multi-layer linear gradient shadow and crisp contact dark line
 * cast by a roof eave onto the upper wall surface.
 *
 * @param {CanvasRenderingContext2D} ctx - 2D rendering context (isolated via save/restore).
 * @param {{ x: number, y: number, w: number }} eaveLine - Underside baseline of the roof eave.
 * @param {object} [opts={}] - Optional parameters:
 *   - depth {number}: Total vertical shadow falloff depth in px (default scaled from width).
 *   - slopeFn {(u: number, x: number) => number}: Optional vertical offset function along the eave.
 *   - segments {number}: Horizontal sampling segments for slope contour.
 *   - intensity {number}: Opacity multiplier (default 1.0, clamped 0..1.5).
 *   - shadowColor {string|number[]}: Core umbra RGB/hex color.
 *   - penumbraColor {string|number[]}: Outer ambient penumbra RGB/hex color.
 *   - contactColor {string|number[]}: Crisp contact dark line RGB/hex color.
 *   - contactWidth {number}: Stroke width of the sharp contact line (default ~1.25px).
 *   - endTaper {number}: Subtle depth taper near left/right ends (0..0.35, default 0.0).
 *   - subtleWave {boolean}: Enable deterministic plaster-depth edge modulation (default true).
 *   - sideCornerAO {boolean}: Add subtle upper-corner occlusion inside the shadow band (default true).
 */
export function drawEaveWallShadow(ctx, eaveLine, opts = {}) {
  if (!ctx || !eaveLine) return;

  const x = Number(eaveLine.x);
  const y = Number(eaveLine.y);
  const w = Number(eaveLine.w);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || w <= 0) return;

  const depth = Number.isFinite(opts.depth)
    ? Math.max(2, Number(opts.depth))
    : clamp(w * 0.16, 12, 34);
  const intensity = clamp(Number.isFinite(opts.intensity) ? Number(opts.intensity) : 1.0, 0, 1.5);
  const segments = Number.isFinite(opts.segments)
    ? Math.max(4, Math.min(128, Math.round(Number(opts.segments))))
    : Math.max(12, Math.min(96, Math.round(w / 4)));

  const umbraRgb = parseRgb(opts.shadowColor, DEFAULT_UMBRA_RGB);
  const penumbraRgb = parseRgb(opts.penumbraColor, DEFAULT_PENUMBRA_RGB);
  const contactRgb = parseRgb(opts.contactColor, DEFAULT_CONTACT_RGB);
  const isMobile = Boolean(opts.isMobile || opts.mobile || opts.device === 'mobile');
  const mainLw = isMobile ? 1.25 : 1.5;
  const contactWidth = clamp(
    Number.isFinite(opts.contactWidth) ? Number(opts.contactWidth) : clamp(depth * 0.06, mainLw, 1.8),
    mainLw,
    3.0
  );
  const endTaper = clamp(Number.isFinite(opts.endTaper) ? Number(opts.endTaper) : 0.0, 0, 0.35);
  const subtleWave = opts.subtleWave !== false;
  const sideCornerAO = opts.sideCornerAO !== false;
  const slopeFn = typeof opts.slopeFn === 'function' ? opts.slopeFn : null;

  const topPts = sampleEaveContour(x, y, w, segments, slopeFn);
  const runs = simplifySlopeRuns(topPts, Math.max(0.75, depth * 0.035));

  const taperFactor = (u) => {
    if (endTaper <= 0) return 1;
    const edgeDist = Math.min(u, 1 - u);
    const edgeZone = 0.14;
    if (edgeDist >= edgeZone) return 1;
    const t = edgeDist / edgeZone;
    return 1 - endTaper * (1 - t * t);
  };

  const waveAmp = subtleWave ? clamp(depth * 0.04, 0.35, 1.4) : 0;

  /**
   * Fills a shadow layer across each seamless slope run. For each straight run,
   * the linear gradient is aligned strictly perpendicular to the eave segment
   * so vertical drop distance matches `layerDepth` uniformly with zero seams.
   */
  const fillLayer = (layerDepthRatio, waveScale, stops) => {
    const layerDepth = Math.max(1.2, depth * layerDepthRatio);
    for (let r = 0; r < runs.length; r += 1) {
      const run = runs[r];
      const n = run.length;
      if (n < 2) continue;

      const [sx, sy] = run[0];
      const [ex, ey] = run[n - 1];
      const dx = ex - sx;
      const dy = ey - sy;
      const len = Math.hypot(dx, dy) || 1;
      // Downward-pointing unit normal to the segment
      let nx = -dy / len;
      let ny = dx / len;
      if (ny < 0) {
        nx = -nx;
        ny = -ny;
      }
      // Vertical drop projection along the normal so bottom boundary stays at exact `layerDepth` below eave
      const normalDist = layerDepth * ny;
      const mx = (sx + ex) * 0.5;
      const my = (sy + ey) * 0.5;

      ctx.beginPath();
      ctx.moveTo(run[0][0], run[0][1]);
      for (let i = 1; i < n; i += 1) {
        ctx.lineTo(run[i][0], run[i][1]);
      }
      for (let i = n - 1; i >= 0; i -= 1) {
        const [px, py, u] = run[i];
        const d = Math.max(0.4, (layerDepth + contourWave(u, waveAmp * waveScale)) * taperFactor(u));
        ctx.lineTo(px, py + d);
      }
      ctx.closePath();

      ctx.fillStyle = makeLinearGradient(
        ctx,
        mx,
        my,
        mx + nx * normalDist,
        my + ny * normalDist,
        stops
      );
      ctx.fill();
    }
  };

  ctx.save();
  ctx.lineCap = 'butt';
  ctx.lineJoin = 'miter';

  // Layer 1: Broad ambient penumbra wash (cool midnight-indigo falloff).
  fillLayer(1.0, 1.0, [
    [0.0, rgba(penumbraRgb, 0.34 * intensity)],
    [0.34, rgba(penumbraRgb, 0.20 * intensity)],
    [0.70, rgba(penumbraRgb, 0.07 * intensity)],
    [1.0, rgba(penumbraRgb, 0.0)],
  ]);

  // Layer 2: Mid cast shadow body (deeper overhang volume).
  fillLayer(0.64, 0.65, [
    [0.0, rgba(umbraRgb, 0.45 * intensity)],
    [0.40, rgba(umbraRgb, 0.24 * intensity)],
    [0.75, rgba(umbraRgb, 0.07 * intensity)],
    [1.0, rgba(umbraRgb, 0.0)],
  ]);

  // Layer 3: Core umbra band (tight dark band directly beneath the soffit).
  fillLayer(0.32, 0.35, [
    [0.0, rgba(umbraRgb, 0.58 * intensity)],
    [0.46, rgba(umbraRgb, 0.29 * intensity)],
    [0.82, rgba(umbraRgb, 0.06 * intensity)],
    [1.0, rgba(umbraRgb, 0.0)],
  ]);

  // Layer 4: Tight crevice occlusion lip hugging the roof underside.
  const lipRatio = clamp(Math.max(2.0, depth * 0.12) / depth, 0.06, 0.28);
  fillLayer(lipRatio, 0.1, [
    [0.0, rgba(contactRgb, 0.70 * intensity)],
    [0.54, rgba(contactRgb, 0.34 * intensity)],
    [1.0, rgba(contactRgb, 0.0)],
  ]);

  // Layer 5: Subtle horizontal corner AO tint at left/right eaves ends
  // (smooth vertical-clipped wash strictly inside the shadow band; no harsh wedge seam).
  if (sideCornerAO && w >= 24) {
    const cornerW = Math.min(w * 0.12, depth * 0.95);
    const cornerH = depth * 0.42;

    const firstRun = runs[0];
    const lastRun = runs[runs.length - 1];
    const l0 = firstRun[0];
    const l1 = firstRun[firstRun.length - 1];
    const leftSlope = (l1[1] - l0[1]) / ((l1[0] - l0[0]) || 1);

    ctx.beginPath();
    ctx.moveTo(l0[0], l0[1]);
    ctx.lineTo(l0[0] + cornerW, l0[1] + leftSlope * cornerW);
    ctx.lineTo(l0[0] + cornerW, l0[1] + leftSlope * cornerW + cornerH);
    ctx.lineTo(l0[0], l0[1] + cornerH);
    ctx.closePath();
    ctx.fillStyle = makeLinearGradient(ctx, l0[0], l0[1], l0[0] + cornerW, l0[1] + cornerH * 0.35, [
      [0.0, rgba(contactRgb, 0.16 * intensity)],
      [0.55, rgba(contactRgb, 0.05 * intensity)],
      [1.0, rgba(contactRgb, 0.0)],
    ]);
    ctx.fill();

    const r0 = lastRun[0];
    const r1 = lastRun[lastRun.length - 1];
    const rightSlope = (r1[1] - r0[1]) / ((r1[0] - r0[0]) || 1);

    ctx.beginPath();
    ctx.moveTo(r1[0] - cornerW, r1[1] - rightSlope * cornerW);
    ctx.lineTo(r1[0], r1[1]);
    ctx.lineTo(r1[0], r1[1] + cornerH);
    ctx.lineTo(r1[0] - cornerW, r1[1] - rightSlope * cornerW + cornerH);
    ctx.closePath();
    ctx.fillStyle = makeLinearGradient(ctx, r1[0], r1[1], r1[0] - cornerW, r1[1] + cornerH * 0.35, [
      [0.0, rgba(contactRgb, 0.16 * intensity)],
      [0.55, rgba(contactRgb, 0.05 * intensity)],
      [1.0, rgba(contactRgb, 0.0)],
    ]);
    ctx.fill();
  }

  // Layer 6: Crisp contact dark line hugging the underside of the eave line.
  ctx.beginPath();
  ctx.moveTo(topPts[0][0], topPts[0][1] + contactWidth * 0.35);
  for (let i = 1; i < topPts.length; i += 1) {
    ctx.lineTo(topPts[i][0], topPts[i][1] + contactWidth * 0.35);
  }
  ctx.strokeStyle = rgba(contactRgb, 0.90 * intensity);
  ctx.lineWidth = contactWidth;
  ctx.stroke();

  // Secondary micro-crisp hairline offset directly below the primary contact line
  // to emphasize the sharp stepped shadow edge at both 1x and 4x magnification.
  ctx.beginPath();
  ctx.moveTo(topPts[0][0], topPts[0][1] + contactWidth * 1.15);
  for (let i = 1; i < topPts.length; i += 1) {
    ctx.lineTo(topPts[i][0], topPts[i][1] + contactWidth * 1.15);
  }
  ctx.strokeStyle = rgba(umbraRgb, 0.38 * intensity);
  ctx.lineWidth = Math.max(mainLw, contactWidth * 0.65);
  ctx.stroke();

  ctx.restore();
}
