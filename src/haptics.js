/**
 * src/haptics.js — Safe, mute-gated tactile mobile micro-haptics.
 * Zero coupling to DOM or src/world/; safe in headless Node.
 */

export const HAPTIC_PATTERNS = {
  DROP_LIGHT: 12,
  DROP_HEAVY: 22,
  LID_SHATTERED: [18, 24, 28],
  BELL_RING: [14, 18, 16],
  FEVER_START: [18, 22, 28],
  CELEBRATE: [24, 30, 36, 30, 44],
  ECHO_CATCH: [16, 20, 26],
  PERFECT_DROP: 14,
  WIND_SHIFT: 8,
  COMBO_BREAK: 6,
};

export function createHaptics({ isMuted = () => false, getNavigator = () => (typeof navigator !== 'undefined' ? navigator : null) } = {}) {
  function vibrate(pattern) {
    if (isMuted()) return false;
    const nav = getNavigator();
    if (!nav || typeof nav.vibrate !== 'function') return false;
    if (nav.userActivation && !nav.userActivation.hasBeenActive) return false;
    try {
      return Boolean(nav.vibrate(pattern));
    } catch {
      return false;
    }
  }

  function handleEvents(events) {
    if (!events || events.length === 0 || isMuted()) return;
    for (let i = 0; i < events.length; i++) {
      const ev = events[i];
      if (!ev || !ev.type) continue;
      switch (ev.type) {
        case 'GIFT_DROPPED':
          vibrate(ev.giftType === 'HEAVY_GOLD' ? HAPTIC_PATTERNS.DROP_HEAVY : HAPTIC_PATTERNS.DROP_LIGHT);
          break;
        case 'LID_SHATTERED':
          vibrate(HAPTIC_PATTERNS.LID_SHATTERED);
          break;
        case 'BELL_RUNG':
        case 'BELL_SHATTER_RING':
        case 'LANTERN_RUNG':
          vibrate(HAPTIC_PATTERNS.BELL_RING);
          break;
        case 'FEVER_START':
          vibrate(HAPTIC_PATTERNS.FEVER_START);
          break;
        case 'AURORA_NOVA':
          vibrate(HAPTIC_PATTERNS.CELEBRATE);
          break;
        case 'PERFECT_DROP':
          vibrate(HAPTIC_PATTERNS.PERFECT_DROP);
          break;
        case 'ECHO_CATCH':
          vibrate(HAPTIC_PATTERNS.ECHO_CATCH);
          break;
        case 'WIND_TELEGRAPH':
          vibrate(HAPTIC_PATTERNS.WIND_SHIFT);
          break;
        case 'COMBO_BREAK':
          vibrate(HAPTIC_PATTERNS.COMBO_BREAK);
          break;
        default:
          break;
      }
    }
  }

  return { vibrate, handleEvents };
}
