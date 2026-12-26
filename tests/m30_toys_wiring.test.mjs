import test from 'node:test';
import assert from 'node:assert/strict';

import { drawHeavyGoldBox } from '../src/render/toys/heavy_gold_box.js';
import { drawCandyCane } from '../src/render/toys/candy_cane.js';
import { drawScallopChute } from '../src/render/toys/scallop_chute.js';
import { drawCrystalSnowball } from '../src/render/toys/crystal_snowball.js';
import { createFxController } from '../src/render/fx.js';
import { drawAsterSleigh } from '../src/render/sleigh.js';

function createMockCtx() {
  let depth = 0;
  let maxShadowBlur = 0;
  const noop = () => {};
  const grad = () => ({ addColorStop: noop });
  return {
    get depth() { return depth; },
    get maxShadowBlur() { return maxShadowBlur; },
    get shadowBlur() { return 0; },
    set shadowBlur(v) {
      if (v > maxShadowBlur) maxShadowBlur = v;
    },
    fillStyle: '#000',
    strokeStyle: '#000',
    lineWidth: 1,
    lineCap: 'butt',
    lineJoin: 'miter',
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    font: '12px sans-serif',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() { depth += 1; },
    restore() { depth -= 1; },
    translate: noop,
    rotate: noop,
    scale: noop,
    setTransform: noop,
    beginPath: noop,
    closePath: noop,
    moveTo: noop,
    lineTo: noop,
    arc: noop,
    ellipse: noop,
    rect: noop,
    roundRect: noop,
    quadraticCurveTo: noop,
    bezierCurveTo: noop,
    clip: noop,
    fill: noop,
    stroke: noop,
    fillRect: noop,
    strokeRect: noop,
    clearRect: noop,
    fillText: noop,
    strokeText: noop,
    setLineDash: noop,
    drawImage: noop,
    createLinearGradient: grad,
    createRadialGradient: grad,
  };
}

test('M30-T01..T04 atomic toy renderers: zero errors, zero shadowBlur, balanced save/restore', () => {
  const cases = [
    ['HEAVY_GOLD', (ctx) => drawHeavyGoldBox(ctx, 100, 100, 16, { vx: 40, vy: 120, t: 1.2 })],
    ['CANDY_BOUNCE', (ctx) => drawCandyCane(ctx, 100, 100, 14, { angle: 0.3, bounceFlash: 0.6, t: 1.2 })],
    ['PARACHUTE', (ctx) => drawScallopChute(ctx, 100, 100, 20, { swayAngle: -0.1, windX: 30, vy: 80, t: 1.2 })],
    ['SNOWBALL', (ctx) => drawCrystalSnowball(ctx, 100, 100, 15, { rot: 2.1, t: 1.2, showCrumbs: true })],
  ];

  for (const [name, render] of cases) {
    const ctx = createMockCtx();
    render(ctx);
    assert.equal(ctx.depth, 0, `${name} left unbalanced save/restore depth: ${ctx.depth}`);
    assert.equal(ctx.maxShadowBlur, 0, `${name} used shadowBlur=${ctx.maxShadowBlur}`);
  }
});

test('M30 fx.drawGhostGifts renders all 4 wired toys cleanly with zero shadowBlur', () => {
  const fx = createFxController({ width: 800, height: 600 });
  for (const type of ['HEAVY_GOLD', 'CANDY_BOUNCE', 'PARACHUTE', 'SNOWBALL']) {
    fx.spawnGhostGift(200, 120, type, 10);
  }
  const ctx = createMockCtx();
  fx.drawGhostGifts(ctx);
  assert.equal(ctx.depth, 0, `drawGhostGifts unbalanced save/restore depth: ${ctx.depth}`);
  assert.equal(ctx.maxShadowBlur, 0, `drawGhostGifts used shadowBlur=${ctx.maxShadowBlur}`);
});

test('M30 drawAsterSleigh hanging preview reads selectedToy || nextGiftType across all 4 toys', () => {
  for (const toy of ['HEAVY_GOLD', 'CANDY_BOUNCE', 'PARACHUTE', 'SNOWBALL']) {
    const ctx = createMockCtx();
    const state = {
      mode: 'PLAYING',
      selectedToy: toy,
      nextGiftType: 'STANDARD_RED',
      selectedLivery: 'CLASSIC',
      elapsedSec: 2.5,
      titleTime: 0,
      waveCycle: 0,
      feverActive: false,
      sleigh: {
        prevScreenX: 300,
        screenX: 300,
        prevY: 160,
        y: 160,
        tuckPulse: 0,
        recoilPulse: 0,
        vx: 0,
      },
      scarf: [],
      inputState: {
        holding: false,
        forgeReady: false,
        holdTime: 0,
      },
      heavySlamCooldown: 0,
    };
    drawAsterSleigh(ctx, state, 1, createFxController({ width: 800, height: 600 }));
    assert.equal(ctx.depth, 0, `drawAsterSleigh(${toy}) unbalanced save/restore depth: ${ctx.depth}`);
    assert.equal(ctx.maxShadowBlur, 0, `drawAsterSleigh(${toy}) used shadowBlur=${ctx.maxShadowBlur}`);
  }
});
