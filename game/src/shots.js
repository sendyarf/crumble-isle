// The screenshot scenes behind ?shot=start|play|end&seed=N. Each one builds the run deterministically
// from the seed and leaves the page in the state the picture shows, so the same seed always gives the
// same frame: the title over the island, a worked rim above the void, and a run lost to the void.
import { AIR, ANCHOR, GEM, RULES, STONE, WOOD } from './config.js';
import { STATE } from './game.js';
import { makeRng } from './noise.js';

const CENTER = 32;

/** The direction from `from` to `to`, as the yaw and pitch the camera rig wants. */
function lookAt(from, to) {
  const dx = to.x - from.x;
  const dy = to.y - from.y;
  const dz = to.z - from.z;
  const len = Math.max(0.0001, Math.hypot(dx, dy, dz));
  return { yaw: Math.atan2(-dx, -dz), pitch: Math.asin(dy / len) };
}

const unit = (x, z) => {
  const len = Math.max(0.0001, Math.hypot(x, z));
  return { x: x / len, z: z / len };
};

/** True when the straight line between two points crosses no block: a clear line of sight. */
function clearLine(world, from, to, samples = 16) {
  for (let i = 1; i <= samples; i += 1) {
    const t = i / samples;
    const x = Math.floor(from.x + (to.x - from.x) * t);
    const y = Math.floor(from.y + (to.y - from.y) * t);
    const z = Math.floor(from.z + (to.z - from.z) * t);
    if (world.solid(x, y, z)) return false;
  }
  return true;
}

/** True when no trunk or canopy stands within `radius` blocks of a cell: a clear stretch of rim. */
function noTreeNear(world, cell, radius = 9) {
  for (let dy = -3; dy <= 10; dy += 1) {
    for (let dz = -radius; dz <= radius; dz += 1) {
      for (let dx = -radius; dx <= radius; dx += 1) {
        const id = world.get(cell.x + dx, cell.y + dy, cell.z + dz);
        if (id === WOOD || id === 6) return false;
      }
    }
  }
  return true;
}

/**
 * Find the vantage the play shot is taken from: a stone shelf built out over the void, the camera
 * standing on its lip and looking back along the broken cliff, so the fall and the drop are both in
 * frame instead of open sky.
 */
function findRimVantage(world) {
  const candidates = world
    .rimBlocks()
    .filter((cell) => cell.x > 34 && cell.y >= 23 && world.solid(cell.x, cell.y - 1, cell.z))
    .sort((a, b) => b.y - a.y || a.z - b.z);
  for (const rim of candidates) {
    if (!noTreeNear(world, rim)) continue;
    const out = unit(rim.x - CENTER, rim.z - CENTER);
    const tangent = { x: -out.z, z: out.x };
    for (const sign of [1, -1]) {
      const from = {
        x: rim.x + 0.5 + out.x * 14 + tangent.x * 6 * sign,
        y: rim.y + 7.4,
        z: rim.z + 0.5 + out.z * 14 + tangent.z * 6 * sign,
      };
      const to = {
        x: rim.x + 0.5 + tangent.x * 4 * sign - out.x * 1,
        y: rim.y - 4.5,
        z: rim.z + 0.5 + tangent.z * 4 * sign - out.z * 1,
      };
      if (!clearLine(world, from, to)) continue;
      return { rim, from, look: lookAt(from, to), out, tangent, sign };
    }
  }
  return null;
}

/**
 * The worked edge the shot shows: a stone shelf standing out over the void, a plank lip on the rim
 * and a keystone planted on the ground behind it.
 */
function dressTheRim(game, vantage) {
  const world = game.world;
  const { rim, out, tangent, sign } = vantage;
  const y = rim.y;
  // The shelf the camera stands on: a stone platform jutting out over the drop.
  for (let a = -2; a <= 2; a += 1) {
    for (let b = 0; b <= 5; b += 1) {
      const x = Math.round(rim.x + tangent.x * a + out.x * b);
      const z = Math.round(rim.z + tangent.z * a + out.z * b);
      if (!world.inBounds(x, y, z)) continue;
      if (world.get(x, y, z) === AIR) world.set(x, y, z, b === 5 ? WOOD : STONE);
    }
  }
  for (let i = 1; i <= 2; i += 1) {
    const x = Math.round(rim.x + out.x * i);
    const z = Math.round(rim.z + out.z * i);
    if (world.get(x, y, z) === AIR) world.set(x, y, z, WOOD);
  }
  const ax = Math.round(rim.x - out.x * 3 + tangent.x * 5 * sign);
  const az = Math.round(rim.z - out.z * 3 + tangent.z * 5 * sign);
  if (world.get(ax, y, az) === AIR && world.solid(ax, y - 1, az)) {
    world.set(ax, y, az, ANCHOR);
  }
  game.renderer.refreshHolds();
}

/** Blocks already tumbling below the rim, so the fall into the void reads at a glance. */
function tumbleDebris(game, vantage, count = 14) {
  const renderer = game.renderer;
  const { rim, out, tangent, sign } = vantage;
  const rng = makeRng(9917);
  for (let i = 0; i < count; i += 1) {
    const along = (rng.next() * 13 - 6.5) * sign;
    const side = 0.8 + rng.next() * 3.4;
    const x = rim.x + 0.5 + out.x * side + tangent.x * along;
    const z = rim.z + 0.5 + out.z * side + tangent.z * along;
    const y = rim.y - 1.2 - rng.next() * 11;
    renderer.dropDebris(x, y, z, [1, 2, 3, 5, 2, 4][i % 6], 0.3 + rng.next() * 0.5);
  }
  renderer.updateDebris(0.35);
}

/**
 * The close shot: standing on a shelf built out past the rim, pick half-sunk into the block under the
 * crosshair, dust in the air and the void just past the edge.
 */
function stageMine(game) {
  game.start(false);
  game.renderer.setToolVisible(true);
  game.collapse.carveFor(85);
  const candidates = game.world
    .rimBlocks()
    .filter((cell) => cell.x > 34 && cell.y >= 24 && game.world.solid(cell.x, cell.y - 1, cell.z) && noTreeNear(game.world, cell, 6))
    .sort((a, b) => b.y - a.y);
  const rim = candidates[0] || { x: 40, y: 27, z: 32 };
  const out = unit(rim.x - CENTER, rim.z - CENTER);
  const tangent = { x: -out.z, z: out.x };
  // A plank walkway out over the drop, the way a player reaches the edge.
  for (let b = 0; b <= 3; b += 1) {
    for (let a = -1; a <= 1; a += 1) {
      const x = Math.round(rim.x + out.x * b + tangent.x * a);
      const z = Math.round(rim.z + out.z * b + tangent.z * a);
      if (game.world.get(x, rim.y, z) === AIR) game.world.set(x, rim.y, z, b === 0 ? STONE : WOOD);
    }
  }
  const from = {
    x: rim.x + 0.5 + out.x * 3.4 - tangent.x * 1.4,
    y: rim.y + 1.35,
    z: rim.z + 0.5 + out.z * 3.4 - tangent.z * 1.4,
  };
  const to = { x: rim.x + 0.5, y: rim.y + 0.4, z: rim.z + 0.5 };
  const look = lookAt(from, to);
  game.player.pos = { x: from.x, y: from.y - 1.62, z: from.z };
  game.player.yaw = look.yaw;
  game.player.pitch = look.pitch;
  game.demoRig = { x: from.x, y: from.y, z: from.z, yaw: look.yaw, pitch: look.pitch };
  const eye = { x: from.x, y: from.y, z: from.z };
  const hit = game.world.raycast(eye, game.player.forward(), RULES.reach);
  if (hit) {
    game.renderer.setHighlight(hit);
    game.renderer.setCrack(hit, 0.62);
    game.renderer.burst(hit.x + 0.5, hit.y + 0.6, hit.z + 0.5, hit.block, 12);
    game.renderer.crack.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
  }
  game.gems = 2;
  game.lives = 3;
  game.inventory[STONE] = 22;
  game.inventory[WOOD] = 11;
  game.inventory[ANCHOR] = 1;
  game.selected = 0;
  game.elapsed = game.collapse.clock;
  tumbleDebris(game, { rim, out, tangent, sign: 1 }, 9);
  game.hud.hideEnd();
  game.hud.hideTitle();
  game.hud.message.classList.remove('visible');
  game.hud.update(game.hudState());
}

/**
 * Put the page in the named screenshot scene. `start` shows the title, `play` a worked rim over the
 * void, `mine` the pick at the edge, and `end` the screen a fall into the void earns.
 */
export function stageShot(name, game) {
  game.titleAngle = 2.15;
  if (name === 'play') {
    game.start(false);
    game.collapse.carveFor(232);
    const vantage = findRimVantage(game.world);
    game.demoRig = null;
    game.renderer.setToolVisible(false);
    if (vantage) {
      game.player.pos = { x: vantage.from.x, y: vantage.from.y - 1.62, z: vantage.from.z };
      game.player.yaw = vantage.look.yaw;
      game.player.pitch = vantage.look.pitch;
      game.demoRig = { x: vantage.from.x, y: vantage.from.y, z: vantage.from.z, yaw: vantage.look.yaw, pitch: vantage.look.pitch };
      tumbleDebris(game, vantage, 12);
    }
    game.gems = 4;
    game.lives = 3;
    game.inventory[STONE] = 14;
    game.inventory[WOOD] = 9;
    game.inventory[ANCHOR] = 2;
    game.inventory[GEM] = 0;
    game.selected = 1;
    game.elapsed = game.collapse.clock;
    game.hud.hideEnd();
    game.hud.hideTitle();
    game.hud.message.classList.remove('visible');
    game.hud.update(game.hudState());
    return;
  }
  if (name === 'mine') {
    stageMine(game);
    return;
  }
  if (name === 'end') {
    game.start(false);
    game.renderer.setToolVisible(false);
    game.collapse.carveFor(95);
    game.gems = 5;
    game.lives = 1;
    game.elapsed = game.collapse.clock;
    game.hud.update(game.hudState());
    game.lives = 0;
    game.endRun(false, 'void');
    game.titleAngle = 2.6;
    return;
  }
  game.state = STATE.TITLE;
  game.hud.showTitle();
  game.hud.update(game.hudState());
}
