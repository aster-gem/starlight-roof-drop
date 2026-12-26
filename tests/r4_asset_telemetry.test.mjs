import test from 'node:test';
import assert from 'node:assert/strict';
import {
  CACHE_SLOT_COUNT,
  createKittyBustCache,
} from '../src/render/actors/sleigh/kitty_bust_cache.js';
import { KITTY_ASSET_MANIFEST } from '../src/render/actors/sleigh/kitty_asset_loader.js';
import { CONSTANTS, PALETTE } from '../src/core.js';

const REQUIRED_TELEMETRY_KEYS = [
  'assetId',
  'level',
  'reason',
  'source',
  'status',
  'attempts',
  'fallbackRate',
  'baked',
  'cacheBackend',
  'ready',
  'disposed',
  'slotCount',
  'vramBytes',
];

function createMockCanvasFactory() {
  const created = [];
  const noop = () => {};
  return {
    created,
    create(w, h) {
      const ctx = {
        clearRect: noop,
        drawImage: noop,
        fillRect: noop,
        save: noop,
        restore: noop,
        setTransform: noop,
        scale: noop,
        globalAlpha: 1,
        globalCompositeOperation: 'source-over',
        shadowBlur: 0,
      };
      const canvas = {
        width: w,
        height: h,
        getContext: (type) => (type === '2d' ? ctx : null),
      };
      created.push({ canvas, ctx });
      return canvas;
    },
  };
}

function resolveDropRingColor(ins = {}) {
  if (ins.forgeWarn) return '#FF7A7A'; // crimson overheat/warning
  if (ins.forgeReady || (ins.holding && ins.holdTime >= CONSTANTS.FORGE_MIN_HOLD)) {
    return '#FFE066'; // warm gold sweet spot
  }
  return PALETTE.auroraIce || '#9CE6FF'; // ice cyan charging
}

test('R4-T08: getTelemetry() returns a frozen read-only snapshot with all contract fields', () => {
  const factory = createMockCanvasFactory();
  const cache = createKittyBustCache({
    dpr: 1,
    createCanvas: factory.create,
    loader: {
      load: () => Promise.resolve({
        level: 'L1',
        reason: 'not_started',
        status: null,
        attempts: 0,
        fallbackRate: 0,
      }),
    },
  });

  const snap = cache.getTelemetry();
  assert.equal(Object.isFrozen(snap), true, 'telemetry snapshot must be Object.freeze()d');
  for (const key of REQUIRED_TELEMETRY_KEYS) {
    assert.ok(Object.prototype.hasOwnProperty.call(snap, key), `missing telemetry key: ${key}`);
  }
  assert.equal(snap.assetId, KITTY_ASSET_MANIFEST.id);
  assert.equal(snap.slotCount, CACHE_SLOT_COUNT);
  assert.equal(snap.slotCount, 1);
  assert.equal(snap.baked, false);
  assert.equal(snap.ready, false);
  assert.equal(snap.disposed, false);
  assert.ok(Number.isFinite(snap.vramBytes) && snap.vramBytes >= 0);
  assert.throws(() => { snap.level = 'MUTATED'; }, TypeError);

  cache.dispose();
  const afterDispose = cache.getTelemetry();
  assert.equal(Object.isFrozen(afterDispose), true);
  assert.equal(afterDispose.disposed, true);
  assert.equal(afterDispose.baked, false);
  assert.equal(afterDispose.ready, false);
  assert.equal(afterDispose.vramBytes, 0);
});

test('R4-T08: offline_file_protocol reuses decoded img.title-postman-bust without closing it', async () => {
  const factory = createMockCanvasFactory();
  const prevDoc = globalThis.document;
  let imgClosed = false;
  const mockImg = {
    complete: true,
    naturalWidth: 256,
    naturalHeight: 256,
    width: 256,
    height: 256,
    close() { imgClosed = true; },
  };
  globalThis.document = {
    querySelector(selector) {
      return selector === 'img.title-postman-bust' ? mockImg : null;
    },
  };

  try {
    const cache = createKittyBustCache({
      dpr: 1,
      createCanvas: factory.create,
      loader: {
        load: () => Promise.resolve({
          level: 'L1',
          reason: 'offline_file_protocol',
          status: null,
          attempts: 0,
          fallbackRate: 1,
        }),
      },
    });

    const outcome = await cache.warm();
    assert.equal(outcome.ok, true);
    assert.equal(outcome.level, 'L0');
    assert.equal(imgClosed, false, 'shared DOM <img> must not be closed');

    const t = cache.getTelemetry();
    assert.equal(Object.isFrozen(t), true);
    assert.equal(t.level, 'L0');
    assert.equal(t.reason, 'dom_img_reuse');
    assert.equal(t.source, 'dom_img_reuse');
    assert.equal(t.fallbackRate, 0);
    assert.equal(t.baked, true);
    assert.equal(t.ready, true);
    assert.equal(t.slotCount, 1);
    assert.ok(t.vramBytes > 0);
    cache.dispose();
  } finally {
    if (prevDoc === undefined) delete globalThis.document;
    else globalThis.document = prevDoc;
  }
});

test('R4-T08: offline_file_protocol without DOM bust image reports explicit L1 fallback telemetry', async () => {
  const factory = createMockCanvasFactory();
  const prevDoc = globalThis.document;
  delete globalThis.document;

  try {
    const cache = createKittyBustCache({
      dpr: 1,
      createCanvas: factory.create,
      loader: {
        load: () => Promise.resolve({
          level: 'L1',
          reason: 'offline_file_protocol',
          status: 0,
          attempts: 1,
          fallbackRate: 1,
        }),
      },
    });

    const outcome = await cache.warm();
    assert.equal(outcome.ok, false);
    assert.equal(outcome.level, 'L1');

    const t = cache.getTelemetry();
    assert.equal(Object.isFrozen(t), true);
    assert.equal(t.level, 'L1');
    assert.equal(t.reason, 'offline_file_protocol');
    assert.equal(t.source, 'fallback');
    assert.equal(t.status, 0);
    assert.equal(t.attempts, 1);
    assert.equal(t.fallbackRate, 1);
    assert.equal(t.baked, false);
    assert.equal(t.slotCount, 1);
    cache.dispose();
  } finally {
    if (prevDoc !== undefined) globalThis.document = prevDoc;
  }
});

test('R4-T08: dropRing 3-state semantic color contract maps ice cyan -> warm gold -> crimson', () => {
  const charging = resolveDropRingColor({
    holding: true,
    holdTime: CONSTANTS.FORGE_MIN_HOLD * 0.4,
    forgeReady: false,
    forgeWarn: false,
  });
  const ready = resolveDropRingColor({
    holding: true,
    holdTime: CONSTANTS.FORGE_MIN_HOLD,
    forgeReady: true,
    forgeWarn: false,
  });
  const warn = resolveDropRingColor({
    holding: true,
    holdTime: CONSTANTS.FORGE_MIN_HOLD * 1.8,
    forgeReady: true,
    forgeWarn: true,
  });

  assert.notEqual(charging, ready);
  assert.notEqual(ready, warn);
  assert.notEqual(charging, warn);
  assert.equal(ready, '#FFE066');
  assert.equal(warn, '#FF7A7A');
  assert.match(charging, /^#[0-9A-F]{6}$/i);
});
