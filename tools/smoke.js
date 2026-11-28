// Evaluated in the page by tools/eval.mjs: a short scripted run that exercises the whole loop.
(() => {
  const g = window.__game;
  const out = [];
  const fail = (where, error) => out.push({ where, error: String((error && error.stack) || error) });
  try {
    g.start(false);
    g.input.enabled = true;
    out.push({ start: g.state, solid: g.world.solidCount, rim: g.world.rimBlocks().length });
    // Dig straight down for five seconds with the pick held.
    g.player.pitch = -1.45;
    g.input.mine = true;
    for (let i = 0; i < 300; i += 1) g.step(1 / 60);
    g.input.mine = false;
    out.push({ afterDig: { y: Number(g.player.pos.y.toFixed(2)), inv: g.inventory, gems: g.gems, lives: g.lives, state: g.state } });
    // Place a block under the crosshair.
    const before = g.world.solidCount;
    g.selected = 0;
    g.input.slotIndex = 0;
    g.input.placeQueued = true;
    g.step(1 / 60);
    out.push({ placeDelta: g.world.solidCount - before, soil: g.inventory[2] });
    // Walk for three seconds.
    g.input.keys = new Set(['KeyW']);
    for (let i = 0; i < 180; i += 1) g.step(1 / 60);
    g.input.keys = new Set();
    out.push({ afterWalk: { x: Number(g.player.pos.x.toFixed(2)), y: Number(g.player.pos.y.toFixed(2)), z: Number(g.player.pos.z.toFixed(2)), onGround: g.player.onGround } });
    // Let the collapse run a whole minute and count what it took.
    const rimBefore = g.world.solidCount;
    for (let i = 0; i < 3600; i += 1) g.step(1 / 60);
    out.push({ afterMinute: { eaten: rimBefore - g.world.solidCount, elapsed: Number(g.elapsed.toFixed(1)), integrity: Number(g.world.integrity.toFixed(3)), lives: g.lives, state: g.state } });
    // Force a win: hand over the gems the run still needs.
    g.gems = 8;
    g.state = 'play';
    g.endRun(true, 'gems');
    out.push({ win: g.state, endVisible: !g.hud.end.classList.contains('hidden') });
  } catch (error) {
    fail('smoke', error);
  }
  return out;
})();
