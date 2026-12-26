/**
 * Starlight Roof Drop — Lightweight BroadcastChannel Transport Adapter
 *
 * Uses native `BroadcastChannel` for same-origin dual-tab prototyping.
 * When `BroadcastChannel` is unavailable (e.g. Node.js unit tests) or when
 * `useMemoryHub: true` is passed, gracefully falls back to an in-memory stub.
 *
 * Contract (R13-T01):
 * - Minimal interface only: `send`, `subscribe`, `close` (no fake WS status state machine).
 * - Strict UTF-8 serialized payload cap: `MAX_MESSAGE_BYTES = 2048`.
 * - Circular references, BigInt, or oversized payloads fail cleanly returning `false`.
 * - Per-listener try/catch isolation in `dispatchEnvelope`.
 * - Idempotent `close()` clearing `onmessage`, `onmessageerror`, and `listeners`.
 */

export const MAX_MESSAGE_BYTES = 2048;

const textEncoder = new TextEncoder();

function measureSerializedBytes(value) {
  try {
    const serialized = JSON.stringify(value);
    if (typeof serialized !== 'string') return Infinity;
    return textEncoder.encode(serialized).byteLength;
  } catch {
    return Infinity;
  }
}

const globalHub = createMemoryChannelHub();

/**
 * Creates an isolated in-memory pub/sub hub simulating BroadcastChannel semantics.
 * Messages posted by a sender are delivered to all other subscribed listeners on
 * the same channel name (matching browser BroadcastChannel behavior).
 *
 * @param {object} [options]
 * @param {boolean} [options.asyncDispatch=false] - Dispatch deliveries via microtask when true.
 */
export function createMemoryChannelHub({ asyncDispatch = false } = {}) {
  const channels = new Map();

  function getSet(name) {
    let set = channels.get(name);
    if (!set) {
      set = new Set();
      channels.set(name, set);
    }
    return set;
  }

  function connect(channelName, onEnvelope) {
    const set = getSet(channelName);
    const entry = { onEnvelope, closed: false };
    set.add(entry);

    return {
      postMessage(envelope) {
        if (entry.closed) return;
        let copy;
        try {
          copy = typeof structuredClone === 'function'
            ? structuredClone(envelope)
            : JSON.parse(JSON.stringify(envelope));
        } catch {
          return;
        }
        const deliver = () => {
          if (entry.closed) return;
          for (const other of [...set]) {
            if (other !== entry && !other.closed) {
              try {
                other.onEnvelope(copy);
              } catch {
                // Isolate listener failures inside the hub
              }
            }
          }
        };
        if (asyncDispatch) {
          queueMicrotask(deliver);
        } else {
          deliver();
        }
      },
      close() {
        entry.closed = true;
        set.delete(entry);
        if (set.size === 0) channels.delete(channelName);
      },
    };
  }

  return {
    connect,
    activeChannelCount() {
      return channels.size;
    },
  };
}

/**
 * Creates a transport peer bound to `channelName`.
 */
export function createBroadcastTransport({
  channelName = 'starlight-roof-drop-mp-v2',
  peerId = `peer-${Math.random().toString(36).slice(2, 8)}`,
  useMemoryHub = false,
  hub = globalHub,
  onMessage = null,
} = {}) {
  const listeners = new Set();
  if (typeof onMessage === 'function') listeners.add(onMessage);

  let closed = false;

  function dispatchEnvelope(envelope) {
    if (closed || !envelope || typeof envelope !== 'object') return;
    if (envelope.from === peerId) return;
    for (const fn of [...listeners]) {
      try {
        fn(envelope.payload, envelope);
      } catch {
        // Isolate each listener so one failure never blocks subsequent listeners
      }
    }
  }

  const canUseNative = !useMemoryHub && typeof globalThis.BroadcastChannel === 'function';
  let mode = 'memory-stub';
  let nativeChannel = null;
  let memoryPort = null;

  if (canUseNative) {
    mode = 'broadcast-channel';
    nativeChannel = new globalThis.BroadcastChannel(channelName);
    nativeChannel.onmessage = (event) => {
      dispatchEnvelope(event?.data);
    };
    nativeChannel.onmessageerror = () => {
      // Ignore malformed cross-tab structured-clone errors without crashing
    };
  } else {
    mode = 'memory-stub';
    memoryPort = hub.connect(channelName, dispatchEnvelope);
  }

  function send(payload) {
    if (closed) return false;
    const envelope = {
      from: peerId,
      sentAt: Date.now(),
      payload,
    };
    try {
      const byteLength = measureSerializedBytes(envelope);
      if (!Number.isFinite(byteLength) || byteLength > MAX_MESSAGE_BYTES) {
        return false;
      }
      if (nativeChannel) {
        nativeChannel.postMessage(envelope);
      } else if (memoryPort) {
        memoryPort.postMessage(envelope);
      } else {
        return false;
      }
      return true;
    } catch {
      return false;
    }
  }

  function subscribe(handler) {
    if (typeof handler !== 'function') return () => {};
    listeners.add(handler);
    return () => listeners.delete(handler);
  }

  function close() {
    if (closed) return;
    closed = true;
    listeners.clear();
    if (nativeChannel) {
      nativeChannel.onmessage = null;
      nativeChannel.onmessageerror = null;
      try {
        nativeChannel.close();
      } catch {
        // Ignore already-closed native channel
      }
      nativeChannel = null;
    }
    if (memoryPort) {
      memoryPort.close();
      memoryPort = null;
    }
  }

  return {
    channelName,
    peerId,
    mode,
    send,
    subscribe,
    close,
  };
}
