/**
 * src/net/rematch.js — Pure deterministic co-op rematch ready/countdown state machine.
 * Solo runs always bypass rematch sync and restart instantaneously.
 */

export const REMATCH_COUNTDOWN_SECONDS = 3;

export function createRematchController({ onTick = () => {}, onRestart = () => {} } = {}) {
  let selfReady = false;
  let peerReady = false;
  let countdown = 0; // 0 = inactive; >0 = seconds remaining (3 -> 0)
  let lastWholeSec = 0;

  function reset() {
    selfReady = false;
    peerReady = false;
    countdown = 0;
    lastWholeSec = 0;
  }

  function startCountdown() {
    countdown = REMATCH_COUNTDOWN_SECONDS;
    lastWholeSec = REMATCH_COUNTDOWN_SECONDS;
    onTick(REMATCH_COUNTDOWN_SECONDS);
  }

  function requestLocalRestart({ inCoopRoom = false, hasLivePeer = false } = {}) {
    if (!inCoopRoom || !hasLivePeer) {
      reset();
      onRestart();
      return { mode: 'IMMEDIATE', countdown: 0 };
    }
    if (countdown > 0) {
      return { mode: 'COUNTDOWN', countdown: Math.ceil(countdown) };
    }
    // M18: Double-tap escape hatch when waiting on a partner tab (never trap the player)
    if (selfReady && !peerReady) {
      reset();
      onRestart();
      return { mode: 'IMMEDIATE', countdown: 0 };
    }
    selfReady = true;
    if (peerReady) {
      startCountdown();
      return { mode: 'COUNTDOWN', countdown: REMATCH_COUNTDOWN_SECONDS };
    }
    return { mode: 'WAITING_PEER', countdown: 0 };
  }

  function onPeerReady() {
    if (countdown > 0) return { mode: 'COUNTDOWN', countdown: Math.ceil(countdown) };
    peerReady = true;
    if (selfReady) {
      startCountdown();
      return { mode: 'COUNTDOWN', countdown: REMATCH_COUNTDOWN_SECONDS };
    }
    return { mode: 'PEER_INVITED', countdown: 0 };
  }

  function tick(dtSec) {
    if (countdown <= 0) return false;
    const safeDt = Number.isFinite(dtSec) ? Math.max(0, Math.min(dtSec, 0.25)) : 0;
    countdown = Math.max(0, countdown - safeDt);
    const whole = Math.ceil(countdown);
    if (whole > 0 && whole < lastWholeSec) {
      lastWholeSec = whole;
      onTick(whole);
    }
    if (countdown <= 0) {
      reset();
      onRestart();
      return true;
    }
    return false;
  }

  function getStatus() {
    return {
      selfReady,
      peerReady,
      active: countdown > 0,
      countdown: countdown > 0 ? Math.ceil(countdown) : 0,
      label: countdown > 0
        ? String(Math.ceil(countdown))
        : (peerReady && !selfReady ? 'REMATCH?' : (selfReady && !peerReady ? 'READY…' : 'AGAIN')),
    };
  }

  return {
    reset,
    requestLocalRestart,
    onPeerReady,
    tick,
    getStatus,
  };
}
