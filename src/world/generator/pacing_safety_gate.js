/**
 * src/world/generator/pacing_safety_gate.js — M31-1C-04
 * Combined level-generation safety gate enforcing:
 *   1. Hearth chimney spacing >= 2.0s dynamically scaled by scrollSpeed.
 *   2. BAL-02 chimney opening clearance above chalet roof ridges (ensureChimneyClearance).
 * Pure, side-effect-free validation and correction pass returning explicit warning counts.
 */

import { ensureChimneyClearance } from '../../render/village.js';
import {
  HEARTH_DEFAULT_MIN_PX,
  evaluateHearthSpacing,
  isHearthChimney,
} from '../hazards/hearth_chimney_rule.js';

/**
 * Validate and enforce pacing & chimney clearance on a generated sequence of items.
 * Never mutates caller-supplied objects.
 *
 * Each item may contain:
 *   - `cx` (number): chimney center X in world px
 *   - `topY` (number): chimney top opening Y
 *   - `outerW` (number): chimney outer width
 *   - `kind` / `type` / `isHearth`: chimney type marker
 *   - `house` (object, optional): `{ style, x, w, peakY }`
 *
 * @param {Array<object>} items
 * @param {object} options
 * @param {number} options.scrollSpeed - Dynamic scroll speed in px/s (> 0).
 * @param {'downgrade'|'push'} [options.hearthViolationMode='downgrade']
 * @param {number} [options.minHearthPx=HEARTH_DEFAULT_MIN_PX]
 * @returns {{
 *   items: Array<object>,
 *   ok: boolean,
 *   warnings: Array<{ code: string, index: number, detail: string }>,
 *   warningCount: number,
 *   hearthViolations: number,
 *   clearanceAdjustments: number,
 * }}
 */
export function enforcePacingSafetyGate(items, options = {}) {
  const {
    scrollSpeed,
    hearthViolationMode = 'downgrade',
    minHearthPx = HEARTH_DEFAULT_MIN_PX,
  } = options;

  if (!Number.isFinite(scrollSpeed) || scrollSpeed <= 0) {
    throw new RangeError(`enforcePacingSafetyGate: scrollSpeed must be positive finite, got ${scrollSpeed}`);
  }
  if (!Array.isArray(items)) {
    throw new TypeError('enforcePacingSafetyGate: items must be an array');
  }

  const out = [];
  const warnings = [];
  let hearthViolations = 0;
  let clearanceAdjustments = 0;
  let lastHearthX = NaN;

  for (let i = 0; i < items.length; i++) {
    const src = items[i];
    if (!src || typeof src !== 'object') {
      out.push(src);
      continue;
    }

    const item = { ...src };
    if (src.house && typeof src.house === 'object') {
      item.house = { ...src.house };
    }

    // 1. BAL-02 chalet chimney opening clearance check & fix
    if (item.house && Number.isFinite(item.topY)) {
      const chimneyProxy = {
        cx: Number.isFinite(item.cx) ? item.cx : 0,
        topY: item.topY,
        outerW: Number.isFinite(item.outerW) ? item.outerW : 88,
      };
      const wasClear = ensureChimneyClearance(item.house, chimneyProxy);
      if (!wasClear) {
        item.topY = chimneyProxy.topY;
        clearanceAdjustments += 1;
        warnings.push({
          code: 'CHIMNEY_CLEARANCE_ADJUSTED',
          index: i,
          detail: `Adjusted chimney topY to ${item.topY} for BAL-02 clearance`,
        });
      }
    }

    // 2. Hearth chimney >= 2.0s dynamic safe spacing check & fix (monotonic forward order)
    if (isHearthChimney(item) && Number.isFinite(item.cx)) {
      const evalRes = evaluateHearthSpacing(lastHearthX, item.cx, scrollSpeed, minHearthPx);
      const isInverted = Number.isFinite(lastHearthX) && item.cx < lastHearthX;
      if (!evalRes.allowed || isInverted) {
        hearthViolations += 1;
        if (hearthViolationMode === 'push') {
          const targetX = lastHearthX + evalRes.safeDistPx;
          const dx = targetX - item.cx;
          item.cx = targetX;
          if (item.house && Number.isFinite(item.house.x)) {
            item.house.x += dx;
          }
          lastHearthX = targetX;
          warnings.push({
            code: 'HEARTH_SPACING_PUSHED',
            index: i,
            detail: `Pushed hearth cx to ${targetX} to restore >= 2.0s forward spacing (safeDistPx=${evalRes.safeDistPx})`,
          });
        } else {
          item.kind = 'NORMAL';
          item.type = 'NORMAL';
          item.isHearth = false;
          warnings.push({
            code: 'HEARTH_DOWNGRADED',
            index: i,
            detail: `Downgraded hearth at cx=${item.cx} (gapSec=${evalRes.gapSec.toFixed(3)}s < 2.0s)`,
          });
        }
      } else {
        lastHearthX = item.cx;
      }
    }

    out.push(item);
  }

  return {
    items: out,
    ok: warnings.length === 0,
    warnings,
    warningCount: warnings.length,
    hearthViolations,
    clearanceAdjustments,
  };
}
