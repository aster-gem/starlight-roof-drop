/**
 * M31-1D-04: Canvas Sandbox Proxy (NON-HOT-PATH / TEST & DEBUG ONLY)
 *
 * WARNING:
 *   isHotPathSafe === false.
 *   MUST NOT be mounted by default in src/render/index.js hot render loop.
 *   Intended strictly for test harnesses, debug switches, and offline verification.
 *
 * Enforces reviewer B constraints:
 * - Never silently swallows NaN / Infinity (never coerces to 0).
 * - Throws explicit errors (fail-fast) with call/property name and argument index.
 * - Intercepts illegal ctx.shadowBlur > 0 writes in test/strict mode.
 */

export const isHotPathSafe = false;

const NUMERIC_ARG_METHODS = new Set([
  'moveTo',
  'lineTo',
  'bezierCurveTo',
  'quadraticCurveTo',
  'arc',
  'arcTo',
  'ellipse',
  'rect',
  'roundRect',
  'fillRect',
  'strokeRect',
  'clearRect',
  'translate',
  'scale',
  'rotate',
  'transform',
  'setTransform',
  'createLinearGradient',
  'createRadialGradient',
]);

// Methods where only specific numeric args should be checked (skip text/image).
const SELECTIVE_NUMERIC_METHODS = new Map([
  ['fillText', [1, 2, 3]],
  ['strokeText', [1, 2, 3]],
  ['drawImage', [1, 2, 3, 4, 5, 6, 7, 8]],
]);

const NUMERIC_PROPS = new Set([
  'globalAlpha',
  'lineWidth',
  'miterLimit',
  'lineDashOffset',
  'shadowBlur',
  'shadowOffsetX',
  'shadowOffsetY',
]);

/**
 * Create a sandboxed Canvas 2D context proxy plus controller metadata.
 * @param {object} targetCtx Canvas 2D context (real or mock).
 * @param {object} [options]
 * @param {boolean} [options.failFast=true] Throw immediately on violation.
 * @param {boolean} [options.allowShadowBlur=false] Disallow shadowBlur > 0 by default.
 * @param {(violation: object) => void} [options.onViolation=null] Optional callback.
 */
export function createCanvasSandbox(targetCtx, {
  failFast = true,
  allowShadowBlur = false,
  onViolation = null,
} = {}) {
  if (!targetCtx || typeof targetCtx !== 'object') {
    throw new TypeError('[canvas_sandbox_proxy] targetCtx must be an object');
  }
  if (onViolation !== null && typeof onViolation !== 'function') {
    throw new TypeError('[canvas_sandbox_proxy] onViolation must be a function or null');
  }

  const violations = [];

  function report(violation) {
    violations.push(violation);
    if (onViolation !== null) {
      onViolation(violation);
    }
    if (failFast) {
      throw new RangeError(violation.message);
    }
  }

  function validateNumericArg(methodName, argIndex, value) {
    if (value === undefined) return;
    if (typeof value === 'number' && !Number.isFinite(value)) {
      report({
        type: 'non_finite_arg',
        name: methodName,
        argIndex,
        value,
        message: `[canvas_sandbox_proxy] Non-finite argument (${String(value)}) in ${methodName}() at arg[${argIndex}]`,
      });
    }
  }

  const proxy = new Proxy(targetCtx, {
    get(target, prop, receiver) {
      const val = Reflect.get(target, prop, receiver);
      if (typeof val !== 'function') {
        return val;
      }
      const name = String(prop);
      if (NUMERIC_ARG_METHODS.has(name)) {
        return function sandboxedMethod(...args) {
          for (let i = 0; i < args.length; i++) {
            validateNumericArg(name, i, args[i]);
          }
          return val.apply(target, args);
        };
      }
      if (SELECTIVE_NUMERIC_METHODS.has(name)) {
        const indices = SELECTIVE_NUMERIC_METHODS.get(name);
        return function sandboxedSelectiveMethod(...args) {
          for (let i = 0; i < indices.length; i++) {
            const idx = indices[i];
            if (idx < args.length) {
              validateNumericArg(name, idx, args[idx]);
            }
          }
          return val.apply(target, args);
        };
      }
      return val.bind(target);
    },

    set(target, prop, value, receiver) {
      const name = String(prop);
      if (NUMERIC_PROPS.has(name)) {
        if (typeof value === 'number' && !Number.isFinite(value)) {
          report({
            type: 'non_finite_prop',
            name,
            value,
            message: `[canvas_sandbox_proxy] Non-finite value (${String(value)}) assigned to ctx.${name}`,
          });
          return true;
        }
        if (name === 'shadowBlur' && typeof value === 'number' && value > 0 && !allowShadowBlur) {
          report({
            type: 'forbidden_shadow_blur',
            name,
            value,
            message: `[canvas_sandbox_proxy] Illegal ctx.shadowBlur (${value}) (hot-path shadowBlur is strictly forbidden)`,
          });
          return true;
        }
      }
      return Reflect.set(target, prop, value, receiver);
    },
  });

  return {
    isHotPathSafe,
    proxy,
    violations,
    getViolations: () => violations.slice(),
    clearViolations: () => {
      violations.length = 0;
    },
  };
}

export function createCanvasSandboxProxy(targetCtx, options) {
  return createCanvasSandbox(targetCtx, options).proxy;
}
