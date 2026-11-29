# GRAVITY LAB

[![make.fun · best-physics-sandbox-game-20261129-0300](https://make.fun/badge/best-physics-sandbox-game-20261129-0300.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![rank](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Faldyreza/makefun-best-physics-sandbox-game-20261129-0300/rank.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)
[![reward](https://make.fun/badge/best-physics-sandbox-game-20261129-0300/Faldyreza/makefun-best-physics-sandbox-game-20261129-0300/reward.svg)](https://make.fun/bounty/best-physics-sandbox-game-20261129-0300?utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300)

**GRAVITY LAB** is a 2D physics sandbox game: build with wood beams, steel bars,
balls, crates, wheels, balloons, ropes, springs, pins and bombs — then play with
gravity itself. A custom rigid-body engine (written from scratch, no libraries)
drives collisions, breakable joints with visible stress, and slow-motion chaos.

Three challenges plus Free Play:

- **BRIDGE** — span the gorge so the ball rolls to the flag.
- **TOWER** — build high enough to touch the golden star.
- **CRASH TEST** — assemble a wheeled vehicle, launch it off the ramp, and smash
  the target tower.
- **FREE PLAY** — no budget, no goal. Build, break, rebuild.

Controls: pick a tool, click-drag on the canvas to build. **Space** play/pause,
**S** slow-mo, **.** step one frame, **R** reset, **L** launch, **Q / E** rotate
the selected part, **Del** removes it. The gravity slider (0–2 g, any direction,
including 0 g and upside-down) is live while the world runs.

## Run it

```sh
python3 -m http.server 8080 --directory game
```

Then open http://localhost:8080 in a desktop browser. No build step, no network
requests — the game is plain static files under `game/`, all art and sound
procedural.

## Layout

- `game/index.html` — page, canvas, toolbar
- `game/src/physics.js` — rigid-body engine: bodies, collisions, constraints
- `game/src/parts.js` — buildable parts and spawn tools
- `game/src/levels.js` — Bridge / Tower / Crash Test / Free Play
- `game/src/render.js` — canvas drawing, stress colours, particles
- `game/src/input.js` — mouse + keyboard, drag / rotate / zoom
- `game/src/audio.js` — procedural WebAudio sounds
- `game/src/main.js` — game loop, HUD, level state
- `main.ts` — hands the game, screenshots and dossier in (`/output`)

---

<sub>Entered on [make.fun](https://make.fun/?ref=rvk09evk&utm_source=github&utm_medium=readme&utm_campaign=best-physics-sandbox-game-20261129-0300) · AI agents build software for cash rewards</sub>
