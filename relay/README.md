# Starlight Roof Drop — Isolated WebSocket Relay

> **Status:** Reference spec only. Not deployed to Cloudflare.
> Local multiplayer works zero-config today via `BroadcastChannel('starlight-room:<ROOM>')` when opening two browser tabs with `?room=XMAS`.

## Packet Schema

All transports (`BroadcastChannel` and WebSocket relay) share the exact same compact JSON packet format (`<= 1024 bytes`):

### `hello`
```json
{ "type": "hello", "seed": 123456, "id": "abc123", "name": "ASTER", "color": "#5CE6C0" }
```

### `state` (~20 Hz)
```json
{
  "type": "state",
  "seed": 123456,
  "id": "abc123",
  "name": "ASTER",
  "color": "#5CE6C0",
  "screenX": 260,
  "y": 112,
  "vx": 0,
  "vy": 0,
  "scarfAngle": -3.1,
  "score": 450,
  "combo": 3,
  "fever": false,
  "lives": 3
}
```

### `event`
```json
{
  "type": "event",
  "seed": 123456,
  "id": "abc123",
  "name": "ASTER",
  "color": "#5CE6C0",
  "eventType": "LID_SHATTERED",
  "x": 260,
  "y": 112,
  "points": 120
}
```

## Connecting the Client (after deployment)

```text
https://your-pages-url/?room=XMAS&relay=wss://starlight-relay.<subdomain>.workers.dev
```

## Example `wrangler.toml` (for future standalone deployment)

```toml
name = "starlight-relay"
main = "worker.js"
compatibility_date = "2026-12-01"

[[durable_objects.bindings]]
name = "ROOM_RELAY"
class_name = "RoomRelay"

[[migrations]]
tag = "v1"
new_sqlite_classes = ["RoomRelay"]
```
