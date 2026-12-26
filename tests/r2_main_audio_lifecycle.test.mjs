import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

import { SUPPORTED_AUDIO_EVENT_TYPES } from '../src/audio.js';

const mainSrc = fs.readFileSync(new URL('../src/main.js', import.meta.url), 'utf8');

test('Wave 3 contract: r1-1 DPR 封顶 Math.min(1.5, window.devicePixelRatio || 1) 完整保留不回退', () => {
  assert.ok(
    mainSrc.includes('const dpr = Math.min(1.5, window.devicePixelRatio || 1);'),
    'src/main.js 必须保留 dpr = Math.min(1.5, window.devicePixelRatio || 1)'
  );
});

test('Wave 3 contract: visibilitychange / blur / focus / pagehide 全部正确接入 audio 生命周期', () => {
  assert.match(mainSrc, /addEventListener\(\s*['"]visibilitychange['"]/);
  assert.match(mainSrc, /document\.hidden/);
  assert.match(mainSrc, /addEventListener\(\s*['"]blur['"]/);
  assert.match(mainSrc, /addEventListener\(\s*['"]focus['"]/);
  assert.match(mainSrc, /addEventListener\(\s*['"]pagehide['"]/);

  assert.match(mainSrc, /audio\.suspendForBackground\(/);
  assert.match(mainSrc, /audio\.resumeFromBackground\(/);
  assert.match(mainSrc, /audio\.dispose\(/);

  // 确认 pagehide 中同时调用了 suspendForBackground 和 dispose
  const pagehideBlock = mainSrc.slice(mainSrc.indexOf("'pagehide'"));
  assert.match(pagehideBlock, /audio\.suspendForBackground\(\)/);
  assert.match(pagehideBlock, /audio\.dispose\(\)/);

  // 确认回到前台时检查 state.mode !== 'PAUSED'
  assert.match(mainSrc, /state\.mode\s*!==\s*['"]PAUSED['"]/);
});

test('Wave 3 contract: 暂停 / 恢复 / 结算 / 蓄力棘轮升档全部接线至 audio', () => {
  assert.match(mainSrc, /audio\.setPaused\(true\)/);
  assert.match(mainSrc, /audio\.setPaused\(false\)/);
  assert.match(mainSrc, /type:\s*['"]RATCHET_TICK['"]/);
  assert.match(mainSrc, /type:\s*['"]SETTLEMENT['"]/);

  for (const evType of ['PAUSE', 'RESUME', 'SETTLEMENT', 'RATCHET_TICK']) {
    assert.ok(SUPPORTED_AUDIO_EVENT_TYPES.includes(evType), `audio.js 必须支持 ${evType}`);
  }
});

test('Wave 3 contract: src/main.js 语法合法（无意外括号/语法破坏）', () => {
  // 通过简单行级检查确保新增块闭合完整
  const idx = mainSrc.indexOf('// Wave 3 (R2-BGM-06)');
  assert.ok(idx > 0, '应存在 Wave 3 生命周期接线注释块');
  const tail = mainSrc.slice(idx);
  const opens = (tail.match(/\{/g) || []).length;
  const closes = (tail.match(/\}/g) || []).length;
  assert.equal(opens, closes, 'Wave 3 新增代码块花括号必须成对闭合');
});
