/**
 * HB-09: Recessed Outer Window Frame & Inner Dark Rabbet Groove.
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 * Sole subject: thick recessed outer frame (>= 2px), inner dark rabbet groove,
 * and cold moonlit top rail rim highlight.
 * Strictly NO mullions, muntins, crossbars, glass panes, curtains, shutters, or snow.
 */

const PALETTE_PRESETS = {
  timber: {
    outerLine: '#150C08',
    outerAo: 'rgba(8, 10, 20, 0.56)',
    outerAoSoft: 'rgba(12, 16, 30, 0.24)',
    topLit: '#8B6244',
    topMid: '#68462E',
    topDark: '#3E2718',
    leftLit: '#7A5439',
    leftMid: '#583A26',
    leftDark: '#342014',
    rightLit: '#5D3F2A',
    rightMid: '#432C1D',
    rightDark: '#26170F',
    bottomLit: '#735139',
    bottomMid: '#4F3523',
    bottomDark: '#2B1B11',
    miterDark: 'rgba(18, 10, 6, 0.68)',
    miterLight: 'rgba(210, 182, 152, 0.22)',
    grainDark: 'rgba(24, 13, 7, 0.30)',
    grainLight: 'rgba(212, 184, 154, 0.17)',
    recessOuter: '#22150E',
    recessDeep: '#0D090B',
    recessRimCool: 'rgba(154, 188, 232, 0.34)',
    recessBounceBottom: 'rgba(104, 128, 166, 0.24)',
    recessBounceRight: 'rgba(92, 114, 148, 0.18)',
    bevelLight: 'rgba(205, 224, 250, 0.34)',
    bevelDark: 'rgba(12, 8, 10, 0.58)',
    moonWhite: '#F2F8FF',
    moonIce: '#C7DDFB',
    moonGlow: 'rgba(168, 204, 250, 0.34)',
    pegDark: '#1E1109',
    pegLight: '#B89068',
  },
  walnut: {
    outerLine: '#120A07',
    outerAo: 'rgba(8, 10, 20, 0.60)',
    outerAoSoft: 'rgba(12, 16, 30, 0.26)',
    topLit: '#734F36',
    topMid: '#543825',
    topDark: '#301F14',
    leftLit: '#65452F',
    leftMid: '#493020',
    leftDark: '#2A1B11',
    rightLit: '#4C3323',
    rightMid: '#362317',
    rightDark: '#1F130D',
    bottomLit: '#5E412D',
    bottomMid: '#412B1E',
    bottomDark: '#22160F',
    miterDark: 'rgba(15, 8, 5, 0.72)',
    miterLight: 'rgba(196, 168, 142, 0.18)',
    grainDark: 'rgba(20, 11, 6, 0.34)',
    grainLight: 'rgba(196, 168, 140, 0.14)',
    recessOuter: '#1C110B',
    recessDeep: '#0B080A',
    recessRimCool: 'rgba(148, 182, 228, 0.32)',
    recessBounceBottom: 'rgba(96, 120, 158, 0.22)',
    recessBounceRight: 'rgba(86, 106, 140, 0.16)',
    bevelLight: 'rgba(200, 220, 248, 0.32)',
    bevelDark: 'rgba(10, 6, 9, 0.62)',
    moonWhite: '#EEF6FF',
    moonIce: '#BFD8FA',
    moonGlow: 'rgba(158, 196, 248, 0.32)',
    pegDark: '#180D07',
    pegLight: '#A47E5A',
  },
  slate: {
    outerLine: '#10141D',
    outerAo: 'rgba(6, 8, 18, 0.62)',
    outerAoSoft: 'rgba(10, 14, 28, 0.28)',
    topLit: '#6E7D96',
    topMid: '#4F5C72',
    topDark: '#30394A',
    leftLit: '#617087',
    leftMid: '#455166',
    leftDark: '#283140',
    rightLit: '#4B576C',
    rightMid: '#363F50',
    rightDark: '#1E2430',
    bottomLit: '#5A677D',
    bottomMid: '#404A5C',
    bottomDark: '#242B37',
    miterDark: 'rgba(10, 13, 22, 0.72)',
    miterLight: 'rgba(202, 220, 248, 0.24)',
    grainDark: 'rgba(16, 20, 32, 0.28)',
    grainLight: 'rgba(206, 224, 250, 0.18)',
    recessOuter: '#1A202D',
    recessDeep: '#090C14',
    recessRimCool: 'rgba(166, 200, 244, 0.38)',
    recessBounceBottom: 'rgba(116, 142, 184, 0.26)',
    recessBounceRight: 'rgba(100, 124, 162, 0.20)',
    bevelLight: 'rgba(218, 234, 255, 0.38)',
    bevelDark: 'rgba(8, 11, 18, 0.62)',
    moonWhite: '#F5FAFF',
    moonIce: '#CFE4FF',
    moonGlow: 'rgba(176, 212, 255, 0.38)',
    pegDark: '#151A24',
    pegLight: '#9FB2CE',
  },
};

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function createRng(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (Math.imul(1664525, s) + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function traceRoundedRect(ctx, x, y, w, h, r) {
  const rad = Math.max(0, Math.min(r, w * 0.5, h * 0.5));
  if (rad <= 0.01) {
    ctx.rect(x, y, w, h);
    return;
  }
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.arcTo(x + w, y, x + w, y + rad, rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.arcTo(x + w, y + h, x + w - rad, y + h, rad);
  ctx.lineTo(x + rad, y + h);
  ctx.arcTo(x, y + h, x, y + h - rad, rad);
  ctx.lineTo(x, y + rad);
  ctx.arcTo(x, y, x + rad, y, rad);
  ctx.closePath();
}

function traceRectCounterClockwise(ctx, x, y, w, h) {
  ctx.moveTo(x, y);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x + w, y);
  ctx.closePath();
}

function traceHollowFrame(ctx, ox, oy, ow, oh, ix, iy, iw, ih, outerRadius) {
  ctx.beginPath();
  traceRoundedRect(ctx, ox, oy, ow, oh, outerRadius);
  traceRectCounterClockwise(ctx, ix, iy, iw, ih);
}

/**
 * Draw the recessed outer window frame, inner dark rabbet groove, and moonlit top edge.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} anchor
 * @param {object} [opts]
 * @param {number} [opts.thickness] - Frame rail thickness in px (enforced >= 2)
 * @param {number} [opts.rabbet] - Inner dark groove width in px
 * @param {number} [opts.cornerRadius] - Outer corner radius in px
 * @param {number} [opts.seed] - Deterministic seed for subtle grain / weathering
 * @param {'timber'|'walnut'|'slate'} [opts.tone] - Palette preset
 * @param {object} [opts.palette] - Optional palette color overrides
 * @param {number} [opts.moonIntensity] - 0..1 intensity of cold top edge highlight
 * @param {boolean} [opts.showPegs] - Subtle corner joinery pegs when frame is thick enough
 */
export function drawWindowOuterFrame(ctx, anchor, opts = {}) {
  if (!ctx || !anchor) return;
  const x = Number(anchor.x);
  const y = Number(anchor.y);
  const w = Number(anchor.w);
  const h = Number(anchor.h);
  if (!Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h) || w < 6 || h < 6) return;

  const isMobile = Boolean(opts.isMobile || opts.mobile || opts.device === 'mobile');
  const mainLw = isMobile ? 1.25 : 1.5;

  const basePreset = PALETTE_PRESETS[opts.tone] || PALETTE_PRESETS.timber;
  const pal = opts.palette ? { ...basePreset, ...opts.palette } : basePreset;

  const minDim = Math.min(w, h);
  const autoThick = clamp(Math.round(minDim * 0.145), 2, 12);
  const maxAllowedThick = Math.max(2, Math.floor(minDim * 0.34));
  const thickness = clamp(
    opts.thickness !== undefined ? Number(opts.thickness) : autoThick,
    2,
    maxAllowedThick
  );

  // Inner rabbet (dark recessed step) occupies the innermost slice of the frame band.
  const autoRabbet = clamp(thickness * 0.34, 1.0, 4.2);
  const rabbet = clamp(
    opts.rabbet !== undefined ? Number(opts.rabbet) : autoRabbet,
    0.8,
    Math.max(0.8, thickness - 1.1)
  );

  const outerRadius = clamp(
    opts.cornerRadius !== undefined ? Number(opts.cornerRadius) : Math.min(2.6, thickness * 0.36),
    0,
    thickness * 0.6
  );

  const moonIntensity = clamp(opts.moonIntensity !== undefined ? Number(opts.moonIntensity) : 1.0, 0, 1.35);
  const seed = opts.seed !== undefined ? Number(opts.seed) : Math.round(x * 13 + y * 31 + w * 7 + h * 17);
  const rng = createRng(seed);
  const showPegs = opts.showPegs !== undefined ? Boolean(opts.showPegs) : thickness >= 4.2;

  // Derived coordinates:
  // Outer frame rectangle: (x, y, w, h)
  // Main face inner edge (outer lip of rabbet): (mx, my, mw, mh)
  // Opening inner edge (bottom of rabbet groove): (ix, iy, iw, ih)
  const faceW = thickness - rabbet;
  const ix = x + thickness;
  const iy = y + thickness;
  const iw = Math.max(1, w - thickness * 2);
  const ih = Math.max(1, h - thickness * 2);

  const mx = x + faceW;
  const my = y + faceW;
  const mw = Math.max(2, w - faceW * 2);
  const mh = Math.max(2, h - faceW * 2);

  ctx.save();
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';

  // 1. Soft outer ambient occlusion pocket against the surrounding wall (no blur APIs).
  const aoPad = clamp(thickness * 0.48, 1.4, 4.5);
  ctx.save();
  traceHollowFrame(ctx, x - aoPad, y - aoPad * 0.65, w + aoPad * 2, h + aoPad * 1.9, x, y, w, h, outerRadius + aoPad * 0.6);
  ctx.fillStyle = pal.outerAoSoft;
  ctx.fill('evenodd');

  const aoTight = clamp(thickness * 0.22, 0.8, 2.0);
  traceHollowFrame(ctx, x - aoTight, y - aoTight * 0.5, w + aoTight * 2, h + aoTight * 1.5, x, y, w, h, outerRadius + aoTight * 0.4);
  ctx.fillStyle = pal.outerAo;
  ctx.fill('evenodd');
  ctx.restore();

  // 2. Base outer frame hollow silhouette (strictly keeps interior opening transparent).
  ctx.save();
  traceHollowFrame(ctx, x, y, w, h, ix, iy, iw, ih, outerRadius);
  ctx.clip('evenodd');

  // 2a. Four mitered rail faces with distinct starlight directional shading.
  // Top rail (receives coolest overhead moonlight)
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x + w, y);
  ctx.lineTo(mx + mw, my);
  ctx.lineTo(mx, my);
  ctx.closePath();
  const topGrad = ctx.createLinearGradient(0, y, 0, my);
  topGrad.addColorStop(0, pal.topLit);
  topGrad.addColorStop(0.52, pal.topMid);
  topGrad.addColorStop(1, pal.topDark);
  ctx.fillStyle = topGrad;
  ctx.fill();

  // Left jamb (glancing cold-neutral light)
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(mx, my);
  ctx.lineTo(mx, my + mh);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  const leftGrad = ctx.createLinearGradient(x, 0, mx, 0);
  leftGrad.addColorStop(0, pal.leftLit);
  leftGrad.addColorStop(0.55, pal.leftMid);
  leftGrad.addColorStop(1, pal.leftDark);
  ctx.fillStyle = leftGrad;
  ctx.fill();

  // Right jamb (deep shadow side)
  ctx.beginPath();
  ctx.moveTo(x + w, y);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(mx + mw, my + mh);
  ctx.lineTo(mx + mw, my);
  ctx.closePath();
  const rightGrad = ctx.createLinearGradient(mx + mw, 0, x + w, 0);
  rightGrad.addColorStop(0, pal.rightDark);
  rightGrad.addColorStop(0.45, pal.rightMid);
  rightGrad.addColorStop(1, pal.rightLit);
  ctx.fillStyle = rightGrad;
  ctx.fill();

  // Bottom sill rail (slight upward cool bounce on its top face)
  ctx.beginPath();
  ctx.moveTo(mx, my + mh);
  ctx.lineTo(mx + mw, my + mh);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.closePath();
  const bottomGrad = ctx.createLinearGradient(0, my + mh, 0, y + h);
  bottomGrad.addColorStop(0, pal.bottomLit);
  bottomGrad.addColorStop(0.48, pal.bottomMid);
  bottomGrad.addColorStop(1, pal.bottomDark);
  ctx.fillStyle = bottomGrad;
  ctx.fill();

  // 2b. Subtle recessed outer bevel band around the face perimeter to read as thick carved timber.
  const bevelInset = clamp(faceW * 0.24, 0.7, 2.2);
  ctx.lineWidth = clamp(faceW * 0.14, 1.0, 1.4);
  ctx.strokeStyle = pal.bevelDark;
  ctx.beginPath();
  ctx.rect(x + bevelInset, y + bevelInset, w - bevelInset * 2, h - bevelInset * 2);
  ctx.stroke();

  ctx.lineWidth = clamp(faceW * 0.10, 1.0, 1.2);
  ctx.strokeStyle = pal.bevelLight;
  ctx.beginPath();
  ctx.moveTo(x + bevelInset + 0.4, y + bevelInset + 0.4);
  ctx.lineTo(x + w - bevelInset - 0.4, y + bevelInset + 0.4);
  ctx.moveTo(x + bevelInset + 0.4, y + bevelInset + 0.4);
  ctx.lineTo(x + bevelInset + 0.4, y + h - bevelInset - 0.4);
  ctx.stroke();

  // 2c. Deterministic timber grain strokes running along each rail.
  const grainLines = clamp(Math.floor(faceW / 1.5), 1, 5);
  for (let i = 0; i < grainLines; i++) {
    const t = (i + 0.55 + (rng() - 0.5) * 0.22) / grainLines;
    const offset = t * faceW;
    const gw = clamp(1.0 + rng() * 0.25, 1.0, 1.25);
    ctx.lineWidth = gw;
    ctx.strokeStyle = i % 2 === 0 ? pal.grainDark : pal.grainLight;

    // Top rail horizontal grain
    const ty = y + offset;
    const wobbleT = (rng() - 0.5) * 0.5;
    ctx.beginPath();
    ctx.moveTo(x + offset * 0.4, ty);
    ctx.quadraticCurveTo(x + w * 0.5, ty + wobbleT, x + w - offset * 0.4, ty - wobbleT * 0.5);
    ctx.stroke();

    // Bottom rail horizontal grain
    const by = y + h - offset;
    const wobbleB = (rng() - 0.5) * 0.5;
    ctx.beginPath();
    ctx.moveTo(x + offset * 0.4, by);
    ctx.quadraticCurveTo(x + w * 0.5, by + wobbleB, x + w - offset * 0.4, by - wobbleB * 0.5);
    ctx.stroke();

    // Left jamb vertical grain
    const lx = x + offset;
    const wobbleL = (rng() - 0.5) * 0.5;
    ctx.beginPath();
    ctx.moveTo(lx, y + offset * 0.4);
    ctx.quadraticCurveTo(lx + wobbleL, y + h * 0.5, lx - wobbleL * 0.5, y + h - offset * 0.4);
    ctx.stroke();

    // Right jamb vertical grain
    const rx = x + w - offset;
    const wobbleR = (rng() - 0.5) * 0.5;
    ctx.beginPath();
    ctx.moveTo(rx, y + offset * 0.4);
    ctx.quadraticCurveTo(rx + wobbleR, y + h * 0.5, rx - wobbleR * 0.5, y + h - offset * 0.4);
    ctx.stroke();
  }

  // 2d. Four 45-degree miter joinery seam lines with paired dark/light bevel.
  const drawMiter = (x0, y0, x1, y1, lx, ly) => {
    ctx.strokeStyle = pal.miterDark;
    ctx.lineWidth = clamp(thickness * 0.10, 1.0, 1.35);
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();

    ctx.strokeStyle = pal.miterLight;
    ctx.lineWidth = clamp(thickness * 0.06, 1.0, 1.15);
    ctx.beginPath();
    ctx.moveTo(x0 + lx, y0 + ly);
    ctx.lineTo(x1 + lx, y1 + ly);
    ctx.stroke();
  };
  drawMiter(x, y, mx, my, -0.55, 0.55);
  drawMiter(x + w, y, mx + mw, my, 0.55, 0.55);
  drawMiter(x, y + h, mx, my + mh, -0.55, -0.55);
  drawMiter(x + w, y + h, mx + mw, my + mh, 0.55, -0.55);

  // 2e. Optional subtle corner joinery pegs inside the thick rail faces.
  if (showPegs) {
    const pegR = clamp(faceW * 0.13, 0.65, 1.45);
    const pd = faceW * 0.52;
    const pegs = [
      [x + pd * 1.45, y + pd],
      [x + w - pd * 1.45, y + pd],
      [x + pd * 1.45, y + h - pd],
      [x + w - pd * 1.45, y + h - pd],
    ];
    for (const [px, py] of pegs) {
      ctx.beginPath();
      ctx.arc(px, py + pegR * 0.18, pegR * 1.15, 0, Math.PI * 2);
      ctx.fillStyle = pal.pegLight;
      ctx.globalAlpha = 0.28;
      ctx.fill();

      ctx.beginPath();
      ctx.arc(px, py, pegR, 0, Math.PI * 2);
      ctx.fillStyle = pal.pegDark;
      ctx.globalAlpha = 0.88;
      ctx.fill();
    }
    ctx.globalAlpha = 1;
  }

  // 3. Inner dark rabbet groove (deep recessed inner channel along all 4 sides).
  // Top inner reveal (deepest cast shadow)
  ctx.beginPath();
  ctx.moveTo(mx, my);
  ctx.lineTo(mx + mw, my);
  ctx.lineTo(ix + iw, iy);
  ctx.lineTo(ix, iy);
  ctx.closePath();
  const rabTop = ctx.createLinearGradient(0, my, 0, iy);
  rabTop.addColorStop(0, pal.recessOuter);
  rabTop.addColorStop(0.45, pal.recessDeep);
  rabTop.addColorStop(1, '#070507');
  ctx.fillStyle = rabTop;
  ctx.fill();

  // Left inner reveal
  ctx.beginPath();
  ctx.moveTo(mx, my);
  ctx.lineTo(ix, iy);
  ctx.lineTo(ix, iy + ih);
  ctx.lineTo(mx, my + mh);
  ctx.closePath();
  const rabLeft = ctx.createLinearGradient(mx, 0, ix, 0);
  rabLeft.addColorStop(0, pal.recessOuter);
  rabLeft.addColorStop(0.5, pal.recessDeep);
  rabLeft.addColorStop(1, '#090709');
  ctx.fillStyle = rabLeft;
  ctx.fill();

  // Right inner reveal (subtle cool starlight bounce toward the outer lip)
  ctx.beginPath();
  ctx.moveTo(mx + mw, my);
  ctx.lineTo(mx + mw, my + mh);
  ctx.lineTo(ix + iw, iy + ih);
  ctx.lineTo(ix + iw, iy);
  ctx.closePath();
  const rabRight = ctx.createLinearGradient(ix + iw, 0, mx + mw, 0);
  rabRight.addColorStop(0, '#0C090D');
  rabRight.addColorStop(0.65, pal.recessOuter);
  rabRight.addColorStop(1, '#2D211A');
  ctx.fillStyle = rabRight;
  ctx.fill();

  // Bottom inner reveal (catches subtle cool upward edge catch)
  ctx.beginPath();
  ctx.moveTo(ix, iy + ih);
  ctx.lineTo(ix + iw, iy + ih);
  ctx.lineTo(mx + mw, my + mh);
  ctx.lineTo(mx, my + mh);
  ctx.closePath();
  const rabBot = ctx.createLinearGradient(0, iy + ih, 0, my + mh);
  rabBot.addColorStop(0, '#0B090E');
  rabBot.addColorStop(0.58, pal.recessOuter);
  rabBot.addColorStop(1, '#362821');
  ctx.fillStyle = rabBot;
  ctx.fill();

  // Soft cool bounce highlight along inner bottom and right lips of the rabbet.
  ctx.strokeStyle = pal.recessBounceBottom;
  ctx.lineWidth = clamp(rabbet * 0.28, 1.0, 1.25);
  ctx.beginPath();
  ctx.moveTo(mx + 0.5, my + mh - 0.35);
  ctx.lineTo(mx + mw - 0.5, my + mh - 0.35);
  ctx.stroke();

  ctx.strokeStyle = pal.recessBounceRight;
  ctx.lineWidth = clamp(rabbet * 0.22, 1.0, 1.2);
  ctx.beginPath();
  ctx.moveTo(mx + mw - 0.35, my + 0.5);
  ctx.lineTo(mx + mw - 0.35, my + mh - 0.5);
  ctx.stroke();

  // Crisp rabbet step edge line (reads strongly at 1x and 4x).
  ctx.strokeStyle = pal.outerLine;
  ctx.lineWidth = clamp(thickness * 0.13, mainLw, 1.8);
  ctx.beginPath();
  ctx.rect(mx, my, mw, mh);
  ctx.stroke();

  // 4. Cold bright moonlit top rail ridge highlight (inside the clipped frame silhouette).
  if (moonIntensity > 0.01) {
    const sheenH = clamp(faceW * 0.42, 1.0, 3.6);
    const sheenGrad = ctx.createLinearGradient(0, y, 0, y + sheenH);
    sheenGrad.addColorStop(0, pal.moonGlow);
    sheenGrad.addColorStop(1, 'rgba(168, 204, 250, 0)');
    ctx.globalAlpha = clamp(0.85 * moonIntensity, 0, 1);
    ctx.fillStyle = sheenGrad;
    ctx.fillRect(x, y, w, sheenH);

    // Secondary cool ice band hugging the top bevel edge.
    const bandY = y + clamp(thickness * 0.08, 0.45, 1.0);
    ctx.strokeStyle = pal.moonIce;
    ctx.lineWidth = clamp(thickness * 0.19, mainLw, 2.2);
    ctx.globalAlpha = clamp(0.76 * moonIntensity, 0, 1);
    ctx.beginPath();
    ctx.moveTo(x + Math.max(0.8, outerRadius * 0.55), bandY);
    ctx.lineTo(x + w - Math.max(0.8, outerRadius * 0.55), bandY);
    ctx.stroke();

    // Primary razor-crisp cold white starlight crest on top rail.
    const crestY = y + clamp(thickness * 0.055, 0.35, 0.72);
    ctx.strokeStyle = pal.moonWhite;
    ctx.lineWidth = clamp(thickness * 0.11, 1.0, 1.4);
    ctx.globalAlpha = clamp(0.95 * moonIntensity, 0, 1);
    ctx.beginPath();
    ctx.moveTo(x + Math.max(1.2, outerRadius * 0.7), crestY);
    ctx.lineTo(x + w - Math.max(1.2, outerRadius * 0.7), crestY);
    ctx.stroke();

    // Subtle cool lip glint along the very top edge of the inner opening groove.
    ctx.strokeStyle = pal.recessRimCool;
    ctx.lineWidth = clamp(rabbet * 0.24, 1.0, 1.2);
    ctx.globalAlpha = clamp(0.68 * moonIntensity, 0, 1);
    ctx.beginPath();
    ctx.moveTo(ix + 0.5, iy - 0.2);
    ctx.lineTo(ix + iw - 0.5, iy - 0.2);
    ctx.stroke();

    ctx.globalAlpha = 1;
  }

  ctx.restore(); // end frame clip

  // 5. Crisp dark outer contour & innermost dark opening contour.
  ctx.strokeStyle = pal.outerLine;
  ctx.lineWidth = clamp(thickness * 0.12, mainLw, 1.75);
  ctx.beginPath();
  traceRoundedRect(ctx, x, y, w, h, outerRadius);
  ctx.stroke();

  ctx.strokeStyle = pal.recessDeep;
  ctx.lineWidth = clamp(rabbet * 0.32, mainLw, 1.6);
  ctx.beginPath();
  ctx.rect(ix, iy, iw, ih);
  ctx.stroke();

  // Final crisp exterior cold rim accent on top outer edge (sits cleanly over the outline).
  if (moonIntensity > 0.01) {
    ctx.strokeStyle = pal.moonIce;
    ctx.globalAlpha = clamp(0.58 * moonIntensity, 0, 1);
    ctx.lineWidth = clamp(thickness * 0.075, 1.0, 1.2);
    ctx.beginPath();
    ctx.moveTo(x + Math.max(1.2, outerRadius * 0.75), y + 0.25);
    ctx.lineTo(x + w - Math.max(1.2, outerRadius * 0.75), y + 0.25);
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  ctx.restore();
}
