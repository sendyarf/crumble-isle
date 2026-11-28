// The block kinds and the art: every face of every block is painted here, pixel by pixel, into one
// texture atlas. Nothing is loaded from disk or the network; the canvas is the only source of art.
import { AIR, ANCHOR, DIRT, GEM, GRASS, LEAVES, SAND, STONE, WOOD, ATLAS } from './config.js';
import { hash3 } from './noise.js';

/** Tile numbers in the atlas, in reading order. */
const T = {
  grassTop: 0,
  grassSide: 1,
  dirt: 2,
  stone: 3,
  sand: 4,
  woodSide: 5,
  woodTop: 6,
  leaves: 7,
  gem: 8,
  anchor: 9,
};

/**
 * One block kind: the tiles of its top, side and bottom face, how long it takes to mine, whether it
 * is solid, and the colour its dust and debris take.
 */
export const BLOCKS = [
  { name: 'air', solid: false, top: -1, side: -1, bottom: -1, hardness: 0, color: '#000000', dust: '#000000' },
  { name: 'turf', solid: true, top: T.grassTop, side: T.grassSide, bottom: T.dirt, hardness: 0.4, color: '#5aa347', dust: '#4d8a3c' },
  { name: 'soil', solid: true, top: T.dirt, side: T.dirt, bottom: T.dirt, hardness: 0.3, color: '#8b5a33', dust: '#7a4d2b' },
  { name: 'basalt', solid: true, top: T.stone, side: T.stone, bottom: T.stone, hardness: 0.8, color: '#878c95', dust: '#767b84' },
  { name: 'grit', solid: true, top: T.sand, side: T.sand, bottom: T.sand, hardness: 0.25, color: '#e0cc91', dust: '#d5c084' },
  { name: 'bark', solid: true, top: T.woodTop, side: T.woodSide, bottom: T.woodTop, hardness: 0.6, color: '#7d5636', dust: '#6b4829' },
  { name: 'bough', solid: true, top: T.leaves, side: T.leaves, bottom: T.leaves, hardness: 0.2, color: '#42833a', dust: '#376f31' },
  { name: 'emberglass', solid: true, top: T.gem, side: T.gem, bottom: T.gem, hardness: 1.1, color: '#35c8c4', dust: '#4fe3dd' },
  { name: 'keystone', solid: true, top: T.anchor, side: T.anchor, bottom: T.anchor, hardness: 1.6, color: '#4a5566', dust: '#5fe6c8' },
];

/** Names shown in the hotbar, in the order of config's HOTBAR. */
export const BLOCK_NAMES = BLOCKS.map((b) => b.name);
export const isSolid = (id) => id !== AIR;
export const tileOf = (id, face) => BLOCKS[id][face < 0 ? 'side' : face === 0 ? 'top' : 'bottom'];

/** A palette of shades around one base colour, per tile, so the pixels read as a material. */
function shade(hex, amount) {
  const n = parseInt(hex.slice(1), 16);
  const r = Math.max(0, Math.min(255, ((n >> 16) & 255) + amount));
  const g = Math.max(0, Math.min(255, ((n >> 8) & 255) + amount));
  const b = Math.max(0, Math.min(255, (n & 255) + amount));
  return `rgb(${r},${g},${b})`;
}

/**
 * Paints one atlas tile with `paint`, which is handed a pixel setter and a stable random number
 * source, so every speck of the texture is reproducible from the tile number.
 */
function paintTile(ctx, tile, paint) {
  const { cols, tile: size } = ATLAS;
  const ox = (tile % cols) * size;
  const oy = Math.floor(tile / cols) * size;
  const put = (x, y, color) => {
    if (x < 0 || y < 0 || x >= size || y >= size) return;
    ctx.fillStyle = color;
    ctx.fillRect(ox + x, oy + y, 1, 1);
  };
  const rnd = (x, y, salt = 0) => hash3(tile * 131 + x, y * 7 + salt, tile);
  paint({ put, rnd, size });
}

/** A block of pixel noise: base colour plus per-pixel jitter, then a few lighter and darker specks. */
function grain({ put, rnd, size }, base, jitter, dark, light, darkChance = 0.12, lightChance = 0.1) {
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const j = Math.round((rnd(x, y) - 0.5) * jitter);
      put(x, y, shade(base, j));
    }
  }
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const r = rnd(x, y, 9);
      if (r < darkChance) put(x, y, shade(base, -dark - Math.round(rnd(x, y, 3) * dark)));
      else if (r > 1 - lightChance) put(x, y, shade(base, light));
    }
  }
}

function paintGrassTop(t) {
  grain(t, '#5aa347', 26, 22, 18, 0.16, 0.14);
  const { put, rnd, size } = t;
  for (let i = 0; i < 26; i += 1) {
    const x = Math.floor(rnd(i, 1) * size);
    const y = Math.floor(rnd(i, 2) * size);
    put(x, y, shade('#4d8a3c', Math.round(rnd(i, 3) * 10)));
    put(x, y - 1, '#6bb955');
    if (rnd(i, 4) > 0.5) put(x + 1, y + 1, '#3f7a33');
  }
}

function paintGrassSide(t) {
  grain(t, '#8b5a33', 28, 24, 14, 0.12, 0.08);
  const { put, rnd, size } = t;
  // A ragged turf lip over the soil: the depth of the green varies column by column.
  for (let x = 0; x < size; x += 1) {
    const depth = 7 + Math.floor(rnd(x, 5) * 4);
    for (let y = 0; y < depth; y += 1) {
      const g = y === 0 ? '#6bb955' : y === depth - 1 ? '#417a33' : shade('#5aa347', Math.round((rnd(x, y) - 0.5) * 22));
      put(x, y, g);
    }
    if (rnd(x, 7) > 0.6) put(x, depth, '#4b8a3b');
  }
  for (let i = 0; i < 10; i += 1) {
    const x = Math.floor(rnd(i, 11) * size);
    const y = Math.floor(rnd(i, 12) * size);
    put(x, y, shade('#8b5a33', -30));
    put(x, y + 1, shade('#8b5a33', 16));
  }
}

function paintDirt(t) {
  grain(t, '#8b5a33', 30, 26, 16, 0.13, 0.08);
  const { put, rnd, size } = t;
  for (let i = 0; i < 12; i += 1) {
    const x = Math.floor(rnd(i, 21) * (size - 2));
    const y = Math.floor(rnd(i, 22) * (size - 1));
    put(x, y, '#6f4527');
    put(x + 1, y, '#7d5030');
    put(x, y + 1, '#5f3c22');
    if (rnd(i, 23) > 0.6) put(x + 1, y - 1, '#9c6a3f');
  }
}

function paintStone(t) {
  grain(t, '#878c95', 22, 22, 16, 0.1, 0.1);
  const { put, rnd, size } = t;
  // Two or three cracks, drawn as short wandering dark lines.
  for (let c = 0; c < 3; c += 1) {
    let x = Math.floor(rnd(c, 31) * size);
    let y = Math.floor(rnd(c, 32) * size);
    for (let s = 0; s < 9; s += 1) {
      put(x, y, '#61666e');
      if (rnd(c * 10 + s, 33) > 0.5) x += 1;
      else y += 1;
      if (s % 3 === 2) x -= 1;
    }
  }
  for (let i = 0; i < 8; i += 1) {
    const x = Math.floor(rnd(i, 34) * size);
    const y = Math.floor(rnd(i, 35) * size);
    put(x, y, '#9ba1a9');
    put(x + 1, y, '#7b8088');
  }
}

function paintSand(t) {
  grain(t, '#e0cc91', 22, 18, 22, 0.1, 0.14);
  const { put, rnd, size } = t;
  for (let row = 3; row < size; row += 7) {
    for (let x = 0; x < size; x += 1) {
      if (rnd(x, row, 41) > 0.35) put(x, row + Math.round(Math.sin((x + row) * 0.6)), '#d3bd7c');
    }
  }
}

function paintWoodSide(t) {
  grain(t, '#7d5636', 20, 22, 14, 0.1, 0.1);
  const { put, rnd, size } = t;
  // Bark runs up the trunk: long vertical grooves with a knot or two.
  for (let i = 0; i < 6; i += 1) {
    const x = Math.floor(rnd(i, 51) * size);
    for (let y = 0; y < size; y += 1) put(x, y, shade('#654427', Math.round((rnd(i, y) - 0.5) * 14)));
    for (let y = 0; y < size; y += 1) if (rnd(i, y, 5) > 0.7) put(x + 1, y, '#8f6640');
  }
  const kx = 6 + Math.floor(rnd(1, 52) * 18);
  const ky = 8 + Math.floor(rnd(2, 53) * 14);
  for (let dy = -2; dy <= 2; dy += 1) {
    for (let dx = -2; dx <= 2; dx += 1) {
      if (dx * dx + dy * dy <= 3) put(kx + dx, ky + dy, dy <= 0 ? '#5c3d22' : '#956a44');
    }
  }
}

function paintWoodTop(t) {
  grain(t, '#a9793f', 18, 18, 12, 0.08, 0.1);
  const { put, size } = t;
  const c = size / 2 - 0.5;
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const d = Math.hypot(x - c, y - c);
      if (d > size / 2 - 1.2) put(x, y, '#654427');
      else if (Math.floor(d / 2.2) % 2 === 0) put(x, y, '#a9793f');
      else put(x, y, '#8d6234');
    }
  }
  put(Math.round(c), Math.round(c), '#5c3d22');
}

function paintLeaves(t) {
  grain(t, '#3d7a34', 34, 26, 18, 0.2, 0.1);
  const { put, rnd, size } = t;
  for (let i = 0; i < 30; i += 1) {
    const x = Math.floor(rnd(i, 61) * size);
    const y = Math.floor(rnd(i, 62) * size);
    const bright = rnd(i, 63) > 0.5;
    put(x, y, bright ? '#5fa94b' : '#2f6128');
    if (bright) put(x + 1, y - 1, '#71bb56');
  }
  for (let i = 0; i < 9; i += 1) {
    const x = Math.floor(rnd(i, 64) * (size - 2));
    const y = Math.floor(rnd(i, 65) * (size - 2));
    put(x, y, '#24501f');
    put(x + 1, y, '#24501f');
    put(x, y + 1, '#2c5c25');
  }
}

function paintGem(t) {
  grain(t, '#7d828b', 20, 20, 14, 0.08, 0.08);
  const { put, rnd, size } = t;
  const clusters = [
    { x: 9, y: 10, r: 5 },
    { x: 21, y: 20, r: 6 },
    { x: 22, y: 8, r: 3.5 },
    { x: 8, y: 23, r: 3 },
  ];
  for (const cl of clusters) {
    for (let y = Math.floor(cl.y - cl.r); y <= cl.y + cl.r; y += 1) {
      for (let x = Math.floor(cl.x - cl.r); x <= cl.x + cl.r; x += 1) {
        const d = Math.hypot(x - cl.x, (y - cl.y) * 1.25);
        if (d > cl.r) continue;
        const facet = (x + y) % 4;
        const c = d < cl.r * 0.4 ? '#c8fbf7' : facet === 0 ? '#7ef0e6' : facet === 1 ? '#33c9c2' : facet === 2 ? '#1f9d99' : '#5ce0d8';
        put(x, y, c);
      }
    }
  }
  for (let i = 0; i < 6; i += 1) {
    const x = Math.floor(rnd(i, 71) * size);
    const y = Math.floor(rnd(i, 72) * size);
    put(x, y, '#f2fffe');
  }
}

function paintAnchor(t) {
  grain(t, '#3b4450', 14, 16, 14, 0.06, 0.05);
  const { put, size } = t;
  const c = size / 2 - 0.5;
  // A metal plate with a bright rivet in each corner and a glowing rune ring in the middle.
  for (let i = 0; i < size; i += 1) {
    put(i, 0, '#59636f');
    put(0, i, '#59636f');
    put(i, size - 1, '#242a33');
    put(size - 1, i, '#242a33');
  }
  for (const [cx, cy] of [[4, 4], [size - 5, 4], [4, size - 5], [size - 5, size - 5]]) {
    for (let dy = 0; dy < 2; dy += 1) for (let dx = 0; dx < 2; dx += 1) put(cx + dx, cy + dy, '#8d99a6');
  }
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const d = Math.hypot(x - c, y - c);
      if (Math.abs(d - 9) < 1.1) put(x, y, '#4fe6c8');
      else if (Math.abs(d - 9) < 2.2) put(x, y, '#25706b');
      else if (d < 3.2) put(x, y, d < 1.4 ? '#d8fff7' : '#5fc9bd');
      else if (Math.abs(d - 5.4) < 0.7) put(x, y, '#2f8f88');
    }
  }
}

/** Paints the whole atlas: sixteen tiles, each a block face or a spare. */
export function buildAtlasCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS.cols * ATLAS.tile;
  canvas.height = ATLAS.rows * ATLAS.tile;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const tile = (n, paint) => paintTile(ctx, n, paint);
  tile(T.grassTop, paintGrassTop);
  tile(T.grassSide, paintGrassSide);
  tile(T.dirt, paintDirt);
  tile(T.stone, paintStone);
  tile(T.sand, paintSand);
  tile(T.woodSide, paintWoodSide);
  tile(T.woodTop, paintWoodTop);
  tile(T.leaves, paintLeaves);
  tile(T.gem, paintGem);
  tile(T.anchor, paintAnchor);
  // Spare tiles repeat stone, so a mistaken index shows a rock rather than a hole.
  for (let n = 10; n < ATLAS.cols * ATLAS.rows; n += 1) tile(n, paintStone);
  return canvas;
}

/** The atlas is painted once and shared by the renderer and the hotbar icons. */
let sharedAtlas = null;
export function getAtlasCanvas() {
  if (!sharedAtlas) sharedAtlas = buildAtlasCanvas();
  return sharedAtlas;
}

/** Five crack stages drawn side by side: the overlay shown on the block being mined. */
export function buildCrackCanvas() {
  const stages = 5;
  const canvas = document.createElement('canvas');
  const size = ATLAS.tile;
  canvas.width = size * stages;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const c = size / 2 - 0.5;
  const spokes = 9;
  for (let stage = 1; stage < stages; stage += 1) {
    const grow = stage / (stages - 1);
    ctx.fillStyle = 'rgba(8, 12, 16, 0.92)';
    for (let s = 0; s < spokes; s += 1) {
      const angle = (s / spokes) * Math.PI * 2 + hash3(s, stage, 3) * 0.6;
      const len = (size * 0.16 + grow * size * 0.42) * (0.6 + hash3(s, stage, 7) * 0.6);
      let x = c;
      let y = c;
      for (let step = 0; step < len; step += 1) {
        x += Math.cos(angle) * (0.9 + Math.sin(step * 0.9 + s) * 0.35);
        y += Math.sin(angle) * (0.9 + Math.cos(step * 1.1 + s) * 0.35);
        if (x < 0 || y < 0 || x >= size || y >= size) break;
        ctx.fillRect(stage * size + Math.floor(x), Math.floor(y), 1, 1);
        if (step % 5 === 0) ctx.fillRect(stage * size + Math.floor(x) + 1, Math.floor(y), 1, 1);
      }
    }
  }
  return canvas;
}

/** A soft round dot, used for dust and spark particles. */
export function buildDustCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  const grad = ctx.createRadialGradient(16, 16, 0, 16, 16, 16);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.45, 'rgba(255,255,255,0.75)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 32, 32);
  return canvas;
}

/** A speckled grey chunk texture; debris and falling blocks are tinted by their block's colour. */
export function buildChunkCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = 16;
  canvas.height = 16;
  const ctx = canvas.getContext('2d');
  for (let y = 0; y < 16; y += 1) {
    for (let x = 0; x < 16; x += 1) {
      const v = 168 + Math.round((hash3(x, y, 91) - 0.5) * 66);
      ctx.fillStyle = `rgb(${v},${v},${v})`;
      ctx.fillRect(x, y, 1, 1);
    }
  }
  ctx.fillStyle = 'rgba(0,0,0,0.18)';
  ctx.fillRect(0, 0, 16, 1);
  ctx.fillRect(0, 0, 1, 16);
  return canvas;
}
