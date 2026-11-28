// The world: a floating island of blocks in a 64x48x64 grid, carved by noise from a seed. It stores
// the blocks, answers what is solid and where a ray hits, keeps the count of what is left, and hands
// the crumble system the blocks on the rim.
import { AIR, ANCHOR, DIRT, GEM, GRASS, LEAVES, SAND, STONE, WOOD, WORLD, RULES, CHUNK } from './config.js';
import { fbm2, makeRng, ringNoise, clamp } from './noise.js';

const CENTER = (WORLD.sx - 1) / 2;

export class World {
  constructor(seed) {
    this.seed = seed >>> 0;
    this.blocks = new Uint8Array(WORLD.sx * WORLD.sy * WORLD.sz);
    this.dirty = new Set();
    this.rim = [];
    this.rimLookup = new Set();
    this.rimDirty = true;
    this.gems = [];
    this.anchors = [];
    this.keystones = 0;
    this.solidCount = 0;
    this.initialCount = 1;
    this.spawn = { x: CENTER + 0.5, y: 30, z: CENTER + 0.5 };
  }

  index(x, y, z) {
    return (y * WORLD.sz + z) * WORLD.sx + x;
  }

  inBounds(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < WORLD.sx && y < WORLD.sy && z < WORLD.sz;
  }

  get(x, y, z) {
    if (!this.inBounds(x, y, z)) return AIR;
    return this.blocks[this.index(x, y, z)];
  }

  solid(x, y, z) {
    return this.get(x, y, z) !== AIR;
  }

  /** Place a block without marking chunks: generation only. */
  put(x, y, z, id) {
    if (!this.inBounds(x, y, z)) return;
    this.blocks[this.index(x, y, z)] = id;
  }

  /** The chunk a block belongs to, as a key of the chunk map. */
  chunkKey(x, z) {
    return `${Math.floor(x / CHUNK)},${Math.floor(z / CHUNK)}`;
  }

  markDirtyAround(x, y, z) {
    this.dirty.add(this.chunkKey(x, z));
    // A block on a chunk seam changes the neighbour's culled faces too.
    for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) {
      const nx = x + dx;
      const nz = z + dz;
      if (this.chunkKey(nx, nz) !== this.chunkKey(x, z)) this.dirty.add(this.chunkKey(nx, nz));
    }
    // Only a block and its four horizontal neighbours can change whether they stand on the rim.
    this.updateRimAt(x, y, z);
    for (const [dx, dz] of [[-1, 0], [1, 0], [0, -1], [0, 1]]) this.updateRimAt(x + dx, y, z + dz);
  }

  /** Place or remove a block during play, keeping the counts, the gem list and the chunks in step. */
  set(x, y, z, id) {
    if (!this.inBounds(x, y, z)) return false;
    const was = this.get(x, y, z);
    if (was === id) return false;
    this.blocks[this.index(x, y, z)] = id;
    if (was !== AIR) this.solidCount -= 1;
    if (id !== AIR) this.solidCount += 1;
    if (was === GEM) this.gems = this.gems.filter((g) => !(g.x === x && g.y === y && g.z === z));
    const anchorChanged = was === ANCHOR || id === ANCHOR;
    if (was === ANCHOR) this.anchors = this.anchors.filter((a) => !(a.x === x && a.y === y && a.z === z));
    if (id === ANCHOR) this.anchors.push({ x, y, z });
    this.markDirtyAround(x, y, z);
    // A hold covers a sphere, so many blocks at once can leave or join the rim.
    if (anchorChanged) this.rebuildRim();
    return true;
  }

  /** Highest solid block of a column, or -1 when the column is empty. */
  topY(x, z) {
    for (let y = WORLD.sy - 1; y >= 0; y -= 1) if (this.solid(x, y, z)) return y;
    return -1;
  }

  /** The whole column from top to bottom, as a list of y values that hold a block. */
  column(x, z) {
    const out = [];
    for (let y = WORLD.sy - 1; y >= 0; y -= 1) if (this.solid(x, y, z)) out.push(y);
    return out;
  }

  /** True when an anchor's hold covers this block. */
  heldByAnchor(x, y, z) {
    const r2 = RULES.anchorRadius * RULES.anchorRadius;
    for (const a of this.anchors) {
      const dx = a.x - x;
      const dy = a.y - y;
      const dz = a.z - z;
      if (dx * dx + dy * dy + dz * dz <= r2) return true;
    }
    return false;
  }

  /**
   * Cheap test used by the rim scan: does this block stand on the island's silhouette, with open sky
   * beside it? Blocks with a face straight out to the void are what the collapse can take.
   */
  rimExposed(x, y, z) {
    return !this.solid(x + 1, y, z) || !this.solid(x - 1, y, z) || !this.solid(x, y, z + 1) || !this.solid(x, y, z - 1);
  }

  rimKey(x, y, z) {
    return (y * WORLD.sz + z) * WORLD.sx + x;
  }

  /** Keep the rim index honest for one cell: solid, open to the side, and not under a hold. */
  updateRimAt(x, y, z) {
    if (!this.inBounds(x, y, z)) return;
    const key = this.rimKey(x, y, z);
    const member = this.solid(x, y, z) && this.rimExposed(x, y, z) && !this.heldByAnchor(x, y, z);
    if (member === this.rimLookup.has(key)) return;
    if (member) {
      this.rimLookup.add(key);
      this.rim.push({ x, y, z });
    } else {
      this.rimLookup.delete(key);
      this.rimDirty = true;
    }
  }

  /** The rim, one entry per block that can break off; the list is compacted after removals. */
  rimBlocks() {
    if (!this.rim || this.rim.length === 0) this.rebuildRim();
    if (this.rimDirty) {
      this.rim = this.rim.filter((cell) => this.rimLookup.has(this.rimKey(cell.x, cell.y, cell.z)));
      this.rimDirty = false;
    }
    return this.rim;
  }

  /** Rebuild the rim from the whole grid: generation, and any anchor change. */
  rebuildRim() {
    this.rim = [];
    this.rimLookup.clear();
    for (let y = 0; y < WORLD.sy; y += 1) {
      for (let z = 0; z < WORLD.sz; z += 1) {
        for (let x = 0; x < WORLD.sx; x += 1) {
          if (!this.solid(x, y, z)) continue;
          if (!this.rimExposed(x, y, z)) continue;
          if (this.heldByAnchor(x, y, z)) continue;
          this.rimLookup.add(this.rimKey(x, y, z));
          this.rim.push({ x, y, z });
        }
      }
    }
    this.rimDirty = false;
  }

  /** The share of the island still standing, 0 to 1. */
  get integrity() {
    return clamp(this.solidCount / this.initialCount, 0, 1);
  }

  /** Walk a ray through the grid (Amanatides-Woo) and return the first solid block it meets. */
  raycast(origin, direction, maxDistance) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = Math.sign(direction.x);
    const stepY = Math.sign(direction.y);
    const stepZ = Math.sign(direction.z);
    const tDeltaX = stepX === 0 ? Infinity : Math.abs(1 / direction.x);
    const tDeltaY = stepY === 0 ? Infinity : Math.abs(1 / direction.y);
    const tDeltaZ = stepZ === 0 ? Infinity : Math.abs(1 / direction.z);
    const bound = (o, s, d) => (s > 0 ? (Math.floor(o) + 1 - o) / d : s < 0 ? (o - Math.floor(o)) / -d : Infinity);
    let tMaxX = bound(origin.x, stepX, direction.x);
    let tMaxY = bound(origin.y, stepY, direction.y);
    let tMaxZ = bound(origin.z, stepZ, direction.z);
    let nx = 0;
    let ny = 0;
    let nz = 0;
    let t = 0;
    for (let guard = 0; guard < 256 && t <= maxDistance; guard += 1) {
      if (y >= 0 && y < WORLD.sy && x >= 0 && x < WORLD.sx && z >= 0 && z < WORLD.sz) {
        const id = this.blocks[this.index(x, y, z)];
        if (id !== AIR) return { x, y, z, nx, ny, nz, block: id, distance: t };
      } else if (y < 0) {
        return null;
      }
      if (tMaxX < tMaxY && tMaxX < tMaxZ) {
        x += stepX;
        t = tMaxX;
        tMaxX += tDeltaX;
        nx = -stepX;
        ny = 0;
        nz = 0;
      } else if (tMaxY < tMaxZ) {
        y += stepY;
        t = tMaxY;
        tMaxY += tDeltaY;
        nx = 0;
        ny = -stepY;
        nz = 0;
      } else {
        z += stepZ;
        t = tMaxZ;
        tMaxZ += tDeltaZ;
        nx = 0;
        ny = 0;
        nz = -stepZ;
      }
      if (t > maxDistance) break;
    }
    return null;
  }

  /** An empty cell just above the highest block of a column, and the height to stand at. */
  landing(x, z) {
    const top = this.topY(Math.floor(x), Math.floor(z));
    if (top < 0) return null;
    return { y: top + 1, x: Math.floor(x) + 0.5, z: Math.floor(z) + 0.5 };
  }

  /** Carves the island: rim, height, strata, trees, gems, keystones and a few floating splinters. */
  generate() {
    const rng = makeRng(this.seed);
    this.blocks.fill(AIR);
    const edges = [];
    for (let z = 0; z < WORLD.sz; z += 1) {
      for (let x = 0; x < WORLD.sx; x += 1) {
        const dx = x - CENTER;
        const dz = z - CENTER;
        const r = Math.hypot(dx, dz);
        const angle = Math.atan2(dz, dx);
        const edgeR = 25.5 + ringNoise(angle, 1.15, 3) * 3.4 + fbm2(x, z, 12, 2, 5) * 1.6;
        if (r > edgeR) continue;
        const falloff = clamp((edgeR - r) / 7, 0, 1);
        const hill = fbm2(x, z, 16, 3, 11) * 1.6;
        const top = Math.round(27 + hill - (1 - falloff) * 2.5);
        const depth = Math.round(3 + Math.pow(falloff, 0.75) * 17 + fbm2(x, z, 9, 2, 23) * 2.2);
        const bottom = Math.max(2, top - depth);
        const beach = falloff < 0.1 || (top <= 25 && fbm2(x, z, 7, 2, 31) > -0.1);
        for (let y = bottom; y <= top; y += 1) {
          let id = STONE;
          if (y === top) id = beach ? SAND : GRASS;
          else if (y === top - 1) id = beach ? SAND : DIRT;
          else if (y === top - 2) id = DIRT;
          this.put(x, y, z, id);
        }
        edges.push({ x, z, top, bottom, falloff, beach });
      }
    }
    this.plantTrees(rng, edges);
    this.hideGems(rng, edges);
    this.hideKeystones(rng, edges);
    this.addSplinters(rng);
    this.countSolid();
    const spawnTop = this.topY(Math.round(CENTER), Math.round(CENTER));
    this.spawn = { x: CENTER + 0.5, y: (spawnTop < 0 ? 28 : spawnTop + 1) + 0.01, z: CENTER + 0.5 };
    this.anchors = [];
    for (let y = 0; y < WORLD.sy; y += 1) for (let z = 0; z < WORLD.sz; z += 1) for (let x = 0; x < WORLD.sx; x += 1) if (this.get(x, y, z) === ANCHOR) this.anchors.push({ x, y, z });
    this.rebuildRim();
    return this;
  }

  countSolid() {
    let n = 0;
    for (let i = 0; i < this.blocks.length; i += 1) if (this.blocks[i] !== AIR) n += 1;
    this.solidCount = n;
    this.initialCount = Math.max(1, n);
  }

  plantTrees(rng, edges) {
    let planted = 0;
    for (let attempt = 0; attempt < 220 && planted < 7; attempt += 1) {
      const e = edges[Math.floor(rng.next() * edges.length)];
      if (!e || e.beach || e.falloff < 0.45) continue;
      if (this.get(e.x, e.top, e.z) !== GRASS) continue;
      let clear = true;
      for (let dx = -3; dx <= 3 && clear; dx += 1) for (let dz = -3; dz <= 3; dz += 1) if (this.get(e.x + dx, e.top + 2, e.z + dz) === WOOD) clear = false;
      if (!clear) continue;
      const height = 4 + Math.floor(rng.next() * 2);
      for (let i = 1; i <= height; i += 1) this.put(e.x, e.top + i, e.z, WOOD);
      const crown = e.top + height;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -2; dx <= 2; dx += 1) {
          for (let dz = -2; dz <= 2; dz += 1) {
            const d = Math.abs(dx) + Math.abs(dz) + Math.abs(dy) * 1.4;
            if (d > 3.4) continue;
            if (dx === 0 && dz === 0 && dy <= 0) continue;
            if (this.get(e.x + dx, crown + dy, e.z + dz) === AIR) this.put(e.x + dx, crown + dy, e.z + dz, LEAVES);
          }
        }
      }
      planted += 1;
    }
  }

  hideGems(rng, edges) {
    this.gems = [];
    const deep = edges.filter((e) => e.falloff > 0.35);
    for (let i = 0; i < RULES.gemsHidden && deep.length > 0; i += 1) {
      for (let tries = 0; tries < 40; tries += 1) {
        const e = deep[Math.floor(rng.next() * deep.length)];
        const span = Math.max(1, e.top - e.bottom - 4);
        const y = e.bottom + 2 + Math.floor(rng.next() * span);
        if (this.get(e.x, y, e.z) !== STONE) continue;
        this.put(e.x, y, e.z, GEM);
        this.gems.push({ x: e.x, y, z: e.z });
        break;
      }
    }
  }

  hideKeystones(rng, edges) {
    const deep = edges.filter((e) => e.falloff > 0.5);
    for (let i = 0; i < RULES.anchorsHidden; i += 1) {
      for (let tries = 0; tries < 40; tries += 1) {
        const e = deep[Math.floor(rng.next() * deep.length)];
        const span = Math.max(1, e.top - e.bottom - 5);
        const y = e.bottom + 3 + Math.floor(rng.next() * span);
        if (this.get(e.x, y, e.z) !== STONE) continue;
        this.put(e.x, y, e.z, ANCHOR);
        break;
      }
    }
  }

  /** Small rocks floating beyond the rim: the island is not the only thing in the sky. */
  addSplinters(rng) {
    for (let i = 0; i < 6; i += 1) {
      const angle = rng.next() * Math.PI * 2;
      const dist = 33 + rng.next() * 9;
      const cx = Math.round(CENTER + Math.cos(angle) * dist);
      const cz = Math.round(CENTER + Math.sin(angle) * dist);
      const cy = 12 + Math.floor(rng.next() * 20);
      const radius = 1.2 + rng.next() * 1.9;
      for (let dy = -2; dy <= 2; dy += 1) {
        for (let dx = -3; dx <= 3; dx += 1) {
          for (let dz = -3; dz <= 3; dz += 1) {
            if (Math.hypot(dx, dy * 1.5, dz) > radius) continue;
            if (!this.inBounds(cx + dx, cy + dy, cz + dz)) continue;
            this.put(cx + dx, cy + dy, cz + dz, rng.chance(0.25) ? DIRT : STONE);
          }
        }
      }
    }
  }
}
