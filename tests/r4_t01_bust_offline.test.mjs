import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  createKittyBustCache,
  CACHE_SLOT_COUNT,
  BUST_CACHE_SIZE,
} from '../src/render/actors/sleigh/kitty_bust_cache.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '..');

function makeMockCtx(overrides = {}) {
  const drawImageCalls = [];
  const clearRectCalls = [];
  return {
    globalAlpha: 1,
    drawImage(...args) {
      drawImageCalls.push(args);
    },
    clearRect(...args) {
      clearRectCalls.push(args);
    },
    _calls: { drawImageCalls, clearRectCalls },
    ...overrides,
  };
}

function withMockDocument(mockDoc, fn) {
  const hadDocument = Object.prototype.hasOwnProperty.call(globalThis, 'document');
  const prevDocument = globalThis.document;
  globalThis.document = mockDoc;
  return Promise.resolve()
    .then(fn)
    .finally(() => {
      if (hadDocument) {
        globalThis.document = prevDocument;
      } else {
        delete globalThis.document;
      }
    });
}

test('R4-T01: offline_file_protocol reuses already-decoded img.title-postman-bust into single 128x128 slot', async () => {
  let closeCalled = false;
  const img = {
    complete: true,
    naturalWidth: 72,
    naturalHeight: 72,
    width: 72,
    height: 72,
    close() {
      closeCalled = true;
    },
  };

  await withMockDocument(
    {
      querySelector(selector) {
        return selector === 'img.title-postman-bust' ? img : null;
      },
    },
    async () => {
      const backingCtx = makeMockCtx();
      const cache = createKittyBustCache({
        dpr: 1,
        loader: {
          load: async () => ({
            level: 'L1',
            reason: 'offline_file_protocol',
            status: null,
            attempts: 0,
            fallbackRate: 1,
          }),
        },
        createCanvas: (w, h) => ({ width: w, height: h, getContext: () => backingCtx }),
      });

      const res = await cache.warm();
      assert.equal(res.ok, true);
      assert.equal(res.ready, true);
      assert.equal(res.level, 'L0');
      assert.equal(res.reason, 'dom_img_reuse');
      assert.equal(res.source, 'dom_img_reuse');
      assert.equal(res.fallbackRate, 0);
      assert.equal(closeCalled, false, 'shared DOM <img> must not be closed');
      assert.equal(backingCtx._calls.drawImageCalls.length, 1);

      const telemetry = cache.getTelemetry();
      assert.equal(Object.isFrozen(telemetry), true);
      assert.equal(telemetry.level, 'L0');
      assert.equal(telemetry.reason, 'dom_img_reuse');
      assert.equal(telemetry.source, 'dom_img_reuse');
      assert.equal(telemetry.status, null);
      assert.equal(telemetry.attempts, 0);
      assert.equal(telemetry.fallbackRate, 0);
      assert.equal(telemetry.baked, true);
      assert.equal(telemetry.ready, true);
      assert.equal(telemetry.disposed, false);
      assert.equal(telemetry.slotCount, CACHE_SLOT_COUNT);
      assert.equal(telemetry.slotCount, 1);
      assert.equal(telemetry.vramBytes, BUST_CACHE_SIZE * BUST_CACHE_SIZE * 4);
      assert.equal(telemetry.cacheBackend, 'custom');

      const targetCtx = makeMockCtx();
      assert.equal(cache.draw(targetCtx, -25, -28, 40, 40), true);
      assert.equal(targetCtx._calls.drawImageCalls.length, 1);
      cache.dispose();
    }
  );
});

test('R4-T01: offline_file_protocol waits for once load listener and bakes when ready', async () => {
  const listeners = { load: [], error: [] };
  const img = {
    complete: false,
    naturalWidth: 0,
    naturalHeight: 0,
    addEventListener(type, fn) {
      listeners[type].push(fn);
    },
    removeEventListener(type, fn) {
      listeners[type] = listeners[type].filter((f) => f !== fn);
    },
  };

  await withMockDocument(
    { querySelector: (sel) => (sel === 'img.title-postman-bust' ? img : null) },
    async () => {
      const backingCtx = makeMockCtx();
      const cache = createKittyBustCache({
        dpr: 1,
        loader: {
          load: async () => ({
            level: 'L1',
            reason: 'offline_file_protocol',
            status: null,
            attempts: 0,
            fallbackRate: 1,
          }),
        },
        createCanvas: (w, h) => ({ width: w, height: h, getContext: () => backingCtx }),
      });

      const warmPromise = cache.warm();
      await new Promise((r) => setTimeout(r, 0));
      assert.equal(listeners.load.length, 1);

      img.complete = true;
      img.naturalWidth = 72;
      img.naturalHeight = 72;
      for (const fn of [...listeners.load]) fn();

      const res = await warmPromise;
      assert.equal(res.ok, true);
      assert.equal(res.level, 'L0');
      assert.equal(res.source, 'dom_img_reuse');
      assert.equal(listeners.load.length, 0);
      assert.equal(listeners.error.length, 0);
      cache.dispose();
    }
  );
});

test('R4-T01: dispose while waiting on DOM img load cleans up listeners and never bakes', async () => {
  const listeners = { load: [], error: [] };
  const img = {
    complete: false,
    naturalWidth: 0,
    naturalHeight: 0,
    addEventListener(type, fn) {
      listeners[type].push(fn);
    },
    removeEventListener(type, fn) {
      listeners[type] = listeners[type].filter((f) => f !== fn);
    },
  };

  await withMockDocument(
    { querySelector: (sel) => (sel === 'img.title-postman-bust' ? img : null) },
    async () => {
      const backingCtx = makeMockCtx();
      const cache = createKittyBustCache({
        dpr: 1,
        loader: {
          load: async () => ({
            level: 'L1',
            reason: 'offline_file_protocol',
            status: null,
            attempts: 0,
            fallbackRate: 1,
          }),
        },
        createCanvas: (w, h) => ({ width: w, height: h, getContext: () => backingCtx }),
      });

      const warmPromise = cache.warm();
      await new Promise((r) => setTimeout(r, 0));
      cache.dispose();

      const res = await warmPromise;
      assert.equal(res.ok, false);
      assert.equal(res.level, 'disposed');
      assert.equal(backingCtx._calls.drawImageCalls.length, 0);
      assert.equal(listeners.load.length, 0);
      assert.equal(listeners.error.length, 0);
      assert.equal(cache.getTelemetry().disposed, true);
      assert.equal(cache.getTelemetry().baked, false);
    }
  );
});

test('R4-T01: offline_file_protocol safely falls back to L1 without DOM or on drawImage throw', async () => {
  // No document
  await withMockDocument(undefined, async () => {
    const cache = createKittyBustCache({
      dpr: 1,
      loader: {
        load: async () => ({
          level: 'L1',
          reason: 'offline_file_protocol',
          status: null,
          attempts: 0,
          fallbackRate: 1,
        }),
      },
    });
    const res = await cache.warm();
    assert.equal(res.ok, false);
    assert.equal(res.level, 'L1');
    assert.equal(res.reason, 'offline_file_protocol');
    const telemetry = cache.getTelemetry();
    assert.equal(telemetry.level, 'L1');
    assert.equal(telemetry.reason, 'offline_file_protocol');
    assert.equal(telemetry.fallbackRate, 1);
    assert.equal(telemetry.baked, false);
  });

  // drawImage throws during DOM reuse
  const img = { complete: true, naturalWidth: 72, naturalHeight: 72 };
  await withMockDocument(
    { querySelector: () => img },
    async () => {
      const badCtx = makeMockCtx({
        drawImage() {
          throw new Error('tainted canvas');
        },
      });
      const cache = createKittyBustCache({
        dpr: 1,
        loader: {
          load: async () => ({
            level: 'L1',
            reason: 'offline_file_protocol',
            status: null,
            attempts: 0,
            fallbackRate: 1,
          }),
        },
        createCanvas: (w, h) => ({ width: w, height: h, getContext: () => badCtx }),
      });
      const res = await cache.warm();
      assert.equal(res.ok, false);
      assert.equal(res.level, 'L1');
      assert.equal(cache.getTelemetry().baked, false);
      assert.equal(cache.getTelemetry().fallbackRate, 1);
      cache.dispose();
    }
  );
});

test('R4-T01: normal L0 loader populates read-only telemetry fields and obeys static guards', async () => {
  const backingCtx = makeMockCtx();
  const cache = createKittyBustCache({
    dpr: 1,
    loader: {
      load: async () => ({
        level: 'L0',
        image: { width: 128, height: 128 },
        status: 200,
        attempts: 1,
        reason: 'ok',
        fallbackRate: 0,
      }),
    },
    createCanvas: (w, h) => ({ width: w, height: h, getContext: () => backingCtx }),
  });

  const res = await cache.warm();
  assert.equal(res.ok, true);
  const t = cache.getTelemetry();
  assert.equal(t.level, 'L0');
  assert.equal(t.source, 'asset_loader');
  assert.equal(t.reason, 'ok');
  assert.equal(t.status, 200);
  assert.equal(t.attempts, 1);
  assert.equal(t.fallbackRate, 0);
  assert.equal(t.baked, true);
  assert.equal(t.cacheBackend, 'custom');
  cache.dispose();

  const src = fs.readFileSync(
    path.join(REPO_ROOT, 'src/render/actors/sleigh/kitty_bust_cache.js'),
    'utf8'
  );
  assert.equal(/data:image\/svg\+xml|DOMParser/.test(src), false);
});
