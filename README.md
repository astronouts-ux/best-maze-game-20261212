# best-maze-game-20261212

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/astronouts-ux/best-maze-game-20261212/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/astronouts-ux/best-maze-game-20261212/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Embermap — Chart the Hollow**: a lantern-lit maze game for the desktop browser. You are the
cartographer of eight dark chambers. Every corridor you walk inks itself onto your map in ember
light — on the board and on the parchment minimap beside it — while star shards glimmer in the dead
ends, brass keys hide from their barred doors, tide rings fold the Hollow in half, cracked walls
wait to be broken into shortcuts, and wisps patrol the long corridors. Reach the glowing gate;
every run is timed and counted, and time, steps, shards and charted percent all feed your score.

![Embermap mid-run: the lantern cartographer, the ember trail, the gate, and the map filling in](screenshots/1-cover.jpg)

## How to play

- **Walk** with `W A S D` or the arrow keys (hold to keep walking), click any corridor to
  pathfind there, or swipe on a touch screen.
- **Gather star shards** (+150 each) from the dead ends a solver would least like to visit.
- **Fetch the brass key** before the barred door on the gate road; crossing spends it.
- **Step into a tide ring** to arrive at its twin across the chamber.
- **Break a cracked wall** with `Space` (limited charges) where the shortcut pays.
- **Ask the lantern** with `H` for a hint path (−40 pts, limited per chamber).
- **Mind the wisps**: touch one and you are knocked back along your own trail, +5 seconds.
- `R` restarts the chamber, `P` pauses, `M` mutes. Progress and best charts are saved locally.

Eight chambers grow from a 15×11 first ember to the 29×18 Heart of the Hollow, each with its own
palette and a new reason to think: braided loops, doors and keys, portals, wisps, and par times
and step counts to beat for a three-star chart.

## Run it

The game is plain static files with no build step and no network request. Either open
`game/index.html` in a desktop browser, or serve it:

```sh
node serve.ts
# then open http://localhost:8080
```

Hand the entry in the way the grader runs it (Node 22.18 or later):

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

That copies `game/` and `screenshots/` into `out/` and writes `out/dossier.json` with the
vendored make.fun library in `vendor/makefun-game.ts`.

## Layout

- `game/index.html` + `game/style.css` — the page: HUD, board, map panel, overlay screens.
- `game/src/levels.js` — the eight chambers and their themes.
- `game/src/maze.js` — seeded generation, feature placement, pathfinding.
- `game/src/render.js` — canvas drawing: board, lantern light, minimap.
- `game/src/input.js` — keyboard, click-to-move and swipe controls.
- `game/src/audio.js` — synthesized WebAudio sound, no audio files.
- `game/src/hud.js` — HUD chips, objectives, toasts and overlay cards.
- `game/src/demo.js` — the demo cartographer's route planner and screenshot scenes.
- `game/src/main.js` — game state, movement, tools, scoring and screens.
- `main.ts` — the hand-in program; `serve.ts` — a tiny local static server.
- `screenshots/` — four real renders of the game; `shots.json` lists the scenes that made them.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for
cash rewards</sub>
