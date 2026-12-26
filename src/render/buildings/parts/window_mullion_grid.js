/**
 * HB-21: Window Internal Cross / Multi-Pane Mullion Grid
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 *
 * Strictly draws ONLY internal vertical/horizontal mullions inside the given
 * anchor rect. No outer window frame, no glass pane backing, and zero Canvas
 * shadow-blur usage.
 */

const MULLION_PALETTES = Object.freeze({
  timber: Object.freeze({
    bodyLit: '#543c2c',
    bodyMid: '#3a281d',
    bodyDark: '#231710',
    shadowEdge: 'rgba(11, 7, 5, 0.78)',
    contactShade: 'rgba(10, 6, 4, 0.34)',
    ridgeLit: 'rgba(226, 212, 188, 0.62)',
    ridgeCore: 'rgba(255, 244, 224, 0.38)',
    warmBounce: 'rgba(255, 196, 120, 0.16)',
    jointShade: 'rgba(12, 7, 4, 0.42)',
    jointLit: 'rgba(238, 226, 204, 0.42)',
  }),
  warmOak: Object.freeze({
    bodyLit: '#6a4a33',
    bodyMid: '#4c3422',
    bodyDark: '#2e1e13',
    shadowEdge: 'rgba(15, 9, 5, 0.76)',
    contactShade: 'rgba(12, 7, 4, 0.32)',
    ridgeLit: 'rgba(238, 218, 184, 0.64)',
    ridgeCore: 'rgba(255, 244, 214, 0.40)',
    warmBounce: 'rgba(255, 200, 124, 0.20)',
    jointShade: 'rgba(14, 8, 4, 0.40)',
    jointLit: 'rgba(246, 228, 196, 0.44)',
  }),
  slate: Object.freeze({
    bodyLit: '#4b5668',
    bodyMid: '#333b48',
    bodyDark: '#1f252f',
    shadowEdge: 'rgba(8, 11, 16, 0.80)',
    contactShade: 'rgba(6, 9, 14, 0.34)',
    ridgeLit: 'rgba(208, 222, 240, 0.62)',
    ridgeCore: 'rgba(236, 244, 255, 0.36)',
    warmBounce: 'rgba(255, 194, 120, 0.12)',
    jointShade: 'rgba(8, 10, 15, 0.44)',
    jointLit: 'rgba(220, 232, 248, 0.40)',
  }),
  cream: Object.freeze({
    bodyLit: '#ddd0ba',
    bodyMid: '#b9aa92',
    bodyDark: '#877863',
    shadowEdge: 'rgba(42, 33, 24, 0.72)',
    contactShade: 'rgba(24, 18, 12, 0.28)',
    ridgeLit: 'rgba(255, 251, 242, 0.78)',
    ridgeCore: 'rgba(255, 255, 250, 0.52)',
    warmBounce: 'rgba(255, 210, 140, 0.20)',
    jointShade: 'rgba(48, 38, 28, 0.34)',
    jointLit: 'rgba(255, 252, 244, 0.56)',
  }),
});

const MIN_BAR_WIDTH = 1.5;

function clamp(value, min, max, fallback) {
  if (!Number.isFinite(value)) return fallback;
  if (value < min) return min;
  if (value > max) return max;
  return value;
}

function resolvePalette(opts) {
  const base =
    (typeof opts.tone === 'string' && MULLION_PALETTES[opts.tone]) ||
    MULLION_PALETTES.timber;
  return {
    bodyLit: opts.bodyLit || opts.highlightBody || base.bodyLit,
    bodyMid: opts.bodyMid || opts.color || base.bodyMid,
    bodyDark: opts.bodyDark || base.bodyDark,
    shadowEdge: opts.shadowColor || base.shadowEdge,
    contactShade: opts.contactShade || base.contactShade,
    ridgeLit: opts.highlightColor || base.ridgeLit,
    ridgeCore: opts.ridgeCore || base.ridgeCore,
    warmBounce: opts.warmBounceColor || base.warmBounce,
    jointShade: base.jointShade,
    jointLit: base.jointLit,
  };
}

function computeBarThickness(span, requested, ratio, maxRatio) {
  const autoWidth = clamp(span * ratio, MIN_BAR_WIDTH, Math.max(MIN_BAR_WIDTH, span * maxRatio), MIN_BAR_WIDTH);
  if (!Number.isFinite(requested)) return autoWidth;
  return Math.max(MIN_BAR_WIDTH, requested);
}

/**
 * Draw ONLY internal cross / multi-pane window mullions.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} anchor
 * @param {object} [opts]
 * @param {number} [opts.cols=2] Number of horizontal pane columns (>= 2 draws cols-1 vertical bars).
 * @param {number} [opts.rows=2] Number of vertical pane rows (>= 2 draws rows-1 horizontal bars).
 * @param {number} [opts.barWidth] Optional explicit bar thickness (always clamped >= 1.5px).
 * @param {number} [opts.mullionWidth] Alias for barWidth.
 * @param {number} [opts.vWidth] Optional explicit vertical bar width (clamped >= 1.5px).
 * @param {number} [opts.hWidth] Optional explicit horizontal bar height (clamped >= 1.5px).
 * @param {string} [opts.tone='timber'] Palette preset: 'timber' | 'warmOak' | 'slate' | 'cream'.
 * @param {string} [opts.color] Optional body midtone override.
 * @param {string} [opts.shadowColor] Optional backlit edge override.
 * @param {string} [opts.highlightColor] Optional lit ridge override.
 * @param {boolean} [opts.warmBounce=true] Subtle warm interior bounce along bottom edge of horizontals.
 * @param {number} [opts.opacity=1] Overall alpha multiplier in [0, 1].
 * @param {number} [opts.inset=0] Optional inner clip inset in px.
 */
export function drawWindowMullionGrid(ctx, anchor, opts = {}) {
  if (!ctx || !anchor) return;

  const rawX = Number(anchor.x);
  const rawY = Number(anchor.y);
  const rawW = Number(anchor.w);
  const rawH = Number(anchor.h);
  if (
    !Number.isFinite(rawX) ||
    !Number.isFinite(rawY) ||
    !Number.isFinite(rawW) ||
    !Number.isFinite(rawH) ||
    rawW <= 0 ||
    rawH <= 0
  ) {
    return;
  }

  const inset = clamp(opts.inset, 0, Math.min(rawW, rawH) * 0.25, 0);
  const x = rawX + inset;
  const y = rawY + inset;
  const w = rawW - inset * 2;
  const h = rawH - inset * 2;
  if (w <= 0 || h <= 0) return;

  const cols = Math.max(1, Math.floor(Number.isFinite(opts.cols) ? opts.cols : 2));
  const rows = Math.max(1, Math.floor(Number.isFinite(opts.rows) ? opts.rows : 2));
  if (cols <= 1 && rows <= 1) return;

  const requestedBase = Number.isFinite(opts.barWidth)
    ? opts.barWidth
    : opts.mullionWidth;
  const minDim = Math.min(w, h);
  const baseWidth = computeBarThickness(minDim, requestedBase, 0.088, 0.16);

  const vW = Number.isFinite(opts.vWidth)
    ? Math.max(MIN_BAR_WIDTH, opts.vWidth)
    : baseWidth;
  const hH = Number.isFinite(opts.hWidth)
    ? Math.max(MIN_BAR_WIDTH, opts.hWidth)
    : baseWidth;

  const palette = resolvePalette(opts);
  const opacity = clamp(opts.opacity, 0, 1, 1);
  if (opacity <= 0) return;
  const enableWarmBounce = opts.warmBounce !== false;

  const vPositions = [];
  for (let i = 1; i < cols; i += 1) {
    vPositions.push(x + (w * i) / cols);
  }
  const hPositions = [];
  for (let j = 1; j < rows; j += 1) {
    hPositions.push(y + (h * j) / rows);
  }

  const vDarkEdge = clamp(vW * 0.25, 0.55, Math.min(1.8, vW * 0.36), 0.7);
  const vLitRidge = clamp(vW * 0.20, 0.48, Math.min(1.4, vW * 0.28), 0.55);
  const hDarkEdge = clamp(hH * 0.25, 0.55, Math.min(1.8, hH * 0.36), 0.7);
  const hLitRidge = clamp(hH * 0.20, 0.48, Math.min(1.4, hH * 0.28), 0.55);

  const shadowOffset = clamp(baseWidth * 0.28, 0.65, 1.6, 0.8);

  ctx.save();
  try {
    if (opacity < 1) {
      ctx.globalAlpha *= opacity;
    }

    // Clip strictly to the opening interior so internal bars never bleed outside.
    // This clip path is never stroked or filled as an outer frame.
    ctx.beginPath();
    ctx.rect(x, y, w, h);
    ctx.clip();

    // 1. Directional contact shadow offset away from top-left key light (no blur).
    ctx.fillStyle = palette.contactShade;
    for (let i = 0; i < vPositions.length; i += 1) {
      const left = vPositions[i] - vW * 0.5;
      ctx.fillRect(left + shadowOffset, y, vW, h);
    }
    for (let j = 0; j < hPositions.length; j += 1) {
      const top = hPositions[j] - hH * 0.5;
      ctx.fillRect(x, top + shadowOffset, w, hH);
    }

    // 2. Vertical internal mullion bars (body + backlit dark edge + lit ridge).
    for (let i = 0; i < vPositions.length; i += 1) {
      const left = vPositions[i] - vW * 0.5;

      const grad = ctx.createLinearGradient(left, y, left + vW, y);
      grad.addColorStop(0, palette.bodyLit);
      grad.addColorStop(0.45, palette.bodyMid);
      grad.addColorStop(1, palette.bodyDark);
      ctx.fillStyle = grad;
      ctx.fillRect(left, y, vW, h);

      // Backlit dark right edge.
      ctx.fillStyle = palette.shadowEdge;
      ctx.fillRect(left + vW - vDarkEdge, y, vDarkEdge, h);

      // Lit crisp left ridge.
      ctx.fillStyle = palette.ridgeLit;
      ctx.fillRect(left, y, vLitRidge, h);

      if (vW >= 2.4) {
        ctx.fillStyle = palette.ridgeCore;
        ctx.fillRect(left + vLitRidge * 0.12, y, Math.max(0.35, vLitRidge * 0.42), h);
      }
    }

    // 3. Horizontal internal transom bars (layered cleanly across verticals).
    for (let j = 0; j < hPositions.length; j += 1) {
      const top = hPositions[j] - hH * 0.5;

      const grad = ctx.createLinearGradient(x, top, x, top + hH);
      grad.addColorStop(0, palette.bodyLit);
      grad.addColorStop(0.46, palette.bodyMid);
      grad.addColorStop(1, palette.bodyDark);
      ctx.fillStyle = grad;
      ctx.fillRect(x, top, w, hH);

      // Backlit dark bottom edge.
      ctx.fillStyle = palette.shadowEdge;
      ctx.fillRect(x, top + hH - hDarkEdge, w, hDarkEdge);

      // Subtle warm bounce just above the bottom edge.
      if (enableWarmBounce && hH >= 2.0) {
        const bounceH = Math.max(0.35, hH * 0.16);
        ctx.fillStyle = palette.warmBounce;
        ctx.fillRect(x, top + hH - hDarkEdge - bounceH, w, bounceH);
      }

      // Lit crisp top ridge.
      ctx.fillStyle = palette.ridgeLit;
      ctx.fillRect(x, top, w, hLitRidge);

      if (hH >= 2.4) {
        ctx.fillStyle = palette.ridgeCore;
        ctx.fillRect(x, top + hLitRidge * 0.12, w, Math.max(0.35, hLitRidge * 0.42));
      }
    }

    // 4. Mortise / cross-joint chamfer accents at every bar intersection.
    for (let i = 0; i < vPositions.length; i += 1) {
      const cx = vPositions[i];
      const left = cx - vW * 0.5;

      for (let j = 0; j < hPositions.length; j += 1) {
        const cy = hPositions[j];
        const top = cy - hH * 0.5;

        // Vertical lit ridge continuity into top half of the crossing bar.
        ctx.fillStyle = palette.jointLit;
        ctx.fillRect(left, top, Math.max(0.45, vLitRidge), Math.max(0.45, hLitRidge * 1.15));

        // Subtle recessed diagonal / corner occlusion on bottom-right quadrant.
        ctx.fillStyle = palette.jointShade;
        ctx.fillRect(
          left + vW - vDarkEdge,
          top + hH - hDarkEdge,
          vDarkEdge,
          hDarkEdge,
        );

        // Micro specular pin on upper-left intersection edge.
        if (vW >= 2.0 && hH >= 2.0) {
          ctx.fillStyle = palette.ridgeCore;
          ctx.fillRect(left, top, Math.min(vW * 0.55, 2.0), Math.max(0.45, hLitRidge * 0.65));
        }
      }
    }
  } finally {
    ctx.restore();
  }
}
