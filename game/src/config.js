// Every tuning number of RIMBREAK in one place: the world's extent, the block ids, the texture
// atlas layout, the player's body and speed, and the rules of the collapse.

/** Fixed simulation step, in seconds. */
export const STEP = 1 / 60;

/** The voxel grid, in blocks. The island is carved inside it; everything else is air and the void. */
export const WORLD = { sx: 64, sy: 48, sz: 64 };

/** A render chunk covers this many columns on each side; meshes are rebuilt per chunk when blocks change. */
export const CHUNK = 16;

/** Texture atlas: 4 by 4 tiles of 32 px, so one tile is a block face. */
export const ATLAS = { cols: 4, rows: 4, tile: 32 };

/** Block ids. 0 is air; every solid block is one of the rest. */
export const AIR = 0;
export const GRASS = 1;
export const DIRT = 2;
export const STONE = 3;
export const SAND = 4;
export const WOOD = 5;
export const LEAVES = 6;
export const GEM = 7;
export const ANCHOR = 8;

/** The rules of the run. */
export const RULES = {
  lives: 3,
  gemGoal: 8,
  gemsHidden: 16,
  anchorsHidden: 4,
  // The rim breaks a block every `crumbleSlow` seconds at the start, easing to `crumbleFast` when
  // the collapse timer runs out.
  collapseSeconds: 240,
  crumbleSlow: 1.5,
  crumbleFast: 0.22,
  // How far an anchor holds the ground around it, in blocks.
  anchorRadius: 7,
  // Placing an anchor also stiffens the whole rim for a moment.
  anchorCalm: 6,
  reach: 5.5,
  // One keystone is in the pack from the start, so the answer to the collapse is in hand from the
  // first minute; the rest are buried in the stone.
  startBlocks: { [DIRT]: 10, [STONE]: 6, [ANCHOR]: 1 },
};

/** The player's body, in blocks and seconds. Position is the centre of the feet. */
export const PLAYER = {
  width: 0.6,
  height: 1.8,
  eye: 1.62,
  walk: 5.0,
  sprint: 7.4,
  jump: 8.6,
  gravity: 26,
  fallLimit: -18,
};

/** Hotbar order: keys 1 to 6 and the mouse wheel. */
export const HOTBAR = [DIRT, STONE, SAND, WOOD, LEAVES, ANCHOR];

/** The seed a session uses when the URL names none. */
export const DEFAULT_SEED = 20261128;
