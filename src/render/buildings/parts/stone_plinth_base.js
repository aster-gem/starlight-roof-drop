/**
 * HB-06: 底部凸出石砌基座裙边（Stone Plinth Base）
 * 零构建纯 ES 模块，仅使用 Canvas 2D 标准路径、渐变与描边 API。
 * 严格限定单一零件职责：仅绘制凸出石砌基座裙边、上沿投影暗槽、顶面收边与贴地 AO。
 * 严禁混画墙脚积雪；严禁使用任何模糊阴影属性。
 */

const DEFAULT_PALETTE = {
  // 顶面受月光微照的收边压顶石
  capTop: '#6c7a94',
  capFace: '#4e5b73',
  capHighlight: '#9fb0cc',
  capEdgeShadow: '#232b3d',

  // 上沿与墙体衔接处的投影暗槽（>= 2px）
  wallSlotDeep: 'rgba(10, 14, 26, 0.88)',
  wallSlotMid: 'rgba(16, 22, 38, 0.56)',

  // 石砌块本体基色（冷灰蓝岩，适配星夜色温）
  stoneBase: '#3f4a61',
  stoneLight: '#56637d',
  stoneDark: '#2e374a',
  mortar: '#1a2030',
  bevelLight: 'rgba(182, 200, 228, 0.24)',
  bevelDark: 'rgba(12, 16, 28, 0.45)',
  speckLight: 'rgba(205, 218, 238, 0.14)',
  speckDark: 'rgba(14, 18, 30, 0.22)',

  // 底部贴地 AO 压暗线
  aoGroundDeep: 'rgba(6, 9, 18, 0.92)',
  aoGroundSoft: 'rgba(8, 12, 24, 0.42)',
  aoGroundLine: '#0c101d',
};

/**
 * 轻量确定性伪随机数生成器，保证帧间石缝与色调完全稳定。
 */
function createRng(seed) {
  let s = (seed >>> 0) || 1337;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(v, min, max) {
  return v < min ? min : v > max ? max : v;
}

function parseHexRgb(hex) {
  const clean = String(hex || '').replace('#', '');
  if (clean.length === 3) {
    return [
      parseInt(clean[0] + clean[0], 16),
      parseInt(clean[1] + clean[1], 16),
      parseInt(clean[2] + clean[2], 16),
    ];
  }
  const num = parseInt(clean.slice(0, 6), 16);
  return [(num >> 16) & 255, (num >> 8) & 255, num & 255];
}

function lerpColor(hexA, hexB, t) {
  const [r1, g1, b1] = parseHexRgb(hexA);
  const [r2, g2, b2] = parseHexRgb(hexB);
  const k = clamp(t, 0, 1);
  const r = Math.round(r1 + (r2 - r1) * k);
  const g = Math.round(g1 + (g2 - g1) * k);
  const b = Math.round(b1 + (b2 - b1) * k);
  return `rgb(${r}, ${g}, ${b})`;
}

/**
 * 绘制圆角或倒角矩形路径（兼容不支持 ctx.roundRect 的旧环境）。
 */
function traceBeveledRect(ctx, x, y, w, h, bevel = 1.2) {
  const b = Math.min(bevel, w * 0.25, h * 0.25);
  ctx.beginPath();
  ctx.moveTo(x + b, y);
  ctx.lineTo(x + w - b, y);
  ctx.lineTo(x + w, y + b);
  ctx.lineTo(x + w, y + h);
  ctx.lineTo(x, y + h);
  ctx.lineTo(x, y + b);
  ctx.closePath();
}

/**
 * 绘制底部凸出石砌基座裙边。
 *
 * @param {CanvasRenderingContext2D} ctx
 * @param {{ x: number, y: number, w?: number, h?: number, width?: number, height?: number }} bounds
 *   默认以墙体底边矩形传入；基座左右向外凸出 overhang。
 * @param {{
 *   overhang?: number,
 *   wallAlign?: 'wall' | 'outer',
 *   capHeight?: number,
 *   topShadowHeight?: number,
 *   aoHeight?: number,
 *   courses?: number,
 *   seed?: number,
 *   palette?: Partial<typeof DEFAULT_PALETTE>,
 * }} [opts]
 * @returns {{ x: number, y: number, w: number, h: number, overhang: number, topShadowHeight: number, courses: number }}
 */
export function drawStonePlinthBase(ctx, bounds, opts = {}) {
  if (!ctx || !bounds) return null;
  const bx = Number(bounds.x);
  const by = Number(bounds.y);
  const rawW = Number(bounds.w ?? bounds.width);
  const rawH = Number(bounds.h ?? bounds.height);
  if (!Number.isFinite(bx) || !Number.isFinite(by) || !Number.isFinite(rawW) || !Number.isFinite(rawH) || rawW <= 0 || rawH <= 0) return null;

  const isMobile = Boolean(opts.isMobile || opts.mobile || opts.device === 'mobile');
  const mainLw = isMobile ? 1.25 : 1.5;

  // 硬指标：基座高度 >= 8px
  const wInput = rawW;
  const h = Math.max(8, rawH);

  const overhang = Math.max(1.5, Number.isFinite(opts.overhang) ? opts.overhang : clamp(h * 0.25, 2.5, 5));
  const wallAlign = opts.wallAlign === 'outer' ? 'outer' : 'wall';
  const x = wallAlign === 'outer' ? bx : bx - overhang;
  const w = wallAlign === 'outer' ? Math.max(16, wInput) : Math.max(16, wInput + overhang * 2);
  const y = by;
  const bottomY = y + h;

  const palette = { ...DEFAULT_PALETTE, ...(opts.palette || {}) };
  const rng = createRng(opts.seed ?? Math.round(bx * 31 + by * 17 + w * 13));

  // 上沿与墙体衔接处的投影暗槽 >= 2px
  const topShadowHeight = Math.max(2, Number.isFinite(opts.topShadowHeight) ? opts.topShadowHeight : clamp(h * 0.22, 2.2, 4.5));
  // 清晰顶面收边压顶层
  const capHeight = clamp(Number.isFinite(opts.capHeight) ? opts.capHeight : h * 0.26, 2.2, Math.min(5.5, h * 0.42));
  const bodyTop = y + capHeight;
  const bodyH = Math.max(3.5, bottomY - bodyTop);

  // 底部贴地 AO 高度
  const aoHeight = Math.max(2, Number.isFinite(opts.aoHeight) ? opts.aoHeight : clamp(h * 0.24, 2.5, 5));

  // 石砌排数：高度 >= 15px 默认 2 排错缝，否则 1 排厚重条石
  const autoCourses = h >= 26 ? 3 : h >= 14.5 ? 2 : 1;
  const courses = Math.max(1, Math.min(4, Math.round(opts.courses ?? autoCourses)));

  ctx.save();

  // 1. 底部外溢贴地 AO 柔压（纯线性渐变，零模糊阴影）
  const groundAoGrad = ctx.createLinearGradient(0, bottomY - 0.5, 0, bottomY + aoHeight * 0.9);
  groundAoGrad.addColorStop(0, palette.aoGroundDeep);
  groundAoGrad.addColorStop(0.45, palette.aoGroundSoft);
  groundAoGrad.addColorStop(1, 'rgba(8, 12, 24, 0)');
  ctx.fillStyle = groundAoGrad;
  ctx.fillRect(x - 2, bottomY - 0.5, w + 4, aoHeight * 0.95);

  // 2. 基座外廓灰缝底板（微倒角收边）
  traceBeveledRect(ctx, x, y, w, h, Math.min(1.6, h * 0.14));
  ctx.fillStyle = palette.mortar;
  ctx.fill();

  // 3. 逐排错缝石砌块主体
  ctx.save();
  traceBeveledRect(ctx, x + 0.5, bodyTop, w - 1, bodyH, 0.8);
  ctx.clip();

  const mortarGap = h >= 14 ? 1.1 : 0.8;
  const courseH = bodyH / courses;

  for (let row = 0; row < courses; row++) {
    const ry = bodyTop + row * courseH + mortarGap * 0.45;
    const rh = Math.max(1.8, courseH - mortarGap * 0.9);
    const isEven = row % 2 === 1;
    const targetBlockW = clamp(courseH * (courses === 1 ? 2.15 : 1.95), 9, 24);

    let cursorX = x - (isEven ? targetBlockW * 0.45 : 0);
    while (cursorX < x + w) {
      const jitter = 0.78 + rng() * 0.44;
      const bw = Math.max(6, targetBlockW * jitter);
      const sx = cursorX + mortarGap * 0.45;
      const sw = bw - mortarGap * 0.9;
      cursorX += bw;

      if (sx + sw < x || sx > x + w) continue;

      // 单石色阶微扰（靠近底部略暗，营造垂直 AO）
      const depthBias = courses > 1 ? row / (courses - 1) : 0.35;
      const toneT = clamp(0.18 + rng() * 0.68 - depthBias * 0.24, 0, 1);
      const baseColor = toneT >= 0.5
        ? lerpColor(palette.stoneBase, palette.stoneLight, (toneT - 0.5) * 2)
        : lerpColor(palette.stoneDark, palette.stoneBase, toneT * 2);

      // 石块本体填充
      ctx.fillStyle = baseColor;
      ctx.fillRect(sx, ry, sw, rh);

      // 块内轻度竖向明暗过渡
      const blockGrad = ctx.createLinearGradient(0, ry, 0, ry + rh);
      blockGrad.addColorStop(0, palette.bevelLight);
      blockGrad.addColorStop(0.28, 'rgba(255, 255, 255, 0)');
      blockGrad.addColorStop(1, palette.bevelDark);
      ctx.fillStyle = blockGrad;
      ctx.fillRect(sx, ry, sw, rh);

      // 石块左上高光倒角线
      ctx.fillStyle = palette.bevelLight;
      ctx.fillRect(sx + 0.5, ry, Math.max(0, sw - 1), 0.75);
      ctx.fillRect(sx, ry + 0.5, 0.65, Math.max(0, rh - 1));

      // 石块右下压暗线
      ctx.fillStyle = palette.bevelDark;
      ctx.fillRect(sx + 0.4, ry + rh - 0.75, Math.max(0, sw - 0.4), 0.75);

      // 克制的石面颗粒微点（零雪感，仅冷岩肌理）
      if (sw >= 8 && rh >= 3.5) {
        const specks = 1 + Math.floor(rng() * 3);
        for (let i = 0; i < specks; i++) {
          const px = sx + 1.4 + rng() * Math.max(1, sw - 2.8);
          const py = ry + 1.0 + rng() * Math.max(1, rh - 2.0);
          const pr = 0.45 + rng() * 0.55;
          ctx.fillStyle = rng() > 0.45 ? palette.speckDark : palette.speckLight;
          ctx.fillRect(px, py, pr, pr);
        }
      }

      // 极少数石块增加细小凿痕/微裂纹
      if (sw >= 12 && rh >= 4.5 && rng() < 0.22) {
        const cx = sx + sw * (0.28 + rng() * 0.44);
        const cy = ry + rh * (0.2 + rng() * 0.25);
        ctx.strokeStyle = 'rgba(14, 18, 30, 0.42)';
        ctx.lineWidth = 1.0;
        ctx.beginPath();
        ctx.moveTo(cx, cy);
        ctx.lineTo(cx + (rng() - 0.5) * 3.2, cy + rh * (0.28 + rng() * 0.22));
        ctx.stroke();
      }
    }
  }

  // 基座左右两侧凸出立面收边暗面，增强体积感
  const leftEdgeGrad = ctx.createLinearGradient(x, 0, x + 3.2, 0);
  leftEdgeGrad.addColorStop(0, 'rgba(170, 192, 224, 0.22)');
  leftEdgeGrad.addColorStop(1, 'rgba(170, 192, 224, 0)');
  ctx.fillStyle = leftEdgeGrad;
  ctx.fillRect(x, bodyTop, 3.2, bodyH);

  const rightEdgeGrad = ctx.createLinearGradient(x + w - 4, 0, x + w, 0);
  rightEdgeGrad.addColorStop(0, 'rgba(10, 14, 24, 0)');
  rightEdgeGrad.addColorStop(1, 'rgba(10, 14, 24, 0.46)');
  ctx.fillStyle = rightEdgeGrad;
  ctx.fillRect(x + w - 4, bodyTop, 4, bodyH);

  ctx.restore();

  // 4. 顶面压顶收边石（清晰顶面收边）
  const capTopH = Math.max(1.0, capHeight * 0.46);
  const capFaceH = Math.max(1.0, capHeight - capTopH);

  // 压顶顶面斜切亮带
  traceBeveledRect(ctx, x, y, w, capTopH + 0.6, 1.1);
  ctx.fillStyle = palette.capTop;
  ctx.fill();

  // 压顶立面
  ctx.fillStyle = palette.capFace;
  ctx.fillRect(x + 0.2, y + capTopH, w - 0.4, capFaceH);

  // 压顶上沿 1px 清晰高光收边线
  ctx.fillStyle = palette.capHighlight;
  ctx.fillRect(x + 1.0, y + 0.25, Math.max(0, w - 2.0), 0.85);

  // 压顶竖向接缝（长基座分段）
  const capSegW = clamp(w / Math.max(2, Math.round(w / 28)), 18, 34);
  ctx.strokeStyle = 'rgba(20, 26, 40, 0.55)';
  ctx.lineWidth = 1.0;
  for (let cx = x + capSegW; cx < x + w - 6; cx += capSegW) {
    ctx.beginPath();
    ctx.moveTo(cx, y + 0.6);
    ctx.lineTo(cx, y + capHeight);
    ctx.stroke();
  }

  // 压顶下沿投影硬线
  ctx.fillStyle = palette.capEdgeShadow;
  ctx.fillRect(x, bodyTop - 0.5, w, 1.1);

  // 5. 上沿与墙体衔接处的投影暗槽（>= 2px）
  const wallX = wallAlign === 'outer' ? x + overhang : bx;
  const wallW = wallAlign === 'outer' ? Math.max(8, w - overhang * 2) : wInput;
  const slotGrad = ctx.createLinearGradient(0, y - topShadowHeight, 0, y + 0.2);
  slotGrad.addColorStop(0, 'rgba(10, 14, 26, 0)');
  slotGrad.addColorStop(0.32, palette.wallSlotMid);
  slotGrad.addColorStop(1, palette.wallSlotDeep);
  ctx.fillStyle = slotGrad;
  ctx.fillRect(wallX, y - topShadowHeight, wallW, topShadowHeight + 0.2);

  // 暗槽底根紧贴压顶石的 1px 深沟线
  ctx.fillStyle = 'rgba(7, 10, 20, 0.82)';
  ctx.fillRect(wallX, y - 1.0, wallW, 1.0);

  // 6. 压顶下方的石体上沿内压暗槽（增强凸出压檐厚重感）
  const underCapGrad = ctx.createLinearGradient(0, bodyTop, 0, bodyTop + Math.min(2.6, bodyH * 0.45));
  underCapGrad.addColorStop(0, 'rgba(8, 11, 22, 0.58)');
  underCapGrad.addColorStop(1, 'rgba(8, 11, 22, 0)');
  ctx.fillStyle = underCapGrad;
  ctx.fillRect(x + 0.5, bodyTop, w - 1, Math.min(2.6, bodyH * 0.45));

  // 7. 底部贴地 AO 压暗线（内部梯度 + 锐利接缝黑线）
  const innerAoH = Math.min(aoHeight, bodyH * 0.65);
  const innerAoGrad = ctx.createLinearGradient(0, bottomY - innerAoH, 0, bottomY);
  innerAoGrad.addColorStop(0, 'rgba(6, 9, 18, 0)');
  innerAoGrad.addColorStop(0.65, 'rgba(6, 9, 18, 0.45)');
  innerAoGrad.addColorStop(1, 'rgba(6, 9, 18, 0.82)');
  ctx.fillStyle = innerAoGrad;
  ctx.fillRect(x + 0.5, bottomY - innerAoH, w - 1, innerAoH);

  // 最底边贴地压暗实线
  ctx.fillStyle = palette.aoGroundLine;
  ctx.fillRect(x - 0.5, bottomY - 1.0, w + 1.0, 1.35);

  // 8. 干净的外轮廓描边（保证深蓝夜空下 1x 清晰度）
  traceBeveledRect(ctx, x + 0.35, y + 0.35, w - 0.7, h - 0.7, Math.min(1.4, h * 0.14));
  ctx.strokeStyle = 'rgba(12, 16, 28, 0.82)';
  ctx.lineWidth = mainLw;
  ctx.stroke();

  ctx.restore();

  return {
    x,
    y,
    w,
    h,
    overhang,
    topShadowHeight,
    courses,
    capHeight,
  };
}

export default drawStonePlinthBase;
