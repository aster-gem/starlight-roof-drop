/**
 * src/render/fx.js — Multi-depth snow bokeh, periodic wish-bearing shooting stars,
 * wind-bent billowing chimney smoke, gentle bouncy snow-cap puffs on score,
 * golden bell-sparkle trail, Fever ribbon confetti + rising golden embers,
 * harmonic FEVER_START ring burst, hitstop-safe damped shake, particles, and floaters.
 */

import { CONSTANTS, PALETTE, clamp, createRng } from '../core.js';

export function createFxController(seed = 9001) {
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
  let auroraFlash = 0;
  let forgeBloom = 0;
  let hitFlash = 0;
  let trailAcc = 0;
  let confettiAcc = 0;
  let smokeAcc = 0;
  let emberAcc = 0;
  let feverPulsePhase = 0;
  let nextShootingStarTimer = 3.2;

  function spawnShootingStar(viewW = 1280, worldTopY = 0, customOpts = null) {
    const startX = customOpts?.x ?? rng.range(viewW * 0.28, viewW * 0.94);
    const startY = customOpts?.y ?? (worldTopY + rng.range(24, 130));
    const speed = customOpts?.speed ?? rng.range(420, 560);
    const angle = customOpts?.angle ?? rng.range(Math.PI * 0.74, Math.PI * 0.83); // Graceful diagonal left-downward
    shootingStars.push({
      x: startX,
      y: startY,
      vx: Math.cos(angle) * speed,
      vy: Math.sin(angle) * speed,
      tailLen: customOpts?.tailLen ?? rng.range(115, 165),
      life: customOpts?.life ?? 1.05,
      maxLife: customOpts?.life ?? 1.05,
      color: rng.next() < 0.35 ? PALETTE.auroraMint : '#FFF3B0',
    });
  }

  function spawnBurst(x, y, count, color, speedMin, speedMax, sizeMin, sizeMax, lifeMin, lifeMax) {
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

  function addFloater(x, y, text, color, scale = 1) {
    floaters.push({ x, y, text, color, life: 0.9, maxLife: 0.9, vy: -54, scale });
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
      nextShootingStarTimer = 3.2;
      shakeAmp = 0;
      shakeTime = 0;
      auroraFlash = 0;
      forgeBloom = 0;
      hitFlash = 0;
    },

    stepFx(events, state, dt) {
      const safeDt = clamp(dt, 0, CONSTANTS.MAX_FRAME_DT);
      feverPulsePhase += safeDt * 3.8;

      // Periodic graceful wish-bearing shooting stars
      nextShootingStarTimer -= safeDt;
      if (nextShootingStarTimer <= 0) {
        spawnShootingStar(state.viewW || 1280, state.viewportMode === 'portrait' ? -220 : 0);
        nextShootingStarTimer = state.feverActive ? rng.range(2.6, 4.4) : rng.range(5.8, 9.2);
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
        for (let i = 0; i < state.chimneys.length; i++) {
          const c = state.chimneys[i];
          if (c.type === 'CLOSED_LID' && !c.lidBroken) continue;
          const sx = c.cx - state.camX;
          if (sx < -60 || sx > state.viewW + 60) continue;
          if (rng.next() < 0.75) {
            smoke.push({
              x: c.cx + rng.range(-c.openW * 0.22, c.openW * 0.22),
              y: c.topY - 2,
              vx: state.windAccel * 0.9 + rng.range(-8, 8),
              vy: -rng.range(28, 46),
              r: rng.range(7, 13),
              grow: rng.range(12, 20),
              life: rng.range(1.6, 2.5),
              maxLife: 2.5,
              gold: c.type === 'GOLDEN_WISH' || state.feverActive,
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
        if (confettiAcc >= 0.05) {
          confettiAcc = 0;
          confetti.push({
            x: rng.range(0, state.viewW),
            y: -140,
            vx: rng.range(-25, 25),
            vy: rng.range(75, 145),
            rot: rng.range(0, Math.PI * 2),
            vRot: rng.range(-6, 6),
            w: rng.range(5, 9),
            h: rng.range(2.5, 4.5),
            color: rng.next() < 0.5 ? PALETTE.starGold : (rng.next() < 0.5 ? PALETTE.auroraMint : '#F26B7A'),
            life: 4.5,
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
            case 'GIFT_SCORED':
              spawnBurst(ev.x, ev.y, 12, PALETTE.starGold, 45, 160, 2.5, 5, 0.35, 0.7);
              spawnSnowCapPuff(ev.x, ev.y, 7);
              addFloater(ev.x, ev.y - 26, `+${ev.points}`, PALETTE.snow, 1.0);
              break;
            case 'PERFECT_DROP':
              spawnBurst(ev.x, ev.y, 22, PALETTE.auroraMint, 75, 230, 3, 6, 0.45, 0.85);
              spawnSnowCapPuff(ev.x, ev.y, 10);
              addFloater(ev.x, ev.y - 34, `✦ +${ev.points}`, PALETTE.starGold, 1.28);
              auroraFlash = Math.max(auroraFlash, 0.45);
              break;
            case 'LID_SHATTERED':
              shakeAmp = 10;
              shakeTime = 0.28;
              hitFlash = 0.48;
              spawnBurst(ev.x, ev.y, 26, PALETTE.snow, 90, 290, 3, 6.5, 0.4, 0.85);
              spawnBurst(ev.x, ev.y, 12, PALETTE.starGold, 80, 210, 2.5, 5, 0.3, 0.65);
              addFloater(ev.x, ev.y - 30, `CRACK +${ev.points}`, PALETTE.starGold, 1.22);
              break;
            case 'LID_BLOCKED':
              shakeAmp = 8;
              shakeTime = 0.22;
              spawnBurst(ev.x, ev.y, 14, PALETTE.closedLidRim, 60, 190, 2.5, 5, 0.3, 0.6);
              break;
            case 'ORNAMENT_SHATTER':
              spawnBurst(ev.x, ev.y, 18, PALETTE.auroraCyan, 60, 190, 2, 4.5, 0.35, 0.7);
              break;
            case 'ROOF_THUD':
              spawnBurst(ev.x, ev.y, 8, PALETTE.snow, 30, 95, 2, 4, 0.25, 0.5);
              break;
            case 'FEVER_START':
              auroraFlash = 1.0;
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
              hitFlash = Math.max(hitFlash, 0.32);
              spawnBurst(ev.x, ev.y, 26, PALETTE.starGold, 95, 280, 2.8, 6.2, 0.4, 0.85);
              spawnBurst(ev.x, ev.y, 12, '#FFFFFF', 70, 210, 2.0, 4.2, 0.3, 0.65);
              rings.push({ x: ev.x - state.camX, y: ev.y, r: 16, maxR: 155, life: 0.68, maxLife: 0.68, color: PALETTE.starGold });
              rings.push({ x: ev.x - state.camX, y: ev.y, r: 8, maxR: 112, life: 0.54, maxLife: 0.54, color: '#FFFFFF' });
              addFloater(ev.x, ev.y - 28, `✦ +${ev.points}`, PALETTE.starGold, 1.25);
              break;
            case 'LIFE_RESTORED':
              auroraFlash = 0.6;
              spawnBurst(ev.x, ev.y, 18, PALETTE.auroraMint, 60, 185, 2.5, 5.5, 0.4, 0.8);
              break;
            default:
              break;
          }
        }
      }

      shakeTime = Math.max(0, shakeTime - safeDt);
      if (shakeTime <= 0) shakeAmp = 0;
      auroraFlash = Math.max(0, auroraFlash - safeDt * 1.4);
      forgeBloom = Math.max(0, forgeBloom - safeDt * 2.5);
      hitFlash = Math.max(0, hitFlash - safeDt * 3.5);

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

      w = 0;
      for (let i = 0; i < confetti.length; i++) {
        const c = confetti[i];
        c.x += (c.vx - state.scrollSpeed * 0.12) * safeDt;
        c.y += c.vy * safeDt;
        c.rot += c.vRot * safeDt;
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
    },

    getShakeOffset() {
      if (shakeAmp <= 0.1) return { x: 0, y: 0 };
      const decay = clamp(shakeTime / 0.28, 0, 1);
      const t = (1 - decay) * 55;
      return {
        x: Math.sin(t * 2.3) * shakeAmp * decay,
        y: Math.cos(t * 3.1) * shakeAmp * 0.7 * decay,
      };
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

    triggerGhostEvent(pkt) {
      if (!pkt) return;
      const sx = pkt.x || 260;
      const sy = pkt.y || 140;
      const tint = pkt.color || PALETTE.auroraMint;
      if (pkt.eventType === 'PERFECT_DROP' || pkt.eventType === 'LID_SHATTERED') {
        rings.push({ x: sx, y: sy, r: 10, maxR: 84, life: 0.55, maxLife: 0.55, color: tint });
      } else if (pkt.eventType === 'FEVER_START') {
        rings.push({ x: sx, y: sy, r: 14, maxR: 130, life: 0.72, maxLife: 0.72, color: PALETTE.starGold });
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

        // Soft tapered wish trail
        const grad = ctx.createLinearGradient(st.x, st.y, tailX, tailY);
        grad.addColorStop(0, '#FFFFFF');
        grad.addColorStop(0.25, st.color);
        grad.addColorStop(1, 'rgba(255, 243, 176, 0)');
        ctx.strokeStyle = grad;
        ctx.lineWidth = 2.8;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(st.x, st.y);
        ctx.lineTo(tailX, tailY);
        ctx.stroke();

        // Delicate 4-point star head shimmer
        ctx.translate(st.x, st.y);
        ctx.shadowColor = st.color;
        ctx.shadowBlur = 14;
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
      for (let i = 0; i < smoke.length; i++) {
        const sm = smoke[i];
        const a = clamp(sm.life / sm.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = a * 0.24;
        ctx.fillStyle = sm.gold ? '#FFEAB0' : '#DCE8F5';
        ctx.beginPath();
        ctx.arc(sm.x - camX, sm.y, sm.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    },

    drawTrail(ctx) {
      for (let i = 0; i < trail.length; i++) {
        const tr = trail[i];
        const a = clamp(tr.life / tr.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = a * 0.85;
        ctx.fillStyle = tr.color;
        ctx.beginPath();
        ctx.arc(tr.x, tr.y, tr.r * a, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    },

    drawFeverRings(ctx) {
      for (let i = 0; i < rings.length; i++) {
        const rg = rings[i];
        const a = clamp(rg.life / rg.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = a * 0.78;
        ctx.strokeStyle = rg.color;
        ctx.lineWidth = 3.5 * a + 1;
        ctx.beginPath();
        ctx.arc(rg.x, rg.y, rg.r, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    },

    drawWorldFx(ctx, camX) {
      for (let i = 0; i < particles.length; i++) {
        const p = particles[i];
        const a = clamp(p.life / p.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x - camX, p.y, p.size * (0.4 + 0.6 * a), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (let i = 0; i < floaters.length; i++) {
        const f = floaters[i];
        const a = clamp(f.life / f.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = a;
        ctx.font = `800 ${Math.round(18 * f.scale)}px system-ui, -apple-system, sans-serif`;
        ctx.textAlign = 'center';
        ctx.fillStyle = 'rgba(11,16,38,0.7)';
        ctx.fillText(f.text, f.x - camX + 1, f.y + 1);
        ctx.fillStyle = f.color;
        ctx.fillText(f.text, f.x - camX, f.y);
        ctx.restore();
      }
    },

    drawSnowAndConfetti(ctx, state) {
      const windTilt = (state.windAccel * 0.08) + (state.windTelegraphTimer > 0 ? state.windDir * 5.5 : 0);

      for (let i = 0; i < snow.length; i++) {
        const s = snow[i];
        ctx.save();
        ctx.globalAlpha = s.alpha;
        if (Math.abs(windTilt) > 2.2) {
          ctx.strokeStyle = PALETTE.snow;
          ctx.lineWidth = s.r * 0.55;
          ctx.beginPath();
          ctx.moveTo(s.x, s.y);
          ctx.lineTo(s.x - windTilt * 1.4, s.y - 7);
          ctx.stroke();
        } else {
          ctx.fillStyle = PALETTE.snow;
          ctx.beginPath();
          ctx.arc(s.x, s.y, s.r, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.restore();
      }

      for (let i = 0; i < embers.length; i++) {
        const em = embers[i];
        const a = clamp(em.life / em.maxLife, 0, 1);
        ctx.save();
        ctx.globalAlpha = a * 0.85;
        ctx.fillStyle = em.color;
        ctx.shadowColor = em.color;
        ctx.shadowBlur = 8;
        ctx.beginPath();
        ctx.arc(em.x, em.y, em.r, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }

      for (let i = 0; i < confetti.length; i++) {
        const c = confetti[i];
        ctx.save();
        ctx.translate(c.x, c.y);
        ctx.rotate(c.rot);
        ctx.fillStyle = c.color;
        ctx.globalAlpha = 0.88;
        ctx.fillRect(-c.w * 0.5, -c.h * 0.5, c.w, c.h);
        ctx.restore();
      }
    },

    getAuroraFlash() { return auroraFlash; },
    getForgeBloom() { return forgeBloom; },
    getHitFlash() { return hitFlash; },
    getFeverPulse() { return 0.5 + 0.5 * Math.sin(feverPulsePhase); },
  };
}
