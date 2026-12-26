#!/usr/bin/env node
/**
 * M31-1D-06: CI Contract Gate (Fail-Closed)
 *
 * Enforces reviewer B constraints:
 * 1. NEVER silently swallow fallbackRate (no `|| 0`, fail closed on missing/NaN/Infinity/negative/over-threshold).
 * 2. Scan src/ hot-path files (excluding src/render/postcard.js) for real non-zero ctx.shadowBlur assignments.
 * 3. Verify src/core.js BAL-01..06 guard constants stay within safe bounds.
 * 4. R14-T02: Scan assets/santa_kitty_chibi_svg/parts/*.svg with 5 deterministic hard rules.
 * 5. R3-T02: Scan src/render/ (excluding src/render/postcard.js) to ban globalCompositeOperation = 'soft-light'.
 * 6. R3-T02: Lock src/main.js devicePixelRatio cap to <= 1.5 (fail-closed).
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

const EXCLUDED_COMPOSITE_MODE_FILES = new Set([
  path.normalize('src/render/postcard.js'),
]);

const DEFAULT_MAX_FALLBACK_RATE = 0.05;
const DEFAULT_MAX_DPR_CAP = 1.5;

const SVG_PARTS_REL_DIR = path.join('assets', 'santa_kitty_chibi_svg', 'parts');
const SVG_EXPECTED_COUNT = 19;
const SVG_MAX_FILE_BYTES = 4096;
const SVG_MAX_TOTAL_BYTES = 32768;
const SVG_ALLOWED_TAGS = new Set([
  'svg',
  'defs',
  'g',
  'path',
  'circle',
  'ellipse',
  'line',
  'polygon',
  'linearGradient',
  'radialGradient',
  'stop',
]);
const SVG_ALLOWED_NS_URLS = new Set([
  'http://www.w3.org/2000/svg',
  'http://www.w3.org/1999/xlink',
]);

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
 * R3-T02: Scan src/render/ hot-path files (excluding src/render/postcard.js) for banned
 * globalCompositeOperation = 'soft-light' assignments.
 * @param {string} rootDir
 * @returns {{ ok: boolean, violations: Array<{ file: string, line: number, text: string }> }}
 */
export function scanCompositeModes(rootDir = DEFAULT_ROOT) {
  const renderDir = path.join(rootDir, 'src', 'render');
  const files = collectJsFiles(renderDir);
  const violations = [];
  const softLightPattern = /\bglobalCompositeOperation\s*=\s*(['"`])soft-light\1/;

  for (const file of files) {
    const rel = path.normalize(path.relative(rootDir, file));
    if (EXCLUDED_COMPOSITE_MODE_FILES.has(rel)) continue;

    const raw = fs.readFileSync(file, 'utf8');
    const clean = stripComments(raw);
    const lines = clean.split('\n');
    const rawLines = raw.split('\n');

    for (let i = 0; i < lines.length; i++) {
      if (softLightPattern.test(lines[i])) {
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
 * R3-T02: Verify src/main.js caps devicePixelRatio at <= 1.5 (fail-closed).
 * @param {string} rootDir
 * @param {number} [maxCap=1.5]
 * @returns {{ ok: boolean, violations: Array<{ file: string, line: number, text: string }>, caps: number[] }}
 */
export function scanDprCap(rootDir = DEFAULT_ROOT, maxCap = DEFAULT_MAX_DPR_CAP) {
  const rel = path.normalize(path.join('src', 'main.js'));
  const mainPath = path.join(rootDir, rel);
  const violations = [];
  const caps = [];

  if (!fs.existsSync(mainPath)) {
    violations.push({
      file: rel,
      line: 0,
      text: `Missing ${rel} (fail-closed: cannot verify DPR cap)`,
    });
    return { ok: false, violations, caps };
  }

  const raw = fs.readFileSync(mainPath, 'utf8');
  const clean = stripComments(raw);
  const lines = clean.split('\n');
  const rawLines = raw.split('\n');

  const dprMinFirst = /Math\.min\(\s*([0-9]*\.?[0-9]+)\s*,\s*[^)]*\bdevicePixelRatio\b/;
  const dprMinSecond = /Math\.min\(\s*[^,)]*\bdevicePixelRatio\b[^,)]*,\s*([0-9]*\.?[0-9]+)\s*\)/;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];
    if (!line.includes('devicePixelRatio')) continue;
    const m = dprMinFirst.exec(line) || dprMinSecond.exec(line);
    if (!m) {
      violations.push({
        file: rel,
        line: i + 1,
        text: `Uncapped or unrecognized devicePixelRatio usage: ${rawLines[i].trim()}`,
      });
      continue;
    }
    const cap = Number(m[1]);
    caps.push(cap);
    if (!Number.isFinite(cap) || cap <= 0 || cap > maxCap) {
      violations.push({
        file: rel,
        line: i + 1,
        text: `DPR cap ${m[1]} exceeds allowed maximum ${maxCap}: ${rawLines[i].trim()}`,
      });
    }
  }

  if (caps.length === 0 && violations.length === 0) {
    violations.push({
      file: rel,
      line: 0,
      text: 'No Math.min(..., devicePixelRatio) cap found in src/main.js (fail-closed)',
    });
  }

  return { ok: violations.length === 0, violations, caps };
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

/**
 * R14-T02: Scan assets/santa_kitty_chibi_svg/parts/*.svg (excluding legacy_512/).
 * Enforces 5 deterministic fail-closed hard rules:
 * 1. Exactly 19 SVG files.
 * 2. Each file <= 4,096 B and total <= 32,768 B.
 * 3. Root <svg> declares viewBox="0 0 256 256", width="256", height="256".
 * 4. 11-tag whitelist + no event handlers, style=, javascript:, data:, or non-W3C external URLs
 *    (XML comments stripped before scanning).
 * 5. Global id uniqueness across all parts + no dangling url(#...) references.
 *
 * @param {string} rootDir
 * @returns {{ ok: boolean, violations: string[], stats: { count: number, totalBytes: number, idCount: number, duplicateIdCount: number, danglingRefCount: number } }}
 */
export function scanSvgParts(rootDir = DEFAULT_ROOT) {
  const partsDir = path.join(rootDir, SVG_PARTS_REL_DIR);
  const violations = [];
  const stats = {
    count: 0,
    totalBytes: 0,
    idCount: 0,
    duplicateIdCount: 0,
    danglingRefCount: 0,
  };

  if (!fs.existsSync(partsDir) || !fs.statSync(partsDir).isDirectory()) {
    violations.push(`Missing SVG parts directory: ${SVG_PARTS_REL_DIR}`);
    return { ok: false, violations, stats };
  }

  const entries = fs.readdirSync(partsDir, { withFileTypes: true });
  const svgFiles = entries
    .filter((entry) => entry.isFile() && entry.name.toLowerCase().endsWith('.svg'))
    .map((entry) => entry.name)
    .sort();

  stats.count = svgFiles.length;

  // Rule 1: Exact file count
  if (svgFiles.length !== SVG_EXPECTED_COUNT) {
    violations.push(`Expected exactly ${SVG_EXPECTED_COUNT} SVG part files, found ${svgFiles.length}`);
  }

  const seenIds = new Map();
  const duplicateIds = new Set();
  const refs = [];

  const tagPattern = /<\s*([a-zA-Z][a-zA-Z0-9:_-]*)\b/g;
  const rootSvgPattern = /<svg\b([^>]*)>/i;
  const attrEventPattern = /\bon[a-z]+\s*=/i;
  const attrStylePattern = /\bstyle\s*=/i;
  const jsUriPattern = /\bjavascript\s*:/i;
  const dataUriPattern = /\bdata\s*:/i;
  const urlLiteralPattern = /\bhttps?:\/\/[^\s"'<>)]+/gi;
  const idAttrPattern = /\bid\s*=\s*(?:"([^"]+)"|'([^']+)')/g;
  const urlRefPattern = /url\(\s*#([^)\s]+)\s*\)/g;
  const hrefRefPattern = /\b(?:xlink:)?href\s*=\s*(?:"#([^"]+)"|'#([^']+)')/g;

  for (const name of svgFiles) {
    const fullPath = path.join(partsDir, name);
    const buf = fs.readFileSync(fullPath);
    const size = buf.length;
    stats.totalBytes += size;

    // Rule 2a: Per-file size limit
    if (size > SVG_MAX_FILE_BYTES) {
      violations.push(`${name}: file size ${size} B exceeds ${SVG_MAX_FILE_BYTES} B`);
    }

    const raw = buf.toString('utf8');
    // Strip XML comments before all rule checks (avoids false positives in comments)
    const stripped = raw.replace(/<!--[\s\S]*?-->/g, '');

    // Rule 3: Root <svg> dimensions & viewBox
    const rootMatch = rootSvgPattern.exec(stripped);
    if (!rootMatch) {
      violations.push(`${name}: missing root <svg> element`);
    } else {
      const attrs = rootMatch[1];
      const hasViewBox = /\bviewBox\s*=\s*(?:"0 0 256 256"|'0 0 256 256')/.test(attrs);
      const hasWidth = /\bwidth\s*=\s*(?:"256"|'256')/.test(attrs);
      const hasHeight = /\bheight\s*=\s*(?:"256"|'256')/.test(attrs);
      if (!hasViewBox || !hasWidth || !hasHeight) {
        violations.push(`${name}: root <svg> must have viewBox="0 0 256 256" width="256" height="256"`);
      }
    }

    // Rule 4a: 11-tag whitelist
    tagPattern.lastIndex = 0;
    let tagMatch;
    const badTags = new Set();
    while ((tagMatch = tagPattern.exec(stripped)) !== null) {
      const tag = tagMatch[1];
      if (!SVG_ALLOWED_TAGS.has(tag)) {
        badTags.add(tag);
      }
    }
    for (const tag of badTags) {
      violations.push(`${name}: disallowed tag <${tag}>`);
    }

    // Rule 4b: Forbidden attributes & URI schemes
    if (attrEventPattern.test(stripped)) {
      violations.push(`${name}: contains forbidden event handler attribute (on*=)`);
    }
    if (attrStylePattern.test(stripped)) {
      violations.push(`${name}: contains forbidden inline style= attribute`);
    }
    if (jsUriPattern.test(stripped)) {
      violations.push(`${name}: contains forbidden javascript: URI`);
    }
    if (dataUriPattern.test(stripped)) {
      violations.push(`${name}: contains forbidden data: URI`);
    }

    // Rule 4c: No non-W3C external URLs
    urlLiteralPattern.lastIndex = 0;
    let urlMatch;
    while ((urlMatch = urlLiteralPattern.exec(stripped)) !== null) {
      const url = urlMatch[0];
      if (!SVG_ALLOWED_NS_URLS.has(url)) {
        violations.push(`${name}: contains disallowed external URL "${url}"`);
      }
    }

    // Rule 5a: Collect IDs
    idAttrPattern.lastIndex = 0;
    let idMatch;
    while ((idMatch = idAttrPattern.exec(stripped)) !== null) {
      const id = idMatch[1] ?? idMatch[2];
      stats.idCount += 1;
      if (seenIds.has(id)) {
        duplicateIds.add(id);
        violations.push(`${name}: duplicate id="${id}" (already defined in ${seenIds.get(id)})`);
      } else {
        seenIds.set(id, name);
      }
    }

    // Rule 5b: Collect url(#...) and href="#..." references
    urlRefPattern.lastIndex = 0;
    let refMatch;
    while ((refMatch = urlRefPattern.exec(stripped)) !== null) {
      refs.push({ file: name, kind: 'url', target: refMatch[1] });
    }
    hrefRefPattern.lastIndex = 0;
    while ((refMatch = hrefRefPattern.exec(stripped)) !== null) {
      refs.push({ file: name, kind: 'href', target: refMatch[1] ?? refMatch[2] });
    }
  }

  // Rule 2b: Total size limit
  if (stats.totalBytes > SVG_MAX_TOTAL_BYTES) {
    violations.push(`Total SVG parts size ${stats.totalBytes} B exceeds ${SVG_MAX_TOTAL_BYTES} B`);
  }

  // Rule 5c: Dangling reference check
  stats.duplicateIdCount = duplicateIds.size;
  for (const ref of refs) {
    if (!seenIds.has(ref.target)) {
      stats.danglingRefCount += 1;
      violations.push(`${ref.file}: dangling ${ref.kind} reference "#${ref.target}"`);
    }
  }

  return { ok: violations.length === 0, violations, stats };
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

  // 4) R14-T02: SVG parts contract check (5 deterministic hard rules)
  const svgRes = scanSvgParts(rootDir);
  if (!svgRes.ok) {
    for (const v of svgRes.violations) {
      errors.push(`[svgParts] ${v}`);
    }
  }

  // 5) R3-T02: Hot-path composite mode check (ban 'soft-light' in src/render/ excluding postcard.js)
  const compRes = scanCompositeModes(rootDir);
  if (!compRes.ok) {
    for (const v of compRes.violations) {
      errors.push(`[compositeMode] ${v.file}:${v.line} -> ${v.text}`);
    }
  }

  // 6) R3-T02: src/main.js DPR cap check (<= 1.5, fail-closed)
  const dprRes = scanDprCap(rootDir);
  if (!dprRes.ok) {
    for (const v of dprRes.violations) {
      errors.push(`[dprCap] ${v.file}:${v.line} -> ${v.text}`);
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
