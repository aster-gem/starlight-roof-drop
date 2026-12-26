/**
 * Atomic Part HB-25: Door Porch Struts
 * Renders symmetrical left and right wooden diagonal knee-brace brackets
 * (mortise-and-tenon corbel arms, chamfered diagonal struts, oak dowel pegs)
 * and forged wrought-iron angle brackets with domed rivets, including contact
 * compression shadows and light-facing bevel highlights.
 *
 * Strictly excludes: porch canopy roof/body, snow cap, icicles.
 * Zero-build pure ES module, Canvas 2D compatible, zero shadowBlur.
 */

function createRng(seed) {
  let s = (Number(seed) || 2507) >>> 0;
  if (s === 0) s = 2507;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function resolveLineWidths(opts) {
  const isMobile = Boolean(opts.mobile || opts.isMobile);
  const minMain = isMobile ? 1.25 : 1.5;
  const rawMain = Number(opts.lineWidth);
  const main = Number.isFinite(rawMain) ? Math.max(minMain, rawMain) : isMobile ? 1.35 : 1.7;
  const detail = Math.max(1.0, Math.min(main * 0.78, 1.4));
  const grain = 1.0;
  const highlight = Math.max(1.0, Math.min(main * 0.72, 1.35));
  return { main, detail, grain, highlight, isMobile };
}

/**
 * Draw a filled + stroked polygon from an array of {x, y} points.
 */
function tracePolygon(ctx, pts) {
  if (!pts || pts.length < 3) return;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) {
    ctx.lineTo(pts[i].x, pts[i].y);
  }
  ctx.closePath();
}

/**
 * Draw a rounded rectangle path without relying on ctx.roundRect
 * (ensures broad Canvas 2D + PyCairo replay compatibility).
 */
function traceRoundedRect(ctx, x, y, w, h, r) {
  const cr = Math.min(r, Math.abs(w) * 0.5, Math.abs(h) * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + cr, y);
  ctx.lineTo(x + w - cr, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + cr);
  ctx.lineTo(x + w, y + h - cr);
  ctx.quadraticCurveTo(x + w, y + h, x + w - cr, y + h);
  ctx.lineTo(x + cr, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - cr);
  ctx.lineTo(x, y + cr);
  ctx.quadraticCurveTo(x, y, x + cr, y);
  ctx.closePath();
}

/**
 * Draw a forged domed rivet head at (cx, cy).
 */
function drawRivet(ctx, cx, cy, radius, palette, lw) {
  const r = Math.max(1.6, radius);
  // Subtle underside compression shadow
  ctx.fillStyle = palette.ironShadow;
  ctx.beginPath();
  ctx.arc(cx + 0.5, cy + 0.8, r + 0.4, 0, Math.PI * 2);
  ctx.fill();

  // Domed iron cap
  const grad = ctx.createRadialGradient(cx - r * 0.3, cy - r * 0.35, r * 0.12, cx, cy, r);
  grad.addColorStop(0, palette.ironHighlight);
  grad.addColorStop(0.45, palette.ironMid);
  grad.addColorStop(1, palette.ironDark);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Outline >= 1.0px
  ctx.strokeStyle = palette.ironOutline;
  ctx.lineWidth = lw.grain;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  // Crisp light glint
  if (r >= 2.0) {
    ctx.strokeStyle = palette.ironRim;
    ctx.lineWidth = lw.grain;
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(1.0, r * 0.58), Math.PI * 1.05, Math.PI * 1.55);
    ctx.stroke();
  }
}

/**
 * Draw an oak mortise-and-tenon dowel peg at (cx, cy).
 */
function drawWoodPeg(ctx, cx, cy, radius, palette, lw) {
  const r = Math.max(1.8, radius);
  // Recess shadow ring
  ctx.fillStyle = palette.woodShadowDeep;
  ctx.beginPath();
  ctx.arc(cx, cy + 0.55, r + 0.45, 0, Math.PI * 2);
  ctx.fill();

  // End-grain peg fill
  const grad = ctx.createLinearGradient(cx - r, cy - r, cx + r, cy + r);
  grad.addColorStop(0, palette.woodHighlight);
  grad.addColorStop(0.55, palette.woodMid);
  grad.addColorStop(1, palette.woodDark);
  ctx.fillStyle = grad;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.fill();

  // Crisp dark rim
  ctx.strokeStyle = palette.woodOutline;
  ctx.lineWidth = lw.grain;
  ctx.beginPath();
  ctx.arc(cx, cy, r, 0, Math.PI * 2);
  ctx.stroke();

  // Light-facing bevel crescent
  ctx.strokeStyle = palette.woodRimBright;
  ctx.lineWidth = lw.grain;
  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(1.0, r * 0.56), Math.PI * 1.0, Math.PI * 1.65);
  ctx.stroke();
}

/**
 * Render one symmetrical knee-brace assembly in local coordinates:
 * - Origin (0, 0) is the outer corner under the porch canopy where the
 *   horizontal stub arm meets the underside edge of the canopy.
 * - Positive X points INWARD (toward the doorway center).
 * - Positive Y points DOWNWARD.
 * - Vertical wall cleat sits along X in [armSpan - postW, armSpan].
 * - Horizontal stub arm sits along Y in [0, armH], X in [0, armSpan].
 * - Diagonal chamfered timber strut braces from the lower inner cleat face
 *   up and outward toward the outer underside of the horizontal stub arm.
 *
 * Right bracket is rendered by mirroring around the porch centerline
 * (flipX = -1), with light direction adjusted so both brackets catch
 * a consistent upper-left/top light source while staying symmetrical.
 */
function drawSingleBracket(ctx, geom, palette, lw, rng, sideSign) {
  const {
    armSpan,
    armH,
    postW,
    dropH,
    strutThick,
    chamfer,
  } = geom;

  const postX = armSpan - postW;
  const topArmEndX = 0;

  // ------------------------------------------------------------------
  // 1. Cast / compression shadows directly behind & below the assembly
  // ------------------------------------------------------------------
  ctx.fillStyle = palette.contactShadow;
  // Soft band immediately beneath canopy seat
  ctx.fillRect(topArmEndX - 1.5, -1, armSpan + 3, 4.5);

  // Wall-cleat contact shadow along the inner/back face
  tracePolygon(ctx, [
    { x: postX + postW - 1, y: 0 },
    { x: postX + postW + 3.2, y: 2.5 },
    { x: postX + postW + 3.2, y: dropH + 2.5 },
    { x: postX + 2, y: dropH + 3.0 },
    { x: postX - 1, y: dropH },
  ]);
  ctx.fill();

  // Diagonal strut drop shadow onto wall space
  const sTopOuterX = topArmEndX + clamp(armSpan * 0.14, 5, 11);
  const sTopOuterY = armH - 1.0;
  const sTopInnerX = sTopOuterX + strutThick * 1.18;
  const sTopInnerY = armH - 1.0;
  const sBotOuterX = postX + 1.5;
  const sBotOuterY = dropH - clamp(dropH * 0.13, 6, 12);
  const sBotInnerX = postX + 1.5;
  const sBotInnerY = sBotOuterY - strutThick * 1.15;

  const shadowOffX = sideSign > 0 ? 2.4 : -2.4;
  tracePolygon(ctx, [
    { x: sTopOuterX + shadowOffX, y: sTopOuterY + 3.2 },
    { x: sTopInnerX + shadowOffX, y: sTopInnerY + 3.2 },
    { x: sBotInnerX + shadowOffX * 0.6, y: sBotInnerY + 3.0 },
    { x: sBotOuterX + shadowOffX * 0.6, y: sBotOuterY + 3.0 },
  ]);
  ctx.fill();

  // ------------------------------------------------------------------
  // 2. Diagonal wooden strut (drawn behind mortise shoulders)
  // ------------------------------------------------------------------
  // Compute slight haunched/chamfered belly along the outer diagonal edge
  const outerMidX = (sTopOuterX + sBotOuterX) * 0.5 + strutThick * 0.22;
  const outerMidY = (sTopOuterY + sBotOuterY) * 0.5 - strutThick * 0.16;

  // Inner edge runs cleaner and crisper for structural strength
  const innerMidX = (sTopInnerX + sBotInnerX) * 0.5;
  const innerMidY = (sTopInnerY + sBotInnerY) * 0.5;

  const strutGrad = ctx.createLinearGradient(
    sTopOuterX,
    sTopOuterY,
    sBotInnerX + 6,
    sBotOuterY
  );
  strutGrad.addColorStop(0, palette.woodLight);
  strutGrad.addColorStop(0.42, palette.woodMid);
  strutGrad.addColorStop(1, palette.woodDark);

  ctx.beginPath();
  ctx.moveTo(sTopOuterX, sTopOuterY);
  ctx.lineTo(sTopInnerX, sTopInnerY);
  ctx.quadraticCurveTo(innerMidX, innerMidY, sBotInnerX, sBotInnerY);
  ctx.lineTo(sBotOuterX, sBotOuterY);
  ctx.quadraticCurveTo(outerMidX, outerMidY, sTopOuterX, sTopOuterY);
  ctx.closePath();
  ctx.fillStyle = strutGrad;
  ctx.fill();

  // Dark underside bevel facet inside the strut for volumetric depth
  ctx.save();
  ctx.clip();
  ctx.beginPath();
  ctx.moveTo(sTopOuterX, sTopOuterY);
  ctx.quadraticCurveTo(outerMidX, outerMidY, sBotOuterX, sBotOuterY);
  ctx.lineTo(sBotOuterX + strutThick * 0.55, sBotOuterY - strutThick * 0.42);
  ctx.quadraticCurveTo(
    outerMidX + strutThick * 0.45,
    outerMidY - strutThick * 0.34,
    sTopOuterX + strutThick * 0.55,
    sTopOuterY
  );
  ctx.closePath();
  ctx.fillStyle = palette.woodShadeBand;
  ctx.fill();

  // Deterministic longitudinal wood-grain lines (strictly >= 1.0px)
  const grainCount = 2;
  for (let g = 0; g < grainCount; g++) {
    const f = 0.34 + g * 0.3 + (rng() - 0.5) * 0.06;
    const gx0 = sTopOuterX + (sTopInnerX - sTopOuterX) * f;
    const gy0 = sTopOuterY + 2;
    const gx1 = sBotOuterX + (sBotInnerX - sBotOuterX) * f * 0.5;
    const gy1 = sBotOuterY + (sBotInnerY - sBotOuterY) * f;
    const gmx = (gx0 + gx1) * 0.5 + (rng() - 0.5) * 2.2;
    const gmy = (gy0 + gy1) * 0.5 + (rng() - 0.5) * 2.2;

    ctx.strokeStyle = g === 0 ? palette.woodGrainDark : palette.woodGrainLight;
    ctx.lineWidth = lw.grain;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(gx0, gy0);
    ctx.quadraticCurveTo(gmx, gmy, gx1, gy1);
    ctx.stroke();
  }
  ctx.restore();

  // Light-facing bevel ridge along the upper-inner edge of the diagonal strut
  ctx.strokeStyle = sideSign > 0 ? palette.woodRimBright : palette.woodHighlight;
  ctx.lineWidth = lw.highlight;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(sTopInnerX - 1.4, sTopInnerY + 2.0);
  ctx.quadraticCurveTo(innerMidX - 1.2, innerMidY - 0.8, sBotInnerX - 1.5, sBotInnerY - 1.4);
  ctx.stroke();

  // Crisp strut outer outline
  ctx.beginPath();
  ctx.moveTo(sTopOuterX, sTopOuterY);
  ctx.lineTo(sTopInnerX, sTopInnerY);
  ctx.quadraticCurveTo(innerMidX, innerMidY, sBotInnerX, sBotInnerY);
  ctx.lineTo(sBotOuterX, sBotOuterY);
  ctx.quadraticCurveTo(outerMidX, outerMidY, sTopOuterX, sTopOuterY);
  ctx.closePath();
  ctx.strokeStyle = palette.woodOutline;
  ctx.lineWidth = lw.main;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // ------------------------------------------------------------------
  // 3. Vertical wall cleat / mortise post (with tapered foot)
  // ------------------------------------------------------------------
  const postPts = [
    { x: postX, y: 0 },
    { x: postX + postW, y: 0 },
    { x: postX + postW, y: dropH - chamfer },
    { x: postX + postW - chamfer * 0.55, y: dropH },
    { x: postX + chamfer * 1.1, y: dropH },
    { x: postX, y: dropH - chamfer * 1.25 },
  ];

  const postGrad = ctx.createLinearGradient(postX, 0, postX + postW, 0);
  postGrad.addColorStop(0, palette.woodLight);
  postGrad.addColorStop(0.55, palette.woodMid);
  postGrad.addColorStop(1, palette.woodDark);

  tracePolygon(ctx, postPts);
  ctx.fillStyle = postGrad;
  ctx.fill();

  // Vertical grain & chamfer shadow
  ctx.save();
  ctx.clip();
  // Darkened right face / underside chamfer
  ctx.fillStyle = palette.woodShadeBand;
  ctx.fillRect(postX + postW * 0.68, 0, postW * 0.35, dropH);
  // Top compression shadow where post seats against horizontal arm
  ctx.fillStyle = palette.compressionLine;
  ctx.fillRect(postX, armH - 0.5, postW, 3.2);

  // Subtle vertical wood grain
  const pgX = postX + postW * (0.36 + (rng() - 0.5) * 0.08);
  ctx.strokeStyle = palette.woodGrainDark;
  ctx.lineWidth = lw.grain;
  ctx.beginPath();
  ctx.moveTo(pgX, armH + 3);
  ctx.lineTo(pgX + (rng() - 0.5) * 1.4, dropH - chamfer - 2);
  ctx.stroke();

  // Light-facing edge highlight on outer-left vertical face
  ctx.strokeStyle = sideSign > 0 ? palette.woodRimBright : palette.woodHighlight;
  ctx.lineWidth = lw.highlight;
  ctx.beginPath();
  ctx.moveTo(postX + 1.3, armH + 1.5);
  ctx.lineTo(postX + 1.3, dropH - chamfer * 1.35);
  ctx.stroke();
  ctx.restore();

  tracePolygon(ctx, postPts);
  ctx.strokeStyle = palette.woodOutline;
  ctx.lineWidth = lw.main;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // ------------------------------------------------------------------
  // 4. Horizontal under-canopy stub arm (chamfered corbel tail)
  // ------------------------------------------------------------------
  const armPts = [
    { x: topArmEndX, y: 0 },
    { x: armSpan, y: 0 },
    { x: armSpan, y: armH },
    { x: topArmEndX + chamfer * 1.15, y: armH },
    { x: topArmEndX, y: armH - chamfer * 0.9 },
  ];

  const armGrad = ctx.createLinearGradient(0, 0, 0, armH);
  armGrad.addColorStop(0, palette.woodLight);
  armGrad.addColorStop(0.58, palette.woodMid);
  armGrad.addColorStop(1, palette.woodDark);

  tracePolygon(ctx, armPts);
  ctx.fillStyle = armGrad;
  ctx.fill();

  ctx.save();
  ctx.clip();
  // Compression shadow strip right under canopy seat line (y = 0)
  ctx.fillStyle = palette.compressionLine;
  ctx.fillRect(topArmEndX, 0, armSpan, 2.8);
  // Lower beveled underside shadow
  ctx.fillStyle = palette.woodShadeBand;
  ctx.fillRect(topArmEndX, armH - 3.0, armSpan, 3.2);

  // Horizontal fiber grain
  const agY = armH * (0.48 + (rng() - 0.5) * 0.08);
  ctx.strokeStyle = palette.woodGrainDark;
  ctx.lineWidth = lw.grain;
  ctx.beginPath();
  ctx.moveTo(topArmEndX + chamfer + 1, agY);
  ctx.lineTo(armSpan - postW - 2, agY + (rng() - 0.5) * 1.2);
  ctx.stroke();

  // Crisp light-facing rim along top front edge just below compression shadow
  ctx.strokeStyle = palette.woodRimBright;
  ctx.lineWidth = lw.highlight;
  ctx.beginPath();
  ctx.moveTo(topArmEndX + 1.5, 3.0);
  ctx.lineTo(armSpan - 1.5, 3.0);
  ctx.stroke();
  ctx.restore();

  tracePolygon(ctx, armPts);
  ctx.strokeStyle = palette.woodOutline;
  ctx.lineWidth = lw.main;
  ctx.lineJoin = 'round';
  ctx.stroke();

  // Mortise-and-tenon shoulder notch seam where arm meets post
  ctx.strokeStyle = palette.woodShadowDeep;
  ctx.lineWidth = lw.detail;
  ctx.beginPath();
  ctx.moveTo(postX, 1.5);
  ctx.lineTo(postX, armH - 1.2);
  ctx.stroke();

  // ------------------------------------------------------------------
  // 5. Oak mortise-and-tenon dowel pegs
  // ------------------------------------------------------------------
  const pegR = clamp(Math.min(postW, armH) * 0.16, 1.9, 2.8);
  // Upper tenon peg on the stub arm
  drawWoodPeg(ctx, (sTopOuterX + sTopInnerX) * 0.5, armH * 0.54, pegR, palette, lw);
  // Joint peg at arm-to-post mortise intersection
  drawWoodPeg(ctx, postX + postW * 0.52, armH * 0.54, pegR, palette, lw);
  // ------------------------------------------------------------------
  // 6. Forged wrought-iron angle brackets (`锻铁角码`) + rivets
  // ------------------------------------------------------------------
  const strapT = clamp(Math.min(postW, armH) * 0.42, 4.4, 7.2);
  // Lower tenon peg positioned cleanly above the forged gusset strap
  const lowerPegY = (sBotOuterY + sBotInnerY) * 0.5 - strapT * 0.72;
  drawWoodPeg(ctx, postX + postW * 0.52, lowerPegY, pegR, palette, lw);
  const innerIronSpanX = clamp(armSpan * 0.34, 13, 22);
  const innerIronSpanY = clamp(dropH * 0.28, 13, 22);

  // 6a. Upper inner L-shaped forged corner bracket clasping arm <-> post
  const ironStartX = postX - innerIronSpanX + postW * 0.68;
  const ironCornerX = postX + postW * 0.68;
  const ironTopY = armH - strapT * 0.42;
  const ironBotY = armH + innerIronSpanY - strapT * 0.42;

  // Compression shadow under iron bracket
  tracePolygon(ctx, [
    { x: ironStartX - 1.0, y: ironTopY + 1.2 },
    { x: ironCornerX + 1.2, y: ironTopY + 1.2 },
    { x: ironCornerX + 1.2, y: ironBotY + 1.4 },
    { x: ironCornerX - strapT - 0.8, y: ironBotY + 1.4 },
    { x: ironCornerX - strapT - 0.8, y: ironTopY + strapT + 1.2 },
    { x: ironStartX - 1.0, y: ironTopY + strapT + 1.2 },
  ]);
  ctx.fillStyle = palette.ironShadow;
  ctx.fill();

  const ironGrad = ctx.createLinearGradient(ironStartX, ironTopY, ironCornerX, ironBotY);
  ironGrad.addColorStop(0, palette.ironHighlight);
  ironGrad.addColorStop(0.35, palette.ironMid);
  ironGrad.addColorStop(1, palette.ironDark);

  const lBracketPts = [
    { x: ironStartX, y: ironTopY },
    { x: ironCornerX, y: ironTopY },
    { x: ironCornerX, y: ironBotY },
    { x: ironCornerX - strapT, y: ironBotY },
    { x: ironCornerX - strapT, y: ironTopY + strapT },
    { x: ironStartX, y: ironTopY + strapT },
  ];
  tracePolygon(ctx, lBracketPts);
  ctx.fillStyle = ironGrad;
  ctx.fill();

  // Metallic rim highlight along upper outer iron edge
  ctx.strokeStyle = palette.ironRim;
  ctx.lineWidth = lw.grain;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(ironStartX + 1.4, ironTopY + 1.3);
  ctx.lineTo(ironCornerX - 1.4, ironTopY + 1.3);
  ctx.stroke();

  tracePolygon(ctx, lBracketPts);
  ctx.strokeStyle = palette.ironOutline;
  ctx.lineWidth = lw.detail;
  ctx.lineJoin = 'round';
  ctx.stroke();

  const rivetR = clamp(strapT * 0.28, 1.6, 2.3);
  drawRivet(ctx, ironStartX + strapT * 0.55, ironTopY + strapT * 0.52, rivetR, palette, lw);
  drawRivet(ctx, ironCornerX - strapT * 0.5, ironTopY + strapT * 0.52, rivetR, palette, lw);
  drawRivet(ctx, ironCornerX - strapT * 0.5, ironBotY - strapT * 0.58, rivetR, palette, lw);

  // 6b. Lower forged gusset strap clamping diagonal strut foot to wall cleat
  const lowerStrapW = clamp(postW * 1.18, 10, 18);
  const lowerStrapH = strapT * 1.05;
  const lowerStrapX = postX - lowerStrapW * 0.22;
  const lowerStrapY = sBotOuterY - lowerStrapH * 0.68;

  // Shadow underneath strap
  traceRoundedRect(ctx, lowerStrapX - 0.6, lowerStrapY + 1.3, lowerStrapW + 1.2, lowerStrapH + 0.6, 1.8);
  ctx.fillStyle = palette.ironShadow;
  ctx.fill();

  const strapGrad = ctx.createLinearGradient(
    lowerStrapX,
    lowerStrapY,
    lowerStrapX,
    lowerStrapY + lowerStrapH
  );
  strapGrad.addColorStop(0, palette.ironHighlight);
  strapGrad.addColorStop(0.5, palette.ironMid);
  strapGrad.addColorStop(1, palette.ironDark);

  traceRoundedRect(ctx, lowerStrapX, lowerStrapY, lowerStrapW, lowerStrapH, 1.8);
  ctx.fillStyle = strapGrad;
  ctx.fill();

  // Top metallic catchlight
  ctx.strokeStyle = palette.ironRim;
  ctx.lineWidth = lw.grain;
  ctx.beginPath();
  ctx.moveTo(lowerStrapX + 2.0, lowerStrapY + 1.3);
  ctx.lineTo(lowerStrapX + lowerStrapW - 2.0, lowerStrapY + 1.3);
  ctx.stroke();

  traceRoundedRect(ctx, lowerStrapX, lowerStrapY, lowerStrapW, lowerStrapH, 1.8);
  ctx.strokeStyle = palette.ironOutline;
  ctx.lineWidth = lw.detail;
  ctx.stroke();

  drawRivet(
    ctx,
    lowerStrapX + lowerStrapW * 0.26,
    lowerStrapY + lowerStrapH * 0.52,
    rivetR,
    palette,
    lw
  );
  drawRivet(
    ctx,
    lowerStrapX + lowerStrapW * 0.74,
    lowerStrapY + lowerStrapH * 0.52,
    rivetR,
    palette,
    lw
  );
}

/**
 * Draw symmetrical left & right wooden porch diagonal struts and wrought-iron
 * angle brackets strictly beneath the canopy underside inside `porchRect`.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} porchRect
 * @param {object} [opts]
 * @param {number} [opts.seed=2507] - Deterministic seed for wood grain variation
 * @param {boolean} [opts.mobile=false] - Uses >= 1.25px main outline on mobile (>= 1.5px desktop)
 * @param {number} [opts.lineWidth] - Override main stroke width (clamped to min spec)
 * @param {number} [opts.armSpan] - Horizontal reach of each bracket arm in px
 * @param {number} [opts.dropH] - Vertical height of each bracket cleat in px
 * @param {number} [opts.insetX] - Horizontal inset from porchRect left/right edges
 */
export function drawDoorPorchStruts(ctx, porchRect, opts = {}) {
  if (!ctx || !porchRect) return;
  const x = Number(porchRect.x) || 0;
  const y = Number(porchRect.y) || 0;
  const w = Number(porchRect.w) || 0;
  const h = Number(porchRect.h) || 0;
  if (w < 24 || h < 18) return;

  const rng = createRng(opts.seed ?? 2507);
  const lw = resolveLineWidths(opts);

  const insetX = clamp(opts.insetX ?? w * 0.035, 2, w * 0.14);
  const maxSpan = (w - insetX * 2) * 0.44;
  const armSpan = clamp(opts.armSpan ?? w * 0.27, 22, Math.max(22, maxSpan));
  const dropH = clamp(opts.dropH ?? h * 0.9, 22, Math.max(22, h * 0.98));
  const armH = clamp(opts.armH ?? h * 0.22, 8, Math.min(16, dropH * 0.3));
  const postW = clamp(opts.postW ?? armSpan * 0.24, 8, Math.min(16, armSpan * 0.36));
  const strutThick = clamp(opts.strutThick ?? Math.min(armH, postW) * 0.72, 6, 12);
  const chamfer = clamp(Math.min(armH, postW) * 0.34, 2.5, 5.2);

  const geom = {
    armSpan,
    armH,
    postW,
    dropH,
    strutThick,
    chamfer,
  };

  const palette = {
    woodLight: opts.woodLight ?? '#9A653A',
    woodMid: opts.woodMid ?? '#6D4325',
    woodDark: opts.woodDark ?? '#3F2413',
    woodHighlight: opts.woodHighlight ?? '#C9915C',
    woodRimBright: opts.woodRimBright ?? '#E4B882',
    woodShadeBand: 'rgba(20, 10, 5, 0.38)',
    woodGrainDark: 'rgba(34, 18, 8, 0.65)',
    woodGrainLight: 'rgba(182, 126, 76, 0.42)',
    woodShadowDeep: '#1E1008',
    woodOutline: opts.outlineColor ?? '#150C06',
    compressionLine: 'rgba(12, 8, 6, 0.52)',
    contactShadow: 'rgba(6, 10, 20, 0.46)',
    ironHighlight: '#55657A',
    ironMid: '#2D3746',
    ironDark: '#171D26',
    ironRim: '#9AB2CE',
    ironOutline: '#0B0F16',
    ironShadow: 'rgba(6, 10, 18, 0.45)',
  };

  ctx.save();

  // Left bracket anchored at (x + insetX, y), extending inward (+x)
  ctx.save();
  ctx.translate(x + insetX, y);
  drawSingleBracket(ctx, geom, palette, lw, rng, 1);
  ctx.restore();

  // Right bracket mirrored around x + w - insetX, extending inward (-x)
  ctx.save();
  ctx.translate(x + w - insetX, y);
  ctx.scale(-1, 1);
  drawSingleBracket(ctx, geom, palette, lw, rng, -1);
  ctx.restore();

  ctx.restore();
}
