// Evaluated in the page by tools/eval.mjs: a short scripted run that exercises the whole loop.
(() => {
  const g = window.__game;
  const out = [];
  try {
    g.start(false);
    g.input.enabled = true;
    out.push({ start: g.state, solid: g.world.solidCount, rim: g.world.rimBlocks().length, gemMarks: g.renderer.gemMarks.children.length, signal: Number(g.nearestGem().distance.toFixed(1)) });
    // Dig straight down for five seconds with the pick held.
    g.player.pitch = -1.45;
    g.input.mine = true;
    for (let i = 0; i < 300; i += 1) g.step(1 / 60);
    g.input.mine = false;
    out.push({ afterDig: { y: Number(g.player.pos.y.toFixed(2)), inv: g.inventory, state: g.state } });
    // Take one gem out of the deep the way breaking a block does, and check the counter follows.
    const gem = g.world.gems.slice().sort((a, b) => b.y - a.y)[0];
    const marksBefore = g.renderer.gemMarks.children.length;
    g.breakBlock(gem.x, gem.y, gem.z, 7);
    out.push({ gemMined: g.gems, marksLeft: g.renderer.gemMarks.children.length, marksBefore });
    // Place a block against the face of the ground two blocks ahead.
    g.player.pos = { x: 31.5, y: g.world.topY(31, 31) + 1.02, z: 31.5 };
    g.player.yaw = 0;
    g.player.pitch = -0.62;
    g.inventory[2] = 5;
    g.selected = 0;
    g.input.slotIndex = 0;
    const hit = g.aim();
    const before = g.world.solidCount;
    g.input.placeQueued = true;
    g.step(1 / 60);
    out.push({ aimAt: hit && { x: hit.x, y: hit.y, z: hit.z, block: hit.block }, placeDelta: g.world.solidCount - before, soil: g.inventory[2] });
    // Run a minute of collapse and count what fell.
    const solidBefore = g.world.solidCount;
    for (let i = 0; i < 3600; i += 1) g.step(1 / 60);
    out.push({ afterMinute: { eaten: solidBefore - g.world.solidCount, elapsed: Number(g.elapsed.toFixed(1)), integrity: Number(g.world.integrity.toFixed(3)), lives: g.lives, state: g.state } });
    g.gems = 8;
    g.state = 'play';
    g.endRun(true, 'gems');
    out.push({ win: g.state, endVisible: !g.hud.end.classList.contains('hidden') });
  } catch (error) {
    out.push({ error: String((error && error.stack) || error) });
  }
  return out;
})();
