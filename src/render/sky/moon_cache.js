/**
 * src/render/sky/moon_cache.js — R2-BG-03
 * Pre-bakes a single 256×256 offscreen sprite containing:
 *   - soft multi-stop ice + amber outer glow (no banding, zero shadowBlur)
 *   - crisp lit crescent moon with subtle warm-gold inner rim
 *   - TRUE transparent destination-out cutout so stars & aurora shine through
 * Hot path strictly issues 1 drawImage() call per frame.
 */

import { clamp } from '../../core.js';

export const MOON_SPRITE_SIZE = 256;
export const MOON_DISC_RADIUS = 28;
export const MOON_CLEAR_RADIUS = 56;

let cachedMoonCanvas = null;

function defaultCreateCanvas(w, h) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/**
 * Reset the cached moon sprite (useful for deterministic unit tests).
 */
export function resetMoonSpriteCache() {
  cachedMoonCanvas = null;
}

/**
 * Build or return the cached 256×256 transparent crescent moon + dual halo sprite.
 */
export function getMoonSpriteCanvas(createCanvasFn = defaultCreateCanvas) {
  if (cachedMoonCanvas) return cachedMoonCanvas;
  const c = createCanvasFn(MOON_SPRITE_SIZE, MOON_SPRITE_SIZE);
  if (!c || typeof c.getContext !== 'function') return null;
  const mctx = c.getContext('2d');
  if (!mctx) return null;

  const half = MOON_SPRITE_SIZE * 0.5;

  // 1. Soft outer ice-blue atmospheric halo (multi-stop to avoid banding)
  if (typeof mctx.createRadialGradient === 'function') {
    const iceGlow = mctx.createRadialGradient(half, half, MOON_DISC_RADIUS * 0.6, half, half, half - 4);
    iceGlow.addColorStop(0.0, 'rgba(206, 232, 255, 0.28)');
    iceGlow.addColorStop(0.28, 'rgba(182, 214, 248, 0.16)');
    iceGlow.addColorStop(0.58, 'rgba(148, 188, 232, 0.06)');
    iceGlow.addColorStop(0.84, 'rgba(120, 160, 210, 0.015)');
    iceGlow.addColorStop(1.0, 'rgba(120, 160, 210, 0)');
    mctx.fillStyle = iceGlow;
    mctx.fillRect(0, 0, MOON_SPRITE_SIZE, MOON_SPRITE_SIZE);

    // 2. Warm amber inner halo hugging the crescent body
    const amberGlow = mctx.createRadialGradient(half, half, MOON_DISC_RADIUS * 0.35, half, half, 92);
    amberGlow.addColorStop(0.0, 'rgba(255, 242, 198, 0.42)');
    amberGlow.addColorStop(0.32, 'rgba(255, 224, 152, 0.22)');
    amberGlow.addColorStop(0.65, 'rgba(255, 206, 130, 0.07)');
    amberGlow.addColorStop(1.0, 'rgba(255, 206, 130, 0)');
    mctx.fillStyle = amberGlow;
    mctx.fillRect(0, 0, MOON_SPRITE_SIZE, MOON_SPRITE_SIZE);
  }

  // 3. Crisp lit disc
  mctx.fillStyle = '#FFF4CC';
  mctx.beginPath();
  mctx.arc(half, half, MOON_DISC_RADIUS, 0, Math.PI * 2);
  mctx.fill();

  // Subtle warm-gold inner rim along the lit side
  mctx.save();
  mctx.strokeStyle = 'rgba(255, 226, 156, 0.55)';
  mctx.lineWidth = 2.0;
  mctx.beginPath();
  mctx.arc(half, half, MOON_DISC_RADIUS - 0.8, 0, Math.PI * 2);
  mctx.stroke();
  mctx.restore();

  // 4. TRUE transparent crescent cutout via destination-out
  mctx.globalCompositeOperation = 'destination-out';
  mctx.beginPath();
  mctx.arc(half + 12, half - 8, 24, 0, Math.PI * 2);
  mctx.fill();
  mctx.globalCompositeOperation = 'source-over';

  cachedMoonCanvas = c;
  return cachedMoonCanvas;
}

/**
 * Compute safe moon anchor coordinates that clear the top-right mute/pause HUD buttons
 * on both portrait (390×844) and landscape (1280×720) viewports.
 */
export function computeMoonAnchor(viewport) {
  const vp = viewport || {};
  const viewW = Math.max(1, Number.isFinite(vp.viewW) ? vp.viewW : 1280);
  const worldTopY = Number.isFinite(vp.worldTopY) ? vp.worldTopY : 0;
  const isPortrait = vp.mode === 'portrait' || viewW < 600;

  // Keep right margin clear of top-right mute/pause controls (~112px portrait, ~120px landscape)
  const safeRightMargin = isPortrait ? 112 : 120;
  const rawX = viewW * (isPortrait ? 0.72 : 0.81);
  const x = clamp(rawX, MOON_DISC_RADIUS + 28, Math.max(MOON_DISC_RADIUS + 28, viewW - safeRightMargin));

  // Keep below top HUD bar so the moon disc never clips behind top buttons
  const safeTopY = worldTopY + (isPortrait ? 126 : 104);
  const rawY = worldTopY + (isPortrait ? 132 : 108);
  const y = Math.max(safeTopY, rawY);

  const drawSize = isPortrait ? 208 : MOON_SPRITE_SIZE;
  const halfDraw = drawSize * 0.5;
  return {
    x,
    y,
    drawSize,
    drawX: x - halfDraw,
    drawY: y - halfDraw,
    radius: MOON_DISC_RADIUS * (drawSize / MOON_SPRITE_SIZE),
    clearRadius: MOON_CLEAR_RADIUS * (drawSize / MOON_SPRITE_SIZE),
    safeTopY,
    safeRightMargin,
  };
}

/**
 * Draw the cached crescent moon sprite in strictly ONE drawImage() call.
 */
export function drawMoonSprite(ctx, viewport, options = null) {
  if (!ctx || typeof ctx.drawImage !== 'function') return null;
  const sprite = getMoonSpriteCanvas(options && options.createCanvasFn ? options.createCanvasFn : defaultCreateCanvas);
  if (!sprite) return null;

  const anchor = (options && options.anchor) ? options.anchor : computeMoonAnchor(viewport);
  const dawnP = options && Number.isFinite(options.dawnProgress) ? clamp(options.dawnProgress, 0, 1) : 0;
  const alpha = clamp(1 - dawnP * 0.35, 0.45, 1);

  if (alpha < 0.999) {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.drawImage(sprite, anchor.drawX, anchor.drawY, anchor.drawSize, anchor.drawSize);
    ctx.restore();
  } else {
    ctx.drawImage(sprite, anchor.drawX, anchor.drawY, anchor.drawSize, anchor.drawSize);
  }
  return anchor;
}
