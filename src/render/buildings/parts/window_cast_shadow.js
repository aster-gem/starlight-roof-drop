/**
 * HB-23: Window Outer Frame & Protruding Windowsill Cast Shadow.
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 * Sole subject: oblique hard-edge contact shadow (umbra) and multi-layer
 * pure-vector gradient falloff (penumbra) cast onto the wall surface by
 * the outer window frame and protruding windowsill.
 * Strictly NO canvas blur filter APIs, NO frame wood, NO glass, NO mullions,
 * NO curtains, and NO snow.
 */

const DEFAULT_SHADOW_RGB = [6, 10, 22];
const DEFAULT_AMBIENT_RGB = [10, 16, 34];

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function rgba(rgb, alpha) {
  return `rgba(${rgb[0]}, ${rgb[1]}, ${rgb[2]}, ${clamp(alpha, 0, 1).toFixed(4)})`;
}

function normalizeLightSide(lightSide) {
  const s = String(lightSide || 'left').toLowerCase();
  if (s === 'right' || s === 'r' || s === 'ne' || s === 'se') return 'right';
  if (s === 'top' || s === 'center' || s === 'overhead' || s === 'n') return 'top';
  return 'left';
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

function tracePoly(ctx, pts) {
  if (!pts || pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 1; i < pts.length; i += 1) {
    ctx.lineTo(pts[i][0], pts[i][1]);
  }
  ctx.closePath();
}

/**
 * Draw oblique cast shadow from a protruding outer window frame and windowsill.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} winRect
 * @param {object} [opts]
 * @param {'left'|'right'|'top'} [opts.lightSide='left'] Light direction (casts opposite)
 * @param {number} [opts.depth] Base projection depth in px (auto-scaled from winRect if omitted)
 * @param {number} [opts.sillOverhang] Horizontal overhang of sill past each jamb in px
 * @param {number} [opts.sillHeight] Vertical thickness of protruding windowsill in px
 * @param {number} [opts.sillDepthScale=1.55] Multiplier for sill depth vs. frame depth
 * @param {number} [opts.opacity=1] Global shadow opacity multiplier
 * @param {string|number[]} [opts.shadeColor] Optional hex or [r,g,b] cool shadow base
 * @param {number} [opts.dropRatio=1.18] Vertical drop ratio relative to horizontal shift
 */
export function drawWindowCastShadow(ctx, winRect, opts = {}) {
  if (!ctx || !winRect) return;

  const x = Number(winRect.x);
  const y = Number(winRect.y);
  const w = Number(winRect.w);
  const h = Number(winRect.h);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h) || w <= 0 || h <= 0) return;

  const isMobile = Boolean(opts.isMobile || opts.mobile || opts.device === 'mobile');
  const mainLw = isMobile ? 1.25 : 1.5;

  const lightSide = normalizeLightSide(opts.lightSide);
  const dirX = lightSide === 'right' ? -1 : lightSide === 'top' ? 0 : 1;
  const minDim = Math.min(w, h);

  const depth = Number.isFinite(opts.depth)
    ? Math.max(0.5, opts.depth)
    : clamp(Math.round(minDim * 0.16), 4, 18);

  const dropRatio = Number.isFinite(opts.dropRatio)
    ? clamp(opts.dropRatio, 0.35, 2.5)
    : 1.18;

  const opacity = Number.isFinite(opts.opacity)
    ? clamp(opts.opacity, 0, 1.6)
    : 1;

  const shadowRgb = parseRgb(opts.shadeColor, DEFAULT_SHADOW_RGB);
  const ambientRgb = parseRgb(opts.ambientColor, DEFAULT_AMBIENT_RGB);

  // Frame oblique cast vector (horizontal shift + vertical drop)
  const dx = dirX === 0 ? 0 : dirX * depth;
  const dy = dirX === 0 ? depth * 1.2 : depth * dropRatio;

  // Sill geometry (matches standard protruding masonry/timber windowsill below winRect)
  const sillOverhang = Number.isFinite(opts.sillOverhang)
    ? Math.max(0, opts.sillOverhang)
    : clamp(w * 0.085, 2, 12);
  const sillHeight = Number.isFinite(opts.sillHeight)
    ? Math.max(1, opts.sillHeight)
    : clamp(h * 0.072, 2.5, 9);
  const sillDepthScale = Number.isFinite(opts.sillDepthScale)
    ? clamp(opts.sillDepthScale, 1.0, 2.8)
    : 1.55;

  const sillX = x - sillOverhang;
  const sillW = w + sillOverhang * 2;
  const sillY = y + h;
  const sillBottom = sillY + sillHeight;

  const sDx = dx * sillDepthScale;
  const sDy = dy * sillDepthScale;

  ctx.save();

  // ---------------------------------------------------------------------------
  // 1. Subtle Ambient Occlusion Seam around top & lit side (flush, zero ears)
  // ---------------------------------------------------------------------------
  const aoPad = clamp(depth * 0.28, 1.2, 4.2);
  const topAoGrad = ctx.createLinearGradient(x, y - aoPad, x, y + 0.5);
  topAoGrad.addColorStop(0, rgba(ambientRgb, 0));
  topAoGrad.addColorStop(1, rgba(ambientRgb, 0.22 * opacity));
  ctx.fillStyle = topAoGrad;
  ctx.fillRect(x, y - aoPad, w, aoPad + 0.5);

  if (dirX !== 0) {
    const litEdgeX = dirX > 0 ? x : x + w;
    const litAoW = clamp(depth * 0.26, 1.0, 3.6);
    const litGrad = ctx.createLinearGradient(
      litEdgeX - dirX * litAoW,
      y,
      litEdgeX,
      y
    );
    litGrad.addColorStop(0, rgba(ambientRgb, 0));
    litGrad.addColorStop(1, rgba(ambientRgb, 0.22 * opacity));
    ctx.fillStyle = litGrad;
    if (dirX > 0) {
      ctx.fillRect(litEdgeX - litAoW, y, litAoW + 0.5, h);
    } else {
      ctx.fillRect(litEdgeX - 0.5, y, litAoW + 0.5, h);
    }
  }

  // ---------------------------------------------------------------------------
  // 2. Outer Window Frame Cast Shadow — Smooth 6-Layer Vector Penumbra
  //    Each layer tapers cleanly to alpha 0 before its geometric boundary so
  //    there are zero hard banding steps even at 4x magnification.
  // ---------------------------------------------------------------------------
  const penumbraSteps = [
    { scale: 1.56, alpha: 0.055 },
    { scale: 1.38, alpha: 0.075 },
    { scale: 1.22, alpha: 0.095 },
    { scale: 1.06, alpha: 0.120 },
    { scale: 0.90, alpha: 0.145 },
    { scale: 0.72, alpha: 0.175 },
  ];

  for (let i = 0; i < penumbraSteps.length; i += 1) {
    const layer = penumbraSteps[i];
    const ldx = dx * layer.scale;
    const ldy = dy * layer.scale;
    const a = layer.alpha * opacity;

    if (dirX > 0) {
      // Right jamb oblique shadow band fading fully to 0 at its outer edge
      const poly = [
        [x + w, y],
        [x + w + ldx, y + ldy * 0.68],
        [x + w + ldx, y + h + ldy * 0.25],
        [x + w, y + h],
      ];
      const g = ctx.createLinearGradient(x + w, y, x + w + ldx, y);
      g.addColorStop(0, rgba(shadowRgb, a * 1.15));
      g.addColorStop(0.45, rgba(shadowRgb, a * 0.68));
      g.addColorStop(0.82, rgba(shadowRgb, a * 0.20));
      g.addColorStop(1, rgba(shadowRgb, 0));
      tracePoly(ctx, poly);
      ctx.fillStyle = g;
      ctx.fill();

      // Clean bottom-rail vertical fade under the frame
      const bPoly = [
        [x, y + h],
        [x + w, y + h],
        [x + w + ldx * 0.85, y + h + ldy * 0.55],
        [x + ldx * 0.25, y + h + ldy * 0.55],
      ];
      const bg = ctx.createLinearGradient(x, y + h, x, y + h + ldy * 0.55);
      bg.addColorStop(0, rgba(shadowRgb, a * 1.05));
      bg.addColorStop(0.55, rgba(shadowRgb, a * 0.45));
      bg.addColorStop(1, rgba(shadowRgb, 0));
      tracePoly(ctx, bPoly);
      ctx.fillStyle = bg;
      ctx.fill();
    } else if (dirX < 0) {
      // Mirrored left jamb oblique shadow band
      const poly = [
        [x, y],
        [x + ldx, y + ldy * 0.68],
        [x + ldx, y + h + ldy * 0.25],
        [x, y + h],
      ];
      const g = ctx.createLinearGradient(x, y, x + ldx, y);
      g.addColorStop(0, rgba(shadowRgb, a * 1.15));
      g.addColorStop(0.45, rgba(shadowRgb, a * 0.68));
      g.addColorStop(0.82, rgba(shadowRgb, a * 0.20));
      g.addColorStop(1, rgba(shadowRgb, 0));
      tracePoly(ctx, poly);
      ctx.fillStyle = g;
      ctx.fill();

      const bPoly = [
        [x, y + h],
        [x + w, y + h],
        [x + w + ldx * 0.25, y + h + ldy * 0.55],
        [x + ldx * 0.85, y + h + ldy * 0.55],
      ];
      const bg = ctx.createLinearGradient(x, y + h, x, y + h + ldy * 0.55);
      bg.addColorStop(0, rgba(shadowRgb, a * 1.05));
      bg.addColorStop(0.55, rgba(shadowRgb, a * 0.45));
      bg.addColorStop(1, rgba(shadowRgb, 0));
      tracePoly(ctx, bPoly);
      ctx.fillStyle = bg;
      ctx.fill();
    } else {
      // Overhead light: symmetric soft drop below frame
      const dropH = ldy * 0.68;
      const spreadX = depth * 0.14 * layer.scale;
      const poly = [
        [x, y + h],
        [x + w, y + h],
        [x + w + spreadX, y + h + dropH],
        [x - spreadX, y + h + dropH],
      ];
      const bg = ctx.createLinearGradient(x, y + h, x, y + h + dropH);
      bg.addColorStop(0, rgba(shadowRgb, a * 1.15));
      bg.addColorStop(0.5, rgba(shadowRgb, a * 0.52));
      bg.addColorStop(1, rgba(shadowRgb, 0));
      tracePoly(ctx, poly);
      ctx.fillStyle = bg;
      ctx.fill();
    }
  }

  // ---------------------------------------------------------------------------
  // 3. Outer Frame Crisp Hard-Edge Contact Shadow (Umbra)
  //    Clean architectural seam directly behind the recessed frame lip.
  // ---------------------------------------------------------------------------
  const umbraThick = clamp(depth * 0.34, 1.6, 4.6);
  const umbraDrop = umbraThick * dropRatio;

  if (dirX > 0) {
    const rightUmbra = [
      [x + w, y + 0.1],
      [x + w + umbraThick, y + umbraDrop * 0.72],
      [x + w + umbraThick, y + h + umbraDrop * 0.2],
      [x + w, y + h],
    ];
    const ug = ctx.createLinearGradient(x + w, y, x + w + umbraThick, y);
    ug.addColorStop(0, rgba(shadowRgb, 0.56 * opacity));
    ug.addColorStop(0.68, rgba(shadowRgb, 0.34 * opacity));
    ug.addColorStop(1, rgba(shadowRgb, 0.06 * opacity));
    tracePoly(ctx, rightUmbra);
    ctx.fillStyle = ug;
    ctx.fill();

    // Tight 1px crisp seam line grounding the shadow-side frame edge
    ctx.strokeStyle = rgba(shadowRgb, 0.64 * opacity);
    ctx.lineWidth = mainLw;
    ctx.beginPath();
    ctx.moveTo(x + w + 0.35, y + 0.15);
    ctx.lineTo(x + w + 0.35, y + h + 0.3);
    ctx.stroke();
  } else if (dirX < 0) {
    const leftUmbra = [
      [x, y + 0.1],
      [x - umbraThick, y + umbraDrop * 0.72],
      [x - umbraThick, y + h + umbraDrop * 0.2],
      [x, y + h],
    ];
    const ug = ctx.createLinearGradient(x, y, x - umbraThick, y);
    ug.addColorStop(0, rgba(shadowRgb, 0.56 * opacity));
    ug.addColorStop(0.68, rgba(shadowRgb, 0.34 * opacity));
    ug.addColorStop(1, rgba(shadowRgb, 0.06 * opacity));
    tracePoly(ctx, leftUmbra);
    ctx.fillStyle = ug;
    ctx.fill();

    ctx.strokeStyle = rgba(shadowRgb, 0.64 * opacity);
    ctx.lineWidth = mainLw;
    ctx.beginPath();
    ctx.moveTo(x - 0.35, y + 0.15);
    ctx.lineTo(x - 0.35, y + h + 0.3);
    ctx.stroke();
  }

  // ---------------------------------------------------------------------------
  // 4. Protruding Windowsill Cast Shadow — Smooth 6-Layer Oblique Skirt
  //    Fades smoothly along the perpendicular drop vector to alpha 0 before
  //    the far edge so zero jagged bands appear.
  // ---------------------------------------------------------------------------
  const sillSteps = [
    { scale: 1.50, alpha: 0.055 },
    { scale: 1.32, alpha: 0.075 },
    { scale: 1.15, alpha: 0.095 },
    { scale: 0.98, alpha: 0.120 },
    { scale: 0.80, alpha: 0.145 },
    { scale: 0.62, alpha: 0.175 },
  ];

  const topRightX = sillX + sillW;
  for (let i = 0; i < sillSteps.length; i += 1) {
    const layer = sillSteps[i];
    const lsDx = sDx * layer.scale;
    const lsDy = sDy * layer.scale;
    const a = layer.alpha * opacity;

    const sillPoly =
      dirX > 0
        ? [
            [sillX, sillBottom],
            [topRightX, sillY + 0.2],
            [topRightX + lsDx, sillY + lsDy * 0.52],
            [topRightX + lsDx, sillBottom + lsDy],
            [sillX + lsDx * 0.52, sillBottom + lsDy],
          ]
        : dirX < 0
          ? [
              [topRightX, sillBottom],
              [sillX, sillY + 0.2],
              [sillX + lsDx, sillY + lsDy * 0.52],
              [sillX + lsDx, sillBottom + lsDy],
              [topRightX + lsDx * 0.52, sillBottom + lsDy],
            ]
          : [
              [sillX, sillBottom],
              [topRightX, sillBottom],
              [topRightX + depth * 0.16 * layer.scale, sillBottom + lsDy],
              [sillX - depth * 0.16 * layer.scale, sillBottom + lsDy],
            ];

    // Gradient runs strictly down-and-outward to 0 at the furthest tip
    const sg = ctx.createLinearGradient(
      sillX + sillW * 0.5,
      sillBottom,
      sillX + sillW * 0.5 + lsDx * 0.28,
      sillBottom + lsDy
    );
    sg.addColorStop(0, rgba(shadowRgb, a * 1.18));
    sg.addColorStop(0.38, rgba(shadowRgb, a * 0.72));
    sg.addColorStop(0.75, rgba(shadowRgb, a * 0.22));
    sg.addColorStop(1, rgba(shadowRgb, 0));

    tracePoly(ctx, sillPoly);
    ctx.fillStyle = sg;
    ctx.fill();
  }

  // Crisp hard-edge underside contact shadow directly under the protruding sill
  const sillUmbraH = clamp(sillHeight * 0.70 + depth * 0.22, 2.2, 8.0);
  const sillUmbraShift = dirX * clamp(depth * 0.36, 1.4, 5.5);
  const sillHardPoly = [
    [sillX, sillBottom],
    [sillX + sillW, sillBottom],
    [sillX + sillW + Math.max(0, sillUmbraShift), sillBottom + sillUmbraH],
    [sillX + Math.min(0, sillUmbraShift), sillBottom + sillUmbraH],
  ];
  const hug = ctx.createLinearGradient(
    sillX,
    sillBottom,
    sillX,
    sillBottom + sillUmbraH
  );
  hug.addColorStop(0, rgba(shadowRgb, 0.68 * opacity));
  hug.addColorStop(0.52, rgba(shadowRgb, 0.38 * opacity));
  hug.addColorStop(1, rgba(shadowRgb, 0));
  tracePoly(ctx, sillHardPoly);
  ctx.fillStyle = hug;
  ctx.fill();

  // Sharp underside crease line grounding the protruding windowsill lip
  ctx.strokeStyle = rgba(shadowRgb, 0.74 * opacity);
  ctx.lineWidth = mainLw;
  ctx.beginPath();
  ctx.moveTo(sillX + 0.2, sillBottom + 0.35);
  ctx.lineTo(sillX + sillW - 0.2, sillBottom + 0.35);
  ctx.stroke();

  // Smooth end-ear return shadow on the shadow-facing side of the sill block
  if (dirX !== 0) {
    const earX = dirX > 0 ? sillX + sillW : sillX;
    const earReach = dirX * clamp(depth * 0.62, 2.2, 9.5);
    const earDrop = clamp(sillHeight * 0.92, 2.2, 8.0);
    const earPoly = [
      [earX, sillY + 0.2],
      [earX + earReach, sillY + earDrop * 0.58],
      [earX + earReach, sillBottom + earDrop * 0.85],
      [earX, sillBottom + 0.2],
    ];
    const eg = ctx.createLinearGradient(earX, sillY, earX + earReach, sillY);
    eg.addColorStop(0, rgba(shadowRgb, 0.62 * opacity));
    eg.addColorStop(0.55, rgba(shadowRgb, 0.32 * opacity));
    eg.addColorStop(1, rgba(shadowRgb, 0));
    tracePoly(ctx, earPoly);
    ctx.fillStyle = eg;
    ctx.fill();
  }

  ctx.restore();
}
