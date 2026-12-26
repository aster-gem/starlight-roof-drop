/**
 * HB-11: Door Porch Canopy (Pure Wooden Pitched Canopy Body Only)
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 * Renders only: pitched roof body, layered shingles/planks, fascia board,
 * rake trim edges, cool/warm lit ridges, and recessed underside soffit shadow.
 * Strictly excludes: snow caps, support braces/brackets, posts, and icicles.
 */

const TONE_PRESETS = {
  cedar: {
    roofLit: '#7d4a36',
    roofMid: '#5a3225',
    roofDeep: '#351c16',
    roofShadow: '#1b0d0a',
    fasciaLit: '#8f593b',
    fasciaMid: '#683b27',
    fasciaDeep: '#3d2016',
    soffitDark: '#130d12',
    soffitMid: '#241718',
    soffitWarm: '#4b2a1b',
    outline: '#140c10',
    seam: '#1c100d',
    grain: '#3c2118',
    coolRim: '#b9d6f2',
    coolRidge: '#d8ebff',
    warmRim: '#e3a163',
    warmBounce: '#c97e42',
    nail: '#261816',
    nailHighlight: '#8d9cb0',
  },
  walnut: {
    roofLit: '#6c4936',
    roofMid: '#4c3224',
    roofDeep: '#2d1c14',
    roofShadow: '#160d0a',
    fasciaLit: '#7d563f',
    fasciaMid: '#593a29',
    fasciaDeep: '#342017',
    soffitDark: '#110c11',
    soffitMid: '#211618',
    soffitWarm: '#44281b',
    outline: '#120b0e',
    seam: '#18100d',
    grain: '#332018',
    coolRim: '#b5d2ee',
    coolRidge: '#d4e8fc',
    warmRim: '#dfa067',
    warmBounce: '#bf7944',
    nail: '#241815',
    nailHighlight: '#8695a8',
  },
  pine: {
    roofLit: '#8c5f3b',
    roofMid: '#684327',
    roofDeep: '#3e2615',
    roofShadow: '#1f120a',
    fasciaLit: '#a06e45',
    fasciaMid: '#764e2e',
    fasciaDeep: '#472c18',
    soffitDark: '#150e11',
    soffitMid: '#291b18',
    soffitWarm: '#57331e',
    outline: '#160d0e',
    seam: '#21130b',
    grain: '#4a2e1a',
    coolRim: '#bed9f2',
    coolRidge: '#dceeff',
    warmRim: '#eab071',
    warmBounce: '#cf8948',
    nail: '#2a1b14',
    nailHighlight: '#96a5b8',
  },
  slatewood: {
    roofLit: '#5b5663',
    roofMid: '#403c49',
    roofDeep: '#272430',
    roofShadow: '#14121b',
    fasciaLit: '#76513c',
    fasciaMid: '#533728',
    fasciaDeep: '#322018',
    soffitDark: '#100d14',
    soffitMid: '#1f181f',
    soffitWarm: '#41281d',
    outline: '#0e0b12',
    seam: '#16131c',
    grain: '#2d2836',
    coolRim: '#c4def7',
    coolRidge: '#e3f1ff',
    warmRim: '#dfa065',
    warmBounce: '#c27c44',
    nail: '#1f1b24',
    nailHighlight: '#99aec4',
  },
};

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, min, max) {
  return Math.max(min, Math.min(max, v));
}

function parseHex(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function shiftColor(hex, delta) {
  const [r, g, b] = parseHex(hex);
  const f = 1 + delta;
  const nr = clamp(Math.round(r * f), 0, 255);
  const ng = clamp(Math.round(g * f), 0, 255);
  const nb = clamp(Math.round(b * f), 0, 255);
  return `rgb(${nr},${ng},${nb})`;
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function traceQuad(ctx, p0, p1, p2, p3) {
  ctx.beginPath();
  ctx.moveTo(p0.x, p0.y);
  ctx.lineTo(p1.x, p1.y);
  ctx.lineTo(p2.x, p2.y);
  ctx.lineTo(p3.x, p3.y);
  ctx.closePath();
}

/**
 * Draw the wooden pitched porch canopy body only.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} canopyRect
 * @param {object} [opts]
 * @param {number} [opts.seed=11011] Deterministic PRNG seed
 * @param {'shingle'|'plank'} [opts.style='shingle'] Roof layering style
 * @param {'cedar'|'walnut'|'pine'|'slatewood'} [opts.tone='cedar'] Wood tone preset
 * @param {boolean} [opts.mobile=false] Use mobile minimum line-width floor (1.25px)
 * @param {number} [opts.lineWidth] Override main outline line width
 * @param {number} [opts.rows] Override number of shingle/plank courses
 * @param {number} [opts.flare] Override horizontal perspective flare ratio (0..0.16)
 * @param {number} [opts.warmLightStrength=0.85] Underside doorway bounce warmth (0..1)
 * @param {number} [opts.coolLightStrength=0.9] Moonlight ridge highlight strength (0..1)
 */
export function drawDoorPorchCanopy(ctx, canopyRect, opts = {}) {
  if (!ctx || !canopyRect) return;
  const x = Number(canopyRect.x);
  const y = Number(canopyRect.y);
  const w = Number(canopyRect.w);
  const h = Number(canopyRect.h);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h)) {
    return;
  }
  if (w <= 0 || h <= 0) return;

  const isMobile = Boolean(opts.mobile ?? opts.isMobile);
  const minMainLw = isMobile ? 1.25 : 1.5;
  const mainLw = Math.max(
    minMainLw,
    Number.isFinite(opts.lineWidth) ? opts.lineWidth : (isMobile ? 1.35 : 1.65),
  );
  const detailLw = Math.max(1.0, mainLw * 0.68);
  const rimLw = Math.max(1.05, mainLw * 0.85);
  const grainLw = Math.max(1.0, mainLw * 0.58);

  const seed = Number.isFinite(opts.seed) ? Math.floor(opts.seed) : 11011;
  const rng = mulberry32(seed);
  const style = opts.style === 'plank' ? 'plank' : 'shingle';
  const palette = TONE_PRESETS[opts.tone] || TONE_PRESETS.cedar;
  const warmStrength = clamp(
    Number.isFinite(opts.warmLightStrength) ? opts.warmLightStrength : 0.85,
    0,
    1,
  );
  const coolStrength = clamp(
    Number.isFinite(opts.coolLightStrength) ? opts.coolLightStrength : 0.9,
    0,
    1,
  );

  // Geometry proportions derived cleanly from canopyRect
  const flareRatio = clamp(Number.isFinite(opts.flare) ? opts.flare : 0.085, 0, 0.16);
  const flarePx = Math.min(w * flareRatio, h * 0.42);
  const ridgeCapH = clamp(h * 0.075, 2.0, 5.5);
  const fasciaH = clamp(h * 0.21, 6.0, 18.0);
  const soffitH = clamp(h * 0.16, 4.5, 13.0);
  const slopeTopY = y + ridgeCapH * 0.35;
  const slopeBotY = y + h - fasciaH - soffitH;
  const fasciaTopY = slopeBotY;
  const fasciaBotY = fasciaTopY + fasciaH;
  const soffitBotY = y + h;

  const topLeftX = x + flarePx;
  const topRightX = x + w - flarePx;
  const eaveLeftX = x;
  const eaveRightX = x + w;
  const trimW = clamp(w * 0.032, 3.0, 7.5);
  const soffitInset = Math.min(w * 0.045, soffitH * 0.95);

  const slopeH = Math.max(4, slopeBotY - slopeTopY);
  const slopePoint = (u, v) => {
    const left = lerp(topLeftX, eaveLeftX, v);
    const right = lerp(topRightX, eaveRightX, v);
    return {
      x: lerp(left, right, u),
      y: lerp(slopeTopY, slopeBotY, v),
    };
  };

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // ------------------------------------------------------------------
  // 1. Recessed underside soffit (底面暗影)
  // ------------------------------------------------------------------
  const soffitP0 = { x: eaveLeftX + trimW * 0.35, y: fasciaBotY - 0.5 };
  const soffitP1 = { x: eaveRightX - trimW * 0.35, y: fasciaBotY - 0.5 };
  const soffitP2 = { x: eaveRightX - soffitInset, y: soffitBotY };
  const soffitP3 = { x: eaveLeftX + soffitInset, y: soffitBotY };

  const soffitGrad = ctx.createLinearGradient(0, fasciaBotY, 0, soffitBotY);
  soffitGrad.addColorStop(0, palette.soffitDark);
  soffitGrad.addColorStop(0.55, palette.soffitMid);
  soffitGrad.addColorStop(1, palette.soffitDark);

  traceQuad(ctx, soffitP0, soffitP1, soffitP2, soffitP3);
  ctx.fillStyle = soffitGrad;
  ctx.fill();

  // Warm doorway bounce light centered subtly on underside soffit
  if (warmStrength > 0.01) {
    ctx.save();
    traceQuad(ctx, soffitP0, soffitP1, soffitP2, soffitP3);
    ctx.clip();

    const cx = x + w * 0.5;
    const bounceGrad = ctx.createRadialGradient(
      cx,
      soffitBotY + soffitH * 0.25,
      Math.max(2, w * 0.06),
      cx,
      soffitBotY,
      w * 0.48,
    );
    bounceGrad.addColorStop(0, `rgba(227, 146, 78, ${(0.42 * warmStrength).toFixed(3)})`);
    bounceGrad.addColorStop(0.55, `rgba(146, 79, 44, ${(0.20 * warmStrength).toFixed(3)})`);
    bounceGrad.addColorStop(1, 'rgba(20, 13, 18, 0)');
    ctx.fillStyle = bounceGrad;
    ctx.fillRect(eaveLeftX, fasciaBotY - 1, w, soffitH + 2);

    // Subtle soffit rafter tail lines inside dark underside
    const rafterCount = clamp(Math.round(w / 24), 4, 10);
    ctx.strokeStyle = `rgba(10, 6, 10, 0.55)`;
    ctx.lineWidth = Math.max(1.0, detailLw * 0.9);
    for (let i = 1; i < rafterCount; i++) {
      const t = i / rafterCount;
      const rxTop = lerp(soffitP0.x, soffitP1.x, t);
      const rxBot = lerp(soffitP3.x, soffitP2.x, t);
      ctx.beginPath();
      ctx.moveTo(rxTop, fasciaBotY);
      ctx.lineTo(rxBot, soffitBotY);
      ctx.stroke();
    }
    ctx.restore();
  }

  // Underside outer contour
  traceQuad(ctx, soffitP0, soffitP1, soffitP2, soffitP3);
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = mainLw;
  ctx.stroke();

  // ------------------------------------------------------------------
  // 2. Pitched roof slope base fill
  // ------------------------------------------------------------------
  const roofTL = { x: topLeftX, y: slopeTopY };
  const roofTR = { x: topRightX, y: slopeTopY };
  const roofBR = { x: eaveRightX, y: slopeBotY + 1.0 };
  const roofBL = { x: eaveLeftX, y: slopeBotY + 1.0 };

  const slopeGrad = ctx.createLinearGradient(topLeftX, slopeTopY, eaveRightX, slopeBotY);
  slopeGrad.addColorStop(0, palette.roofLit);
  slopeGrad.addColorStop(0.45, palette.roofMid);
  slopeGrad.addColorStop(1, palette.roofDeep);

  traceQuad(ctx, roofTL, roofTR, roofBR, roofBL);
  ctx.fillStyle = slopeGrad;
  ctx.fill();

  // ------------------------------------------------------------------
  // 3. Layered roof surface (shingles or planks) clipped to slope
  // ------------------------------------------------------------------
  ctx.save();
  traceQuad(ctx, roofTL, roofTR, roofBR, roofBL);
  ctx.clip();

  if (style === 'shingle') {
    const defaultRows = clamp(Math.round(slopeH / 8.5), 3, 7);
    const rows = Number.isFinite(opts.rows) ? clamp(Math.round(opts.rows), 2, 9) : defaultRows;
    const baseCols = clamp(Math.round(w / 18), 5, 16);

    for (let r = 0; r < rows; r++) {
      const vTop = r / rows;
      const vBot = (r + 1) / rows;
      const rowCols = baseCols + (r % 2 === 1 ? 1 : 0);
      const stagger = r % 2 === 1 ? -0.5 / rowCols : 0;

      // Cast drop shadow below this course onto lower layer
      if (r > 0) {
        const shLeft = slopePoint(0, vTop);
        const shRight = slopePoint(1, vTop);
        const shDrop = clamp(slopeH / rows * 0.28, 1.5, 4.0);
        const shGrad = ctx.createLinearGradient(0, shLeft.y, 0, shLeft.y + shDrop);
        shGrad.addColorStop(0, 'rgba(12, 7, 10, 0.58)');
        shGrad.addColorStop(1, 'rgba(12, 7, 10, 0)');
        ctx.fillStyle = shGrad;
        ctx.fillRect(eaveLeftX - 2, shLeft.y, w + 4, shDrop);
      }

      for (let c = 0; c <= rowCols; c++) {
        const jitterL = (rng() - 0.5) * 0.012;
        const jitterR = (rng() - 0.5) * 0.012;
        const u0 = clamp(c / rowCols + stagger + jitterL, -0.05, 1.05);
        const u1 = clamp((c + 1) / rowCols + stagger + jitterR, -0.05, 1.05);
        if (u1 - u0 < 0.02) continue;

        const lipOffset = (rng() - 0.45) * Math.min(1.6, slopeH / rows * 0.14);
        const pTL = slopePoint(u0, vTop);
        const pTR = slopePoint(u1, vTop);
        const pBR = slopePoint(u1, vBot);
        const pBL = slopePoint(u0, vBot);
        pBR.y += lipOffset;
        pBL.y += lipOffset;

        // Per-shingle tonal variation (lighter near upper-left moon side)
        const moonBias = (1 - (u0 + u1) * 0.5) * 0.14 + (1 - vTop) * 0.1;
        const toneDelta = moonBias + (rng() - 0.5) * 0.22;
        const baseHex = r === rows - 1 ? palette.roofDeep : palette.roofMid;
        ctx.fillStyle = shiftColor(baseHex, toneDelta);

        traceQuad(ctx, pTL, pTR, pBR, pBL);
        ctx.fill();

        // Occasional wood-grain vertical stroke (strictly >= 1.0px)
        if (rng() > 0.35) {
          const gu = lerp(u0, u1, 0.28 + rng() * 0.44);
          const gTop = slopePoint(gu, vTop + (vBot - vTop) * 0.14);
          const gBot = slopePoint(gu, vBot - (vBot - vTop) * 0.18);
          ctx.strokeStyle = shiftColor(palette.grain, (rng() - 0.5) * 0.18);
          ctx.lineWidth = grainLw;
          ctx.beginPath();
          ctx.moveTo(gTop.x, gTop.y);
          ctx.lineTo(gBot.x, gBot.y + lipOffset * 0.4);
          ctx.stroke();
        }

        // Cool subtle upper-left edge highlight on sun/moonward shingles
        if (coolStrength > 0.05 && (c % 2 === 0 || rng() > 0.55)) {
          const alpha = (0.14 + (1 - vTop) * 0.14) * coolStrength * (1 - u0 * 0.55);
          if (alpha > 0.04) {
            ctx.strokeStyle = `rgba(196, 224, 248, ${alpha.toFixed(3)})`;
            ctx.lineWidth = Math.max(1.0, detailLw * 0.9);
            ctx.beginPath();
            ctx.moveTo(pTL.x + 1, pTL.y + 1);
            ctx.lineTo(pTR.x - 1, pTR.y + 1);
            ctx.stroke();
          }
        }

        // Shingle dark seam outline (left side + bottom lip)
        ctx.strokeStyle = palette.seam;
        ctx.lineWidth = detailLw;
        ctx.beginPath();
        ctx.moveTo(pTL.x, pTL.y);
        ctx.lineTo(pBL.x, pBL.y);
        ctx.lineTo(pBR.x, pBR.y);
        ctx.stroke();
      }
    }
  } else {
    // 'plank' style: overlapping horizontal wood boards with vertical board joints
    const defaultRows = clamp(Math.round(slopeH / 7.5), 3, 7);
    const rows = Number.isFinite(opts.rows) ? clamp(Math.round(opts.rows), 2, 9) : defaultRows;

    for (let r = 0; r < rows; r++) {
      const vTop = r / rows;
      const vBot = (r + 1) / rows;
      const pTL = slopePoint(-0.02, vTop);
      const pTR = slopePoint(1.02, vTop);
      const pBR = slopePoint(1.02, vBot);
      const pBL = slopePoint(-0.02, vBot);

      const plankBias = (1 - vTop) * 0.12 + (rng() - 0.5) * 0.2;
      ctx.fillStyle = shiftColor(palette.roofMid, plankBias);
      traceQuad(ctx, pTL, pTR, pBR, pBL);
      ctx.fill();

      // Cast overlap shadow along top edge of each plank below first
      if (r > 0) {
        const shDrop = clamp(slopeH / rows * 0.3, 1.5, 4.0);
        const shGrad = ctx.createLinearGradient(0, pTL.y, 0, pTL.y + shDrop);
        shGrad.addColorStop(0, 'rgba(12, 7, 10, 0.55)');
        shGrad.addColorStop(1, 'rgba(12, 7, 10, 0)');
        ctx.fillStyle = shGrad;
        ctx.fillRect(eaveLeftX - 2, pTL.y, w + 4, shDrop);
      }

      // Horizontal wood grain streaks (strictly >= 1.0px)
      const grainCount = 2;
      ctx.strokeStyle = shiftColor(palette.grain, (rng() - 0.5) * 0.15);
      ctx.lineWidth = grainLw;
      for (let g = 0; g < grainCount; g++) {
        const gv = lerp(vTop, vBot, 0.28 + rng() * 0.44);
        const gu0 = rng() * 0.35;
        const gu1 = clamp(gu0 + 0.3 + rng() * 0.35, 0, 1);
        const gp0 = slopePoint(gu0, gv);
        const gp1 = slopePoint(gu1, gv);
        ctx.beginPath();
        ctx.moveTo(gp0.x, gp0.y);
        ctx.lineTo(gp1.x, gp1.y);
        ctx.stroke();
      }

      // Butt-joint seams
      const joints = 2 + (r % 2);
      ctx.strokeStyle = palette.seam;
      ctx.lineWidth = detailLw;
      for (let j = 1; j <= joints; j++) {
        const ju = clamp((j / (joints + 1)) + (rng() - 0.5) * 0.08, 0.12, 0.88);
        const jt = slopePoint(ju, vTop);
        const jb = slopePoint(ju, vBot);
        ctx.beginPath();
        ctx.moveTo(jt.x, jt.y);
        ctx.lineTo(jb.x, jb.y);
        ctx.stroke();
      }

      // Top cool bevel highlight on plank
      if (coolStrength > 0.05) {
        const alpha = (0.16 + (1 - vTop) * 0.14) * coolStrength;
        ctx.strokeStyle = `rgba(196, 224, 248, ${alpha.toFixed(3)})`;
        ctx.lineWidth = Math.max(1.0, detailLw * 0.9);
        ctx.beginPath();
        ctx.moveTo(pTL.x, pTL.y + 1.0);
        ctx.lineTo(pTR.x, pTR.y + 1.0);
        ctx.stroke();
      }

      // Lower plank shadow seam
      ctx.strokeStyle = palette.seam;
      ctx.lineWidth = detailLw;
      ctx.beginPath();
      ctx.moveTo(pBL.x, pBL.y);
      ctx.lineTo(pBR.x, pBR.y);
      ctx.stroke();
    }
  }

  // Cool moonlight atmospheric sheen wash over top-left roof face
  if (coolStrength > 0.05) {
    const moonGrad = ctx.createLinearGradient(topLeftX, slopeTopY, eaveRightX * 0.8, slopeBotY);
    moonGrad.addColorStop(0, `rgba(185, 218, 248, ${(0.22 * coolStrength).toFixed(3)})`);
    moonGrad.addColorStop(0.5, `rgba(165, 200, 235, ${(0.06 * coolStrength).toFixed(3)})`);
    moonGrad.addColorStop(1, 'rgba(20, 14, 20, 0.18)');
    ctx.fillStyle = moonGrad;
    ctx.fillRect(eaveLeftX - 2, slopeTopY - 2, w + 4, slopeH + 4);
  }

  // Subtle shadow tucked right behind the front fascia lip
  const eaveCreaseGrad = ctx.createLinearGradient(0, slopeBotY - 5, 0, slopeBotY + 1);
  eaveCreaseGrad.addColorStop(0, 'rgba(12, 7, 10, 0)');
  eaveCreaseGrad.addColorStop(1, 'rgba(12, 7, 10, 0.45)');
  ctx.fillStyle = eaveCreaseGrad;
  ctx.fillRect(eaveLeftX - 2, slopeBotY - 5, w + 4, 6);

  ctx.restore();

  // ------------------------------------------------------------------
  // 4. Side bargeboards / rake trim edges (两侧斜向封边)
  // ------------------------------------------------------------------
  const leftRake = [
    { x: topLeftX, y: slopeTopY },
    { x: topLeftX + trimW * 0.9, y: slopeTopY },
    { x: eaveLeftX + trimW, y: slopeBotY + 0.5 },
    { x: eaveLeftX, y: slopeBotY + 0.5 },
  ];
  const rightRake = [
    { x: topRightX - trimW * 0.9, y: slopeTopY },
    { x: topRightX, y: slopeTopY },
    { x: eaveRightX, y: slopeBotY + 0.5 },
    { x: eaveRightX - trimW, y: slopeBotY + 0.5 },
  ];

  // Left rake (cool moonlit side)
  const leftRakeGrad = ctx.createLinearGradient(topLeftX, slopeTopY, eaveLeftX + trimW, slopeBotY);
  leftRakeGrad.addColorStop(0, palette.fasciaLit);
  leftRakeGrad.addColorStop(1, palette.fasciaMid);
  traceQuad(ctx, leftRake[0], leftRake[1], leftRake[2], leftRake[3]);
  ctx.fillStyle = leftRakeGrad;
  ctx.fill();
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = detailLw;
  ctx.stroke();

  // Right rake (darker sheltered side)
  const rightRakeGrad = ctx.createLinearGradient(topRightX - trimW, slopeTopY, eaveRightX, slopeBotY);
  rightRakeGrad.addColorStop(0, palette.fasciaMid);
  rightRakeGrad.addColorStop(1, palette.fasciaDeep);
  traceQuad(ctx, rightRake[0], rightRake[1], rightRake[2], rightRake[3]);
  ctx.fillStyle = rightRakeGrad;
  ctx.fill();
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = detailLw;
  ctx.stroke();

  // ------------------------------------------------------------------
  // 5. Front fascia board (封檐板)
  // ------------------------------------------------------------------
  const fP0 = { x: eaveLeftX, y: fasciaTopY };
  const fP1 = { x: eaveRightX, y: fasciaTopY };
  const fP2 = { x: eaveRightX, y: fasciaBotY };
  const fP3 = { x: eaveLeftX, y: fasciaBotY };

  const fasciaGrad = ctx.createLinearGradient(0, fasciaTopY, 0, fasciaBotY);
  fasciaGrad.addColorStop(0, palette.fasciaLit);
  fasciaGrad.addColorStop(0.5, palette.fasciaMid);
  fasciaGrad.addColorStop(1, palette.fasciaDeep);

  traceQuad(ctx, fP0, fP1, fP2, fP3);
  ctx.fillStyle = fasciaGrad;
  ctx.fill();

  // Subtle fascia horizontal molding groove & wood grain
  const grooveY = fasciaTopY + fasciaH * 0.58;
  ctx.strokeStyle = palette.seam;
  ctx.lineWidth = Math.max(1.0, detailLw * 0.85);
  ctx.beginPath();
  ctx.moveTo(eaveLeftX + trimW * 0.6, grooveY);
  ctx.lineTo(eaveRightX - trimW * 0.6, grooveY);
  ctx.stroke();

  // Warm bounce along lower center of fascia board (from porch doorway below)
  if (warmStrength > 0.05) {
    const fwGrad = ctx.createLinearGradient(eaveLeftX, fasciaBotY, eaveRightX, fasciaBotY);
    fwGrad.addColorStop(0, 'rgba(227, 161, 99, 0)');
    fwGrad.addColorStop(0.5, `rgba(227, 161, 99, ${(0.55 * warmStrength).toFixed(3)})`);
    fwGrad.addColorStop(1, 'rgba(227, 161, 99, 0)');
    ctx.strokeStyle = fwGrad;
    ctx.lineWidth = rimLw;
    ctx.beginPath();
    ctx.moveTo(eaveLeftX + 2, fasciaBotY - Math.max(1.0, rimLw * 0.55));
    ctx.lineTo(eaveRightX - 2, fasciaBotY - Math.max(1.0, rimLw * 0.55));
    ctx.stroke();
  }

  // Fascia end pegs / iron nail studs
  const pegCount = clamp(Math.round(w / 48), 3, 6);
  const pegR = Math.max(1.25, Math.min(2.1, fasciaH * 0.14));
  const pegY = fasciaTopY + fasciaH * 0.34;
  for (let i = 0; i < pegCount; i++) {
    const px = lerp(eaveLeftX + trimW * 1.4, eaveRightX - trimW * 1.4, pegCount === 1 ? 0.5 : i / (pegCount - 1));
    ctx.fillStyle = palette.nail;
    ctx.beginPath();
    ctx.arc(px, pegY, pegR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = palette.nailHighlight;
    ctx.beginPath();
    ctx.arc(px - pegR * 0.25, pegY - pegR * 0.25, pegR * 0.4, 0, Math.PI * 2);
    ctx.fill();
  }

  // Fascia top cool ridge lip highlight
  if (coolStrength > 0.05) {
    ctx.strokeStyle = `rgba(205, 228, 250, ${(0.52 * coolStrength).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.05, rimLw * 0.85);
    ctx.beginPath();
    ctx.moveTo(eaveLeftX + 1, fasciaTopY + Math.max(0.9, rimLw * 0.5));
    ctx.lineTo(eaveRightX - 1, fasciaTopY + Math.max(0.9, rimLw * 0.5));
    ctx.stroke();
  }

  // Fascia outer dark contour
  traceQuad(ctx, fP0, fP1, fP2, fP3);
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = mainLw;
  ctx.stroke();

  // ------------------------------------------------------------------
  // 6. Upper ridge crest bar & cool/warm lit silhouette edges
  // ------------------------------------------------------------------
  const rLeft = topLeftX - 1;
  const rRight = topRightX + 1;
  const ridgeBotY = slopeTopY + ridgeCapH;

  const ridgeGrad = ctx.createLinearGradient(0, y, 0, ridgeBotY);
  ridgeGrad.addColorStop(0, palette.fasciaLit);
  ridgeGrad.addColorStop(1, palette.roofDeep);
  ctx.fillStyle = ridgeGrad;
  ctx.beginPath();
  ctx.moveTo(rLeft, y);
  ctx.lineTo(rRight, y);
  ctx.lineTo(rRight, ridgeBotY);
  ctx.lineTo(rLeft, ridgeBotY);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = mainLw;
  ctx.stroke();

  // Primary outer slope contour (left rake, ridge, right rake)
  ctx.beginPath();
  ctx.moveTo(eaveLeftX, fasciaTopY);
  ctx.lineTo(topLeftX, slopeTopY);
  ctx.lineTo(topRightX, slopeTopY);
  ctx.lineTo(eaveRightX, fasciaTopY);
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = mainLw;
  ctx.stroke();

  // Cool moonlight crest + windward left rake edge highlight (冷暖受光棱边)
  if (coolStrength > 0.05) {
    ctx.strokeStyle = `rgba(216, 235, 255, ${(0.82 * coolStrength).toFixed(3)})`;
    ctx.lineWidth = rimLw;
    ctx.beginPath();
    ctx.moveTo(eaveLeftX + Math.max(1.0, rimLw * 0.65), fasciaTopY - 0.5);
    ctx.lineTo(topLeftX + Math.max(1.0, rimLw * 0.5), y + Math.max(1.0, rimLw * 0.55));
    ctx.lineTo(topRightX - Math.max(1.0, rimLw * 0.5), y + Math.max(1.0, rimLw * 0.55));
    ctx.stroke();
  }

  // Warm subtle rim along right sheltered rake edge
  if (warmStrength > 0.05) {
    ctx.strokeStyle = `rgba(227, 161, 99, ${(0.45 * warmStrength).toFixed(3)})`;
    ctx.lineWidth = Math.max(1.0, rimLw * 0.78);
    ctx.beginPath();
    ctx.moveTo(topRightX - Math.max(1.0, rimLw * 0.4), slopeTopY + 1.5);
    ctx.lineTo(eaveRightX - Math.max(1.0, rimLw * 0.55), fasciaTopY - 1.0);
    ctx.stroke();
  }

  ctx.restore();
}
