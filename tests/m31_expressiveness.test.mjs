import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  DEFAULT_WINDOW_DIM_PROFILE,
  computeRelativeLuminance,
  computeLuminanceRatio,
  assertWallLuminanceGuard,
  isWindowExempt,
  evaluateWindowDimProfile,
  getWarmGlowAttenuation,
} from '../src/render/buildings/window_dim_profile.js';

import {
  REVERB_DRY_TRIM_DEFAULTS,
  clampReverbTrim,
  computeReverbDryTrim,
  createReverbDryTrimController,
} from '../src/audio/core/reverb_dry_trim.js';

import {
  DEFAULT_ANTI_STROBE_CONFIG,
  createAntiStrobeGuard,
} from '../src/render/fx/anti_strobe_guard.js';

import {
  BURST_LAYER_NAMES,
  clampMaxLayer,
  renderBurstFiveLayer,
} from '../src/render/fx/burst_five_layer.js';

import {
  DEFAULT_AMBER_DIMMER_CONFIG,
  computeAmberDimmerMetrics,
  applyAmberScrollDimmer,
} from '../src/render/sky/amber_scroll_dimmer.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

function createMockCtx() {
  const ops = [];
  let saveDepth = 0;
  return {
    ops,
    get saveDepth() {
      return saveDepth;
    },
    fillStyle: '#000000',
    strokeStyle: '#000000',
    globalAlpha: 1,
    save() {
      saveDepth += 1;
      ops.push('save');
    },
    restore() {
      saveDepth -= 1;
      ops.push('restore');
    },
    beginPath() {
      ops.push('beginPath');
    },
    arc() {
      ops.push('arc');
    },
    fill() {
      ops.push('fill');
    },
    fillRect(x, y, w, h) {
      ops.push(`fillRect:${x},${y},${w},${h}`);
    },
    drawImage() {
      ops.push('drawImage');
    },
    createLinearGradient() {
      const stops = [];
      return {
        stops,
        addColorStop(offset, color) {
          stops.push([offset, color]);
        },
      };
    },
  };
}

// --- M31-1B-01: window_dim_profile ---
test('M31-1B-01: dims normal windows only and preserves lit wall base color', () => {
  const normal = evaluateWindowDimProfile({ role: 'normal' });
  const landmark = evaluateWindowDimProfile({ role: 'landmark' });
  const target = evaluateWindowDimProfile({ isTarget: true });

  assert.equal(normal.exempt, false);
  assert.equal(normal.dimApplied, true);
  assert.equal(normal.wallDimFactor, 1.0);
  assert.ok(normal.glassAlpha < landmark.glassAlpha);
  assert.ok(normal.glowSpillAlpha < landmark.glowSpillAlpha);

  assert.equal(isWindowExempt({ isLandmark: true }), true);
  assert.equal(isWindowExempt({ role: 'target' }), true);
  assert.equal(landmark.exempt, true);
  assert.equal(landmark.wallDimFactor, 1.0);
  assert.equal(target.exempt, true);
  assert.equal(target.wallDimFactor, 1.0);
});

test('M31-1B-01: lit wall vs deep blue night sky luminance ratio >= 1.35', () => {
  const guard = assertWallLuminanceGuard(
    DEFAULT_WINDOW_DIM_PROFILE.referenceLitWallHex,
    DEFAULT_WINDOW_DIM_PROFILE.referenceNightSkyHex
  );
  assert.equal(guard.ok, true);
  assert.ok(guard.ratio >= 1.35, `Expected ratio >= 1.35, got ${guard.ratio}`);
  assert.ok(computeRelativeLuminance('#ffffff') > computeRelativeLuminance('#0b1428'));
  assert.ok(computeLuminanceRatio('#ffffff', '#000000') >= 20);
  assert.ok(getWarmGlowAttenuation(0) > getWarmGlowAttenuation(0.5));
  assert.equal(getWarmGlowAttenuation(1), 0);
});

// --- M31-1B-02: reverb_dry_trim ---
test('M31-1B-02: high drop density converges wetGain down and caps decaySec', () => {
  const calm = computeReverbDryTrim(0);
  const busy = computeReverbDryTrim(2.5);

  assert.ok(busy.wetGain < calm.wetGain);
  assert.ok(busy.decaySec < calm.decaySec);
  assert.ok(busy.wetGain >= REVERB_DRY_TRIM_DEFAULTS.minWetGain);
  assert.ok(busy.decaySec <= REVERB_DRY_TRIM_DEFAULTS.maxDecaySec);
  assert.ok(Math.abs(busy.wetGain + busy.dryGain - 1.0) < 1e-6);

  const clamped = clampReverbTrim({ wetGain: 0.99, dryGain: 0.01, decaySec: 9.0 });
  assert.equal(clamped.clamped, true);
  assert.ok(clamped.decaySec <= REVERB_DRY_TRIM_DEFAULTS.maxDecaySec);
  assert.ok(Math.abs(clamped.sum - 1.0) < 1e-6);

  const ctrl = createReverbDryTrimController();
  const initial = ctrl.getParams();
  const afterStep = ctrl.update(3.0, 0.5);
  assert.ok(afterStep.wetGain < initial.wetGain);
  assert.deepEqual(ctrl.reset().wetGain, initial.wetGain);
});

// --- M31-1B-03: anti_strobe_guard ---
test('M31-1B-03: clamps 12 flashes/sec burst to <= 3 accepted in 1.0s window', () => {
  const guard = createAntiStrobeGuard();
  let accepted = 0;
  let peakAlpha = 0;

  for (let i = 0; i < 12; i += 1) {
    const t = i * (1 / 12);
    const res = guard.requestFlash(t, 1.0);
    if (res.allowed) accepted += 1;
    if (res.alpha > peakAlpha) peakAlpha = res.alpha;
    guard.step(1 / 12);
  }

  assert.ok(
    accepted <= DEFAULT_ANTI_STROBE_CONFIG.maxFlashesPerWindow,
    `Expected <= 3 accepted flashes, got ${accepted}`
  );
  assert.ok(peakAlpha <= DEFAULT_ANTI_STROBE_CONFIG.maxAlpha);
  assert.ok(guard.step(5.0) < 0.01);
});

// --- M31-1B-05: burst_five_layer ---
test('M31-1B-05: renders pooled burst handles across maxLayer 1..5 cleanly', () => {
  assert.equal(BURST_LAYER_NAMES.length, 5);
  assert.equal(clampMaxLayer(-2), 0);
  assert.equal(clampMaxLayer(9), 5);

  const poolHandles = [
    { active: true, x: 100, y: 120, radius: 24, life: 0.85, phase: 0.2, alpha: 1.0 },
    { active: false, x: 50, y: 50, radius: 16, life: 0.5, phase: 0, alpha: 1.0 },
  ];

  for (let maxLayer = 1; maxLayer <= 5; maxLayer += 1) {
    const ctx = createMockCtx();
    const passes = renderBurstFiveLayer(ctx, poolHandles, poolHandles.length, maxLayer, 1.0);
    assert.equal(passes, maxLayer);
    assert.equal(ctx.saveDepth, 0);
  }
});

// --- M31-1B-06: amber_scroll_dimmer ---
test('M31-1B-06: dims far amber scroll band without affecting foreground', () => {
  const metrics = computeAmberDimmerMetrics(DEFAULT_AMBER_DIMMER_CONFIG);
  assert.equal(metrics.affectsForeground, false);
  assert.ok(metrics.effectiveLuminanceFactor >= DEFAULT_AMBER_DIMMER_CONFIG.minLuminanceFactor);
  assert.ok(metrics.effectiveLuminanceFactor < 1.0);

  const ctx = createMockCtx();
  const out = applyAmberScrollDimmer(ctx, 1280, 720, { dimFactor: 0.52 });
  assert.ok(out);
  assert.equal(ctx.saveDepth, 0);
  assert.ok(ctx.ops.some((op) => op.startsWith('fillRect:')));
});

// --- Static Guard: zero ctx.shadowBlur in all 1B render files ---
test('M31-1B-07: static scan confirms zero ctx.shadowBlur across all 1B render modules', () => {
  const renderFiles = [
    'src/render/buildings/window_dim_profile.js',
    'src/render/fx/anti_strobe_guard.js',
    'src/render/fx/burst_five_layer.js',
    'src/render/sky/amber_scroll_dimmer.js',
  ];

  for (const rel of renderFiles) {
    const fullPath = path.join(REPO_ROOT, rel);
    const content = fs.readFileSync(fullPath, 'utf8');
    const codeOnly = content
      .replace(/\/\*[\s\S]*?\*\//g, '')
      .replace(/\/\/.*$/gm, '');
    assert.equal(
      /shadowBlur/.test(codeOnly),
      false,
      `Forbidden shadowBlur usage found in ${rel}`
    );
  }
});

test('M31-1B-04: hud_noise_prune.css exists and preserves mobile portrait rule', () => {
  const cssPath = path.join(REPO_ROOT, 'src/ui/hud_noise_prune.css');
  const css = fs.readFileSync(cssPath, 'utf8');
  assert.ok(css.includes('@media (max-width: 480px)'));
  assert.equal(/backdrop-filter/.test(css), false);
});
