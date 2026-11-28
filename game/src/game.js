// The game itself: one island, one run. It owns the state machine (title, play, win, lose), the
// backpack, mining and placing, the collapse loop and the moment a block breaks, and every frame it
// asks the renderer to draw and the HUD to report.
import { AIR, ANCHOR, GEM, HOTBAR, PLAYER, RULES, STEP, WORLD, DEFAULT_SEED } from './config.js';
import { BLOCKS } from './blocks.js';
import { World } from './world.js';
import { Player } from './player.js';
import { Collapse } from './crumble.js';
import { IslandRenderer } from './renderer.js';
import { Input } from './input.js';
import { Hud } from './hud.js';
import { SoundBoard } from './audio.js';

export const STATE = { TITLE: 'title', PLAY: 'play', WIN: 'win', LOSE: 'lose' };

export class IslandGame {
  constructor(canvas, uiRoot, seed = DEFAULT_SEED) {
    this.canvas = canvas;
    this.seed = seed;
    this.state = STATE.TITLE;
    this.sound = new SoundBoard();
    this.world = new World(seed).generate();
    this.player = new Player(this.world);
    this.collapse = new Collapse(this.world);
    this.renderer = new IslandRenderer(canvas, this.world);
    this.renderer.syncChunks(true);
    this.hud = new Hud(uiRoot, { onStart: () => this.start(), onRestart: () => this.start() });
    this.input = new Input(canvas, {
      onKey: (code) => this.onKey(code),
      onLock: () => this.onLock(),
      onUnlock: () => this.onUnlock(),
    });
    this.inventory = {};
    this.gems = 0;
    this.lives = RULES.lives;
    this.selected = 0;
    this.mining = null;
    this.mineProgress = 0;
    this.mineSoundTimer = 0;
    this.bobTime = 0;
    this.elapsed = 0;
    this.paused = false;
    this.titleAngle = 0;
    this.demoRig = null;
    canvas.addEventListener('mousedown', () => {
      if (this.state === STATE.PLAY && !this.input.locked) this.input.requestLock();
    });
    this.hud.showTitle();
    this.hud.update(this.hudState());
  }

  /** Start a fresh run on the same seed: the island is rebuilt from the top. */
  start(lock = true) {
    this.sound.unlock();
    this.sound.click();
    this.world = new World(this.seed).generate();
    this.player = new Player(this.world);
    this.player.yaw = Math.PI * 0.25;
    this.player.pitch = -0.12;
    this.collapse = new Collapse(this.world);
    this.renderer.world = this.world;
    this.renderer.holds.clear();
    this.renderer.holdKey = '';
    this.renderer.debrisState = [];
    this.renderer.debrisNext = 0;
    this.renderer.syncChunks(true);
    this.renderer.setGemMarks(this.world.gems);
    this.inventory = { ...RULES.startBlocks };
    this.gems = 0;
    this.lives = RULES.lives;
    this.selected = 0;
    this.mining = null;
    this.mineProgress = 0;
    this.bobTime = 0;
    this.paused = false;
    this.state = STATE.PLAY;
    this.hud.hideTitle();
    this.hud.hideEnd();
    this.hud.setPaused(false);
    this.hud.update(this.hudState());
    this.hud.toast('The rim is already breaking. Dig deep.');
    this.input.enabled = true;
    this.input.slotIndex = 0;
    if (lock) this.input.requestLock();
  }

  onKey(code) {
    if (code === 'KeyM') {
      const muted = this.sound.toggleMute();
      this.hud.toast(muted ? 'Sound off' : 'Sound on');
    }
    if (code === 'KeyR' && this.state !== STATE.PLAY) this.start();
    if (code === 'Enter' && this.state === STATE.TITLE) this.start();
  }

  onUnlock() {
    if (this.state === STATE.PLAY) {
      this.paused = true;
      this.hud.setPaused(true);
    }
  }

  /** The mouse is captured again: the run carries on from where it stopped. */
  onLock() {
    if (this.state === STATE.PLAY && this.paused) {
      this.paused = false;
      this.hud.setPaused(false);
    }
  }

  hudState() {
    return {
      lives: this.lives,
      gems: this.gems,
      elapsed: this.elapsed,
      integrity: this.world.integrity,
      inventory: this.inventory,
      selected: this.selected,
      muted: this.sound.muted,
      progress: this.collapse.progress(),
      signal: this.nearestGem(),
    };
  }

  /**
   * The closest emberglass still in the stone: how far it is, and which way to look for it relative
   * to where the player faces (0 ahead, 2 to the left, 4 behind, 6 to the right).
   */
  nearestGem() {
    let best = null;
    let bestDistance = Infinity;
    for (const gem of this.world.gems) {
      const dx = gem.x + 0.5 - this.player.pos.x;
      const dy = gem.y + 0.5 - (this.player.pos.y + 1.62);
      const dz = gem.z + 0.5 - this.player.pos.z;
      const d = Math.hypot(dx, dy, dz);
      if (d < bestDistance) {
        bestDistance = d;
        best = { dx, dz };
      }
    }
    if (!best) return null;
    // The yaw that faces the gem, relative to the player's own yaw; turning left raises yaw.
    let rel = Math.atan2(-best.dx, -best.dz) - this.player.yaw;
    while (rel > Math.PI) rel -= Math.PI * 2;
    while (rel < -Math.PI) rel += Math.PI * 2;
    return { distance: bestDistance, sector: ((Math.round(rel / (Math.PI / 4)) % 8) + 8) % 8 };
  }

  cameraRig() {
    if (this.demoRig) return this.demoRig;
    if (this.state === STATE.TITLE || this.state === STATE.WIN || this.state === STATE.LOSE) {
      const a = this.titleAngle;
      return {
        x: 32 + Math.cos(a) * 46,
        y: 40 + Math.sin(a * 0.6) * 5,
        z: 32 + Math.sin(a) * 46,
        yaw: Math.atan2(-(0 - Math.cos(a) * 46), -(0 - Math.sin(a) * 46)),
        pitch: -0.44,
      };
    }
    const eye = this.player.eye(this.bobTime);
    return { x: eye.x, y: eye.y, z: eye.z, yaw: this.player.yaw, pitch: this.player.pitch, speed: Math.hypot(this.player.vel.x, this.player.vel.z) };
  }

  /** One simulation step. The page calls this at a fixed rate; screenshots call it in a loop. */
  step(dt) {
    if (this.state === STATE.TITLE || this.state === STATE.WIN || this.state === STATE.LOSE) {
      this.titleAngle += dt * 0.16;
      this.renderer.syncChunks();
      return;
    }
    if (this.paused) return;

    this.elapsed = this.collapse.clock;
    if (this.state === STATE.PLAY) {
      const look = this.input.takeLook();
      if (look.x !== 0 || look.y !== 0) this.player.look(look.x, look.y);
      this.input.takeWheel();
      this.selected = this.input.slotIndex;
      const result = this.player.update(dt, this.input.controls());
      this.bobTime += dt;
      if (result.stepped) this.sound.step();
      if (result.landed && result.fallSpeed > 9) {
        this.sound.burst({ duration: 0.15, frequency: 260, q: 0.8, gain: 0.16 });
        this.renderer.shake(Math.min(0.5, result.fallSpeed * 0.03));
      }
      if (result.inVoid) this.fallIntoVoid();
      this.updateMining(dt);
      this.updatePlacing();
    }

    const collapse = this.collapse.update(dt);
    this.elapsed = this.collapse.clock;
    for (const block of collapse.broken) this.onBlockCrumbled(block);

    if (this.collapse.clock >= RULES.collapseSeconds && this.state === STATE.PLAY) this.endRun(false, 'clock');
    this.renderer.syncChunks();
    this.hud.update(this.hudState());
    this.hud.tick(dt);
  }

  /** The block under the crosshair, or null. */
  aim() {
    const eye = this.player.eye(0);
    return this.world.raycast(eye, this.player.forward(), RULES.reach);
  }

  updateMining(dt) {
    const hit = this.aim();
    this.renderer.setHighlight(hit);
    this.hud.setTargeting(hit);
    if (!this.input.mine || !hit) {
      this.mining = null;
      this.mineProgress = 0;
      this.renderer.setCrack(null, 0);
      return;
    }
    if (!this.mining || this.mining.x !== hit.x || this.mining.y !== hit.y || this.mining.z !== hit.z) {
      this.mining = { x: hit.x, y: hit.y, z: hit.z };
      this.mineProgress = 0;
    }
    const block = BLOCKS[hit.block];
    this.mineProgress += dt / Math.max(0.12, block.hardness);
    this.mineSoundTimer -= dt;
    if (this.mineSoundTimer <= 0) {
      this.mineSoundTimer = 0.19;
      const pitch = hit.block === 3 ? 0.72 : hit.block === 7 ? 1.35 : 1;
      this.sound.mine(pitch);
      this.renderer.swingTool();
      this.renderer.burst(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5, hit.block, 2);
    }
    this.renderer.setCrack(hit, this.mineProgress);
    if (this.mineProgress >= 1) {
      this.breakBlock(hit.x, hit.y, hit.z, hit.block);
      this.mining = null;
      this.mineProgress = 0;
    }
  }

  breakBlock(x, y, z, id) {
    this.world.set(x, y, z, AIR);
    this.renderer.burst(x + 0.5, y + 0.5, z + 0.5, id, 18);
    this.renderer.swingTool();
    this.renderer.shake(0.16);
    this.sound.breakBlock(id === 2 || id === 6);
    if (id === GEM) {
      this.gems += 1;
      this.renderer.setGemMarks(this.world.gems);
      this.sound.gem();
      this.hud.toast(`Emberglass ${this.gems} of ${RULES.gemGoal}`);
      if (this.gems >= RULES.gemGoal) this.endRun(true, 'gems');
      return;
    }
    this.inventory[id] = (this.inventory[id] || 0) + 1;
    if (id === ANCHOR) this.hud.toast('Keystone dug out — set it where the ground matters.');
  }

  updatePlacing() {
    if (!this.input.takePlace()) return;
    const id = HOTBAR[this.selected];
    const have = this.inventory[id] || 0;
    if (have <= 0) {
      this.hud.toast(id === ANCHOR ? 'No keystones left: dig deeper.' : `No ${BLOCKS[id].name} left: mine some.`);
      return;
    }
    const hit = this.aim();
    if (!hit) return;
    const x = hit.x + hit.nx;
    const y = hit.y + hit.ny;
    const z = hit.z + hit.nz;
    if (this.world.solid(x, y, z)) return;
    if (!this.world.inBounds(x, y, z)) return;
    if (this.player.intersectsCell(x, y, z)) return;
    this.world.set(x, y, z, id);
    this.inventory[id] = have - 1;
    this.renderer.burst(x + 0.5, y + 0.5, z + 0.5, id, 6);
    if (id === ANCHOR) {
      this.sound.anchorSet();
      this.renderer.shake(0.3);
      this.hud.toast('Keystone set: the rim holds here, and stone grows back.');
      this.renderer.refreshHolds();
    } else {
      this.sound.place();
    }
  }

  onBlockCrumbled(block) {
    this.renderer.dropDebris(block.x + 0.5, block.y + 0.5, block.z + 0.5, block.block, 0);
    if (block.extra) this.renderer.dropDebris(block.x + 0.5, block.y + 1.4, block.z + 0.5, block.extra, 0);
    this.renderer.burst(block.x + 0.5, block.y + 0.4, block.z + 0.5, block.block, 3);
    const dx = block.x - this.player.pos.x;
    const dz = block.z - this.player.pos.z;
    const near = Math.max(0, 1 - Math.hypot(dx, dz) / 26);
    if (near > 0.02) this.sound.crumble(near);
  }

  fallIntoVoid() {
    this.lives -= 1;
    this.sound.fall();
    this.sound.damage();
    this.hud.damageFlash(1);
    this.renderer.shake(0.9);
    if (this.lives <= 0) {
      this.endRun(false, 'void');
      return;
    }
    this.hud.toast(`${this.lives} ${this.lives === 1 ? 'life' : 'lives'} left. The void keeps what it takes.`);
    this.respawn();
  }

  /** Put the body back on the highest ground near the middle of what is left. */
  respawn() {
    let best = null;
    for (let radius = 0; radius < 30 && !best; radius += 1) {
      for (let dz = -radius; dz <= radius && !best; dz += 1) {
        for (let dx = -radius; dx <= radius && !best; dx += 1) {
          if (Math.abs(dx) !== radius && Math.abs(dz) !== radius) continue;
          const x = Math.round(32 + dx);
          const z = Math.round(32 + dz);
          if (x < 1 || z < 1 || x >= WORLD.sx || z >= WORLD.sz) continue;
          const top = this.world.topY(x, z);
          if (top >= 4) best = { x: x + 0.5, y: top + 1.05, z: z + 0.5 };
        }
      }
    }
    if (!best) best = { x: 32.5, y: 30, z: 32.5 };
    this.player.spawn(best);
    this.player.yaw = Math.PI * 0.25;
    this.player.pitch = -0.1;
    this.mining = null;
    this.mineProgress = 0;
  }

  endRun(won, reason) {
    if (this.state !== STATE.PLAY) return;
    this.state = won ? STATE.WIN : STATE.LOSE;
    this.input.enabled = false;
    this.input.releaseLock();
    this.input.releaseAll();
    this.renderer.setCrack(null, 0);
    this.renderer.setHighlight(null);
    this.mining = null;
    this.mineProgress = 0;
    if (won) this.sound.win();
    else this.sound.lose();
    const stats = {
      won,
      gems: this.gems,
      goal: RULES.gemGoal,
      time: this.collapse.clock,
      integrity: this.world.integrity,
    };
    if (won) {
      this.hud.showEnd({
        ...stats,
        kicker: 'the island holds',
        title: 'RIMBREAK COMPLETE',
        body: `You cut ${this.gems} emberglass out of the deep and the ground you anchored is still under your boots. The Rimbreak has nothing on you.`,
      });
    } else if (reason === 'void') {
      this.hud.showEnd({
        ...stats,
        kicker: 'the void takes its due',
        title: 'SWALLOWED BY THE VOID',
        body: 'Three falls and the island lets you go. Keep a planked ledge under your feet next time, and set a keystone before the rim reaches you.',
      });
    } else {
      this.hud.showEnd({
        ...stats,
        kicker: 'the clock won',
        title: 'THE ISLAND IS GONE',
        body: `The collapse ran out with ${this.gems} of ${RULES.gemGoal} emberglass in your pack. Dig faster, and anchor the edge early.`,
      });
    }
  }

  /** Advance the run without drawing, for the screenshot scenes and for tests. */
  simulate(seconds, controls = {}) {
    const steps = Math.round(seconds / STEP);
    for (let i = 0; i < steps; i += 1) {
      if (controls.forward !== undefined) this.input.keys = new Set(controls.keys || []);
      this.step(STEP);
    }
  }

  render(dt) {
    this.renderer.render(dt, this.cameraRig());
  }
}
