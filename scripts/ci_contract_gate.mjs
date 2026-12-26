#!/usr/bin/env node
/**
 * M31-1D-06: CI Contract Gate (Fail-Closed)
 *
 * Enforces reviewer B constraints:
 * 1. NEVER silently swallow fallbackRate (no `|| 0`, fail closed on missing/NaN/Infinity/negative/over-threshold).
 * 2. Scan src/ hot-path files (excluding src/render/postcard.js) for real non-zero ctx.shadowBlur assignments.
 * 3. Verify src/core.js BAL-01..06 guard constants stay within safe bounds.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const DEFAULT_ROOT = path.resolve(__dirname, '..');

const EXCLUDED_SHADOW_BLUR_FILES = new Set([
  path.normalize('src/render/postcard.js'),
]);

const DEFAULT_MAX_FALLBACK_RATE = 0.05;

/**
 * Strip JS comments while preserving newlines so reported line numbers stay accurate.
 * @param {string} source
 * @returns {string}
 */
function stripComments(source) {
  return source
    .replace(/\/\*[\s\S]*?\*\//g, (match) => match.replace(/[^\n]/g, ' '))
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

/**
 * Validate fallbackRate strictly (fail-closed: never default missing/NaN to 0).
 * @param {object} metrics
 * @param {number} [maxRate=0.05]
 * @returns {{ ok: boolean, error: string|null, fallbackRate: number|null }}
 */
export function checkFallbackRate(metrics, maxRate = DEFAULT_MAX_FALLBACK_RATE) {
  if (!Number.isFinite(maxRate) || maxRate < 0 || maxRate > 1) {
    return {
      ok: false,
      error: `Invalid maxFallbackRate threshold: ${String(maxRate)}`,
      fallbackRate: null,
    };
  }
  if (!metrics || typeof metrics !== 'object') {
    return {
      ok: false,
      error: 'Missing metrics payload (fail-closed: cannot verify fallbackRate)',
      fallbackRate: null,
    };
  }
  if (!Object.prototype.hasOwnProperty.call(metrics, 'fallbackRate')) {
    return {
      ok: false,
      error: 'Missing required field "fallbackRate" (fail-closed: refusing to default to 0)',
      fallbackRate: null,
    };
  }
  const rate = metrics.fallbackRate;
  if (typeof rate !== 'number' || !Number.isFinite(rate)) {
    return {
      ok: false,
      error: `Invalid "fallbackRate" value: ${String(rate)} (must be finite number)`,
      fallbackRate: null,
    };
  }
  if (rate < 0 || rate > 1) {
    return {
      ok: false,
      error: `Out-of-range "fallbackRate": ${rate} (expected within [0, 1])`,
      fallbackRate: rate,
    };
  }
  if (rate > maxRate) {
    return {
      ok: false,
      error: `fallbackRate ${rate} exceeds max threshold ${maxRate}`,
      fallbackRate: rate,
    };
  }
  return { ok: true, error: null, fallbackRate: rate };
}

function collectJsFiles(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      collectJsFiles(full, out);
    } else if (entry.isFile() && /\.(?:js|mjs)$/.test(entry.name)) {
      out.push(full);
    }
  }
  return out;
}

/**
 * Scan source files for real non-zero shadowBlur assignments outside excluded offline exporters.
 * @param {string} rootDir
 * @returns {{ ok: boolean, violations: Array<{ file: string, line: number, text: string }> }}
 */
export function scanShadowBlur(rootDir = DEFAULT_ROOT) {
  const srcDir = path.join(rootDir, 'src');
  const files = collectJsFiles(srcDir);
  const violations = [];
  const assignPattern = /\bshadowBlur\s*=\s*(?!0(?:\.0+)?\s*(?:[;,)\n]|$))([^;\n]+)/;

  for (const file of files) {
    const rel = path.normalize(path.relative(rootDir, file));
    if (EXCLUDED_SHADOW_BLUR_FILES.has(rel)) continue;

    const raw = fs.readFileSync(file, 'utf8');
    const clean = stripComments(raw);
    const lines = clean.split('\n');
    const rawLines = raw.split('\n');

    for (let i = 0; i < lines.length; i++) {
      if (assignPattern.test(lines[i])) {
        violations.push({
          file: rel,
          line: i + 1,
          text: rawLines[i].trim(),
        });
      }
    }
  }

  return { ok: violations.length === 0, violations };
}

/**
 * Verify BAL constants from src/core.js.
 * @param {object} constants
 * @returns {{ ok: boolean, errors: string[] }}
 */
export function checkCoreConstants(constants) {
  const errors = [];
  if (!constants || typeof constants !== 'object') {
    return { ok: false, errors: ['Missing CONSTANTS object from src/core.js'] };
  }
  if (!Number.isFinite(constants.DROP_COOLDOWN) || constants.DROP_COOLDOWN < 0.38) {
    errors.push(`DROP_COOLDOWN must be >= 0.38, got: ${String(constants.DROP_COOLDOWN)}`);
  }
  if (!Number.isFinite(constants.HEAVY_COOLDOWN) || constants.HEAVY_COOLDOWN < 1.8) {
    errors.push(`HEAVY_COOLDOWN must be >= 1.8, got: ${String(constants.HEAVY_COOLDOWN)}`);
  }
  if (!Number.isFinite(constants.FORGE_MIN_HOLD) || constants.FORGE_MIN_HOLD < 0.55) {
    errors.push(`FORGE_MIN_HOLD must be >= 0.55, got: ${String(constants.FORGE_MIN_HOLD)}`);
  }
  if (
    !Number.isFinite(constants.BANK_SHOT_MAX_DX)
    || constants.BANK_SHOT_MAX_DX < 155
    || constants.BANK_SHOT_MAX_DX > 165
  ) {
    errors.push(`BANK_SHOT_MAX_DX must be within [155, 165], got: ${String(constants.BANK_SHOT_MAX_DX)}`);
  }
  return { ok: errors.length === 0, errors };
}

function parseArgs(argv) {
  const opts = {
    rootDir: DEFAULT_ROOT,
    metricsPath: null,
    maxFallbackRate: DEFAULT_MAX_FALLBACK_RATE,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--metrics' && i + 1 < argv.length) {
      opts.metricsPath = argv[++i];
    } else if (arg === '--max-fallback-rate' && i + 1 < argv.length) {
      opts.maxFallbackRate = Number(argv[++i]);
    } else if (arg === '--root' && i + 1 < argv.length) {
      opts.rootDir = path.resolve(argv[++i]);
    }
  }
  return opts;
}

export async function runContractGate(opts = {}) {
  const rootDir = opts.rootDir || DEFAULT_ROOT;
  const maxFallbackRate = opts.maxFallbackRate ?? DEFAULT_MAX_FALLBACK_RATE;
  const errors = [];

  // 1) Hot-path shadowBlur check
  const shadowRes = scanShadowBlur(rootDir);
  if (!shadowRes.ok) {
    for (const v of shadowRes.violations) {
      errors.push(`[shadowBlur] ${v.file}:${v.line} -> ${v.text}`);
    }
  }

  // 2) Core balance constants check
  const corePath = path.join(rootDir, 'src', 'core.js');
  if (!fs.existsSync(corePath)) {
    errors.push(`[core] Missing ${corePath}`);
  } else {
    const coreUrl = new URL(`file://${corePath}`).href;
    const mod = await import(coreUrl);
    const constRes = checkCoreConstants(mod.CONSTANTS);
    if (!constRes.ok) {
      for (const e of constRes.errors) {
        errors.push(`[constants] ${e}`);
      }
    }
  }

  // 3) Fallback rate check (strictly fail-closed when metricsPath is provided)
  if (opts.metricsPath !== null && opts.metricsPath !== undefined) {
    if (!fs.existsSync(opts.metricsPath)) {
      errors.push(`[fallbackRate] Metrics file not found: ${opts.metricsPath}`);
    } else {
      let parsed;
      try {
        parsed = JSON.parse(fs.readFileSync(opts.metricsPath, 'utf8'));
      } catch (err) {
        errors.push(`[fallbackRate] Failed to parse metrics JSON: ${err.message}`);
      }
      if (parsed !== undefined) {
        const rateRes = checkFallbackRate(parsed, maxFallbackRate);
        if (!rateRes.ok) {
          errors.push(`[fallbackRate] ${rateRes.error}`);
        }
      }
    }
  } else if (opts.metrics !== undefined) {
    const rateRes = checkFallbackRate(opts.metrics, maxFallbackRate);
    if (!rateRes.ok) {
      errors.push(`[fallbackRate] ${rateRes.error}`);
    }
  }

  return { ok: errors.length === 0, errors };
}

if (process.argv[1] && path.resolve(process.argv[1]) === __filename) {
  const opts = parseArgs(process.argv.slice(2));
  const result = await runContractGate(opts);
  if (!result.ok) {
    console.error('CI CONTRACT GATE FAILED:');
    for (const err of result.errors) {
      console.error(`  - ${err}`);
    }
    process.exit(1);
  }
  console.log('CI CONTRACT GATE PASSED.');
}
