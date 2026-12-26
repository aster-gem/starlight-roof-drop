/**
 * src/render/sky/pine_layers.js — R2-BG-06
 * Pre-baked atlas of 3 layered pine silhouette sprites × 2 depth palettes (far / near)
 * with organic tiered boughs and soft snow caps.
 * Hot path strictly blits via drawImage() — zero per-tree beginPath()/fill(), zero shadowBlur.
 */

export const PINE_VARIANT_COUNT = 3;
export const PINE_CELL_W = 84;
export const PINE_CELL_H = 112;
export const PINE_ATLAS_W = PINE_CELL_W * PINE_VARIANT_COUNT;
export const PINE_ATLAS_H = PINE_CELL_H * 2; // row 0: far layer, row 1: near layer

export const PINE_LAYER_CONFIG = Object.freeze({
  far: Object.freeze({
    row: 0,
    parallax: 0.18,
    baseY: 632,
    spacing: 64,
    scale: 0.78,
    bodyColor: '#102B35',
    snowColor: 'rgba(218, 236, 248, 0.24)',
    alpha: 0.92,
  }),
  near: Object.freeze({
    row: 1,
    parallax: 0.32,
    baseY: 650,
    spacing: 52,
    scale: 0.68,
    bodyColor: '#15383E',
    snowColor: 'rgba(232, 244, 252, 0.34)',
    alpha: 0.98,
  }),
});

/** 3 distinct pine silhouettes with different height/width proportions and bough tiers. */
const PINE_SHAPES = Object.freeze([
  // 0: Tall narrow alpine spruce
  Object.freeze({
    trunkW: 8,
    tiers: Object.freeze([
      Object.freeze({ top: 10, bottom: 38, halfW: 16 }),
      Object.freeze({ top: 28, bottom: 62, halfW: 24 }),
      Object.freeze({ top: 48, bottom: 86, halfW: 30 }),
      Object.freeze({ top: 70, bottom: 104, halfW: 34 }),
    ]),
  }),
  // 1: Medium balanced cedar
  Object.freeze({
    trunkW: 10,
    tiers: Object.freeze([
      Object.freeze({ top: 20, bottom: 48, halfW: 19 }),
      Object.freeze({ top: 40, bottom: 72, halfW: 28 }),
      Object.freeze({ top: 62, bottom: 104, halfW: 36 }),
    ]),
  }),
  // 2: Wide cozy snow-heavy pine
  Object.freeze({
    trunkW: 10,
    tiers: Object.freeze([
      Object.freeze({ top: 30, bottom: 58, halfW: 22 }),
      Object.freeze({ top: 48, bottom: 80, halfW: 32 }),
      Object.freeze({ top: 66, bottom: 104, halfW: 39 }),
    ]),
  }),
]);

let cachedPineAtlas = null;

function defaultCreateCanvas(w, h) {
  if (typeof document === 'undefined' || !document.createElement) return null;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

/** Reset cached pine atlas (useful for deterministic unit tests). */
export function resetPineAtlasCache() {
  cachedPineAtlas = null;
}

function drawPineVariant(ctx, originX, originY, shape, bodyColor, snowColor) {
  const cx = originX + PINE_CELL_W * 0.5;

  // Trunk base grounded flush to cell bottom
  ctx.fillStyle = bodyColor;
  ctx.fillRect(cx - shape.trunkW * 0.5, originY + 94, shape.trunkW, 18);

  // Layered organic bough tiers (slightly scalloped edges via curved underside)
  for (let i = 0; i < shape.tiers.length; i++) {
    const tier = shape.tiers[i];
    const ty = originY + tier.top;
    const by = originY + tier.bottom;
    const hw = tier.halfW;

    ctx.fillStyle = bodyColor;
    ctx.beginPath();
    ctx.moveTo(cx, ty);
    ctx.quadraticCurveTo(cx + hw * 0.58, ty + (by - ty) * 0.42, cx + hw, by);
    ctx.quadraticCurveTo(cx + hw * 0.35, by - 4, cx, by - 1);
    ctx.quadraticCurveTo(cx - hw * 0.35, by - 4, cx - hw, by);
    ctx.quadraticCurveTo(cx - hw * 0.58, ty + (by - ty) * 0.42, cx, ty);
    ctx.closePath();
    ctx.fill();

    // Soft snow cap resting on the upper crown of each tier
    if (snowColor) {
      const capBottom = ty + (by - ty) * 0.42;
      const capHW = hw * 0.56;
      ctx.fillStyle = snowColor;
      ctx.beginPath();
      ctx.moveTo(cx, ty);
      ctx.quadraticCurveTo(cx + capHW * 0.6, ty + (capBottom - ty) * 0.5, cx + capHW, capBottom);
      ctx.quadraticCurveTo(cx, capBottom - 4.5, cx - capHW, capBottom);
      ctx.quadraticCurveTo(cx - capHW * 0.6, ty + (capBottom - ty) * 0.5, cx, ty);
      ctx.closePath();
      ctx.fill();
    }
  }
}

/**
 * Build or return the cached 252×224 pine silhouette atlas canvas.
 */
export function getPineAtlasCanvas(createCanvasFn = defaultCreateCanvas) {
  if (cachedPineAtlas) return cachedPineAtlas;
  const c = createCanvasFn(PINE_ATLAS_W, PINE_ATLAS_H);
  if (!c || typeof c.getContext !== 'function') return null;
  const pctx = c.getContext('2d');
  if (!pctx) return null;

  for (let v = 0; v < PINE_VARIANT_COUNT; v++) {
    const shape = PINE_SHAPES[v];
    drawPineVariant(pctx, v * PINE_CELL_W, 0, shape, PINE_LAYER_CONFIG.far.bodyColor, PINE_LAYER_CONFIG.far.snowColor);
    drawPineVariant(pctx, v * PINE_CELL_W, PINE_CELL_H, shape, PINE_LAYER_CONFIG.near.bodyColor, PINE_LAYER_CONFIG.near.snowColor);
  }

  cachedPineAtlas = c;
  return cachedPineAtlas;
}

/** Deterministic integer hash for variant & subtle height variation without Math.random(). */
function treeHash(idx) {
  let n = (idx * 374761393) | 0;
  n = ((n ^ (n >> 13)) * 1274126177) | 0;
  return ((n ^ (n >> 16)) >>> 0);
}

function drawPineRow(ctx, atlas, scrollX, viewW, cfg) {
  const spacing = cfg.spacing;
  const offset = -((scrollX % spacing) + spacing) % spacing;
  const sy = cfg.row * PINE_CELL_H;

  ctx.save();
  ctx.globalAlpha = cfg.alpha;
  for (let x = offset - spacing; x < viewW + spacing * 2; x += spacing) {
    const idx = Math.floor((x + scrollX) / spacing);
    const h = treeHash(idx + cfg.row * 97);
    const variant = h % PINE_VARIANT_COUNT;
    const hScale = cfg.scale * (0.82 + ((h >>> 4) % 100) / 300); // 0.82..1.15
    const jitterX = (((h >>> 12) % 21) - 10) * 0.9;
    const dw = PINE_CELL_W * hScale;
    const dh = PINE_CELL_H * hScale;
    const dx = x + jitterX - dw * 0.5;
    const dy = cfg.baseY - dh + 18 * hScale; // sink trunk cleanly into snow horizon

    ctx.drawImage(
      atlas,
      variant * PINE_CELL_W,
      sy,
      PINE_CELL_W,
      PINE_CELL_H,
      dx,
      dy,
      dw,
      dh
    );
  }
  ctx.restore();
}

/**
 * Draw both far and near snowy pine layers using cached atlas drawImage() blits.
 * Zero shadowBlur, zero per-tree path construction, zero per-frame object allocation.
 */
export function drawPineLayers(ctx, camX, viewport, options = null) {
  if (!ctx || typeof ctx.drawImage !== 'function') return;
  const atlas = getPineAtlasCanvas(options && options.createCanvasFn ? options.createCanvasFn : defaultCreateCanvas);
  if (!atlas) return;

  const vp = viewport || {};
  const viewW = Math.max(1, Number.isFinite(vp.viewW) ? vp.viewW : 1280);
  const cx = Number.isFinite(camX) ? camX : 0;

  drawPineRow(ctx, atlas, cx * PINE_LAYER_CONFIG.far.parallax, viewW, PINE_LAYER_CONFIG.far);
  drawPineRow(ctx, atlas, cx * PINE_LAYER_CONFIG.near.parallax, viewW, PINE_LAYER_CONFIG.near);
}
