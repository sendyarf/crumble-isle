// The twist: the rim of the island breaks away into the void, column by column, faster as the
// collapse clock runs down. A keystone holds the ground around it and slowly grows new stone back
// out at the edge of its reach, so a well-placed anchor pushes the rim outward again.
import { AIR, ANCHOR, GEM, RULES, STONE, WORLD } from './config.js';
import { makeRng } from './noise.js';

export class Collapse {
  constructor(world) {
    this.world = world;
    this.rng = makeRng(world.seed ^ 0x51ed);
    this.clock = 0;
    this.accumulator = 0;
    this.growTimer = 0;
    this.eaten = 0;
  }

  reset() {
    this.rng = makeRng(this.world.seed ^ 0x51ed);
    this.clock = 0;
    this.accumulator = 0;
    this.growTimer = 0;
    this.eaten = 0;
  }

  /** 0 at the start of the run, 1 when the collapse clock runs out. */
  progress() {
    return Math.min(1, this.clock / RULES.collapseSeconds);
  }

  /** Seconds between bites of the rim: slow at first, a storm by the end. */
  interval() {
    const t = this.progress();
    return RULES.crumbleSlow + (RULES.crumbleFast - RULES.crumbleSlow) * Math.pow(t, 1.6);
  }

  /** How many rim columns fall in one bite. */
  biteSize() {
    const t = this.progress();
    return 1 + (t > 0.72 && this.rng.next() < 0.45 ? 1 : 0);
  }

  /**
   * Advance the collapse. Returns the blocks that broke this step, so the caller can throw debris
   * into the void and play the sound of it.
   */
  update(dt) {
    this.clock += dt;
    this.accumulator += dt;
    const broken = [];
    let bites = 0;
    while (this.accumulator >= this.interval() && bites < 6) {
      this.accumulator -= this.interval();
      bites += 1;
      const columns = this.biteSize();
      for (let i = 0; i < columns; i += 1) this.breakColumn(this.pickRim(), broken);
    }

    // Keystones reach out and rebuild: one new block per anchor every second or so.
    this.growTimer += dt;
    if (this.growTimer > 0.6) {
      this.growTimer = 0;
      for (const anchor of this.world.anchors) this.growNear(anchor);
    }
    return { broken, progress: this.progress() };
  }

  /**
   * Pick a column on the outer rim. The bite goes to the columns furthest from the middle, so the
   * coast retreats inward in ragged pieces instead of the whole rim sinking one even layer at a time.
   */
  pickRim() {
    const rim = this.world.rimBlocks();
    if (rim.length === 0) return null;
    let pick = rim[Math.floor(this.rng.next() * rim.length)];
    let bestScore = -Infinity;
    for (let i = 0; i < 5; i += 1) {
      const cell = rim[Math.floor(this.rng.next() * rim.length)];
      const score = Math.hypot(cell.x - 31.5, cell.z - 31.5) + this.rng.next() * 3;
      if (score > bestScore) {
        bestScore = score;
        pick = cell;
      }
    }
    return pick;
  }

  /**
   * Take a whole rim column out of the island: every block it holds that no keystone protects falls
   * at once, which is what makes the edge recede instead of merely sinking.
   */
  breakColumn(pick, broken) {
    if (!pick) return 0;
    let count = 0;
    for (let y = 0; y < WORLD.sy; y += 1) {
      const id = this.world.get(pick.x, y, pick.z);
      if (id === AIR || id === GEM || id === ANCHOR) continue;
      if (this.world.heldByAnchor(pick.x, y, pick.z)) continue;
      this.world.set(pick.x, y, pick.z, AIR);
      this.eaten += 1;
      count += 1;
      if (broken) broken.push({ x: pick.x, y, z: pick.z, block: id });
    }
    return count;
  }

  /**
   * Run the collapse forward `seconds` at once, without animating it: the screenshot scenes use this
   * so the island they show always has exactly the same ragged rim.
   */
  carveFor(seconds, onBroken) {
    const start = this.clock;
    let bites = 0;
    for (let t = start; t < start + seconds; t += 0.25) {
      const p = Math.min(1, t / RULES.collapseSeconds);
      const interval = RULES.crumbleSlow + (RULES.crumbleFast - RULES.crumbleSlow) * Math.pow(p, 1.6);
      bites += 0.25 / interval;
    }
    this.clock = start + seconds;
    for (let i = 0; i < Math.round(bites); i += 1) {
      const pick = this.pickRim();
      if (!pick) break;
      const removed = [];
      this.breakColumn(pick, removed);
      if (onBroken) for (const block of removed) onBroken(block, block.block);
    }
  }

  /**
   * Push the edge back: grow one stone block just outside a keystone's hold, on the rim, so the
   * ground the keystone protects creeps outward instead of only standing still.
   */
  growNear(anchor) {
    const R = RULES.anchorRadius;
    for (let tries = 0; tries < 20; tries += 1) {
      const angle = this.rng.next() * Math.PI * 2;
      const dist = R + 0.4 + this.rng.next() * 2.4;
      const x = Math.round(anchor.x + Math.cos(angle) * dist);
      const z = Math.round(anchor.z + Math.sin(angle) * dist);
      const y = anchor.y + Math.round((this.rng.next() - 0.5) * 5);
      if (!this.world.inBounds(x, y, z)) continue;
      if (this.world.get(x, y, z) !== AIR) continue;
      if (this.world.heldByAnchor(x, y, z)) continue;
      // Grow on the ground, not in the air: the new stone sits on a ledge the island already has.
      const footing = this.world.solid(x, y - 1, z);
      const beside = this.world.solid(x + 1, y - 1, z) || this.world.solid(x - 1, y - 1, z) || this.world.solid(x, y - 1, z + 1) || this.world.solid(x, y - 1, z - 1);
      if (!footing && !beside) continue;
      this.world.set(x, y, z, STONE);
      return { x, y, z };
    }
    return null;
  }
}
