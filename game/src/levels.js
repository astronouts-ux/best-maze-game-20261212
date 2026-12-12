// The eight chambers of the Hollow. Each one is bigger than the last and
// adds a reason to think: braided loops that punish autopilot, a barred door
// whose key hides in a dead end, tide rings, cracked shortcuts and wisps
// that patrol the corridors. A theme repaints the stone, the floor and the
// lantern light so every chamber reads as its own place in a screenshot.

export const LEVELS = [
  {
    name: "First Ember",
    cols: 15, rows: 11, braid: 0.04,
    shards: 3, doors: 0, portals: 0, cracked: 0, breakCharges: 0, wisps: 0, hints: 3,
    intro: "Learn the lantern. Ink the corridors, take the shards, find the gate.",
    theme: {
      floorA: "#1b2350", floorB: "#171e45", floorLit: "#2c3568",
      wallTop: "#4a57a8", wallFace: "#2c3674", wallEdge: "#7787e0",
      trail: "#ffb347", glow: "255,179,71", accent: "#ffd166",
    },
  },
  {
    name: "Mosslight Stair",
    cols: 17, rows: 12, braid: 0.08,
    shards: 3, doors: 0, portals: 0, cracked: 2, breakCharges: 1, wisps: 0, hints: 3,
    intro: "Cracked walls hide shortcuts. Spend your one break where it pays.",
    theme: {
      floorA: "#14302c", floorB: "#102723", floorLit: "#1f4a41",
      wallTop: "#2f7d6b", wallFace: "#1c5246", wallEdge: "#63c7ab",
      trail: "#ffd166", glow: "255,209,102", accent: "#3fd8c7",
    },
  },
  {
    name: "The Barred Door",
    cols: 19, rows: 13, braid: 0.08,
    shards: 3, doors: 1, portals: 0, cracked: 2, breakCharges: 1, wisps: 0, hints: 3,
    intro: "The gate road is barred. The brass key waits in a dead end.",
    theme: {
      floorA: "#2a1c44", floorB: "#221639", floorLit: "#3d2a63",
      wallTop: "#6a4fa3", wallFace: "#472f78", wallEdge: "#a583e0",
      trail: "#ffb347", glow: "255,179,71", accent: "#b388ff",
    },
  },
  {
    name: "Tide Rings",
    cols: 21, rows: 14, braid: 0.1,
    shards: 4, doors: 1, portals: 1, cracked: 3, breakCharges: 2, wisps: 0, hints: 3,
    intro: "Step into a tide ring and the Hollow folds. Where will you land?",
    theme: {
      floorA: "#10283f", floorB: "#0d2034", floorLit: "#1a3d5e",
      wallTop: "#2e6ea8", wallFace: "#1d4c78", wallEdge: "#6db3e8",
      trail: "#7ef0d4", glow: "126,240,212", accent: "#4fc3f7",
    },
  },
  {
    name: "Wisp Hollow",
    cols: 23, rows: 15, braid: 0.1,
    shards: 4, doors: 1, portals: 1, cracked: 3, breakCharges: 2, wisps: 1, hints: 3,
    intro: "A wisp drifts the long corridors. Touch it and lose five seconds.",
    theme: {
      floorA: "#2e1a2e", floorB: "#251425", floorLit: "#452845",
      wallTop: "#8a4a7d", wallFace: "#5e2f56", wallEdge: "#c983b8",
      trail: "#ffd166", glow: "255,209,102", accent: "#ff6b8a",
    },
  },
  {
    name: "Ember Vaults",
    cols: 25, rows: 16, braid: 0.12,
    shards: 5, doors: 2, portals: 1, cracked: 4, breakCharges: 2, wisps: 1, hints: 2,
    intro: "Two barred doors, two keys. Chart carefully or walk in circles.",
    theme: {
      floorA: "#33200f", floorB: "#2a1a0c", floorLit: "#4d3115",
      wallTop: "#a86a2e", wallFace: "#75471c", wallEdge: "#e0a35c",
      trail: "#7ef0d4", glow: "255,170,80", accent: "#ffb347",
    },
  },
  {
    name: "The Long Dark",
    cols: 27, rows: 17, braid: 0.12,
    shards: 5, doors: 2, portals: 2, cracked: 4, breakCharges: 3, wisps: 2, hints: 2,
    intro: "Two wisps, two rings, and a map that only fills where you dare.",
    theme: {
      floorA: "#141a33", floorB: "#10152a", floorLit: "#222b52",
      wallTop: "#46548f", wallFace: "#2c3766", wallEdge: "#7d8fd0",
      trail: "#ffb347", glow: "255,179,71", accent: "#9fd8ff",
    },
  },
  {
    name: "Heart of the Hollow",
    cols: 29, rows: 18, braid: 0.14,
    shards: 6, doors: 2, portals: 2, cracked: 5, breakCharges: 3, wisps: 2, hints: 2,
    intro: "Everything the Hollow taught you, in one last great chamber.",
    theme: {
      floorA: "#26143d", floorB: "#1e1032", floorLit: "#3a2059",
      wallTop: "#7d4fc0", wallFace: "#552f8c", wallEdge: "#b58fe8",
      trail: "#ffd166", glow: "255,209,102", accent: "#ff8a3d",
    },
  },
];

export function levelAt(index) {
  return LEVELS[Math.max(0, Math.min(LEVELS.length - 1, index))];
}
