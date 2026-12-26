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
| Quick emotes (`✦` / `♥` / `♪`) | `1` / `2` / `3` or bottom-left buttons | Floating pill above dock |
| Pause / Mute | `P` / `Esc` and `M` | Top-right SVG buttons |

## Highlights
- **Honest Camera-Space Aiming:** Live camera-relative dotted guide stub aligns with real falling gifts while true world-space trajectory prediction drives the catch-window lock bracket on oncoming chimney rims.
- **4-Phase Waves & Dynamic Micro-Weather:** `QUIET_VILLAGE` → `GUSTY_RIDGE` → `FESTIVAL_RUSH` → `DAWN_BREATHER` with `2.0 s` wind telegraphs plus deterministic 30-second micro-weather setpieces (`SILVER_STARFALL`, `CHIMNEY_RUSH` with pulsing golden chain rims, and `POLAR_SQUALL` with gradient-tapered diagonal snowsheets and `+50` `HEAVY_GOLD` wind-breaker bonuses).
- **Dawn Finale & Breathing Endless Mode:** Survive 3 full cycles for a musical harp-arpeggiated Christmas Eve sunrise resolution (`DAWN_COMPLETE`), or continue into Endless mode where the sky gently cycles back into starry midnight twilight.
- **Co-op Twin-Sleigh & Gift-Echo Rebound Catch (`?room=XXXX&coop=1`):** Race or cooperate over identical Mulberry32-seeded villages via `BroadcastChannel` or optional WebSocket relay (`relay/worker.js`). Charge the 5-pip Star-Bridge for `AURORA_NOVA`, and catch a partner's roof-bounced cyan-gold Echo Gift (`+150` pts, `+1` Star-Bridge charge).
- **Upper-Sky Lanterns & Wishing Bells:** Optional aerial trick-shots (`STARLIGHT_LANTERN` dampens drift + grants a Fever pip; `WISHING_BELL` nudges standard gifts toward open chimneys or shatters with `HEAVY_GOLD` for `+120` pts).
- **Zero-Monetization Keepsake Liveries & PB Ghost Replay:** Unlock `STARLIGHT_GOLD`, `FROST_MINT_REINDEER`, and `VELVET_BERRY` locally via milestones (broadcast to partner ghost sleighs!). Solo/Daily runs also record a lightweight quantized Personal Best ghost replay (`~6 Hz`) to race against without touching live room peers.
- **Quick Emotes & Tactile Mobile Haptics:** Emit floating `✦` / `♥` / `♪` glyphs with soft procedural chimes and rate-limited room broadcast, paired with mute-gated micro-vibration pulses on supported mobile devices.
- **Daily Challenge & Christmas Eve Postcard PNG:** Global UTC date-seeded (`YYYYMMDD`) village with 5-day history strip and client-side `960×540` (`2×` DPR → `1920×1080`) souvenir postcard export on `GAME_OVER`.

## Architecture
```text
src/core.js              # Constants, palette, Mulberry32 RNG, daily seed, liveries, emotes, Verlet scarf
src/world/generator.js   # Nordic house silhouettes, lanterns, fairness validator
src/world/physics.js     # Trajectory prediction, collisions, lid debris, Echo Gifts, stats
src/world/waves.js       # Waves, micro-weather setpieces, dawn/endless cycle, input/forge state machine
src/world/index.js       # Headless stepSimulation entry point
src/render/sky.js        # Aurora Borealis curtains, crescent moon, shooting stars, dawn palette
src/render/village.js    # Brick chimneys, golden chain rims, 4 house styles, lanterns, lock bracket
src/render/sleigh.js     # Aster cat-ear silhouette, keepsake liveries, Fever reindeer, ghost sleighs
src/render/fx.js         # Gradient snowsheets, Echo Gift halos, emotes, confetti, smoke, shake
src/render/postcard.js   # Client-side Christmas Eve Postcard PNG renderer
src/render/index.js      # Layered render pipeline
src/audio.js             # Adaptive Holiday Musicbox + Dawn cadence + procedural Web Audio synth
src/haptics.js           # Safe, mute-gated navigator.vibrate micro-pulses
src/pb_ghost.js          # Quantized localStorage Personal Best ghost recorder & interpolator
src/net/room.js          # BroadcastChannel + optional WebSocket relay, sanitization, rate-limited emotes
src/main.js              # DPR-aware dynamic camera, input normalization, HUD, Daily, Emotes, Postcard
```

## Verify Locally
```bash
# Run all headless unit tests (Node 18+)
node --test tests/*.test.mjs

# Serve locally
python3 -m http.server 8000
```
