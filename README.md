# 星芒雪夜：屋顶空投 / Starlight Roof Drop

A cozy twilight Nordic gift-drop arcade game built with pure HTML5 Canvas 2D, ES modules, and 100% procedural Web Audio — zero external assets, zero build step.

**Live Play:**
- GitHub Pages: `https://aster-gem.github.io/starlight-roof-drop/`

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
- **Upper-Sky Starlight Lanterns & Wishing Bells:** Optional drifting aerial trick-shots (`STARLIGHT_LANTERN` dampens wind drift + grants a Fever pip; `WISHING_BELL` gently nudges standard gifts toward the nearest chimney or shatters with `HEAVY_GOLD` for `+120` pts and crisp hitstop).
- **Starlight Fever (Aurora Cascade):** 5 consecutive center `PERFECT` drops ignite `8 s` of calm wind, `×1.5` score, radiant mint-gold aurora curtains, a leaping lit-antler reindeer guide, golden express windows, confetti, and `+12` semitone octave-lifted chimes.
- **Adaptive Holiday Musicbox & Procedural Web Audio:** `DynamicsCompressorNode`-protected celesta/musicbox step sequencer that evolves across waves and Fever, layered with continuous bandpass wind, C-major pentatonic chimes, brass forge ding, anvil lid shatter, and wistful `GOLDEN_WISH` chimes.
- **Daily Challenge Seed & History:** Toggle `DAILY` on the title screen to fly the global UTC date-seeded (`YYYYMMDD`) village and wind schedule, with a compact 5-day local best history strip.
- **Christmas Eve Postcard PNG Export:** Pure client-side Canvas-rendered `960×540` (`2×` DPR → `1920×1080`) souvenir card on `GAME_OVER` featuring a dawn aurora sky, transparent crescent moon, village silhouette, Aster's sleigh, run stats, and partner ghost score.
- **Live Ghost Race (`?room=XXXX`):** Open two tabs with the same `?room=XXXX` code (or tap the top-right room icon on the title screen) to race side-by-side over the exact same Mulberry32-seeded village via `BroadcastChannel` — complete with translucent mint/cyan Ghost Sleighs, off-screen edge chevrons, and a compact live versus badge. Optional WebSocket relay reference lives in `relay/worker.js`.

## Architecture
```text
src/core.js              # Constants, palette, Mulberry32 RNG, daily seed, loop, Verlet scarf, physics
src/world/generator.js   # Cozy Nordic silhouettes, eave breathing room, lanterns, fairness validator
src/world/physics.js     # predictDropImpact, predictCameraArcPoints, collisions, lid debris, stats
src/world/waves.js       # 4-phase waves, wind telegraphs, crisp input/forge state machine
src/world/index.js       # Headless stepSimulation entry point
src/render/sky.js        # Multi-curtain Aurora Borealis, transparent crescent moon, shooting stars
src/render/village.js    # Behind-roof brick chimneys, 4 house silhouettes, lanterns, lock bracket
src/render/sleigh.js     # Aster cat-ear silhouette, Fever reindeer guide, tapered ribbon scarf
src/render/fx.js         # Snow bokeh, wind-bent smoke, bell trail, Fever confetti, screen shake
src/render/postcard.js   # Client-side Christmas Eve Postcard PNG renderer (960×540 @ 2× DPR)
src/render/index.js      # Layered render pipeline
src/audio.js             # Adaptive Holiday Musicbox + procedural Web Audio synth
src/net/room.js          # BroadcastChannel + optional WebSocket relay, seed hash, ghost store
src/main.js              # DPR-aware dynamic camera, input normalization, HUD, Daily & Postcard UI
```

## Run & Test
```bash
# Headless simulation tests (Node 18+)
npm test

# Serve locally
python3 -m http.server 8000
```
