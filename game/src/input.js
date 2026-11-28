// Input: keyboard and mouse state, pointer lock, the wheel and the number keys for the hotbar.
// The game asks this module what is held down instead of listening to events itself.
import { HOTBAR } from './config.js';

export class Input {
  constructor(canvas, hooks = {}) {
    this.canvas = canvas;
    this.hooks = hooks;
    this.keys = new Set();
    this.mine = false;
    this.placeQueued = false;
    this.lookX = 0;
    this.lookY = 0;
    this.wheel = 0;
    this.locked = false;
    this.slotIndex = 0;
    this.enabled = false;

    window.addEventListener('keydown', (e) => this.onKeyDown(e));
    window.addEventListener('keyup', (e) => this.keys.delete(e.code));
    window.addEventListener('blur', () => this.releaseAll());
    canvas.addEventListener('mousedown', (e) => this.onMouseDown(e));
    window.addEventListener('mouseup', (e) => this.onMouseUp(e));
    window.addEventListener('mousemove', (e) => this.onMouseMove(e));
    canvas.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('wheel', (e) => this.onWheel(e), { passive: false });
    document.addEventListener('pointerlockchange', () => {
      this.locked = document.pointerLockElement === canvas;
      if (this.locked) {
        this.lookX = 0;
        this.lookY = 0;
        if (this.hooks.onLock) this.hooks.onLock();
      } else {
        this.mine = false;
        this.releaseAll();
        if (this.hooks.onUnlock) this.hooks.onUnlock();
      }
    });
  }

  requestLock() {
    if (document.pointerLockElement === this.canvas) return;
    const result = this.canvas.requestPointerLock();
    if (result && typeof result.catch === 'function') result.catch(() => {});
  }

  releaseLock() {
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
  }

  releaseAll() {
    this.keys.clear();
    this.mine = false;
  }

  onKeyDown(event) {
    if (event.code === 'Tab') event.preventDefault();
    if (this.keys.has(event.code)) return;
    this.keys.add(event.code);
    const digit = /^Digit([1-9])$/.exec(event.code);
    if (digit) {
      const index = Number(digit[1]) - 1;
      if (index < HOTBAR.length) this.slotIndex = index;
    }
    if (this.hooks.onKey) this.hooks.onKey(event.code);
  }

  onMouseDown(event) {
    if (!this.enabled) return;
    if (event.button === 0) this.mine = true;
    if (event.button === 2) {
      this.placeQueued = true;
      event.preventDefault();
    }
  }

  onMouseUp(event) {
    if (event.button === 0) this.mine = false;
  }

  onMouseMove(event) {
    if (!this.locked || !this.enabled) return;
    this.lookX += event.movementX || 0;
    this.lookY += event.movementY || 0;
  }

  onWheel(event) {
    if (!this.enabled) return;
    event.preventDefault();
    this.wheel += Math.sign(event.deltaY);
  }

  /** What the player holds down this step, in the form the player controller expects. */
  controls() {
    const forward = (this.isDown('KeyW') || this.isDown('ArrowUp') ? 1 : 0) - (this.isDown('KeyS') || this.isDown('ArrowDown') ? 1 : 0);
    const strafe = (this.isDown('KeyD') || this.isDown('ArrowRight') ? 1 : 0) - (this.isDown('KeyA') || this.isDown('ArrowLeft') ? 1 : 0);
    return {
      forward,
      strafe,
      jump: this.isDown('Space'),
      sprint: this.isDown('ShiftLeft') || this.isDown('ShiftRight'),
      slow: false,
    };
  }

  isDown(code) {
    return this.keys.has(code);
  }

  /** Take the mouse movement gathered since the last step, and the wheel turns. */
  takeLook() {
    const look = { x: this.lookX, y: this.lookY };
    this.lookX = 0;
    this.lookY = 0;
    return look;
  }

  takeWheel() {
    const turns = this.wheel;
    this.wheel = 0;
    if (turns === 0) return 0;
    this.slotIndex = (this.slotIndex + (turns > 0 ? 1 : -1) + HOTBAR.length) % HOTBAR.length;
    return turns;
  }

  takePlace() {
    const place = this.placeQueued;
    this.placeQueued = false;
    return place;
  }
}
