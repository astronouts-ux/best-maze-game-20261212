// Embermap — Chart the Hollow. You are the cartographer of eight dark
// chambers: walk the corridors and they ink themselves onto your map in
// ember light; gather the star shards hiding in dead ends, fetch brass keys
// for the barred doors, fold the Hollow through tide rings, break cracked
// walls into shortcuts, and slip past the wisps to the glowing gate. Every
// run is timed and counted — steps, seconds, shards and charted percent all
// feed the score — and each chamber is bigger and trickier than the last.
//
// This module runs the game: state, movement, tools, scoring and screens.
// Generation lives in maze.js, drawing in render.js, input in input.js,
// sound in audio.js, the page chrome in hud.js and the demo route in demo.js.

import { LEVELS, levelAt } from "./levels.js";
import { DIRS, cellXY, crossingKind, edgeKey, findPath, generateChamber } from "./maze.js";
import { boardGeometry, cellAtPoint, cellCenter, drawBoard, drawMinimap } from "./render.js";
import { Input } from "./input.js";
import { SoundBank } from "./audio.js";
import { Hud, formatTime } from "./hud.js";
import { planDemoRoute, shotSceneFromQuery } from "./demo.js";

const WALK_CELLS_PER_SECOND = 7.6;
const SAVE_KEY = "embermap-progress-v1";

const boardCanvas = document.getElementById("board");
const minimapCanvas = document.getElementById("minimap");
const boardCtx = boardCanvas.getContext("2d");
const minimapCtx = minimapCanvas.getContext("2d");
const sound = new SoundBank();

function loadProgress() {
  try {
    const raw = window.localStorage.getItem(SAVE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      return { unlocked: parsed.unlocked ?? 0, best: parsed.best ?? {} };
    }
  } catch {
    /* storage unavailable: play without saving */
  }
  return { unlocked: 0, best: {} };
}

function saveProgress() {
  try {
    window.localStorage.setItem(SAVE_KEY, JSON.stringify({ unlocked: game.unlocked, best: game.best }));
  } catch {
    /* ignore */
  }
}

const progress = loadProgress();
const shot = shotSceneFromQuery(window.location.search);

const game = {
  mode: "menu", // menu | playing | paused | won | demo
  levelIndex: 0,
  level: levelAt(0),
  chamber: null,
  seedBase: shot ? shot.seed * 7919 + 13 : (Date.now() % 90000) + 1000,
  player: { cell: 0, x: 0, y: 0, facing: 1, moving: false },
  explored: new Set(),
  trail: [],
  shardsLeft: new Set(),
  keysLeft: new Set(),
  keysTaken: 0,
  state: { openDoors: new Set(), broken: new Set(), keysHeld: 0 },
  breakCharges: 0,
  hintsLeft: 0,
  hintsUsed: 0,
  elapsed: 0,
  steps: 0,
  score: 0,
  wispHits: 0,
  hintPath: null,
  hintUntil: 0,
  particles: [],
  shake: 0,
  wispViews: [],
  targetCell: -1,
  invulnerableUntil: 0,
  soundOn: true,
  unlocked: Math.min(progress.unlocked, LEVELS.length - 1),
  best: progress.best,
  demoRun: false,
  shotMode: Boolean(shot),
};

// Movement bookkeeping kept out of the render-facing state.
const move = {
  queue: [],
  from: null,
  to: null,
  t: 0,
  duration: 1 / WALK_CELLS_PER_SECOND,
  timerStarted: false,
  portalGuard: -1,
  lastObjectiveAt: 0,
};

const hud = new Hud({
  onPrimary: () => primaryAction(),
  onDemo: () => startDemo(),
  onHint: () => useHint(),
  onBreak: () => breakCrackedWall(),
  onRestart: () => restartChamber(),
  onPause: () => togglePause(),
  onMute: () => toggleSound(),
  onMenu: () => showMenu(),
  onPickLevel: (index) => {
    sound.wake();
    startLevel(index);
  },
});

const input = new Input(
  boardCanvas,
  (px, py) => (game.chamber ? cellAtPoint(game.chamber, px, py) : -1),
  {
    onAnyGesture: () => sound.wake(),
    onDirection: (direction) => {
      if (game.mode === "demo") takeOverFromDemo();
      if (game.mode !== "playing") return;
      move.queue.length = 0;
      game.targetCell = -1;
      tryStep(direction);
    },
    onCellClick: (cell) => {
      if (game.mode === "demo") takeOverFromDemo();
      if (game.mode === "playing") walkToCell(cell);
    },
    onBreak: () => {
      if (game.mode === "playing") breakCrackedWall();
    },
    onHint: () => {
      if (game.mode === "playing") useHint();
    },
    onRestart: () => {
      if (game.mode === "playing" || game.mode === "paused" || game.mode === "won") restartChamber();
    },
    onPause: () => togglePause(),
    onMute: () => toggleSound(),
    onConfirm: () => {
      if (game.mode === "menu" || game.mode === "paused" || game.mode === "won") primaryAction();
    },
  },
);

// ---------------------------------------------------------------- chambers

function startLevel(index, options = {}) {
  game.levelIndex = Math.max(0, Math.min(LEVELS.length - 1, index));
  game.level = levelAt(game.levelIndex);
  const seed = game.seedBase + game.levelIndex * 104729;
  game.chamber = generateChamber(game.level, seed);
  // Par is measured from this chamber's own solution road, so it stays fair
  // whatever the seed carved: a brisk walk with a shard detour or two.
  game.parSteps = Math.round(game.chamber.solution.length * 1.3);
  game.parSeconds = Math.round(game.chamber.solution.length * 0.75) + 15;
  const start = cellXY(game.chamber.cols, game.chamber.start);
  game.player = { cell: game.chamber.start, x: start.x, y: start.y, facing: 1, moving: false };
  game.explored = new Set();
  game.trail = [game.chamber.start];
  game.shardsLeft = new Set(game.chamber.shards);
  game.keysLeft = new Set(game.chamber.keys);
  game.keysTaken = 0;
  game.state = { openDoors: new Set(), broken: new Set(), keysHeld: 0 };
  game.breakCharges = game.level.breakCharges;
  game.hintsLeft = game.level.hints;
  game.hintsUsed = 0;
  game.elapsed = 0;
  game.steps = 0;
  game.wispHits = 0;
  game.hintPath = null;
  game.hintUntil = 0;
  game.particles = [];
  game.shake = 0;
  game.targetCell = -1;
  game.invulnerableUntil = 0;
  game.demoRun = Boolean(options.demo);
  move.queue.length = 0;
  move.from = null;
  move.to = null;
  move.timerStarted = false;
  move.portalGuard = -1;
  input.clearHeld();
  revealAround(game.chamber.start);
  refreshWispViews(performance.now());
  game.mode = options.demo ? "demo" : "playing";
  hud.hideOverlay();
  hud.showObjectives(game);
  hud.showBest(game);
  updateScore();
  hud.update(game);
}

function restartChamber() {
  sound.wake();
  startLevel(game.levelIndex);
  hud.toast(`${game.level.name} — chart it again`);
}

function revealAround(cell) {
  const { chamber } = game;
  game.explored.add(cell);
  const { x, y } = cellXY(chamber.cols, cell);
  for (const dir of DIRS) {
    if (chamber.cells[cell][dir.wall]) continue;
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (nx < 0 || ny < 0 || nx >= chamber.cols || ny >= chamber.rows) continue;
    game.explored.add(ny * chamber.cols + nx);
  }
}

// ---------------------------------------------------------------- movement

function neighbourIn(cell, directionName) {
  const dir = DIRS.find((d) => d.name === directionName);
  const { x, y } = cellXY(game.chamber.cols, cell);
  const nx = x + dir.dx;
  const ny = y + dir.dy;
  if (nx < 0 || ny < 0 || nx >= game.chamber.cols || ny >= game.chamber.rows) return -1;
  return ny * game.chamber.cols + nx;
}

function tryStep(directionName) {
  if (move.to !== null) return false;
  const dir = DIRS.find((d) => d.name === directionName);
  if (dir.dx !== 0) game.player.facing = dir.dx;
  const target = neighbourIn(game.player.cell, directionName);
  if (target < 0) return false;
  const kind = crossingKind(game.chamber, game.state, game.player.cell, target);
  if (kind === "wall") {
    sound.bump();
    game.shake = Math.max(game.shake, 2.2);
    return false;
  }
  if (kind === "cracked") {
    sound.bump();
    game.shake = Math.max(game.shake, 2.2);
    hud.toast(game.breakCharges > 0
      ? `Cracked wall — press Space to break it (${game.breakCharges} left)`
      : "Cracked wall — no breaks left in this chamber");
    return false;
  }
  if (kind === "door") {
    if (game.state.keysHeld <= 0) {
      sound.bump();
      game.shake = Math.max(game.shake, 3);
      hud.toast("Barred door — find the brass key first");
      return false;
    }
    openDoor(game.player.cell, target);
  }
  beginMove(target);
  return true;
}

function beginMove(target) {
  move.from = game.player.cell;
  move.to = target;
  move.t = 0;
  move.timerStarted = true;
  game.player.moving = true;
  const from = cellXY(game.chamber.cols, move.from);
  const to = cellXY(game.chamber.cols, target);
  if (to.x !== from.x) game.player.facing = Math.sign(to.x - from.x);
}

function openDoor(a, b) {
  game.state.keysHeld--;
  game.state.openDoors.add(edgeKey(a, b));
  sound.door();
  const geo = boardGeometry(game.chamber);
  const pa = cellCenter(geo, game.chamber.cols, a);
  const pb = cellCenter(geo, game.chamber.cols, b);
  burst((pa.px + pb.px) / 2, (pa.py + pb.py) / 2, "#ffd166", 22, 130);
  hud.toast("The barred door grinds open");
  hud.showObjectives(game);
}

function walkToCell(cell) {
  if (cell === game.player.cell) return;
  // Clicking the cell beyond a cracked wall breaks it, if a charge remains.
  const kind = crossingKind(game.chamber, game.state, game.player.cell, cell);
  const adjacent = Math.abs(cellXY(game.chamber.cols, cell).x - game.player.x)
    + Math.abs(cellXY(game.chamber.cols, cell).y - game.player.y) === 1;
  if (adjacent && kind === "cracked" && game.breakCharges > 0) {
    breakCrackedWall(cell);
  }
  const path = findPath(game.chamber, game.state, game.player.cell, cell);
  if (!path || path.length < 2) {
    hud.toast("No route there yet — a door or wall is in the way");
    sound.bump();
    return;
  }
  move.queue = path.slice(1);
  game.targetCell = cell;
  if (move.to === null) advanceQueue();
}

function advanceQueue() {
  while (move.queue.length > 0 && move.to === null) {
    const next = move.queue.shift();
    const kind = crossingKind(game.chamber, game.state, game.player.cell, next);
    if (kind === "door") {
      if (game.state.keysHeld <= 0) {
        move.queue.length = 0;
        game.targetCell = -1;
        hud.toast("Barred door — find the brass key first");
        return;
      }
      openDoor(game.player.cell, next);
    } else if (kind !== "open") {
      // A tide ring jump arrives as a non-adjacent queue entry; anything
      // else unexpected ends the walk rather than clipping through stone.
      const ring = game.chamber.portalByCell.get(game.player.cell);
      if (ring !== next) {
        move.queue.length = 0;
        game.targetCell = -1;
        return;
      }
    }
    beginMove(next);
  }
  if (move.queue.length === 0 && move.to === null) game.targetCell = -1;
}

/** Everything that happens when the cartographer arrives on a cell. */
function arriveCell(cell, options = {}) {
  game.player.cell = cell;
  const pos = cellXY(game.chamber.cols, cell);
  game.player.x = pos.x;
  game.player.y = pos.y;
  game.player.moving = false;
  if (!options.instant) game.steps++;
  revealAround(cell);
  if (game.trail[game.trail.length - 1] !== cell) game.trail.push(cell);
  if (game.trail.length > 900) game.trail.splice(0, game.trail.length - 900);

  const geo = boardGeometry(game.chamber);
  const centre = cellCenter(geo, game.chamber.cols, cell);

  if (game.shardsLeft.has(cell)) {
    game.shardsLeft.delete(cell);
    if (!options.instant) {
      sound.shard();
      burst(centre.px, centre.py, "#ffd166", 26, 170);
      hud.toast(`Star shard! ${game.level.shards - game.shardsLeft.size} of ${game.level.shards}`);
    }
    hud.showObjectives(game);
  }
  if (game.keysLeft.has(cell)) {
    game.keysLeft.delete(cell);
    game.keysTaken++;
    game.state.keysHeld++;
    if (!options.instant) {
      sound.key();
      burst(centre.px, centre.py, "#f2c14e", 20, 140);
      hud.toast("Brass key in hand — find the barred door");
    }
    hud.showObjectives(game);
  }

  const ring = game.chamber.portalByCell.get(cell);
  if (ring !== undefined && move.portalGuard !== cell && !options.instant) {
    move.portalGuard = ring;
    if (!options.instant) sound.portal();
    burst(centre.px, centre.py, "#b388ff", 30, 190);
    const landing = cellXY(game.chamber.cols, ring);
    game.player.cell = ring;
    game.player.x = landing.x;
    game.player.y = landing.y;
    revealAround(ring);
    game.trail.push(ring);
    const landingCentre = cellCenter(geo, game.chamber.cols, ring);
    burst(landingCentre.px, landingCentre.py, "#7ef0d4", 30, 190);
    hud.toast("The tide ring folds the Hollow…");
    // Any queued route was planned through the ring; keep walking it.
    move.queue = move.queue.filter((queued) => queued !== ring);
  } else if (ring === undefined) {
    move.portalGuard = -1;
  }

  updateScore();
  if (cell === game.chamber.exit && (game.mode === "playing" || game.mode === "demo")) {
    finishChamber();
  }
}

// ------------------------------------------------------------------- tools

function useHint() {
  if (game.mode !== "playing" && game.mode !== "demo") return;
  if (game.hintsLeft <= 0) {
    hud.toast("No hints left — trust your map");
    return;
  }
  let path = findPath(game.chamber, game.state, game.player.cell, game.chamber.exit);
  let goal = "the gate";
  if (!path) {
    // The gate road is barred: point at the nearest key instead.
    for (const key of game.keysLeft) {
      const toKey = findPath(game.chamber, game.state, game.player.cell, key);
      if (toKey && (!path || toKey.length < path.length)) {
        path = toKey;
        goal = "the brass key";
      }
    }
  }
  if (!path) {
    hud.toast("The lantern gutters — no route to show");
    return;
  }
  game.hintsLeft--;
  game.hintsUsed++;
  game.hintPath = path;
  game.hintUntil = performance.now() + 4500;
  sound.hint();
  hud.toast(`The lantern shows the way to ${goal} (−40 pts)`);
  updateScore();
  hud.update(game);
}

function breakCrackedWall(towardCell = -1) {
  if (game.mode !== "playing" && game.mode !== "demo") return false;
  if (game.breakCharges <= 0) {
    hud.toast("No wall-breaks left in this chamber");
    return false;
  }
  const options = [];
  for (const dir of DIRS) {
    const target = neighbourIn(game.player.cell, dir.name);
    if (target < 0) continue;
    if (crossingKind(game.chamber, game.state, game.player.cell, target) === "cracked") {
      options.push({ target, facing: dir.dx === game.player.facing && dir.dy === 0 });
    }
  }
  if (options.length === 0) {
    hud.toast("No cracked wall beside you — stand next to one");
    return false;
  }
  const pick = options.find((o) => o.target === towardCell)
    ?? options.find((o) => o.facing)
    ?? options[0];
  game.state.broken.add(edgeKey(game.player.cell, pick.target));
  game.breakCharges--;
  sound.crack();
  game.shake = Math.max(game.shake, 7);
  const geo = boardGeometry(game.chamber);
  const pa = cellCenter(geo, game.chamber.cols, game.player.cell);
  const pb = cellCenter(geo, game.chamber.cols, pick.target);
  burst((pa.px + pb.px) / 2, (pa.py + pb.py) / 2, "#c9b8ff", 34, 210);
  hud.toast(`Wall broken — a shortcut opens (${game.breakCharges} left)`);
  hud.showObjectives(game);
  hud.update(game);
  return true;
}

// ------------------------------------------------------------------ scoring

function computeScore() {
  const { level } = game;
  const shardsTaken = level.shards - game.shardsLeft.size;
  const charted = game.explored.size / game.chamber.cells.length;
  const timeBonus = Math.max(0, game.parSeconds - game.elapsed) * 8;
  const stepBonus = Math.max(0, game.parSteps - game.steps) * 4;
  const total = 500
    + shardsTaken * 150
    + Math.round(charted * 200)
    + Math.round(timeBonus)
    + stepBonus
    - game.hintsUsed * 40
    - game.wispHits * 75;
  return Math.max(100, total);
}

function updateScore() {
  if (game.chamber) game.score = computeScore();
}

function starRating() {
  const shardsTaken = game.level.shards - game.shardsLeft.size;
  if (shardsTaken === game.level.shards && game.elapsed <= game.parSeconds * 1.2 && game.wispHits === 0) return 3;
  if (shardsTaken >= Math.ceil(game.level.shards / 2) || game.elapsed <= game.parSeconds * 1.7) return 2;
  return 1;
}

function finishChamber() {
  game.mode = "won";
  move.queue.length = 0;
  game.targetCell = -1;
  updateScore();
  sound.win();
  const geo = boardGeometry(game.chamber);
  const gate = cellCenter(geo, game.chamber.cols, game.chamber.exit);
  const colors = ["#ffd166", "#3fd8c7", "#ff6b8a", "#b388ff", "#7ef0d4"];
  colors.forEach((color, i) => {
    window.setTimeout(() => burst(gate.px, gate.py - 30, color, 42, 260), i * 130);
  });

  const stars = starRating();
  const shardsTaken = game.level.shards - game.shardsLeft.size;
  const charted = Math.round((game.explored.size / game.chamber.cells.length) * 100);
  const isLast = game.levelIndex === LEVELS.length - 1;

  if (!game.demoRun && !game.shotMode) {
    const previous = game.best[game.levelIndex];
    if (!previous || game.score > previous.score) {
      game.best[game.levelIndex] = { score: game.score, time: game.elapsed, steps: game.steps };
    }
    game.unlocked = Math.max(game.unlocked, Math.min(LEVELS.length - 1, game.levelIndex + 1));
    saveProgress();
  }

  const starRow = `<div class="stars">${"★".repeat(stars)}<span class="dim">${"★".repeat(3 - stars)}</span></div>`;
  const stats = `${starRow}
    <div class="stat"><b>${formatTime(game.elapsed)}</b><span>Time · par ${formatTime(game.parSeconds)}</span></div>
    <div class="stat"><b>${game.steps}</b><span>Steps · par ${game.parSteps}</span></div>
    <div class="stat"><b>◆ ${shardsTaken}/${game.level.shards}</b><span>Star shards</span></div>
    <div class="stat"><b>${charted}%</b><span>Chamber charted</span></div>
    <div class="stat"><b>${game.score.toLocaleString("en-US")}</b><span>Score</span></div>`;

  hud.showOverlay({
    kicker: game.demoRun ? "The demo cartographer" : `Chamber ${game.levelIndex + 1} charted`,
    title: isLast && !game.demoRun ? "The Hollow is mapped!" : "Gate reached!",
    text: isLast && !game.demoRun
      ? "Eight chambers, one ember map. The Hollow has no dark corners left — replay any chamber to beat your best chart."
      : `${game.level.name} is inked in ember. ${shardsTaken === game.level.shards
        ? "Every shard found — a flawless chart."
        : "Shards still glimmer in the dead ends, if you dare the detour."}`,
    stats,
    primaryLabel: isLast ? "Chart it again" : `Next: ${levelAt(game.levelIndex + 1).name}`,
    showDemo: false,
    levelGrid: { unlocked: game.unlocked, best: game.best },
  });
  hud.showObjectives(game);
  hud.showBest(game);
  hud.update(game);
}

// ------------------------------------------------------------------- screens

function showMenu() {
  game.mode = "menu";
  move.queue.length = 0;
  game.targetCell = -1;
  input.clearHeld();
  const nextLevel = Math.min(game.unlocked, LEVELS.length - 1);
  hud.showOverlay({
    kicker: "A lantern, a map, eight dark chambers",
    title: "Embermap",
    text: "You are the cartographer of the Hollow. Every corridor you walk is inked onto your "
      + "map in ember light. Gather the star shards, mind the wisps, and reach the glowing "
      + "gate before your lantern gutters.",
    primaryLabel: game.unlocked > 0 ? `Continue: ${levelAt(nextLevel).name}` : "Begin charting",
    showDemo: true,
    levelGrid: { unlocked: game.unlocked, best: game.best },
  });
  hud.update(game);
}

function primaryAction() {
  sound.wake();
  if (game.mode === "menu") {
    startLevel(Math.min(game.unlocked, LEVELS.length - 1));
  } else if (game.mode === "paused") {
    game.mode = "playing";
    hud.hideOverlay();
    hud.update(game);
  } else if (game.mode === "won") {
    const next = game.levelIndex + 1;
    startLevel(next < LEVELS.length ? next : game.levelIndex);
  }
}

function togglePause() {
  if (game.mode === "playing" || game.mode === "demo") {
    game.mode = "paused";
    hud.showOverlay({
      kicker: game.level.name,
      title: "Paused",
      text: "The lantern waits. Your map so far is safe in ember — resume when ready, "
        + "or pick another chamber below.",
      primaryLabel: "Resume charting",
      showDemo: false,
      levelGrid: { unlocked: game.unlocked, best: game.best },
    });
  } else if (game.mode === "paused") {
    primaryAction();
  }
  hud.update(game);
}

function toggleSound() {
  game.soundOn = !game.soundOn;
  sound.setEnabled(game.soundOn);
  hud.toast(game.soundOn ? "Sound on" : "Sound off");
  hud.update(game);
}

// ---------------------------------------------------------------------- demo

function startDemo() {
  sound.wake();
  const demoLevel = Math.min(4, LEVELS.length - 1);
  startLevel(demoLevel, { demo: true });
  const route = planDemoRoute(game.chamber);
  move.queue = route.slice(1);
  move.timerStarted = true;
  advanceQueue();
  hud.toast("Demo — the cartographer at work. Press any direction to take over");
}

function takeOverFromDemo() {
  game.mode = "playing";
  game.demoRun = false;
  move.queue.length = 0;
  game.targetCell = -1;
  hud.toast("Your lantern now — chart on!");
}

// ------------------------------------------------------------------ particles

function burst(x, y, color, count, speed) {
  for (let i = 0; i < count; i++) {
    const angle = Math.random() * Math.PI * 2;
    const velocity = (0.25 + Math.random() * 0.75) * speed;
    game.particles.push({
      x, y,
      vx: Math.cos(angle) * velocity,
      vy: Math.sin(angle) * velocity - speed * 0.35,
      size: 1.6 + Math.random() * 3.2,
      color,
      life: 0.55 + Math.random() * 0.75,
      maxLife: 1.3,
    });
  }
  if (game.particles.length > 420) game.particles.splice(0, game.particles.length - 420);
}

function updateParticles(dt) {
  for (const p of game.particles) {
    p.life -= dt;
    p.x += p.vx * dt;
    p.y += p.vy * dt;
    p.vy += 320 * dt;
    p.vx *= 1 - 1.6 * dt;
  }
  game.particles = game.particles.filter((p) => p.life > 0);
}

// ---------------------------------------------------------------------- wisps

function refreshWispViews(now) {
  game.wispViews = game.chamber.wisps.map((wisp) => {
    const index = Math.max(0, Math.min(wisp.path.length - 1, Math.floor(wisp.at)));
    const nextIndex = Math.max(0, Math.min(wisp.path.length - 1, index + Math.sign(wisp.direction)));
    const next = wisp.path[nextIndex];
    const here = cellXY(game.chamber.cols, wisp.path[index]);
    const there = cellXY(game.chamber.cols, next);
    const frac = wisp.at - Math.floor(wisp.at);
    return {
      x: here.x + (there.x - here.x) * frac,
      y: here.y + (there.y - here.y) * frac,
      phase: wisp.phase,
      now,
    };
  });
}

function updateWisps(dt, now) {
  for (const wisp of game.chamber.wisps) {
    wisp.at += wisp.direction * wisp.speed * dt;
    if (wisp.at >= wisp.path.length - 1) {
      wisp.at = wisp.path.length - 1;
      wisp.direction = -1;
    } else if (wisp.at <= 0) {
      wisp.at = 0;
      wisp.direction = 1;
    }
  }
  refreshWispViews(now);

  if (game.mode !== "playing" || game.shotMode || now < game.invulnerableUntil) return;
  for (const view of game.wispViews) {
    const dx = view.x - game.player.x;
    const dy = view.y - game.player.y;
    if (dx * dx + dy * dy < 0.2) {
      wispTouch(now);
      break;
    }
  }
}

function wispTouch(now) {
  game.wispHits++;
  game.elapsed += 5;
  game.invulnerableUntil = now + 2600;
  game.shake = Math.max(game.shake, 9);
  sound.wisp();
  move.queue.length = 0;
  move.to = null;
  game.targetCell = -1;
  // Knocked back along your own trail — a wrong turn that costs.
  const back = game.trail[Math.max(0, game.trail.length - 8)] ?? game.chamber.start;
  const pos = cellXY(game.chamber.cols, back);
  const geo = boardGeometry(game.chamber);
  const centre = cellCenter(geo, game.chamber.cols, game.player.cell);
  burst(centre.px, centre.py, "#9fd8ff", 30, 200);
  game.player.cell = back;
  game.player.x = pos.x;
  game.player.y = pos.y;
  game.player.moving = false;
  hud.toast("A wisp! Knocked back along your trail, +5 seconds");
  updateScore();
  hud.showObjectives(game);
}

// ------------------------------------------------------------------ main loop

let lastFrame = performance.now();
let frameGeneration = 0;

/**
 * Schedule the next frame on requestAnimationFrame, with a timer fallback:
 * a hidden or headless page may never paint, and the lantern should keep
 * walking regardless. Whichever fires first runs the frame; the other is
 * disowned by the generation counter.
 */
function scheduleFrame() {
  const generation = ++frameGeneration;
  let done = false;
  const run = (now) => {
    if (done || generation !== frameGeneration) return;
    done = true;
    frame(now);
  };
  requestAnimationFrame(run);
  window.setTimeout(() => run(performance.now()), 100);
}

function frame(now) {
  // rAF timestamps and performance.now() can disagree by a hair when the
  // fallback timer interleaves; never let time run backwards.
  const dt = Math.max(0, Math.min(0.12, (now - lastFrame) / 1000));
  lastFrame = Math.max(lastFrame, now);

  if ((game.mode === "playing" || game.mode === "demo") && move.timerStarted && !game.shotMode) {
    game.elapsed += dt;
    updateScore();
  }

  // Walking tween between cells.
  if (move.to !== null && game.mode !== "paused") {
    move.t += dt / move.duration;
    const from = cellXY(game.chamber.cols, move.from);
    const to = cellXY(game.chamber.cols, move.to);
    const eased = move.t >= 1 ? 1 : move.t;
    game.player.x = from.x + (to.x - from.x) * eased;
    game.player.y = from.y + (to.y - from.y) * eased;
    if (move.t >= 1) {
      const arrived = move.to;
      move.to = null;
      move.from = null;
      sound.step();
      arriveCell(arrived);
      if (game.mode === "playing" || game.mode === "demo") {
        if (move.queue.length > 0) advanceQueue();
        else if (game.mode === "playing") {
          const held = input.heldDirection();
          if (held) tryStep(held);
        }
      }
    }
  } else if (game.mode === "playing" && move.to === null) {
    const held = input.heldDirection();
    if (held) tryStep(held);
  }

  if (game.mode !== "paused") {
    updateWisps(dt, now);
    updateParticles(dt);
  }
  game.shake = Math.max(0, game.shake - dt * 26);

  if (now - move.lastObjectiveAt > 600) {
    move.lastObjectiveAt = now;
    hud.showObjectives(game);
  }
  hud.update(game);
  drawBoard(boardCtx, game, now);
  drawMinimap(minimapCtx, game, now);
  scheduleFrame();
}

// ------------------------------------------------------------- screenshot kit

/**
 * Set up a ?shot= scene: stand partway along the demo route with the map
 * inked, the clock running and the shards gathered, exactly as a real run
 * would look at that moment. Used for the entry's screenshots (shots.json).
 */
function applyShotScene(scene) {
  // A returning cartographer's progress, so menus and win cards agree with
  // the chamber on screen: earlier chambers unlocked and starred.
  game.unlocked = scene.mode === "won"
    ? Math.min(LEVELS.length - 1, scene.level + 1)
    : scene.level;
  game.best = {};
  for (let i = 0; i < scene.level; i++) {
    game.best[i] = { score: 1180 + i * 149, time: 82 + i * 13, steps: 124 + i * 19 };
  }
  startLevel(scene.level);
  const route = planDemoRoute(game.chamber);
  const walkCount = Math.max(1, Math.floor(route.length * scene.walkShare));
  let previous = route[0];
  for (let i = 1; i < walkCount; i++) {
    const cell = route[i];
    if (crossingKind(game.chamber, game.state, previous, cell) === "door" && game.state.keysHeld > 0) {
      game.state.keysHeld--;
      game.state.openDoors.add(edgeKey(previous, cell));
    }
    game.steps++;
    arriveCell(cell, { instant: true });
    previous = cell;
    if (game.mode === "won") break;
  }
  game.elapsed = Math.round(game.steps * 0.42 + game.levelIndex * 5);
  move.timerStarted = true;

  // Stand the wisps where a viewer can see them patrol.
  for (const wisp of game.chamber.wisps) {
    let nearest = 0;
    let bestDistance = Infinity;
    wisp.path.forEach((cell, i) => {
      const pos = cellXY(game.chamber.cols, cell);
      const distance = Math.abs(pos.x - game.player.x) + Math.abs(pos.y - game.player.y);
      if (distance < bestDistance && distance > 2) {
        bestDistance = distance;
        nearest = i;
      }
    });
    wisp.at = nearest;
  }
  refreshWispViews(performance.now());

  if (scene.hint) {
    const path = findPath(game.chamber, game.state, game.player.cell, game.chamber.exit)
      ?? [...game.keysLeft].map((key) => findPath(game.chamber, game.state, game.player.cell, key)).find(Boolean);
    if (path) {
      game.hintPath = path;
      game.hintUntil = performance.now() + 120000;
      game.hintsLeft = Math.max(0, game.hintsLeft - 1);
      game.hintsUsed = 1;
    }
  }
  updateScore();
  hud.showObjectives(game);
  hud.showBest(game);
  hud.update(game);

  if (scene.mode === "menu") {
    showMenu();
    game.mode = "menu";
  } else if (scene.mode === "won") {
    // Re-run the win card with a believable clock, whether the walk above
    // already reached the gate or stopped a step short of it.
    game.elapsed = Math.round(game.parSeconds * 0.84);
    game.mode = "playing";
    finishChamber();
    game.best[scene.level] = { score: game.score, time: game.elapsed, steps: game.steps };
    hud.showBest(game);
  }
}

// ---------------------------------------------------------------------- boot

if (shot) {
  applyShotScene(shot);
} else {
  startLevel(0);
  showMenu();
}
scheduleFrame();
