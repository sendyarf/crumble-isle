// The player controller: a box body that walks, jumps and falls through the voxel grid, with the
// camera riding at eye height. Movement is resolved one axis at a time against the blocks, so the
// body slides along walls instead of sticking to them.
import { PLAYER, WORLD } from './config.js';

const HALF = PLAYER.width / 2;
const EPS = 0.001;

/** Boxes overlap: used both for collision and for refusing to place a block inside the player. */
export function boxHitsBlock(px, py, pz, bx, by, bz) {
  return px + HALF > bx + EPS && px - HALF < bx + 1 - EPS && py + PLAYER.height > by + EPS && py < by + 1 - EPS && pz + HALF > bz + EPS && pz - HALF < bz + 1 - EPS;
}

export class Player {
  constructor(world) {
    this.world = world;
    this.pos = { x: 0, y: 0, z: 0 };
    this.vel = { x: 0, y: 0, z: 0 };
    this.yaw = 0;
    this.pitch = 0;
    this.onGround = false;
    this.stepDistance = 0;
    this.spawn(world.spawn);
  }

  spawn(point) {
    this.pos.x = point.x;
    this.pos.y = point.y;
    this.pos.z = point.z;
    this.vel.x = 0;
    this.vel.y = 0;
    this.vel.z = 0;
    this.onGround = false;
    this.stepDistance = 0;
    this.yaw = 0;
    this.pitch = 0;
  }

  /** Every solid block overlapping the body at a position, as [x, y, z] triples. */
  overlapped(px, py, pz, out) {
    out.length = 0;
    const x0 = Math.floor(px - HALF - EPS);
    const x1 = Math.floor(px + HALF + EPS);
    const y0 = Math.floor(py + EPS);
    const y1 = Math.floor(py + PLAYER.height - EPS);
    const z0 = Math.floor(pz - HALF - EPS);
    const z1 = Math.floor(pz + HALF + EPS);
    for (let y = y0; y <= y1; y += 1) {
      for (let z = z0; z <= z1; z += 1) {
        for (let x = x0; x <= x1; x += 1) {
          if (this.world.solid(x, y, z)) out.push(x, y, z);
        }
      }
    }
    return out;
  }

  blockedAt(px, py, pz) {
    return this.overlapped(px, py, pz, this.scratch || (this.scratch = [])).length > 0;
  }

  /** The camera position: eye height above the feet, including a little walk bob. */
  eye(bobTime) {
    const bob = this.onGround ? Math.sin(bobTime * 9.5) * Math.min(0.045, Math.hypot(this.vel.x, this.vel.z) * 0.007) : 0;
    return { x: this.pos.x, y: this.pos.y + PLAYER.eye + bob, z: this.pos.z };
  }

  look(dx, dy, sensitivity = 0.0022) {
    this.yaw -= dx * sensitivity;
    this.pitch -= dy * sensitivity;
    const limit = Math.PI / 2 - 0.02;
    if (this.pitch > limit) this.pitch = limit;
    if (this.pitch < -limit) this.pitch = -limit;
  }

  /** The unit vector the camera looks along. */
  forward() {
    const cp = Math.cos(this.pitch);
    return { x: -Math.sin(this.yaw) * cp, y: Math.sin(this.pitch), z: -Math.cos(this.yaw) * cp };
  }

  /**
   * Advance the body one step. `controls` holds forward/strafe (-1 to 1) and jump; returns what
   * happened this step so the game can play a sound or start a fall.
   */
  update(dt, controls) {
    const fx = -Math.sin(this.yaw);
    const fz = -Math.cos(this.yaw);
    const rx = Math.cos(this.yaw);
    const rz = -Math.sin(this.yaw);
    let wx = fx * controls.forward + rx * controls.strafe;
    let wz = fz * controls.forward + rz * controls.strafe;
    const len = Math.hypot(wx, wz);
    if (len > 1e-4) {
      wx /= len;
      wz /= len;
    }
    const speed = (controls.sprint ? PLAYER.sprint : PLAYER.walk) * (controls.slow ? 0.4 : 1);
    const targetX = wx * speed;
    const targetZ = wz * speed;
    const accel = this.onGround ? 16 : 6;
    this.vel.x += (targetX - this.vel.x) * Math.min(1, accel * dt);
    this.vel.z += (targetZ - this.vel.z) * Math.min(1, accel * dt);

    const wasGround = this.onGround;
    const fallSpeed = -this.vel.y;
    if (controls.jump && this.onGround) {
      this.vel.y = PLAYER.jump;
      this.onGround = false;
    }
    this.vel.y -= PLAYER.gravity * dt;
    if (this.vel.y < -60) this.vel.y = -60;

    const startX = this.pos.x;
    const startZ = this.pos.z;
    this.moveAxis('x', this.vel.x * dt);
    this.moveAxis('z', this.vel.z * dt);
    this.onGround = false;
    this.moveAxis('y', this.vel.y * dt);

    // If a chunk of the island vanished under the feet and the body ended up inside a block, lift it out.
    if (this.blockedAt(this.pos.x, this.pos.y, this.pos.z)) {
      for (let i = 0; i < 6 && this.blockedAt(this.pos.x, this.pos.y, this.pos.z); i += 1) this.pos.y += 0.5;
      this.vel.y = Math.max(0, this.vel.y);
    }

    const moved = Math.hypot(this.pos.x - startX, this.pos.z - startZ);
    let stepped = false;
    if (this.onGround && moved > 1e-5) {
      this.stepDistance += moved;
      if (this.stepDistance > 2.1) {
        this.stepDistance = 0;
        stepped = true;
      }
    }
    return { stepped, landed: !wasGround && this.onGround, fallSpeed, inVoid: this.pos.y < PLAYER.fallLimit };
  }

  moveAxis(axis, amount) {
    if (amount === 0) return;
    const before = this.pos[axis];
    this.pos[axis] = before + amount;
    const hits = this.overlapped(this.pos.x, this.pos.y, this.pos.z, this.scratch || (this.scratch = []));
    if (hits.length === 0) return;
    if (axis === 'y') {
      if (amount < 0) {
        // Snap onto the highest surface under the body.
        let top = -Infinity;
        for (let i = 0; i < hits.length; i += 3) if (hits[i + 1] + 1 > top) top = hits[i + 1] + 1;
        this.pos.y = Math.min(this.pos.y, top + 0.0001);
        this.onGround = true;
      } else {
        let low = Infinity;
        for (let i = 0; i < hits.length; i += 3) if (hits[i + 1] < low) low = hits[i + 1];
        this.pos.y = Math.max(before, low - PLAYER.height - 0.0001);
      }
      this.vel.y = 0;
      return;
    }
    this.pos[axis] = before;
    this.vel[axis] = 0;
  }

  /** True when the block cell would intersect the body: placing there is refused. */
  intersectsCell(x, y, z) {
    return boxHitsBlock(this.pos.x, this.pos.y, this.pos.z, x, y, z);
  }

  insideWorld() {
    return this.pos.y > -40 && this.pos.y < WORLD.sy + 30;
  }
}
