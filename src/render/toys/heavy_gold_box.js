/**
 * Heavy Gold Box (重锤金盒) — standalone zero-build ES module.
 * Ticket: M30-T01
 * Pure Canvas 2D renderer with no blur-filter shadow properties.
 */

const COLORS = {
  goldLit: '#F2B830',       // 受光金
  goldBase: '#D9931E',      // 本色金
  goldDark: '#9E6312',      // 暗铜
  goldDeep: '#6E4108',      // 铸缝深铜
  goldSpec: '#FFE28A',      // 棱面反光
  creamStroke: '#FFF3D1',   // 1px 奶油高光描边
  brassLit: '#F0CA62',      // 黄铜受光
  brassShade: '#B6831E',    // 黄铜暗部
  brassOutline: '#664209',  // 黄铜包角细边
  rivetSeat: '#573507',     // 铆钉凹座
  rivetDot: '#FFF7DA',      // r=0.8px 铆钉亮点
  ribbonBody: '#C92B34',    // 十字丝带主色
  ribbonLit: '#EA5152',     // 丝带受光脊
  ribbonDark: '#87161E',    // 丝带暗边
  ribbonTrim: '#F7D275',    // 丝带金边
};

/**
 * Trace a symmetric chamfered octagon centered at (0, 0).
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} s Half-width / half-height
 * @param {number} c Corner chamfer inset
 */
function traceChamferOctagon(ctx, s, c) {
  ctx.beginPath();
  ctx.moveTo(-s + c, -s);
  ctx.lineTo(s - c, -s);
  ctx.lineTo(s, -s + c);
  ctx.lineTo(s, s - c);
  ctx.lineTo(s - c, s);
  ctx.lineTo(-s + c, s);
  ctx.lineTo(-s, s - c);
  ctx.lineTo(-s, -s + c);
  ctx.closePath();
}

/**
 * Draw a single L-shaped brass corner bracket (2x4px nominal) with 1 r=0.8px rivet highlight.
 * Anchored flush inside the chamfered bevel corner so it never overhangs the octagon edge.
 * @param {CanvasRenderingContext2D} ctx
 * @param {number} sx -1 (left) or +1 (right)
 * @param {number} sy -1 (top) or +1 (bottom)
 * @param {number} anchor Corner anchor distance from center on both axes
 * @param {number} thick Arm thickness (2px nominal)
 * @param {number} len Arm length (4px nominal)
 */
function drawCornerBracket(ctx, sx, sy, anchor, thick, len) {
  const ox = sx * anchor;
  const oy = sy * anchor;
  const ix = -sx;
  const iy = -sy;

  ctx.save();

  // Subtle recessed seat for crisp metal separation
  ctx.fillStyle = COLORS.brassOutline;
  ctx.beginPath();
  ctx.moveTo(ox, oy);
  ctx.lineTo(ox + ix * len, oy);
  ctx.lineTo(ox + ix * len, oy + iy * thick);
  ctx.lineTo(ox + ix * thick, oy + iy * thick);
  ctx.lineTo(ox + ix * thick, oy + iy * len);
  ctx.lineTo(ox, oy + iy * len);
  ctx.closePath();
  ctx.fill();

  // Inner brass face (lit on top/left corners, shaded on bottom/right)
  const isLitCorner = sx < 0 || sy < 0;
  ctx.fillStyle = isLitCorner ? COLORS.brassLit : COLORS.brassShade;
  const inset = 0.25;
  ctx.beginPath();
  ctx.moveTo(ox + ix * inset, oy + iy * inset);
  ctx.lineTo(ox + ix * (len - inset), oy + iy * inset);
  ctx.lineTo(ox + ix * (len - inset), oy + iy * (thick - inset));
  ctx.lineTo(ox + ix * (thick - inset), oy + iy * (thick - inset));
  ctx.lineTo(ox + ix * (thick - inset), oy + iy * (len - inset));
  ctx.lineTo(ox + ix * inset, oy + iy * (len - inset));
  ctx.closePath();
  ctx.fill();

  // Corner highlight bevel on the elbow
  ctx.strokeStyle = '#FFF0B8';
  ctx.lineWidth = 0.45;
  ctx.beginPath();
  ctx.moveTo(ox + ix * (len - 0.5), oy + iy * 0.45);
  ctx.lineTo(ox + ix * 0.45, oy + iy * 0.45);
  ctx.lineTo(ox + ix * 0.45, oy + iy * (len - 0.5));
  ctx.stroke();

  // Single rivet seat + r=0.8px rivet highlight dot
  const rx = ox + ix * (thick * 0.56);
  const ry = oy + iy * (thick * 0.56);
  ctx.fillStyle = COLORS.rivetSeat;
  ctx.beginPath();
  ctx.arc(rx, ry, 0.95, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = COLORS.rivetDot;
  ctx.beginPath();
  ctx.arc(rx, ry, 0.8, 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Draw the inlaid top cross ribbon clipped cleanly inside the box contour.
 */
function drawCrossRibbon(ctx, s, c, ribbonHalf) {
  ctx.save();
  traceChamferOctagon(ctx, s - 0.4, c);
  ctx.clip();

  // Vertical strap
  ctx.fillStyle = COLORS.ribbonDark;
  ctx.fillRect(-ribbonHalf - 0.6, -s, (ribbonHalf + 0.6) * 2, s * 2);
  ctx.fillStyle = COLORS.ribbonBody;
  ctx.fillRect(-ribbonHalf, -s, ribbonHalf * 2, s * 2);
  ctx.fillStyle = COLORS.ribbonLit;
  ctx.fillRect(-ribbonHalf * 0.34, -s, ribbonHalf * 0.68, s * 2);

  // Horizontal strap
  ctx.fillStyle = COLORS.ribbonDark;
  ctx.fillRect(-s, -ribbonHalf - 0.6, s * 2, (ribbonHalf + 0.6) * 2);
  ctx.fillStyle = COLORS.ribbonBody;
  ctx.fillRect(-s, -ribbonHalf, s * 2, ribbonHalf * 2);
  ctx.fillStyle = COLORS.ribbonLit;
  ctx.fillRect(-s, -ribbonHalf * 0.34, s * 2, ribbonHalf * 0.68);

  // Fine gold piping along both straps
  ctx.strokeStyle = COLORS.ribbonTrim;
  ctx.lineWidth = 0.65;
  ctx.beginPath();
  // Vertical trim lines
  ctx.moveTo(-ribbonHalf + 0.35, -s);
  ctx.lineTo(-ribbonHalf + 0.35, s);
  ctx.moveTo(ribbonHalf - 0.35, -s);
  ctx.lineTo(ribbonHalf - 0.35, s);
  // Horizontal trim lines
  ctx.moveTo(-s, -ribbonHalf + 0.35);
  ctx.lineTo(s, -ribbonHalf + 0.35);
  ctx.moveTo(-s, ribbonHalf - 0.35);
  ctx.lineTo(s, ribbonHalf - 0.35);
  ctx.stroke();

  // Re-establish clean central crossing square seam
  ctx.fillStyle = COLORS.ribbonBody;
  ctx.fillRect(-ribbonHalf + 0.5, -ribbonHalf + 0.5, (ribbonHalf - 0.5) * 2, (ribbonHalf - 0.5) * 2);

  ctx.restore();
}

/**
 * Draw the dual top ribbon tails swaying dynamically with horizontal velocity `vx` and time `t`,
 * plus a compact sculpted center bow knot anchored cleanly above the crossing seam.
 */
function drawBowAndTails(ctx, s, ribbonHalf, vx, vy, t) {
  // Clamp sway so extreme speeds never distort the silhouette
  const clampedVx = Math.max(-260, Math.min(260, Number.isFinite(vx) ? vx : 0));
  const clampedVy = Math.max(-260, Math.min(260, Number.isFinite(vy) ? vy : 0));
  const time = Number.isFinite(t) ? t : 0;

  // Tail drifts opposite to horizontal velocity with gentle harmonic flutter
  const dragX = -clampedVx * 0.042;
  const flutterA = Math.sin(time * 6.2) * (1.2 + Math.abs(clampedVx) * 0.008);
  const flutterB = Math.sin(time * 6.2 - 0.9) * (1.4 + Math.abs(clampedVx) * 0.009);
  const liftY = -Math.max(-3.0, Math.min(3.5, clampedVy * 0.01));

  const knotY = -s * 0.92;
  const tailLen = s * 0.86;
  const tailWidth = Math.max(2.0, ribbonHalf * 0.92);

  ctx.save();

  const drawTail = (side, flutter, lenScale) => {
    const startX = side * 1.1;
    const startY = knotY + 0.4;
    const c1x = startX + side * 3.8 + dragX * 0.45 + flutter * 0.3;
    const c1y = startY - tailLen * 0.42 + liftY * 0.4;
    const endX = startX + side * (5.2 * lenScale) + dragX + flutter;
    const endY = startY - tailLen * lenScale + liftY;
    const angle = Math.atan2(endY - c1y, endX - c1x);
    const nx = -Math.sin(angle) * tailWidth * 0.5;
    const ny = Math.cos(angle) * tailWidth * 0.5;
    const notchDepth = tailWidth * 0.65;
    const mx = endX - Math.cos(angle) * notchDepth;
    const my = endY - Math.sin(angle) * notchDepth;

    ctx.fillStyle = COLORS.ribbonDark;
    ctx.beginPath();
    ctx.moveTo(startX - nx * 0.65, startY - ny * 0.65);
    ctx.quadraticCurveTo(c1x - nx, c1y - ny, endX - nx, endY - ny);
    ctx.lineTo(mx, my);
    ctx.lineTo(endX + nx, endY + ny);
    ctx.quadraticCurveTo(c1x + nx, c1y + ny, startX + nx * 0.65, startY + ny * 0.65);
    ctx.closePath();
    ctx.fill();

    // Inner bright ribbon spine
    ctx.strokeStyle = COLORS.ribbonLit;
    ctx.lineWidth = Math.max(0.9, tailWidth * 0.42);
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(startX, startY);
    ctx.quadraticCurveTo(c1x, c1y, mx, my);
    ctx.stroke();

    // Thin cream-gold edge glint on tail
    ctx.strokeStyle = COLORS.ribbonTrim;
    ctx.lineWidth = 0.5;
    ctx.beginPath();
    ctx.moveTo(startX - nx * 0.5, startY - ny * 0.5);
    ctx.quadraticCurveTo(c1x - nx * 0.85, c1y - ny * 0.85, endX - nx * 0.85, endY - ny * 0.85);
    ctx.stroke();
  };

  // Back-to-front ordering: left tail, right tail
  drawTail(-1, flutterA, 0.96);
  drawTail(1, flutterB, 1.04);

  // Two compact top bow loops resting snugly on the top facet edge
  const drawLoop = (side) => {
    ctx.fillStyle = COLORS.ribbonBody;
    ctx.strokeStyle = COLORS.ribbonDark;
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(0, knotY + 0.8);
    ctx.bezierCurveTo(
      side * 4.8 + dragX * 0.14, knotY - 4.2,
      side * 6.4 + dragX * 0.18, knotY + 0.2,
      side * 2.2, knotY + 1.8
    );
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.strokeStyle = COLORS.ribbonLit;
    ctx.lineWidth = 0.65;
    ctx.beginPath();
    ctx.moveTo(side * 1.1, knotY + 0.1);
    ctx.quadraticCurveTo(side * 3.8 + dragX * 0.1, knotY - 2.0, side * 4.3 + dragX * 0.12, knotY - 0.1);
    ctx.stroke();
  };

  drawLoop(-1);
  drawLoop(1);

  // Central sculpted ribbon knot
  ctx.fillStyle = COLORS.ribbonBody;
  ctx.strokeStyle = COLORS.ribbonTrim;
  ctx.lineWidth = 0.75;
  ctx.beginPath();
  ctx.arc(0, knotY + 0.6, Math.max(2.0, ribbonHalf * 0.86), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  // Knot specular highlight
  ctx.fillStyle = COLORS.ribbonLit;
  ctx.beginPath();
  ctx.arc(-0.55, knotY, Math.max(0.85, ribbonHalf * 0.34), 0, Math.PI * 2);
  ctx.fill();

  ctx.restore();
}

/**
 * Draw a 45° periodic diagonal sheen sweep clipped to the cast gold octagon.
 */
function drawDiagonalSheen(ctx, s, c, t) {
  const time = Number.isFinite(t) ? t : 0;
  const period = 2.6;
  const sweepWindow = 1.05;
  const phase = ((time % period) + period) % period;
  if (phase > sweepWindow) return;

  const p = phase / sweepWindow; // 0 -> 1
  const travel = (p * 2 - 1) * (s * 1.95);

  ctx.save();
  traceChamferOctagon(ctx, s - 0.3, c);
  ctx.clip();

  // 45° diagonal sweep plane
  ctx.rotate(-Math.PI / 4);

  // Broad warm gold sheen band
  ctx.fillStyle = 'rgba(255, 240, 186, 0.28)';
  ctx.fillRect(travel - s * 0.36, -s * 2.2, s * 0.72, s * 4.4);

  // Razor-crisp bright specular core line
  ctx.fillStyle = 'rgba(255, 252, 232, 0.66)';
  ctx.fillRect(travel - s * 0.08, -s * 2.2, s * 0.16, s * 4.4);

  ctx.restore();
}

/**
 * Draw the Heavy Gold Box (重锤金盒).
 *
 * @param {CanvasRenderingContext2D} ctx Canvas 2D context
 * @param {number} x Center X coordinate
 * @param {number} y Center Y coordinate
 * @param {number} r Nominal box radius
 * @param {object} [opts]
 * @param {number} [opts.vx=0] Horizontal velocity (drives ribbon tail sway)
 * @param {number} [opts.vy=0] Vertical velocity (subtle tail lift/drag)
 * @param {number} [opts.t=0] Elapsed time in seconds (drives ribbon flutter & 45° sheen sweep)
 * @param {Function} [opts.glowFn] Optional radial glow helper (ctx, colorKey, x, y, radius, alpha)
 */
export function drawHeavyGoldBox(ctx, x, y, r, opts = {}) {
  const { vx = 0, vy = 0, t = 0, glowFn = null } = opts || {};
  const radius = Math.max(8, Number.isFinite(r) ? r : 16);
  const s = radius * 0.96;
  const c = s * 0.26;
  const innerS = s * 0.72;
  const innerC = innerS * 0.24;
  const ribbonHalf = Math.max(1.8, radius * 0.145);

  // Bracket dimensions locked to 2x4px nominal per spec (scales gently only at extreme radii)
  const bracketScale = radius < 11 ? radius / 11 : radius > 26 ? radius / 26 : 1;
  const bracketThick = 2 * bracketScale;
  const bracketLen = 4 * bracketScale;
  // Flush inside chamfer line: |anchor| + |anchor| = 2s - c
  const bracketAnchor = s - c * 0.5;

  ctx.save();
  ctx.translate(x, y);

  // Optional soft amber backing glow (no blur filters used)
  if (typeof glowFn === 'function') {
    glowFn(ctx, 'amber', 0, 0, radius * 2.2, 0.75);
  }

  // 1. Base chamfered octagon fill (dark bronze base layer)
  traceChamferOctagon(ctx, s, c);
  ctx.fillStyle = COLORS.goldDark;
  ctx.fill();

  // 2. Three distinct shaded cast-gold bevel facets (lit gold #F2B830 / base gold #D9931E / dark bronze #9E6312)
  // Top lit facet
  ctx.fillStyle = COLORS.goldLit;
  ctx.beginPath();
  ctx.moveTo(-s + c, -s);
  ctx.lineTo(s - c, -s);
  ctx.lineTo(innerS - innerC, -innerS);
  ctx.lineTo(-innerS + innerC, -innerS);
  ctx.closePath();
  ctx.fill();

  // Top-left chamfer facet (lit gold)
  ctx.fillStyle = COLORS.goldLit;
  ctx.beginPath();
  ctx.moveTo(-s, -s + c);
  ctx.lineTo(-s + c, -s);
  ctx.lineTo(-innerS + innerC, -innerS);
  ctx.lineTo(-innerS, -innerS + innerC);
  ctx.closePath();
  ctx.fill();

  // Left mid-lit facet (base gold)
  ctx.fillStyle = COLORS.goldBase;
  ctx.beginPath();
  ctx.moveTo(-s, s - c);
  ctx.lineTo(-s, -s + c);
  ctx.lineTo(-innerS, -innerS + innerC);
  ctx.lineTo(-innerS, innerS - innerC);
  ctx.closePath();
  ctx.fill();

  // Top-right chamfer facet (base gold)
  ctx.fillStyle = COLORS.goldBase;
  ctx.beginPath();
  ctx.moveTo(s - c, -s);
  ctx.lineTo(s, -s + c);
  ctx.lineTo(innerS, -innerS + innerC);
  ctx.lineTo(innerS - innerC, -innerS);
  ctx.closePath();
  ctx.fill();

  // Bottom-left chamfer facet (dark bronze)
  ctx.fillStyle = COLORS.goldDark;
  ctx.beginPath();
  ctx.moveTo(-s + c, s);
  ctx.lineTo(-s, s - c);
  ctx.lineTo(-innerS, innerS - innerC);
  ctx.lineTo(-innerS + innerC, innerS);
  ctx.closePath();
  ctx.fill();

  // Right facet (dark bronze)
  ctx.fillStyle = COLORS.goldDark;
  ctx.beginPath();
  ctx.moveTo(s, -s + c);
  ctx.lineTo(s, s - c);
  ctx.lineTo(innerS, innerS - innerC);
  ctx.lineTo(innerS, -innerS + innerC);
  ctx.closePath();
  ctx.fill();

  // Bottom facet (dark bronze)
  ctx.fillStyle = COLORS.goldDark;
  ctx.beginPath();
  ctx.moveTo(s - c, s);
  ctx.lineTo(-s + c, s);
  ctx.lineTo(-innerS + innerC, innerS);
  ctx.lineTo(innerS - innerC, innerS);
  ctx.closePath();
  ctx.fill();

  // Central cast-gold plate (base gold with warm lit upper-left diagonal highlight)
  traceChamferOctagon(ctx, innerS, innerC);
  ctx.fillStyle = COLORS.goldBase;
  ctx.fill();

  ctx.fillStyle = COLORS.goldLit;
  ctx.beginPath();
  ctx.moveTo(-innerS + innerC, -innerS);
  ctx.lineTo(innerS - innerC, -innerS);
  ctx.lineTo(innerS * 0.12, -innerS * 0.12);
  ctx.lineTo(-innerS, innerS - innerC);
  ctx.lineTo(-innerS, -innerS + innerC);
  ctx.closePath();
  ctx.fill();

  // Recessed groove line separating outer bevel frame and inner bullion plate
  traceChamferOctagon(ctx, innerS, innerC);
  ctx.strokeStyle = COLORS.goldDeep;
  ctx.lineWidth = 0.75;
  ctx.stroke();

  // 3. Cross ribbon inlaid along X=0 and Y=0 axes (clipped cleanly inside outer octagon)
  drawCrossRibbon(ctx, s, c, ribbonHalf);

  // 4. Four L-shaped brass corner brackets (2x4px) each with 1 r=0.8px rivet highlight
  drawCornerBracket(ctx, -1, -1, bracketAnchor, bracketThick, bracketLen);
  drawCornerBracket(ctx, 1, -1, bracketAnchor, bracketThick, bracketLen);
  drawCornerBracket(ctx, 1, 1, bracketAnchor, bracketThick, bracketLen);
  drawCornerBracket(ctx, -1, 1, bracketAnchor, bracketThick, bracketLen);

  // 5. 45° periodic diagonal sheen sweep band
  drawDiagonalSheen(ctx, s, c, t);

  // 6. Outer 1px cream highlight stroke (keeps silhouette razor-crisp)
  traceChamferOctagon(ctx, s, c);
  ctx.strokeStyle = COLORS.creamStroke;
  ctx.lineWidth = 1;
  ctx.lineJoin = 'miter';
  ctx.stroke();

  // 7. Top bow knot & dual ribbon tails swaying with horizontal velocity vx
  drawBowAndTails(ctx, s, ribbonHalf, vx, vy, t);

  ctx.restore();
}
