/**
 * HB-04: Left & right vertical load-bearing corner timber posts and post capitals.
 * Zero-build pure ES module. Canvas 2D native vector paths only.
 * Sole subject: left & right vertical corner posts with stepped post capitals.
 * Strictly NO waist beam, tie beam, horizontal lintel, wall planks, roof, or snow.
 */

const DEFAULT_PALETTE = {
  woodLight: '#9A6B43',
  woodMid: '#6E4628',
  woodDark: '#3E2515',
  woodDeep: '#26150B',
  outline: '#1B0F08',
  capLight: '#A8784E',
  capMid: '#744B2C',
  capDark: '#412615',
  moonWhite: '#F2F7FF',
  moonIce: '#CFE0FA',
  moonRimGlow: 'rgba(186, 214, 250, 0.42)',
  aoCore: 'rgba(10, 10, 18, 0.72)',
  aoSoft: 'rgba(14, 16, 28, 0.34)',
  underCapShadow: 'rgba(12, 8, 12, 0.62)',
  footShadow: 'rgba(10, 10, 18, 0.46)',
  grainDark: 'rgba(30, 16, 8, 0.32)',
  grainLight: 'rgba(208, 172, 134, 0.20)',
  pegDark: '#231309',
  pegLight: '#C89B6E',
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

function tracePoly(ctx, pts) {
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i += 1) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}

function resolvePalette(override) {
  if (!override || typeof override !== 'object') return DEFAULT_PALETTE;
  return { ...DEFAULT_PALETTE, ...override };
}

/**
 * Draw one vertical load-bearing corner timber post with its stepped capital.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {'left'|'right'} side
 * @param {{ x: number, topY: number, bottomY: number, postW: number, aoW: number, capH: number, capOverhang: number }} geom
 * @param {object} palette
 * @param {object} cfg
 * @param {() => number} rng
 */
function drawSingleCornerPost(ctx, side, geom, palette, cfg, rng) {
  const isLeft = side === 'left';
  const { x, topY, bottomY, postW, aoW, capH, capOverhang } = geom;
  const totalH = bottomY - topY;
  if (totalH <= 0) return;

  // Capital splits into upper flared block + lower chamfered neck collar.
  const neckH = Math.max(2, Math.round(capH * 0.34));
  const crownH = Math.max(3, capH - neckH);
  const neckTopY = topY + crownH;
  const shaftTopY = Math.min(bottomY, topY + capH);
  const shaftH = Math.max(0, bottomY - shaftTopY);

  const outerX = isLeft ? x : x + postW;
  const innerX = isLeft ? x + postW : x;
  const inwardDir = isLeft ? 1 : -1;
  const outwardDir = -inwardDir;

  // ------------------------------------------------------------------
  // 1) Inner Ambient Occlusion dark seam (>= 1.5px core + soft edge)
  // ------------------------------------------------------------------
  const aoCoreW = Math.max(1.5, aoW);
  const aoSoftW = Math.max(1.0, aoCoreW * 0.7);
  const aoStartY = topY + Math.min(crownH * 0.4, totalH);
  const aoH = Math.max(0, bottomY - aoStartY);

  if (aoH > 0) {
    // Wider translucent outer falloff strictly inside the wall edge
    const softX = isLeft ? innerX : innerX - (aoCoreW + aoSoftW);
    ctx.fillStyle = palette.aoSoft;
    ctx.fillRect(softX, aoStartY, aoCoreW + aoSoftW, aoH);

    // Core high-contrast AO dark seam right against the post inner face
    const coreX = isLeft ? innerX : innerX - aoCoreW;
    ctx.fillStyle = palette.aoCore;
    ctx.fillRect(coreX, aoStartY, aoCoreW, aoH);
  }

  // ------------------------------------------------------------------
  // 2) Vertical load-bearing timber shaft
  // ------------------------------------------------------------------
  if (shaftH > 0) {
    const shaftGrad = ctx.createLinearGradient(outerX, shaftTopY, innerX, shaftTopY);
    shaftGrad.addColorStop(0.0, palette.woodLight);
    shaftGrad.addColorStop(0.28, palette.woodMid);
    shaftGrad.addColorStop(0.76, palette.woodDark);
    shaftGrad.addColorStop(1.0, palette.woodDeep);

    ctx.fillStyle = shaftGrad;
    ctx.fillRect(x, shaftTopY, postW, shaftH);

    // Clip wood grain, bevel plane, and contact shadows inside the shaft
    ctx.save();
    ctx.beginPath();
    ctx.rect(x, shaftTopY, postW, shaftH);
    ctx.clip();

    // Subtle longitudinal grain lines
    if (cfg.showGrain) {
      const grainCount = Math.max(3, Math.floor(postW * 0.55));
      for (let i = 0; i < grainCount; i += 1) {
        const u = (i + 0.55 + (rng() - 0.5) * 0.35) / grainCount;
        const gx = outerX + inwardDir * postW * u;
        const alphaDark = i % 2 === 0;
        ctx.strokeStyle = alphaDark ? palette.grainDark : palette.grainLight;
        ctx.lineWidth = Math.max(1.0, postW * 0.06);
        ctx.beginPath();
        const wobble = (rng() - 0.5) * Math.max(0.5, postW * 0.08);
        ctx.moveTo(gx, shaftTopY);
        ctx.bezierCurveTo(
          gx + wobble,
          shaftTopY + shaftH * 0.32,
          gx - wobble * 0.8,
          shaftTopY + shaftH * 0.68,
          gx + wobble * 0.3,
          bottomY,
        );
        ctx.stroke();
      }

      // 1-2 short wood check ticks / knots on taller posts
      if (shaftH >= 28 && postW >= 7) {
        const knotCount = shaftH >= 75 ? 2 : 1;
        for (let k = 0; k < knotCount; k += 1) {
          const ky = shaftTopY + shaftH * (0.28 + k * 0.38 + (rng() - 0.5) * 0.08);
          const kx = outerX + inwardDir * (postW * (0.36 + rng() * 0.32));
          ctx.fillStyle = palette.grainDark;
          ctx.beginPath();
          ctx.ellipse(kx, ky, Math.max(0.8, postW * 0.11), Math.max(1.6, postW * 0.24), 0, 0, Math.PI * 2);
          ctx.fill();
        }
      }
    }

    // Crisp outer-face vertical chamfer groove separating lit bevel from shaded core
    const bevelX = outerX + inwardDir * Math.max(1.8, postW * 0.26);
    ctx.strokeStyle = 'rgba(20, 11, 6, 0.34)';
    ctx.lineWidth = 1.0;
    ctx.beginPath();
    ctx.moveTo(bevelX, shaftTopY);
    ctx.lineTo(bevelX, bottomY);
    ctx.stroke();

    // Subtle cool moonlit sheen inside the outer beveled plane
    const sheenW = Math.max(1.2, postW * 0.22);
    const sheenX = isLeft ? x : innerX - sheenW;
    ctx.fillStyle = palette.moonRimGlow;
    ctx.globalAlpha = 0.32 * cfg.moonIntensity;
    ctx.fillRect(sheenX, shaftTopY, sheenW, shaftH);
    ctx.globalAlpha = 1;

    // Under-capital contact shadow band cast down onto the shaft
    const underShadowH = Math.max(2.0, Math.min(5.5, capH * 0.48));
    const underGrad = ctx.createLinearGradient(0, shaftTopY, 0, shaftTopY + underShadowH);
    underGrad.addColorStop(0.0, palette.underCapShadow);
    underGrad.addColorStop(1.0, 'rgba(12, 8, 12, 0)');
    ctx.fillStyle = underGrad;
    ctx.fillRect(x, shaftTopY, postW, underShadowH);

    // Subtle grounding shadow right at the bottom heel where the post bears load
    const footShadowH = Math.max(2.0, Math.min(5.0, shaftH * 0.10));
    const footGrad = ctx.createLinearGradient(0, bottomY - footShadowH, 0, bottomY);
    footGrad.addColorStop(0.0, 'rgba(10, 10, 18, 0)');
    footGrad.addColorStop(1.0, palette.footShadow);
    ctx.fillStyle = footGrad;
    ctx.fillRect(x, bottomY - footShadowH, postW, footShadowH);

    // Mortise-and-tenon wooden pegs (purely decorative timber joinery details)
    if (cfg.showPegs && postW >= 7 && shaftH >= 26) {
      const pegR = Math.max(0.85, Math.min(1.35, postW * 0.10));
      const pegYs = [shaftTopY + Math.max(5.5, postW * 0.65)];
      if (shaftH >= 52) {
        pegYs.push(bottomY - Math.max(6.5, postW * 0.72));
      }
      for (const py of pegYs) {
        const px = outerX + inwardDir * (postW * 0.56);
        ctx.fillStyle = palette.pegDark;
        ctx.beginPath();
        ctx.arc(px, py, pegR, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = palette.pegLight;
        ctx.beginPath();
        ctx.arc(px - outwardDir * pegR * 0.25, py - pegR * 0.25, pegR * 0.42, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    ctx.restore();

    // Crisp shaft perimeter outline (outer sky edge & inner wall edge & bottom)
    ctx.strokeStyle = palette.outline;
    ctx.lineWidth = cfg.mainLw;
    ctx.beginPath();
    ctx.moveTo(x + 0.5, shaftTopY);
    ctx.lineTo(x + 0.5, bottomY - 0.5);
    ctx.lineTo(x + postW - 0.5, bottomY - 0.5);
    ctx.lineTo(x + postW - 0.5, shaftTopY);
    ctx.stroke();
  }

  // ------------------------------------------------------------------
  // 3) Stepped Post Capital (柱帽) - strictly local to this post
  // ------------------------------------------------------------------
  const outerOverhang = capOverhang;
  const innerOverhang = Math.max(1.0, capOverhang * 0.55);

  const neckOuterX = outerX + outwardDir * (outerOverhang * 0.52);
  const neckInnerX = innerX + inwardDir * (innerOverhang * 0.52);
  const crownOuterX = outerX + outwardDir * outerOverhang;
  const crownInnerX = innerX + inwardDir * innerOverhang;

  // Lower neck collar (beveled trapezoidal collar)
  const neckPts = [
    { x: neckOuterX, y: neckTopY },
    { x: neckInnerX, y: neckTopY },
    { x: innerX, y: shaftTopY },
    { x: outerX, y: shaftTopY },
  ];
  const neckGrad = ctx.createLinearGradient(neckOuterX, neckTopY, neckInnerX, neckTopY);
  neckGrad.addColorStop(0.0, palette.capLight);
  neckGrad.addColorStop(0.45, palette.capDark);
  neckGrad.addColorStop(1.0, palette.woodDeep);

  tracePoly(ctx, neckPts);
  ctx.fillStyle = neckGrad;
  ctx.fill();
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = 1.0;
  ctx.stroke();

  // Upper flared capital block (crown cap with subtle chamfered top corners)
  const chamfer = Math.min(1.8, crownH * 0.32, outerOverhang * 0.65);
  const crownPts = [
    { x: crownOuterX - outwardDir * chamfer, y: topY },
    { x: crownInnerX - inwardDir * (chamfer * 0.7), y: topY },
    { x: crownInnerX, y: topY + chamfer * 0.7 },
    { x: crownInnerX, y: neckTopY },
    { x: crownOuterX, y: neckTopY },
    { x: crownOuterX, y: topY + chamfer },
  ];
  const crownGrad = ctx.createLinearGradient(crownOuterX, topY, crownInnerX, topY);
  crownGrad.addColorStop(0.0, palette.capLight);
  crownGrad.addColorStop(0.32, palette.capMid);
  crownGrad.addColorStop(0.82, palette.capDark);
  crownGrad.addColorStop(1.0, palette.woodDeep);

  tracePoly(ctx, crownPts);
  ctx.fillStyle = crownGrad;
  ctx.fill();

  // Subtle horizontal shade stripe under the crown upper lip
  ctx.save();
  tracePoly(ctx, crownPts);
  ctx.clip();
  ctx.fillStyle = 'rgba(14, 9, 12, 0.32)';
  const lipBandH = Math.max(1.0, crownH * 0.30);
  const minCX = Math.min(crownOuterX, crownInnerX);
  const maxCX = Math.max(crownOuterX, crownInnerX);
  ctx.fillRect(minCX, neckTopY - lipBandH, maxCX - minCX, lipBandH);
  ctx.restore();

  // Crisp capital outline
  tracePoly(ctx, crownPts);
  ctx.strokeStyle = palette.outline;
  ctx.lineWidth = cfg.mainLw;
  ctx.stroke();

  // ------------------------------------------------------------------
  // 4) Outer moonlit cold-white rim edge (crisp silhouette on night sky)
  // ------------------------------------------------------------------
  const rimAlpha = Math.max(0.25, Math.min(1, cfg.moonIntensity));
  const rimShaftX = outerX + (isLeft ? 0.85 : -0.85);
  const rimCrownX = crownOuterX + (isLeft ? 0.8 : -0.8);
  const rimNeckX = neckOuterX + (isLeft ? 0.75 : -0.75);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  // Soft crisp inner cold-ice halo stroke (pure vector stroke, zero blur)
  ctx.globalAlpha = 0.55 * rimAlpha;
  ctx.strokeStyle = palette.moonIce;
  ctx.lineWidth = 2.0;
  ctx.beginPath();
  ctx.moveTo(rimShaftX, bottomY - 1.5);
  ctx.lineTo(rimShaftX, shaftTopY + 0.5);
  ctx.stroke();

  // Sharp cold-white vertical highlight along the entire outer shaft edge
  const shaftRimGrad = ctx.createLinearGradient(0, shaftTopY, 0, bottomY);
  shaftRimGrad.addColorStop(0.0, palette.moonWhite);
  shaftRimGrad.addColorStop(0.58, palette.moonIce);
  shaftRimGrad.addColorStop(1.0, 'rgba(207, 224, 250, 0.58)');

  ctx.globalAlpha = 0.96 * rimAlpha;
  ctx.strokeStyle = shaftRimGrad;
  ctx.lineWidth = 1.15;
  ctx.beginPath();
  ctx.moveTo(rimShaftX, shaftTopY + 0.5);
  ctx.lineTo(rimShaftX, bottomY - 1.2);
  ctx.stroke();

  // Continuous cold-white moonlit highlight wrapping capital outer face & top bevel
  ctx.strokeStyle = palette.moonWhite;
  ctx.lineWidth = 1.25;
  ctx.beginPath();
  ctx.moveTo(rimNeckX, shaftTopY - 0.3);
  ctx.lineTo(rimNeckX, neckTopY + 0.3);
  ctx.lineTo(rimCrownX, neckTopY - 0.1);
  ctx.lineTo(rimCrownX, topY + chamfer);
  ctx.lineTo(crownOuterX - outwardDir * chamfer, topY + 0.65);
  ctx.lineTo(crownInnerX - inwardDir * (chamfer * 0.75), topY + 0.65);
  ctx.stroke();

  ctx.restore();
}

/**
 * Draw left and right vertical load-bearing corner timber posts and post capitals.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number, groundY?: number }} bounds
 * @param {object} [opts]
 * @param {number} [opts.postWidth] Post width in px (strictly clamped >= 5px)
 * @param {number} [opts.aoWidth] Inner AO dark seam width in px (strictly clamped >= 1.5px)
 * @param {number} [opts.capHeight] Height of stepped post capital in px
 * @param {number} [opts.capOverhang] Horizontal flare of post capital beyond the post shaft
 * @param {number} [opts.seed=202604] Deterministic PRNG seed for timber grain
 * @param {boolean} [opts.showPegs=true] Whether to draw subtle timber joinery pegs
 * @param {boolean} [opts.showGrain=true] Whether to draw subtle vertical wood grain
 * @param {number} [opts.moonIntensity=1] Multiplier for outer moonlit cold-white rim strength
 * @param {object} [opts.palette] Optional palette overrides
 */
export function drawCornerTimberPosts(ctx, bounds, opts = {}) {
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
  const rng = createRng(opts.seed ?? 202604);

  const requestedPostW = Number(opts.postWidth);
  const autoPostW = Math.round(Math.max(8, Math.min(14, w * 0.085)));
  const postW = Math.max(5, Number.isFinite(requestedPostW) && requestedPostW > 0 ? requestedPostW : autoPostW);

  const requestedAoW = Number(opts.aoWidth);
  const aoW = Math.max(1.5, Number.isFinite(requestedAoW) && requestedAoW > 0 ? requestedAoW : 2.8);

  const requestedCapH = Number(opts.capHeight);
  const capH = Math.max(
    4,
    Math.min(
      Math.max(4, (bottomY - y) * 0.28),
      Number.isFinite(requestedCapH) && requestedCapH > 0 ? requestedCapH : Math.round(Math.max(7, postW * 0.78)),
    ),
  );

  const requestedOverhang = Number(opts.capOverhang);
  const capOverhang = Math.max(
    1.5,
    Number.isFinite(requestedOverhang) && requestedOverhang > 0 ? requestedOverhang : Math.max(2.2, postW * 0.26),
  );

  const isMobile = Boolean(opts.isMobile || opts.mobile || opts.device === 'mobile');
  const cfg = {
    showPegs: opts.showPegs !== false,
    showGrain: opts.showGrain !== false,
    moonIntensity: Number.isFinite(Number(opts.moonIntensity)) ? Number(opts.moonIntensity) : 1,
    mainLw: isMobile ? 1.25 : 1.5,
  };

  ctx.save();
  try {
    // Left vertical load-bearing post + capital
    drawSingleCornerPost(
      ctx,
      'left',
      { x, topY: y, bottomY, postW, aoW, capH, capOverhang },
      palette,
      cfg,
      rng,
    );

    // Right vertical load-bearing post + capital
    drawSingleCornerPost(
      ctx,
      'right',
      { x: x + w - postW, topY: y, bottomY, postW, aoW, capH, capOverhang },
      palette,
      cfg,
      rng,
    );
  } finally {
    ctx.restore();
  }
}
