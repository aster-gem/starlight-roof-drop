/**
 * Offscreen pre-baked radial soft-glow sprite atlas.
 * Pure ES module with zero build step and zero Canvas shadow-blur usage.
 *
 * Exports:
 *   - createGlowAtlas(options)
 *   - drawGlowSprite(ctx, kind, x, y, r, alpha, options)
 *   - GLOW_KINDS
 *   - GLOW_SIZES
 */

export const GLOW_KINDS = Object.freeze([
  'warm_gold',
  'ice_cyan',
  'crimson',
  'moon_white',
  'amber',
]);

export const GLOW_SIZES = Object.freeze([64, 128]);

/**
 * Multi-stop color palettes (core -> mid -> outer RGB tuples).
 * Tuned for smooth luminous transition without color banding.
 */
const GLOW_PALETTES = Object.freeze({
  warm_gold: Object.freeze({
    label: '暖金',
    core: [255, 247, 220],
    mid: [255, 209, 102],
    outer: [242, 166, 59],
    peakAlpha: 0.96,
  }),
  ice_cyan: Object.freeze({
    label: '冰青',
    core: [238, 255, 255],
    mid: [143, 231, 234],
    outer: [74, 186, 200],
    peakAlpha: 0.94,
  }),
  crimson: Object.freeze({
    label: '绯红',
    core: [255, 227, 230],
    mid: [239, 111, 126],
    outer: [196, 52, 72],
    peakAlpha: 0.94,
  }),
  moon_white: Object.freeze({
    label: '月白',
    core: [255, 255, 255],
    mid: [231, 239, 251],
    outer: [184, 203, 232],
    peakAlpha: 0.92,
  }),
  amber: Object.freeze({
    label: '琥珀',
    core: [255, 240, 201],
    mid: [255, 182, 87],
    outer: [224, 122, 34],
    peakAlpha: 0.96,
  }),
});

/**
 * Normalized radial stop offsets sampled densely along a smooth falloff curve
 * to eliminate 8-bit gradient banding on dark night backgrounds.
 */
const STOP_OFFSETS = Object.freeze([
  0.0, 0.06, 0.13, 0.21, 0.30, 0.40, 0.50, 0.60, 0.70, 0.79, 0.87, 0.94, 1.0,
]);

function clamp01(value) {
  if (!Number.isFinite(value)) return 0;
  if (value <= 0) return 0;
  if (value >= 1) return 1;
  return value;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function smoothstep(t) {
  const c = clamp01(t);
  return c * c * (3 - 2 * c);
}

/**
 * Smooth Gaussian-like radial alpha decay that hits exactly 0 at t = 1.
 * Strictly monotonically decreasing across [0, 1].
 */
function sampleFalloffAlpha(t, peakAlpha) {
  const c = clamp01(t);
  if (c >= 1) return 0;
  const gaussian = Math.exp(-4.2 * c * c);
  const tailFade = Math.pow(1 - c, 1.35);
  return Number((peakAlpha * gaussian * tailFade).toFixed(4));
}

function samplePaletteColor(palette, t) {
  const c = clamp01(t);
  let r;
  let g;
  let b;
  if (c <= 0.45) {
    const u = smoothstep(c / 0.45);
    r = lerp(palette.core[0], palette.mid[0], u);
    g = lerp(palette.core[1], palette.mid[1], u);
    b = lerp(palette.core[2], palette.mid[2], u);
  } else {
    const u = smoothstep((c - 0.45) / 0.55);
    r = lerp(palette.mid[0], palette.outer[0], u);
    g = lerp(palette.mid[1], palette.outer[1], u);
    b = lerp(palette.mid[2], palette.outer[2], u);
  }
  return [Math.round(r), Math.round(g), Math.round(b)];
}

export function buildGlowStops(kind) {
  const palette = GLOW_PALETTES[kind] || GLOW_PALETTES.warm_gold;
  return STOP_OFFSETS.map((offset) => {
    const [r, g, b] = samplePaletteColor(palette, offset);
    const a = sampleFalloffAlpha(offset, palette.peakAlpha);
    return {
      offset,
      r,
      g,
      b,
      a,
      color: `rgba(${r}, ${g}, ${b}, ${a})`,
    };
  });
}

function defaultCreateCanvas(size) {
  if (typeof OffscreenCanvas === 'function') {
    return new OffscreenCanvas(size, size);
  }
  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = size;
    canvas.height = size;
    return canvas;
  }
  return null;
}

function bakeSprite(size, stops, createCanvas) {
  const canvas = createCanvas(size);
  if (!canvas || typeof canvas.getContext !== 'function') return null;

  if (canvas.width !== size) canvas.width = size;
  if (canvas.height !== size) canvas.height = size;

  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  const half = size * 0.5;
  if (typeof ctx.clearRect === 'function') {
    ctx.clearRect(0, 0, size, size);
  }

  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  for (let i = 0; i < stops.length; i++) {
    const stop = stops[i];
    grad.addColorStop(stop.offset, stop.color);
  }

  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return canvas;
}

let cachedDefaultAtlas = null;

/**
 * Create a pre-baked dual-tier (64px / 128px) 5-color glow sprite atlas.
 *
 * @param {object} [options]
 * @param {(size: number) => any} [options.createCanvas] Optional canvas factory for headless/custom runtimes.
 * @param {number[]} [options.sizes] Optional override list of square sprite dimensions (defaults to [64, 128]).
 * @returns {{
 *   kinds: readonly string[],
 *   sizes: readonly number[],
 *   palettes: Readonly<Record<string, { label: string, core: number[], mid: number[], outer: number[], peakAlpha: number }>>,
 *   stops: Record<string, Array<{ offset: number, r: number, g: number, b: number, a: number, color: string }>>,
 *   sprites: Record<string, Record<number, any>>,
 *   hasSprites: boolean,
 *   get: (kind: string, size?: number) => any,
 * }}
 */
export function createGlowAtlas(options = {}) {
  const createCanvas =
    typeof options.createCanvas === 'function' ? options.createCanvas : defaultCreateCanvas;
  const sizes =
    Array.isArray(options.sizes) && options.sizes.length > 0
      ? Object.freeze(options.sizes.slice().sort((a, b) => a - b))
      : GLOW_SIZES;

  const stops = {};
  const sprites = {};
  let hasSprites = false;

  for (let i = 0; i < GLOW_KINDS.length; i++) {
    const kind = GLOW_KINDS[i];
    const kindStops = buildGlowStops(kind);
    stops[kind] = kindStops;
    sprites[kind] = {};

    for (let j = 0; j < sizes.length; j++) {
      const size = sizes[j];
      const sprite = bakeSprite(size, kindStops, createCanvas);
      sprites[kind][size] = sprite;
      if (sprite) hasSprites = true;
    }
  }

  function pickSize(requestedSize) {
    if (requestedSize && sprites[GLOW_KINDS[0]][requestedSize] !== undefined) {
      return requestedSize;
    }
    if (!Number.isFinite(requestedSize)) return sizes[sizes.length - 1];
    for (let i = 0; i < sizes.length; i++) {
      if (requestedSize <= sizes[i]) return sizes[i];
    }
    return sizes[sizes.length - 1];
  }

  function get(kind, requestedSize = 128) {
    const safeKind = sprites[kind] ? kind : 'warm_gold';
    const tier = pickSize(requestedSize);
    return sprites[safeKind][tier] || null;
  }

  return {
    kinds: GLOW_KINDS,
    sizes,
    palettes: GLOW_PALETTES,
    stops,
    sprites,
    hasSprites,
    get,
  };
}

function getDefaultAtlas() {
  if (cachedDefaultAtlas && cachedDefaultAtlas.hasSprites) {
    return cachedDefaultAtlas;
  }
  const atlas = createGlowAtlas();
  if (atlas.hasSprites || !cachedDefaultAtlas) {
    cachedDefaultAtlas = atlas;
  }
  return atlas;
}

/**
 * Draw a pre-baked radial glow sprite centered at (x, y) with radius r.
 * Isolates globalAlpha and composite state with save()/restore().
 *
 * @param {CanvasRenderingContext2D | object} ctx
 * @param {string} kind One of: warm_gold, ice_cyan, crimson, moon_white, amber
 * @param {number} x Center X
 * @param {number} y Center Y
 * @param {number} r Radius in CSS pixels (drawn as 2*r × 2*r)
 * @param {number} [alpha=1] Relative glow opacity in [0, 1]
 * @param {object} [options] Optional { atlas, size, compositeOperation }
 * @returns {boolean} Whether a sprite draw call was issued
 */
export function drawGlowSprite(ctx, kind, x, y, r, alpha = 1, options = undefined) {
  if (!ctx || typeof ctx.drawImage !== 'function') return false;
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(r) || r <= 0) {
    return false;
  }
  const localAlpha = clamp01(alpha);
  if (localAlpha <= 0.001) return false;

  const atlas = options && options.atlas ? options.atlas : getDefaultAtlas();
  const desiredSize = options && Number.isFinite(options.size) ? options.size : r * 2;
  const sprite = atlas && typeof atlas.get === 'function' ? atlas.get(kind, desiredSize) : null;
  if (!sprite) return false;

  const compositeOperation =
    options && typeof options.compositeOperation === 'string'
      ? options.compositeOperation
      : 'lighter';

  const hasSaveRestore = typeof ctx.save === 'function' && typeof ctx.restore === 'function';
  const prevAlpha = Number.isFinite(ctx.globalAlpha) ? ctx.globalAlpha : 1;

  if (hasSaveRestore) ctx.save();
  try {
    ctx.globalCompositeOperation = compositeOperation;
    ctx.globalAlpha = prevAlpha * localAlpha;
    ctx.drawImage(sprite, x - r, y - r, r * 2, r * 2);
  } finally {
    if (hasSaveRestore) ctx.restore();
  }
  return true;
}
