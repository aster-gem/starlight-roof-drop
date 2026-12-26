/**
 * M31-1D-02: Three-Tier Circuit Breaker
 * Pure ES module (no DOM, no Canvas, no object pool / lifecycle coupling).
 *
 * Enforces reviewer B constraints:
 * 1. All alpha scaling values are injected via configuration table (zero hardcoded alpha literals in logic branches).
 * 2. When testMode === true, any degradation to L1/L2/L3 MUST emit an explicit alert record and invoke onAlert.
 * 3. Hysteresis recovery window prevents L0 <-> L1 thrashing.
 */

export const BREAKER_LEVEL_COUNT = 4;

/**
 * Validate injected configuration table strictly (fail-fast).
 * @param {object} config
 */
function validateConfig(config) {
  if (!config || typeof config !== 'object') {
    throw new TypeError('[circuit_breaker] config table is required');
  }
  const { levels, thresholds } = config;
  if (!Array.isArray(levels) || levels.length !== BREAKER_LEVEL_COUNT) {
    throw new RangeError(`[circuit_breaker] config.levels must have exactly ${BREAKER_LEVEL_COUNT} entries (L0..L3)`);
  }
  for (let i = 0; i < levels.length; i++) {
    const spec = levels[i];
    if (!spec || typeof spec !== 'object') {
      throw new TypeError(`[circuit_breaker] config.levels[${i}] must be an object`);
    }
    if (!Number.isFinite(spec.alphaScale) || spec.alphaScale < 0 || spec.alphaScale > 1) {
      throw new RangeError(`[circuit_breaker] config.levels[${i}].alphaScale must be finite in [0, 1], got: ${spec.alphaScale}`);
    }
    if (!Number.isInteger(spec.maxLayer) || spec.maxLayer < 1) {
      throw new RangeError(`[circuit_breaker] config.levels[${i}].maxLayer must be integer >= 1, got: ${spec.maxLayer}`);
    }
    if (!Number.isInteger(spec.maxParticles) || spec.maxParticles < 0) {
      throw new RangeError(`[circuit_breaker] config.levels[${i}].maxParticles must be integer >= 0, got: ${spec.maxParticles}`);
    }
    if (!Number.isInteger(spec.maxSmoke) || spec.maxSmoke < 0) {
      throw new RangeError(`[circuit_breaker] config.levels[${i}].maxSmoke must be integer >= 0, got: ${spec.maxSmoke}`);
    }
  }
  if (!thresholds || typeof thresholds !== 'object') {
    throw new TypeError('[circuit_breaker] config.thresholds is required');
  }
  const numericFields = [
    'downgradeFrameMs',
    'recoverFrameMs',
    'downgradeHoldSec',
    'recoverHoldSec',
  ];
  for (const field of numericFields) {
    const v = thresholds[field];
    if (!Number.isFinite(v) || v <= 0) {
      throw new RangeError(`[circuit_breaker] config.thresholds.${field} must be finite > 0, got: ${v}`);
    }
  }
  if (thresholds.recoverFrameMs >= thresholds.downgradeFrameMs) {
    throw new RangeError('[circuit_breaker] recoverFrameMs must be strictly less than downgradeFrameMs for hysteresis');
  }
}

export class CircuitBreaker {
  /**
   * @param {object} options
   * @param {object} options.config Injected level/alpha table and hysteresis thresholds.
   * @param {boolean} [options.testMode=false] When true, downgrades always record explicit alerts.
   * @param {(alert: object) => void} [options.onAlert=null] Optional alert callback.
   */
  constructor({ config, testMode = false, onAlert = null } = {}) {
    validateConfig(config);
    if (onAlert !== null && typeof onAlert !== 'function') {
      throw new TypeError('[circuit_breaker] onAlert must be a function or null');
    }

    this._levels = config.levels.map((spec) => Object.freeze({ ...spec }));
    this._thresholds = Object.freeze({ ...config.thresholds });
    this._testMode = Boolean(testMode);
    this._onAlert = onAlert;

    this._level = 0;
    this._overBudgetSec = 0;
    this._healthySec = 0;
    this._alerts = [];

    this._snapshot = {
      level: 0,
      label: this._levels[0].label,
      maxLayer: this._levels[0].maxLayer,
      maxParticles: this._levels[0].maxParticles,
      maxSmoke: this._levels[0].maxSmoke,
      alphaScale: this._levels[0].alphaScale,
      changed: false,
      alertCount: 0,
    };
  }

  get level() {
    return this._level;
  }

  get testMode() {
    return this._testMode;
  }

  get alerts() {
    return this._alerts.slice();
  }

  /**
   * Advance circuit breaker state using current frame time and dt.
   * @param {number} frameMs Measured frame duration in ms (must be finite >= 0).
   * @param {number} dtSec Elapsed step duration in seconds (must be finite >= 0).
   * @returns {object} Current level snapshot (reused object to avoid hot-path churn).
   */
  update(frameMs, dtSec) {
    if (!Number.isFinite(frameMs) || frameMs < 0) {
      throw new RangeError(`[circuit_breaker] frameMs must be finite >= 0, got: ${frameMs}`);
    }
    if (!Number.isFinite(dtSec) || dtSec < 0) {
      throw new RangeError(`[circuit_breaker] dtSec must be finite >= 0, got: ${dtSec}`);
    }

    const prevLevel = this._level;
    const {
      downgradeFrameMs,
      recoverFrameMs,
      downgradeHoldSec,
      recoverHoldSec,
    } = this._thresholds;

    if (frameMs >= downgradeFrameMs) {
      this._overBudgetSec += dtSec;
      this._healthySec = 0;
      if (this._overBudgetSec >= downgradeHoldSec && this._level < BREAKER_LEVEL_COUNT - 1) {
        this._level += 1;
        this._overBudgetSec = 0;
      }
    } else if (frameMs <= recoverFrameMs) {
      this._healthySec += dtSec;
      this._overBudgetSec = 0;
      if (this._healthySec >= recoverHoldSec && this._level > 0) {
        this._level -= 1;
        this._healthySec = 0;
      }
    } else {
      // Deadband between recoverFrameMs and downgradeFrameMs prevents jitter.
      this._overBudgetSec = 0;
      this._healthySec = 0;
    }

    const changed = this._level !== prevLevel;
    const spec = this._levels[this._level];

    if (changed && this._level > prevLevel && this._testMode) {
      const alert = {
        fromLevel: prevLevel,
        toLevel: this._level,
        label: spec.label,
        frameMs,
        alphaScale: spec.alphaScale,
        message: `[circuit_breaker][TEST_MODE_ALERT] Degraded L${prevLevel} -> L${this._level} (${spec.label}) at ${frameMs.toFixed(2)}ms`,
      };
      this._alerts.push(alert);
      if (this._onAlert !== null) {
        this._onAlert(alert);
      }
    }

    this._snapshot.level = this._level;
    this._snapshot.label = spec.label;
    this._snapshot.maxLayer = spec.maxLayer;
    this._snapshot.maxParticles = spec.maxParticles;
    this._snapshot.maxSmoke = spec.maxSmoke;
    this._snapshot.alphaScale = spec.alphaScale;
    this._snapshot.changed = changed;
    this._snapshot.alertCount = this._alerts.length;
    return this._snapshot;
  }

  getState() {
    const spec = this._levels[this._level];
    return {
      level: this._level,
      label: spec.label,
      maxLayer: spec.maxLayer,
      maxParticles: spec.maxParticles,
      maxSmoke: spec.maxSmoke,
      alphaScale: spec.alphaScale,
      alertCount: this._alerts.length,
    };
  }

  reset(clearAlerts = false) {
    this._level = 0;
    this._overBudgetSec = 0;
    this._healthySec = 0;
    if (clearAlerts) {
      this._alerts.length = 0;
    }
    const spec = this._levels[0];
    this._snapshot.level = 0;
    this._snapshot.label = spec.label;
    this._snapshot.maxLayer = spec.maxLayer;
    this._snapshot.maxParticles = spec.maxParticles;
    this._snapshot.maxSmoke = spec.maxSmoke;
    this._snapshot.alphaScale = spec.alphaScale;
    this._snapshot.changed = false;
    this._snapshot.alertCount = this._alerts.length;
  }
}

export function createCircuitBreaker(options) {
  return new CircuitBreaker(options);
}
