import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

import {
  isHotPathSafe,
  createCanvasSandbox,
  createCanvasSandboxProxy,
} from '../src/core/robustness/canvas_sandbox_proxy.js';
import {
  CAPSULE_VERSION,
  mulberry32,
  createDeterministicCapsule,
  recordCapsuleFrame,
  replayAndVerify,
  serializeCapsule,
  deserializeCapsule,
} from '../src/core/robustness/deterministic_capsule.js';
import {
  checkFallbackRate,
  scanShadowBlur,
  checkCoreConstants,
} from '../scripts/ci_contract_gate.mjs';

function makeMockCtx() {
  return {
    globalAlpha: 1,
    lineWidth: 2,
    shadowBlur: 0,
    moveTo() {},
    lineTo() {},
    arc() {},
    fillRect() {},
    fillText() {},
    drawImage() {},
  };
}

// ---------- M31-1D-04: Canvas Sandbox Proxy ----------

test('M31-1D-04: marks isHotPathSafe = false and fails fast on NaN, Infinity, and shadowBlur > 0', () => {
  assert.equal(isHotPathSafe, false);

  const mock = makeMockCtx();
  const proxy = createCanvasSandboxProxy(mock);

  // Valid calls pass through
  assert.doesNotThrow(() => {
    proxy.moveTo(10, 20);
    proxy.lineTo(30, 40);
    proxy.fillText('hello', 10, 20);
    proxy.shadowBlur = 0;
  });

  // NaN fails fast (never silently swallowed as 0)
  assert.throws(() => proxy.lineTo(NaN, 20), /Non-finite argument.*lineTo\(\) at arg\[0\]/);

  // Infinity fails fast
  assert.throws(() => proxy.arc(10, 20, Infinity, 0, Math.PI), /Non-finite argument.*arc\(\) at arg\[2\]/);

  // shadowBlur > 0 fails fast
  assert.throws(() => { proxy.shadowBlur = 12; }, /Illegal ctx\.shadowBlur \(12\)/);

  // Non-finite property write fails fast
  assert.throws(() => { proxy.globalAlpha = NaN; }, /Non-finite value.*globalAlpha/);
});

test('M31-1D-04: non-failFast mode still records every violation explicitly', () => {
  const sandbox = createCanvasSandbox(makeMockCtx(), { failFast: false });
  sandbox.proxy.fillRect(0, NaN, 10, 10);
  sandbox.proxy.shadowBlur = 8;
  assert.equal(sandbox.isHotPathSafe, false);
  const violations = sandbox.getViolations();
  assert.equal(violations.length, 2);
  assert.equal(violations[0].type, 'non_finite_arg');
  assert.equal(violations[1].type, 'forbidden_shadow_blur');
});

// ---------- M31-1D-05: Deterministic Capsule ----------

function stepToy(state, input, rng) {
  const drift = Math.round((rng() - 0.5) * 4);
  const drop = input && input.drop ? 1 : 0;
  const cooldown = drop ? 0.42 : Math.max(0, Number((state.cooldown - 0.1).toFixed(4)));
  return {
    x: state.x + 12 + drift,
    y: state.y + (drop ? 5 : 0),
    score: state.score + (drop ? 100 : 0),
    cooldown,
  };
}

test('M31-1D-05: double replay matches identically and detects single-frame tamper', () => {
  const initial = { x: 0, y: 100, score: 0, cooldown: 0 };
  const capsule = createDeterministicCapsule({ seed: 20261225, meta: { town: 'pine' } });
  const rng = mulberry32(capsule.seed);

  let state = { ...initial };
  for (let i = 0; i < 12; i++) {
    const input = { drop: i % 4 === 0 };
    state = stepToy(state, input, rng, i);
    recordCapsuleFrame(capsule, input, state);
  }

  const json = serializeCapsule(capsule);
  const restored = deserializeCapsule(json);

  const run1 = replayAndVerify(restored, stepToy, initial);
  const run2 = replayAndVerify(restored, stepToy, initial);
  assert.equal(run1.ok, true);
  assert.equal(run2.ok, true);
  assert.equal(run1.finalHash, run2.finalHash);
  assert.equal(run1.frameCount, 12);

  // Tamper frame 5 input -> must pinpoint mismatch at frame 5
  restored.frames[5].input = { drop: true };
  const tampered = replayAndVerify(restored, stepToy, initial);
  assert.equal(tampered.ok, false);
  assert.equal(tampered.mismatchFrame, 5);
});

test('M31-1D-05: rejects mismatched capsule version', () => {
  const badJson = JSON.stringify({ version: CAPSULE_VERSION + 1, seed: 1, frames: [] });
  assert.throws(() => deserializeCapsule(badJson), /unsupported capsule version/);
});

// ---------- M31-1D-06: CI Contract Gate ----------

test('M31-1D-06: checkFallbackRate fails closed on missing, NaN, negative, or over-threshold', () => {
  assert.equal(checkFallbackRate(null).ok, false);
  assert.equal(checkFallbackRate({}).ok, false);
  assert.equal(checkFallbackRate({ fallbackRate: NaN }).ok, false);
  assert.equal(checkFallbackRate({ fallbackRate: Infinity }).ok, false);
  assert.equal(checkFallbackRate({ fallbackRate: -0.01 }).ok, false);
  assert.equal(checkFallbackRate({ fallbackRate: 0.2 }, 0.05).ok, false);
  assert.equal(checkFallbackRate({ fallbackRate: 0.02 }, 0.05).ok, true);
});

test('M31-1D-06: real repository passes shadowBlur scan and core constants check', () => {
  const rootDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
  const shadow = scanShadowBlur(rootDir);
  assert.equal(shadow.ok, true, JSON.stringify(shadow.violations));

  const badConst = checkCoreConstants({
    DROP_COOLDOWN: 0.2,
    HEAVY_COOLDOWN: 1.0,
    FORGE_MIN_HOLD: 0.4,
    BANK_SHOT_MAX_DX: 200,
  });
  assert.equal(badConst.ok, false);
  assert.equal(badConst.errors.length, 4);
});

test('M31-1D-06: CLI returns non-zero when metrics file omits fallbackRate', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'ci-gate-test-'));
  const metricsFile = path.join(tmpDir, 'metrics.json');
  fs.writeFileSync(metricsFile, JSON.stringify({ fps: 60 }), 'utf8');

  try {
    assert.throws(
      () => {
        execFileSync(
          process.execPath,
          ['scripts/ci_contract_gate.mjs', '--metrics', metricsFile],
          { cwd: path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), stdio: 'pipe' },
        );
      },
      (err) => err.status !== 0 && String(err.stderr).includes('fallbackRate'),
    );
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});
