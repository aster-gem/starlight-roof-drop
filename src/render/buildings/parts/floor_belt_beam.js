/**
 * HB-18: Independent horizontal floor belt beam (waist tie beam) with top lit ridge
 * and under-beam cast shadow band.
 * Zero-build pure ES module. Canvas 2D native vector paths only.
 * No Canvas shadow blur is used anywhere in this module.
 * Sole subject: horizontal inter-story belt beam, top lit bevel ridge, and under-beam drop shadow.
 */

const DEFAULT_PALETTE = {
  woodLight: '#A4754B',
  woodMid: '#704728',
  woodDark: '#412716',
  woodDeep: '#27150B',
  endCapLight: '#8E623C',
  endCapDark: '#301B0F',
  outline: '#1A0E07',
  moonWhite: '#F2F7FF',
  moonIce: '#CFE0FA',
  moonBevelTint: 'rgba(218, 234, 255, 0.42)',
  underLipDark: 'rgba(18, 10, 8, 0.78)',
  castShadowCore: 'rgba(8, 10, 18, 0.74)',
  castShadowSoft: 'rgba(12, 16, 28, 0.34)',
  grainDark: 'rgba(28, 14, 7, 0.32)',
  grainLight: 'rgba(216, 178, 138, 0.22)',
  jointDark: 'rgba(20, 10, 6, 0.56)',
  jointHighlight: 'rgba(210, 178, 142, 0.20)',
  pegDark: '#231309',
  pegLight: '#C89B6E',
  bracketDark: '#2C1B12',
  bracketEdge: '#6E503A',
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

function resolvePalette(override) {
  if (!override || typeof override !== 'object') return DEFAULT_PALETTE;
  return { ...DEFAULT_PALETTE, ...override };
}

function clamp(val, min, max) {
  return Math.max(min, Math.min(max, val));
}

function tracePoly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}

/**
 * Draw an independent horizontal floor belt beam (waist beam) with:
 * - Solid horizontal timber beam body (strictly >= 5px thick)
 * - Top chamfered lit bevel plane & cold-white moonlit ridge
 * - Under-beam cast shadow dark line (strictly >= 2px core) + soft falloff
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number, groundY?: number }} bounds
 * @param {object} [opts]
 * @param {number} [opts.splitY] Vertical Y position for the belt beam centerline (defaults near upper-mid wall)
 * @param {number} [opts.thickness] Beam height in px (strictly clamped >= 5px)
 * @param {number} [opts.beamHeight] Alias for opts.thickness (strictly clamped >= 5px)
 * @param {number} [opts.shadowHeight] Under-beam core drop shadow height in px (strictly clamped >= 2px)
 * @param {number} [opts.overhang] Horizontal projection past left/right wall bounds in px (default 3)
 * @param {boolean} [opts.showGrain=true] Draw subtle horizontal wood grain streaks (>= 1.0px)
 * @param {boolean} [opts.showJoinery=true] Draw subtle scarf/butt joint seams and timber pegs
 * @param {boolean} [opts.showEndBlocks=true] Draw stepped chamfered end caps projecting beyond wall faces
 * @param {number} [opts.moonIntensity=1] Multiplier for top moonlit ridge brightness (0..1.5)
 * @param {number} [opts.seed=202618] Deterministic PRNG seed
 * @param {object} [opts.palette] Optional color palette overrides
 */
export function drawFloorBeltBeam(ctx, bounds, opts = {}) {
  if (!ctx || !bounds) return;
  const x = Number(bounds.x);
  const y = Number(bounds.y);
  const w = Number(bounds.w);
  const h = Number(bounds.h);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) return;
  if (w <= 0 || h <= 0) return;

  const rawGroundY = Number(bounds.groundY);
  const bottomY = Number.isFinite(rawGroundY) ? rawGroundY : y + h;
  if (bottomY <= y) return;

  const palette = resolvePalette(opts.palette);
  const rng = createRng(opts.seed ?? 202618);

  const requestedThickness = Number(opts.thickness ?? opts.beamHeight);
  const autoThickness = Math.round(clamp(h * 0.095, 8, 12));
  const beamH = Math.max(
    5,
    Math.round(Number.isFinite(requestedThickness) && requestedThickness > 0 ? requestedThickness : autoThickness),
  );

  const requestedShadowH = Number(opts.shadowHeight);
  const autoShadowH = Math.max(3, Math.round(beamH * 0.42));
  const shadowCoreH = Math.max(
    2,
    Math.round(Number.isFinite(requestedShadowH) && requestedShadowH > 0 ? requestedShadowH : autoShadowH),
  );
  const shadowSoftH = Math.max(2, Math.round(shadowCoreH * 0.9));

  const requestedOverhang = Number(opts.overhang);
  const overhang = Math.max(
    0,
    Math.round(Number.isFinite(requestedOverhang) ? requestedOverhang : 3),
  );

  // Resolve beam vertical placement from opts.splitY when supplied.
  const rawSplitY = Number(opts.splitY);
  const defaultSplitY = y + h * 0.44;
  const splitY = Number.isFinite(rawSplitY) ? rawSplitY : defaultSplitY;

  const maxTopY = Math.max(y, bottomY - beamH - shadowCoreH);
  const beamTopY = Math.round(clamp(splitY - beamH * 0.5, y, maxTopY));
  const beamBottomY = beamTopY + beamH;

  const beamX = Math.round(x - overhang);
  const beamW = Math.round(w + overhang * 2);
  const wallLeftX = Math.round(x);
  const wallRightX = Math.round(x + w);

  const bevelH = Math.max(2, Math.min(4, Math.round(beamH * 0.28)));
  const lipH = Math.max(1, Math.round(Math.min(2, beamH * 0.2)));
  const endCapW = opts.showEndBlocks !== false && beamW >= 24 ? Math.max(3, Math.min(6, Math.round(overhang + 3))) : 0;

  const showGrain = opts.showGrain !== false;
  const showJoinery = opts.showJoinery !== false;
  const moonIntensity = Number.isFinite(Number(opts.moonIntensity))
    ? clamp(Number(opts.moonIntensity), 0, 1.5)
    : 1;

  ctx.save();
  try {
    // ------------------------------------------------------------------
    // 1) Under-beam cast shadow dark line (>= 2px core) + soft falloff
    // ------------------------------------------------------------------
    const shadowW = Math.max(1, wallRightX - wallLeftX);
    const shadowTopY = beamBottomY;

    // Wider translucent falloff directly beneath the core cast shadow
    ctx.fillStyle = palette.castShadowSoft;
    ctx.fillRect(wallLeftX, shadowTopY, shadowW, shadowCoreH + shadowSoftH);

    // High-contrast core cast shadow directly under the overhanging belt beam
    const coreGrad = ctx.createLinearGradient(0, shadowTopY, 0, shadowTopY + shadowCoreH);
    coreGrad.addColorStop(0.0, palette.castShadowCore);
    coreGrad.addColorStop(1.0, 'rgba(10, 12, 22, 0.44)');
    ctx.fillStyle = coreGrad;
    ctx.fillRect(wallLeftX, shadowTopY, shadowW, shadowCoreH);

    // Subtle crisp dark contact line right beneath the underside lip (1px)
    ctx.fillStyle = 'rgba(6, 6, 12, 0.85)';
    ctx.fillRect(wallLeftX, shadowTopY, shadowW, 1);

    // Slight return-shadow notch under left/right overhang ends when present
    if (overhang >= 2) {
      const notchH = Math.max(2, shadowCoreH);
      ctx.fillStyle = 'rgba(8, 10, 18, 0.56)';
      ctx.fillRect(beamX + 1, shadowTopY, Math.max(1, overhang - 1), Math.max(1, notchH - 1));
      ctx.fillRect(wallRightX, shadowTopY, Math.max(1, overhang - 1), Math.max(1, notchH - 1));
    }

    // ------------------------------------------------------------------
    // 2) Main horizontal timber beam body (vertical cross-section shading)
    // ------------------------------------------------------------------
    const chamfer = Math.min(2, Math.floor(beamH * 0.25));
    const bodyPts = [
      { x: beamX + chamfer, y: beamTopY },
      { x: beamX + beamW - chamfer, y: beamTopY },
      { x: beamX + beamW, y: beamTopY + chamfer },
      { x: beamX + beamW, y: beamBottomY - chamfer },
      { x: beamX + beamW - chamfer, y: beamBottomY },
      { x: beamX + chamfer, y: beamBottomY },
      { x: beamX, y: beamBottomY - chamfer },
      { x: beamX, y: beamTopY + chamfer },
    ];

    const bodyGrad = ctx.createLinearGradient(0, beamTopY, 0, beamBottomY);
    bodyGrad.addColorStop(0.0, palette.woodLight);
    bodyGrad.addColorStop(0.28, palette.woodMid);
    bodyGrad.addColorStop(0.76, palette.woodDark);
    bodyGrad.addColorStop(1.0, palette.woodDeep);

    tracePoly(ctx, bodyPts);
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    // Clip interior details (top bevel plane, wood grain, joinery, bottom lip)
    ctx.save();
    tracePoly(ctx, bodyPts);
    ctx.clip();

    // Top upward-facing lit bevel plane catching moonlight
    const bevelGrad = ctx.createLinearGradient(0, beamTopY, 0, beamTopY + bevelH);
    bevelGrad.addColorStop(0.0, palette.moonIce);
    bevelGrad.addColorStop(1.0, palette.moonBevelTint);
    ctx.save();
    ctx.globalAlpha = clamp(0.45 * moonIntensity, 0, 1);
    ctx.fillStyle = bevelGrad;
    ctx.fillRect(beamX, beamTopY, beamW, bevelH);
    ctx.restore();

    // Dark recessed underside soffit strip for grounded thickness
    ctx.fillStyle = palette.underLipDark;
    ctx.fillRect(beamX, beamBottomY - lipH, beamW, lipH);

    // Subtle horizontal wood grain streaks (strictly >= 1.0px stroke width)
    if (showGrain && beamH >= 6 && beamW >= 18) {
      const grainCount = Math.max(2, Math.min(7, Math.floor(beamW / 32)));
      const innerTop = beamTopY + bevelH;
      const innerBottom = beamBottomY - lipH;
      const innerSpan = Math.max(1, innerBottom - innerTop);

      for (let i = 0; i < grainCount; i += 1) {
        const segX = Math.round(beamX + 6 + rng() * Math.max(1, beamW - 28));
        const segLen = Math.round(clamp(16 + rng() * 34, 14, Math.max(14, beamW * 0.42)));
        const segY = Math.round(innerTop + rng() * innerSpan);
        const isLight = i % 3 === 1;

        ctx.strokeStyle = isLight ? palette.grainLight : palette.grainDark;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(segX, segY + 0.5);
        ctx.lineTo(Math.min(beamX + beamW - 4, segX + segLen), segY + 0.5);
        ctx.stroke();
      }
    }

    // Subtle scarf/butt joinery seam + twin timber pegs
    if (showJoinery && beamW >= 56) {
      const jointCount = beamW >= 150 ? 2 : 1;
      for (let j = 0; j < jointCount; j += 1) {
        const frac = jointCount === 1 ? 0.38 + (rng() - 0.5) * 0.08 : (j === 0 ? 0.31 : 0.71) + (rng() - 0.5) * 0.05;
        const jx = Math.round(beamX + beamW * frac);

        ctx.strokeStyle = palette.jointDark;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(jx + 0.5, beamTopY + 1);
        ctx.lineTo(jx + 0.5, beamBottomY - 1);
        ctx.stroke();

        ctx.strokeStyle = palette.jointHighlight;
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(jx + 1.5, beamTopY + bevelH);
        ctx.lineTo(jx + 1.5, beamBottomY - lipH);
        ctx.stroke();

        // Twin wooden pegs flanking the seam (diameter >= 2px)
        const pegY = Math.round(beamTopY + beamH * 0.54);
        const pegOffsets = [-5, 4];
        for (let p = 0; p < pegOffsets.length; p += 1) {
          const px = jx + pegOffsets[p];
          ctx.fillStyle = palette.pegDark;
          ctx.fillRect(px, pegY, 2, 2);
          ctx.fillStyle = palette.pegLight;
          ctx.fillRect(px, pegY, 1, 1);
        }
      }
    }

    // End-block stepped faces for subtle 3D wrap at left & right beam tips
    if (endCapW > 0) {
      const leftCapGrad = ctx.createLinearGradient(beamX, 0, beamX + endCapW, 0);
      leftCapGrad.addColorStop(0.0, palette.endCapLight);
      leftCapGrad.addColorStop(1.0, 'rgba(62, 37, 21, 0.25)');
      ctx.fillStyle = leftCapGrad;
      ctx.fillRect(beamX, beamTopY, endCapW, beamH);

      const rightCapGrad = ctx.createLinearGradient(beamX + beamW - endCapW, 0, beamX + beamW, 0);
      rightCapGrad.addColorStop(0.0, 'rgba(38, 21, 11, 0.22)');
      rightCapGrad.addColorStop(1.0, palette.endCapDark);
      ctx.fillStyle = rightCapGrad;
      ctx.fillRect(beamX + beamW - endCapW, beamTopY, endCapW, beamH);

      // Tiny inner seam separating end cap face from main beam span
      ctx.strokeStyle = palette.jointDark;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(beamX + endCapW + 0.5, beamTopY + 1);
      ctx.lineTo(beamX + endCapW + 0.5, beamBottomY - 1);
      ctx.moveTo(beamX + beamW - endCapW - 0.5, beamTopY + 1);
      ctx.lineTo(beamX + beamW - endCapW - 0.5, beamBottomY - 1);
      ctx.stroke();
    }

    ctx.restore();

    // ------------------------------------------------------------------
    // 3) Crisp outer contour & continuous top cold-white moonlit ridge
    // ------------------------------------------------------------------
    tracePoly(ctx, bodyPts);
    ctx.strokeStyle = palette.outline;
    ctx.lineWidth = 1;
    ctx.stroke();

    if (moonIntensity > 0) {
      // Soft secondary ice sheen along top ridge (>= 1.0px)
      ctx.save();
      ctx.globalAlpha = clamp(0.42 * moonIntensity, 0, 1);
      ctx.strokeStyle = palette.moonIce;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(beamX + chamfer, beamTopY + 1);
      ctx.lineTo(beamX + beamW - chamfer, beamTopY + 1);
      ctx.stroke();
      ctx.restore();

      // Primary sharp cold-white moonlit top ridge
      ctx.save();
      ctx.globalAlpha = clamp(0.92 * moonIntensity, 0, 1);
      ctx.strokeStyle = palette.moonWhite;
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(beamX + chamfer, beamTopY + 0.5);
      ctx.lineTo(beamX + beamW - chamfer, beamTopY + 0.5);
      ctx.stroke();
      ctx.restore();
    }
  } finally {
    ctx.restore();
  }
}
