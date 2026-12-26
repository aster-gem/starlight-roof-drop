/**
 * tests/r4_t02_toy_dial_css.test.mjs — R4-T02 unit tests
 * Verifies desktop #toy-dial micro-capsule badges, 36x36 button + 42x42 hit area,
 * 8px gap, #btn-drop:active scale(0.94), 160ms transform-only toy-dial-pop,
 * portrait .toy-key hidden, prefers-reduced-motion guard, and zero forbidden props.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function stripCssComments(src) {
  return src.replace(/\/\*[\s\S]*?\*\//g, '');
}

function extractBlock(src, startMarker) {
  const idx = src.indexOf(startMarker);
  assert.ok(idx !== -1, `marker not found: ${startMarker}`);
  const open = src.indexOf('{', idx);
  assert.ok(open !== -1, `opening brace not found after ${startMarker}`);
  let depth = 0;
  for (let i = open; i < src.length; i++) {
    if (src[i] === '{') depth++;
    else if (src[i] === '}') {
      depth--;
      if (depth === 0) return src.slice(idx, i + 1);
    }
  }
  throw new Error(`unclosed block for ${startMarker}`);
}

const css = stripCssComments(fs.readFileSync(path.join(ROOT, 'style.css'), 'utf8'));

test('R4-T02: desktop #toy-dial uses 36x36 buttons, 42x42 transparent hit area, 8px gap, and pill .toy-key badges', () => {
  const desktop = extractBlock(css, '@media (min-width: 641px)');

  const dialBlock = extractBlock(desktop, '.toy-dial {');
  assert.ok(/gap\s*:\s*8px\s*;/.test(dialBlock), 'desktop .toy-dial gap must be 8px');

  const btnBlock = extractBlock(desktop, '.toy-btn {');
  assert.ok(/width\s*:\s*36px\s*;/.test(btnBlock), 'desktop .toy-btn width must be 36px');
  assert.ok(/height\s*:\s*36px\s*;/.test(btnBlock), 'desktop .toy-btn height must be 36px');

  const hitBlock = extractBlock(desktop, '.toy-btn::after {');
  assert.ok(/width\s*:\s*42px\s*;/.test(hitBlock), 'desktop .toy-btn::after width must be 42px');
  assert.ok(/height\s*:\s*42px\s*;/.test(hitBlock), 'desktop .toy-btn::after height must be 42px');
  assert.ok(/background\s*:\s*transparent\s*;/.test(hitBlock), 'hit-area pseudo-element must be transparent');

  const keyBlock = extractBlock(desktop, '.toy-key {');
  assert.ok(/right\s*:\s*-3px\s*;/.test(keyBlock), '.toy-key right must be -3px');
  assert.ok(/bottom\s*:\s*-2px\s*;/.test(keyBlock), '.toy-key bottom must be -2px');
  assert.ok(/border-radius\s*:\s*999px\s*;/.test(keyBlock), '.toy-key must be pill-shaped');
  assert.ok(/background\s*:\s*rgba\(/.test(keyBlock), '.toy-key must have deep background');
  assert.ok(/border\s*:\s*1px\s+solid\s+rgba\(/.test(keyBlock), '.toy-key must have thin gold border');

  const activeKeyBlock = extractBlock(desktop, '.toy-btn.active .toy-key {');
  assert.ok(/border-color\s*:\s*#FFE6A7/i.test(activeKeyBlock), 'active .toy-key must brighten border');
  assert.ok(/color\s*:\s*#FFF8E6/i.test(activeKeyBlock), 'active .toy-key must brighten color');
});

test('R4-T02: portrait @media (max-width: 640px) keeps .toy-key hidden', () => {
  let pos = 0;
  let foundHidden = false;
  while (pos < css.length) {
    const idx = css.indexOf('@media (max-width: 640px)', pos);
    if (idx === -1) break;
    const block = extractBlock(css.slice(idx), '@media (max-width: 640px)');
    if (block.includes('.toy-key {')) {
      const keyBlock = extractBlock(block, '.toy-key {');
      if (/display\s*:\s*none\s*;/.test(keyBlock)) foundHidden = true;
    }
    pos = idx + block.length;
  }
  assert.ok(foundHidden, 'portrait/mobile @media (max-width: 640px) must keep .toy-key display: none');
});

test('R4-T02: #btn-drop:active uses pure CSS scale(0.94)', () => {
  const match = css.match(/#btn-drop:active\s*\{[^}]*\}/);
  assert.ok(match, '#btn-drop:active rule must exist');
  assert.ok(/transform\s*:\s*scale\(0\.94\)/.test(match[0]), '#btn-drop:active must apply scale(0.94)');
});

test('R4-T02: toy-dial-pop is 160ms transform-only, guarded by prefers-reduced-motion, with zero forbidden props', () => {
  const kf = extractBlock(css, '@keyframes toy-dial-pop');
  assert.equal(/box-shadow/i.test(kf), false, 'toy-dial-pop must not animate box-shadow');
  assert.equal(/\b(width|height|top|left|opacity)\s*:/i.test(kf), false, 'toy-dial-pop must be pure transform');
  assert.ok(/transform\s*:\s*scale\(/.test(kf), 'toy-dial-pop must animate transform scale');

  const activeBlock = extractBlock(css, '.toy-btn.active {');
  assert.ok(/animation\s*:\s*toy-dial-pop\s+160ms\b/.test(activeBlock), '.toy-btn.active must trigger 160ms toy-dial-pop');

  const rm = extractBlock(css, '@media (prefers-reduced-motion: reduce)');
  assert.ok(rm.includes('.toy-btn.active'), 'prefers-reduced-motion must disable .toy-btn.active animation');
  assert.ok(/animation\s*:\s*none\s*;/.test(rm), 'prefers-reduced-motion must set animation: none');

  assert.equal(/backdrop-filter\s*:/i.test(css), false, 'zero backdrop-filter allowed');
  assert.equal(/transition\s*:[^;]*\bwidth\b/i.test(css), false, 'zero transition: width allowed');
});
