import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { HAPTIC_PATTERNS, createHaptics } from '../src/haptics.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readRepoFile = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');
const stripCssComments = (css) => css.replace(/\/\*[\s\S]*?\*\//g, '');

test('R5-T04 haptics.js: exposes PERFECT_DROP=14 and respects mute gating', () => {
  assert.equal(HAPTIC_PATTERNS.PERFECT_DROP, 14);

  const calls = [];
  let muted = false;
  const nav = {
    userActivation: { hasBeenActive: true },
    vibrate(pattern) {
      calls.push(pattern);
      return true;
    },
  };
  const haptics = createHaptics({ isMuted: () => muted, getNavigator: () => nav });

  haptics.handleEvents([{ type: 'PERFECT_DROP' }]);
  assert.deepEqual(calls, [14]);

  muted = true;
  haptics.handleEvents([{ type: 'PERFECT_DROP' }]);
  assert.deepEqual(calls, [14], 'muted PERFECT_DROP must not vibrate');
});

test('R5-T04 main.js: wires ratchetTick haptics, toy-dial deduped tap, drop ring classes, combo dirty cache, and GAME_OVER settle', () => {
  const main = readRepoFile('src/main.js');

  // ratchetTick haptic with cooldownBlockedHold guard
  assert.ok(
    /if\s*\(\s*!ratchetState\.cooldownBlockedHold\s*\)\s*\{\s*haptics\.vibrate\(\s*ratchetStep\.overcharged\s*\|\|\s*ratchetStep\.forgeWarn\s*\?\s*\[\s*8,\s*18,\s*8\s*\]\s*:\s*10\s*\);/.test(main),
    'ratchetTick must vibrate 10ms in sweet zone and [8, 18, 8] when overcharged/forgeWarn with cooldownBlockedHold guard'
  );

  // toy-dial vibrates 8ms only when nextIdx !== prevIdx
  const toyTapMatches = main.match(/if\s*\(\s*state\.toyWheelIndex\s*!==\s*prevIdx\s*\)\s*haptics\.vibrate\(\s*8\s*\);/g) || [];
  assert.equal(toyTapMatches.length, 3, 'toy-dial click, Shift/Tab, and 1-4 paths must guard 8ms tap on index change');

  // _lastDropRingStroke toggles .ring-ready / .ring-warn
  assert.ok(main.includes("dropBtn.classList.remove('ring-ready', 'ring-warn');"));
  assert.ok(main.includes("dropBtn.classList.add('ring-warn');"));
  assert.ok(main.includes("dropBtn.classList.add('ring-ready');"));

  // #hud-combo dirty cache & combo-pop
  assert.ok(main.includes('let _lastHudComboKey ='));
  assert.ok(main.includes('let _lastHudComboTier ='));
  assert.ok(main.includes('if (comboKey !== _lastHudComboKey)'));
  assert.ok(main.includes("hudCombo.classList.add('combo-pop');"));

  // First GAME_OVER entry writes true values immediately and triggers settle-pop
  assert.ok(main.includes('let _lastGameOverMode = false;'));
  assert.ok(main.includes('if (!_lastGameOverMode)'));
  assert.ok(main.includes("goScore.classList.add('settle-pop');"));
  assert.ok(main.includes("goBest.classList.add('settle-pop');"));
  assert.ok(main.includes('goScore.textContent = String(state.score);'));
  assert.ok(main.includes('goBest.textContent = String(state.bestScore);'));
});

test('R5-T04 style.css: pure transform/opacity keyframes, 160ms/260ms timing, reduced-motion coverage, zero forbidden props', () => {
  const css = stripCssComments(readRepoFile('style.css'));

  assert.equal(/backdrop-filter\s*:/i.test(css), false, 'zero backdrop-filter');
  assert.equal(/transition\s*:[^;]*\bwidth\b/i.test(css), false, 'zero width transition');

  // Extract the three new R5-T04 keyframes and verify zero box-shadow animation
  for (const name of ['r5DropRingReadyPop', 'r5DropRingWarnPop', 'r5GoSettlePop']) {
    const m = css.match(new RegExp(`@keyframes\\s+${name}\\s*\\{([\\s\\S]*?)\\n\\}`));
    assert.ok(m, `missing @keyframes ${name}`);
    assert.equal(/box-shadow/i.test(m[1]), false, `${name} must not animate box-shadow`);
    assert.ok(/transform\s*:/i.test(m[1]), `${name} must animate transform`);
  }

  assert.ok(/\.drop-btn\.ring-ready\s*\{[^}]*160ms/i.test(css));
  assert.ok(/\.drop-btn\.ring-warn\s*\{[^}]*160ms/i.test(css));
  assert.ok(/#hud-combo\.combo-pop\s*\{[^}]*160ms/i.test(css));
  assert.ok(/#go-score\.settle-pop,\s*#go-best\.settle-pop\s*\{[^}]*260ms/i.test(css));

  const rmMatch = css.match(/@media\s*\(\s*prefers-reduced-motion\s*:\s*reduce\s*\)\s*\{([\s\S]*?\n\})/);
  assert.ok(rmMatch, 'missing prefers-reduced-motion block');
  for (const sel of ['.drop-btn.ring-ready', '.drop-btn.ring-warn', '#go-score.settle-pop', '#go-best.settle-pop', '#hud-combo.combo-pop']) {
    assert.ok(rmMatch[1].includes(sel), `${sel} must be disabled in prefers-reduced-motion`);
  }
});
