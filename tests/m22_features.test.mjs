import test from 'node:test';
import assert from 'node:assert/strict';

import { computeAuroraWaveProgress } from '../src/render/sky.js';
import { getWeatherBannerY } from '../src/render/fx.js';
import { computeBellhouseSwayAngle } from '../src/render/village.js';

test('M22 1. computeAuroraWaveProgress handles inactive, mid-wave peak, reduced motion, and NaN', () => {
  assert.deepEqual(computeAuroraWaveProgress(0, 2.6, false), { active: false, progress: 0, alpha: 0 });
  assert.deepEqual(computeAuroraWaveProgress(-1, 2.6, false), { active: false, progress: 0, alpha: 0 });
  assert.deepEqual(computeAuroraWaveProgress(Number.NaN, 2.6, false), { active: false, progress: 0, alpha: 0 });

  const mid = computeAuroraWaveProgress(1.3, 2.6, false);
  assert.equal(mid.active, true);
  assert.equal(mid.progress, 0.5);
  assert.ok(mid.alpha > 0.85 && mid.alpha <= 0.91);

  const reduced = computeAuroraWaveProgress(1.3, 2.6, true);
  assert.equal(reduced.active, true);
  assert.ok(reduced.alpha > 0.35 && reduced.alpha < mid.alpha);
});

test('M22 2. getWeatherBannerY clears portrait mobile banner well above Aster headlamp cone', () => {
  const desktopY = getWeatherBannerY(1280, 0);
  assert.equal(desktopY, 156);

  const portraitY = getWeatherBannerY(390, -160);
  assert.ok(portraitY <= 48 && portraitY >= -18, `portrait banner Y out of clear sky band: ${portraitY}`);
  assert.ok(portraitY < 100, 'portrait banner stays well above sleigh headlamp lane');
});

test('M22 3. computeBellhouseSwayAngle swings and decays cleanly under normal and reduced motion', () => {
  assert.equal(computeBellhouseSwayAngle(0, false), 0);
  assert.equal(computeBellhouseSwayAngle(-0.5, false), 0);
  assert.equal(computeBellhouseSwayAngle(Number.NaN, false), 0);

  let maxNormal = 0;
  let maxReduced = 0;
  for (let i = 1; i <= 20; i++) {
    const t = i * 0.08;
    maxNormal = Math.max(maxNormal, Math.abs(computeBellhouseSwayAngle(t, false)));
    maxReduced = Math.max(maxReduced, Math.abs(computeBellhouseSwayAngle(t, true)));
  }
  assert.ok(maxNormal > 0.15 && maxNormal <= 0.281);
  assert.ok(maxReduced > 0.02 && maxReduced <= 0.081);
  assert.ok(maxReduced < maxNormal);
});
