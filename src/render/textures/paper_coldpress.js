/**
 * src/render/textures/paper_coldpress.js
 * Zero-build pure ES module generating a four-way seamless (toroidal wrap)
 * cold-press watercolor paper texture with deterministic seeding and caching.
 */

const DEFAULT_SIZE = 256;
const DEFAULT_SEED = 0x51a71e01;

const canvasCache = new Map();
const patternCache = new WeakMap();

/**
 * Deterministic Mulberry32 PRNG.
 * @param {number} seed
 */
function createSeededRng(seed) {
  let state = seed >>> 0;
  return {
    next() {
      state = (state + 0x6d2b79f5) >>> 0;
      let t = state;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    },
    range(min, max) {
      return min + (max - min) * this.next();
    },
  };
}

function clampByte(v) {
  if (v <= 0) return 0;
  if (v >= 255) return 255;
  return v | 0;
}

function smoothstep(t) {
  return t * t * (3 - 2 * t);
}

function wrapIndex(i, n) {
  const m = i % n;
  return m < 0 ? m + n : m;
}

/**
 * Builds a periodic integer lattice of pseudo-random values in [-1, 1].
 * @param {number} period
 * @param {ReturnType<typeof createSeededRng>} rng
 */
function buildPeriodicGrid(period, rng) {
  const grid = new Float32Array(period * period);
  for (let i = 0; i < grid.length; i++) {
    grid[i] = rng.next() * 2 - 1;
  }
  return grid;
}

/**
 * Samples a periodic 2D value-noise grid with smoothstep interpolation.
 */
function samplePeriodicGrid(grid, period, u, v) {
  const fx = u * period;
  const fy = v * period;
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const tx = smoothstep(fx - x0);
  const ty = smoothstep(fy - y0);

  const ix0 = wrapIndex(x0, period);
  const ix1 = wrapIndex(x0 + 1, period);
  const iy0 = wrapIndex(y0, period);
  const iy1 = wrapIndex(y0 + 1, period);

  const v00 = grid[iy0 * period + ix0];
  const v10 = grid[iy0 * period + ix1];
  const v01 = grid[iy1 * period + ix0];
  const v11 = grid[iy1 * period + ix1];

  const top = v00 + (v10 - v00) * tx;
  const bot = v01 + (v11 - v01) * tx;
  return top + (bot - top) * ty;
}

/**
 * Generates deterministic toroidal cold-press watercolor paper RGBA pixel buffer.
 * Layers:
 *   1. Low-frequency paper cloud mottling (periodic FBM octaves)
 *   2. Medium-frequency cold-press tooth & dimple valleys
 *   3. Subtle directional valley/ridge micro-shading from wrapped heightfield gradient
 *   4. Fine cotton fiber micro-noise & toroidally wrapped quadratic pulp fibers
 */
function generatePaperPixels(size, seed = DEFAULT_SEED) {
  const rng = createSeededRng(seed);

  // Periodic noise grids (low-freq clouds -> medium tooth -> fine felt grain)
  const cloudLow = buildPeriodicGrid(4, rng);
  const cloudMid = buildPeriodicGrid(8, rng);
  const toothCoarse = buildPeriodicGrid(16, rng);
  const toothFine = buildPeriodicGrid(32, rng);
  const grainMicro = buildPeriodicGrid(64, rng);

  const pixelCount = size * size;
  const height = new Float32Array(pixelCount);

  // 1) Construct seamless heightfield
  for (let y = 0; y < size; y++) {
    const v = y / size;
    const rippleY = Math.sin(v * Math.PI * 10) * 0.04;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const idx = y * size + x;

      // Low-frequency cloud mottling
      const c1 = samplePeriodicGrid(cloudLow, 4, u, v);
      const c2 = samplePeriodicGrid(cloudMid, 8, u, v);

      // Medium-frequency cold-press tooth & dimples
      const t1 = samplePeriodicGrid(toothCoarse, 16, u, v);
      const t2 = samplePeriodicGrid(toothFine, 32, u, v);

      // Fine fiber micro-grain + subtle periodic diagonal felt weave
      const g1 = samplePeriodicGrid(grainMicro, 64, u, v);
      const weave = Math.sin((u * 12 + v * 4) * Math.PI * 2) * 0.025
        + Math.cos((u * 6 - v * 14) * Math.PI * 2) * 0.02;

      // Fine deterministic high-frequency speckle (strictly indexed, seamless)
      const speckle = (rng.next() * 2 - 1) * 0.065;

      height[idx] =
        c1 * 0.34 +
        c2 * 0.22 +
        t1 * 0.24 +
        t2 * 0.18 +
        g1 * 0.14 +
        rippleY +
        weave +
        speckle;
    }
  }

  // 2) Convert heightfield + toroidal gradient emboss shading to warm cream RGBA
  const data = new Uint8ClampedArray(pixelCount * 4);
  for (let y = 0; y < size; y++) {
    const yUp = y === 0 ? size - 1 : y - 1;
    const yDn = y === size - 1 ? 0 : y + 1;
    for (let x = 0; x < size; x++) {
      const xLt = x === 0 ? size - 1 : x - 1;
      const xRt = x === size - 1 ? 0 : x + 1;

      const idx = y * size + x;
      const h = height[idx];

      // Wrapped finite-difference gradient simulating raking paper-tooth light
      const dx = height[y * size + xRt] - height[y * size + xLt];
      const dy = height[yDn * size + x] - height[yUp * size + x];
      const emboss = (-dx * 0.65 - dy * 0.75) * 12;

      // Warm cream-ivory cold-press base (~230 mean luminance)
      const lum = 230 + h * 18 + emboss;
      const p = idx * 4;

      // Slight warm-paper / cool-valley tint shift
      const valley = Math.min(0, h) * 6;
      data[p] = clampByte(Math.round(lum + 5 + valley * 0.2));
      data[p + 1] = clampByte(Math.round(lum + 2 + valley * 0.1));
      data[p + 2] = clampByte(Math.round(lum - 7 - valley * 0.15));
      data[p + 3] = 255;
    }
  }

  // 3) Toroidally wrapped cotton pulp fibers (drawn directly into RGBA for zero-DOM parity)
  const fiberCount = Math.max(48, Math.round((size * size) / 520));
  for (let f = 0; f < fiberCount; f++) {
    const sx = rng.range(0, size);
    const sy = rng.range(0, size);
    const len = rng.range(5, 16) * (size / DEFAULT_SIZE);
    const ang = rng.range(0, Math.PI * 2);
    const bend = rng.range(-0.35, 0.35);
    const steps = Math.max(6, Math.ceil(len * 2));
    const isLight = rng.next() > 0.42;
    const alpha = rng.range(0.08, 0.20);
    const tr = isLight ? 250 : 178;
    const tg = isLight ? 245 : 172;
    const tb = isLight ? 232 : 162;

    for (let s = 0; s <= steps; s++) {
      const t = s / steps;
      const curveAng = ang + bend * Math.sin(t * Math.PI);
      const px = wrapIndex(Math.round(sx + Math.cos(curveAng) * len * t), size);
      const py = wrapIndex(Math.round(sy + Math.sin(curveAng) * len * t), size);
      const p = (py * size + px) * 4;
      const w = alpha * Math.sin(t * Math.PI);
      data[p] = clampByte(Math.round(data[p] * (1 - w) + tr * w));
      data[p + 1] = clampByte(Math.round(data[p + 1] * (1 - w) + tg * w));
      data[p + 2] = clampByte(Math.round(data[p + 2] * (1 - w) + tb * w));
    }
  }

  return data;
}

/**
 * Creates (or creates offscreen/headless equivalent) a tileable cold-press
 * watercolor paper canvas of the requested square dimension.
 * Deterministic for identical size; cached internally to avoid regeneration.
 *
 * @param {number} [size=256]
 * @returns {HTMLCanvasElement|OffscreenCanvas|{width:number,height:number,data:Uint8ClampedArray,getContext:Function}}
 */
export function createColdPressPaper(size = DEFAULT_SIZE) {
  const s = Math.max(16, Math.round(Number(size) || DEFAULT_SIZE));
  if (canvasCache.has(s)) {
    return canvasCache.get(s);
  }

  const pixels = generatePaperPixels(s, DEFAULT_SEED);

  if (typeof document !== 'undefined' && typeof document.createElement === 'function') {
    const canvas = document.createElement('canvas');
    canvas.width = s;
    canvas.height = s;
    const ctx = canvas.getContext('2d');
    if (ctx && typeof ctx.createImageData === 'function') {
      const imgData = ctx.createImageData(s, s);
      imgData.data.set(pixels);
      ctx.putImageData(imgData, 0, 0);
    }
    canvasCache.set(s, canvas);
    return canvas;
  }

  if (typeof OffscreenCanvas !== 'undefined') {
    const canvas = new OffscreenCanvas(s, s);
    const ctx = canvas.getContext('2d');
    if (ctx && typeof ctx.createImageData === 'function') {
      const imgData = ctx.createImageData(s, s);
      imgData.data.set(pixels);
      ctx.putImageData(imgData, 0, 0);
    }
    canvasCache.set(s, canvas);
    return canvas;
  }

  // Headless Node fallback surface exposing raw RGBA buffer
  const surface = {
    width: s,
    height: s,
    data: pixels,
    getContext(type) {
      if (type !== '2d') return null;
      return {
        getImageData: () => ({ width: s, height: s, data: pixels }),
      };
    },
  };
  canvasCache.set(s, surface);
  return surface;
}

/**
 * Returns a cached repeating CanvasPattern of the cold-press paper texture
 * bound to the provided 2D rendering context.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @returns {CanvasPattern|null}
 */
export function getColdPressPattern(ctx) {
  if (!ctx || typeof ctx.createPattern !== 'function') return null;
  if (patternCache.has(ctx)) {
    return patternCache.get(ctx);
  }
  const paper = createColdPressPaper(DEFAULT_SIZE);
  const pattern = ctx.createPattern(paper, 'repeat');
  if (pattern) {
    patternCache.set(ctx, pattern);
  }
  return pattern;
}
