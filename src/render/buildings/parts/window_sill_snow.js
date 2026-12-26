/**
 * Atomic Part HB-22: Window Sill Thick Snow Pillow & Small Eave Icicles
 * Renders only:
 *   1. Underside cold blue-gray shadow & ambient bounce band under the sill lip.
 *   2. Delicate, deterministic eave icicles hanging from the overhanging snow lip.
 *   3. Plump, softly undulating snow pillow on the protruding sill with
 *      warm-to-cool gradients, sculpted pillow folds, and crisp lit white rim.
 *
 * Pure ES module, zero-build, Canvas 2D compatible.
 * Never uses canvas blur effects or sub-pixel noise.
 */

function createRng(seed) {
  let s = (Number(seed) || 2207) >>> 0;
  if (s === 0) s = 2207;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

/**
 * Trace a smooth Catmull-Rom spline converted to cubic Beziers.
 */
function traceSmoothCurve(ctx, pts, moveToFirst = false) {
  if (!pts || pts.length < 2) return;
  if (moveToFirst) {
    ctx.moveTo(pts[0].x, pts[0].y);
  }
  if (pts.length === 2) {
    ctx.lineTo(pts[1].x, pts[1].y);
    return;
  }
  const tension = 0.5;
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[i === 0 ? i : i - 1];
    const p1 = pts[i];
    const p2 = pts[i + 1];
    const p3 = pts[i + 2 < pts.length ? i + 2 : i + 1];

    const cp1x = p1.x + ((p2.x - p0.x) * tension) / 3;
    const cp1y = p1.y + ((p2.y - p0.y) * tension) / 3;
    const cp2x = p2.x - ((p3.x - p1.x) * tension) / 3;
    const cp2y = p2.y - ((p3.y - p1.y) * tension) / 3;

    ctx.bezierCurveTo(cp1x, cp1y, cp2x, cp2y, p2.x, p2.y);
  }
}

/**
 * Build plump rounded top crest points for the sill snow pillow.
 */
function buildSnowCrest(leftX, rightX, baseY, pillowH, rng, lobes) {
  const spanW = rightX - leftX;
  const pts = [];
  const count = Math.max(5, lobes * 2 + 1);

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const edge = Math.sin(Math.PI * t);
    const isPeak = i % 2 === 1;

    let hFrac;
    if (i === 0 || i === count - 1) {
      hFrac = 0.22 + rng() * 0.06;
    } else if (isPeak) {
      // Plump rounded snow domes concentrated smoothly across the sill
      hFrac = (0.76 + rng() * 0.24) * (0.70 + 0.30 * edge);
    } else {
      // Shallow saddle dips so the pillow stays full and cushy
      hFrac = (0.56 + rng() * 0.16) * (0.68 + 0.32 * edge);
    }

    const jitterX =
      i === 0 || i === count - 1 ? 0 : (rng() - 0.5) * (spanW / (count * 2.9));

    pts.push({
      x: clamp(leftX + t * spanW + jitterX, leftX, rightX),
      y: baseY - pillowH * clamp(hFrac, 0.20, 1.0),
    });
  }

  return pts;
}

/**
 * Build gently drooping underside lip points where snow pillows spill over the sill edge.
 */
function buildSnowLip(rightX, leftX, lipY, droopMax, rng, scallops) {
  const spanW = rightX - leftX;
  const pts = [];
  const count = Math.max(5, scallops * 2 + 1);

  for (let i = 0; i < count; i++) {
    const t = i / (count - 1);
    const edge = Math.sin(Math.PI * t);
    const isBulge = i % 2 === 1;

    let droop;
    if (i === 0 || i === count - 1) {
      droop = droopMax * (0.12 + rng() * 0.08);
    } else if (isBulge) {
      droop = droopMax * (0.66 + rng() * 0.30) * (0.60 + 0.40 * edge);
    } else {
      droop = droopMax * (0.30 + rng() * 0.18) * (0.58 + 0.42 * edge);
    }

    const jitterX =
      i === 0 || i === count - 1 ? 0 : (rng() - 0.5) * (spanW / (count * 3.1));

    pts.push({
      x: clamp(rightX - t * spanW + jitterX, leftX, rightX),
      y: lipY + droop,
    });
  }

  return pts;
}

/**
 * Evaluate approximate lip Y at a given x by linear interpolation along the lip points.
 */
function sampleLipY(lipPtsAsc, x) {
  if (x <= lipPtsAsc[0].x) return lipPtsAsc[0].y;
  const last = lipPtsAsc[lipPtsAsc.length - 1];
  if (x >= last.x) return last.y;
  for (let i = 0; i < lipPtsAsc.length - 1; i++) {
    const a = lipPtsAsc[i];
    const b = lipPtsAsc[i + 1];
    if (x >= a.x && x <= b.x) {
      const denom = b.x - a.x || 1;
      const t = (x - a.x) / denom;
      return a.y + (b.y - a.y) * t;
    }
  }
  return last.y;
}

/**
 * Trace the closed plump snow pillow silhouette path with rounded cushion shoulders.
 */
function tracePillowPath(ctx, crestPts, lipPtsDesc, leftX, rightX) {
  const firstCrest = crestPts[0];
  const lastCrest = crestPts[crestPts.length - 1];
  const firstLip = lipPtsDesc[0];
  const lastLip = lipPtsDesc[lipPtsDesc.length - 1];

  const rightMidY = (lastCrest.y + firstLip.y) * 0.5;
  const leftMidY = (firstCrest.y + lastLip.y) * 0.5;
  const shoulderPad = 5.5;

  ctx.beginPath();
  ctx.moveTo(firstCrest.x, firstCrest.y);
  traceSmoothCurve(ctx, crestPts, false);
  // Smooth rounded right snow shoulder
  ctx.bezierCurveTo(
    rightX + shoulderPad * 0.55,
    lastCrest.y + 1.5,
    rightX + shoulderPad * 0.9,
    rightMidY + 3.0,
    firstLip.x,
    firstLip.y
  );
  traceSmoothCurve(ctx, lipPtsDesc, false);
  // Smooth rounded left snow shoulder
  ctx.bezierCurveTo(
    leftX - shoulderPad * 0.9,
    leftMidY + 3.0,
    leftX - shoulderPad * 0.55,
    firstCrest.y + 1.5,
    firstCrest.x,
    firstCrest.y
  );
  ctx.closePath();
}

/**
 * Draw the cold blue-gray shadow and ambient bounce band beneath the protruding sill.
 */
function drawUndersideShadowBand(ctx, x, y, w, h, lipY, overhangX, mainLW, minLW, opts) {
  const bandLeft = x - overhangX * 0.45;
  const bandRight = x + w + overhangX * 0.45;
  const topY = lipY + 1.0;
  const bandH = clamp(h * 0.72, 6.5, 19.0);
  const botY = topY + bandH;
  const r = clamp(bandH * 0.42, 3.0, 8.0);

  // Soft cold blue-gray ambient shadow cast below the sill
  const aoGrad = ctx.createLinearGradient(0, topY, 0, botY + bandH * 0.5);
  aoGrad.addColorStop(0, "rgba(24, 42, 74, 0.78)");
  aoGrad.addColorStop(0.5, "rgba(42, 68, 110, 0.46)");
  aoGrad.addColorStop(1, "rgba(18, 32, 60, 0.0)");

  ctx.beginPath();
  ctx.moveTo(bandLeft + r, topY);
  ctx.lineTo(bandRight - r, topY);
  ctx.quadraticCurveTo(bandRight, topY, bandRight, topY + r);
  ctx.quadraticCurveTo(
    bandRight - r * 0.25,
    botY + bandH * 0.35,
    bandRight - r * 1.6,
    botY + bandH * 0.35
  );
  ctx.lineTo(bandLeft + r * 1.6, botY + bandH * 0.35);
  ctx.quadraticCurveTo(
    bandLeft + r * 0.25,
    botY + bandH * 0.35,
    bandLeft,
    topY + r
  );
  ctx.quadraticCurveTo(bandLeft, topY, bandLeft + r, topY);
  ctx.closePath();
  ctx.fillStyle = aoGrad;
  ctx.fill();

  if (opts.showSillLip === false) return;

  // Cold blue-gray sill underside soffit plane clearly emerging beneath the snow lip
  const soffitGrad = ctx.createLinearGradient(bandLeft, topY, bandRight, botY);
  soffitGrad.addColorStop(0, "#3A5278");
  soffitGrad.addColorStop(0.32, "#5D7CA8");
  soffitGrad.addColorStop(0.68, "#4A6791");
  soffitGrad.addColorStop(1, "#31476B");

  const lipLeft = x - overhangX * 0.12;
  const lipRight = x + w + overhangX * 0.12;
  const lipBotY = topY + clamp(h * 0.56, 6.2, 13.5);

  ctx.beginPath();
  ctx.moveTo(lipLeft, topY - 1.5);
  ctx.lineTo(lipRight, topY - 1.5);
  ctx.lineTo(lipRight - 2.2, lipBotY);
  ctx.quadraticCurveTo(
    (lipLeft + lipRight) * 0.5,
    lipBotY + 1.8,
    lipLeft + 2.2,
    lipBotY
  );
  ctx.closePath();
  ctx.fillStyle = soffitGrad;
  ctx.fill();

  // Subtle cold sky-bounce reflection line along the soffit bottom
  ctx.beginPath();
  ctx.moveTo(lipLeft + 4.0, lipBotY - 1.4);
  ctx.quadraticCurveTo(
    (lipLeft + lipRight) * 0.5,
    lipBotY + 0.3,
    lipRight - 4.0,
    lipBotY - 1.4
  );
  ctx.strokeStyle = "rgba(176, 208, 240, 0.64)";
  ctx.lineWidth = Math.max(minLW, mainLW * 0.85);
  ctx.lineCap = "round";
  ctx.stroke();

  // Crisp grounding edge stroke under the soffit
  ctx.beginPath();
  ctx.moveTo(lipLeft + 1.8, lipBotY + 0.1);
  ctx.quadraticCurveTo(
    (lipLeft + lipRight) * 0.5,
    lipBotY + 1.9,
    lipRight - 1.8,
    lipBotY + 0.1
  );
  ctx.strokeStyle = "rgba(24, 38, 64, 0.86)";
  ctx.lineWidth = mainLW;
  ctx.lineCap = "round";
  ctx.stroke();
}

/**
 * Draw delicate translucent eave icicles hanging from the snow lip.
 */
function drawIcicles(ctx, icicles, mainLW, minLW) {
  for (let i = 0; i < icicles.length; i++) {
    const ic = icicles[i];
    const halfW = ic.baseW * 0.5;
    const tipX = ic.x + ic.lean;
    const tipY = ic.y + ic.len;
    const midY = ic.y + ic.len * 0.45;

    const bodyGrad = ctx.createLinearGradient(
      ic.x - halfW,
      ic.y,
      tipX + halfW * 0.6,
      tipY
    );
    bodyGrad.addColorStop(0, "rgba(222, 238, 252, 0.94)");
    bodyGrad.addColorStop(0.32, "rgba(162, 202, 236, 0.88)");
    bodyGrad.addColorStop(0.75, "rgba(102, 146, 198, 0.85)");
    bodyGrad.addColorStop(1, "rgba(200, 228, 252, 0.92)");

    ctx.beginPath();
    ctx.moveTo(ic.x - halfW, ic.y - 1.2);
    ctx.quadraticCurveTo(ic.x - halfW * 0.58, midY, tipX - 0.5, tipY - 0.8);
    ctx.quadraticCurveTo(tipX, tipY + 0.9, tipX + 0.5, tipY - 0.8);
    ctx.quadraticCurveTo(ic.x + halfW * 0.64, midY, ic.x + halfW, ic.y - 1.2);
    ctx.closePath();
    ctx.fillStyle = bodyGrad;
    ctx.fill();

    // Cool translucent contour edge
    ctx.strokeStyle = "rgba(56, 86, 128, 0.68)";
    ctx.lineWidth = Math.max(minLW, mainLW * 0.82);
    ctx.lineJoin = "round";
    ctx.stroke();

    // Left-edge specular glint
    if (ic.len >= 9) {
      const glintTopY = ic.y + 1.8;
      const glintBotY = ic.y + ic.len * 0.72;
      ctx.beginPath();
      ctx.moveTo(ic.x - halfW * 0.34, glintTopY);
      ctx.quadraticCurveTo(
        ic.x - halfW * 0.16,
        (glintTopY + glintBotY) * 0.5,
        tipX - halfW * 0.08 + ic.lean * 0.18,
        glintBotY
      );
      ctx.strokeStyle = "rgba(248, 252, 255, 0.90)";
      ctx.lineWidth = Math.max(minLW, ic.baseW * 0.2);
      ctx.lineCap = "round";
      ctx.stroke();
    }
  }
}

/**
 * Draw the atomic window sill snow pillow and small eave icicles.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{x: number, y: number, w: number, h: number}} sillRect
 * @param {object} [opts]
 * @param {number} [opts.seed=2207]
 * @param {boolean} [opts.isMobile=false]
 * @param {number} [opts.lineWidth]
 * @param {string} [opts.strokeColor='#344E75']
 * @param {number} [opts.warmLight=0.78] - Warm window bounce intensity (0..1)
 * @param {number} [opts.lobes]
 * @param {number} [opts.icicleCount]
 * @param {number} [opts.overhangX]
 * @param {boolean} [opts.showSillLip=true]
 */
export function drawWindowSillSnow(ctx, sillRect, opts = {}) {
  if (!ctx || !sillRect) return;
  const x = Number(sillRect.x);
  const y = Number(sillRect.y);
  const w = Number(sillRect.w);
  const h = Number(sillRect.h);
  if (!Number.isFinite(x) || !Number.isFinite(y) || w <= 0 || h <= 0) return;

  const seed = opts.seed !== undefined ? opts.seed : 2207;
  const rng = createRng(seed);

  const isMobile = Boolean(opts.isMobile);
  const minLineWidth = isMobile ? 1.25 : 1.5;
  const requestedLW = Number(opts.lineWidth);
  const mainLW =
    Number.isFinite(requestedLW) && requestedLW > 0
      ? Math.max(minLineWidth, requestedLW)
      : Math.max(minLineWidth, clamp(h * 0.11, minLineWidth, 1.9));

  const warmLight = clamp(
    opts.warmLight !== undefined ? Number(opts.warmLight) : 0.78,
    0,
    1
  );
  const strokeColor = opts.strokeColor || "#344E75";

  const overhangX =
    opts.overhangX !== undefined
      ? clamp(Number(opts.overhangX), 0, w * 0.25)
      : clamp(w * 0.045, 3.0, 12.0);
  const leftX = x - overhangX;
  const rightX = x + w + overhangX;
  const totalW = rightX - leftX;

  const pillowH = clamp(h * 1.18, 12.0, 38.0);
  const baseY = y + clamp(h * 0.28, 2.0, 8.0);
  const lipY = y + h * 0.62;
  const droopMax = clamp(h * 0.48, 3.8, 11.5);

  const lobes =
    opts.lobes !== undefined
      ? Math.max(2, Math.round(Number(opts.lobes)))
      : clamp(Math.round(w / 36), 3, 6);
  const scallops = Math.max(3, lobes);

  // Pull crest ends gently inward so rounded cushion shoulders wrap cleanly
  const shoulderInset = clamp(totalW * 0.04, 4.0, 8.5);
  const crestPts = buildSnowCrest(
    leftX + shoulderInset,
    rightX - shoulderInset,
    baseY,
    pillowH,
    rng,
    lobes
  );
  const lipPtsDesc = buildSnowLip(
    rightX - shoulderInset * 0.5,
    leftX + shoulderInset * 0.5,
    lipY,
    droopMax,
    rng,
    scallops
  );
  const lipPtsAsc = lipPtsDesc.slice().reverse();

  // Anchor icicles cleanly inside the flat underside of the protruding sill
  const defaultIcicles = clamp(Math.round(w / 36), 3, 6);
  const icicleCount =
    opts.icicleCount !== undefined
      ? Math.max(0, Math.round(Number(opts.icicleCount)))
      : defaultIcicles;

  const icicles = [];
  if (icicleCount > 0) {
    const padX = Math.max(12, totalW * 0.14);
    const usableW = Math.max(1, totalW - padX * 2);
    for (let i = 0; i < icicleCount; i++) {
      const slot = icicleCount === 1 ? 0.5 : i / (icicleCount - 1);
      const jitter = (rng() - 0.5) * (usableW / Math.max(2, icicleCount * 2.0));
      const ix = clamp(leftX + padX + slot * usableW + jitter, leftX + 12, rightX - 12);
      const iy = sampleLipY(lipPtsAsc, ix);

      const scaleBias = i % 3 === 1 ? 1.24 : i % 2 === 0 ? 0.78 : 1.0;
      const len = clamp(h * (0.95 + rng() * 0.90) * scaleBias, 7.5, 32.0);
      const baseW = clamp(len * (0.21 + rng() * 0.08), 3.4, 7.6);
      const lean = (rng() - 0.5) * 1.4;
      icicles.push({ x: ix, y: iy, len, baseW, lean });
    }
  }

  ctx.save();

  // 1. Underside cold blue-gray shadow & ambient bounce band under the sill
  drawUndersideShadowBand(ctx, x, y, w, h, lipY, overhangX, mainLW, minLineWidth, {
    showSillLip: opts.showSillLip,
  });

  // 2. Small eave icicles hanging from the overhanging snow lip
  if (icicles.length > 0) {
    drawIcicles(ctx, icicles, mainLW, minLineWidth);
  }

  // 3. Thick plump snow pillow body with warm-to-cool gradient
  tracePillowPath(ctx, crestPts, lipPtsDesc, leftX, rightX);

  const warmTop =
    warmLight > 0.05
      ? `rgba(255, ${Math.round(249 - warmLight * 4)}, ${Math.round(236 - warmLight * 8)}, 1)`
      : "#F2F7FC";

  const bodyGrad = ctx.createLinearGradient(0, baseY - pillowH, 0, lipY + droopMax);
  bodyGrad.addColorStop(0.0, warmTop);
  bodyGrad.addColorStop(0.30, "#EEF4FB");
  bodyGrad.addColorStop(0.64, "#C2D5EA");
  bodyGrad.addColorStop(0.86, "#90ABC8");
  bodyGrad.addColorStop(1.0, "#6E8AAF");
  ctx.fillStyle = bodyGrad;
  ctx.fill();

  // Clipped internal warm bounce + cool pillow belly shading (broad smooth forms only)
  ctx.save();
  tracePillowPath(ctx, crestPts, lipPtsDesc, leftX, rightX);
  ctx.clip();

  // Warm window-glow reflection wash along the upper-middle snow crest
  if (warmLight > 0.02) {
    const glowCenterX = x + w * 0.48;
    const glowCenterY = baseY - pillowH * 0.90;
    const glowRadius = Math.max(w * 0.56, pillowH * 2.2);
    const warmGrad = ctx.createRadialGradient(
      glowCenterX,
      glowCenterY,
      pillowH * 0.12,
      glowCenterX,
      glowCenterY + pillowH * 0.22,
      glowRadius
    );
    warmGrad.addColorStop(0.0, `rgba(255, 240, 206, ${(0.56 * warmLight).toFixed(3)})`);
    warmGrad.addColorStop(0.55, `rgba(255, 224, 178, ${(0.22 * warmLight).toFixed(3)})`);
    warmGrad.addColorStop(1.0, "rgba(255, 224, 178, 0.0)");
    ctx.fillStyle = warmGrad;
    ctx.fillRect(leftX - 10, baseY - pillowH - 4, totalW + 20, pillowH + droopMax + h + 8);
  }

  // Broad cool blue-gray underside bounce shadow ribbon curving across the lower pillow belly
  const bellyPts = lipPtsAsc.map((p, idx) => {
    const wave = Math.sin(idx * 1.15) * 1.2;
    return { x: p.x, y: p.y - clamp(droopMax * 0.92, 3.8, 9.5) + wave };
  });
  ctx.beginPath();
  ctx.moveTo(leftX - 10, lipY + droopMax + 8);
  ctx.lineTo(leftX - 10, bellyPts[0].y);
  traceSmoothCurve(ctx, bellyPts, false);
  ctx.lineTo(rightX + 10, lipY + droopMax + 8);
  ctx.closePath();
  const coolBellyGrad = ctx.createLinearGradient(0, lipY - droopMax, 0, lipY + droopMax + 2);
  coolBellyGrad.addColorStop(0, "rgba(116, 144, 180, 0.0)");
  coolBellyGrad.addColorStop(0.45, "rgba(96, 126, 168, 0.36)");
  coolBellyGrad.addColorStop(1, "rgba(70, 98, 140, 0.62)");
  ctx.fillStyle = coolBellyGrad;
  ctx.fill();

  // Wide, soft sculpted sub-lobe shading washes integrating valleys into pillow volume
  for (let i = 2; i < crestPts.length - 2; i += 2) {
    const valley = crestPts[i];
    const foldR = clamp(totalW / (lobes * 2.0), 14, 30);
    const valleyGrad = ctx.createRadialGradient(
      valley.x,
      valley.y + foldR * 0.35,
      foldR * 0.08,
      valley.x,
      valley.y + foldR * 0.35,
      foldR
    );
    valleyGrad.addColorStop(0.0, "rgba(128, 158, 196, 0.30)");
    valleyGrad.addColorStop(0.6, "rgba(142, 170, 206, 0.14)");
    valleyGrad.addColorStop(1.0, "rgba(142, 170, 206, 0.0)");
    ctx.fillStyle = valleyGrad;
    ctx.beginPath();
    ctx.arc(valley.x, valley.y + foldR * 0.35, foldR, 0, Math.PI * 2);
    ctx.fill();
  }

  // Broad cool sky-reflected bounce strip right along the inner lower overhang lip
  ctx.beginPath();
  traceSmoothCurve(
    ctx,
    lipPtsAsc.map((p) => ({ x: p.x, y: p.y - 1.8 })),
    true
  );
  ctx.strokeStyle = "rgba(196, 224, 248, 0.46)";
  ctx.lineWidth = Math.max(minLineWidth, clamp(droopMax * 0.28, 1.5, 2.4));
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();

  // Crisp lit white rim hugging the rounded top crest
  const rimPts = crestPts.map((p, idx) => {
    const t = idx / (crestPts.length - 1);
    const dip = Math.sin(Math.PI * t) * 0.8;
    return { x: p.x, y: p.y + 1.2 + dip * 0.15 };
  });
  ctx.beginPath();
  traceSmoothCurve(ctx, rimPts, true);
  ctx.strokeStyle = warmLight > 0.2 ? "rgba(255, 252, 244, 0.96)" : "rgba(244, 249, 255, 0.96)";
  ctx.lineWidth = Math.max(minLineWidth, clamp(mainLW * 1.45, 2.0, 3.0));
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke();

  ctx.restore();

  // 4. Clean grounding outer contour line (desktop >= 1.5px, mobile >= 1.25px)
  tracePillowPath(ctx, crestPts, lipPtsDesc, leftX, rightX);
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = mainLW;
  ctx.lineJoin = "round";
  ctx.lineCap = "round";
  ctx.stroke();

  ctx.restore();
}
