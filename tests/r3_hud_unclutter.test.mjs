/**
 * tests/r3_hud_unclutter.test.mjs — R3-T03 unit tests
 * Verifies: frameless #hud-score, compact two-row .hud-center,
 * deduplicated 18x18 SVGs for #toy-dial / #btn-emote-toggle / #btn-nova,
 * spark-pip (diamond) vs miss-pip (circle), .room-widget避让,
 * and r2 pure transform/opacity + prefers-reduced-motion preservation.
 */
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT = path.resolve(__dirname, '..');

function readRepoFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), 'utf8');
}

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

test('R3-T03: #hud-score is frameless with dual-layer text-shadow and zero backdrop-filter', () => {
  const css = stripCssComments(readRepoFile('style.css'));
  assert.equal(/backdrop-filter\s*:/i.test(css), false, 'must contain zero backdrop-filter');

  const p2Score = extractBlock(css, '#hud-score {\n  font-family: Georgia');
  assert.ok(/background\s*:\s*transparent\s*;/.test(p2Score), '#hud-score must be transparent');
  assert.ok(/border\s*:\s*none\s*;/.test(p2Score), '#hud-score must have no border');
  assert.ok(/border-radius\s*:\s*0\s*;/.test(p2Score), '#hud-score must have border-radius: 0');
  assert.equal(/dashed/.test(p2Score), false, '#hud-score must not have dashed border');

  const shadowMatch = p2Score.match(/text-shadow\s*:\s*([^;]+);/);
  assert.ok(shadowMatch, '#hud-score must define text-shadow');
  const shadowLayers = shadowMatch[1].split(/\),\s*/);
  assert.ok(shadowLayers.length >= 2, '#hud-score must use >= 2 text-shadow layers');
});

test('R3-T03: top-center HUD is compacted to inline score+combo row and 4px fever bar', () => {
  const html = readRepoFile('index.html');
  const css = stripCssComments(readRepoFile('style.css'));

  assert.ok(
    /<div class="hud-score-row">[\s\S]*?<div id="hud-score">[\s\S]*?<div id="hud-combo"/.test(html),
    '#hud-score and #hud-combo must share .hud-score-row'
  );

  const scoreRowBlock = extractBlock(css, '.hud-score-row {');
  assert.ok(/flex-direction\s*:\s*row\s*;/.test(scoreRowBlock), '.hud-score-row must be horizontal');

  const feverP2 = extractBlock(css, '.fever-track {\n  position: relative;\n  width: 108px;');
  assert.ok(/height\s*:\s*4px\s*;/.test(feverP2), 'desktop .fever-track must be 4px tall');

  const portraitR2 = extractBlock(css, '@media (max-width: 600px) and (orientation: portrait)');
  assert.equal(
    /margin-bottom\s*:\s*12px/.test(portraitR2),
    false,
    'portrait R2 block must not stack double margin-bottom: 12px'
  );
});

test('R3-T03: #toy-dial, #btn-emote-toggle, #btn-nova use deduplicated 18x18 SVGs', () => {
  const html = readRepoFile('index.html');

  const toyDialMatch = html.match(/<div id="toy-dial"[\s\S]*?<\/div>/);
  assert.ok(toyDialMatch, '#toy-dial must exist');
  const toyDial = toyDialMatch[0];

  const expectedLabels = [
    ['0', 'Standard Hammer'],
    ['1', 'Candy Bounce'],
    ['2', 'Parachute'],
    ['3', 'Snowball'],
  ];
  for (const [idx, label] of expectedLabels) {
    assert.ok(toyDial.includes(`data-toy="${idx}"`), `missing data-toy="${idx}"`);
    assert.ok(toyDial.includes(`aria-label="${label}"`), `missing aria-label="${label}"`);
  }
  const toySvgs = toyDial.match(/<svg[^>]*width="18"[^>]*height="18"[^>]*viewBox="0 0 18 18"[\s\S]*?<\/svg>/g) || [];
  assert.equal(toySvgs.length, 4, '#toy-dial must contain 4 18x18 SVGs');
  assert.equal(new Set(toySvgs).size, 4, '#toy-dial SVGs must be distinct');
  for (const badGlyph of ['◆', '↺', '☂', '❄']) {
    assert.equal(toyDial.includes(badGlyph), false, `#toy-dial must not contain glyph ${badGlyph}`);
  }

  const emoteToggleMatch = html.match(/<button id="btn-emote-toggle"[\s\S]*?<\/button>/);
  assert.ok(emoteToggleMatch, '#btn-emote-toggle must exist');
  assert.equal(emoteToggleMatch[0].includes('✦'), false, '#btn-emote-toggle must not reuse ✦');
  assert.ok(/<svg[^>]*width="18"[^>]*height="18"/.test(emoteToggleMatch[0]), '#btn-emote-toggle must use 18x18 SVG');

  const novaMatch = html.match(/<button id="btn-nova"[\s\S]*?<\/button>/);
  assert.ok(novaMatch, '#btn-nova must exist');
  assert.equal(novaMatch[0].includes('✦'), false, '#btn-nova must not reuse ✦');
  assert.ok(/<svg[^>]*width="18"[^>]*height="18"/.test(novaMatch[0]), '#btn-nova must use 18x18 SVG');

  const emoteBarMatch = html.match(/<div id="emote-bar"[\s\S]*?<\/div>/);
  assert.ok(emoteBarMatch, '#emote-bar must exist');
  const sparkMatches = emoteBarMatch[0].match(/✦/g) || [];
  assert.equal(sparkMatches.length, 1, 'only SPARK emote button may use ✦');
});

test('R3-T03: spark-pip is 8px diamond, miss-pip is 7px circle, .room-widget avoids #btn-pause', () => {
  const css = stripCssComments(readRepoFile('style.css'));

  const sparkBlock = extractBlock(css, '.spark-pip {\n  width: 8px;');
  assert.ok(/transform\s*:\s*rotate\(45deg\)/.test(sparkBlock), '.spark-pip must be rotated diamond');
  assert.ok(/border-radius\s*:\s*1px/.test(sparkBlock), '.spark-pip must use crisp diamond radius');

  const missBlock = extractBlock(css, '.miss-pip {\n  width: 7px;');
  assert.ok(/border-radius\s*:\s*50%/.test(missBlock), '.miss-pip must stay circular');

  const roomBlock = extractBlock(css, '.room-widget {');
  assert.ok(
    /top\s*:\s*calc\(/.test(roomBlock) && roomBlock.includes('44px'),
    '.room-widget must offset below .hud-right/#btn-pause'
  );
});

test('R3-T03: preserves r2 pure transform/opacity and prefers-reduced-motion rules', () => {
  const css = stripCssComments(readRepoFile('style.css'));
  assert.equal(/transition\s*:[^;]*\bwidth\b/i.test(css), false, 'must not transition layout width');
  assert.ok(/transform\s*:\s*scaleX\(/.test(css), 'must keep scaleX transform progress bars');
  const rmBlock = extractBlock(css, '@media (prefers-reduced-motion: reduce)');
  assert.ok(rmBlock.includes('#hud-score.pulse'), 'reduced-motion must guard #hud-score.pulse');
  assert.ok(rmBlock.includes('#hud-combo.fever'), 'reduced-motion must guard #hud-combo.fever');
  assert.ok(rmBlock.includes('.room-widget'), 'reduced-motion must guard .room-widget');
});
