/**
 * src/render/fx.js — Multi-depth snow bokeh, periodic wish-bearing shooting stars,
 * wind-bent billowing chimney smoke, gentle bouncy snow-cap puffs on score,
 * golden bell-sparkle trail, Fever ribbon confetti + rising golden embers,
 * harmonic FEVER_START ring burst, hitstop-safe damped shake, particles, and floaters.
 */

import { CONSTANTS, PALETTE, EMOTE_META, sanitizeEmoteId, clamp, createRng } from '../core.js';
import { getSmokeSprites } from './textures.js';
import { drawHeavyGoldBox } from './toys/heavy_gold_box.js';
import { drawCandyCane } from './toys/candy_cane.js';
import { drawScallopChute } from './toys/scallop_chute.js';
import { drawCrystalSnowball } from './toys/crystal_snowball.js';
import { createAntiStrobeGuard } from './fx/anti_strobe_guard.js';
import { renderBurstFiveLayer, MAX_BURST_LAYERS } from './fx/burst_five_layer.js';

const _fxGradCache = new WeakMap();
const CONFETTI_MAX_COUNT = 36;
const DAWN_RITARDANDO_TOTAL_SEC = 2.87;
const BURST_POOL_SIZE = 16;

function getFxGradCache(ctx) {
  let map = _fxGradCache.get(ctx);
  if (!map) {
    map = Object.create(null);
    _fxGradCache.set(ctx, map);
  }
  return map;
}

const SQUALL_RGB_SLOTS = Object.freeze([
  '92, 230, 192',
  '127, 200, 248',
  '238, 244, 250',
]);

export function getMotionScale(reducedMotion = false) {
  return reducedMotion
    ? { shakeScale: 0.22, flashScale: 0.35, squallStep: 3 }
    : { shakeScale: 1.0, flashScale: 1.0, squallStep: 1 };
}

/**
 * Pure M21 helper: gate the delicate co-op REMATCH? sky ribbon spark so it
 * drifts softly across the partner's side of the sky only during PEER_INVITED.
 */
export function shouldShowRematchSkySpark({
  inCoopRoom = false,
  peerReady = false,
  selfReady = false,
  active = false,
} = {}) {
  return Boolean(inCoopRoom && peerReady && !selfReady && !active);
}

export function createFxController(seed = 9001) {
  let reducedMotion = false;
  const rng = createRng(seed);
  const particles = [];
  const trail = [];
  const floaters = [];
  const confetti = [];
  const smoke = [];
  const embers = [];
  const rings = [];
  const snow = [];
  const shootingStars = [];
  const starBridges = [];
  const ghostGifts = [];
  const emotes = [];

  for (let i = 0; i < 64; i++) {
    const depth = rng.range(0.35, 1.0);
    snow.push({
      x: rng.range(0, 1400),
      y: rng.range(-480, 760),
      r: lerpRange(1.4, 4.6, depth),
      speedY: lerpRange(24, 78, depth),
      drift: rng.range(-10, 10),
      alpha: lerpRange(0.22, 0.72, depth),
      depth,
    });
  }

  function lerpRange(a, b, t) {
    return a + (b - a) * t;
  }

  let shakeAmp = 0;
  let shakeTime = 0;
  const shakeOut = { x: 0, y: 0 };
  const strobeGuard = createAntiStrobeGuard({
    windowSec: 1.0,
    maxFlashesPerWindow: 3,
    minIntervalSec: 0.22,
    maxAlpha: 0.34,
  });
  let fxClock = 0;
  let maxBurstLayer = MAX_BURST_LAYERS;
  const burstHandles = [];
  for (let i = 0; i < BURST_POOL_SIZE; i++) {
    burstHandles.push({ active: false, x: 0, y: 0, radius: 22, life: 0, phase: 0, alpha: 1 });
  }
  let burstWriteIdx = 0;

  let auroraFlash = 0;
  let forgeBloom = 0;
  let hitFlash = 0;
  let trailAcc = 0;
  let confettiAcc = 0;
  let smokeAcc = 0;
  let emberAcc = 0;
  let feverPulsePhase = 0;
  let nextShootingStarTimer = 3.2;
  let squallIntensity = 0;
  let dawnRitardElapsed = -1;

  // R7-W2-01: Zero-GC pre-allocated batch buckets for drawSnowAndConfetti
  const SNOW_DOT_ALPHAS = [0.35, 0.60, 0.85];
  const snowDotBuckets = [[], [], []];
  const snowStreakBuckets = [
    { color: PALETTE.snow, lw: 0.95, items: [], sumAlpha: 0 },
    { color: PALETTE.snow, lw: 1.65, items: [], sumAlpha: 0 },
    { color: PALETTE.auroraCyan, lw: 0.95, items: [], sumAlpha: 0 },
    { color: PALETTE.auroraCyan, lw: 1.65, items: [], sumAlpha: 0 },
  ];
  const sparkBucketList = [
    { color: PALETTE.starGold, items: [], sumAlpha: 0, count: 0 },
    { color: PALETTE.starGold, items: [], sumAlpha: 0, count: 0 },
    { color: PALETTE.auroraMint, items: [], sumAlpha: 0, count: 0 },
    { color: PALETTE.auroraMint, items: [], sumAlpha: 0, count: 0 },
    { color: '#FFF3C4', items: [], sumAlpha: 0, count: 0 },
    { color: '#FFF3C4', items: [], sumAlpha: 0, count: 0 },
  ];
  const sparkExtraBuckets = [];
  function pushSparkItem(color, alpha, x, y, r) {
    if (alpha < 0.04) return;
    const tier = alpha < 0.44 ? 0 : 1;
    let b = null;
    if (color === PALETTE.starGold) b = sparkBucketList[tier];
    else if (color === PALETTE.auroraMint) b = sparkBucketList[2 + tier];
    else if (color === '#FFF3C4') b = sparkBucketList[4 + tier];
    else {
      for (let k = 0; k < sparkExtraBuckets.length; k++) {
        const eb = sparkExtraBuckets[k];
        if (eb.color === color && eb.tier === tier) {
          b = eb;
          break;
        }
      }
      if (!b) {
        b = { color, tier, items: [], sumAlpha: 0, count: 0 };
        sparkExtraBuckets.push(b);
      }
    }
    b.items.push(x, y, r);
    b.sumAlpha += alpha;
    b.count++;
  }
  function flushSparkBuckets(ctx) {
    for (let k = 0; k < sparkBucketList.length; k++) {
      const b = sparkBucketList[k];
      if (b.count === 0) continue;
      ctx.fillStyle = b.color;
      ctx.globalAlpha = clamp(b.sumAlpha / b.count, 0.04, 1);
      ctx.beginPath();
      const arr = b.items;
      for (let j = 0; j < arr.length; j += 3) {
        const px = arr[j];
        const py = arr[j + 1];
        const pr = arr[j + 2];
        if (pr <= 2 && typeof ctx.rect === 'function') {
          ctx.rect(px - pr, py - pr, pr * 2, pr * 2);
        } else {
          ctx.moveTo(px + pr, py);
          ctx.arc(px, py, pr, 0, Math.PI * 2);
        }
      }
      ctx.fill();
    }
    for (let k = 0; k < sparkExtraBuckets.length; k++) {
      const b = sparkExtraBuckets[k];
      if (b.count === 0) continue;
      ctx.fillStyle = b.color;
      ctx.globalAlpha = clamp(b.sumAlpha / b.count, 0.04, 1);
      ctx.beginPath();
      const arr = b.items;
      for (let j = 0; j < arr.length; j += 3) {
        const px = arr[j];
        const py = arr[j + 1];
        const pr = arr[j + 2];
        if (pr <= 2 && typeof ctx.rect === 'function') {
          ctx.rect(px - pr, py - pr, pr * 2, pr * 2);
        } else {
          ctx.moveTo(px + pr, py);
          ctx.arc(px, py, pr, 0, Math.PI * 2);
        }
      }
      ctx.fill();
    }
  }

  function spawnFiveLayerBurst(x, y, radius = 22, alpha = 0.92) {
    const h = burstHandles[burstWriteIdx];
    burstWriteIdx = (burstWriteIdx + 1) % BURST_POOL_SIZE;
    h.active = true;
    h.x = x;
    h.y = y;
    h.radius = radius;
    h.life = 1.0;
    h.phase = rng.range(0, Math.PI * 2);
    h.alpha = alpha;
  }

  function requestAuroraFlash(reqAlpha) {
    const res = strobeGuard.requestFlash(fxClock, reqAlpha);
    if (res.allowed) {
      auroraFlash = Math.min(0.34, Math.max(auroraFlash, res.alpha));
    }
  }

  function requestHitFlash(reqAlpha) {
    const res = strobeGuard.requestFlash(fxClock, reqAlpha);
    if (res.allowed) {
      hitFlash = Math.min(0.34, Math.max(hitFlash, res.alpha));
    }
  }

  function spawnShootingStar(viewW = 1280, worldTopY = 0, customOpts = null) {
    const startX = customOpts?.x ?? rng.range(viewW * 0.18, viewW * 0.98);
    const startY = customOpts?.y ?? (worldTopY + rng.range(16, 150));
    const speed = customOpts?.speed ?? rng.range(420, 580);
    const angle = customOpts?.angle ?? rng.range(Math.PI * 0.74, Math.PI * 0.83); // Graceful diagonal left-downward
    const color = customOpts?.color ?? (rng.next() < 0.35 ? PALETTE.auroraMint : '#FFF3B0');
    shootingStars.push({
      x: startX,
      y: startY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      tailLen: customOpts?.tailLen ?? rng.range(115, 175),
      life: customOpts?.life ?? 1.05,
      maxLife: customOpts?.life ?? 1.05,
      color,
    });
  }

  function spawnBurst(x, y, count, color, speedMin, speedMax, sizeMin, sizeMax, lifeMin, lifeMax) {
    if (count >= 14) {
      spawnFiveLayerBurst(x, y, Math.min(34, 16 + count * 0.45), 0.85);
    }
    for (let i = 0; i < count; i++) {
      const ang = rng.range(0, Math.PI * 2);
      const spd = rng.range(speedMin, speedMax);
      particles.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - rng.range(30, 110),
        size: rng.range(sizeMin, sizeMax),
        color,
        life: rng.range(lifeMin, lifeMax),
        maxLife: lifeMax,
        gravity: 420,
      });
    }
  }

  function spawnSnowCapPuff(x, y, count = 8) {
    for (let i = 0; i < count; i++) {
      const spread = rng.range(-26, 26);
      particles.push({
        x: x + spread * 0.45,
        y: y - 1,
        vx: spread * 1.9,
        vy: -rng.range(42, 95),
        size: rng.range(3.5, 6.2),
        color: PALETTE.snow,
        life: rng.range(0.45, 0.75),
        maxLife: 0.75,
        gravity: 210,
      });
    }
  }

  function addFloater(x, y, text, color, scale = 1, opts = null) {
    floaters.push({
      x,
      y,
      text,
      color,
      life: opts && opts.life ? opts.life : 0.9,
      maxLife: opts && opts.life ? opts.life : 0.9,
      vy: opts && opts.vy !== undefined ? opts.vy : -54,
      scale,
      halo: Boolean(opts && opts.halo),
    });
  }

  function spawnHarmonicRings(sx, sy) {
    rings.push({ x: sx, y: sy, r: 24, maxR: 260, life: 0.95, maxLife: 0.95, color: PALETTE.starGold });
    rings.push({ x: sx, y: sy, r: 12, maxR: 200, life: 0.78, maxLife: 0.78, color: PALETTE.auroraMint });
  }

  return {
    reset() {
      particles.length = 0;
      trail.length = 0;
      floaters.length = 0;
      confetti.length = 0;
      smoke.length = 0;
      embers.length = 0;
      rings.length = 0;
      shootingStars.length = 0;
      starBridges.length = 0;
      ghostGifts.length = 0;
      emotes.length = 0;
      nextShootingStarTimer = 3.2;
      squallIntensity = 0;
      dawnRitardElapsed = -1;
      shakeAmp = 0;
      shakeTime = 0;
      auroraFlash = 0;
      forgeBloom = 0;
      hitFlash = 0;
      fxClock = 0;
      strobeGuard.reset();
      for (let i = 0; i < burstHandles.length; i++) burstHandles[i].active = false;
    },

    stepFx(events, state, dt) {
      const safeDt = clamp(dt, 0, CONSTANTS.MAX_FRAME_DT);
      feverPulsePhase += safeDt * 3.8;
      if (dawnRitardElapsed >= 0) dawnRitardElapsed += safeDt;

      const weatherId = state.weatherEvent ? state.weatherEvent.id : null;
      const isStarfall = weatherId === 'SILVER_STARFALL';
      const isSquall = weatherId === 'POLAR_SQUALL';
      const isRush = weatherId === 'CHIMNEY_RUSH';
      const squallTarget = isSquall ? 1 : 0;
      if (squallIntensity < squallTarget) {
        squallIntensity = clamp(squallIntensity + safeDt / 0.9, 0, 1);
      } else if (squallIntensity > squallTarget) {
        squallIntensity = clamp(squallIntensity - safeDt / 1.1, 0, 1);
      }

      // Periodic graceful wish-bearing shooting stars (cascading silver-gold in SILVER_STARFALL!)
      nextShootingStarTimer -= safeDt;
      if (nextShootingStarTimer <= 0) {
        const starColor = isStarfall
          ? (rng.next() < 0.52 ? '#E8F2FF' : '#FFE484')
          : undefined;
        spawnShootingStar(
          state.viewW || 1280,
          state.viewportMode === 'portrait' ? -220 : 0,
          isStarfall ? { color: starColor, tailLen: rng.range(150, 235), speed: rng.range(480, 660), life: 1.15 } : null
        );
        nextShootingStarTimer = isStarfall
          ? rng.range(0.24, 0.48)
          : (state.feverActive ? rng.range(2.6, 4.4) : rng.range(5.8, 9.2));
      }

      // Ambient parallax snow bokeh
      const windX = state.windAccel * 2.4 + (state.windTelegraphTimer > 0 ? state.windDir * 95 : 0);
      const wrapW = Math.max(1280, state.viewW + 120);
      for (let i = 0; i < snow.length; i++) {
        const s = snow[i];
        s.x += (windX * s.depth - state.scrollSpeed * 0.16 * s.depth + s.drift) * safeDt;
        s.y += s.speedY * safeDt;
        if (s.y > 760) {
          s.y = -480;
          s.x = rng.range(0, wrapW);
        }
        if (s.x < -60) s.x += wrapW + 60;
        if (s.x > wrapW) s.x -= wrapW + 60;
      }

      // Billowing wind-bent smoke puffs from active open chimneys (organic mid-screen wind gauge!)
      smokeAcc += safeDt;
      if (smokeAcc >= 0.16) {
        smokeAcc = 0;
        const smokeTime = Number.isFinite(state.elapsedSec) ? state.elapsedSec : fxClock;
        const useStagger = !reducedMotion;
        const driftScale = (useStagger && isSquall) ? 1.18 : 0.9;
        const vyMin = (useStagger && isSquall) ? 20 : 28;
        const vyMax = (useStagger && isSquall) ? 34 : 46;
        for (let i = 0; i < state.chimneys.length; i++) {
          const c = state.chimneys[i];
          if (c.type === 'CLOSED_LID' && !c.lidBroken) continue;
          const sx = c.cx - state.camX;
          if (sx < -60 || sx > state.viewW + 60) continue;
          const phase = Number.isFinite(c.urgencyPhase) ? c.urgencyPhase : 0;
          const smokeProb = useStagger
            ? (0.58 + 0.15 * Math.sin(smokeTime * 2.2 + phase))
            : 0.75;
          if (rng.next() < smokeProb) {
            const isGold = c.type === 'GOLDEN_WISH'
              || state.feverActive
              || (useStagger && isRush && rng.next() < 0.25);
            const isSilver = useStagger && isStarfall && !isGold && rng.next() < 0.18;
            smoke.push({
              x: c.cx + rng.range(-c.openW * 0.22, c.openW * 0.22),
              y: c.topY - 2,
              vx: state.windAccel * driftScale + rng.range(-8, 8),
              vy: -rng.range(vyMin, vyMax),
              r: rng.range(7, 13),
              grow: rng.range(12, 20),
              life: rng.range(1.6, 2.5),
              maxLife: 2.5,
              gold: isGold,
              silver: isSilver,
            });
          }
        }
      }

      // Falling gift trails: shimmering star sparks for STAR_ORNAMENT, wind-breaker gold streaks for HEAVY_GOLD in POLAR_SQUALL
      if (Array.isArray(state.gifts) && state.gifts.length > 0) {
        for (let i = 0; i < state.gifts.length; i++) {
          const g = state.gifts[i];
          if (!g.alive) continue;
          if ((g.type === 'STAR_ORNAMENT' || isStarfall) && rng.next() < (isStarfall ? 0.85 : 0.45)) {
            particles.push({
              x: g.x + rng.range(-8, 8),
              y: g.y - rng.range(2, 10),
              vx: rng.range(-24, 24),
              vy: rng.range(-30, 12),
              size: rng.range(2.0, 4.0),
              color: rng.next() < 0.5 ? '#E8F2FF' : PALETTE.starGold,
              life: rng.range(0.28, 0.52),
              maxLife: 0.52,
              gravity: 40,
            });
          } else if (g.type === 'HEAVY_GOLD' && isSquall && rng.next() < 0.92) {
            particles.push({
              x: g.x + rng.range(-10, 10),
              y: g.y - rng.range(4, 14),
              vx: -state.windAccel * 0.35 + rng.range(-30, 30),
              vy: rng.range(-95, -25),
              size: rng.range(2.2, 4.5),
              color: rng.next() < 0.65 ? PALETTE.starGold : '#FFF6CC',
              life: rng.range(0.22, 0.42),
              maxLife: 0.42,
              gravity: 80,
            });
          }
        }
      }

      // Golden bell-sparkle trail behind sleigh
      trailAcc += safeDt;
      const trailStep = state.feverActive ? 0.024 : 0.055;
      if (trailAcc >= trailStep) {
        trailAcc = 0;
        trail.push({
          x: state.sleigh.screenX - 18,
          y: state.sleigh.y + 8 + rng.range(-7, 7),
          r: state.feverActive ? rng.range(2.2, 4.4) : rng.range(1.4, 2.8),
          life: state.feverActive ? 0.72 : 0.48,
          maxLife: state.feverActive ? 0.72 : 0.48,
          color: state.feverActive && rng.next() < 0.4 ? PALETTE.auroraMint : PALETTE.starGold,
        });
      }

      // Fever confetti ribbons + rising golden embers
      if (state.feverActive) {
        confettiAcc += safeDt;
        if (confettiAcc >= 0.14 && confetti.length < CONFETTI_MAX_COUNT) {
          confettiAcc = 0;
          confetti.push({
            x: rng.range(0, state.viewW),
            y: -40,
            vx: rng.range(-18, 18),
            vy: rng.range(48, 92),
            rot: rng.range(0, Math.PI * 2),
            vRot: rng.range(-2.2, 2.2),
            w: rng.range(2.6, 4.8),
            h: rng.range(1.6, 2.8),
            color: rng.next() < 0.65 ? PALETTE.starGold : PALETTE.auroraMint,
            life: 3.6,
          });
        }
        emberAcc += safeDt;
        if (emberAcc >= 0.045) {
          emberAcc = 0;
          embers.push({
            x: rng.range(0, state.viewW),
            y: CONSTANTS.GROUND_Y - rng.range(0, 40),
            vx: rng.range(-18, 18),
            vy: -rng.range(48, 110),
            r: rng.range(1.6, 3.6),
            life: rng.range(1.6, 3.0),
            maxLife: 3.0,
            color: rng.next() < 0.65 ? PALETTE.starGold : PALETTE.auroraMint,
          });
        }
      }

      // Fan-out SimEvent[]
      if (events && events.length > 0) {
        for (let i = 0; i < events.length; i++) {
          const ev = events[i];
          switch (ev.type) {
            case 'FORGE_READY':
              forgeBloom = 1.0;
              break;
            case 'WEATHER_START': {
              const label = ev.id === 'SILVER_STARFALL' ? '✦ 银色星雨' : (ev.id === 'POLAR_SQUALL' ? '❄ 极地疾风' : '♪ 烟囱高峰');
              const clr = ev.id === 'SILVER_STARFALL' ? '#DCE8FF' : (ev.id === 'POLAR_SQUALL' ? '#7FC8F8' : PALETTE.starGold);
              const isNarrow = (state.viewW || 1280) <= 640;
              requestAuroraFlash(0.55);
              addFloater(
                state.camX + (state.viewW || 1280) * 0.5,
                isNarrow ? 114 : 156,
                label,
                clr,
                isNarrow ? 1.18 : 1.32,
                { halo: true, vy: isNarrow ? -24 : -42, life: 1.25 }
              );
              break;
            }
            case 'GIFT_SCORED':
              spawnBurst(ev.x, ev.y, 12, PALETTE.starGold, 45, 160, 2.5, 5, 0.35, 0.7);
              spawnSnowCapPuff(ev.x, ev.y, 7);
              if (ev.chimneyType === 'GOLDEN_WISH') {
                rings.push({ x: ev.x - state.camX, y: ev.y, r: 10, maxR: 92, life: 0.62, maxLife: 0.62, color: PALETTE.starGold, alphaScale: 0.72, lwScale: 0.85 });
                for (let m = 0; m < 5; m++) {
                  embers.push({
                    x: ev.x - state.camX + rng.range(-18, 18),
                    y: ev.y + rng.range(-6, 8),
                    vx: rng.range(-18, 18),
                    vy: rng.range(-64, -26),
                    r: rng.range(1.6, 2.8),
                    color: m % 3 === 0 ? '#FFF3C4' : PALETTE.starGold,
                    life: rng.range(0.55, 0.95),
                    maxLife: 0.95,
                  });
                }
              }
              addFloater(ev.x, ev.y - 26, ev.windBreakerBonus ? `⚡ +${ev.points}` : `+${ev.points}`, ev.windBreakerBonus ? PALETTE.starGold : PALETTE.snow, ev.windBreakerBonus ? 1.15 : 1.0);
              break;
            case 'PERFECT_DROP':
              spawnBurst(ev.x, ev.y, 22, PALETTE.auroraMint, 75, 230, 3, 6, 0.45, 0.85);
              spawnSnowCapPuff(ev.x, ev.y, 10);
              if (ev.chimneyType === 'GOLDEN_WISH') {
                rings.push({ x: ev.x - state.camX, y: ev.y, r: 12, maxR: 116, life: 0.68, maxLife: 0.68, color: PALETTE.starGold, alphaScale: 0.76, lwScale: 0.9 });
                for (let m = 0; m < 7; m++) {
                  embers.push({
                    x: ev.x - state.camX + rng.range(-22, 22),
                    y: ev.y + rng.range(-8, 8),
                    vx: rng.range(-22, 22),
                    vy: rng.range(-72, -30),
                    r: rng.range(1.8, 3.0),
                    color: m % 3 === 0 ? '#FFF3C4' : PALETTE.starGold,
                    life: rng.range(0.6, 1.0),
                    maxLife: 1.0,
                  });
                }
              }
              addFloater(ev.x, ev.y - 34, `✦ +${ev.points}`, PALETTE.starGold, 1.28);
              requestAuroraFlash(0.45);
              break;
            case 'LID_SHATTERED':
              shakeAmp = 10;
              shakeTime = 0.28;
              requestHitFlash(0.34);
              spawnBurst(ev.x, ev.y, 26, PALETTE.snow, 90, 290, 3, 6.5, 0.4, 0.85);
              spawnBurst(ev.x, ev.y, 12, PALETTE.starGold, 80, 210, 2.5, 5, 0.3, 0.65);
              addFloater(ev.x, ev.y - 30, `CRACK +${ev.points}`, PALETTE.starGold, 1.22);
              break;
            case 'LID_BLOCKED':
              shakeAmp = 8;
              shakeTime = 0.22;
              rings.push({ x: ev.x - state.camX, y: ev.y, r: 10, maxR: 72, life: 0.36, maxLife: 0.36, color: '#7E8D9E', alphaScale: 0.46, lwScale: 0.75 });
              spawnBurst(ev.x, ev.y, 14, PALETTE.closedLidRim, 60, 190, 2.5, 5, 0.3, 0.6);
              break;
            case 'ORNAMENT_SHATTER':
              spawnBurst(ev.x, ev.y, 18, PALETTE.auroraCyan, 60, 190, 2, 4.5, 0.35, 0.7);
              break;
            case 'ROOF_THUD':
              spawnBurst(ev.x, ev.y, 8, PALETTE.snow, 30, 95, 2, 4, 0.25, 0.5);
              break;
            case 'FEVER_START':
              requestAuroraFlash(0.34);
              shakeAmp = 5;
              shakeTime = 0.2;
              spawnHarmonicRings(state.sleigh.screenX, state.sleigh.y);
              break;
            case 'LIFE_LOST':
              shakeAmp = 9;
              shakeTime = 0.25;
              break;
            case 'LANTERN_RUNG':
              spawnBurst(ev.x, ev.y, 14, '#FFD089', 50, 165, 2.2, 4.8, 0.35, 0.72);
              rings.push({ x: ev.x - state.camX, y: ev.y, r: 12, maxR: 78, life: 0.55, maxLife: 0.55, color: '#FFD089' });
              addFloater(ev.x, ev.y - 22, `+${ev.points}`, '#FFD089', 1.05);
              break;
            case 'BELL_RUNG':
              spawnBurst(ev.x, ev.y, 16, '#FFF3B0', 60, 190, 2.5, 5.0, 0.35, 0.72);
              rings.push({ x: ev.x - state.camX, y: ev.y, r: 14, maxR: 96, life: 0.58, maxLife: 0.58, color: '#FFF3B0' });
              addFloater(ev.x, ev.y - 24, `♪ +${ev.points}`, '#FFF3B0', 1.12);
              break;
            case 'BELL_SHATTER_RING':
              shakeAmp = 7;
              shakeTime = 0.22;
              requestHitFlash(0.32);
              spawnBurst(ev.x, ev.y, 26, PALETTE.starGold, 95, 280, 2.8, 6.2, 0.4, 0.85);
              spawnBurst(ev.x, ev.y, 12, '#FFFFFF', 70, 210, 2.0, 4.2, 0.3, 0.65);
              rings.push({ x: ev.x - state.camX, y: ev.y, r: 16, maxR: 155, life: 0.68, maxLife: 0.68, color: PALETTE.starGold });
              rings.push({ x: ev.x - state.camX, y: ev.y, r: 8, maxR: 112, life: 0.54, maxLife: 0.54, color: '#FFFFFF' });
              addFloater(ev.x, ev.y - 28, `✦ +${ev.points}`, PALETTE.starGold, 1.25);
              break;
            case 'LIFE_RESTORED':
              requestAuroraFlash(0.30);
              spawnBurst(ev.x, ev.y, 18, PALETTE.auroraMint, 60, 185, 2.5, 5.5, 0.4, 0.8);
              break;
            case 'AURORA_NOVA': {
              // R24 polish: auto-fade old weather floaters so AURORA NOVA sits cleanly alone
              for (let fi = floaters.length - 1; fi >= 0; fi--) {
                const fl = floaters[fi];
                if (fl && (fl.text.includes('银色星雨') || fl.text.includes('极地疾风') || fl.text.includes('烟囱高峰'))) {
                  fl.life = Math.min(fl.life, 0.14);
                }
              }
              requestAuroraFlash(0.34);
              shakeAmp = 8;
              shakeTime = 0.32;
              requestHitFlash(0.42);
              const maxSpan = Math.max(760, (state.viewW || 1280) * 1.15);
              rings.push({ x: state.sleigh.screenX, y: state.sleigh.y, r: 28, maxR: maxSpan, life: 1.25, maxLife: 1.25, color: PALETTE.starGold });
              rings.push({ x: state.sleigh.screenX, y: state.sleigh.y, r: 16, maxR: maxSpan * 0.86, life: 1.08, maxLife: 1.08, color: PALETTE.auroraMint });
              spawnBurst(state.camX + state.sleigh.screenX, state.sleigh.y, 28, PALETTE.starGold, 90, 290, 2.8, 6.2, 0.5, 1.0);
              spawnBurst(state.camX + state.sleigh.screenX, state.sleigh.y, 24, PALETTE.auroraMint, 80, 260, 2.5, 5.5, 0.45, 0.95);
              const isNarrowNova = (state.viewW || 1280) <= 640;
              addFloater(state.camX + (state.viewW || 1280) * 0.5, isNarrowNova ? 128 : 184, '✦ AURORA NOVA', PALETTE.starGold, isNarrowNova ? 1.22 : 1.38, { halo: true, life: 1.45, vy: -22 });
              break;
            }
            case 'CHARGE_SLAM':
              shakeAmp = Math.max(shakeAmp, 7.5);
              shakeTime = Math.max(shakeTime, 0.24);
              requestHitFlash(0.28);
              rings.push({ x: ev.x - state.camX, y: ev.y, r: 14, maxR: 132, life: 0.52, maxLife: 0.52, color: PALETTE.starGold });
              rings.push({ x: ev.x - state.camX, y: ev.y, r: 8, maxR: 92, life: 0.40, maxLife: 0.40, color: PALETTE.amberWindow });
              spawnBurst(ev.x, ev.y, 18, PALETTE.starGold, 70, 240, 2.6, 5.4, 0.34, 0.72);
              break;
            case 'BANK_BOUNCE':
              rings.push({ x: ev.x - state.camX, y: ev.y, r: 6, maxR: 46, life: 0.34, maxLife: 0.34, color: PALETTE.starGold });
              spawnBurst(ev.x, ev.y, 10, PALETTE.starGold, 45, 145, 2.0, 4.0, 0.24, 0.48);
              break;
            case 'BANK_SHOT':
              shakeAmp = Math.max(shakeAmp, 5.0);
              shakeTime = Math.max(shakeTime, 0.16);
              rings.push({ x: ev.x - state.camX, y: ev.y, r: 10, maxR: 96, life: 0.48, maxLife: 0.48, color: PALETTE.starGold });
              spawnBurst(ev.x, ev.y, 16, PALETTE.starGold, 65, 210, 2.2, 4.8, 0.32, 0.64);
              addFloater(ev.x, ev.y - 34, `BANK! +${ev.points || 80}`, PALETTE.starGold, 1.24, { halo: true });
              break;
            case 'POND_SKIP':
              rings.push({ x: ev.hitX, y: ev.y + 8, r: 8, maxR: 64, life: 0.44, maxLife: 0.44, color: PALETTE.auroraMint });
              spawnBurst(ev.x, ev.y, 12, '#DCEFFF', 55, 165, 2.0, 4.2, 0.30, 0.58);
              addFloater(ev.x, ev.y - 26, `SKIP ×${ev.skipCount} +${ev.points}`, PALETTE.auroraMint, 1.12);
              break;
            case 'ICE_BOUNCE':
              rings.push({ x: ev.x - state.camX, y: ev.y, r: 6, maxR: 44, life: 0.32, maxLife: 0.32, color: '#BCEEF5' });
              spawnBurst(ev.x, ev.y, 10, '#BCEEF5', 45, 130, 2.0, 4.0, 0.25, 0.50);
              addFloater(ev.x, ev.y - 22, ev.shielded ? 'SHIELD!' : 'ICE!', '#BCEEF5', 1.02);
              break;
            case 'ICE_SHATTER':
              shakeAmp = Math.max(shakeAmp, 9.0);
              shakeTime = Math.max(shakeTime, 0.28);
              requestHitFlash(0.38);
              rings.push({ x: ev.x - state.camX, y: ev.y, r: 12, maxR: 138, life: 0.56, maxLife: 0.56, color: '#BCEEF5' });
              spawnBurst(ev.x, ev.y, 26, '#D8F6FA', 95, 290, 2.8, 6.0, 0.38, 0.82);
              spawnBurst(ev.x, ev.y, 12, PALETTE.starGold, 70, 210, 2.4, 4.8, 0.30, 0.65);
              addFloater(ev.x, ev.y - 32, `❄ +${ev.points || 120}`, '#D8F6FA', 1.24, { halo: true });
              break;
            case 'FIREWORK_DEFUSED':
              shakeAmp = Math.max(shakeAmp, 8.5);
              shakeTime = Math.max(shakeTime, 0.26);
              requestHitFlash(0.36);
              rings.push({ x: ev.x - state.camX, y: ev.y, r: 16, maxR: 170, life: 0.66, maxLife: 0.66, color: PALETTE.berryCrimson });
              rings.push({ x: ev.x - state.camX, y: ev.y, r: 10, maxR: 125, life: 0.52, maxLife: 0.52, color: PALETTE.starGold });
              spawnBurst(ev.x, ev.y, 28, PALETTE.starGold, 90, 270, 2.6, 5.6, 0.36, 0.82);
              spawnBurst(ev.x, ev.y, 16, PALETTE.berryCrimson, 80, 240, 2.4, 5.0, 0.32, 0.72);
              addFloater(ev.x, ev.y - 28, `✦ +${ev.points || 150} NOVA+20%`, PALETTE.starGold, 1.2, { halo: true });
              break;
            case 'FIREWORK_STARTLE':
              shakeAmp = Math.max(shakeAmp, 7.0);
              shakeTime = Math.max(shakeTime, 0.24);
              spawnBurst(ev.x, ev.y, 14, PALETTE.berryCrimson, 60, 180, 2.2, 4.5, 0.28, 0.56);
              break;
            case 'AURORA_NOVA_END':
              requestAuroraFlash(0.85);
              spawnBurst(state.camX + (state.viewW || 1280) * 0.5, 190, 32, PALETTE.starGold, 100, 320, 3.0, 6.2, 0.5, 1.1);
              addFloater(state.camX + (state.viewW || 1280) * 0.5, 180, `✦ +${ev.burstBonus || 250}`, PALETTE.starGold, 1.32, { halo: true });
              break;
            case 'DAWN_COMPLETE': {
              requestAuroraFlash(0.34);
              dawnRitardElapsed = 0;
              const vw = state.viewW || 1280;
              const budget = Math.max(0, Math.min(24, CONFETTI_MAX_COUNT - confetti.length));
              for (let k = 0; k < budget; k++) {
                confetti.push({
                  x: rng.range(0, vw),
                  y: rng.range(-60, 120),
                  vx: rng.range(-28, 28),
                  vy: rng.range(42, 108),
                  rot: rng.range(0, Math.PI * 2),
                  vRot: rng.range(-2.5, 2.5),
                  w: rng.range(2.6, 4.8),
                  h: rng.range(1.6, 2.8),
                  color: k % 3 === 0 ? PALETTE.starGold : (k % 3 === 1 ? '#FFF3C4' : PALETTE.auroraMint),
                  life: 3.8,
                  dawnRitard: true,
                });
              }
              break;
            }
            case 'ECHO_CATCH': {
              const ex = ev.screenX ?? state.sleigh.screenX;
              const ey = ev.y ?? state.sleigh.y;
              const wx = state.camX + ex;
              rings.push({ x: ex, y: ey, r: 10, maxR: 92, life: 0.56, maxLife: 0.56, color: PALETTE.starGold });
              rings.push({ x: ex, y: ey, r: 6, maxR: 68, life: 0.48, maxLife: 0.48, color: PALETTE.auroraCyan });
              spawnBurst(wx, ey, 14, PALETTE.starGold, 65, 190, 2.2, 3.8, 0.32, 0.58);
              spawnBurst(wx, ey, 10, PALETTE.auroraCyan, 50, 165, 2.0, 3.4, 0.30, 0.54);
              addFloater(wx, ey - 18, `✦ +${ev.points || 150}`, PALETTE.auroraMint, 1.18);
              shakeAmp = Math.max(shakeAmp, 3.8);
              shakeTime = Math.max(shakeTime, 0.14);
              break;
            }
            case 'WISH_STAR_CAUGHT': {
              const wx = state.camX + (ev.screenX ?? state.sleigh.screenX);
              const wy = ev.y ?? 200;
              const sx = ev.screenX ?? state.sleigh.screenX;
              rings.push({ x: sx, y: wy, r: 8, maxR: 112, life: 0.68, maxLife: 0.68, color: PALETTE.starGold });
              rings.push({ x: sx, y: wy, r: 5, maxR: 78, life: 0.56, maxLife: 0.56, color: '#FFF6D6' });
              spawnBurst(wx, wy, 20, PALETTE.starGold, 75, 220, 2.4, 4.2, 0.38, 0.72);
              spawnBurst(wx, wy, 12, PALETTE.auroraCyan, 55, 175, 2.2, 3.6, 0.34, 0.62);
              addFloater(wx, wy - 20, ev.lifeGranted ? '★ +LIFE' : `★ +${ev.bonusPoints || 250}`, PALETTE.starGold, 1.24);
              requestAuroraFlash(0.45);
              shakeAmp = Math.max(shakeAmp, 4.2);
              shakeTime = Math.max(shakeTime, 0.16);
              break;
            }
            default:
              break;
          }
        }
      }

      // P0 Hard caps: prevent unbounded FX array growth under rapid gift spam
      if (particles.length > 320) particles.splice(0, particles.length - 320);
      if (trail.length > 80) trail.splice(0, trail.length - 80);
      if (floaters.length > 24) floaters.splice(0, floaters.length - 24);
      if (confetti.length > 120) confetti.splice(0, confetti.length - 120);
      if (smoke.length > 64) smoke.splice(0, smoke.length - 64);
      if (embers.length > 80) embers.splice(0, embers.length - 80);
      if (rings.length > 28) rings.splice(0, rings.length - 28);
      if (shootingStars.length > 18) shootingStars.splice(0, shootingStars.length - 18);
      if (starBridges.length > 8) starBridges.splice(0, starBridges.length - 8);
      if (ghostGifts.length > 20) ghostGifts.splice(0, ghostGifts.length - 20);
      if (emotes.length > 16) emotes.splice(0, emotes.length - 16);

      shakeTime = Math.max(0, shakeTime - safeDt);
      if (shakeTime <= 0) shakeAmp = 0;
      fxClock += safeDt;
      strobeGuard.step(safeDt);
      auroraFlash = Math.max(0, Math.min(auroraFlash - safeDt * 1.4, strobeGuard.getAlpha()));
      forgeBloom = Math.max(0, forgeBloom - safeDt * 2.5);
      hitFlash = Math.max(0, Math.min(hitFlash - safeDt * 3.5, strobeGuard.getAlpha()));
      for (let i = 0; i < burstHandles.length; i++) {
        const bh = burstHandles[i];
        if (!bh.active) continue;
        bh.life -= safeDt * 2.2;
        if (bh.life <= 0) {
          bh.life = 0;
          bh.active = false;
        }
      }

      let w = 0;
      for (let i = 0; i < shootingStars.length; i++) {
        const st = shootingStars[i];
        st.x += st.vx * safeDt;
        st.y += st.vy * safeDt;
        st.life -= safeDt;
        if (st.life > 0) shootingStars[w++] = st;
      }
      shootingStars.length = w;

      w = 0;
      for (let i = 0; i < smoke.length; i++) {
        const sm = smoke[i];
        sm.vx += (state.windAccel * 1.15 - sm.vx * 0.45) * safeDt;
        sm.x += sm.vx * safeDt;
        sm.y += sm.vy * safeDt;
        sm.r += sm.grow * safeDt;
        sm.life -= safeDt;
        if (sm.life > 0) smoke[w++] = sm;
      }
      smoke.length = w;

      w = 0;
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        p.vy += p.gravity * safeDt;
        p.x += p.vx * safeDt;
        p.y += p.vy * safeDt;
        p.life -= safeDt;
        if (p.life > 0) particles[w++] = p;
      }
      particles.length = w;

      w = 0;
      for (let i = 0; i < trail.length; i++) {
        const tr = trail[i];
        tr.x -= state.scrollSpeed * 0.68 * safeDt;
        tr.life -= safeDt;
        if (tr.life > 0) trail[w++] = tr;
      }
      trail.length = w;

      w = 0;
      for (let i = 0; i < floaters.length; i++) {
        const f = floaters[i];
        f.y += f.vy * safeDt;
        f.life -= safeDt;
        if (f.life > 0) floaters[w++] = f;
      }
      floaters.length = w;

      const dawnDamp = dawnRitardElapsed >= 0
        ? lerpRange(1.0, reducedMotion ? 0.45 : 0.35, 1 - Math.pow(1 - clamp(dawnRitardElapsed / DAWN_RITARDANDO_TOTAL_SEC, 0, 1), 2))
        : 1.0;
      w = 0;
      for (let i = 0; i < confetti.length; i++) {
        const c = confetti[i];
        const damp = c.dawnRitard ? dawnDamp : 1.0;
        c.x += (c.vx * damp - (state.scrollSpeed || 0) * 0.12) * safeDt;
        c.y += c.vy * damp * safeDt;
        c.rot += c.vRot * damp * safeDt;
        c.life -= safeDt;
        if (c.life > 0 && c.y < 760) confetti[w++] = c;
      }
      confetti.length = w;

      w = 0;
      for (let i = 0; i < embers.length; i++) {
        const em = embers[i];
        em.x += (em.vx - state.scrollSpeed * 0.08) * safeDt;
        em.y += em.vy * safeDt;
        em.life -= safeDt;
        if (em.life > 0 && em.y > -220) embers[w++] = em;
      }
      embers.length = w;

      w = 0;
      for (let i = 0; i < rings.length; i++) {
        const rg = rings[i];
        rg.life -= safeDt;
        const p = 1 - clamp(rg.life / rg.maxLife, 0, 1);
        rg.r = lerpRange(18, rg.maxR, 1 - Math.pow(1 - p, 2));
        if (rg.life > 0) rings[w++] = rg;
      }
      rings.length = w;

      w = 0;
      for (let i = 0; i < starBridges.length; i++) {
        const b = starBridges[i];
        b.life -= safeDt;
        b.phase += safeDt * 5.2;
        if (b.life > 0) starBridges[w++] = b;
      }
      starBridges.length = w;

      w = 0;
      for (let i = 0; i < ghostGifts.length; i++) {
        const gg = ghostGifts[i];
        gg.vy += gg.gravity * safeDt;
        gg.vx += state.windAccel * gg.windSens * safeDt;
        gg.vx *= Math.exp(-CONSTANTS.AIR_DRAG * safeDt);
        gg.x += gg.vx * safeDt;
        gg.y += gg.vy * safeDt;
        gg.rot += gg.vRot * safeDt;
        gg.life -= safeDt;
        if (gg.life > 0 && gg.y < CONSTANTS.GROUND_Y + 24) {
          ghostGifts[w++] = gg;
        }
      }
      ghostGifts.length = w;

      w = 0;
      for (let i = 0; i < emotes.length; i++) {
        const em = emotes[i];
        em.y += em.vy * safeDt;
        em.phase += safeDt * 5.2;
        em.life -= safeDt;
        if (em.life > 0) emotes[w++] = em;
      }
      emotes.length = w;
    },

    getShakeOffset() {
      if (shakeAmp <= 0.1) {
        shakeOut.x = 0;
        shakeOut.y = 0;
        return shakeOut;
      }
      const decay = clamp(shakeTime / 0.28, 0, 1);
      const t = (1 - decay) * 55;
      const m = getMotionScale(reducedMotion);
      shakeOut.x = Math.sin(t * 2.3) * shakeAmp * decay * m.shakeScale;
      shakeOut.y = Math.cos(t * 3.1) * shakeAmp * 0.7 * decay * m.shakeScale;
      return shakeOut;
    },

    triggerFeverBurst(sx, sy) {
      spawnHarmonicRings(sx, sy);
    },

    triggerShootingStar(opts = null) {
      spawnShootingStar(1280, 0, opts);
    },

    triggerSnowCapPuff(x, y, count = 8) {
      spawnSnowCapPuff(x, y, count);
    },

    spawnStarBridge(x1, y1, x2, y2, life = 1.15, peerId = null) {
      starBridges.push({
        x1, y1, x2, y2,
        life,
        maxLife: life,
        phase: 0,
        peerId,
      });
      requestAuroraFlash(0.35);
    },

    spawnGhostGift(sx, sy, giftType = 'STANDARD_RED', vxRel = 0) {
      const isHeavy = giftType === 'HEAVY_GOLD';
      const isStar = giftType === 'STAR_ORNAMENT';
      ghostGifts.push({
        x: sx,
        y: sy + 18,
        vx: vxRel * CONSTANTS.K_INHERIT,
        vy: CONSTANTS.VY0,
        gravity: isHeavy ? 1350 : (isStar ? 580 : 820),
        windSens: isHeavy ? 0.22 : (isStar ? 1.55 : 1.0),
        radius: isHeavy ? 15 : (isStar ? 11 : 13),
        type: giftType,
        rot: 0,
        vRot: isHeavy ? 1.0 : -0.5,
        life: 1.8,
        maxLife: 1.8,
      });
    },

    drawStarBridges(ctx, state = null, ghosts = null) {
      for (let i = 0; i < starBridges.length; i++) {
        const b = starBridges[i];
        if (state && state.sleigh && b.peerId) {
          b.x1 = state.sleigh.screenX;
          b.y1 = state.sleigh.y;
          if (ghosts && ghosts.length > 0) {
            const partner = ghosts.find((g) => g.id === b.peerId) || ghosts[0];
            if (partner) {
              b.x2 = partner.screenX;
              b.y2 = partner.y;
            }
          }
        }
        const frac = clamp(b.life / b.maxLife, 0, 1);
        const alpha = Math.sin(clamp(frac, 0, 1) * Math.PI);
        const mx = (b.x1 + b.x2) * 0.5;
        const midY = (b.y1 + b.y2) * 0.5;
        const span = Math.abs(b.x2 - b.x1);
        // Gentle downward suspension ribbon so the arc sits cleanly in open sky below #hud-versus
        const arcSag = Math.min(46, Math.max(22, span * 0.08));
        const my = midY + arcSag;

        ctx.save();
        ctx.globalAlpha = clamp(alpha * 0.96, 0, 1);
        const gCache = getFxGradCache(ctx);
        let grad = gCache.starBridge;
        if (!grad) {
          grad = ctx.createLinearGradient(0, 0, 100, 0);
          grad.addColorStop(0, PALETTE.starGold);
          grad.addColorStop(0.35, PALETTE.auroraMint);
          grad.addColorStop(0.65, '#FFF6C8');
          grad.addColorStop(1, PALETTE.auroraCyan);
          gCache.starBridge = grad;
        }

        // Soft outer luminous halo beam
        
        /* gouache: replaced shadowBlur with soft glow sprite */
        ctx.strokeStyle = grad;
        ctx.lineWidth = 7.5 * (0.55 + 0.45 * alpha);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(b.x1, b.y1);
        ctx.quadraticCurveTo(mx, my, b.x2, b.y2);
        ctx.stroke();

        // Crisp bright starlight filament core
        /* gouache: replaced shadowBlur with soft glow sprite */
        ctx.strokeStyle = '#FFFFFF';
        ctx.lineWidth = 2.6 * (0.55 + 0.45 * alpha);
        ctx.beginPath();
        ctx.moveTo(b.x1, b.y1);
        ctx.quadraticCurveTo(mx, my, b.x2, b.y2);
        ctx.stroke();

        // Traveling radiant motes along the Star-Bridge curve
        for (let m = 0; m < 5; m++) {
          const u = ((b.phase * 0.16 + m / 5) % 1);
          const inv = 1 - u;
          const px = inv * inv * b.x1 + 2 * inv * u * mx + u * u * b.x2;
          const py = inv * inv * b.y1 + 2 * inv * u * my + u * u * b.y2;
          ctx.fillStyle = m % 2 === 0 ? '#FFF6C8' : PALETTE.auroraMint;
          ctx.beginPath();
          ctx.arc(px, py, 3.2 + Math.sin(b.phase + m) * 1.1, 0, Math.PI * 2);
          ctx.fill();
        }

        // Endpoint star flares
        for (const [ex, ey, clr] of [[b.x1, b.y1, PALETTE.starGold], [b.x2, b.y2, PALETTE.auroraMint]]) {
          ctx.fillStyle = clr;
          ctx.beginPath();
          ctx.arc(ex, ey, 6.5 * alpha + 2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }
    },

    drawGhostGifts(ctx) {
      for (let i = 0; i < ghostGifts.length; i++) {
        const g = ghostGifts[i];
        const a = clamp(g.life / g.maxLife, 0, 1);
        const s = g.radius * 1.42;
        ctx.save();
        ctx.translate(g.x, g.y);
        ctx.rotate(g.rot);
        ctx.globalAlpha = clamp(a * 0.56, 0, 0.62);
        
        /* gouache: replaced shadowBlur with soft glow sprite */

        if (g.type === 'STAR_ORNAMENT') {
          ctx.fillStyle = 'rgba(127, 200, 248, 0.42)';
          ctx.strokeStyle = PALETTE.auroraCyan;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.arc(0, 0, g.radius, 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
        } else if (g.type === 'HEAVY_GOLD') {
          drawHeavyGoldBox(ctx, 0, 0, g.radius || 15, { vx: g.vx || 0, vy: g.vy || 0 });
        } else if (g.type === 'CANDY_BOUNCE') {
          drawCandyCane(ctx, 0, 0, g.radius || 14, { angle: 0 });
        } else if (g.type === 'SNOWBALL') {
          drawCrystalSnowball(ctx, 0, 0, g.radius || 15, { rot: g.rot || 0, showCrumbs: false });
        } else if (g.type === 'PARACHUTE') {
          drawScallopChute(ctx, 0, -g.radius + 2, 18, { vy: g.vy || 0 });
          ctx.fillStyle = 'rgba(127, 200, 248, 0.34)';
          ctx.strokeStyle = PALETTE.auroraCyan;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.roundRect(-s * 0.5, -s * 0.5, s, s, 4);
          ctx.fill();
          ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(127, 200, 248, 0.34)';
          ctx.strokeStyle = PALETTE.auroraCyan;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.roundRect(-s * 0.5, -s * 0.5, s, s, 4);
          ctx.fill();
          ctx.stroke();
          // Translucent ribbon cross
          ctx.fillStyle = 'rgba(238, 244, 250, 0.55)';
          ctx.fillRect(-s * 0.5, -1.8, s, 3.6);
          ctx.fillRect(-1.8, -s * 0.5, 3.6, s);
        }
        ctx.restore();
      }
    },

    spawnEmote(screenX, y, emoteId, isRemote = false) {
      const clean = sanitizeEmoteId(emoteId);
      if (!clean) return false;
      const meta = EMOTE_META[clean];
      if (emotes.length >= 16) emotes.shift();
      emotes.push({
        x: screenX,
        y: y - 34,
        vy: -36,
        phase: 0,
        glyph: meta.glyph,
        color: meta.color,
        isRemote: Boolean(isRemote),
        life: 1.55,
        maxLife: 1.55,
      });
      return true;
    },

    drawEmotes(ctx) {
      for (let i = 0; i < emotes.length; i++) {
        const em = emotes[i];
        const frac = clamp(em.life / em.maxLife, 0, 1);
        const popT = 1 - frac;
        const scale = popT < 0.14
          ? 0.45 + (1.24 - 0.45) * (popT / 0.14)
          : (popT < 0.28 ? 1.24 + (1.0 - 1.24) * ((popT - 0.14) / 0.14) : 1.0);
        const alpha = frac < 0.28 ? frac / 0.28 : 1;
        const swayX = Math.sin(em.phase) * 5;
        ctx.save();
        ctx.translate(em.x + swayX, em.y);
        ctx.scale(scale, scale);
        ctx.globalAlpha = clamp(alpha * (em.isRemote ? 0.92 : 1), 0, 1);

        ctx.fillStyle = 'rgba(11, 16, 38, 0.56)';
        ctx.strokeStyle = em.color;
        ctx.lineWidth = 1.5;
        
        /* gouache: replaced shadowBlur with soft glow sprite */
        ctx.beginPath();
        ctx.arc(0, 0, 15, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();

        /* gouache: replaced shadowBlur with soft glow sprite */
        ctx.fillStyle = em.color;
        ctx.font = '700 18px system-ui, -apple-system, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(em.glyph, 0, 1);
        ctx.restore();
      }
    },

    drawWishStar(ctx, state) {
      const ws = state && state.wishStar;
      if (!ws || ws.caught) return;
      const t = state.elapsedSec || 0;
      const pulse = 0.6 + 0.4 * Math.sin(t * 9.5);
      const reduced = reducedMotion;

      ctx.save();
      // Dramatic velocity-aligned tapered golden-ivory ribbon tail + 3 micro-sparkles
      const dirX = ws.vx >= 0 ? -1 : 1;
      const ribbonLen = reduced ? 92 : 148;
      const tailEndX = ws.screenX + dirX * ribbonLen;
      const tailEndY = ws.y + Math.sin(t * 2.2) * 4 - 8;
      const gCache = getFxGradCache(ctx);
      const rgKey = dirX > 0 ? 'wishRibbonR' : 'wishRibbonL';
      let rg = gCache[rgKey];
      if (!rg) {
        rg = ctx.createLinearGradient(0, 0, dirX * 128, 0);
        rg.addColorStop(0, 'rgba(255, 240, 180, 0.85)');
        rg.addColorStop(0.35, 'rgba(255, 216, 108, 0.48)');
        rg.addColorStop(0.75, 'rgba(255, 198, 72, 0.16)');
        rg.addColorStop(1, 'rgba(255, 192, 64, 0)');
        gCache[rgKey] = rg;
      }
      ctx.fillStyle = rg;
      ctx.beginPath();
      ctx.moveTo(ws.screenX, ws.y - 6.5);
      ctx.quadraticCurveTo(ws.screenX + dirX * ribbonLen * 0.45, ws.y - 2.5, tailEndX, tailEndY);
      ctx.quadraticCurveTo(ws.screenX + dirX * ribbonLen * 0.45, ws.y + 3.5, ws.screenX, ws.y + 6.5);
      ctx.closePath();
      ctx.fill();

      // Inner bright silk filament core
      ctx.strokeStyle = rg;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ws.screenX, ws.y);
      ctx.lineTo(tailEndX + dirX * 8, tailEndY);
      ctx.stroke();

      // 3 trailing micro-sparkles along the ribbon
      for (let m = 0; m < 3; m++) {
        const u = 0.24 + m * 0.25;
        const sx = ws.screenX + dirX * ribbonLen * u;
        const sy = ws.y + (tailEndY - ws.y) * u + Math.sin(t * 7 + m * 2.1) * 5;
        const sa = (reduced ? 0.55 : (0.5 + 0.5 * Math.sin(t * 11 + m * 1.9))) * (1 - u * 0.5);
        ctx.fillStyle = `rgba(255, 248, 214, ${sa.toFixed(3)})`;
        ctx.beginPath();
        ctx.arc(sx, sy, 2.2 - m * 0.35, 0, Math.PI * 2);
        ctx.fill();
      }

      const haloR = (reduced ? 22 : 28) + pulse * 6;
      let hg = gCache.wishHalo;
      if (!hg) {
        hg = ctx.createRadialGradient(0, 0, 2, 0, 0, 32);
        hg.addColorStop(0, 'rgba(255, 250, 214, 0.92)');
        hg.addColorStop(0.45, 'rgba(255, 214, 88, 0.44)');
        hg.addColorStop(1, 'rgba(255, 198, 64, 0)');
        gCache.wishHalo = hg;
      }
      ctx.save();
      ctx.translate(ws.screenX, ws.y);
      ctx.fillStyle = hg;
      ctx.beginPath();
      ctx.arc(0, 0, haloR, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.translate(ws.screenX, ws.y);
      ctx.rotate(t * (reduced ? 0.5 : 1.8));
      const outerR = 13 + pulse * 2.5;
      const innerR = 4.2;
      ctx.fillStyle = '#FFF9DB';
      ctx.strokeStyle = '#FFD166';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      for (let p = 0; p < 8; p++) {
        const ang = (p * Math.PI) / 4;
        const r = p % 2 === 0 ? outerR : innerR;
        const px = Math.cos(ang) * r;
        const py = Math.sin(ang) * r;
        if (p === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    },

    drawEchoGifts(ctx, state) {
      const list = state && state.echoGifts;
      if (!list || list.length === 0) return;
      const t = state.elapsedSec || 0;
      for (let i = 0; i < list.length; i++) {
        const g = list[i];
        const lifeFrac = clamp(g.life / (g.maxLife || 3.6), 0, 1);
        const fade = lifeFrac < 0.2 ? lifeFrac / 0.2 : 1;
        const pulse = 0.5 + 0.5 * Math.sin(t * 7 + i * 1.4);
        const bobY = Math.sin(t * 5.2 + (g.phase || 0)) * 4;
        const gx = g.screenX;
        const gy = g.y + bobY;

        ctx.save();
        ctx.translate(gx, gy);
        ctx.globalAlpha = fade;

        // Outer cyan-gold catch halo
        const haloR = 26 + pulse * 8;
        const gCache = getFxGradCache(ctx);
        let haloGrad = gCache.echoHalo;
        if (!haloGrad) {
          haloGrad = ctx.createRadialGradient(0, 0, 6, 0, 0, 38);
          haloGrad.addColorStop(0, 'rgba(127, 200, 248, 0.34)');
          haloGrad.addColorStop(0.55, 'rgba(255, 224, 102, 0.22)');
          haloGrad.addColorStop(1, 'rgba(127, 200, 248, 0)');
          gCache.echoHalo = haloGrad;
        }
        ctx.fillStyle = haloGrad;
        ctx.beginPath();
        ctx.arc(0, 0, haloR + 6, 0, Math.PI * 2);
        ctx.fill();

        ctx.strokeStyle = pulse > 0.5 ? PALETTE.starGold : PALETTE.auroraCyan;
        ctx.lineWidth = 2.0;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.arc(0, 0, haloR, t * 1.6, t * 1.6 + Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);

        // Glowing Echo Gift box
        const s = 18;
        ctx.rotate(Math.sin(t * 4 + (g.phase || 0)) * 0.16);
        
        /* gouache: replaced shadowBlur with soft glow sprite */
        ctx.fillStyle = '#38B6E8';
        ctx.strokeStyle = PALETTE.starGold;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.roundRect(-s * 0.5, -s * 0.5, s, s, 3);
        ctx.fill();
        ctx.stroke();

        ctx.fillStyle = '#FFE066';
        ctx.fillRect(-s * 0.5, -2, s, 4);
        ctx.fillRect(-2, -s * 0.5, 4, s);

        // Top mini bow
        ctx.beginPath();
        ctx.arc(-3.5, -s * 0.5 - 2, 3, 0, Math.PI * 2);
        ctx.arc(3.5, -s * 0.5 - 2, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    },

    triggerGhostEvent(pkt) {
      if (!pkt) return;
      const sx = pkt.x || 260;
      const sy = pkt.y || 140;
      const tint = pkt.color || PALETTE.auroraMint;
      if (pkt.eventType === 'PERFECT_DROP' || pkt.eventType === 'LID_SHATTERED') {
        rings.push({ x: sx, y: sy, r: 10, maxR: 84, life: 0.55, maxLife: 0.55, color: tint });
      } else if (pkt.eventType === 'FEVER_START') {
        rings.push({ x: sx, y: sy, r: 14, maxR: 130, life: 0.72, maxLife: 0.72, color: PALETTE.starGold });
      } else if (pkt.eventType === 'AURORA_NOVA') {
        rings.push({ x: sx, y: sy, r: 24, maxR: 920, life: 1.15, maxLife: 1.15, color: PALETTE.auroraMint });
      }
    },

    drawShootingStars(ctx) {
      for (let i = 0; i < shootingStars.length; i++) {
        const st = shootingStars[i];
        const frac = clamp(st.life / st.maxLife, 0, 1);
        const alpha = Math.sin(frac * Math.PI);
        const speed = Math.hypot(st.vx, st.vy) || 1;
        const ux = st.vx / speed;
        const uy = st.vy / speed;
        const tailX = st.x - ux * st.tailLen;
        const tailY = st.y - uy * st.tailLen;

        ctx.save();
        ctx.globalAlpha = clamp(alpha * 0.95, 0, 1);

        // Soft tapered wish trail (cached gradient per color)
        const gCache = getFxGradCache(ctx);
        const sKey = `shoot_${st.color}`;
        let grad = gCache[sKey];
        if (!grad) {
          grad = ctx.createLinearGradient(0, 0, -140, -56);
          grad.addColorStop(0, '#FFFFFF');
          grad.addColorStop(0.25, st.color);
          grad.addColorStop(1, 'rgba(255, 243, 176, 0)');
          gCache[sKey] = grad;
        }
        ctx.save();
        ctx.translate(st.x, st.y);
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(0, 0);
        ctx.lineTo(tailX - st.x, tailY - st.y);
        ctx.stroke();
        ctx.restore();

        // Delicate 4-point star head shimmer
        ctx.translate(st.x, st.y);
        
        /* gouache: replaced shadowBlur with soft glow sprite */
        ctx.fillStyle = '#FFFFFF';
        const r = 6.5;
        ctx.beginPath();
        ctx.moveTo(0, -r);
        ctx.quadraticCurveTo(1.5, -1.5, r, 0);
        ctx.quadraticCurveTo(1.5, 1.5, 0, r);
        ctx.quadraticCurveTo(-1.5, 1.5, -r, 0);
        ctx.quadraticCurveTo(-1.5, -1.5, 0, -r);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      }
    },

    drawSmoke(ctx, camX) {
      const sprites = getSmokeSprites();
      for (let i = 0; i < smoke.length; i++) {
        const sm = smoke[i];
        const a = clamp(sm.life / sm.maxLife, 0, 1);
        const fade = Math.sin(Math.min(1, a) * Math.PI * 0.5);
        const maxAlpha = sm.gold ? 0.16 : (sm.silver ? 0.15 : 0.13);
        const rad = sm.r * 1.9;
        const img = sprites ? (sm.gold ? sprites.gold : sprites.cool) : null;
        if (!img) continue;
        ctx.save();
        ctx.globalAlpha = fade * maxAlpha;
        ctx.drawImage(img, sm.x - camX - rad, sm.y - rad, rad * 2, rad * 2);
        ctx.restore();
      }
    },

    drawTrail(ctx) {
      if (trail.length === 0) return;
      ctx.save();
      for (let i = 0; i < trail.length; i++) {
        const tr = trail[i];
        const a = clamp(tr.life / tr.maxLife, 0, 1);
        ctx.globalAlpha = a * 0.85;
        ctx.fillStyle = tr.color;
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, tr.r * a, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    },

    drawFeverRings(ctx) {
      for (let i = 0; i < rings.length; i++) {
        const rg = rings[i];
        const a = clamp(rg.life / rg.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = a * (rg.alphaScale ?? 0.78);
        ctx.strokeStyle = rg.color;
        ctx.lineWidth = (3.5 * a + 1) * (rg.lwScale ?? 1.0);
        ctx.beginPath();
        ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    },

    drawRematchSkySpark(ctx, state) {
      if (!state || !state.rematchSkySpark) return;
      const viewW = state.viewW || 1280;
      const t = (state.elapsedSec || 0) + (state.titleTime || 0);
      const frac = reducedMotion ? 0.5 : (0.5 + 0.5 * Math.sin(t * 1.15));
      const x0 = viewW * (0.62 + frac * 0.22);
      const y0 = 186 + (reducedMotion ? 0 : Math.sin(t * 2.4) * 10);
      const alpha = reducedMotion ? 0.45 : (0.48 + 0.34 * (0.5 + 0.5 * Math.sin(t * 3.1)));

      ctx.save();
      ctx.globalAlpha = alpha;
      const gCache = getFxGradCache(ctx);
      let rg = gCache.rematchSpark;
      if (!rg) {
        rg = ctx.createLinearGradient(-54, 12, 0, 0);
        rg.addColorStop(0, 'rgba(92, 230, 192, 0)');
        rg.addColorStop(0.55, 'rgba(92, 230, 192, 0.58)');
        rg.addColorStop(1, 'rgba(255, 232, 148, 0.92)');
        gCache.rematchSpark = rg;
      }
      ctx.save();
      ctx.translate(x0, y0);
      ctx.strokeStyle = rg;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-54, 12);
      ctx.quadraticCurveTo(-24, -8, 0, 0);
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#FFF3B0';
      ctx.beginPath();
      ctx.arc(x0, y0, 3.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    },

    drawWorldFx(ctx, camX) {
      ctx.save();
      ctx.translate(-camX, 0);
      renderBurstFiveLayer(ctx, burstHandles, burstHandles.length, maxBurstLayer, 0.85);
      ctx.restore();
      if (particles.length > 0) {
        ctx.save();
        for (let i = 0; i < particles.length; i++) {
          const p = particles[i];
          const a = clamp(p.life / p.maxLife, 0, 1);
          ctx.globalAlpha = a;
          ctx.fillStyle = p.color;
          ctx.beginPath();
          ctx.arc(p.x - camX, p.y, p.size * (0.4 + 0.6 * a), 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      for (let i = 0; i < floaters.length; i++) {
        const f = floaters[i];
        const a = clamp(f.life / f.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.font = `800 ${Math.round(18 * f.scale)}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        if (f.halo) {
          ctx.strokeStyle = 'rgba(11, 16, 38, 0.90)';
          ctx.lineWidth = 4.6;
          ctx.lineJoin = 'round';
          ctx.strokeText(f.text, f.x - camX, f.y);
        } else {
          ctx.fillStyle = 'rgba(11,16,38,0.7)';
          ctx.fillText(f.text, f.x - camX + 1, f.y + 1);
        }
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x - camX, f.y);
        ctx.restore();
      }
    },

    drawSnowAndConfetti(ctx, state) {
      const windTilt = (state.windAccel * 0.08) + (state.windTelegraphTimer > 0 ? state.windDir * 5.5 : 0) + (squallIntensity > 0 ? (state.windDir || 1) * 7.5 * squallIntensity : 0);

      // Dramatic diagonal wind-slanted aurora snowsheets during POLAR_SQUALL
      if (squallIntensity > 0.01) {
        const dir = state.windDir || 1;
        const vw = state.viewW || 1280;
        const t = state.elapsedSec || 0;
        ctx.save();
        const squallStep = getMotionScale(reducedMotion).squallStep;
        for (let i = 0; i < 18; i += squallStep) {
          const sx = ((i * 113.7 - t * dir * 320) % (vw + 360) + (vw + 360)) % (vw + 360) - 180;
          const sy = ((i * 97.3 + t * 240) % 980) - 220;
          const len = 85 + (i % 4) * 28;
          const tx = sx - dir * len;
          const ty = sy - len * 0.42;
          const gCache = getFxGradCache(ctx);
          const slot = i % 3;
          const sgKey = `squall_${dir > 0 ? 'p' : 'n'}_${slot}`;
          let sg = gCache[sgKey];
          if (!sg) {
            const rgb = SQUALL_RGB_SLOTS[slot];
            sg = ctx.createLinearGradient(0, 0, -dir * 120, -50);
            sg.addColorStop(0, `rgba(${rgb}, 0.56)`);
            sg.addColorStop(0.55, `rgba(${rgb}, 0.20)`);
            sg.addColorStop(1, `rgba(${rgb}, 0)`);
            gCache[sgKey] = sg;
          }
          ctx.save();
          ctx.translate(sx, sy);
          ctx.globalAlpha = (0.78 + slot * 0.08) * squallIntensity;
          ctx.strokeStyle = sg;
          ctx.lineWidth = i % 4 === 0 ? 2.6 : 1.6;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(tx - sx, ty - sy);
          ctx.stroke();
          ctx.restore();
        }
        ctx.restore();
      }

      if (snow.length > 0) {
        ctx.save();
        const snowAlphaScale = lerpRange(1.0, 1.25, squallIntensity);
        if (Math.abs(windTilt) > 2.2) {
          const dx = -windTilt * lerpRange(1.4, 2.2, squallIntensity);
          const dy = -lerpRange(7, 13, squallIntensity);
          const lwScale = lerpRange(0.55, 0.68, squallIntensity);
          for (let k = 0; k < snowStreakBuckets.length; k++) {
            snowStreakBuckets[k].items.length = 0;
            snowStreakBuckets[k].sumAlpha = 0;
          }
          for (let i = 0; i < snow.length; i++) {
            const s = snow[i];
            const isCyan = squallIntensity > 0.01 && i % 3 === 0;
            const lwTier = s.r * lwScale < 1.3 ? 0 : 1;
            const b = snowStreakBuckets[(isCyan ? 2 : 0) + lwTier];
            b.items.push(i);
            b.sumAlpha += Math.min(0.95, s.alpha * snowAlphaScale);
          }
          for (let k = 0; k < snowStreakBuckets.length; k++) {
            const b = snowStreakBuckets[k];
            const count = b.items.length;
            if (count === 0) continue;
            ctx.strokeStyle = b.color;
            ctx.lineWidth = b.lw;
            ctx.globalAlpha = b.sumAlpha / count;
            ctx.beginPath();
            for (let j = 0; j < count; j++) {
              const s = snow[b.items[j]];
              ctx.moveTo(s.x, s.y);
              ctx.lineTo(s.x + dx, s.y + dy);
            }
            ctx.stroke();
          }
        } else {
          snowDotBuckets[0].length = 0;
          snowDotBuckets[1].length = 0;
          snowDotBuckets[2].length = 0;
          for (let i = 0; i < snow.length; i++) {
            const a = Math.min(0.95, snow[i].alpha * snowAlphaScale);
            const bi = a < 0.475 ? 0 : (a < 0.725 ? 1 : 2);
            snowDotBuckets[bi].push(i);
          }
          ctx.fillStyle = PALETTE.snow;
          for (let bi = 0; bi < 3; bi++) {
            const bucket = snowDotBuckets[bi];
            const count = bucket.length;
            if (count === 0) continue;
            ctx.globalAlpha = SNOW_DOT_ALPHAS[bi];
            ctx.beginPath();
            for (let j = 0; j < count; j++) {
              const s = snow[bucket[j]];
              if (s.r <= 2 && typeof ctx.rect === 'function') {
                ctx.rect(s.x - s.r, s.y - s.r, s.r * 2, s.r * 2);
              } else {
                ctx.moveTo(s.x + s.r, s.y);
                ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
              }
            }
            ctx.fill();
          }
        }
        ctx.restore();
      }

      if (embers.length > 0 || confetti.length > 0) {
        ctx.save();
        for (let k = 0; k < sparkBucketList.length; k++) {
          sparkBucketList[k].items.length = 0;
          sparkBucketList[k].sumAlpha = 0;
          sparkBucketList[k].count = 0;
        }
        for (let k = 0; k < sparkExtraBuckets.length; k++) {
          sparkExtraBuckets[k].items.length = 0;
          sparkExtraBuckets[k].sumAlpha = 0;
          sparkExtraBuckets[k].count = 0;
        }
        for (let i = 0; i < embers.length; i++) {
          const em = embers[i];
          const a = clamp(em.life / em.maxLife, 0, 1) * 0.85;
          pushSparkItem(em.color, a, em.x, em.y, em.r);
        }
        for (let i = 0; i < confetti.length; i++) {
          const c = confetti[i];
          const a = clamp(c.life / 3.8, 0, 1) * 0.44;
          pushSparkItem(c.color, a, c.x, c.y, Math.max(1.4, c.w * 0.45));
        }
        /* gouache: replaced shadowBlur with soft glow sprite */
        flushSparkBuckets(ctx);
        ctx.restore();
      }
    },

    setReducedMotion(next) {
      reducedMotion = Boolean(next);
    },

    isReducedMotion() {
      return reducedMotion;
    },

    triggerEmoteShimmer(screenX, y, emoteId) {
      const clean = sanitizeEmoteId(emoteId);
      const color = clean ? EMOTE_META[clean].color : PALETTE.auroraMint;
      rings.push({ x: screenX, y, r: 8, maxR: 44, life: 0.42, maxLife: 0.42, color });
    },

    triggerEmoteDuetFlourish(screenX, y) {
      rings.push({ x: screenX, y, r: 10, maxR: 68, life: 0.56, maxLife: 0.56, color: PALETTE.starGold });
      rings.push({ x: screenX, y, r: 6, maxR: 50, life: 0.46, maxLife: 0.46, color: PALETTE.auroraMint });
    },

    getAuroraFlash() { return auroraFlash * getMotionScale(reducedMotion).flashScale; },
    getForgeBloom() { return forgeBloom; },
    getHitFlash() { return hitFlash; },
    getStrobeStats() { return strobeGuard.getStats(); },
    setMaxBurstLayer(layer) { maxBurstLayer = Math.max(0, Math.min(MAX_BURST_LAYERS, Math.floor(layer))); },
    getFeverPulse() { return 0.5 + 0.5 * Math.sin(feverPulsePhase); },
  };
}
