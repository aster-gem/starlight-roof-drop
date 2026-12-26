import { crackAdjacentLid, ICE_SHATTER_SCORE, applyUpdraftToGift } from './hazards.js';
import { hasBlessing } from './blessings.js';
import { getMapSpec } from './maps.js';
import { resolveExpressOrder } from './express_mode.js';
import { CROWN_SHARED_MULT, handleCrownHit } from './coop_events.js';
import { applyPhysicsHitstop } from './feel/hitstop_tiers.js';
/**
 * src/world/physics.js — Exact gift trajectory prediction, camera-space guide arc,
 * gift spawning, collisions, scoring, and flying lid debris.
 */

import {
  CONSTANTS,
  GIFT_SPECS,
  CHIMNEY_SPECS,
  lerp,
  getWaveAtTime,
  stepGiftPhysics,
  addNovaCharge,
} from '../core.js';
import { getNextId, getRoofTopYAt, hasUpcomingClosedLid } from './generator.js';

function ensureStats(state) {
  if (!state.stats) state.stats = { bellsRung: 0, lanternsRung: 0, goldenWishHits: 0, lidsShattered: 0, perfectDrops: 0, maxCombo: 0 };
  return state.stats;
}

function pushEvent(state, type, payload = null) {
  state.events.push(payload ? { type, ...payload } : { type });
}


export function getRoofStyleAt(state, worldX) {
  if (!state || !Array.isArray(state.houses)) return 'cottage';
  for (let i = 0; i < state.houses.length; i++) {
    const h = state.houses[i];
    if (worldX >= h.x && worldX <= h.x + h.w) return h.style || 'cottage';
  }
  return 'cottage';
}

export function computeRoofBankShot(gift, roofY, state) {
  if (!gift || !state || gift.type === 'STAR_ORNAMENT' || gift.bounced) return null;
  if (!Array.isArray(state.chimneys)) return null;
  const maxDx = CONSTANTS.BANK_SHOT_MAX_DX || 160;
  let target = null;
  let bestDist = Infinity;
  for (let i = 0; i < state.chimneys.length; i++) {
    const c = state.chimneys[i];
    if (!c || c.resolved) continue;
    if (c.type === 'CLOSED_LID' && !c.lidBroken) continue;
    const dx = Math.abs(c.cx - gift.x);
    if (dx > 18 && dx <= maxDx && dx < bestDist) {
      bestDist = dx;
      target = c;
    }
  }
  if (!target) return null;
  const dir = target.cx >= gift.x ? 1 : -1;
  const flightT = 0.42;
  const dxSigned = target.cx - gift.x;
  const relVx = Math.max(-340, Math.min(340, dxSigned / flightT));
  const vy = -Math.max(255, Math.min(345, (roofY - target.topY) * 1.9 + 195));
  const roofStyle = getRoofStyleAt(state, gift.x);
  return {
    bounced: true,
    targetChimneyId: target.id,
    targetX: target.cx,
    targetY: target.topY,
    bounceX: gift.x,
    bounceY: roofY,
    roofStyle,
    vx: (state.scrollSpeed || 0) + relVx + dir * 8,
    vy,
  };
}

export function tryPondSkip(gift, state) {
  if (!gift || !state || gift.type === 'STAR_ORNAMENT') return null;
  const mapSpec = getMapSpec(state.mapId);
  if (!mapSpec.permanentSquall && (state.waveCycle || 0) % 2 === 0) return null;
  const skipCount = gift.skipCount || 0;
  const maxSkips = mapSpec.pondSkipMax || CONSTANTS.POND_SKIP_MAX || 2;
  if (skipCount >= maxSkips) return null;
  if (gift.y + (gift.radius || 10) * 0.5 < CONSTANTS.GROUND_Y - 6) return null;

  const vw = Number.isFinite(state.viewW) && state.viewW > 0 ? state.viewW : 1280;
  const cx = Number.isFinite(state.camX) ? state.camX : 0;
  const span = Math.max(980, vw + 420);
  const pondX = vw + 180 - (((cx * 0.42) + 260) % span);
  const gx = gift.x - cx;
  if (Math.abs(gx - pondX) > 136) return null;

  const nextSkip = skipCount + 1;
  const vy = -235 * Math.pow(0.78, nextSkip - 1);
  return {
    skipCount: nextSkip,
    points: (CONSTANTS.POND_SKIP_BONUS || 45) * nextSkip * (mapSpec.pondSkipScoreMult || 1),
    hitX: gx,
    y: CONSTANTS.GROUND_Y - 8,
    vy,
    vx: gift.vx + 92,
  };
}

export function getScoreMultiplier(state) {
  const comboMult = 1 + Math.min(2, Math.floor((state.combo || 0) / 4) * 0.5);
  const feverMult = state.feverActive ? CONSTANTS.FEVER_SCORE_MULT : 1;
  const hasCrown = (state.crownSharedMultTimer || 0) > 0;
  const crownMult = hasCrown ? CROWN_SHARED_MULT : 1;
  const mapMult = getMapSpec(state.mapId).scoreMult || 1;
  const raw = comboMult * feverMult * crownMult * mapMult;
  return hasCrown ? Math.min(5.5, raw) : Math.min(4.0, raw);
}

export function loseLife(state, x, y, reason) {
  if (state.lives <= 0 || state.mode !== 'PLAYING') return;
  state.lives -= 1;
  state.combo = 0;
  pushEvent(state, 'LIFE_LOST', { x, y, lives: state.lives, reason });
  if (state.lives <= 0) {
    state.mode = 'GAME_OVER';
    if (state.score > state.bestScore) state.bestScore = state.score;
    pushEvent(state, 'GAME_OVER', { score: state.score, bestScore: state.bestScore });
  }
}

function maybeTriggerFever(state) {
  if (state.feverActive) return;
  if (state.feverPips >= CONSTANTS.FEVER_PIPS_NEEDED) {
    state.feverActive = true;
    state.feverTimer = CONSTANTS.FEVER_DURATION;
    state.feverPips = 0;
    state.windTarget = 0;
    state.windTelegraphTimer = 0;
    state.expressRemaining = 3;
    pushEvent(state, 'FEVER_START', { duration: CONSTANTS.FEVER_DURATION });
  }
}

/**
 * Computes the TRUE world-space impact point using the exact `stepGiftPhysics`
 * integrator. Used SOLELY for diegetic chimney catch-window lock-on glow!
 */
export function predictDropImpact(state, giftType = null) {
  const type = giftType || (state.inputState.forgeReady ? 'HEAVY_GOLD' : state.nextGiftType);
  const spec = GIFT_SPECS[type] || GIFT_SPECS.STANDARD_RED;

  const body = {
    x: state.sleigh.worldX,
    y: CONSTANTS.RELEASE_Y,
    vx: state.scrollSpeed + state.sleigh.vx * CONSTANTS.K_INHERIT,
    vy: CONSTANTS.VY0,
  };

  const dt = CONSTANTS.FIXED_DT;
  const maxSteps = 120;

  let hitChimney = null;
  let hitType = 'GROUND';
  let isPerfectZone = false;
  let impactY = CONSTANTS.GROUND_Y;
  let impactWorldX = body.x;
  let flightTime = 0;

  for (let step = 1; step <= maxSteps; step++) {
    const prevX = body.x;
    const prevY = body.y;
    stepGiftPhysics(body, spec, state.scrollSpeed, state.windAccel, dt);
    flightTime = step * dt;

    let crossedChimney = false;
    for (let i = 0; i < state.chimneys.length; i++) {
      const c = state.chimneys[i];
      if (c.resolved) continue;
      if (prevY <= c.topY && body.y >= c.topY) {
        const frac = (c.topY - prevY) / Math.max(0.0001, body.y - prevY);
        const crossX = lerp(prevX, body.x, frac);
        const catchHalf = c.type === 'CLOSED_LID' && !c.lidBroken
          ? c.openW * 0.5
          : c.openW * 0.5 + c.rimForgiveness;

        if (Math.abs(crossX - c.cx) <= catchHalf) {
          impactWorldX = crossX;
          impactY = c.topY;
          hitChimney = c;
          hitType = (c.type === 'CLOSED_LID' && !c.lidBroken) ? 'CLOSED_LID' : 'CHIMNEY';
          isPerfectZone = Math.abs(crossX - c.cx) <= c.openW * 0.22;
          crossedChimney = true;
          break;
        }
      }
    }
    if (crossedChimney) break;

    const surfaceY = getRoofTopYAt(state, body.x);
    if (body.y >= surfaceY) {
      const frac = (surfaceY - prevY) / Math.max(0.0001, body.y - prevY);
      impactWorldX = lerp(prevX, body.x, frac);
      impactY = surfaceY;
      hitType = surfaceY < CONSTANTS.GROUND_Y - 1 ? 'ROOF' : 'GROUND';
      break;
    }

    impactWorldX = body.x;
    impactY = body.y;
  }

  let bankPreview = null;
  if (hitType === 'ROOF' && type !== 'STAR_ORNAMENT') {
    bankPreview = computeRoofBankShot({ x: impactWorldX, type, bounced: false }, impactY, state);
  }
  const slamZone = Boolean(type === 'HEAVY_GOLD' && state.inputState && state.inputState.holding);

  return {
    giftType: type,
    impactWorldX,
    impactY,
    hitChimneyId: hitChimney ? hitChimney.id : null,
    hitType,
    isPerfectZone,
    flightTime,
    bankPreview,
    slamZone,
  };
}

/**
 * Computes the EXACT camera-space dotted guide stub directly beneath the sleigh.
 * Matches what real falling gifts visually trace on screen (straight down in calm air,
 * cleanly bent by windAccel & sleigh.vx * K_INHERIT — NEVER a false world-space forward curve!).
 */
export function predictCameraArcPoints(state, giftType = null, maxDuration = 0.55) {
  const type = giftType || (state.inputState.forgeReady ? 'HEAVY_GOLD' : state.nextGiftType);
  const spec = GIFT_SPECS[type] || GIFT_SPECS.STANDARD_RED;

  let sx = state.sleigh.screenX;
  let sy = CONSTANTS.RELEASE_Y;
  const camX = Number.isFinite(state.camX)
    ? state.camX
    : ((Number.isFinite(state.sleigh.worldX) ? state.sleigh.worldX : sx) - sx);
  let vxRel = state.sleigh.vx * CONSTANTS.K_INHERIT;
  let vy = CONSTANTS.VY0;
  const dt = CONSTANTS.FIXED_DT;
  const steps = Math.min(90, Math.ceil(maxDuration / dt));
  const points = [{ x: sx, y: sy }];
  const chimneys = Array.isArray(state.chimneys) ? state.chimneys : [];
  let hitKind = null;

  for (let i = 1; i <= steps; i++) {
    const prevSx = sx;
    const prevSy = sy;
    const prevWorldX = camX + prevSx;

    vxRel += state.windAccel * spec.windSens * dt;
    vxRel *= Math.exp(-CONSTANTS.AIR_DRAG * dt);
    vy += spec.gravity * dt;
    sx += vxRel * dt;
    sy += vy * dt;
    const worldX = camX + sx;

    if (sy >= CONSTANTS.CHIMNEY_MIN_Y - 120) {
      let hitChimney = false;
      for (let j = 0; j < chimneys.length; j++) {
        const c = chimneys[j];
        if (!c || c.resolved) continue;
        if (prevSy <= c.topY && sy >= c.topY) {
          const frac = Math.max(0, Math.min(1, (c.topY - prevSy) / Math.max(0.0001, sy - prevSy)));
          const crossWorldX = lerp(prevWorldX, worldX, frac);
          const catchHalf = (c.type === 'CLOSED_LID' && !c.lidBroken)
            ? c.openW * 0.5
            : c.openW * 0.5 + (c.rimForgiveness || 0);
          if (Math.abs(crossWorldX - c.cx) <= catchHalf) {
            points.push({ x: lerp(prevSx, sx, frac), y: c.topY });
            hitKind = 'CHIMNEY';
            hitChimney = true;
            break;
          }
        }
      }
      if (hitChimney) break;

      const surfaceY = getRoofTopYAt(state, worldX);
      if (sy >= surfaceY) {
        const frac = Math.max(0, Math.min(1, (surfaceY - prevSy) / Math.max(0.0001, sy - prevSy)));
        points.push({ x: lerp(prevSx, sx, frac), y: surfaceY });
        hitKind = surfaceY < CONSTANTS.GROUND_Y - 1 ? 'ROOF' : 'GROUND';
        break;
      }
    }

    if (sy > CONSTANTS.CHIMNEY_MAX_Y + 40) break;
    points.push({ x: sx, y: sy });
  }
  points.hitKind = hitKind;
  return points;
}

export function spawnGift(state, giftType, opts = null) {
  const spec = GIFT_SPECS[giftType] || GIFT_SPECS.STANDARD_RED;
  const gift = {
    id: getNextId(state),
    type: spec.type,
    x: state.sleigh.worldX,
    y: CONSTANTS.RELEASE_Y,
    prevX: state.sleigh.worldX,
    prevY: CONSTANTS.RELEASE_Y,
    vx: state.scrollSpeed + state.sleigh.vx * CONSTANTS.K_INHERIT,
    vy: (opts && opts.chargeDrop) ? (CONSTANTS.CHARGE_DROP_VY0 || 320) : CONSTANTS.VY0,
    chargeDrop: Boolean(opts && opts.chargeDrop),
    bankShot: false,
    bankRoofStyle: 'chalet',
    skipCount: 0,
    trail: [],
    radius: spec.radius,
    rot: 0,
    vRot: state.sleigh.vx * 0.006 + (spec.type === 'HEAVY_GOLD' ? 0.8 : -0.4),
    alive: true,
    bounced: false,
  };
  if (state.gifts.length >= 36) state.gifts.shift();
  state.gifts.push(gift);
  state.dropCount += 1;
  state.sleigh.recoilPulse = 1.0;

  if (spec.type === 'STAR_ORNAMENT') {
    state.nextGiftType = 'STANDARD_RED';
    state.starPending = false;
  } else {
    const { wave } = getWaveAtTime(state.elapsedSec);
    const isStarfall = Boolean(state.weatherEvent && state.weatherEvent.id === 'SILVER_STARFALL');
    const starEvery = isStarfall ? 3 : wave.starEveryN;
    if (starEvery > 0 && state.dropCount % starEvery === 0) {
      if (!hasUpcomingClosedLid(state, 420)) {
        state.nextGiftType = 'STAR_ORNAMENT';
        state.starPending = false;
      } else {
        state.starPending = true;
      }
    } else if (state.starPending && !hasUpcomingClosedLid(state, 420)) {
      state.nextGiftType = 'STAR_ORNAMENT';
      state.starPending = false;
    }
  }

  pushEvent(state, 'GIFT_DROPPED', {
    id: gift.id,
    giftType: gift.type,
    x: gift.x,
    y: gift.y,
  });
  return gift;
}

export function updateGiftsAndCollisions(state, dt) {
  let w = 0;
  for (let i = 0; i < state.gifts.length; i++) {
    const g = state.gifts[i];
    if (!g.alive) continue;

    g.prevX = g.x;
    g.prevY = g.y;
    const spec = GIFT_SPECS[g.type] || GIFT_SPECS.STANDARD_RED;
    stepGiftPhysics(g, spec, state.scrollSpeed, state.windAccel, dt);
    if (g.bankShot || g.chargeDrop) {
      if (!Array.isArray(g.trail)) g.trail = [];
      g.trail.push({ x: g.x, y: g.y });
      if (g.trail.length > 10) g.trail.shift();
    }
    const novaActive = Boolean(state.novaState && state.novaState.phase === 'ACTIVE');
    const starMag = hasBlessing(state, 'STAR_MAGNET');
    if ((novaActive || starMag) && Array.isArray(state.chimneys)) {
      const mRange = Math.min(205, (CONSTANTS.NOVA_MAGNET_RANGE || 175) * (starMag ? 1.18 : 1.0));
      let magTarget = null;
      let bestDx = Infinity;
      for (let mi = 0; mi < state.chimneys.length; mi++) {
        const ch = state.chimneys[mi];
        if (!ch || ch.resolved) continue;
        if (!novaActive && ch.type !== 'GOLDEN_WISH') continue;
        if ((ch.type === 'CLOSED_LID' || ch.type === 'ICE_SEALED') && !ch.lidBroken && !novaActive) continue;
        if (ch.topY < g.y) continue;
        const d = Math.abs(ch.cx - g.x);
        if (d < mRange && d < bestDx) { bestDx = d; magTarget = ch; }
      }
      if (magTarget) {
        g.vx += (magTarget.cx - g.x) * (novaActive ? 3.8 : 2.1) * dt;
      }
    }
    g.rot += g.vRot * dt;

    let hitSomething = false;

    // Upper-sky optional aerial targets (Starlight Lanterns & Wishing Bells)
    if (Array.isArray(state.lanterns)) {
      if (!g.hitLanternIds) g.hitLanternIds = [];
      for (let li = 0; li < state.lanterns.length; li++) {
        const l = state.lanterns[li];
        if (l.hit || g.hitLanternIds.includes(l.id)) continue;
        const dist = Math.hypot(g.x - l.x, g.y - l.y);
        if (dist <= l.radius + g.radius + 4) {
          l.hit = true;
          l.ringTimer = 0.72;
          g.hitLanternIds.push(l.id);

          if (l.type === 'STARLIGHT_LANTERN') {
            const pts = 60;
            state.score += pts;
            if (state.score > state.bestScore) state.bestScore = state.score;
            state.feverPips += 1;
            ensureStats(state).lanternsRung += 1;
            // Gently dampen relative horizontal velocity toward straight drop
            g.vx = state.scrollSpeed + (g.vx - state.scrollSpeed) * 0.45;
            pushEvent(state, 'LANTERN_RUNG', {
              id: l.id,
              x: l.x,
              y: l.y,
              points: pts,
              giftType: g.type,
            });
            maybeTriggerFever(state);
          } else if (l.type === 'WISHING_BELL') {
            if (g.type === 'HEAVY_GOLD') {
              const isSquall = Boolean(state.weatherEvent && state.weatherEvent.id === 'POLAR_SQUALL');
              const wbBonus = isSquall ? (CONSTANTS.POLAR_SQUALL_BONUS || 50) : 0;
              const pts = 120 + wbBonus;
              l.shattered = true;
              state.score += pts;
              ensureStats(state).bellsRung += 1;
              if (state.score > state.bestScore) state.bestScore = state.score;
              applyPhysicsHitstop(state, 'bell_shatter');
              // CHIMNEY_RUSH: hitting a bell boosts nearby open chimneys into golden chain bonus!
              if (state.weatherEvent && state.weatherEvent.id === 'CHIMNEY_RUSH') {
                const dur = CONSTANTS.CHIMNEY_CHAIN_DURATION || 4.5;
                state.bellChainTimer = Math.max(state.bellChainTimer || 0, dur);
                for (let ci = 0; ci < state.chimneys.length; ci++) {
                  const ch = state.chimneys[ci];
                  if (ch.resolved || (ch.type === 'CLOSED_LID' && !ch.lidBroken)) continue;
                  if (Math.abs(ch.cx - l.x) <= 340) {
                    ch.goldenChainTimer = dur;
                    ch.glowTimer = Math.max(ch.glowTimer, 0.9);
                  }
                }
              }
              // Pierce straight down un-deflected (ideal Bell -> CLOSED_LID chain!)
              g.vx = state.scrollSpeed;
              pushEvent(state, 'BELL_SHATTER_RING', {
                id: l.id,
                x: l.x,
                y: l.y,
                points: pts,
                windBreakerBonus: wbBonus,
                giftType: g.type,
              });
            } else {
              const pts = 60;
              state.score += pts;
              ensureStats(state).bellsRung += 1;
              if (state.score > state.bestScore) state.bestScore = state.score;
              // Gentle +40% horizontal nudge toward nearest open chimney below
              let nearest = null;
              let bestDx = Infinity;
              for (let ci = 0; ci < state.chimneys.length; ci++) {
                const ch = state.chimneys[ci];
                if (ch.resolved || (ch.type === 'CLOSED_LID' && !ch.lidBroken)) continue;
                const d = Math.abs(ch.cx - g.x);
                if (d < bestDx && d < 260) {
                  bestDx = d;
                  nearest = ch;
                }
              }
              if (nearest) {
                const dxToChimney = nearest.cx - g.x;
                g.vx += dxToChimney * 0.40;
              }
              // CHIMNEY_RUSH: hitting a bell boosts nearby open chimneys into golden chain bonus!
              let chainCount = 0;
              if (state.weatherEvent && state.weatherEvent.id === 'CHIMNEY_RUSH') {
                const dur = CONSTANTS.CHIMNEY_CHAIN_DURATION || 4.5;
                state.bellChainTimer = Math.max(state.bellChainTimer || 0, dur);
                for (let ci = 0; ci < state.chimneys.length; ci++) {
                  const ch = state.chimneys[ci];
                  if (ch.resolved || (ch.type === 'CLOSED_LID' && !ch.lidBroken)) continue;
                  if (Math.abs(ch.cx - l.x) <= 340) {
                    ch.goldenChainTimer = dur;
                    ch.glowTimer = Math.max(ch.glowTimer, 0.9);
                    chainCount += 1;
                  }
                }
              }
              pushEvent(state, 'BELL_RUNG', {
                id: l.id,
                x: l.x,
                y: l.y,
                points: pts,
                nudged: Boolean(nearest),
                chainCount,
                giftType: g.type,
              });
            }
          }
        }
      }
    }

    for (let j = 0; j < state.chimneys.length; j++) {
      const c = state.chimneys[j];
      if (c.resolved) continue;

      if (g.prevY <= c.topY && g.y >= c.topY) {
        const frac = (c.topY - g.prevY) / Math.max(0.0001, g.y - g.prevY);
        const crossX = lerp(g.prevX, g.x, frac);
        const dx = Math.abs(crossX - c.cx);

        if (c.type === 'ICE_SEALED' && !c.lidBroken) {
          if (dx <= c.openW * 0.5 + g.radius * 0.25) {
            const novaOn = Boolean(state.novaState && state.novaState.phase === 'ACTIVE');
            if (g.chargeDrop || g.type === 'HEAVY_GOLD' || g.bankShot || novaOn) {
              c.lidBroken = true;
              c.resolved = true;
              c.glowTimer = 0.75;
              state.consecutiveMisses = 0;
              state.combo += 1;
              if (state.combo > state.maxCombo) state.maxCombo = state.combo;
              const pts = Math.round(ICE_SHATTER_SCORE * getScoreMultiplier(state));
              state.score += pts;
              if (state.score > state.bestScore) state.bestScore = state.score;
              const novaMult = hasBlessing(state, 'AURORA_BATTERY') ? 1.5 : 1.0;
              addNovaCharge(state, Math.round(25 * novaMult));
              const cracked = crackAdjacentLid(state, c, hasBlessing(state, 'ICE_HAMMER') ? 480 : 360);
              applyPhysicsHitstop(state, 'heavy');
              pushEvent(state, 'ICE_SHATTER', { x: c.cx, y: c.topY, points: pts, crackedNeighbor: Boolean(cracked) });
              g.alive = false;
              hitSomething = true;
              break;
            } else {
              // Ordinary tap drop bounces cleanly off ice (no life lost, breaks combo unless EMBER_SHIELD)
              c.bounceTimer = 0.35;
              g.vy = -245;
              g.vx = state.scrollSpeed + (g.x < c.cx ? -140 : 140);
              g.y = c.topY - g.radius - 2;
              g.bounced = true;
              let shielded = false;
              if ((state.blessingShield || 0) > 0) {
                state.blessingShield -= 1;
                shielded = true;
              } else {
                state.combo = 0;
              }
              pushEvent(state, 'ICE_BOUNCE', { x: crossX, y: c.topY, shielded });
              hitSomething = false;
              break;
            }
          }
          continue;
        }

        if (c.type === 'CLOSED_LID' && !c.lidBroken) {
          if (dx <= c.openW * 0.5 + g.radius * 0.25) {
            if (g.type === 'HEAVY_GOLD') {
              c.lidBroken = true;
              c.resolved = true;
              c.glowTimer = 0.6;
              state.lidsShattered += 1;
              ensureStats(state).lidsShattered = state.lidsShattered;
              state.consecutiveMisses = 0;
              state.combo += 1;
              if (state.combo > state.maxCombo) state.maxCombo = state.combo;
              ensureStats(state).maxCombo = state.maxCombo;
              const isSquallLid = Boolean(state.weatherEvent && state.weatherEvent.id === 'POLAR_SQUALL');
              const wbLid = isSquallLid ? (CONSTANTS.POLAR_SQUALL_BONUS || 50) : 0;
              const pts = Math.round(CHIMNEY_SPECS.CLOSED_LID.shatterScore * getScoreMultiplier(state)) + wbLid;
              state.score += pts;
              if (state.score > state.bestScore) state.bestScore = state.score;
              applyPhysicsHitstop(state, 'shatter');

              if (state.debris.length >= 32) state.debris.shift();
              state.debris.push({
                id: getNextId(state),
                kind: 'LID',
                x: c.cx,
                y: c.topY - 6,
                prevX: c.cx,
                prevY: c.topY - 6,
                vx: state.scrollSpeed * 0.55 + (state.rng.next() < 0.5 ? -160 : 190),
                vy: -360,
                rot: 0,
                vRot: (state.rng.next() < 0.5 ? -1 : 1) * 9.5,
                w: c.outerW * 0.92,
                h: 12,
                life: 1.4,
              });

              pushEvent(state, 'LID_SHATTERED', { x: c.cx, y: c.topY, points: pts, windBreakerBonus: wbLid, chimneyId: c.id });
              g.alive = false;
              hitSomething = true;
              break;
            } else {
              c.bounceTimer = 0.35;
              g.alive = false;
              hitSomething = true;
              pushEvent(state, 'LID_BLOCKED', { x: crossX, y: c.topY, chimneyId: c.id, giftType: g.type });
              loseLife(state, crossX, c.topY, 'CLOSED_LID');
              break;
            }
          }
          continue;
        }

        const catchHalf = c.openW * 0.5 + c.rimForgiveness;
        if (dx <= catchHalf) {
          c.resolved = true;
          c.glowTimer = 0.65;
          // M26 Village 4-beat chain reaction on owning house!
          if (Array.isArray(state.houses)) {
            for (let hi = 0; hi < state.houses.length; hi++) {
              const h = state.houses[hi];
              if (h && c.cx >= h.x && c.cx <= h.x + h.w) {
                h.hearthPopTimer = 1.15;
                break;
              }
            }
          }
          state.consecutiveMisses = 0;
          state.combo += 1;
          if (state.combo > state.maxCombo) state.maxCombo = state.combo;
          ensureStats(state).maxCombo = state.maxCombo;

          const isPerfect = dx <= c.openW * 0.22;
          let base = c.baseScore * spec.scoreMult;
          if (isPerfect) {
            base *= 1.5;
            state.perfectCount += 1;
            ensureStats(state).perfectDrops = state.perfectCount;
            state.feverPips += 1;
          }
          const isSquallScore = g.type === 'HEAVY_GOLD' && Boolean(state.weatherEvent && state.weatherEvent.id === 'POLAR_SQUALL');
          const wbScore = isSquallScore ? (CONSTANTS.POLAR_SQUALL_BONUS || 50) : 0;
          const chainBonus = c.goldenChainTimer > 0 ? (CONSTANTS.CHIMNEY_CHAIN_BONUS || 40) : 0;
          const bankBase = g.bankRoofStyle === 'chalet' ? (CONSTANTS.BANK_SHOT_BONUS || 80) : (CONSTANTS.BANK_SHOT_FLAT_BONUS || 40);
          const mapSpecScore = getMapSpec(state.mapId);
          const bankMult = (hasBlessing(state, 'TWIN_BOUNCE') ? 2 : 1) * (mapSpecScore.bankShotScoreMult || 1);
          const bankBonus = g.bankShot ? bankBase * bankMult : 0;
          const pactMult = (state.activePact === 'GALE_COURIER' && (g.bankShot || g.updraftBoosted || g.type === 'PARACHUTE')) ? 2.0 : 1.0;
          const pts = Math.round(base * getScoreMultiplier(state) * pactMult) + wbScore + chainBonus + bankBonus;
          if (state.combo >= 6) state.reindeerEchoTimer = Math.max(state.reindeerEchoTimer || 0, 2.5);
          if (isPerfect && !g.bounced && state.activePact === 'BLIND_LEGEND' && state.feverActive) {
            state.feverTimer = (state.feverTimer || 0) + 1.5;
          }
          const nMult = hasBlessing(state, 'AURORA_BATTERY') ? 1.5 : 1.0;
          addNovaCharge(state, Math.round((isPerfect ? 20 : (g.bankShot ? 24 : 12)) * nMult));
          if (state.novaState && state.novaState.phase === 'ACTIVE') state.novaState.burstScore += Math.round(pts * 0.5);
          if (g.bankShot) {
            applyPhysicsHitstop(state, 'medium');
            pushEvent(state, 'BANK_SHOT', { x: c.cx, y: c.topY, points: bankBonus, chalet: g.bankRoofStyle === 'chalet' });
          } else if (g.chargeDrop) {
            applyPhysicsHitstop(state, 'heavy');
            pushEvent(state, 'CHARGE_SLAM', { x: c.cx, y: c.topY, points: pts });
          }
          state.score += pts;
          if (state.score > state.bestScore) state.bestScore = state.score;

          if (state.expressMode && state.expressMode.active) {
            resolveExpressOrder(state, g.type);
          }

          if (c.isCrown && state.crownEvent && !state.crownEvent.resolved) {
            handleCrownHit(state, 'self', { coopMode: Boolean(state.coopActive), isVersus: Boolean(state.versusActive) });
          }

          if (c.type === 'GOLDEN_WISH') {
            ensureStats(state).goldenWishHits += 1;
            state.sparks += 1;
            state.feverPips += 2;
            if (state.sparks >= CONSTANTS.SPARKS_PER_LIFE) {
              state.sparks = 0;
              if (state.lives < CONSTANTS.MAX_LIVES) {
                state.lives += 1;
                pushEvent(state, 'LIFE_RESTORED', { x: c.cx, y: c.topY, lives: state.lives });
              }
            }
            if (!hasUpcomingClosedLid(state, 420)) {
              state.nextGiftType = 'STAR_ORNAMENT';
            }
          }

          pushEvent(state, isPerfect ? 'PERFECT_DROP' : 'GIFT_SCORED', {
            x: c.cx,
            y: c.topY,
            points: pts,
            combo: state.combo,
            chimneyType: c.type,
            giftType: g.type,
            windBreakerBonus: wbScore,
            chainBonus,
          });

          maybeTriggerFever(state);
          g.alive = false;
          hitSomething = true;
          break;
        }
      }
    }

    // M28: Apply active UPDRAFT chimney columns to falling gifts
    if (Array.isArray(state.chimneys)) {
      for (let ui = 0; ui < state.chimneys.length; ui++) {
        const ch = state.chimneys[ui];
        if (ch && ch.isUpdraft) {
          applyUpdraftToGift(state, g, ch, dt);
        }
      }
    }

    // M28: SNOWBALL smothers SKY_FIREWORK on contact!
    if (g.type === 'SNOWBALL' && Array.isArray(state.skyFireworks)) {
      for (let fi = 0; fi < state.skyFireworks.length; fi++) {
        const fw = state.skyFireworks[fi];
        if (fw && fw.alive && Math.hypot(g.x - fw.x, g.y - fw.y) <= (g.radius || 15) + (fw.radius || 18) + 12) {
          fw.alive = false;
          state.score += 180;
          if (Array.isArray(state.events)) {
            state.events.push({ type: 'SNOWBALL_EXTINGUISH', x: fw.x, y: fw.y });
          }
        }
      }
    }

    if (hitSomething) continue;

    const roofY = getRoofTopYAt(state, g.x);
    if (g.y + g.radius * 0.5 >= roofY) {
      // M28: SNOWBALL keeps rolling along roofs, swells bigger/faster, bowls ICE_SEALED!
      if (g.type === 'SNOWBALL') {
        g.rolling = true;
        g.y = roofY - g.radius * 0.65;
        g.vy = 0;
        g.vx = Math.max(g.vx + 240 * dt, (state.scrollSpeed || 140) + 150);
        g.radius = Math.min(34, (g.radius || 15) + 12 * dt);
        g.rollDist = (g.rollDist || 0) + g.vx * dt;
        // Bowl through ICE_SEALED chimneys in path
        if (Array.isArray(state.chimneys)) {
          for (let ci = 0; ci < state.chimneys.length; ci++) {
            const ch = state.chimneys[ci];
            if (ch && ch.type === 'ICE_SEALED' && !ch.lidBroken && Math.abs(ch.cx - g.x) <= g.radius + 38 && Math.abs(ch.topY - g.y) <= 95) {
              ch.lidBroken = true;
              ch.resolved = true;
              g.snowHits = (g.snowHits || 0) + 1;
              state.score += ICE_SHATTER_SCORE;
              if (state.score > (state.bestScore || 0)) state.bestScore = state.score;
              if (g.snowHits >= 2) {
                state.reindeerEchoTimer = Math.max(state.reindeerEchoTimer || 0, 2.5);
              }
              pushEvent(state, 'SNOWBALL_SHATTER', { x: ch.cx, y: ch.topY, chain: g.snowHits });
            }
          }
        }
        if (g.rollDist < 680) {
          state.gifts[w++] = g;
          continue;
        }
        g.alive = false;
        continue;
      }
      if (roofY >= CONSTANTS.GROUND_Y - 2) {
        const skip = tryPondSkip(g, state);
        if (skip) {
          g.skipCount = skip.skipCount;
          g.y = skip.y;
          g.vy = skip.vy;
          g.vx = skip.vx;
          g.bounced = true;
          state.score += skip.points;
          if (state.score > state.bestScore) state.bestScore = state.score;
          const nMult = hasBlessing(state, 'AURORA_BATTERY') ? 1.5 : 1.0;
          addNovaCharge(state, Math.round(15 * nMult));
          pushEvent(state, 'POND_SKIP', { x: g.x, hitX: skip.hitX, y: CONSTANTS.GROUND_Y, skipCount: skip.skipCount, points: skip.points });
          state.gifts[w++] = g;
          continue;
        }
      }
      const isCandy = g.type === 'CANDY_BOUNCE';
      const maxBankBounces = Math.max(
        isCandy ? 2 : (getMapSpec(state.mapId).bankShotMaxBounces || 1),
        hasBlessing(state, 'TWIN_BOUNCE') ? 2 : 1
      );
      if (roofY < CONSTANTS.GROUND_Y - 2 && (g.bounceCount || 0) < maxBankBounces && g.type !== 'STAR_ORNAMENT') {
        const bank = computeRoofBankShot(g, roofY, state);
        if (bank) {
          g.bounceCount = (g.bounceCount || 0) + 1;
          g.bounced = g.bounceCount >= maxBankBounces;
          g.bankShot = true;
          g.bankRoofStyle = bank.roofStyle || 'cottage';
          g.y = roofY - g.radius * 0.5 - 2;
          g.vx = bank.vx * (isCandy ? 1.12 : 1.0);
          g.vy = bank.vy * (isCandy ? 1.08 : 1.0);
          g.vRot = (bank.targetX >= g.x ? 1 : -1) * 9.0;
          pushEvent(state, 'BANK_BOUNCE', { x: g.x, y: roofY, targetX: bank.targetX, targetY: bank.targetY });
          state.gifts[w++] = g;
          continue;
        }
      }
      g.alive = false;
      if (g.chargeDrop) {
        applyPhysicsHitstop(state, 'heavy');
        pushEvent(state, 'CHARGE_SLAM', { x: g.x, y: roofY, points: 0 });
      }
      if (g.type === 'STAR_ORNAMENT') {
        state.combo = 0;
        pushEvent(state, 'ORNAMENT_SHATTER', { x: g.x, y: roofY });
      } else {
        pushEvent(state, 'ROOF_THUD', {
          x: g.x,
          y: roofY,
          screenX: g.x - state.camX,
          vx: g.vx - state.scrollSpeed,
          vy: -340,
          giftId: g.id,
          giftType: g.type,
        });
      }
      continue;
    }

    if (g.y < CONSTANTS.SNOWBANK_Y + 80) {
      state.gifts[w++] = g;
    }
  }
  state.gifts.length = w;
}

export function updateDebris(state, dt) {
  let w = 0;
  for (let i = 0; i < state.debris.length; i++) {
    const d = state.debris[i];
    d.prevX = d.x;
    d.prevY = d.y;
    d.vy += 980 * dt;
    d.x += d.vx * dt;
    d.y += d.vy * dt;
    d.rot += d.vRot * dt;
    d.life -= dt;
    if (d.life > 0 && d.y < CONSTANTS.SNOWBANK_Y + 120) {
      state.debris[w++] = d;
    }
  }
  state.debris.length = w;
}

export function spawnEchoGift(state, pkt) {
  if (!pkt || !Array.isArray(state.echoGifts)) return null;
  const rawX = Number.isFinite(pkt.screenX) ? pkt.screenX : (Number.isFinite(pkt.x) ? pkt.x : (state.viewW || 1280) * 0.5);
  const rawY = Number.isFinite(pkt.y) ? pkt.y : 520;
  const rawVx = Number.isFinite(pkt.vx) ? pkt.vx : 0;
  const rawVy = Number.isFinite(pkt.vy) ? pkt.vy : -360;
  const id = pkt.echoId || pkt.id || `echo_${getNextId(state)}`;

  for (let i = 0; i < state.echoGifts.length; i++) {
    if (state.echoGifts[i].id === id) return state.echoGifts[i];
  }
  if (state.echoGifts.length >= 6) state.echoGifts.shift();

  const viewW = state.viewW || 1280;
  const echo = {
    id,
    screenX: Math.max(48, Math.min(viewW - 48, rawX)),
    y: Math.max(96, Math.min(CONSTANTS.GROUND_Y - 12, rawY)),
    vx: Math.max(-180, Math.min(180, rawVx * 0.55)),
    vy: Math.max(-520, Math.min(-180, rawVy)),
    phase: 0,
    rot: 0,
    life: CONSTANTS.ECHO_GIFT_LIFE || 3.6,
    maxLife: CONSTANTS.ECHO_GIFT_LIFE || 3.6,
  };
  state.echoGifts.push(echo);
  return echo;
}

export function updateEchoGifts(state, dt, onChargeBridge = null) {
  if (!Array.isArray(state.echoGifts) || state.echoGifts.length === 0) return;
  const catchR = CONSTANTS.ECHO_CATCH_RADIUS || 48;
  const viewW = state.viewW || 1280;
  let w = 0;
  for (let i = 0; i < state.echoGifts.length; i++) {
    const eg = state.echoGifts[i];
    eg.phase += dt * 4.5;
    eg.rot += dt * 1.4;
    eg.life -= dt;

    // Buoyant rise into the upper sleigh lane, then gentle hovering bob
    if (eg.y > CONSTANTS.SLEIGH_Y + 8) {
      eg.vy += 170 * dt;
      if (eg.vy > -110) eg.vy = -110;
    } else {
      eg.vy += (CONSTANTS.SLEIGH_Y - eg.y) * 5.0 * dt;
      eg.vy *= Math.exp(-3.2 * dt);
    }
    eg.screenX += eg.vx * dt;
    eg.vx *= Math.exp(-1.1 * dt);
    eg.y += eg.vy * dt + Math.sin(eg.phase) * 14 * dt;

    if (eg.screenX < 44) { eg.screenX = 44; eg.vx = Math.abs(eg.vx) * 0.6; }
    if (eg.screenX > viewW - 44) { eg.screenX = viewW - 44; eg.vx = -Math.abs(eg.vx) * 0.6; }

    // Catch check against local sleigh
    const dist = Math.hypot(eg.screenX - state.sleigh.screenX, eg.y - state.sleigh.y);
    if (state.mode === 'PLAYING' && dist <= catchR) {
      const pts = CONSTANTS.ECHO_CATCH_SCORE || 150;
      state.score += pts;
      if (state.score > state.bestScore) state.bestScore = state.score;
      let bridgeRes = { novaTriggered: false, bridgeCharge: state.bridgeCharge || 0 };
      if (typeof onChargeBridge === 'function') {
        bridgeRes = onChargeBridge(1) || bridgeRes;
      }
      pushEvent(state, 'ECHO_CATCH', {
        id: eg.id,
        x: eg.screenX,
        y: eg.y,
        points: pts,
        novaTriggered: Boolean(bridgeRes.novaTriggered),
        bridgeCharge: bridgeRes.bridgeCharge,
      });
      continue;
    }

    if (eg.life > 0) {
      state.echoGifts[w++] = eg;
    }
  }
  state.echoGifts.length = w;
}
