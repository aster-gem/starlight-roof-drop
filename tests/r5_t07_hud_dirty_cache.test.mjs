import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const readRepoFile = (rel) => fs.readFileSync(path.join(ROOT, rel), 'utf8');

function extractUpdateHudBody(src) {
  const start = src.indexOf('function updateHud() {');
  assert.ok(start >= 0, 'updateHud() must exist');
  const end = src.indexOf('\nfunction readMoveInput()', start);
  assert.ok(end > start, 'could not locate end of updateHud()');
  return src.slice(start, end);
}

test('R5-T07: updateHud() dirty-caches hudScore, icon loops, wind arrow/bars, versus, daily pill, and weather badge', () => {
  const main = readRepoFile('src/main.js');
  const body = extractUpdateHudBody(main);

  // Cache declarations
  for (const v of [
    '_lastHudScoreText',
    '_lastHudLives',
    '_lastHudSparks',
    '_lastHudMissKey',
    '_lastWindArrowKey',
    '_lastWindBarsKey',
    '_lastFeverBarScale',
    '_lastFeverActive',
    '_lastVersusVisible',
    '_lastVsSelfScore',
    '_lastVsPeerScore',
    '_lastVsSelfLeads',
    '_lastVsPeerLeads',
    '_lastBridgeVisible',
    '_lastBridgeBarScale',
    '_lastDailyPillKey',
    '_lastWeatherVisible',
    '_lastWeatherId',
    '_lastWeatherBarScale',
  ]) {
    assert.ok(main.includes(`let ${v} =`), `missing cache var ${v}`);
    assert.ok(body.includes(v), `updateHud() must use ${v}`);
  }

  // Verify no direct .style.width writes remain inside updateHud()
  assert.equal(/\.style\.width\s*=/.test(body), false, 'updateHud() must use scaleX/--bar-scale instead of style.width');

  // Verify 0.5% quantizer (step 0.005 = 1/200) and scale-x class wiring
  assert.ok(/Math\.round\(clamp\(ratio,\s*0,\s*1\)\s*\*\s*200\)\s*\/\s*200/.test(main), 'quantizer must snap to 0.5% (1/200)');
  assert.ok(body.includes("hudFeverBar.classList.add('scale-x');"));
  assert.ok(body.includes("hudBridgeBar.classList.add('scale-x');"));
  assert.ok(body.includes("hudWeatherBar.classList.add('scale-x');"));
  assert.ok(body.includes("hudFeverBar.style.setProperty('--bar-scale', feverScaleStr);"));
  assert.ok(body.includes("hudBridgeBar.style.setProperty('--bar-scale', bridgeScaleStr);"));
  assert.ok(body.includes("hudWeatherBar.style.setProperty('--bar-scale', weatherScaleStr);"));
});

test('R5-T07: preserves R5-T04 pulses/haptics, R4-T06 dropRing cache, and asset telemetry hook', () => {
  const main = readRepoFile('src/main.js');
  const body = extractUpdateHudBody(main);

  // R5-T04 preserved
  assert.ok(body.includes('if (comboKey !== _lastHudComboKey)'));
  assert.ok(body.includes("hudCombo.classList.add('combo-pop');"));
  assert.ok(body.includes("dropBtn.classList.add('ring-ready');"));
  assert.ok(body.includes("dropBtn.classList.add('ring-warn');"));
  assert.ok(main.includes('if (!ratchetState.cooldownBlockedHold)'));
  assert.ok(main.includes('if (!_lastGameOverMode)'));

  // R4-T06 dropRing preserved
  assert.ok(body.includes('if (offsetStr !== _lastDropRingOffset)'));
  assert.ok(body.includes('if (strokeColor !== _lastDropRingStroke)'));

  // Telemetry hook preserved
  assert.ok(main.includes('getAssetTelemetry'), 'window.__starlight.getAssetTelemetry must remain intact');
});
