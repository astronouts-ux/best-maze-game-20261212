// Input for Embermap: keyboard walking (arrows and WASD, held keys keep
// walking), click-or-tap pathfinding on the board, swipe steering on touch
// screens, and the tool keys — Space breaks a cracked wall, H asks the
// lantern for a hint, R restarts, P pauses, M mutes, Enter confirms menus.

const KEY_DIRECTIONS = {
  ArrowUp: "north", KeyW: "north",
  ArrowRight: "east", KeyD: "east",
  ArrowDown: "south", KeyS: "south",
  ArrowLeft: "west", KeyA: "west",
};

export class Input {
  /**
   * handlers: { onDirection(name), onCellClick(cell), onBreak(), onHint(),
   *             onRestart(), onPause(), onMute(), onConfirm(), onAnyGesture() }
   * cellFromPoint(px, py) converts board-canvas pixels to a cell or -1.
   */
  constructor(canvas, cellFromPoint, handlers) {
    this.canvas = canvas;
    this.cellFromPoint = cellFromPoint;
    this.handlers = handlers;
    this.held = []; // direction names, most recent last
    this.swipeStart = null;
    this.bindKeyboard();
    this.bindPointer();
  }

  /** The direction the player is currently holding, or null. */
  heldDirection() {
    return this.held.length > 0 ? this.held[this.held.length - 1] : null;
  }

  clearHeld() {
    this.held.length = 0;
  }

  bindKeyboard() {
    window.addEventListener("keydown", (event) => {
      this.handlers.onAnyGesture();
      const direction = KEY_DIRECTIONS[event.code];
      if (direction) {
        event.preventDefault();
        if (!this.held.includes(direction)) this.held.push(direction);
        this.handlers.onDirection(direction);
        return;
      }
      switch (event.code) {
        case "Space":
          event.preventDefault();
          this.handlers.onBreak();
          break;
        case "KeyH":
          this.handlers.onHint();
          break;
        case "KeyR":
          this.handlers.onRestart();
          break;
        case "KeyP":
        case "Escape":
          this.handlers.onPause();
          break;
        case "KeyM":
          this.handlers.onMute();
          break;
        case "Enter":
          this.handlers.onConfirm();
          break;
        default:
          break;
      }
    });
    window.addEventListener("keyup", (event) => {
      const direction = KEY_DIRECTIONS[event.code];
      if (direction) {
        this.held = this.held.filter((d) => d !== direction);
      }
    });
    window.addEventListener("blur", () => this.clearHeld());
  }

  boardPoint(event) {
    const rect = this.canvas.getBoundingClientRect();
    return {
      px: ((event.clientX - rect.left) / rect.width) * this.canvas.width,
      py: ((event.clientY - rect.top) / rect.height) * this.canvas.height,
    };
  }

  bindPointer() {
    this.canvas.addEventListener("pointerdown", (event) => {
      this.handlers.onAnyGesture();
      const { px, py } = this.boardPoint(event);
      this.swipeStart = { px, py, cell: this.cellFromPoint(px, py), time: performance.now() };
    });
    this.canvas.addEventListener("pointerup", (event) => {
      if (!this.swipeStart) return;
      const { px, py } = this.boardPoint(event);
      const dx = px - this.swipeStart.px;
      const dy = py - this.swipeStart.py;
      const distance = Math.hypot(dx, dy);
      if (distance > 42) {
        // A swipe steers one step in its dominant direction.
        const direction = Math.abs(dx) > Math.abs(dy)
          ? (dx > 0 ? "east" : "west")
          : (dy > 0 ? "south" : "north");
        this.handlers.onDirection(direction);
      } else if (this.swipeStart.cell >= 0) {
        this.handlers.onCellClick(this.swipeStart.cell);
      }
      this.swipeStart = null;
    });
    this.canvas.addEventListener("pointercancel", () => {
      this.swipeStart = null;
    });
  }
}
