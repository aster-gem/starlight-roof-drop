/**
 * Round 14 (R14-T09) — Single static 128×128 offscreen bust cache for Santa Kitty.
 * Round 4 (R4-T01) — Safe `offline_file_protocol` DOM `img.title-postman-bust` reuse + read-only `getTelemetry()`.
 *
 * Merges R14-1D-03 (budget & lifecycle guard) + R14-1B-01 (single static bust bake).
 * Strictly enforces:
 * - Reuses `createKittyAssetLoader` from `./kitty_asset_loader.js` (R14-T03)
 *   for the single `santa_kitty_chibi_assembled.svg` asset.
 * - Exactly 1 static offscreen slot (`CACHE_SLOT_COUNT === 1`), logical size 128×128.
 *   NO 19-part pools, NO SK-02/SK-06C dynamic caches, NO 1+4 attachments,
 *   NO SK-11A/11B gift boxes.
 * - Hard VRAM ceiling <= 4.0 MiB (`4 * 1024 * 1024` bytes).
 *   At dpr=1: 128×128×4 = 65,536 B (0.0625 MiB).
 *   At dpr=2: 256×256×4 = 262,144 B (0.25 MiB).
 * - DPR strictly capped <= 2.
 * - Zero paper texture overlay (`PAPER_TEXTURE_ALPHA === 0`, never calls `buildPaperCanvas()`).
 * - Zero `shadowBlur` (`shadowBlur = 0`).
 * - Falls back from `OffscreenCanvas` to `HTMLCanvasElement` when unavailable.
 * - Registers disposal with `LifecycleLedger` for deterministic LIFO cleanup.
 * - Hot-loop `draw()` performs strictly 1 `ctx.drawImage()` call with zero heap allocations.
 */

import {
  createKittyAssetLoader,
  KITTY_ASSET_MANIFEST,
} from './kitty_asset_loader.js';

export const BUST_CACHE_SIZE = 128;
export const CACHE_SLOT_COUNT = 1;
export const MAX_CACHE_DPR = 2;
export const MAX_VRAM_BYTES = 4 * 1024 * 1024; // 4.0 MiB hard ceiling
export const BYTES_PER_PIXEL = 4; // RGBA8
export const PAPER_TEXTURE_ALPHA = 0;

const DEFAULT_LEDGER_KEY = 'r14_kitty_bust_cache';

/**
 * Clamp devicePixelRatio into [1, MAX_CACHE_DPR].
 * Invalid/non-finite/<=0 values fall back to 1.
 *
 * @param {number} dpr
 * @returns {number}
 */
export function clampCacheDpr(dpr) {
  if (!Number.isFinite(dpr) || dpr <= 0) {
    return 1;
  }
  return Math.min(MAX_CACHE_DPR, Math.max(1, dpr));
}

/**
 * Calculate RGBA backing-store VRAM bytes for a square cache canvas.
 *
 * @param {number} pixelWidth
 * @param {number} pixelHeight
 * @returns {number}
 */
export function computeVramBytes(pixelWidth, pixelHeight) {
  const bytes = Math.max(0, pixelWidth) * Math.max(0, pixelHeight) * BYTES_PER_PIXEL;
  if (bytes > MAX_VRAM_BYTES) {
    throw new RangeError(
      `[kitty_bust_cache] VRAM budget exceeded: ${bytes} B > ${MAX_VRAM_BYTES} B`
    );
  }
  return bytes;
}

/**
 * Create a single offscreen 2D canvas: prefers OffscreenCanvas, falls back to HTMLCanvasElement.
 *
 * @param {number} width
 * @param {number} height
 * @param {((w: number, h: number) => any)|null} [customFactory]
 * @returns {{ canvas: any, backend: 'OffscreenCanvas' | 'HTMLCanvasElement' | 'custom' | 'none' }}
 */
function createBackingCanvas(width, height, customFactory = null) {
  if (typeof customFactory === 'function') {
    const canvas = customFactory(width, height);
    if (canvas) {
      return { canvas, backend: 'custom' };
    }
  }

  if (typeof globalThis.OffscreenCanvas === 'function') {
    try {
      const canvas = new globalThis.OffscreenCanvas(width, height);
      if (canvas && typeof canvas.getContext === 'function') {
        return { canvas, backend: 'OffscreenCanvas' };
      }
    } catch {
      // Fall through to HTMLCanvasElement fallback.
    }
  }

  if (
    typeof globalThis.document === 'object' &&
    globalThis.document !== null &&
    typeof globalThis.document.createElement === 'function'
  ) {
    const canvas = globalThis.document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    return { canvas, backend: 'HTMLCanvasElement' };
  }

  return { canvas: null, backend: 'none' };
}

/**
 * Default browser SVG decoder producing a drawable ImageBitmap/HTMLImageElement.
 * Safe no-op (returns null) in headless environments without DOM/Blob/Image.
 *
 * @param {string} svgText
 * @returns {Promise<any|null>}
 */
async function defaultDecodeSvg(svgText) {
  if (typeof svgText !== 'string' || svgText.length === 0) {
    return null;
  }
  if (typeof globalThis.Blob !== 'function' || typeof globalThis.URL?.createObjectURL !== 'function') {
    return null;
  }

  const blob = new globalThis.Blob([svgText], { type: 'image/svg+xml;charset=utf-8' });
  const objectUrl = globalThis.URL.createObjectURL(blob);
  try {
    if (typeof globalThis.createImageBitmap === 'function' && typeof globalThis.Image !== 'function') {
      return await globalThis.createImageBitmap(blob);
    }
    if (typeof globalThis.Image === 'function') {
      return await new Promise((resolve, reject) => {
        const img = new globalThis.Image();
        img.decoding = 'async';
        img.onload = () => resolve(img);
        img.onerror = (err) => reject(err);
        img.src = objectUrl;
      });
    }
    return null;
  } finally {
    if (typeof globalThis.URL?.revokeObjectURL === 'function') {
      try {
        globalThis.URL.revokeObjectURL(objectUrl);
      } catch {
        // Ignore revoke errors.
      }
    }
  }
}

/**
 * Create the single-slot static 128×128 Santa Kitty offscreen bust cache.
 *
 * @param {object} [options]
 * @param {number} [options.dpr=1] Input devicePixelRatio (hard-capped <= 2).
 * @param {object|null} [options.lifecycleLedger=null] Optional LifecycleLedger for LIFO disposal.
 * @param {string} [options.ledgerKey='r14_kitty_bust_cache'] Registration key in LifecycleLedger.
 * @param {object|null} [options.loader=null] Optional pre-built loader from `createKittyAssetLoader`.
 * @param {object} [options.loaderOptions] Options forwarded to `createKittyAssetLoader` if `loader` is omitted.
 * @param {((w: number, h: number) => any)|null} [options.createCanvas=null] Optional canvas factory (for tests).
 * @param {((svgText: string, url: string) => any|Promise<any>)|null} [options.decodeImage=null] Optional SVG decoder hook.
 */
export function createKittyBustCache(options = {}) {
  const effectiveDpr = clampCacheDpr(
    options.dpr ?? (typeof globalThis.devicePixelRatio === 'number' ? globalThis.devicePixelRatio : 1)
  );
  const logicalSize = BUST_CACHE_SIZE;
  const backingSize = Math.round(logicalSize * effectiveDpr);
  const maxAllowedBytes = computeVramBytes(backingSize, backingSize);

  const ledger = options.lifecycleLedger ?? null;
  const ledgerKey = typeof options.ledgerKey === 'string' && options.ledgerKey.length > 0
    ? options.ledgerKey
    : DEFAULT_LEDGER_KEY;
  const createCanvasFactory = typeof options.createCanvas === 'function' ? options.createCanvas : null;
  const decodeImageFn = typeof options.decodeImage === 'function' ? options.decodeImage : defaultDecodeSvg;

  const assetLoader =
    options.loader && typeof options.loader.load === 'function'
      ? options.loader
      : createKittyAssetLoader({
          ...(options.loaderOptions || {}),
          decodeImage: decodeImageFn,
        });

  let canvas = null;
  let ctx = null;
  let backend = 'none';
  let ready = false;
  let disposed = false;
  let vramBytes = 0;
  let level = 'unloaded';
  let pendingLoad = null;
  let unregisterLedger = null;
  let domListenerCleanup = null;

  // Read-only telemetry state (updated only during warm/bake/dispose, never in hot draw loop).
  let lastReason = null;
  let lastSource = 'none';
  let lastStatus = null;
  let lastAttempts = 0;
  let lastFallbackRate = 0;

  function allocateSlot() {
    if (canvas !== null) {
      return true;
    }
    const created = createBackingCanvas(backingSize, backingSize, createCanvasFactory);
    if (!created.canvas || typeof created.canvas.getContext !== 'function') {
      return false;
    }
    const ctx2d = created.canvas.getContext('2d');
    if (!ctx2d) {
      return false;
    }
    canvas = created.canvas;
    ctx = ctx2d;
    backend = created.backend;
    vramBytes = computeVramBytes(backingSize, backingSize);
    return true;
  }

  function detachDomListeners() {
    if (domListenerCleanup !== null) {
      const cleanup = domListenerCleanup;
      domListenerCleanup = null;
      cleanup();
    }
  }

  /**
   * Bake a single decoded image into the 128×128 (scaled by capped DPR) offscreen slot.
   * No gift box, no paper texture, zero shadowBlur.
   *
   * @param {any} image
   * @param {{ closeSource?: boolean }} [bakeOptions]
   */
  function bakeImage(image, bakeOptions = {}) {
    if (disposed || !image) {
      return false;
    }
    if (!allocateSlot()) {
      return false;
    }

    // Clear slot cleanly and enforce zero shadowBlur + zero paper texture.
    ctx.globalAlpha = 1;
    if (typeof ctx.clearRect === 'function') {
      ctx.clearRect(0, 0, backingSize, backingSize);
    }

    const srcW = image.naturalWidth || image.width || logicalSize;
    const srcH = image.naturalHeight || image.height || logicalSize;
    const scale = Math.min(backingSize / srcW, backingSize / srcH);
    const drawW = srcW * scale;
    const drawH = srcH * scale;
    const offsetX = (backingSize - drawW) * 0.5;
    const offsetY = (backingSize - drawH) * 0.5;

    ctx.drawImage(image, offsetX, offsetY, drawW, drawH);

    // Ensure source ImageBitmap does not linger if caller expects single cached texture.
    // Shared DOM <img> elements must not be closed.
    const shouldClose = bakeOptions?.closeSource !== false;
    if (shouldClose && typeof image.close === 'function') {
      try {
        image.close();
      } catch {
        // Ignore close errors.
      }
    }

    ready = true;
    level = 'L0';
    return true;
  }

  /**
   * On `offline_file_protocol` (file://), safely reuse the already-decoded
   * `img.title-postman-bust` element into the single 128×128 offscreen slot.
   * Safe no-op in headless environments without DOM.
   */
  function tryReuseDomBustImage() {
    if (disposed) {
      return Promise.resolve({ ok: false, ready: false, level: 'disposed', vramBytes: 0 });
    }
    if (
      typeof globalThis.document !== 'object' ||
      globalThis.document === null ||
      typeof globalThis.document.querySelector !== 'function'
    ) {
      return Promise.resolve(null);
    }

    let img = null;
    try {
      img = globalThis.document.querySelector('img.title-postman-bust');
    } catch {
      return Promise.resolve(null);
    }
    if (!img) {
      return Promise.resolve(null);
    }

    const attemptBake = () => {
      if (disposed) {
        return { ok: false, ready: false, level: 'disposed', vramBytes: 0 };
      }
      try {
        if (img.complete && img.naturalWidth > 0 && bakeImage(img, { closeSource: false })) {
          lastReason = 'dom_img_reuse';
          lastSource = 'dom_img_reuse';
          lastFallbackRate = 0;
          return {
            ok: true,
            ready: true,
            level: 'L0',
            reason: 'dom_img_reuse',
            source: 'dom_img_reuse',
            vramBytes,
            fallbackRate: 0,
          };
        }
      } catch {
        // Fall through to L1 fallback on any DOM/canvas decode error.
      }
      return null;
    };

    const immediate = attemptBake();
    if (immediate !== null) {
      return Promise.resolve(immediate);
    }

    if (!img.complete && typeof img.addEventListener === 'function') {
      return new Promise((resolve) => {
        let settled = false;
        const finish = (outcome) => {
          if (settled) {
            return;
          }
          settled = true;
          detachDomListeners();
          resolve(outcome);
        };
        const onLoad = () => {
          if (disposed) {
            finish({ ok: false, ready: false, level: 'disposed', vramBytes: 0 });
            return;
          }
          finish(attemptBake());
        };
        const onError = () => {
          finish(null);
        };
        const cleanup = () => {
          if (typeof img.removeEventListener === 'function') {
            try {
              img.removeEventListener('load', onLoad);
              img.removeEventListener('error', onError);
            } catch {
              // Ignore listener cleanup errors.
            }
          }
        };
        domListenerCleanup = () => {
          cleanup();
          finish(null);
        };
        try {
          img.addEventListener('load', onLoad, { once: true });
          img.addEventListener('error', onError, { once: true });
        } catch {
          finish(null);
        }
      });
    }

    return Promise.resolve(null);
  }

  /**
   * Load `santa_kitty_chibi_assembled.svg` via R14-T03 loader and bake into the single static slot.
   * Safe against repeated calls and offline/L1 fallback.
   */
  function warm() {
    if (disposed) {
      return Promise.resolve({ ok: false, ready: false, level: 'disposed', vramBytes: 0 });
    }
    if (ready) {
      return Promise.resolve({ ok: true, ready: true, level, vramBytes });
    }
    if (pendingLoad !== null) {
      return pendingLoad;
    }

    pendingLoad = assetLoader
      .load()
      .then(async (result) => {
        if (disposed) {
          pendingLoad = null;
          return { ok: false, ready: false, level: 'disposed', vramBytes: 0 };
        }

        lastStatus = typeof result?.status === 'number' ? result.status : null;
        lastAttempts = typeof result?.attempts === 'number' ? result.attempts : 0;

        if (result && result.level === 'L0' && result.image && bakeImage(result.image)) {
          pendingLoad = null;
          lastReason = result.reason ?? 'ok';
          lastSource = 'asset_loader';
          lastFallbackRate = typeof result.fallbackRate === 'number' ? result.fallbackRate : 0;
          return {
            ok: true,
            ready: true,
            level: 'L0',
            vramBytes,
            fallbackRate: result.fallbackRate,
          };
        }

        if (result?.reason === 'offline_file_protocol') {
          const reused = await tryReuseDomBustImage();
          pendingLoad = null;
          if (disposed) {
            return { ok: false, ready: false, level: 'disposed', vramBytes: 0 };
          }
          if (reused && reused.ok) {
            return reused;
          }
        } else {
          pendingLoad = null;
        }

        level = 'L1';
        ready = false;
        lastReason = result?.reason ?? 'image_unavailable';
        lastSource = 'fallback';
        lastFallbackRate = typeof result?.fallbackRate === 'number' ? result.fallbackRate : 1;
        return {
          ok: false,
          ready: false,
          level: 'L1',
          reason: lastReason,
          vramBytes,
          fallbackRate: lastFallbackRate,
        };
      })
      .catch(() => {
        pendingLoad = null;
        if (!disposed) {
          level = 'L1';
          ready = false;
          lastReason = 'load_exception';
          lastSource = 'fallback';
          lastFallbackRate = 1;
        }
        return {
          ok: false,
          ready: false,
          level: disposed ? 'disposed' : 'L1',
          reason: 'load_exception',
          vramBytes: disposed ? 0 : vramBytes,
        };
      });

    return pendingLoad;
  }

  /**
   * Hot-loop draw: strictly 1 `ctx.drawImage()` lookup call, zero heap allocations.
   * Returns `true` if drawn from the cached bust, or `false` so caller can fall back to L1 procedural branch.
   *
   * @param {CanvasRenderingContext2D} targetCtx
   * @param {number} dx
   * @param {number} dy
   * @param {number} dw
   * @param {number} dh
   * @returns {boolean}
   */
  function draw(targetCtx, dx, dy, dw, dh) {
    if (!ready || disposed || canvas === null || !targetCtx) {
      return false;
    }
    targetCtx.drawImage(canvas, 0, 0, backingSize, backingSize, dx, dy, dw, dh);
    return true;
  }

  /**
   * Release offscreen backing canvas and clear all references.
   * Idempotent and safe to invoke multiple times or via LifecycleLedger LIFO.
   */
  function dispose() {
    if (disposed) {
      return;
    }
    disposed = true;
    ready = false;
    pendingLoad = null;
    level = 'disposed';
    detachDomListeners();

    if (canvas !== null) {
      try {
        canvas.width = 0;
        canvas.height = 0;
      } catch {
        // Ignore read-only stub dimensions.
      }
    }

    canvas = null;
    ctx = null;
    backend = 'none';
    vramBytes = 0;

    if (unregisterLedger !== null) {
      const unreg = unregisterLedger;
      unregisterLedger = null;
      unreg();
    }
  }

  function getStats() {
    return {
      assetId: KITTY_ASSET_MANIFEST.id,
      slotCount: CACHE_SLOT_COUNT,
      logicalWidth: logicalSize,
      logicalHeight: logicalSize,
      backingWidth: disposed ? 0 : backingSize,
      backingHeight: disposed ? 0 : backingSize,
      dpr: effectiveDpr,
      backend,
      vramBytes,
      maxVramBytes: MAX_VRAM_BYTES,
      reservedBytes: maxAllowedBytes,
      paperTextureAlpha: PAPER_TEXTURE_ALPHA,
      shadowBlur: 0,
      ready,
      disposed,
      level,
    };
  }

  function getTelemetry() {
    return Object.freeze({
      assetId: KITTY_ASSET_MANIFEST.id,
      level,
      reason: lastReason,
      source: lastSource,
      status: lastStatus,
      attempts: lastAttempts,
      fallbackRate: lastFallbackRate,
      baked: ready && !disposed,
      cacheBackend: backend,
      ready: ready && !disposed,
      disposed,
      slotCount: CACHE_SLOT_COUNT,
      vramBytes,
    });
  }

  function getCanvas() {
    return canvas;
  }

  if (ledger && typeof ledger.register === 'function') {
    unregisterLedger = ledger.register(ledgerKey, dispose, {
      component: 'kitty_bust_cache',
      slotCount: CACHE_SLOT_COUNT,
      logicalSize,
      maxVramBytes: MAX_VRAM_BYTES,
    });
  }

  return {
    warm,
    bakeImage,
    draw,
    dispose,
    getStats,
    getTelemetry,
    getCanvas,
    isReady: () => ready && !disposed,
    isDisposed: () => disposed,
  };
}
