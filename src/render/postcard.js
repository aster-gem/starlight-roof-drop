/**
 * src/render/postcard.js — Pure client-side Canvas-rendered "Christmas Eve Postcard"
 * Exports a crisp 960x540 (2x DPR = 1920x1080) Nordic holiday souvenir card PNG.
 * Also provides pure data formatting helper `buildPostcardData()` safe for Node tests.
 */

/**
 * Pure M19 helper: select icon-only corner souvenir stamps for the Dawn Postcard
 * based on unlocked keepsake liveries and Wish Star catch status.
 */
import { getMapSpec } from '../world/maps.js';
import { BLESSINGS, MISCHIEF_PACTS } from '../world/blessings.js';

export function selectPostcardStamps({ unlockedLiveries = [], wishStarCaught = false } = {}) {
  const list = Array.isArray(unlockedLiveries) ? new Set(unlockedLiveries) : new Set();
  const stamps = [];
  if (list.has('VELVET_BERRY')) {
    stamps.push({ id: 'VELVET_BERRY', glyph: '♥', color: '#FF758F', ring: '#FFD1DA' });
  }
  if (list.has('STARLIGHT_GOLD')) {
    stamps.push({ id: 'STARLIGHT_GOLD', glyph: '✦', color: '#FFE066', ring: '#FFF6CC' });
  }
  if (list.has('FROST_MINT_REINDEER')) {
    stamps.push({ id: 'FROST_MINT_REINDEER', glyph: '❄', color: '#5CE6C0', ring: '#D9FFF4' });
  }
  if (wishStarCaught) {
    stamps.push({ id: 'WISH_STAR', glyph: '★', color: '#FFF0A8', ring: '#FFE066' });
  }
  return stamps;
}

export function sanitizeInt(val) {
  const n = Number(val);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : 0;
}

/**
 * Pure formatter for postcard stats (zero DOM/Canvas, NaN-safe).
 */
export function buildPostcardData(state, options = {}) {
  const st = state || {};
  const stats = st.stats || {};
  const isDaily = Boolean(options.isDaily);
  const dailyDate = typeof options.dailyDate === 'string' ? options.dailyDate.replace(/[^0-9]/g, '').slice(0, 8) : '';
  const roomCode = typeof options.roomCode === 'string' ? options.roomCode.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4) : '';
  const partnerScore = Number.isFinite(options.partnerScore) ? Math.max(0, Math.floor(options.partnerScore)) : null;
  const dawnComplete = Boolean(options.dawnComplete ?? st.dawnComplete);
  const dawnBellringer = Boolean(options.dawnBellringer ?? st.dawnBellringer);
  const pactId = options.activePact || st.activePact || null;
  const pactMeta = pactId && MISCHIEF_PACTS[pactId] ? MISCHIEF_PACTS[pactId] : null;
  const puzzleMaster = Boolean(options.puzzleMaster ?? st.puzzleMaster);

  let badgeText = '';
  if (isDaily && dailyDate.length === 8) {
    badgeText = `DAILY ${dailyDate}`;
  } else if (roomCode) {
    badgeText = `ROOM ${roomCode}`;
  } else {
    badgeText = `SEED ${(st.seed >>> 0 || 20261225).toString(16).toUpperCase().slice(0, 6)}`;
  }

  const mapSpec = getMapSpec(options.mapId || st.mapId);
  const rawBlessings = Array.isArray(options.blessings)
    ? options.blessings
    : (Array.isArray(st.blessings) ? st.blessings : []);
  const blessingBadges = rawBlessings
    .map((id) => (typeof id === 'string' ? BLESSINGS[id] : id))
    .filter(Boolean)
    .slice(0, 3)
    .map((b) => ({ id: b.id, glyph: b.glyph, name: b.name, accent: b.accent || '#FFE6A7' }));

  return {
    mapId: mapSpec.id,
    mapName: mapSpec.name,
    mapPostmark: mapSpec.postmark || mapSpec.name,
    mapStampChar: mapSpec.stampChar || '雪',
    mapAccent: mapSpec.accent || '#C93B4B',
    blessingBadges,
    titleZh: '星芒雪夜',
    titleEn: 'STARLIGHT ROOF DROP',
    badgeText,
    score: sanitizeInt(st.score),
    bestScore: sanitizeInt(st.bestScore),
    maxCombo: sanitizeInt(stats.maxCombo ?? st.maxCombo),
    bellsRung: sanitizeInt(stats.bellsRung),
    lanternsRung: sanitizeInt(stats.lanternsRung),
    goldenWishHits: sanitizeInt(stats.goldenWishHits),
    lidsShattered: sanitizeInt(stats.lidsShattered ?? st.lidsShattered),
    perfectDrops: sanitizeInt(stats.perfectDrops ?? st.perfectCount),
    partnerScore,
    isDaily,
    dailyDate,
    roomCode,
    dawnComplete,
    dawnBellringer,
    pactBadge: pactMeta ? { id: pactMeta.id, name: pactMeta.name, glyph: pactMeta.glyph } : null,
    puzzleMaster,
    stamps: selectPostcardStamps({
      unlockedLiveries: options.unlockedLiveries || [],
      wishStarCaught: Boolean(options.wishStarCaught || (stats.wishStarsCaught > 0)),
    }),
  };
}

function drawMiniStar(ctx, cx, cy, r, color) {
  ctx.save();
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.quadraticCurveTo(cx + r * 0.24, cy - r * 0.24, cx + r, cy);
  ctx.quadraticCurveTo(cx + r * 0.24, cy + r * 0.24, cx, cy + r);
  ctx.quadraticCurveTo(cx - r * 0.24, cy + r * 0.24, cx - r, cy);
  ctx.quadraticCurveTo(cx - r * 0.24, cy - r * 0.24, cx, cy - r);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawPostcardVillage(ctx, W, H) {
  const groundY = H - 108;

  // Distant rolling hills
  ctx.fillStyle = '#19223B';
  ctx.beginPath();
  ctx.moveTo(0, groundY);
  ctx.quadraticCurveTo(W * 0.22, groundY - 56, W * 0.45, groundY - 18);
  ctx.quadraticCurveTo(W * 0.72, groundY - 72, W, groundY - 22);
  ctx.lineTo(W, groundY + 12);
  ctx.lineTo(0, groundY + 12);
  ctx.closePath();
  ctx.fill();

  // Pine silhouettes along left & right horizon
  ctx.fillStyle = '#132E36';
  const pineXs = [36, 68, 96, 128, 360, 392, 650, 682, 822, 856, 892, 924];
  for (let i = 0; i < pineXs.length; i++) {
    const px = pineXs[i];
    const ph = 42 + (i % 3) * 14;
    ctx.beginPath();
    ctx.moveTo(px, groundY - ph);
    ctx.lineTo(px + 18, groundY + 2);
    ctx.lineTo(px - 18, groundY + 2);
    ctx.closePath();
    ctx.fill();
  }

  // Cozy Nordic silhouettes: chalet, bellhouse, cottage, dormer
  // 1. Steep A-frame chalet
  const chX = 165;
  const chW = 120;
  const chEave = groundY - 46;
  const chPeak = groundY - 118;
  ctx.fillStyle = '#1B2338';
  ctx.fillRect(chX + 10, chEave, chW - 20, groundY - chEave);
  ctx.beginPath();
  ctx.moveTo(chX - 8, chEave + 6);
  ctx.lineTo(chX + chW * 0.5, chPeak);
  ctx.lineTo(chX + chW + 8, chEave + 6);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#EEF4FA';
  ctx.lineWidth = 5;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  ctx.moveTo(chX - 8, chEave + 6);
  ctx.lineTo(chX + chW * 0.5, chPeak);
  ctx.lineTo(chX + chW + 8, chEave + 6);
  ctx.stroke();
  // Round attic window
  ctx.fillStyle = '#FFD089';
  ctx.beginPath();
  ctx.arc(chX + chW * 0.5, chPeak + 36, 7.5, 0, Math.PI * 2);
  ctx.fill();

  // 2. Bellhouse steeple
  const bhX = 438;
  const bhW = 148;
  const bhEave = groundY - 50;
  const bhPeak = groundY - 84;
  // Steeple tower
  const tx = bhX + 106;
  ctx.fillStyle = '#1E2842';
  ctx.fillRect(tx - 16, bhPeak - 36, 32, 62);
  ctx.beginPath();
  ctx.moveTo(tx - 21, bhPeak - 36);
  ctx.lineTo(tx, bhPeak - 86);
  ctx.lineTo(tx + 21, bhPeak - 36);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#EEF4FA';
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.moveTo(tx - 21, bhPeak - 36);
  ctx.lineTo(tx, bhPeak - 86);
  ctx.lineTo(tx + 21, bhPeak - 36);
  ctx.stroke();
  // Brass spire star
  drawMiniStar(ctx, tx, bhPeak - 96, 7, '#FFE066');
  // Main roof
  ctx.fillStyle = '#192136';
  ctx.fillRect(bhX, bhEave, bhW, groundY - bhEave);
  ctx.beginPath();
  ctx.moveTo(bhX - 8, bhEave + 2);
  ctx.lineTo(bhX + bhW * 0.5, bhPeak);
  ctx.lineTo(bhX + bhW + 8, bhEave + 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#EEF4FA';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(bhX - 8, bhEave + 2);
  ctx.lineTo(bhX + bhW * 0.5, bhPeak);
  ctx.lineTo(bhX + bhW + 8, bhEave + 2);
  ctx.stroke();
  // Warm arched windows
  ctx.fillStyle = '#FFB85C';
  for (const wx of [bhX + 26, bhX + 64, bhX + 102]) {
    ctx.fillRect(wx, bhEave + 14, 14, 18);
  }
  ctx.fillStyle = '#FFE066';
  ctx.beginPath();
  ctx.arc(tx, bhPeak - 18, 5, 0, Math.PI * 2);
  ctx.fill();

  // 3. Low cozy cottage
  const ctX = 698;
  const ctW = 132;
  const ctEave = groundY - 38;
  const ctPeak = groundY - 62;
  ctx.fillStyle = '#1B2338';
  ctx.fillRect(ctX, ctEave, ctW, groundY - ctEave);
  ctx.beginPath();
  ctx.moveTo(ctX - 10, ctEave + 2);
  ctx.lineTo(ctX + ctW * 0.5, ctPeak);
  ctx.lineTo(ctX + ctW + 10, ctEave + 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = '#EEF4FA';
  ctx.lineWidth = 4.5;
  ctx.beginPath();
  ctx.moveTo(ctX - 10, ctEave + 2);
  ctx.lineTo(ctX + ctW * 0.5, ctPeak);
  ctx.lineTo(ctX + ctW + 10, ctEave + 2);
  ctx.stroke();
  ctx.fillStyle = '#FFB85C';
  ctx.fillRect(ctX + 24, ctEave + 10, 14, 14);
  ctx.fillRect(ctX + 94, ctEave + 10, 14, 14);

  // Soft snowbank ground strip
  const snowGrad = ctx.createLinearGradient(0, groundY, 0, H);
  snowGrad.addColorStop(0, '#F3F7FC');
  snowGrad.addColorStop(1, '#DCE8F5');
  ctx.fillStyle = snowGrad;
  ctx.fillRect(0, groundY, W, H - groundY);
}

function drawAsterSilhouette(ctx, cx, cy, scale = 1) {
  ctx.save();
  ctx.translate(cx, cy);
  ctx.scale(scale, scale);

  // Flowing crimson-gold scarf ribbon
  const sg = ctx.createLinearGradient(-12, 2, -62, -6);
  sg.addColorStop(0, '#E84A5F');
  sg.addColorStop(1, '#FFE066');
  ctx.fillStyle = sg;
  ctx.beginPath();
  ctx.moveTo(-8, -2);
  ctx.quadraticCurveTo(-28, -9, -56, -4);
  ctx.lineTo(-49, 2);
  ctx.quadraticCurveTo(-26, 1, -8, 5);
  ctx.closePath();
  ctx.fill();

  // Sleigh runner
  ctx.strokeStyle = '#FFE066';
  ctx.lineWidth = 2.8;
  ctx.lineCap = 'round';
  ctx.beginPath();
  ctx.moveTo(-26, 16);
  ctx.lineTo(18, 16);
  ctx.bezierCurveTo(28, 16, 31, 8, 26, 2);
  ctx.stroke();

  // Hull
  ctx.fillStyle = '#12192B';
  ctx.strokeStyle = '#FFE066';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.moveTo(-22, 11);
  ctx.lineTo(20, 11);
  ctx.lineTo(26, -3);
  ctx.lineTo(14, -2);
  ctx.lineTo(10, 4);
  ctx.lineTo(-14, 4);
  ctx.lineTo(-24, -6);
  ctx.closePath();
  ctx.fill();
  ctx.stroke();

  // Cat-ear Aster rider
  ctx.fillStyle = '#12192B';
  ctx.beginPath();
  ctx.ellipse(-4, 0, 7.5, 8.5, -0.1, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.arc(-3, -10, 8.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(-10, -14);
  ctx.lineTo(-13, -26);
  ctx.lineTo(-3, -17);
  ctx.closePath();
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(2, -14);
  ctx.lineTo(6, -26);
  ctx.lineTo(-1, -17);
  ctx.closePath();
  ctx.fill();

  // Star prow lantern
  drawMiniStar(ctx, 27, -4, 9, '#FFE066');
  ctx.restore();
}

/**
 * Renders the 960x540 Christmas Eve Postcard onto a canvas element.
 * Supports DPR/2x scaling via `scale` parameter (default 2 -> 1920x1080 backing store).
 */
export function renderPostcardToCanvas(canvas, data, scale = 2) {
  const W = 960;
  const H = 540;
  const d = data || buildPostcardData(null);

  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return canvas;

  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);

  // 1. Warm golden dawn aurora blush sky (richer golden-rose sunrise on DAWN COMPLETE!)
  const sky = ctx.createLinearGradient(0, 0, 0, H - 108);
  if (d.dawnComplete) {
    sky.addColorStop(0, '#2B2352');
    sky.addColorStop(0.38, '#7A426A');
    sky.addColorStop(0.72, '#E48A6B');
    sky.addColorStop(1, '#FFD98E');
  } else {
    sky.addColorStop(0, '#0E1530');
    sky.addColorStop(0.45, '#203252');
    sky.addColorStop(0.76, '#5A3A58');
    sky.addColorStop(1, '#D88D68');
  }
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  if (d.dawnComplete) {
    const sunGrad = ctx.createRadialGradient(W * 0.56, H - 148, 16, W * 0.56, H - 148, 320);
    sunGrad.addColorStop(0, 'rgba(255, 248, 210, 0.82)');
    sunGrad.addColorStop(0.38, 'rgba(255, 200, 128, 0.38)');
    sunGrad.addColorStop(1, 'rgba(255, 200, 128, 0)');
    ctx.fillStyle = sunGrad;
    ctx.fillRect(0, 0, W, H - 108);
  }

  // Soft aurora mint & gold ribbons
  ctx.save();
  const a1 = ctx.createLinearGradient(0, 70, W, 195);
  a1.addColorStop(0, 'rgba(92, 230, 192, 0)');
  a1.addColorStop(0.32, 'rgba(92, 230, 192, 0.24)');
  a1.addColorStop(0.65, 'rgba(255, 224, 102, 0.26)');
  a1.addColorStop(1, 'rgba(255, 224, 102, 0)');
  ctx.fillStyle = a1;
  ctx.beginPath();
  ctx.moveTo(0, 145);
  ctx.bezierCurveTo(280, 42, 620, 215, W, 110);
  ctx.lineTo(W, 200);
  ctx.bezierCurveTo(640, 278, 280, 128, 0, 215);
  ctx.closePath();
  ctx.fill();
  ctx.restore();

  // Scattered twinkling stars
  const stars = [
    [74, 52, 4], [148, 88, 2.5], [220, 44, 3], [312, 76, 2],
    [408, 48, 2.5], [540, 62, 3.2], [628, 42, 2], [708, 74, 2.8],
    [782, 54, 2.2], [898, 92, 3.5], [64, 178, 2.2], [292, 162, 2.4],
    [594, 152, 2.5], [848, 178, 2.6],
  ];
  for (let i = 0; i < stars.length; i++) {
    const [sx, sy, sr] = stars[i];
    drawMiniStar(ctx, sx, sy, sr, i % 3 === 0 ? '#FFE066' : '#EEF4FA');
  }

  // Crescent moon glow
  const mx = 804;
  const my = 112;
  const moonGlow = ctx.createRadialGradient(mx, my, 12, mx, my, 78);
  moonGlow.addColorStop(0, 'rgba(255, 243, 176, 0.50)');
  moonGlow.addColorStop(1, 'rgba(255, 243, 176, 0)');
  ctx.fillStyle = moonGlow;
  ctx.beginPath();
  ctx.arc(mx, my, 78, 0, Math.PI * 2);
  ctx.fill();
  // True transparent crescent cutout using offscreen destination-out mask
  const maskSize = 96;
  const maskCanvas = (typeof document !== 'undefined' && document.createElement)
    ? document.createElement('canvas')
    : null;
  if (maskCanvas) {
    maskCanvas.width = maskSize;
    maskCanvas.height = maskSize;
    const mctx = maskCanvas.getContext('2d');
    if (mctx) {
      const half = maskSize / 2;
      mctx.fillStyle = '#FFF3C4';
      mctx.beginPath();
      mctx.arc(half, half, 28, 0, Math.PI * 2);
      mctx.fill();
      mctx.globalCompositeOperation = 'destination-out';
      mctx.beginPath();
      mctx.arc(half + 11, half - 6, 25, 0, Math.PI * 2);
      mctx.fill();
      ctx.drawImage(maskCanvas, mx - half, my - half);
    }
  } else {
    ctx.fillStyle = '#FFF3C4';
    ctx.beginPath();
    ctx.arc(mx, my, 28, 0, Math.PI * 2);
    ctx.fill();
  }

  // Aster's cat-ear sleigh silhouette flying across dawn aurora
  drawAsterSilhouette(ctx, 646, 172, 1.38);

  // Subtle dashed golden flight arc
  ctx.save();
  ctx.strokeStyle = 'rgba(255, 224, 102, 0.42)';
  ctx.lineWidth = 2;
  ctx.setLineDash([5, 7]);
  ctx.beginPath();
  ctx.moveTo(430, 212);
  ctx.quadraticCurveTo(525, 198, 578, 178);
  ctx.stroke();
  ctx.restore();

  // 2. Village silhouette & snowbank
  drawPostcardVillage(ctx, W, H);

  // 3. Delicate gold & ivory postcard frame border
  ctx.strokeStyle = 'rgba(255, 224, 102, 0.55)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(18, 18, W - 36, H - 36, 14);
  ctx.stroke();

  // 4. Title & date/seed stamp (top-left, crisp breathing room)
  ctx.save();
  ctx.fillStyle = '#FFF6D6';
  ctx.font = '800 44px system-ui, -apple-system, "Segoe UI", sans-serif';
  ctx.textAlign = 'left';
  ctx.textBaseline = 'top';
  ctx.fillText(d.titleZh, 52, 48);
  ctx.restore();

  ctx.fillStyle = '#5CE6C0';
  ctx.font = '800 13px system-ui, -apple-system, sans-serif';
  ctx.textAlign = 'left';
  ctx.fillText(d.titleEn, 55, 102);

  // Seed / Daily / Room stamp pill
  ctx.save();
  ctx.font = '800 12px system-ui, -apple-system, sans-serif';
  const badgeW = ctx.measureText(d.badgeText).width + 24;
  ctx.fillStyle = 'rgba(11, 16, 38, 0.55)';
  ctx.strokeStyle = 'rgba(255, 224, 102, 0.7)';
  ctx.lineWidth = 1.4;
  ctx.beginPath();
  ctx.roundRect(54, 126, badgeW, 24, 999);
  ctx.fill();
  ctx.stroke();
  ctx.fillStyle = '#FFE066';
  ctx.textBaseline = 'middle';
  ctx.fillText(d.badgeText, 66, 138.5);

  if (d.dawnComplete) {
    const dawnLabel = 'DAWN COMPLETE';
    const dawnX = 54 + badgeW + 10;
    const dawnW = ctx.measureText(dawnLabel).width + 24;
    const dg = ctx.createLinearGradient(dawnX, 126, dawnX + dawnW, 150);
    dg.addColorStop(0, 'rgba(255, 212, 112, 0.92)');
    dg.addColorStop(1, 'rgba(232, 118, 128, 0.92)');
    ctx.fillStyle = dg;
    ctx.strokeStyle = '#FFF3C4';
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.roundRect(dawnX, 126, dawnW, 24, 999);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#24142E';
    ctx.fillText(dawnLabel, dawnX + 12, 138.5);
  }
  ctx.restore();

  // 4a. M26: 「黎明敲钟人」 gold wax seal when Belltower Boss defeated
  if (d.dawnBellringer) {
    ctx.save();
    ctx.translate(W - 92, 92);
    ctx.rotate(0.12);
    ctx.fillStyle = '#E5B243';
    ctx.strokeStyle = '#FFF6D6';
    ctx.lineWidth = 2.4;
    ctx.beginPath();
    ctx.arc(0, 0, 28, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.strokeStyle = 'rgba(66, 38, 8, 0.45)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.stroke();
    ctx.fillStyle = '#3B2206';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 10px "Noto Serif SC", Georgia, serif';
    ctx.fillText('黎明', 0, -6);
    ctx.fillText('敲钟人', 0, 7);
    ctx.restore();
  }

  // 4a-2. M28: Dark-crimson wax-seal Mischief Pact stamp when signed
  if (d.pactBadge) {
    ctx.save();
    ctx.translate(W - 210, 92);
    ctx.rotate(-0.10);
    ctx.fillStyle = '#6E1826';
    ctx.strokeStyle = '#FFE6A7';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#FFF3C4';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 14px system-ui, sans-serif';
    ctx.fillText(d.pactBadge.glyph || '☈', 0, -4);
    ctx.font = '700 8px "Noto Serif SC", Georgia, serif';
    ctx.fillText(d.pactBadge.name.slice(0, 2), 0, 10);
    ctx.restore();
  }

  // 4a-3. M29: 「星夜解谜家」 gold wax seal when Puzzle Drop level cleared
  if (d.puzzleMaster) {
    ctx.save();
    ctx.translate(W - 266, 92);
    ctx.rotate(0.08);
    ctx.fillStyle = '#E5B243';
    ctx.strokeStyle = '#FFF6D6';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 22, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    ctx.fillStyle = '#3B2206';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 9px "Noto Serif SC", Georgia, serif';
    ctx.fillText('星夜', 0, -5);
    ctx.fillText('解谜家', 0, 7);
    ctx.restore();
  }

  // 4b. M19: Subtle icon-only keepsake corner stamps (top-right inner frame)
  if (Array.isArray(d.stamps) && d.stamps.length > 0) {
    ctx.save();
    for (let si = 0; si < d.stamps.length; si++) {
      const st = d.stamps[si];
      const scx = W - 46 - si * 34;
      const scy = 46;
      ctx.fillStyle = 'rgba(11, 16, 38, 0.56)';
      ctx.strokeStyle = st.ring;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.arc(scx, scy, 13, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = st.color;
      ctx.font = '800 13px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(st.glyph, scx, scy + 0.5);
    }
    ctx.restore();
  }

  // 5. Crisp bottom snowbank stat strip (dark ink on bright snow — ultra-readable!)
  const stripY = H - 86;
  const items = [
    { label: 'SCORE', value: String(d.score) },
    { label: 'COMBO', value: `×${Math.max(1, d.maxCombo)}` },
    { label: 'BELLS', value: `${d.bellsRung}/${d.lanternsRung}` },
    { label: 'WISH', value: String(d.goldenWishHits) },
    { label: 'LIDS', value: String(d.lidsShattered) },
  ];
  if (d.partnerScore !== null) {
    items.push({ label: 'GHOST', value: String(d.partnerScore) });
  }

  // Reserve right portion of the snowbank strip for M25 Postmark + Wax-Seal Blessing Badges
  const hasCollector = Boolean(d.mapPostmark || (d.blessingBadges && d.blessingBadges.length > 0));
  const statsSpanW = hasCollector ? (W - 296) : (W - 96);
  const colW = statsSpanW / items.length;
  for (let i = 0; i < items.length; i++) {
    const cx = 48 + colW * (i + 0.5);
    if (i > 0) {
      ctx.strokeStyle = 'rgba(27, 42, 78, 0.16)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(48 + colW * i, stripY + 4);
      ctx.lineTo(48 + colW * i, stripY + 52);
      ctx.stroke();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'top';
    ctx.fillStyle = '#3F5170';
    ctx.font = '800 13.5px system-ui, -apple-system, sans-serif';
    ctx.fillText(items[i].label, cx, stripY + 2);
    ctx.fillStyle = '#141D35';
    ctx.font = '800 25px system-ui, -apple-system, sans-serif';
    ctx.fillText(items[i].value, cx, stripY + 22);
  }

  // 5b. M25 Collector Footer: Town Postmark Stamp + up to 3 Wax-Seal Blessing Badges
  if (hasCollector) {
    // Circular ink postmark stamp
    const pmX = W - 196;
    const pmY = stripY + 30;
    ctx.save();
    ctx.translate(pmX, pmY);
    ctx.rotate(-0.14);
    ctx.strokeStyle = d.mapAccent || '#C93B4B';
    ctx.globalAlpha = 0.88;
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(0, 0, 26, 0, Math.PI * 2);
    ctx.stroke();
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(0, 0, 21, 0, Math.PI * 2);
    ctx.stroke();
    // Wavy postal cancel lines
    ctx.beginPath();
    for (let wi = -1; wi <= 1; wi++) {
      const wy = wi * 5;
      ctx.moveTo(27, wy);
      ctx.quadraticCurveTo(36, wy - 3, 44, wy);
      ctx.quadraticCurveTo(52, wy + 3, 60, wy);
    }
    ctx.stroke();
    ctx.fillStyle = d.mapAccent || '#C93B4B';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '800 18px "Noto Serif SC", Georgia, serif';
    ctx.fillText(d.mapStampChar || '杉', 0, -4);
    ctx.font = '700 8px system-ui, -apple-system, sans-serif';
    ctx.fillText(d.mapPostmark || '雪杉邮局', 0, 12);
    ctx.restore();

    // Up to 3 picked wax-seal blessing badges
    const badges = Array.isArray(d.blessingBadges) ? d.blessingBadges : [];
    for (let bi = 0; bi < badges.length; bi++) {
      const b = badges[bi];
      const bx = W - 122 + bi * 38;
      const by = stripY + 30;
      ctx.save();
      // Scalloped crimson wax seal circle
      ctx.fillStyle = '#B83444';
      ctx.strokeStyle = b.accent || '#FFE6A7';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(bx, by, 15, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#FFF5DC';
      ctx.font = '800 14px system-ui, -apple-system, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(b.glyph || '✦', bx, by + 0.5);
      ctx.restore();
    }
  }

  ctx.restore();
  return canvas;
}

/**
 * R13-T11: Deterministic highlight tag selector for multiplayer dawn postcards.
 * Strictly 1-2 short tags (<= 4 CJK chars each) in fixed tie-break priority:
 *   1. 钟楼守擂 (authoritative belltower final owner / longest hold / most flips)
 *   2. 占旗最多 (highest total flags)
 *   3. 极光冲刺 (most flags claimed during aurora rush window)
 * Explicitly excludes vetoed tags: 破晓收官, 最长连片, 连片街区.
 */
export const MULTIPLAYER_TAG_PRIORITY = Object.freeze([
  '钟楼守擂',
  '占旗最多',
  '极光冲刺',
]);

export function selectMultiplayerHighlightTags(finishCard = {}) {
  const players = Array.isArray(finishCard?.players) ? finishCard.players : [];
  if (players.length === 0) return [];

  const chosen = [];
  const pushTag = (label, playerId) => {
    if (!label || !playerId || chosen.length >= 2) return;
    if (label.length > 4) return;
    if (chosen.some((t) => t.label === label)) return;
    chosen.push({ label, playerId });
  };

  // 1) 钟楼守擂
  const towerOwnerId = finishCard?.belltowerOwnerId || null;
  if (towerOwnerId && players.some((p) => p && p.id === towerOwnerId)) {
    pushTag('钟楼守擂', towerOwnerId);
  } else {
    const byTower = [...players]
      .filter((p) => p && (sanitizeInt(p.belltowerHoldMs) > 0 || sanitizeInt(p.belltowerFlips) > 0))
      .sort((a, b) => (
        sanitizeInt(b.belltowerHoldMs) - sanitizeInt(a.belltowerHoldMs)
        || sanitizeInt(b.belltowerFlips) - sanitizeInt(a.belltowerFlips)
        || String(a.id).localeCompare(String(b.id))
      ));
    if (byTower.length > 0) pushTag('钟楼守擂', byTower[0].id);
  }

  // 2) 占旗最多
  const byFlags = [...players]
    .filter((p) => p && sanitizeInt(p.flags) > 0)
    .sort((a, b) => (
      sanitizeInt(b.flags) - sanitizeInt(a.flags)
      || sanitizeInt(b.score) - sanitizeInt(a.score)
      || String(a.id).localeCompare(String(b.id))
    ));
  if (byFlags.length > 0) pushTag('占旗最多', byFlags[0].id);

  // 3) 极光冲刺
  if (chosen.length < 2) {
    const byAurora = [...players]
      .filter((p) => p && sanitizeInt(p.auroraFlags) > 0)
      .sort((a, b) => (
        sanitizeInt(b.auroraFlags) - sanitizeInt(a.auroraFlags)
        || sanitizeInt(b.flags) - sanitizeInt(a.flags)
        || String(a.id).localeCompare(String(b.id))
      ));
    if (byAurora.length > 0) pushTag('极光冲刺', byAurora[0].id);
  }

  return chosen.slice(0, 2);
}

/**
 * R13-T11: Format belltower flip count line (strictly shown ONLY when N >= 2).
 */
export function formatBelltowerFlipBadge(belltowerFlipCount) {
  const n = sanitizeInt(belltowerFlipCount);
  return n >= 2 ? `钟楼易主 ${n} 次` : null;
}

/**
 * R13-T11: Build restrained cream-cardstock multiplayer finish postcard data model
 * with fixed 3-tier bottom action layout safe for 390x844 viewports.
 */
export function buildMultiplayerPostcardData(finishCard = {}, options = {}) {
  const fc = finishCard || {};
  const roomCode = typeof (options.roomCode ?? fc.roomCode) === 'string'
    ? String(options.roomCode ?? fc.roomCode).toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4)
    : '';
  const belltowerFlipCount = sanitizeInt(fc.belltowerFlipCount);
  const players = (Array.isArray(fc.players) ? fc.players : []).map((p) => ({
    id: String(p?.id ?? ''),
    label: String(p?.nickname || p?.label || p?.id || '玩家').slice(0, 8),
    color: p?.color || '#C93B4B',
    flags: sanitizeInt(p?.flags),
    disconnected: Boolean(p?.disconnected),
  }));

  return {
    theme: 'CREAM_CARDSTOCK',
    cardBg: '#F6F1E6',
    borderColor: '#B8924A',
    borderLayers: 1,
    borderWidth: 1.5,
    paperTexture: false,
    useBackdropBlur: false,
    roomCode,
    roundId: sanitizeInt(fc.roundId),
    roomSeed: fc.roomSeed ?? 20261225,
    players,
    tags: selectMultiplayerHighlightTags(fc),
    belltowerFlipCount,
    flipBadgeText: formatBelltowerFlipBadge(belltowerFlipCount),
    actions: Object.freeze([
      Object.freeze({ id: 'REMATCH_SAME_TOWN', label: '同镇复仇', role: 'primary' }),
      Object.freeze({ id: 'NEW_STREET', label: '换条街', role: 'secondary' }),
      Object.freeze({ id: 'BACK', label: '返回', role: 'tertiary' }),
    ]),
  };
}

/**
 * R13-T11: Compute non-overlapping 390x844 safe-zone layout for the multiplayer postcard
 * (single cream cardstock + single thin brass border + top thumbnail + compact bottom bar).
 */
export function computePostcardSafeLayout(viewW = 390, viewH = 844) {
  const w = Math.max(320, Number.isFinite(viewW) ? viewW : 390);
  const h = Math.max(520, Number.isFinite(viewH) ? viewH : 844);
  const sidePad = w <= 420 ? 16 : 28;
  const bottomBarH = w <= 420 ? 78 : 72;
  const bottomSafeMargin = 16;
  const cardX = sidePad;
  const cardY = w <= 420 ? 36 : 48;
  const cardW = Math.min(540, w - sidePad * 2);
  const cardMaxH = h - cardY - bottomBarH - bottomSafeMargin - 16;
  const cardH = Math.max(300, Math.min(520, cardMaxH));

  return {
    viewW: w,
    viewH: h,
    cardRect: { x: cardX + (w - sidePad * 2 - cardW) * 0.5, y: cardY, w: cardW, h: cardH },
    thumbnailRect: { x: cardX + 16, y: cardY + 16, w: cardW - 32, h: Math.round(cardH * 0.30) },
    bottomBarRect: { x: sidePad, y: h - bottomBarH - bottomSafeMargin, w: w - sidePad * 2, h: bottomBarH },
    gapBetweenCardAndBar: (h - bottomBarH - bottomSafeMargin) - (cardY + cardH),
  };
}

/**
 * R13-T11: Render restrained single-layer cream cardstock multiplayer postcard.
 * Zero paper grain overlay, zero golden sweep, zero corner snowflake stamps,
 * zero shadowBlur, zero backdrop blur.
 */
export function renderMultiplayerPostcardToCanvas(canvas, finishCard, options = {}) {
  const d = buildMultiplayerPostcardData(finishCard, options);
  const scale = Number.isFinite(options.scale) && options.scale > 0 ? options.scale : 2;
  const W = 720;
  const H = 480;
  canvas.width = Math.round(W * scale);
  canvas.height = Math.round(H * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) return { canvas, data: d };

  ctx.save();
  ctx.setTransform(scale, 0, 0, scale, 0, 0);

  // Solid cream cardstock base (zero paper texture)
  ctx.fillStyle = d.cardBg;
  ctx.fillRect(0, 0, W, H);

  // Single-layer thin brass border (strictly 1 border)
  ctx.strokeStyle = d.borderColor;
  ctx.lineWidth = d.borderWidth;
  ctx.strokeRect(14, 14, W - 28, H - 28);

  // Top compact village thumbnail window
  ctx.save();
  ctx.fillStyle = '#1B2742';
  ctx.fillRect(34, 34, W - 68, 126);
  ctx.fillStyle = '#DCE8F5';
  ctx.fillRect(34, 142, W - 68, 18);
  ctx.restore();

  // Optional flip count (ONLY when >= 2)
  if (d.flipBadgeText) {
    ctx.fillStyle = '#5B4626';
    ctx.font = '700 14px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'top';
    ctx.fillText(d.flipBadgeText, 36, 174);
  }

  // Deterministic 1-2 short tags (<= 4 chars each)
  if (d.tags.length > 0) {
    let tx = W - 36;
    ctx.font = '700 13px system-ui, -apple-system, sans-serif';
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'right';
    for (let i = d.tags.length - 1; i >= 0; i--) {
      const label = d.tags[i].label;
      const tw = ctx.measureText(label).width + 18;
      ctx.fillStyle = '#EFE6D2';
      ctx.strokeStyle = '#B8924A';
      ctx.lineWidth = 1;
      ctx.fillRect(tx - tw, 170, tw, 24);
      ctx.strokeRect(tx - tw, 170, tw, 24);
      ctx.fillStyle = '#3C2E1B';
      ctx.fillText(label, tx - 9, 182);
      tx -= tw + 8;
    }
  }

  // Player rows: strictly flag color + short nickname + flag count
  let py = 216;
  for (let i = 0; i < d.players.length && i < 6; i++) {
    const p = d.players[i];
    ctx.save();
    ctx.globalAlpha = p.disconnected ? 0.55 : 1;
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.moveTo(42, py + 4);
    ctx.lineTo(58, py + 10);
    ctx.lineTo(42, py + 16);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#241E18';
    ctx.font = '700 17px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'left';
    ctx.textBaseline = 'middle';
    ctx.fillText(p.label, 70, py + 11);

    ctx.textAlign = 'right';
    ctx.fillText(String(p.flags), W - 44, py + 11);
    ctx.restore();
    py += 32;
  }

  // Small bottom-right postmark / room code
  if (d.roomCode) {
    ctx.fillStyle = '#6E5A3C';
    ctx.font = '700 12px system-ui, -apple-system, sans-serif';
    ctx.textAlign = 'right';
    ctx.textBaseline = 'bottom';
    ctx.fillText(`ROOM ${d.roomCode}`, W - 36, H - 30);
  }

  ctx.restore();
  return { canvas, data: d };
}
