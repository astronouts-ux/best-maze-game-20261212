// The demo cartographer: an autopilot that charts a chamber the way a good
// player would — detouring for brass keys and star shards before heading for
// the gate. It powers the title screen's "Watch the demo" button, and the
// same route-planning sets up the game's screenshot scenes (?shot=play and
// friends, listed in shots.json), so every screenshot is a real moment of
// the game being played, never a mock-up.

import { crossingKind, edgeKey, findPath } from "./maze.js";

/**
 * Plan a full route through a chamber: a list of cells from the start to the
 * gate that collects every key and shard on the way. Greedy nearest-target
 * routing over the same pathfinder the click-to-move control uses, with a
 * simulated key purse so barred doors open in the right order.
 */
export function planDemoRoute(chamber) {
  const sim = { openDoors: new Set(), broken: new Set(), keysHeld: 0 };
  const keysLeft = new Set(chamber.keys);
  const shardsLeft = new Set(chamber.shards);
  const route = [chamber.start];
  let position = chamber.start;

  const walk = (path) => {
    for (let i = 1; i < path.length; i++) {
      const from = path[i - 1];
      const to = path[i];
      if (crossingKind(chamber, sim, from, to) === "door" && sim.keysHeld > 0) {
        sim.keysHeld--;
        sim.openDoors.add(edgeKey(from, to));
      }
      if (keysLeft.has(to)) {
        keysLeft.delete(to);
        sim.keysHeld++;
      }
      shardsLeft.delete(to);
      route.push(to);
    }
    position = path[path.length - 1];
  };

  for (let guard = 0; guard < 40; guard++) {
    const targets = [...keysLeft, ...shardsLeft];
    if (targets.length === 0) break;
    let best = null;
    for (const target of targets) {
      const path = findPath(chamber, sim, position, target);
      if (path && (!best || path.length < best.length)) best = path;
    }
    if (!best) break;
    walk(best);
  }
  const toGate = findPath(chamber, sim, position, chamber.exit);
  if (toGate) walk(toGate);
  return route;
}

/**
 * Screenshot scenes, driven by the ?shot= query the starter kit's shots.json
 * convention uses. Each scene names a chamber and how far along the demo
 * route to stand, so the four screenshots show the title, a run in full
 * swing, a later chamber with its hint lit, and the win card.
 */
export const SHOT_SCENES = {
  cover: { level: 4, walkShare: 0.44, mode: "playing" },
  title: { level: 2, walkShare: 0.3, mode: "menu" },
  deep: { level: 6, walkShare: 0.4, mode: "playing", hint: true },
  win: { level: 2, walkShare: 1, mode: "won" },
};

export function shotSceneFromQuery(search) {
  const params = new URLSearchParams(search);
  const name = params.get("shot");
  if (!name || !SHOT_SCENES[name]) return null;
  const seed = Number.parseInt(params.get("seed") ?? "1", 10);
  return { name, seed: Number.isFinite(seed) ? seed : 1, ...SHOT_SCENES[name] };
}
