// Entry point: reads the seed and the screenshot scene from the URL, builds the island, and runs the
// fixed-step loop. Everything it needs is a file beside it; nothing is fetched.
import { DEFAULT_SEED, STEP } from './config.js';
import { IslandGame } from './game.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const seedParam = Number(params.get('seed'));
const seed = Number.isFinite(seedParam) && seedParam > 0 ? Math.floor(seedParam) : DEFAULT_SEED;

const canvas = document.getElementById('game');
const ui = document.getElementById('ui');

let game;
try {
  game = new IslandGame(canvas, ui, seed);
} catch (error) {
  const note = document.createElement('div');
  note.className = 'loading';
  note.textContent = 'RIMBREAK needs WebGL in a desktop browser';
  document.body.appendChild(note);
  throw error;
}
window.__game = game;

const shot = params.get('shot');
if (shot) {
  stageShot(shot, game);
  // A few frames so the chunk meshes and the atlas are uploaded before the still is taken.
  for (let i = 0; i < 4; i += 1) game.render(STEP);
  window.__shotReady = true;
  window.__shotName = shot;
} else {
  window.addEventListener('resize', () => game.renderer.resize());
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) game.onUnlock();
  });

  let last = performance.now();
  let accumulator = 0;
  const frame = (now) => {
    const delta = Math.min(0.25, (now - last) / 1000);
    last = now;
    accumulator += delta;
    let steps = 0;
    while (accumulator >= STEP && steps < 5) {
      game.step(STEP);
      accumulator -= STEP;
      steps += 1;
    }
    if (steps === 0 && accumulator > 0) {
      // Keep the camera and the clock moving on very fast displays.
      game.step(delta);
      accumulator = 0;
    }
    game.render(delta);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  game.hud.showTitle();
}
