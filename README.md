# 星芒雪夜：屋顶空投 / Starlight Roof Drop

A cozy twilight Nordic gift-drop arcade game built with pure HTML5 Canvas 2D, ES modules, and 100% procedural Web Audio — zero external assets, zero build step.

**Live Play:**
- GitHub Pages: `https://aster-gem.github.io/starlight-roof-drop/`
- Cloudflare Pages: `https://starlight-roof-drop.pages.dev/`

## Controls
| Action | Desktop | Mobile Portrait |
| :--- | :--- | :--- |
| Steer sleigh | `A` / `D` or `←` / `→` | Bottom-left drag rail |
| Quick drop (`STANDARD_RED` / `STAR_ORNAMENT`) | Tap `Space` / `S` / `↓` / Left-Click | Tap bottom-right button |
| Heavy drop (`HEAVY_GOLD`, shatters `CLOSED_LID`) | Hold `≥ 0.15 s` (auto-fires at `1.5 s`) or instant `Shift` / Right-Click | Hold bottom-right button |
| Pause / Mute | `P` / `Esc` and `M` | Top-right SVG buttons |

## Highlights
- **Honest Camera-Space Aiming:** Live camera-relative dotted guide stub aligns with real falling gifts while true world-space trajectory prediction drives the diegetic catch-window lock bracket on the oncoming chimney rim.
- **4-Phase Night-Delivery Waves:** `QUIET_VILLAGE` → `GUSTY_RIDGE` → `FESTIVAL_RUSH` → `DAWN_BREATHER` with `2.0 s` wind telegraphs echoed by the 8-node Verlet scarf and billowing chimney smoke.
- **Starlight Fever (Aurora Cascade):** 5 consecutive center `PERFECT` drops ignite `8 s` of calm wind, `×1.5` score, radiant mint-gold aurora curtains, golden express windows, confetti, and `+12` semitone octave-lifted chimes.
- **Procedural Web Audio:** `DynamicsCompressorNode`-protected synth with continuous bandpass wind bed, C-major pentatonic combo chimes, brass forge ding, anvil lid shatter, crystal ornament pings, and wistful `GOLDEN_WISH` chimes.
- **Live Ghost Race (`?room=XXXX`):** Open two tabs with the same `?room=XXXX` code (or tap the top-right room icon on the title screen) to race side-by-side over the exact same Mulberry32-seeded village via `BroadcastChannel` — complete with translucent mint/cyan Ghost Sleighs, off-screen edge chevrons, and a compact live versus badge. Optional WebSocket relay reference lives in `relay/worker.js`.

## Architecture
```text
src/core.js              # Constants, palette, Mulberry32 RNG, loop, Verlet scarf, shared gift physics
src/world/generator.js   # Cozy Nordic silhouettes, eave breathing room, fairness validator
src/world/physics.js     # predictDropImpact, predictCameraArcPoints, collisions, lid debris
src/world/waves.js       # 4-phase waves, wind telegraphs, crisp input/forge state machine
src/world/index.js       # Headless stepSimulation entry point
src/render/sky.js        # Multi-curtain Aurora Borealis, transparent crescent moon, parallax pines
src/render/village.js    # Behind-roof brick chimneys, 4 house silhouettes, fairy lights, lock bracket
src/render/sleigh.js     # Aster cat-ear silhouette, prow lantern cone, tapered ribbon scarf
src/render/fx.js         # Snow bokeh, wind-bent chimney smoke, bell trail, Fever confetti, shake
src/render/index.js      # Layered render pipeline
src/audio.js             # Procedural Web Audio synth
src/net/room.js          # BroadcastChannel + optional WebSocket relay, seed hash, ghost store
src/main.js              # DPR-aware dynamic camera, input normalization, HUD & overlays
```

## Run & Test
```bash
# Headless simulation tests (Node 18+)
npm test

# Serve locally
python3 -m http.server 8000
```
