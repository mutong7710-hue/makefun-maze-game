# Lantern Deep

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/mutong7710-hue/makefun-maze-game/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/mutong7710-hue/makefun-maze-game/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

A lantern-lit maze game that plays offline in desktop Chrome. You carry the
only light in a dark, procedurally generated maze: the corridors around you
glow, the ones you have walked stay dim on your map, and the rest is black.
Find the three lantern shards hidden in the dead ends to unlock the exit
portal, dodge the wardens that patrol the deeper levels, and beat par —
every run is timed and every step is counted.

## How to play

- **Move:** WASD or arrow keys (hold to run), or click a corridor and your
  lantern-bearer pathfinds there.
- **Goal:** collect 3 lantern shards, then reach the glowing EXIT portal.
- **Map:** the sidebar map fills in as you explore; the compass arrow points
  to the nearest shard, then to the exit once it unlocks.
- **Wardens:** from level 3 they patrol and chase on sight. Three hearts;
  a touch costs one.
- **Keys:** `H` hint (shows the route, +5s), `P` pause, `R` restart level,
  `M` mute.
- **Levels:** 8 seeded mazes growing from 11x11 to 25x25, each with its own
  palette. Finish a level for a 1-3 star rating against par steps and time.

## Run it

Serve the `game/` folder with any static file server, or from this repo:

```sh
node serve.ts        # then open http://localhost:8080
```

No network, no build step, no dependencies: `game/index.html` plus the
modules under `game/src/` are the whole game.

## Layout

- `game/index.html` — page shell and HUD
- `game/src/maze.js` — seeded maze generation, BFS routes, dead ends
- `game/src/render.js` — lantern fog, minimap, portal, particles
- `game/src/audio.js` — Web Audio sound effects
- `game/src/main.js` — game state, levels, input, wardens, scoring
- `main.ts` — make.fun hand-in: copies `game/` + `screenshots/` to the
  output directory and writes `dossier.json` via `vendor/makefun-game.ts`
- `screenshots/` — real renders of the game

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
