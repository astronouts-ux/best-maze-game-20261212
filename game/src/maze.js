// Maze generation and route-finding for Embermap.
//
// A chamber is a grid of cells with walls on four sides, carved by a
// recursive-backtracker walk and then "braided" (some dead-end walls knocked
// through) so later chambers have loops that punish walking on autopilot.
// Features are placed from the shape of the maze itself: the gate at the
// farthest cell from the start, star shards in the dead ends a solver would
// least like to visit, barred doors across the solution road with their keys
// hidden in branches before them, tide rings joining distant corners, and
// cracked walls whose two sides are a long walk apart — breaking one is a
// real shortcut, not decoration.

export const DIRS = [
  { name: "north", dx: 0, dy: -1, wall: "n", opposite: "s" },
  { name: "east", dx: 1, dy: 0, wall: "e", opposite: "w" },
  { name: "south", dx: 0, dy: 1, wall: "s", opposite: "n" },
  { name: "west", dx: -1, dy: 0, wall: "w", opposite: "e" },
];

/** Small deterministic PRNG so a seed always charts the same chamber. */
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state ^= state << 13;
    state ^= state >>> 17;
    state ^= state << 5;
    state >>>= 0;
    return state / 4294967296;
  };
}

export function cellIndex(cols, x, y) {
  return y * cols + x;
}

export function cellXY(cols, index) {
  return { x: index % cols, y: Math.floor(index / cols) };
}

export function edgeKey(a, b) {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function shuffled(list, rng) {
  const copy = list.slice();
  for (let i = copy.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

/** Carve the bare maze: every cell reachable, walls everywhere else. */
function carveMaze(cols, rows, rng) {
  const cells = [];
  for (let i = 0; i < cols * rows; i++) {
    cells.push({ n: true, e: true, s: true, w: true, seen: false });
  }
  const stack = [0];
  cells[0].seen = true;
  while (stack.length > 0) {
    const current = stack[stack.length - 1];
    const { x, y } = cellXY(cols, current);
    const options = [];
    for (const dir of DIRS) {
      const nx = x + dir.dx;
      const ny = y + dir.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const next = cellIndex(cols, nx, ny);
      if (!cells[next].seen) options.push({ dir, next });
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const { dir, next } = options[Math.floor(rng() * options.length)];
    cells[current][dir.wall] = false;
    cells[next][dir.opposite] = false;
    cells[next].seen = true;
    stack.push(next);
  }
  for (const cell of cells) delete cell.seen;
  return cells;
}

/** Knock through a share of dead-end walls so the maze gains loops. */
function braidMaze(chamber, share, rng) {
  const { cols, rows, cells } = chamber;
  const deadEnds = [];
  for (let i = 0; i < cells.length; i++) {
    const open = DIRS.filter((d) => !cells[i][d.wall]).length;
    if (open === 1) deadEnds.push(i);
  }
  const target = Math.floor(deadEnds.length * share);
  let knocked = 0;
  for (const index of shuffled(deadEnds, rng)) {
    if (knocked >= target) break;
    const { x, y } = cellXY(cols, index);
    const walls = DIRS.filter((d) => {
      const nx = x + d.dx;
      const ny = y + d.dy;
      return cells[index][d.wall] && nx >= 0 && ny >= 0 && nx < cols && ny < rows;
    });
    if (walls.length === 0) continue;
    const dir = walls[Math.floor(rng() * walls.length)];
    const next = cellIndex(cols, x + dir.dx, y + dir.dy);
    cells[index][dir.wall] = false;
    cells[next][dir.opposite] = false;
    knocked++;
  }
}

/**
 * Breadth-first distances over open corridors. `blockedEdges` is a set of
 * edge keys treated as shut (barred doors not yet opened, for placement).
 */
export function bfsDistances(chamber, from, blockedEdges = new Set()) {
  const { cols, rows, cells } = chamber;
  const dist = new Array(cols * rows).fill(-1);
  const prev = new Array(cols * rows).fill(-1);
  const queue = [from];
  dist[from] = 0;
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    const { x, y } = cellXY(cols, current);
    for (const dir of DIRS) {
      if (cells[current][dir.wall]) continue;
      const nx = x + dir.dx;
      const ny = y + dir.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const next = cellIndex(cols, nx, ny);
      if (dist[next] !== -1) continue;
      if (blockedEdges.has(edgeKey(current, next))) continue;
      dist[next] = dist[current] + 1;
      prev[next] = current;
      queue.push(next);
    }
  }
  return { dist, prev };
}

export function pathFromPrev(prev, to) {
  const path = [];
  let current = to;
  while (current !== -1) {
    path.push(current);
    current = prev[current];
  }
  return path.reverse();
}

function deadEndCells(chamber) {
  const ends = [];
  for (let i = 0; i < chamber.cells.length; i++) {
    const open = DIRS.filter((d) => !chamber.cells[i][d.wall]).length;
    if (open === 1) ends.push(i);
  }
  return ends;
}

/**
 * What stands between two neighbouring cells right now:
 * "open", "door" (barred, needs a key), "cracked" (breakable) or "wall".
 */
export function crossingKind(chamber, state, a, b) {
  const key = edgeKey(a, b);
  if (chamber.doors.has(key)) {
    return state.openDoors.has(key) ? "open" : "door";
  }
  if (chamber.cracked.has(key)) {
    return state.broken.has(key) ? "open" : "cracked";
  }
  const { cols } = chamber;
  const pa = cellXY(cols, a);
  const pb = cellXY(cols, b);
  const dir = DIRS.find((d) => pa.x + d.dx === pb.x && pa.y + d.dy === pb.y);
  if (!dir) return "wall";
  return chamber.cells[a][dir.wall] ? "wall" : "open";
}

/**
 * Shortest walkable route from one cell to another, honouring barred doors
 * (passable while a key is held, since crossing spends it), broken walls
 * and tide rings. Returns a list of cells including both ends, or null.
 */
export function findPath(chamber, state, from, to) {
  const { cols, rows } = chamber;
  if (from === to) return [from];
  const prev = new Map([[from, -1]]);
  const queue = [from];
  const visit = (next, current) => {
    if (prev.has(next)) return false;
    prev.set(next, current);
    queue.push(next);
    return next === to;
  };
  for (let head = 0; head < queue.length; head++) {
    const current = queue[head];
    const { x, y } = cellXY(cols, current);
    for (const dir of DIRS) {
      const nx = x + dir.dx;
      const ny = y + dir.dy;
      if (nx < 0 || ny < 0 || nx >= cols || ny >= rows) continue;
      const next = cellIndex(cols, nx, ny);
      const kind = crossingKind(chamber, state, current, next);
      const passable = kind === "open" || (kind === "door" && state.keysHeld > 0);
      if (passable && visit(next, current)) {
        return pathFromPrevMap(prev, to);
      }
    }
    const ring = chamber.portalByCell.get(current);
    if (ring !== undefined && visit(ring, current)) {
      return pathFromPrevMap(prev, to);
    }
  }
  return null;
}

function pathFromPrevMap(prev, to) {
  const path = [];
  let current = to;
  while (current !== -1 && current !== undefined) {
    path.push(current);
    current = prev.get(current);
  }
  return path.reverse();
}

/** Place barred doors across the solution road, keys in branches before them. */
function placeDoorsAndKeys(chamber, solution, count, rng, reserved) {
  const doors = new Map();
  const keys = [];
  if (count === 0) return { doors, keys };
  const fractions = count === 1 ? [0.48] : [0.36, 0.72];
  const doorEdges = [];
  for (const fraction of fractions) {
    let at = Math.floor(solution.length * fraction);
    while (at < solution.length - 2 && doorEdges.some((e) => Math.abs(e.at - at) < 6)) at++;
    const a = solution[at];
    const b = solution[at + 1];
    doorEdges.push({ at, a, b, key: edgeKey(a, b) });
    doors.set(edgeKey(a, b), { a, b });
  }
  // Key i must be reachable with doors before it open and door i still shut,
  // and ideally sits in a dead end off the solution road: a detour worth taking.
  const onSolution = new Set(solution);
  for (let i = 0; i < doorEdges.length; i++) {
    const blocked = new Set(doorEdges.slice(i).map((e) => e.key));
    const { dist } = bfsDistances(chamber, chamber.start, blocked);
    const candidates = deadEndCells(chamber)
      .filter((c) => dist[c] > 4 && !reserved.has(c) && c !== chamber.start && c !== chamber.exit)
      .sort((p, q) => {
        const offP = onSolution.has(p) ? 0 : 1;
        const offQ = onSolution.has(q) ? 0 : 1;
        if (offP !== offQ) return offQ - offP;
        return dist[q] - dist[p] + (rng() - 0.5) * 6;
      });
    const pick = candidates[0] ?? solution[Math.max(1, Math.floor(solution.length * 0.2))];
    keys.push(pick);
    reserved.add(pick);
  }
  return { doors, keys };
}

/** Shards go to the dead ends furthest from the solution road. */
function placeShards(chamber, solution, count, rng, reserved) {
  const onSolution = new Set(solution);
  const { dist } = bfsDistances(chamber, chamber.start);
  const scored = deadEndCells(chamber)
    .filter((c) => !reserved.has(c) && c !== chamber.start && c !== chamber.exit)
    .map((c) => ({ cell: c, score: (onSolution.has(c) ? 0 : 40) + dist[c] + rng() * 14 }))
    .sort((a, b) => b.score - a.score);
  const shards = [];
  for (const { cell } of scored) {
    if (shards.length >= count) break;
    const p = cellXY(chamber.cols, cell);
    const tooClose = shards.some((other) => {
      const q = cellXY(chamber.cols, other);
      return Math.abs(p.x - q.x) + Math.abs(p.y - q.y) < 5;
    });
    if (!tooClose) {
      shards.push(cell);
      reserved.add(cell);
    }
  }
  return shards;
}

/** Tide rings join two cells that are a long walk apart. */
function placePortals(chamber, count, rng, reserved) {
  const portals = [];
  const portalByCell = new Map();
  const corners = [
    cellIndex(chamber.cols, 0, 0),
    cellIndex(chamber.cols, chamber.cols - 1, 0),
    cellIndex(chamber.cols, 0, chamber.rows - 1),
    cellIndex(chamber.cols, chamber.cols - 1, chamber.rows - 1),
  ].filter((c) => !reserved.has(c) && c !== chamber.start && c !== chamber.exit);
  const pool = shuffled([...corners, ...deadEndCells(chamber)], rng)
    .filter((c, i, all) => all.indexOf(c) === i)
    .filter((c) => !reserved.has(c) && c !== chamber.start && c !== chamber.exit);
  for (let i = 0; i < count && pool.length >= 2; i++) {
    const a = pool.shift();
    const { dist } = bfsDistances(chamber, a);
    pool.sort((p, q) => dist[q] - dist[p]);
    const b = pool.shift();
    if (b === undefined || dist[b] < 10) break;
    portals.push({ a, b });
    portalByCell.set(a, b);
    portalByCell.set(b, a);
    reserved.add(a);
    reserved.add(b);
  }
  return { portals, portalByCell };
}

/** Cracked walls: solid edges whose two sides are far apart on foot. */
function placeCracked(chamber, count, rng) {
  const cracked = new Map();
  if (count === 0) return cracked;
  const { cols, rows, cells } = chamber;
  const candidates = [];
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const index = cellIndex(cols, x, y);
      for (const dir of [DIRS[1], DIRS[2]]) { // east and south: each edge once
        const nx = x + dir.dx;
        const ny = y + dir.dy;
        if (nx >= cols || ny >= rows) continue;
        if (!cells[index][dir.wall]) continue;
        const next = cellIndex(cols, nx, ny);
        const { dist } = bfsDistances(chamber, index);
        if (dist[next] >= 9) {
          candidates.push({ a: index, b: next, saving: dist[next] + rng() * 8, x, y });
        }
      }
    }
  }
  candidates.sort((p, q) => q.saving - p.saving);
  for (const cand of candidates) {
    if (cracked.size >= count) break;
    const near = [...cracked.values()].some((other) => {
      const p = cellXY(cols, other.a);
      return Math.abs(p.x - cand.x) + Math.abs(p.y - cand.y) < 6;
    });
    if (!near) cracked.set(edgeKey(cand.a, cand.b), { a: cand.a, b: cand.b });
  }
  return cracked;
}

/** Wisps patrol a stretch of the solution road, so they matter. */
function placeWisps(solution, count) {
  const wisps = [];
  const spans = count === 1 ? [[0.38, 0.68]] : [[0.24, 0.46], [0.58, 0.84]];
  for (let i = 0; i < count; i++) {
    const [fromF, toF] = spans[i];
    const from = Math.floor(solution.length * fromF);
    const to = Math.max(from + 4, Math.floor(solution.length * toF));
    wisps.push({
      path: solution.slice(from, to),
      at: 0,
      direction: 1,
      speed: 1.55 + i * 0.25,
      phase: i * 2.1,
    });
  }
  return wisps;
}

/**
 * Build one chamber for a level definition and seed. The same seed always
 * builds the same chamber, which is what makes demo and screenshot scenes
 * reproducible.
 */
export function generateChamber(level, seed) {
  const rng = makeRng(seed);
  const { cols, rows } = level;
  const chamber = {
    cols,
    rows,
    cells: carveMaze(cols, rows, rng),
    start: cellIndex(cols, 0, rows - 1),
    exit: 0,
    doors: new Map(),
    keys: [],
    shards: [],
    portals: [],
    portalByCell: new Map(),
    cracked: new Map(),
    wisps: [],
    solution: [],
  };
  braidMaze(chamber, level.braid, rng);

  const { dist, prev } = bfsDistances(chamber, chamber.start);
  let farthest = chamber.start;
  for (let i = 0; i < dist.length; i++) {
    if (dist[i] > dist[farthest]) farthest = i;
  }
  chamber.exit = farthest;
  chamber.solution = pathFromPrev(prev, chamber.exit);

  const reserved = new Set([chamber.start, chamber.exit]);
  const { doors, keys } = placeDoorsAndKeys(chamber, chamber.solution, level.doors, rng, reserved);
  chamber.doors = doors;
  chamber.keys = keys;
  chamber.shards = placeShards(chamber, chamber.solution, level.shards, rng, reserved);
  const { portals, portalByCell } = placePortals(chamber, level.portals, rng, reserved);
  chamber.portals = portals;
  chamber.portalByCell = portalByCell;
  chamber.cracked = placeCracked(chamber, level.cracked, rng);
  chamber.wisps = placeWisps(chamber.solution, level.wisps);
  return chamber;
}
