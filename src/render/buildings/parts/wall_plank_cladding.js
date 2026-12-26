/**
 * HB-01: Horizontal overlapping wooden plank wall cladding base panel.
 * Zero-build pure ES module. Strictly NO ctx.shadowBlur.
 * Sole subject: horizontal clapboard planks only (no pillars, snow, windows, or doors).
 */

const TONE_PALETTES = {
  warm_oak: {
    base: '#8C5E39',
    planks: ['#A8784E', '#92633D', '#7A502F'],
    groove: '#3F2717',
    lapShadow: '#563520',
    highlight: '#D1A06E',
    grainLight: 'rgba(228, 186, 134, 0.19)',
    grainDark: 'rgba(76, 44, 24, 0.22)',
  },
  aged_oak: {
    base: '#7F5A3D',
    planks: ['#9B7250', '#876142', '#735135'],
    groove: '#3B261A',
    lapShadow: '#4F3422',
    highlight: '#C69B73',
    grainLight: 'rgba(218, 182, 142, 0.17)',
    grainDark: 'rgba(68, 42, 26, 0.22)',
  },
  honey_pine: {
    base: '#9D693D',
    planks: ['#BA814F', '#A36F42', '#8B5B34'],
    groove: '#482A17',
    lapShadow: '#613A20',
    highlight: '#DFAE76',
    grainLight: 'rgba(240, 200, 144, 0.20)',
    grainDark: 'rgba(88, 52, 24, 0.20)',
  },
};

function createRng(seed) {
  let state = (seed >>> 0) || 1;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function resolvePalette(tone) {
  if (tone && typeof tone === 'object' && Array.isArray(tone.planks) && tone.planks.length >= 3) {
    return {
      base: tone.base ?? tone.planks[1],
      planks: tone.planks.slice(0, 3),
      groove: tone.groove ?? '#3F2717',
      lapShadow: tone.lapShadow ?? '#563520',
      highlight: tone.highlight ?? '#D1A06E',
      grainLight: tone.grainLight ?? 'rgba(228, 186, 134, 0.19)',
      grainDark: tone.grainDark ?? 'rgba(76, 44, 24, 0.22)',
    };
  }
  return TONE_PALETTES[tone] ?? TONE_PALETTES.warm_oak;
}

function buildClipPath(ctx, x, y, w, h, roofSlopeFn) {
  ctx.beginPath();
  if (typeof roofSlopeFn === 'function') {
    const sampleStep = Math.max(2, Math.min(8, w / 24));
    const clampY = (val) => Math.max(y, Math.min(y + h, Number.isFinite(val) ? val : y));

    ctx.moveTo(x, y + h);
    ctx.lineTo(x, clampY(roofSlopeFn(x)));
    for (let px = x + sampleStep; px < x + w; px += sampleStep) {
      ctx.lineTo(px, clampY(roofSlopeFn(px)));
    }
    ctx.lineTo(x + w, clampY(roofSlopeFn(x + w)));
    ctx.lineTo(x + w, y + h);
    ctx.closePath();
  } else {
    ctx.rect(x, y, w, h);
  }
}

/**
 * Draw horizontal overlapping wooden plank wall cladding.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} bounds
 * @param {{ tone?: string | object, roofSlopeFn?: (x: number) => number, seed?: number, plankPitch?: number, grooveHeight?: number }} [opts]
 */
export function drawWallPlankCladding(ctx, bounds, opts = {}) {
  if (!ctx || !bounds) return;
  const x = Number(bounds.x);
  const y = Number(bounds.y);
  const w = Number(bounds.w);
  const h = Number(bounds.h);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) return;
  if (w <= 0 || h <= 0) return;

  const palette = resolvePalette(opts.tone);
  const rng = createRng(opts.seed ?? 202601);
  const minPitch = 6; // Strictly >= 5px spacing requirement
  const basePitch = Math.max(minPitch, Math.round(Number(opts.plankPitch) || 8));
  const grooveH = Math.max(1.5, Math.min(2.4, Number(opts.grooveHeight) || 1.75)); // Strictly >= 1.5px groove

  ctx.save();
  try {
    buildClipPath(ctx, x, y, w, h, opts.roofSlopeFn);
    ctx.clip();

    // Base warm oak fill guarantees no transparent pinholes or night-sky leaks.
    ctx.fillStyle = palette.base;
    ctx.fillRect(x, y, w, h);

    let rowY = y;
    let prevTier = -1;
    let rowIndex = 0;

    while (rowY < y + h) {
      // Discrete crisp plank spacing >= 6px (strictly >= 5px).
      const pitchJitter = rng() < 0.25 ? 1 : 0;
      const pitch = basePitch + pitchJitter;
      const boardH = Math.max(4, pitch - grooveH);
      const drawPitch = Math.min(pitch, y + h - rowY);

      // Cycle across 3 distinct warm oak tones without adjacent rows duplicating.
      let tier = Math.floor(rng() * 3);
      if (tier === prevTier) {
        tier = (tier + 1 + (rng() < 0.5 ? 0 : 1)) % 3;
      }
      prevTier = tier;

      // 1) Main plank face
      ctx.fillStyle = palette.planks[tier];
      ctx.fillRect(x, rowY, w, Math.min(boardH, drawPitch));

      // 2) Top-edge lit highlight ridge (>= 1.0px, crisp warm catchlight below groove)
      ctx.fillStyle = palette.highlight;
      ctx.globalAlpha = tier === 0 ? 0.74 : tier === 1 ? 0.64 : 0.56;
      ctx.fillRect(x, rowY, w, Math.min(1.15, drawPitch));
      ctx.globalAlpha = 1;

      // 3) Subtle horizontal wood grain band (strictly >= 1px tall, zero sub-pixel noise)
      if (boardH >= 4.5 && w >= 16) {
        const grainY = rowY + 2 + Math.floor(rng() * Math.max(1, Math.floor(boardH - 3)));
        const grainX = x + Math.floor(rng() * (w * 0.25));
        const grainW = Math.max(12, Math.floor(w * (0.45 + rng() * 0.4)));
        ctx.fillStyle = rng() < 0.55 ? palette.grainLight : palette.grainDark;
        ctx.fillRect(grainX, grainY, Math.min(grainW, x + w - grainX), 1);
      }

      // 4) Optional staggered horizontal butt joint (very sparse, only wide walls)
      if (w >= 64 && rng() < 0.55) {
        const offsetFrac = rowIndex % 2 === 0 ? 0.28 + rng() * 0.22 : 0.56 + rng() * 0.24;
        const jointX = Math.round(x + w * offsetFrac);
        if (jointX > x + 8 && jointX < x + w - 8) {
          ctx.fillStyle = palette.groove;
          ctx.globalAlpha = 0.76;
          ctx.fillRect(jointX, rowY, 1.5, Math.min(boardH, drawPitch));
          ctx.fillStyle = palette.highlight;
          ctx.globalAlpha = 0.36;
          ctx.fillRect(jointX + 1.5, rowY + 1, 1, Math.max(1, Math.min(boardH - 1, drawPitch - 1)));
          ctx.globalAlpha = 1;
        }
      }

      // 5) Overlapping lower lip shadow + dark plank groove recess (>= 1.5px)
      const grooveY = rowY + boardH;
      if (grooveY < y + h) {
        ctx.fillStyle = palette.lapShadow;
        ctx.fillRect(x, grooveY - 1, w, 1);

        ctx.fillStyle = palette.groove;
        ctx.fillRect(x, grooveY, w, Math.min(grooveH, y + h - grooveY));
      }

      rowY += pitch;
      rowIndex += 1;
    }

    // Subtle top eaves bevel shadow when sloped roof clip is active.
    if (typeof opts.roofSlopeFn === 'function') {
      const sampleStep = Math.max(2, Math.min(8, w / 24));
      const clampY = (val) => Math.max(y, Math.min(y + h, Number.isFinite(val) ? val : y));
      ctx.beginPath();
      ctx.moveTo(x, clampY(opts.roofSlopeFn(x)) + 0.5);
      for (let px = x + sampleStep; px < x + w; px += sampleStep) {
        ctx.lineTo(px, clampY(opts.roofSlopeFn(px)) + 0.5);
      }
      ctx.lineTo(x + w, clampY(opts.roofSlopeFn(x + w)) + 0.5);
      ctx.strokeStyle = palette.groove;
      ctx.lineWidth = 1.5;
      ctx.globalAlpha = 0.65;
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  } finally {
    ctx.restore();
  }
}
