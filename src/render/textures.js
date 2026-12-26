/**
 * src/render/textures.js — Gouache & Brass Foil Storybook texture baker
 * Offscreen-baked 256×256 tileable cold-press watercolor paper grain
 * and 3 pre-rendered radial soft-glow sprites (amber / ice / crimson)
 * so the hot render loop uses zero ctx.shadowBlur stalls.
 */

import { createRng } from '../core.js';
import { drawGlowSprite } from './textures/glow_atlas.js';

let paperCanvas = null;
const paperPatternByCtx = new WeakMap();
let glowSprites = null;

function buildPaperCanvas() {
  if (typeof document === 'undefined') return null;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const g = c.getContext('2d');
  if (!g) return null;

  const img = g.createImageData(size, size);
  const d = img.data;
  const rng = createRng(192607);

  for (let y = 0; y < size; y++) {
    // Subtle horizontal cold-press paper tooth ripple
    const tooth = Math.sin((y / size) * Math.PI * 16) * 7 + Math.cos((y / size) * Math.PI * 42) * 3;
    for (let x = 0; x < size; x++) {
      const idx = (y * size + x) * 4;
      const grain = (rng.next() - 0.5) * 44;
      const fiber = Math.sin(((x + y * 0.35) / size) * Math.PI * 22) * 5;
      const v = Math.max(0, Math.min(255, Math.round(218 + tooth + fiber + grain)));
      // Warm cream-tooth tint so paper adds subtle analog warmth
      d[idx] = Math.min(255, v + 8);
      d[idx + 1] = Math.min(255, v + 3);
      d[idx + 2] = Math.max(0, v - 10);
      d[idx + 3] = 255;
    }
  }
  g.putImageData(img, 0, 0);

  // Delicate scatter of tiny matte pulp fibers
  g.strokeStyle = 'rgba(255, 246, 224, 0.25)';
  g.lineWidth = 0.8;
  for (let i = 0; i < 42; i++) {
    const fx = rng.range(0, size);
    const fy = rng.range(0, size);
    const len = rng.range(4, 14);
    const ang = rng.range(0, Math.PI * 2);
    g.beginPath();
    g.moveTo(fx, fy);
    g.lineTo(fx + Math.cos(ang) * len, fy + Math.sin(ang) * len);
    g.stroke();
  }
  return c;
}

export function getPaperCanvas() {
  if (!paperCanvas) paperCanvas = buildPaperCanvas();
  return paperCanvas;
}

export function getPaperPattern(ctx) {
  if (!ctx || typeof ctx.createPattern !== 'function') return null;
  const cached = paperPatternByCtx.get(ctx);
  if (cached) return cached;
  const pc = getPaperCanvas();
  if (!pc) return null;
  const pat = ctx.createPattern(pc, 'repeat');
  if (pat) paperPatternByCtx.set(ctx, pat);
  return pat;
}

function makeRadialSprite(rInner, gInner, bInner, rOuter, gOuter, bOuter) {
  if (typeof document === 'undefined') return null;
  const size = 128;
  const half = size * 0.5;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, `rgba(${rInner}, ${gInner}, ${bInner}, 0.95)`);
  grad.addColorStop(0.28, `rgba(${rInner}, ${gInner}, ${bInner}, 0.48)`);
  grad.addColorStop(0.62, `rgba(${rOuter}, ${gOuter}, ${bOuter}, 0.14)`);
  grad.addColorStop(1, `rgba(${rOuter}, ${gOuter}, ${bOuter}, 0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return c;
}

let smokeSprites = null;

function makeSmokeSprite(r, g, b) {
  if (typeof document === 'undefined') return null;
  const size = 96;
  const half = size * 0.5;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return null;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, `rgba(${r}, ${g}, ${b}, 0.92)`);
  grad.addColorStop(0.38, `rgba(${r}, ${g}, ${b}, 0.48)`);
  grad.addColorStop(0.72, `rgba(${r}, ${g}, ${b}, 0.14)`);
  grad.addColorStop(1, `rgba(${r}, ${g}, ${b}, 0)`);
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
  return c;
}

export function getSmokeSprites() {
  if (smokeSprites) return smokeSprites;
  smokeSprites = {
    cool: makeSmokeSprite(220, 232, 245), // #DCE8F5 feathered gouache puff
    gold: makeSmokeSprite(255, 234, 176), // #FFEAB0 warm hearth puff
  };
  return smokeSprites;
}

export function getGlowSprites() {
  if (glowSprites) return glowSprites;
  glowSprites = {
    amber: makeRadialSprite(255, 230, 167, 255, 169, 71),   // #FFE6A7 -> #FFA947
    ice: makeRadialSprite(168, 232, 224, 107, 207, 196),     // soft -> #6BCFC4
    crimson: makeRadialSprite(232, 112, 126, 201, 59, 75),   // soft -> #C93B4B
  };
  return glowSprites;
}

const GLOW_KIND_MAP = {
  ice: 'ice_cyan',
  amber: 'amber',
  crimson: 'crimson',
};

/**
 * Draw a pre-rendered radial glow sprite by thinly proxying to glow_atlas.js.
 * Uses 'source-over' blending (zero ctx.shadowBlur, zero 'soft-light').
 */
export function drawGlow(ctx, kind, x, y, radius, alpha = 1) {
  if (!ctx || !Number.isFinite(radius) || radius <= 0 || alpha <= 0.01) return;
  const mappedKind = GLOW_KIND_MAP[kind] || 'amber';
  drawGlowSprite(ctx, mappedKind, x, y, radius, Math.max(0, Math.min(1, alpha)), {
    compositeOperation: 'source-over',
  });
}

/**
 * Tile the 256×256 cold-press watercolor paper grain softly across the screen.
 */
export function drawPaperOverlay(ctx, x, y, w, h, alpha = 0.045) {
  // PERF-T02: Avoid full-screen 'soft-light' blend (triggers Skia readback / CPU fallback).
  // Use lightweight pre-baked 'source-over' grain at attenuated alpha.
  const pat = getPaperPattern(ctx);
  if (!pat || alpha <= 0) return;
  ctx.save();
  ctx.globalCompositeOperation = 'source-over';
  ctx.globalAlpha = Math.min(0.035, alpha * 0.65);
  ctx.fillStyle = pat;
  ctx.fillRect(x, y, w, h);
  ctx.restore();
}
