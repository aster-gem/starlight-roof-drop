/**
 * HB-10: Symmetrical Double Wooden Louvered Window Shutters.
 * Zero-build pure ES module for HTML5 Canvas 2D / compatible contexts.
 * Sole subject: left & right symmetrical wooden louvered shutter leaves flanking
 * `winRect` — mortise-and-tenon outer frame, layered slanted louver slats,
 * cast-iron strap hinges & shutter dogs/latches, moonlit rim highlights, and
 * contact press-edge shadows.
 * Strictly NO glass, mullions, outer window frame, curtains, or snow.
 */

const PALETTE_PRESETS = {
  timber: {
    outline: '#140C08',
    aoDeep: 'rgba(5, 8, 18, 0.54)',
    aoSoft: 'rgba(8, 12, 24, 0.28)',
    aoPress: 'rgba(10, 6, 6, 0.62)',
    frameTopLit: '#8E6446',
    frameMid: '#68452D',
    frameDark: '#3A2416',
    frameRightLit: '#725038',
    frameRightMid: '#523624',
    frameRightDark: '#2C1B11',
    railShade: 'rgba(18, 10, 6, 0.42)',
    bayBack: '#1B110C',
    bayRimDark: 'rgba(8, 5, 5, 0.72)',
    bayRimBounce: 'rgba(148, 178, 220, 0.22)',
    slatTopLit: '#9B7152',
    slatMid: '#6D4A31',
    slatUnder: '#2D1B11',
    slatSlot: 'rgba(9, 5, 5, 0.78)',
    slatEdgeLit: 'rgba(218, 232, 252, 0.34)',
    grainDark: 'rgba(22, 11, 6, 0.32)',
    grainLight: 'rgba(214, 186, 156, 0.18)',
    jointDark: 'rgba(16, 8, 5, 0.74)',
    jointLight: 'rgba(208, 184, 156, 0.20)',
    pegDark: '#1C1009',
    pegLight: '#B48C66',
    ironBase: '#1F2530',
    ironDark: '#0F131A',
    ironMid: '#343E4E',
    ironSpec: 'rgba(196, 218, 246, 0.58)',
    ironOutline: '#0A0D13',
    moonRim: '#D8E9FF',
    moonPeak: '#F2F8FF',
    moonSoft: 'rgba(176, 210, 252, 0.34)',
  },
  pine: {
    outline: '#0F181A',
    aoDeep: 'rgba(5, 8, 18, 0.56)',
    aoSoft: 'rgba(8, 12, 24, 0.28)',
    aoPress: 'rgba(8, 12, 14, 0.62)',
    frameTopLit: '#4C7476',
    frameMid: '#335356',
    frameDark: '#1E3336',
    frameRightLit: '#3E6063',
    frameRightMid: '#294346',
    frameRightDark: '#17282B',
    railShade: 'rgba(8, 16, 18, 0.42)',
    bayBack: '#101D20',
    bayRimDark: 'rgba(4, 10, 12, 0.74)',
    bayRimBounce: 'rgba(156, 200, 224, 0.24)',
    slatTopLit: '#5A8587',
    slatMid: '#385B5E',
    slatUnder: '#162729',
    slatSlot: 'rgba(4, 10, 12, 0.80)',
    slatEdgeLit: 'rgba(210, 236, 252, 0.36)',
    grainDark: 'rgba(10, 20, 22, 0.30)',
    grainLight: 'rgba(182, 220, 222, 0.16)',
    jointDark: 'rgba(8, 14, 16, 0.72)',
    jointLight: 'rgba(188, 220, 226, 0.20)',
    pegDark: '#101A1C',
    pegLight: '#7EA8AB',
    ironBase: '#1E232C',
    ironDark: '#0D1016',
    ironMid: '#353E4D',
    ironSpec: 'rgba(198, 220, 248, 0.60)',
    ironOutline: '#090C11',
    moonRim: '#DCEEFF',
    moonPeak: '#F4F9FF',
    moonSoft: 'rgba(182, 218, 255, 0.36)',
  },
  walnut: {
    outline: '#120A07',
    aoDeep: 'rgba(5, 8, 18, 0.58)',
    aoSoft: 'rgba(8, 12, 24, 0.30)',
    aoPress: 'rgba(8, 5, 5, 0.66)',
    frameTopLit: '#775138',
    frameMid: '#553825',
    frameDark: '#2E1D13',
    frameRightLit: '#5F402C',
    frameRightMid: '#432B1C',
    frameRightDark: '#22150E',
    railShade: 'rgba(14, 8, 5, 0.44)',
    bayBack: '#160D09',
    bayRimDark: 'rgba(6, 4, 4, 0.76)',
    bayRimBounce: 'rgba(142, 174, 216, 0.22)',
    slatTopLit: '#82593E',
    slatMid: '#583A26',
    slatUnder: '#22150D',
    slatSlot: 'rgba(7, 4, 4, 0.82)',
    slatEdgeLit: 'rgba(212, 228, 250, 0.32)',
    grainDark: 'rgba(18, 9, 5, 0.35)',
    grainLight: 'rgba(198, 170, 142, 0.15)',
    jointDark: 'rgba(12, 6, 4, 0.76)',
    jointLight: 'rgba(194, 168, 144, 0.18)',
    pegDark: '#160C06',
    pegLight: '#9C7856',
    ironBase: '#1C222C',
    ironDark: '#0C0F15',
    ironMid: '#313B4B',
    ironSpec: 'rgba(194, 216, 244, 0.56)',
    ironOutline: '#090C11',
    moonRim: '#D4E6FF',
    moonPeak: '#F0F7FF',
    moonSoft: 'rgba(170, 204, 248, 0.32)',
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

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = clamp(r, 0, Math.min(w, h) * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.lineTo(x + w - rad, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + rad);
  ctx.lineTo(x + w, y + h - rad);
  ctx.quadraticCurveTo(x + w, y + h, x + w - rad, y + h);
  ctx.lineTo(x + rad, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - rad);
  ctx.lineTo(x, y + rad);
  ctx.quadraticCurveTo(x, y, x + rad, y);
  ctx.closePath();
}

function resolveLineWidths(scale, isMobile) {
  const floorMain = isMobile ? 1.25 : 1.5;
  const floorSub = 1.0;
  return {
    main: Math.max(floorMain, scale * 1.85),
    mid: Math.max(floorSub, scale * 1.3),
    thin: Math.max(floorSub, scale * 1.05),
    rim: Math.max(floorSub, scale * 1.25),
    iron: Math.max(floorSub, scale * 1.35),
  };
}

function drawWoodGrain(ctx, x, y, w, h, vertical, rng, pal, lw, count) {
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();

  for (let i = 0; i < count; i++) {
    const isLight = i % 3 === 0;
    ctx.strokeStyle = isLight ? pal.grainLight : pal.grainDark;
    ctx.lineWidth = lw.thin;
    ctx.beginPath();
    if (vertical) {
      const gx = x + (0.14 + rng() * 0.72) * w;
      const y0 = y + rng() * h * 0.2;
      const y1 = y + h * (0.72 + rng() * 0.28);
      const sway = (rng() - 0.5) * Math.min(2.8, w * 0.16);
      ctx.moveTo(gx, y0);
      ctx.bezierCurveTo(
        gx + sway,
        y0 + (y1 - y0) * 0.35,
        gx - sway * 0.8,
        y0 + (y1 - y0) * 0.7,
        gx + sway * 0.3,
        y1
      );
    } else {
      const gy = y + (0.16 + rng() * 0.68) * h;
      const x0 = x + rng() * w * 0.2;
      const x1 = x + w * (0.72 + rng() * 0.28);
      const sway = (rng() - 0.5) * Math.min(2.4, h * 0.18);
      ctx.moveTo(x0, gy);
      ctx.bezierCurveTo(
        x0 + (x1 - x0) * 0.35,
        gy + sway,
        x0 + (x1 - x0) * 0.7,
        gy - sway * 0.7,
        x1,
        gy + sway * 0.25
      );
    }
    ctx.stroke();
  }
  ctx.restore();
}

function drawDowelPeg(ctx, cx, cy, r, pal, lw) {
  const rad = Math.max(1.0, r);
  ctx.fillStyle = pal.pegDark;
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = pal.pegLight;
  ctx.beginPath();
  ctx.arc(cx - rad * 0.22, cy - rad * 0.22, Math.max(1.0, rad * 0.42), 0, Math.PI * 2);
  ctx.fill();

  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = lw.thin;
  ctx.beginPath();
  ctx.arc(cx, cy, rad, 0, Math.PI * 2);
  ctx.stroke();
}

function drawLouverBay(ctx, bx, by, bw, bh, isLeft, pal, lw, rng, scale) {
  // Deep recessed louver cavity
  ctx.fillStyle = pal.bayBack;
  roundRectPath(ctx, bx, by, bw, bh, Math.max(1.0, scale * 1.4));
  ctx.fill();

  ctx.save();
  roundRectPath(ctx, bx, by, bw, bh, Math.max(1.0, scale * 1.4));
  ctx.clip();

  // Compute slat count proportionally for crisp legibility at 1x and 4x
  const targetPitch = Math.max(5.8, scale * 7.6);
  const slatCount = clamp(Math.round(bh / targetPitch), 4, 16);
  const pitch = bh / slatCount;
  const slatThick = Math.max(2.6, pitch * 0.66);

  for (let i = 0; i < slatCount; i++) {
    const sy = by + i * pitch;
    const toneJitter = (rng() - 0.5) * 0.14;
    const tiltShift = (rng() - 0.5) * Math.min(0.6, pitch * 0.04);

    // Dark recessed gap / underside cast strip beneath each slat
    ctx.fillStyle = pal.slatSlot;
    ctx.fillRect(bx - 1, sy + slatThick * 0.85, bw + 2, pitch - slatThick * 0.62 + 1.2);

    // Slanted louver slat body gradient
    const g = ctx.createLinearGradient(bx, sy, bx, sy + slatThick);
    g.addColorStop(0.0, pal.slatTopLit);
    g.addColorStop(0.52, pal.slatMid);
    g.addColorStop(1.0, pal.slatUnder);
    ctx.fillStyle = g;
    ctx.fillRect(bx - 0.5, sy + tiltShift, bw + 1, slatThick);

    // Slight tonal variation wash per slat for hand-planed wood look
    if (Math.abs(toneJitter) > 0.025) {
      ctx.fillStyle = toneJitter > 0
        ? `rgba(214, 186, 152, ${(toneJitter * 0.65).toFixed(3)})`
        : `rgba(12, 8, 8, ${(-toneJitter * 0.85).toFixed(3)})`;
      ctx.fillRect(bx, sy + tiltShift, bw, slatThick);
    }

    // Side AO inside bay (darker near stile walls, stronger on inner shadow side)
    const sideAoW = Math.max(2.0, bw * 0.16);
    const lAo = ctx.createLinearGradient(bx, sy, bx + sideAoW, sy);
    lAo.addColorStop(0, isLeft ? 'rgba(6, 5, 8, 0.42)' : 'rgba(6, 5, 8, 0.54)');
    lAo.addColorStop(1, 'rgba(6, 5, 8, 0)');
    ctx.fillStyle = lAo;
    ctx.fillRect(bx, sy, sideAoW, slatThick);

    const rAo = ctx.createLinearGradient(bx + bw, sy, bx + bw - sideAoW, sy);
    rAo.addColorStop(0, isLeft ? 'rgba(6, 5, 8, 0.52)' : 'rgba(6, 5, 8, 0.40)');
    rAo.addColorStop(1, 'rgba(6, 5, 8, 0)');
    ctx.fillStyle = rAo;
    ctx.fillRect(bx + bw - sideAoW, sy, sideAoW, slatThick);

    // Crisp moonlit upper bevel lip (朝光棱边)
    ctx.strokeStyle = pal.slatEdgeLit;
    ctx.lineWidth = lw.thin;
    ctx.beginPath();
    ctx.moveTo(bx + 1.0, sy + tiltShift + lw.thin * 0.65);
    ctx.lineTo(bx + bw - 1.0, sy + tiltShift + lw.thin * 0.65);
    ctx.stroke();

    // Dark lower slat divider stroke for crisp layered separation
    ctx.strokeStyle = pal.outline;
    ctx.lineWidth = lw.thin;
    ctx.beginPath();
    ctx.moveTo(bx, sy + tiltShift + slatThick);
    ctx.lineTo(bx + bw, sy + tiltShift + slatThick);
    ctx.stroke();
  }

  // Bay inner rabbet cast shadow (top + light-facing inner edge)
  ctx.fillStyle = pal.bayRimDark;
  ctx.fillRect(bx, by, bw, Math.max(2.0, scale * 3.0));
  ctx.fillRect(isLeft ? bx : bx + bw - Math.max(1.8, scale * 2.2), by, Math.max(1.8, scale * 2.2), bh);

  // Subtle cool bounce rim on bottom/inner recess edge
  ctx.strokeStyle = pal.bayRimBounce;
  ctx.lineWidth = lw.thin;
  ctx.beginPath();
  ctx.moveTo(bx + 1.2, by + bh - lw.thin * 0.6);
  ctx.lineTo(bx + bw - 1.2, by + bh - lw.thin * 0.6);
  ctx.stroke();

  ctx.restore();

  // Outer rabbet contour around louver bay
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = lw.mid;
  roundRectPath(ctx, bx, by, bw, bh, Math.max(1.0, scale * 1.4));
  ctx.stroke();
}

function drawStrapHinge(ctx, hingeEdgeX, y, dirSign, strapLen, strapH, gap, pal, lw) {
  // dirSign: -1 extends left into left shutter; +1 extends right into right shutter
  const halfH = strapH * 0.5;
  const x0 = hingeEdgeX - dirSign * Math.max(1.5, gap * 0.85);
  const xTip = hingeEdgeX + dirSign * strapLen;
  const neckX = hingeEdgeX + dirSign * (strapLen * 0.72);

  // Contact shadow below strap
  ctx.fillStyle = pal.aoDeep;
  ctx.beginPath();
  ctx.moveTo(x0, y - halfH + 1.5);
  ctx.lineTo(neckX, y - halfH * 0.82 + 1.5);
  ctx.lineTo(xTip, y + 1.5);
  ctx.lineTo(neckX, y + halfH * 0.82 + 1.5);
  ctx.lineTo(x0, y + halfH + 1.5);
  ctx.closePath();
  ctx.fill();

  // Cast-iron strap body with spade/spear tip
  const g = ctx.createLinearGradient(x0, y - halfH, x0, y + halfH);
  g.addColorStop(0.0, pal.ironMid);
  g.addColorStop(0.45, pal.ironBase);
  g.addColorStop(1.0, pal.ironDark);
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.moveTo(x0, y - halfH);
  ctx.lineTo(neckX, y - halfH * 0.82);
  ctx.lineTo(xTip, y);
  ctx.lineTo(neckX, y + halfH * 0.82);
  ctx.lineTo(x0, y + halfH);
  ctx.closePath();
  ctx.fill();

  // Top metallic glint
  ctx.strokeStyle = pal.ironSpec;
  ctx.lineWidth = lw.thin;
  ctx.beginPath();
  ctx.moveTo(x0 + dirSign * 1.2, y - halfH + lw.thin * 0.65);
  ctx.lineTo(neckX, y - halfH * 0.82 + lw.thin * 0.65);
  ctx.stroke();

  // Strap dark outline
  ctx.strokeStyle = pal.ironOutline;
  ctx.lineWidth = lw.iron;
  ctx.beginPath();
  ctx.moveTo(x0, y - halfH);
  ctx.lineTo(neckX, y - halfH * 0.82);
  ctx.lineTo(xTip, y);
  ctx.lineTo(neckX, y + halfH * 0.82);
  ctx.lineTo(x0, y + halfH);
  ctx.closePath();
  ctx.stroke();

  // Cylindrical hinge knuckle barrel right along the hinge seam
  const knW = Math.max(3.4, strapH * 0.72);
  const knH = strapH * 1.55;
  const knX = hingeEdgeX - knW * 0.5;
  const knY = y - knH * 0.5;
  const kg = ctx.createLinearGradient(knX, knY, knX + knW, knY);
  kg.addColorStop(0, pal.ironDark);
  kg.addColorStop(0.45, pal.ironMid);
  kg.addColorStop(1, pal.ironDark);
  ctx.fillStyle = kg;
  roundRectPath(ctx, knX, knY, knW, knH, knW * 0.42);
  ctx.fill();
  ctx.strokeStyle = pal.ironOutline;
  ctx.lineWidth = lw.iron;
  ctx.stroke();

  // Knuckle glint & rivet studs
  ctx.strokeStyle = pal.ironSpec;
  ctx.lineWidth = lw.thin;
  ctx.beginPath();
  ctx.moveTo(knX + knW * 0.38, knY + 1.4);
  ctx.lineTo(knX + knW * 0.38, knY + knH - 1.4);
  ctx.stroke();

  const rivetR = Math.max(1.0, strapH * 0.21);
  const rivetPositions = [0.24, 0.58];
  for (const t of rivetPositions) {
    const rx = hingeEdgeX + dirSign * (strapLen * t);
    ctx.fillStyle = pal.ironDark;
    ctx.beginPath();
    ctx.arc(rx, y, rivetR, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = pal.ironSpec;
    ctx.beginPath();
    ctx.arc(rx - rivetR * 0.25, y - rivetR * 0.25, Math.max(1.0, rivetR * 0.48), 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawShutterDog(ctx, cx, cy, isLeft, scale, pal, lw) {
  // Classic forged S-curve / leaf tieback shutter dog anchored at bottom-outer edge
  const dir = isLeft ? -1 : 1;
  const len = Math.max(6.5, scale * 9.5);
  const halfW = Math.max(2.0, scale * 2.7);

  ctx.save();
  ctx.translate(cx, cy);

  // Subtle shadow under dog
  ctx.fillStyle = pal.aoDeep;
  ctx.beginPath();
  ctx.ellipse(dir * 0.6, 1.5, halfW * 1.15, len * 0.62, dir * 0.22, 0, Math.PI * 2);
  ctx.fill();

  // Tilted forged blade holding shutter open
  ctx.fillStyle = pal.ironBase;
  ctx.beginPath();
  ctx.moveTo(0, -len * 0.55);
  ctx.quadraticCurveTo(dir * halfW * 1.35, -len * 0.15, dir * halfW * 0.65, len * 0.48);
  ctx.quadraticCurveTo(0, len * 0.62, -dir * halfW * 0.72, len * 0.40);
  ctx.quadraticCurveTo(-dir * halfW * 1.15, -len * 0.18, 0, -len * 0.55);
  ctx.closePath();
  ctx.fill();

  ctx.strokeStyle = pal.ironOutline;
  ctx.lineWidth = lw.iron;
  ctx.stroke();

  // Specular rim along top curve
  ctx.strokeStyle = pal.ironSpec;
  ctx.lineWidth = lw.thin;
  ctx.beginPath();
  ctx.moveTo(-dir * halfW * 0.35, -len * 0.34);
  ctx.quadraticCurveTo(dir * halfW * 0.45, -len * 0.22, dir * halfW * 0.55, len * 0.08);
  ctx.stroke();

  // Center pivot bolt
  const boltR = Math.max(1.2, scale * 1.6);
  ctx.fillStyle = pal.ironMid;
  ctx.beginPath();
  ctx.arc(0, 0, boltR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal.ironOutline;
  ctx.lineWidth = lw.thin;
  ctx.stroke();

  ctx.restore();
}

function drawInnerLatchBolt(ctx, cx, cy, isLeft, scale, pal, lw) {
  // Small cast-iron slide latch/keeper mounted on the mid-rail inner edge
  const dir = isLeft ? -1 : 1;
  const bw = Math.max(5.5, scale * 8.2);
  const bh = Math.max(2.6, scale * 3.6);
  const x = isLeft ? cx - bw : cx;
  const y = cy - bh * 0.5;

  ctx.fillStyle = pal.aoDeep;
  ctx.fillRect(x, y + 1.2, bw, bh);

  ctx.fillStyle = pal.ironBase;
  roundRectPath(ctx, x, y, bw, bh, bh * 0.35);
  ctx.fill();
  ctx.strokeStyle = pal.ironOutline;
  ctx.lineWidth = lw.iron;
  ctx.stroke();

  // Raised thumb tab
  const tabX = cx + dir * (bw * 0.55);
  const tabR = Math.max(1.3, scale * 1.85);
  ctx.fillStyle = pal.ironMid;
  ctx.beginPath();
  ctx.arc(tabX, cy, tabR, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = pal.ironOutline;
  ctx.lineWidth = lw.thin;
  ctx.stroke();

  // Highlight
  ctx.strokeStyle = pal.ironSpec;
  ctx.lineWidth = lw.thin;
  ctx.beginPath();
  ctx.moveTo(x + 1.2, y + lw.thin * 0.65);
  ctx.lineTo(x + bw - 1.2, y + lw.thin * 0.65);
  ctx.stroke();
}

function drawSingleShutter(ctx, sx, sy, sw, sh, isLeft, gap, pal, lw, rng, scale) {
  const rad = Math.max(1.5, Math.min(sw, sh) * 0.045);

  // 1. Pressed ambient contact shadows on the wall behind the shutter (zero blur!)
  const aoOffX = isLeft ? 2.2 * scale : 2.8 * scale;
  const aoOffY = 3.2 * scale;
  ctx.fillStyle = pal.aoSoft;
  roundRectPath(ctx, sx + aoOffX * 1.4, sy + aoOffY * 1.35, sw + 1.2 * scale, sh + 1.2 * scale, rad * 1.15);
  ctx.fill();

  ctx.fillStyle = pal.aoDeep;
  roundRectPath(ctx, sx + aoOffX * 0.72, sy + aoOffY * 0.75, sw, sh, rad);
  ctx.fill();

  // Inner hinge-seam dark press strip (压合暗边)
  const seamX = isLeft ? sx + sw - Math.max(1.2, scale * 1.8) : sx - Math.max(1.2, scale * 1.8);
  ctx.fillStyle = pal.aoPress;
  ctx.fillRect(seamX, sy + 1.0, Math.max(2.4, scale * 3.0), sh - 1.0);

  // 2. Outer mortise-and-tenon wooden frame fill
  const fg = isLeft
    ? ctx.createLinearGradient(sx, sy, sx + sw, sy + sh)
    : ctx.createLinearGradient(sx, sy, sx + sw, sy + sh);
  if (isLeft) {
    fg.addColorStop(0.0, pal.frameTopLit);
    fg.addColorStop(0.48, pal.frameMid);
    fg.addColorStop(1.0, pal.frameDark);
  } else {
    fg.addColorStop(0.0, pal.frameRightLit);
    fg.addColorStop(0.50, pal.frameRightMid);
    fg.addColorStop(1.0, pal.frameRightDark);
  }
  ctx.fillStyle = fg;
  roundRectPath(ctx, sx, sy, sw, sh, rad);
  ctx.fill();

  // Compute frame geometry
  const stileW = clamp(sw * 0.21, 5.5, 16 * scale);
  const topRailH = clamp(sh * 0.085, 6.0, 18 * scale);
  const botRailH = clamp(sh * 0.11, 7.5, 22 * scale);
  const midRailH = clamp(sh * 0.072, 5.5, 15 * scale);
  const innerX = sx + stileW;
  const innerW = Math.max(4.0, sw - stileW * 2);

  const upperBayY = sy + topRailH;
  const usableH = Math.max(16.0, sh - topRailH - botRailH - midRailH);
  const upperBayH = usableH * 0.48;
  const midRailY = upperBayY + upperBayH;
  const lowerBayY = midRailY + midRailH;
  const lowerBayH = usableH - upperBayH;

  // 3. Subtle wood grain across stiles and rails
  drawWoodGrain(ctx, sx, sy, stileW, sh, true, rng, pal, lw, 4);
  drawWoodGrain(ctx, sx + sw - stileW, sy, stileW, sh, true, rng, pal, lw, 4);
  drawWoodGrain(ctx, innerX, sy, innerW, topRailH, false, rng, pal, lw, 2);
  drawWoodGrain(ctx, innerX, midRailY, innerW, midRailH, false, rng, pal, lw, 2);
  drawWoodGrain(ctx, innerX, sy + sh - botRailH, innerW, botRailH, false, rng, pal, lw, 3);

  // Rail undersides shading for carved panel relief
  ctx.fillStyle = pal.railShade;
  ctx.fillRect(innerX, sy + topRailH - Math.max(1.5, scale * 2.0), innerW, Math.max(1.5, scale * 2.0));
  ctx.fillRect(innerX, midRailY + midRailH - Math.max(1.5, scale * 2.0), innerW, Math.max(1.5, scale * 2.0));
  ctx.fillRect(sx, sy + sh - Math.max(2.2, scale * 3.0), sw, Math.max(2.2, scale * 3.0));

  // Mortise-and-tenon joinery lines separating rails from stiles
  const jointYs = [
    sy + topRailH,
    midRailY,
    midRailY + midRailH,
    sy + sh - botRailH,
  ];
  for (const jy of jointYs) {
    ctx.strokeStyle = pal.jointDark;
    ctx.lineWidth = lw.thin;
    ctx.beginPath();
    ctx.moveTo(sx + stileW, jy);
    ctx.lineTo(sx + sw - stileW, jy);
    ctx.stroke();
  }
  for (const jx of [sx + stileW, sx + sw - stileW]) {
    ctx.strokeStyle = pal.jointDark;
    ctx.lineWidth = lw.thin;
    ctx.beginPath();
    ctx.moveTo(jx, sy + lw.main * 0.5);
    ctx.lineTo(jx, sy + sh - lw.main * 0.5);
    ctx.stroke();
  }

  // Slight moonlit highlight strip along mid-rail top edge
  ctx.strokeStyle = pal.jointLight;
  ctx.lineWidth = lw.thin;
  ctx.beginPath();
  ctx.moveTo(sx + stileW + 1, midRailY + lw.thin * 0.7);
  ctx.lineTo(sx + sw - stileW - 1, midRailY + lw.thin * 0.7);
  ctx.stroke();

  // Dowel pegs at mortise joints
  const pegR = Math.max(1.0, Math.min(stileW, midRailH) * 0.16);
  const pegOffsetsX = [sx + stileW * 0.5, sx + sw - stileW * 0.5];
  const pegOffsetsY = [sy + topRailH * 0.5, midRailY + midRailH * 0.5, sy + sh - botRailH * 0.5];
  for (const px of pegOffsetsX) {
    for (const py of pegOffsetsY) {
      drawDowelPeg(ctx, px, py, pegR, pal, lw);
    }
  }

  // 4. Upper & lower louvered slat bays
  drawLouverBay(ctx, innerX, upperBayY, innerW, upperBayH, isLeft, pal, lw, rng, scale);
  drawLouverBay(ctx, innerX, lowerBayY, innerW, lowerBayH, isLeft, pal, lw, rng, scale);

  // 5. Cold moonlit rim highlight along top rail and light-facing outer bevel (朝光棱边)
  ctx.strokeStyle = isLeft ? pal.moonPeak : pal.moonRim;
  ctx.lineWidth = lw.rim;
  ctx.beginPath();
  ctx.moveTo(sx + rad * 0.8, sy + lw.rim * 0.65);
  ctx.lineTo(sx + sw - rad * 0.8, sy + lw.rim * 0.65);
  ctx.stroke();

  // Soft vertical moonlit sheen on top-left face of each shutter
  ctx.strokeStyle = pal.moonSoft;
  ctx.lineWidth = lw.thin;
  ctx.beginPath();
  ctx.moveTo(sx + lw.main * 0.9, sy + rad);
  ctx.lineTo(sx + lw.main * 0.9, sy + sh * 0.72);
  ctx.stroke();

  // 6. Strong dark outer contour (desktop >= 1.5px / mobile >= 1.25px)
  ctx.strokeStyle = pal.outline;
  ctx.lineWidth = lw.main;
  roundRectPath(ctx, sx, sy, sw, sh, rad);
  ctx.stroke();

  // 7. Cast-iron strap hinges along inner edge bridging toward winRect
  const hingeEdgeX = isLeft ? sx + sw + gap * 0.45 : sx - gap * 0.45;
  const dirSign = isLeft ? -1 : 1;
  const strapLen = clamp(sw * 0.62, 12, 38 * scale);
  const strapH = clamp(Math.min(topRailH * 0.60, sh * 0.044), 3.4, 7.6 * scale);
  const hingeYs = sh >= 155
    ? [sy + topRailH * 0.56, midRailY + midRailH * 0.5, sy + sh - botRailH * 0.52]
    : [sy + topRailH * 0.58, sy + sh - botRailH * 0.52];

  for (const hy of hingeYs) {
    drawStrapHinge(ctx, hingeEdgeX, hy, dirSign, strapLen, strapH, gap, pal, lw);
  }

  // 8. Mid-rail inner slide latch & lower-outer shutter dog
  const latchEdgeX = isLeft ? sx + sw - stileW * 0.42 : sx + stileW * 0.42;
  drawInnerLatchBolt(ctx, latchEdgeX, midRailY + midRailH * 0.5, isLeft, scale, pal, lw);

  const dogX = isLeft ? sx + stileW * 0.36 : sx + sw - stileW * 0.36;
  const dogY = sy + sh - botRailH * 0.32;
  drawShutterDog(ctx, dogX, dogY, isLeft, scale, pal, lw);
}

/**
 * Draws a symmetrical pair of open wooden louvered shutters flanking `winRect`.
 * Leaves the interior of `winRect` untouched so outer frame, mullions, glass,
 * and curtains can be layered independently.
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w: number, h: number }} winRect
 * @param {object} [opts]
 * @param {number} [opts.seed=101] Deterministic PRNG seed
 * @param {'timber'|'pine'|'walnut'} [opts.palette='timber'] Color preset
 * @param {number} [opts.shutterWidthRatio=0.44] Each shutter width relative to winRect.w
 * @param {number} [opts.gapRatio=0.032] Gap between shutter and winRect edge relative to winRect.w
 * @param {boolean} [opts.isMobile=false] Enforce mobile main line floor (>=1.25px) vs desktop (>=1.5px)
 * @param {number} [opts.scale] Optional explicit stroke scale multiplier
 */
export function drawWindowShutters(ctx, winRect, opts = {}) {
  if (!ctx || !winRect) return;
  const { x, y, w, h } = winRect;
  if (!(w > 0 && h > 0)) return;

  const seed = opts.seed !== undefined ? opts.seed : 101;
  const pal = PALETTE_PRESETS[opts.palette] || PALETTE_PRESETS.timber;
  const widthRatio = clamp(opts.shutterWidthRatio ?? 0.44, 0.24, 0.65);
  const gapRatio = clamp(opts.gapRatio ?? 0.032, 0.0, 0.12);
  const isMobile = Boolean(opts.isMobile);
  const scale = clamp(opts.scale ?? Math.min(w, h) / 96, 0.72, 2.6);
  const lw = resolveLineWidths(scale, isMobile);

  const shutterW = Math.max(14, w * widthRatio);
  const gap = Math.max(1.5, w * gapRatio);

  const leftX = x - gap - shutterW;
  const rightX = x + w + gap;

  const rngLeft = createRng(seed ^ 0x9e3779b9);
  const rngRight = createRng(seed ^ 0x85ebca6b);

  ctx.save();
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';

  drawSingleShutter(ctx, leftX, y, shutterW, h, true, gap, pal, lw, rngLeft, scale);
  drawSingleShutter(ctx, rightX, y, shutterW, h, false, gap, pal, lw, rngRight, scale);

  ctx.restore();
}

export default drawWindowShutters;
