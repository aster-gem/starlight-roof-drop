/**
 * Round 14 (R14-T03) — Relative-path manifest & two-tier fallback asset loader
 * for the single assembled Santa Kitty chibi SVG.
 *
 * Strictly enforces:
 * - Relative module URL resolution via `new URL(..., import.meta.url)` for
 *   GitHub Pages subpaths and local static HTTP.
 * - Two-tier fallback only:
 *     L0: async fetch of `santa_kitty_chibi_assembled.svg`
 *     L1: direct fallback to existing procedural Canvas branch
 * - No embedded SVG snapshot and no inline data URI fallback.
 * - HTTP 404 NEVER retries (attempts === 1).
 * - Transient network errors / timeouts retry at most 1 time (attempts <= 2).
 * - Single attempt timeout is capped at <= 1500ms.
 * - Reports exact finite `fallbackRate` in [0, 1] to CircuitBreaker / callback
 *   without silent `|| 0` swallowing.
 * - Offline `file:` protocol and restricted iframes never leak unhandled rejections.
 */

export const ASSET_TIMEOUT_MAX_MS = 1500;
export const DEFAULT_TIMEOUT_MS = 1500;
export const MAX_TRANSIENT_RETRIES = 1;

export const KITTY_ASSEMBLED_SVG_URL = new URL(
  '../../../../assets/santa_kitty_chibi_svg/santa_kitty_chibi_assembled.svg',
  import.meta.url
);

export const KITTY_ASSET_MANIFEST = Object.freeze({
  id: 'santa_kitty_chibi_assembled',
  url: KITTY_ASSEMBLED_SVG_URL,
  expectedBytes: 24637,
  tiers: Object.freeze(['L0', 'L1']),
});

function clampTimeoutMs(timeoutMs) {
  if (timeoutMs === undefined || timeoutMs === null) {
    return DEFAULT_TIMEOUT_MS;
  }
  if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
    throw new RangeError(
      `[kitty_asset_loader] timeoutMs must be finite > 0, got: ${timeoutMs}`
    );
  }
  return Math.min(timeoutMs, ASSET_TIMEOUT_MAX_MS);
}

function clampMaxRetries(maxRetries) {
  if (maxRetries === undefined || maxRetries === null) {
    return MAX_TRANSIENT_RETRIES;
  }
  if (!Number.isInteger(maxRetries) || maxRetries < 0) {
    throw new RangeError(
      `[kitty_asset_loader] maxRetries must be integer >= 0, got: ${maxRetries}`
    );
  }
  return Math.min(maxRetries, MAX_TRANSIENT_RETRIES);
}

function computeFallbackRate(totalRequests, l1FallbackCount) {
  if (totalRequests === 0) {
    return 0;
  }
  const rate = l1FallbackCount / totalRequests;
  if (!Number.isFinite(rate) || rate < 0 || rate > 1) {
    throw new RangeError(
      `[kitty_asset_loader] computed invalid fallbackRate: ${rate}`
    );
  }
  return rate;
}

function isTransientHttpStatus(status) {
  if (status === 404) {
    return false;
  }
  return status === 408 || status === 429 || (status >= 500 && status <= 599);
}

function isFileProtocol(urlStr) {
  try {
    return new URL(urlStr).protocol === 'file:';
  } catch {
    return false;
  }
}

function isAbortOrTimeoutError(err) {
  if (!err || typeof err !== 'object') {
    return false;
  }
  return err.name === 'AbortError' || err.name === 'TimeoutError' || err.code === 'ETIMEDOUT';
}

/**
 * Fetch once with a hard per-attempt timeout cap (<= 1500ms).
 * Never lets a pending timer outlive the attempt.
 */
async function fetchWithTimeout(fetchImpl, urlStr, timeoutMs) {
  const controller = typeof AbortController === 'function' ? new AbortController() : null;
  let timerId = null;
  let didTimeout = false;

  const timeoutPromise = new Promise((_, reject) => {
    timerId = setTimeout(() => {
      didTimeout = true;
      if (controller) {
        try {
          controller.abort();
        } catch {
          // Ignore abort errors in restricted environments.
        }
      }
      const err = new Error(`Asset fetch timed out after ${timeoutMs}ms`);
      err.name = 'TimeoutError';
      err.code = 'ETIMEDOUT';
      reject(err);
    }, timeoutMs);
  });

  const fetchPromise = Promise.resolve().then(() => {
    const init = controller ? { signal: controller.signal } : undefined;
    return init ? fetchImpl(urlStr, init) : fetchImpl(urlStr);
  });

  // Prevent unhandled rejection if timeout wins the race first.
  fetchPromise.catch(() => {});

  try {
    const response = await Promise.race([fetchPromise, timeoutPromise]);
    return { response, didTimeout };
  } finally {
    if (timerId !== null) {
      clearTimeout(timerId);
    }
  }
}

function notifyCircuitBreaker(circuitBreaker, onFallbackRate, payload) {
  const { fallbackRate } = payload;
  if (!Number.isFinite(fallbackRate) || fallbackRate < 0 || fallbackRate > 1) {
    throw new RangeError(
      `[kitty_asset_loader] refusing to report invalid fallbackRate: ${fallbackRate}`
    );
  }

  if (circuitBreaker && typeof circuitBreaker === 'object') {
    if (typeof circuitBreaker.reportFallbackRate === 'function') {
      circuitBreaker.reportFallbackRate(fallbackRate, payload);
    } else if (typeof circuitBreaker.onFallbackRate === 'function') {
      circuitBreaker.onFallbackRate(fallbackRate, payload);
    } else if (typeof circuitBreaker.recordFallback === 'function') {
      circuitBreaker.recordFallback(payload);
    }
  }

  if (typeof onFallbackRate === 'function') {
    onFallbackRate(fallbackRate, payload);
  }
}

/**
 * Create a two-tier (L0 -> L1) Santa Kitty SVG loader instance.
 *
 * @param {object} [options]
 * @param {string|URL} [options.url] Override asset URL (defaults to relative manifest URL).
 * @param {typeof fetch} [options.fetchImpl] Custom fetch implementation.
 * @param {number} [options.timeoutMs=1500] Per-attempt timeout in ms (clamped <= 1500ms).
 * @param {number} [options.maxRetries=1] Transient retries (clamped <= 1).
 * @param {object|null} [options.circuitBreaker=null] Optional CircuitBreaker receiver.
 * @param {((fallbackRate: number, payload: object) => void)|null} [options.onFallbackRate=null] Optional reporter callback.
 * @param {((svgText: string, url: string) => any|Promise<any>)|null} [options.decodeImage=null] Optional image decoder hook.
 */
export function createKittyAssetLoader(options = {}) {
  const urlObj = options.url instanceof URL ? options.url : (options.url ? new URL(String(options.url)) : KITTY_ASSEMBLED_SVG_URL);
  const urlStr = urlObj.href;
  const timeoutMs = clampTimeoutMs(options.timeoutMs);
  const maxRetries = clampMaxRetries(options.maxRetries);
  const fetchImpl = options.fetchImpl ?? (typeof globalThis.fetch === 'function' ? globalThis.fetch.bind(globalThis) : null);
  const circuitBreaker = options.circuitBreaker ?? null;
  const onFallbackRate = options.onFallbackRate ?? null;
  const decodeImage = typeof options.decodeImage === 'function' ? options.decodeImage : null;

  let totalRequests = 0;
  let l0SuccessCount = 0;
  let l1FallbackCount = 0;
  let totalHttpAttempts = 0;

  function getMetrics() {
    const fallbackRate = computeFallbackRate(totalRequests, l1FallbackCount);
    return {
      totalRequests,
      l0SuccessCount,
      l1FallbackCount,
      totalHttpAttempts,
      fallbackRate,
    };
  }

  function finalize(level, details) {
    if (level === 'L0') {
      l0SuccessCount += 1;
    } else {
      l1FallbackCount += 1;
    }
    const metrics = getMetrics();
    const result = {
      level,
      ok: level === 'L0',
      svgText: details.svgText ?? null,
      image: details.image ?? null,
      url: urlStr,
      attempts: details.attempts,
      status: details.status ?? null,
      reason: details.reason ?? null,
      fallbackRate: metrics.fallbackRate,
      metrics,
    };

    try {
      notifyCircuitBreaker(circuitBreaker, onFallbackRate, {
        assetId: KITTY_ASSET_MANIFEST.id,
        level,
        attempts: details.attempts,
        status: result.status,
        reason: result.reason,
        fallbackRate: metrics.fallbackRate,
        totalRequests: metrics.totalRequests,
        l0SuccessCount: metrics.l0SuccessCount,
        l1FallbackCount: metrics.l1FallbackCount,
      });
    } catch {
      // Never convert reporter failures into unhandled rejections on the load path.
    }

    return result;
  }

  async function load() {
    totalRequests += 1;

    if (typeof fetchImpl !== 'function') {
      return finalize('L1', {
        attempts: 0,
        status: null,
        reason: 'fetch_unavailable',
      });
    }

    if (isFileProtocol(urlStr)) {
      return finalize('L1', {
        attempts: 0,
        status: null,
        reason: 'offline_file_protocol',
      });
    }

    const maxAttempts = 1 + maxRetries;
    let attempts = 0;
    let lastStatus = null;
    let lastReason = 'unknown_error';

    while (attempts < maxAttempts) {
      attempts += 1;
      totalHttpAttempts += 1;

      try {
        const { response } = await fetchWithTimeout(fetchImpl, urlStr, timeoutMs);

        if (!response || typeof response.ok !== 'boolean') {
          lastStatus = null;
          lastReason = 'invalid_response';
          if (attempts < maxAttempts) {
            continue;
          }
          break;
        }

        lastStatus = typeof response.status === 'number' ? response.status : null;

        if (response.status === 404) {
          lastReason = 'http_404';
          break;
        }

        if (!response.ok) {
          lastReason = `http_${lastStatus ?? 'error'}`;
          if (isTransientHttpStatus(lastStatus) && attempts < maxAttempts) {
            continue;
          }
          break;
        }

        const svgText = await response.text();
        if (typeof svgText !== 'string' || svgText.length === 0) {
          lastReason = 'empty_svg';
          break;
        }

        let image = null;
        if (decodeImage) {
          image = await decodeImage(svgText, urlStr);
        }

        return finalize('L0', {
          svgText,
          image,
          attempts,
          status: lastStatus,
          reason: null,
        });
      } catch (err) {
        if (isAbortOrTimeoutError(err)) {
          lastStatus = null;
          lastReason = 'timeout';
          if (attempts < maxAttempts) {
            continue;
          }
          break;
        }
        lastStatus = null;
        lastReason = 'network_error';
        if (attempts < maxAttempts) {
          continue;
        }
        break;
      }
    }

    return finalize('L1', {
      attempts,
      status: lastStatus,
      reason: lastReason,
    });
  }

  function reset() {
    totalRequests = 0;
    l0SuccessCount = 0;
    l1FallbackCount = 0;
    totalHttpAttempts = 0;
  }

  return {
    manifest: KITTY_ASSET_MANIFEST,
    url: urlStr,
    timeoutMs,
    maxRetries,
    load,
    getMetrics,
    reset,
  };
}

export async function loadKittyAssembledAsset(options = {}) {
  const loader = createKittyAssetLoader(options);
  return loader.load();
}
