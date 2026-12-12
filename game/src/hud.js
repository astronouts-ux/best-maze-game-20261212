// The page around the board: HUD chips (chamber, time, steps, shards,
// score), the objective list, lantern-tool buttons, toasts, and the overlay
// card that serves as title screen, pause screen and win screen. Keeping
// the DOM here leaves main.js to run the game itself.

import { LEVELS } from "./levels.js";

export function formatTime(seconds) {
  const safe = Math.max(0, seconds);
  const minutes = Math.floor(safe / 60);
  const rest = safe - minutes * 60;
  return `${minutes}:${rest.toFixed(1).padStart(4, "0")}`;
}

export class Hud {
  constructor(handlers) {
    this.handlers = handlers;
    this.el = {};
    for (const id of [
      "hud-level", "hud-time", "hud-steps", "hud-shards", "hud-score",
      "map-percent", "map-bar-fill", "objective-title", "objective-list", "par-line",
      "hint-count", "break-count", "best-line", "toast",
      "overlay", "overlay-kicker", "overlay-title", "overlay-text",
      "overlay-stats", "level-grid", "btn-primary", "btn-demo",
      "btn-hint", "btn-break", "btn-restart", "btn-pause", "btn-sound", "btn-menu",
    ]) {
      this.el[id] = document.getElementById(id);
    }
    this.toastTimer = 0;
    this.el["btn-primary"].addEventListener("click", () => handlers.onPrimary());
    this.el["btn-demo"].addEventListener("click", () => handlers.onDemo());
    this.el["btn-hint"].addEventListener("click", () => handlers.onHint());
    this.el["btn-break"].addEventListener("click", () => handlers.onBreak());
    this.el["btn-restart"].addEventListener("click", () => handlers.onRestart());
    this.el["btn-pause"].addEventListener("click", () => handlers.onPause());
    this.el["btn-sound"].addEventListener("click", () => handlers.onMute());
    this.el["btn-menu"].addEventListener("click", () => handlers.onMenu());
  }

  toast(message) {
    const toast = this.el["toast"];
    toast.textContent = message;
    toast.hidden = false;
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      toast.hidden = true;
    }, 2400);
  }

  update(game) {
    const { level, levelIndex } = game;
    this.el["hud-level"].textContent = `${levelIndex + 1} / ${LEVELS.length}`;
    this.el["hud-time"].textContent = formatTime(game.elapsed);
    this.el["hud-steps"].textContent = String(game.steps);
    const shardsTaken = level.shards - game.shardsLeft.size;
    this.el["hud-shards"].textContent = `◆ ${shardsTaken} / ${level.shards}`;
    this.el["hud-score"].textContent = game.score.toLocaleString("en-US");

    const charted = Math.round((game.explored.size / game.chamber.cells.length) * 100);
    this.el["map-percent"].textContent = `${charted}% charted`;
    this.el["map-bar-fill"].style.width = `${charted}%`;

    this.el["hint-count"].textContent = game.hintsLeft > 0 ? `×${game.hintsLeft}` : "";
    this.el["btn-hint"].disabled = game.hintsLeft <= 0 || game.mode !== "playing";
    this.el["break-count"].textContent = game.breakCharges > 0 ? `×${game.breakCharges}` : "";
    this.el["btn-break"].disabled = game.breakCharges <= 0 || game.mode !== "playing";
    this.el["btn-pause"].textContent = game.mode === "paused" ? "Resume" : "Pause";
    this.el["btn-sound"].textContent = game.soundOn ? "Sound on" : "Sound off";
  }

  showObjectives(game) {
    const { level, levelIndex } = game;
    this.el["objective-title"].textContent = `Chamber ${levelIndex + 1} — ${level.name}`;
    const items = [];
    items.push({ text: "Reach the glowing gate", done: game.mode === "won" });
    items.push({
      text: `Gather star shards (${level.shards - game.shardsLeft.size} / ${level.shards})`,
      done: game.shardsLeft.size === 0,
    });
    if (level.doors > 0) {
      items.push({
        text: game.state.keysHeld > 0
          ? "Use the brass key on the barred door"
          : `Find ${level.doors === 1 ? "the brass key" : "the brass keys"} (${game.keysTaken} / ${level.doors})`,
        done: game.state.openDoors.size >= level.doors,
      });
    }
    if (level.cracked > 0) {
      items.push({
        text: `Break a cracked wall for a shortcut (${game.breakCharges} left)`,
        done: game.state.broken.size > 0,
      });
    }
    if (level.wisps > 0) {
      items.push({ text: "Slip past the wisps untouched", done: game.wispHits === 0 && game.mode === "won" });
    }
    items.push({ text: "Chart 60% of the chamber", done: game.explored.size / game.chamber.cells.length >= 0.6 });
    this.el["objective-list"].innerHTML = items
      .map((item) => `<li class="${item.done ? "done" : ""}">${item.text}</li>`)
      .join("");
    this.el["par-line"].textContent =
      `${level.intro} Par ${formatTime(game.parSeconds)} · ${game.parSteps} steps.`;
  }

  showBest(game) {
    const best = game.best[game.levelIndex];
    this.el["best-line"].textContent = best
      ? `Best in ${game.level.name}: ${best.score.toLocaleString("en-US")} pts · ${formatTime(best.time)} · ${best.steps} steps`
      : `No finished chart of ${game.level.name} yet — the gate is waiting.`;
  }

  hideOverlay() {
    this.el["overlay"].hidden = true;
  }

  showOverlay({ kicker, title, text, stats = null, primaryLabel, showDemo = false, levelGrid = null }) {
    this.el["overlay-kicker"].textContent = kicker;
    this.el["overlay-title"].textContent = title;
    this.el["overlay-text"].textContent = text;
    const statsEl = this.el["overlay-stats"];
    if (stats) {
      statsEl.hidden = false;
      statsEl.innerHTML = stats;
    } else {
      statsEl.hidden = true;
      statsEl.innerHTML = "";
    }
    this.el["btn-primary"].textContent = primaryLabel;
    this.el["btn-demo"].hidden = !showDemo;
    const grid = this.el["level-grid"];
    if (levelGrid) {
      grid.hidden = false;
      grid.innerHTML = "";
      LEVELS.forEach((level, index) => {
        const button = document.createElement("button");
        button.type = "button";
        button.className = "level-btn";
        button.textContent = String(index + 1);
        button.title = level.name;
        button.disabled = index > levelGrid.unlocked;
        if (levelGrid.best[index]) {
          const mark = document.createElement("span");
          mark.className = "done";
          mark.textContent = "★";
          button.appendChild(mark);
        }
        button.addEventListener("click", () => this.handlers.onPickLevel(index));
        grid.appendChild(button);
      });
    } else {
      grid.hidden = true;
      grid.innerHTML = "";
    }
    this.el["overlay"].hidden = false;
  }
}
