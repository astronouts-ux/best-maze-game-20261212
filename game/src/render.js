// Drawing Embermap. The board is one canvas: stone walls with a lit top edge
// and a shadowed face, floor tiles that brighten as they are charted, an
// ember trail where the cartographer has walked, and a lantern glow that
// follows the player without ever hiding the maze — the whole chamber stays
// readable at a glance, which is the point of a map. The side minimap is the
// same idea in miniature: blank parchment that fills in as you explore.

import { DIRS, cellXY, edgeKey } from "./maze.js";

const BOARD_W = 920;
const BOARD_H = 640;

export function boardGeometry(chamber) {
  const margin = 30;
  const cell = Math.min((BOARD_W - margin * 2) / chamber.cols, (BOARD_H - margin * 2) / chamber.rows);
  const width = cell * chamber.cols;
  const height = cell * chamber.rows;
  return {
    cell,
    originX: (BOARD_W - width) / 2,
    originY: (BOARD_H - height) / 2,
    width,
    height,
  };
}

export function cellCenter(geo, cols, index) {
  const { x, y } = cellXY(cols, index);
  return { px: geo.originX + (x + 0.5) * geo.cell, py: geo.originY + (y + 0.5) * geo.cell };
}

/** Which cell a board-canvas point falls in, or -1 outside the maze. */
export function cellAtPoint(chamber, px, py) {
  const geo = boardGeometry(chamber);
  const x = Math.floor((px - geo.originX) / geo.cell);
  const y = Math.floor((py - geo.originY) / geo.cell);
  if (x < 0 || y < 0 || x >= chamber.cols || y >= chamber.rows) return -1;
  return y * chamber.cols + x;
}

function hash01(n) {
  let x = (n * 2654435761) >>> 0;
  x ^= x >>> 15;
  return (x >>> 0) / 4294967296;
}

function drawBackdrop(ctx, theme, now) {
  const grad = ctx.createRadialGradient(BOARD_W / 2, BOARD_H * 0.42, 80, BOARD_W / 2, BOARD_H / 2, 640);
  grad.addColorStop(0, "#18204a");
  grad.addColorStop(1, "#090d21");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, BOARD_W, BOARD_H);
  // Drifting dust motes in the lantern dark.
  for (let i = 0; i < 70; i++) {
    const x = hash01(i * 3 + 1) * BOARD_W;
    const y = (hash01(i * 3 + 2) * BOARD_H + now * 0.006 * (0.4 + hash01(i))) % BOARD_H;
    const twinkle = 0.25 + 0.55 * Math.abs(Math.sin(now * 0.001 + i * 1.7));
    ctx.fillStyle = `rgba(${theme.glow},${(0.16 * twinkle).toFixed(3)})`;
    ctx.beginPath();
    ctx.arc(x, y, 1 + hash01(i * 7) * 1.6, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawFloor(ctx, game, geo) {
  const { chamber, level, explored } = game;
  const theme = level.theme;
  const { cell } = geo;
  // Stone slab under the whole chamber.
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.beginPath();
  ctx.roundRect(geo.originX - 12, geo.originY - 10, geo.width + 24, geo.height + 26, 18);
  ctx.fill();
  for (let y = 0; y < chamber.rows; y++) {
    for (let x = 0; x < chamber.cols; x++) {
      const index = y * chamber.cols + x;
      const px = geo.originX + x * cell;
      const py = geo.originY + y * cell;
      const charted = explored.has(index);
      ctx.fillStyle = charted ? theme.floorLit : (x + y) % 2 === 0 ? theme.floorA : theme.floorB;
      ctx.fillRect(px, py, cell + 0.5, cell + 0.5);
      if (charted) {
        ctx.fillStyle = `rgba(${theme.glow},0.13)`;
        ctx.fillRect(px, py, cell + 0.5, cell + 0.5);
      }
      // A worn stone fleck or two per tile, fixed by position.
      const fleck = hash01(index * 13 + 5);
      if (fleck > 0.55) {
        ctx.fillStyle = charted ? "rgba(255,255,255,0.10)" : "rgba(255,255,255,0.045)";
        ctx.beginPath();
        ctx.arc(px + cell * (0.25 + fleck * 0.5), py + cell * (0.3 + hash01(index) * 0.45), Math.max(1, cell * 0.045), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
}

function drawTrail(ctx, game, geo) {
  const { chamber, trail, level } = game;
  if (trail.length < 2) return;
  // Only the recent route glows, fading behind the cartographer like cooling
  // embers; the charted floor itself remembers the rest.
  const recent = trail.slice(-150);
  ctx.save();
  ctx.strokeStyle = level.theme.trail;
  ctx.lineWidth = Math.max(2.4, geo.cell * 0.12);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.setLineDash([0.1, geo.cell * 0.34]);
  for (let i = 1; i < recent.length; i++) {
    const a = cellCenter(geo, chamber.cols, recent[i - 1]);
    const b = cellCenter(geo, chamber.cols, recent[i]);
    if (Math.abs(a.px - b.px) + Math.abs(a.py - b.py) > geo.cell * 1.6) continue; // tide-ring jump
    ctx.globalAlpha = 0.06 + 0.34 * (i / recent.length);
    ctx.beginPath();
    ctx.moveTo(a.px, a.py);
    ctx.lineTo(b.px, b.py);
    ctx.stroke();
  }
  ctx.restore();
}

function wallSegments(chamber) {
  const segments = [];
  const { cols, rows, cells } = chamber;
  for (let y = 0; y < rows; y++) {
    for (let x = 0; x < cols; x++) {
      const index = y * cols + x;
      if (cells[index].n) segments.push({ x1: x, y1: y, x2: x + 1, y2: y, a: index, b: y > 0 ? index - cols : -1 });
      if (cells[index].w) segments.push({ x1: x, y1: y, x2: x, y2: y + 1, a: index, b: x > 0 ? index - 1 : -1 });
      if (y === rows - 1 && cells[index].s) segments.push({ x1: x, y1: y + 1, x2: x + 1, y2: y + 1, a: index, b: -1 });
      if (x === cols - 1 && cells[index].e) segments.push({ x1: x + 1, y1: y, x2: x + 1, y2: y + 1, a: index, b: -1 });
    }
  }
  return segments;
}

function drawWalls(ctx, game, geo, now) {
  const { chamber, level, explored, state } = game;
  const theme = level.theme;
  const thickness = Math.max(5, geo.cell * 0.27);
  const segments = wallSegments(chamber);
  const px = (v) => geo.originX + v * geo.cell;
  const py = (v) => geo.originY + v * geo.cell;

  const strokeAll = (style, width, dy) => {
    ctx.strokeStyle = style;
    ctx.lineWidth = width;
    ctx.lineCap = "round";
    ctx.beginPath();
    for (const s of segments) {
      ctx.moveTo(px(s.x1), py(s.y1) + dy);
      ctx.lineTo(px(s.x2), py(s.y2) + dy);
    }
    ctx.stroke();
  };
  // Shadowed face first, then the lit top: a hint of height.
  strokeAll(theme.wallFace, thickness, thickness * 0.42);
  strokeAll(theme.wallTop, thickness, 0);
  strokeAll(theme.wallEdge, Math.max(1.6, thickness * 0.22), -thickness * 0.3);

  // Charted walls catch the ember light.
  ctx.save();
  ctx.strokeStyle = `rgba(${theme.glow},0.35)`;
  ctx.lineWidth = Math.max(2, thickness * 0.34);
  ctx.lineCap = "round";
  ctx.beginPath();
  for (const s of segments) {
    if (explored.has(s.a) || (s.b >= 0 && explored.has(s.b))) {
      ctx.moveTo(px(s.x1), py(s.y1) - thickness * 0.3);
      ctx.lineTo(px(s.x2), py(s.y2) - thickness * 0.3);
    }
  }
  ctx.stroke();
  ctx.restore();

  // Cracked walls: paler stone with a dark fracture, pulsing when the
  // cartographer stands beside one with a break to spend.
  for (const { a, b } of chamber.cracked.values()) {
    if (state.broken.has(edgeKey(a, b))) continue;
    const pa = cellXY(chamber.cols, a);
    const pb = cellXY(chamber.cols, b);
    const mx = geo.originX + ((pa.x + pb.x) / 2 + 0.5) * geo.cell;
    const my = geo.originY + ((pa.y + pb.y) / 2 + 0.5) * geo.cell;
    const vertical = pa.x !== pb.x;
    const half = geo.cell * 0.5;
    const beside = game.player.cell === a || game.player.cell === b;
    const pulse = beside && game.breakCharges > 0 ? 0.55 + 0.45 * Math.sin(now * 0.008) : 0.25;
    ctx.save();
    ctx.strokeStyle = `rgba(214,196,255,${pulse.toFixed(3)})`;
    ctx.lineWidth = thickness * 0.8;
    ctx.lineCap = "round";
    ctx.beginPath();
    if (vertical) {
      ctx.moveTo(mx, my - half);
      ctx.lineTo(mx, my + half);
    } else {
      ctx.moveTo(mx - half, my);
      ctx.lineTo(mx + half, my);
    }
    ctx.stroke();
    ctx.strokeStyle = "rgba(24,16,48,0.9)";
    ctx.lineWidth = Math.max(1.6, geo.cell * 0.06);
    ctx.beginPath();
    const jag = geo.cell * 0.16;
    if (vertical) {
      ctx.moveTo(mx - jag, my - half * 0.8);
      ctx.lineTo(mx + jag, my - half * 0.25);
      ctx.lineTo(mx - jag * 0.7, my + half * 0.3);
      ctx.lineTo(mx + jag * 0.6, my + half * 0.85);
    } else {
      ctx.moveTo(mx - half * 0.8, my - jag);
      ctx.lineTo(mx - half * 0.25, my + jag);
      ctx.lineTo(mx + half * 0.3, my - jag * 0.7);
      ctx.lineTo(mx + half * 0.85, my + jag * 0.6);
    }
    ctx.stroke();
    ctx.restore();
  }
}

function drawDoors(ctx, game, geo, now) {
  const { chamber, state } = game;
  for (const { a, b } of chamber.doors.values()) {
    const pa = cellXY(chamber.cols, a);
    const pb = cellXY(chamber.cols, b);
    const mx = geo.originX + ((pa.x + pb.x) / 2 + 0.5) * geo.cell;
    const my = geo.originY + ((pa.y + pb.y) / 2 + 0.5) * geo.cell;
    const vertical = pa.x !== pb.x;
    const half = geo.cell * 0.52;
    const open = state.openDoors.has(edgeKey(a, b));
    ctx.save();
    ctx.translate(mx, my);
    if (!vertical) ctx.rotate(Math.PI / 2);
    if (open) {
      ctx.fillStyle = "rgba(255,209,102,0.20)";
      ctx.fillRect(-geo.cell * 0.16, -half, geo.cell * 0.32, half * 2);
    } else {
      // Barred gate across the corridor: frame, bars, and a brass lock.
      ctx.fillStyle = "#241a3d";
      ctx.fillRect(-geo.cell * 0.2, -half, geo.cell * 0.4, half * 2);
      ctx.strokeStyle = "#d9a441";
      ctx.lineWidth = Math.max(2, geo.cell * 0.07);
      ctx.strokeRect(-geo.cell * 0.2, -half, geo.cell * 0.4, half * 2);
      ctx.strokeStyle = "#8f9bd0";
      ctx.lineWidth = Math.max(2.4, geo.cell * 0.09);
      for (let i = -1; i <= 1; i++) {
        ctx.beginPath();
        ctx.moveTo(i * geo.cell * 0.13, -half);
        ctx.lineTo(i * geo.cell * 0.13, half);
        ctx.stroke();
      }
      const glow = 0.6 + 0.4 * Math.sin(now * 0.005);
      ctx.fillStyle = `rgba(255,209,102,${glow.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(0, 0, geo.cell * 0.17, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "#5e3c07";
      ctx.beginPath();
      ctx.arc(0, -geo.cell * 0.03, geo.cell * 0.055, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(-geo.cell * 0.03, 0, geo.cell * 0.06, geo.cell * 0.1);
    }
    ctx.restore();
  }
}

function labelPill(ctx, x, y, text, fill, ink = "#0b0f22") {
  // Keep the label on the board even when the gate sits in a corner cell.
  x = Math.max(48, Math.min(BOARD_W - 48, x));
  y = Math.max(17, Math.min(BOARD_H - 17, y));
  ctx.save();
  ctx.font = "700 11px 'Segoe UI', Arial, sans-serif";
  const w = ctx.measureText(text).width + 16;
  ctx.fillStyle = fill;
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 10, w, 20, 10);
  ctx.fill();
  ctx.fillStyle = ink;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, x, y + 0.5);
  ctx.restore();
}

function drawGate(ctx, game, geo, now) {
  const { chamber } = game;
  const { px, py } = cellCenter(geo, chamber.cols, chamber.exit);
  const cell = geo.cell;
  const pulse = 0.5 + 0.5 * Math.sin(now * 0.004);
  ctx.save();
  // Light spilling from the way out.
  const spill = ctx.createRadialGradient(px, py, 2, px, py, cell * 2.1);
  spill.addColorStop(0, `rgba(63,216,199,${(0.34 + pulse * 0.14).toFixed(3)})`);
  spill.addColorStop(1, "rgba(63,216,199,0)");
  ctx.fillStyle = spill;
  ctx.beginPath();
  ctx.arc(px, py, cell * 2.1, 0, Math.PI * 2);
  ctx.fill();
  // Arch: two pillars and a glowing doorway.
  const w = cell * 0.72;
  const h = cell * 0.92;
  const doorGrad = ctx.createLinearGradient(px, py - h / 2, px, py + h / 2);
  doorGrad.addColorStop(0, "#eafffa");
  doorGrad.addColorStop(0.55, "#5ee8d4");
  doorGrad.addColorStop(1, "#1d9e8c");
  ctx.fillStyle = doorGrad;
  ctx.beginPath();
  ctx.moveTo(px - w / 2, py + h / 2);
  ctx.lineTo(px - w / 2, py - h * 0.12);
  ctx.quadraticCurveTo(px, py - h * 0.78, px + w / 2, py - h * 0.12);
  ctx.lineTo(px + w / 2, py + h / 2);
  ctx.closePath();
  ctx.fill();
  ctx.strokeStyle = "#d8fff4";
  ctx.lineWidth = Math.max(2, cell * 0.07);
  ctx.stroke();
  ctx.fillStyle = "#123c38";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.roundRect(px + side * w * 0.56 - cell * 0.09, py - h * 0.34, cell * 0.18, h * 0.84, cell * 0.06);
    ctx.fill();
  }
  // Rising motes inside the doorway.
  ctx.fillStyle = "rgba(255,255,255,0.85)";
  for (let i = 0; i < 5; i++) {
    const t = (now * 0.00035 + i * 0.2) % 1;
    const mx = px + Math.sin(i * 2.4 + now * 0.002) * w * 0.24;
    const my = py + h * 0.42 - t * h * 0.8;
    ctx.globalAlpha = 1 - t;
    ctx.beginPath();
    ctx.arc(mx, my, Math.max(1.2, cell * 0.045), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  labelPill(ctx, px, py - h * 0.72, "EXIT", "#3fd8c7");
  ctx.restore();
}

function drawStartCamp(ctx, game, geo) {
  const { chamber } = game;
  const { px, py } = cellCenter(geo, chamber.cols, chamber.start);
  const cell = geo.cell;
  ctx.save();
  ctx.fillStyle = "rgba(255,179,71,0.16)";
  ctx.beginPath();
  ctx.roundRect(px - cell * 0.4, py - cell * 0.3, cell * 0.8, cell * 0.62, cell * 0.14);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,179,71,0.55)";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // A little pennant marking where the chart began.
  ctx.strokeStyle = "#e8ecff";
  ctx.lineWidth = Math.max(1.6, cell * 0.05);
  ctx.beginPath();
  ctx.moveTo(px - cell * 0.24, py + cell * 0.26);
  ctx.lineTo(px - cell * 0.24, py - cell * 0.34);
  ctx.stroke();
  ctx.fillStyle = "#ff6b8a";
  ctx.beginPath();
  ctx.moveTo(px - cell * 0.24, py - cell * 0.34);
  ctx.lineTo(px + cell * 0.14, py - cell * 0.24);
  ctx.lineTo(px - cell * 0.24, py - cell * 0.13);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawShardsAndKeys(ctx, game, geo, now) {
  const { chamber, shardsLeft, keysLeft } = game;
  const cell = geo.cell;
  for (const index of shardsLeft) {
    const { px, py } = cellCenter(geo, chamber.cols, index);
    const bob = Math.sin(now * 0.004 + index) * cell * 0.07;
    const r = cell * 0.3;
    ctx.save();
    ctx.translate(px, py + bob);
    const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 2.2);
    glow.addColorStop(0, "rgba(255,209,102,0.5)");
    glow.addColorStop(1, "rgba(255,209,102,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.rotate(Math.sin(now * 0.0022 + index * 1.3) * 0.35);
    const grad = ctx.createLinearGradient(0, -r, 0, r);
    grad.addColorStop(0, "#fff3c4");
    grad.addColorStop(0.5, "#ffd166");
    grad.addColorStop(1, "#e09a2b");
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.moveTo(0, -r);
    ctx.lineTo(r * 0.62, 0);
    ctx.lineTo(0, r);
    ctx.lineTo(-r * 0.62, 0);
    ctx.closePath();
    ctx.fill();
    ctx.strokeStyle = "#fff8e1";
    ctx.lineWidth = 1.6;
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    ctx.beginPath();
    ctx.moveTo(0, -r * 0.55);
    ctx.lineTo(r * 0.3, 0);
    ctx.lineTo(0, r * 0.55);
    ctx.lineTo(-r * 0.3, 0);
    ctx.closePath();
    ctx.fill();
    ctx.restore();
  }
  for (const index of keysLeft) {
    const { px, py } = cellCenter(geo, chamber.cols, index);
    const bob = Math.sin(now * 0.0045 + index * 2) * cell * 0.06;
    ctx.save();
    ctx.translate(px, py + bob);
    ctx.rotate(-0.6 + Math.sin(now * 0.002 + index) * 0.14);
    const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, cell * 0.62);
    glow.addColorStop(0, "rgba(255,209,102,0.45)");
    glow.addColorStop(1, "rgba(255,209,102,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, cell * 0.62, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#f2c14e";
    ctx.lineWidth = Math.max(3, cell * 0.11);
    ctx.lineCap = "round";
    ctx.beginPath();
    ctx.arc(-cell * 0.16, 0, cell * 0.17, 0, Math.PI * 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(cell * 0.36, 0);
    ctx.stroke();
    ctx.beginPath();
    ctx.moveTo(cell * 0.26, 0);
    ctx.lineTo(cell * 0.26, cell * 0.16);
    ctx.moveTo(cell * 0.38, 0);
    ctx.lineTo(cell * 0.38, cell * 0.2);
    ctx.stroke();
    ctx.restore();
  }
}

function drawPortals(ctx, game, geo, now) {
  const { chamber } = game;
  const cell = geo.cell;
  for (const { a, b } of chamber.portals) {
    for (const index of [a, b]) {
      const { px, py } = cellCenter(geo, chamber.cols, index);
      ctx.save();
      ctx.translate(px, py);
      const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, cell * 0.72);
      glow.addColorStop(0, "rgba(179,136,255,0.4)");
      glow.addColorStop(1, "rgba(179,136,255,0)");
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, 0, cell * 0.72, 0, Math.PI * 2);
      ctx.fill();
      for (let ring = 0; ring < 2; ring++) {
        ctx.strokeStyle = ring === 0 ? "#b388ff" : "#7ef0d4";
        ctx.lineWidth = Math.max(2, cell * 0.07);
        ctx.setLineDash([cell * 0.22, cell * 0.14]);
        ctx.lineDashOffset = (ring === 0 ? 1 : -1) * now * 0.02;
        ctx.beginPath();
        ctx.arc(0, 0, cell * (0.34 - ring * 0.11), 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.fillStyle = "#e6dcff";
      ctx.beginPath();
      ctx.arc(0, 0, cell * 0.07, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }
}

function drawWisps(ctx, game, geo, now) {
  const cell = geo.cell;
  for (const wisp of game.wispViews) {
    const px = geo.originX + (wisp.x + 0.5) * cell;
    const py = geo.originY + (wisp.y + 0.5) * cell + Math.sin(now * 0.005 + wisp.phase) * cell * 0.07;
    const r = cell * 0.34;
    ctx.save();
    ctx.translate(px, py);
    const glow = ctx.createRadialGradient(0, 0, 1, 0, 0, r * 2.4);
    glow.addColorStop(0, "rgba(159,216,255,0.5)");
    glow.addColorStop(1, "rgba(159,216,255,0)");
    ctx.fillStyle = glow;
    ctx.beginPath();
    ctx.arc(0, 0, r * 2.4, 0, Math.PI * 2);
    ctx.fill();
    const body = ctx.createLinearGradient(0, -r, 0, r * 1.2);
    body.addColorStop(0, "rgba(255,255,255,0.95)");
    body.addColorStop(0.6, "rgba(159,216,255,0.85)");
    body.addColorStop(1, "rgba(90,150,230,0.15)");
    ctx.fillStyle = body;
    ctx.beginPath();
    ctx.moveTo(-r * 0.82, r * 0.95);
    ctx.quadraticCurveTo(-r * 1.02, -r * 0.5, 0, -r * 1.05);
    ctx.quadraticCurveTo(r * 1.02, -r * 0.5, r * 0.82, r * 0.95);
    for (let i = 0; i < 4; i++) {
      const x0 = r * 0.82 - i * r * 0.41;
      ctx.quadraticCurveTo(x0 - r * 0.2, r * (0.62 + 0.16 * Math.sin(now * 0.01 + i + wisp.phase)), x0 - r * 0.41, r * 0.95);
    }
    ctx.closePath();
    ctx.fill();
    ctx.fillStyle = "#14315e";
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.ellipse(side * r * 0.34, -r * 0.22, r * 0.13, r * 0.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.ellipse(0, r * 0.22, r * 0.14, r * 0.19, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

function drawHintPath(ctx, game, geo, now) {
  if (!game.hintPath || game.hintPath.length < 2 || now > game.hintUntil) return;
  const fade = Math.min(1, (game.hintUntil - now) / 600);
  ctx.save();
  ctx.globalAlpha = 0.9 * fade;
  ctx.strokeStyle = "#7ef0d4";
  ctx.lineWidth = Math.max(3, geo.cell * 0.14);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.setLineDash([geo.cell * 0.3, geo.cell * 0.24]);
  ctx.lineDashOffset = -now * 0.05;
  ctx.shadowColor = "rgba(126,240,212,0.8)";
  ctx.shadowBlur = 10;
  ctx.beginPath();
  game.hintPath.forEach((index, i) => {
    const { px, py } = cellCenter(geo, game.chamber.cols, index);
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.stroke();
  ctx.restore();
}

function drawTargetMarker(ctx, game, geo, now) {
  if (game.targetCell < 0) return;
  const { px, py } = cellCenter(geo, game.chamber.cols, game.targetCell);
  const r = geo.cell * (0.3 + 0.06 * Math.sin(now * 0.01));
  ctx.save();
  ctx.strokeStyle = "rgba(255,209,102,0.95)";
  ctx.lineWidth = 2.6;
  ctx.beginPath();
  ctx.arc(px, py, r, 0, Math.PI * 2);
  ctx.stroke();
  ctx.fillStyle = "#ffd166";
  ctx.beginPath();
  ctx.arc(px, py, 3, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawPlayer(ctx, game, geo, now) {
  const cell = geo.cell;
  const px = geo.originX + (game.player.x + 0.5) * cell;
  const py = geo.originY + (game.player.y + 0.5) * cell;
  const moving = game.player.moving;
  const bob = moving ? Math.abs(Math.sin(now * 0.016)) * cell * 0.08 : Math.sin(now * 0.003) * cell * 0.02;
  const facing = game.player.facing; // -1 left, 1 right
  const blink = game.invulnerableUntil > now && Math.floor(now / 110) % 2 === 0;

  ctx.save();
  // Lantern light: a warm pool that brightens the corridors around you.
  const light = ctx.createRadialGradient(px, py, cell * 0.2, px, py, cell * 3.4);
  light.addColorStop(0, `rgba(${game.level.theme.glow},0.30)`);
  light.addColorStop(0.55, `rgba(${game.level.theme.glow},0.12)`);
  light.addColorStop(1, `rgba(${game.level.theme.glow},0)`);
  ctx.fillStyle = light;
  ctx.beginPath();
  ctx.arc(px, py, cell * 3.4, 0, Math.PI * 2);
  ctx.fill();

  ctx.translate(px, py - bob);
  if (blink) ctx.globalAlpha = 0.45;
  // Shadow.
  ctx.fillStyle = "rgba(0,0,0,0.4)";
  ctx.beginPath();
  ctx.ellipse(0, cell * 0.42 + bob, cell * 0.3, cell * 0.11, 0, 0, Math.PI * 2);
  ctx.fill();
  // Cloak.
  const cloak = ctx.createLinearGradient(0, -cell * 0.5, 0, cell * 0.45);
  cloak.addColorStop(0, "#ff9e57");
  cloak.addColorStop(1, "#d95f2e");
  ctx.fillStyle = cloak;
  ctx.beginPath();
  ctx.moveTo(0, -cell * 0.52);
  ctx.quadraticCurveTo(cell * 0.4, -cell * 0.34, cell * 0.36, cell * 0.4);
  ctx.quadraticCurveTo(0, cell * 0.52, -cell * 0.36, cell * 0.4);
  ctx.quadraticCurveTo(-cell * 0.4, -cell * 0.34, 0, -cell * 0.52);
  ctx.fill();
  ctx.strokeStyle = "rgba(90,35,5,0.55)";
  ctx.lineWidth = 1.6;
  ctx.stroke();
  // Hood and face.
  ctx.fillStyle = "#ffe3c2";
  ctx.beginPath();
  ctx.arc(facing * cell * 0.03, -cell * 0.26, cell * 0.21, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#8a3b16";
  ctx.beginPath();
  ctx.arc(0, -cell * 0.3, cell * 0.27, Math.PI * 1.02, Math.PI * 1.98);
  ctx.quadraticCurveTo(0, -cell * 0.62, -cell * 0.27, -cell * 0.3);
  ctx.fill();
  ctx.fillStyle = "#33241a";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(facing * cell * 0.05 + side * cell * 0.085, -cell * 0.25, Math.max(1.4, cell * 0.032), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.strokeStyle = "#b4653a";
  ctx.lineWidth = Math.max(1.4, cell * 0.035);
  ctx.beginPath();
  ctx.arc(facing * cell * 0.04, -cell * 0.17, cell * 0.07, 0.15 * Math.PI, 0.85 * Math.PI);
  ctx.stroke();
  // Scarf in the chamber's accent colour.
  ctx.fillStyle = game.level.theme.accent;
  ctx.beginPath();
  ctx.roundRect(-cell * 0.2, -cell * 0.08, cell * 0.4, cell * 0.13, cell * 0.06);
  ctx.fill();
  // The lantern, held out toward the way you face.
  const lx = facing * cell * 0.42;
  const ly = cell * 0.08 + Math.sin(now * 0.006) * cell * 0.03;
  ctx.strokeStyle = "#5e3c07";
  ctx.lineWidth = Math.max(2, cell * 0.05);
  ctx.beginPath();
  ctx.moveTo(facing * cell * 0.18, cell * 0.02);
  ctx.lineTo(lx, ly - cell * 0.16);
  ctx.stroke();
  const flame = ctx.createRadialGradient(lx, ly, 1, lx, ly, cell * 0.34);
  flame.addColorStop(0, "rgba(255,246,200,0.95)");
  flame.addColorStop(0.45, "rgba(255,179,71,0.75)");
  flame.addColorStop(1, "rgba(255,138,61,0)");
  ctx.fillStyle = flame;
  ctx.beginPath();
  ctx.arc(lx, ly, cell * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#3a2a12";
  ctx.lineWidth = Math.max(1.8, cell * 0.045);
  ctx.beginPath();
  ctx.roundRect(lx - cell * 0.11, ly - cell * 0.16, cell * 0.22, cell * 0.32, cell * 0.05);
  ctx.stroke();
  ctx.fillStyle = "#fff3c4";
  ctx.beginPath();
  ctx.ellipse(lx, ly + cell * 0.02, cell * 0.055, cell * 0.1, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function drawParticles(ctx, game) {
  for (const p of game.particles) {
    ctx.save();
    ctx.globalAlpha = Math.max(0, p.life / p.maxLife);
    ctx.fillStyle = p.color;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }
}

/** Draw the whole board for the current game state. */
export function drawBoard(ctx, game, now) {
  const geo = boardGeometry(game.chamber);
  ctx.clearRect(0, 0, BOARD_W, BOARD_H);
  drawBackdrop(ctx, game.level.theme, now);
  ctx.save();
  if (game.shake > 0) {
    const s = game.shake;
    ctx.translate((hash01(Math.floor(now / 16)) - 0.5) * s, (hash01(Math.floor(now / 16) + 99) - 0.5) * s);
  }
  drawFloor(ctx, game, geo);
  drawTrail(ctx, game, geo);
  drawStartCamp(ctx, game, geo);
  drawHintPath(ctx, game, geo, now);
  drawWalls(ctx, game, geo, now);
  drawDoors(ctx, game, geo, now);
  // Features sit above the stone so a gate, shard or ring in a corner cell
  // is never half-buried behind a wall.
  drawPortals(ctx, game, geo, now);
  drawGate(ctx, game, geo, now);
  drawShardsAndKeys(ctx, game, geo, now);
  drawTargetMarker(ctx, game, geo, now);
  drawWisps(ctx, game, geo, now);
  drawPlayer(ctx, game, geo, now);
  drawParticles(ctx, game);
  ctx.restore();
  // Gentle vignette so the lantern pool reads as the bright centre.
  const vig = ctx.createRadialGradient(BOARD_W / 2, BOARD_H / 2, BOARD_H * 0.42, BOARD_W / 2, BOARD_H / 2, BOARD_H * 0.95);
  vig.addColorStop(0, "rgba(4,6,16,0)");
  vig.addColorStop(1, "rgba(4,6,16,0.42)");
  ctx.fillStyle = vig;
  ctx.fillRect(0, 0, BOARD_W, BOARD_H);
}

/**
 * The cartographer's map: parchment-dark, blank where you have not been,
 * inked in ember where you have. The gate beacon always shows — a good map
 * marks the way out — but shards only appear once their corridor is charted.
 */
export function drawMinimap(ctx, game, now) {
  const { chamber, explored } = game;
  const W = ctx.canvas.width;
  const H = ctx.canvas.height;
  ctx.clearRect(0, 0, W, H);
  const pad = 12;
  const cell = Math.min((W - pad * 2) / chamber.cols, (H - pad * 2) / chamber.rows);
  const ox = (W - cell * chamber.cols) / 2;
  const oy = (H - cell * chamber.rows) / 2;

  ctx.fillStyle = "#0d1230";
  ctx.fillRect(0, 0, W, H);
  for (let y = 0; y < chamber.rows; y++) {
    for (let x = 0; x < chamber.cols; x++) {
      const index = y * chamber.cols + x;
      const px = ox + x * cell;
      const py = oy + y * cell;
      if (explored.has(index)) {
        ctx.save();
        ctx.globalAlpha = 0.5;
        ctx.fillStyle = "#ff9e57"; // ember ink, whatever the chamber's stone
        ctx.fillRect(px, py, cell, cell);
        ctx.restore();
      } else {
        ctx.fillStyle = "rgba(120,135,200,0.13)";
        ctx.beginPath();
        ctx.arc(px + cell / 2, py + cell / 2, Math.max(0.8, cell * 0.07), 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }
  // Inked walls around charted cells.
  ctx.strokeStyle = "rgba(238,241,255,0.75)";
  ctx.lineWidth = Math.max(1, cell * 0.14);
  ctx.lineCap = "round";
  ctx.beginPath();
  for (let y = 0; y < chamber.rows; y++) {
    for (let x = 0; x < chamber.cols; x++) {
      const index = y * chamber.cols + x;
      if (!explored.has(index)) continue;
      const px = ox + x * cell;
      const py = oy + y * cell;
      const walls = chamber.cells[index];
      if (walls.n) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
      if (walls.w) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
      if (walls.s) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
      if (walls.e) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
    }
  }
  ctx.stroke();

  const dot = (index, color, r) => {
    const { x, y } = cellXY(chamber.cols, index);
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(ox + (x + 0.5) * cell, oy + (y + 0.5) * cell, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const index of game.shardsLeft) {
    if (explored.has(index)) dot(index, "#ffd166", Math.max(2, cell * 0.2));
  }
  for (const index of game.keysLeft) {
    if (explored.has(index)) dot(index, "#f2c14e", Math.max(2.2, cell * 0.24));
  }
  // Gate beacon, pulsing so the eye finds the way out.
  const gate = cellXY(chamber.cols, chamber.exit);
  const gx = ox + (gate.x + 0.5) * cell;
  const gy = oy + (gate.y + 0.5) * cell;
  ctx.strokeStyle = `rgba(63,216,199,${(0.55 + 0.4 * Math.sin(now * 0.006)).toFixed(3)})`;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(gx, gy, cell * 0.55, 0, Math.PI * 2);
  ctx.stroke();
  dot(chamber.exit, "#3fd8c7", Math.max(2.6, cell * 0.3));
  // The cartographer.
  const px = ox + (game.player.x + 0.5) * cell;
  const py = oy + (game.player.y + 0.5) * cell;
  ctx.fillStyle = "#ffffff";
  ctx.strokeStyle = "#ff8a3d";
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(px, py, Math.max(3, cell * 0.32), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
  // North mark in the map's corner, as any good chart carries.
  ctx.fillStyle = "#ffb347";
  ctx.font = "700 11px 'Segoe UI', Arial, sans-serif";
  ctx.textAlign = "center";
  ctx.fillText("N", W - 14, 16);
  ctx.beginPath();
  ctx.moveTo(W - 14, 20);
  ctx.lineTo(W - 18, 29);
  ctx.lineTo(W - 10, 29);
  ctx.closePath();
  ctx.fill();
}

export { DIRS };
