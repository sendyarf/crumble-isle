// The HUD and the screens: lives, gems, the collapse clock, the island's integrity, the hotbar and
// the title, win and lose panels. This module owns the DOM; the game only tells it what to show.
import { ATLAS, HOTBAR, RULES } from './config.js';
import { BLOCKS, getAtlasCanvas } from './blocks.js';

const el = (tag, className, text) => {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** Draw one block face into a small canvas, for the hotbar and the title cards. */
function blockIcon(id, size = 48) {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const tile = BLOCKS[id].side;
  const col = tile % ATLAS.cols;
  const row = Math.floor(tile / ATLAS.cols);
  ctx.drawImage(getAtlasCanvas(), col * ATLAS.tile, row * ATLAS.tile, ATLAS.tile, ATLAS.tile, 0, 0, size, size);
  return canvas;
}

export class Hud {
  constructor(root, { onStart, onRestart }) {
    this.root = root;
    this.onStart = onStart;
    this.onRestart = onRestart;
    this.buildHud();
    this.buildTitle();
    this.buildEnd();
    this.messageTimer = 0;
    this.flashTimer = 0;
  }

  buildHud() {
    const hud = el('div', 'hud');
    hud.id = 'hud';
    this.hud = hud;

    const cross = el('div', 'crosshair');
    cross.innerHTML = '<span></span><span></span>';
    this.crosshair = cross;
    hud.appendChild(cross);

    const topLeft = el('div', 'panel status');
    this.livesRow = el('div', 'lives');
    this.gemsRow = el('div', 'gems');
    const gemIcon = el('span', 'gem-dot');
    this.gemText = el('span', 'gem-text', '0 / 8');
    this.gemsRow.append(gemIcon, this.gemText, el('span', 'gems-label', 'gems'));
    topLeft.append(this.livesRow, this.gemsRow);
    hud.appendChild(topLeft);

    const topRight = el('div', 'panel clock');
    this.clockLabel = el('div', 'clock-label', 'ISLAND COLLAPSE');
    this.clockValue = el('div', 'clock-value', '4:00');
    this.clockBar = el('div', 'bar');
    this.clockFill = el('div', 'bar-fill danger');
    this.clockBar.appendChild(this.clockFill);
    topRight.append(this.clockLabel, this.clockValue, this.clockBar);
    hud.appendChild(topRight);

    const integrity = el('div', 'panel integrity');
    this.integrityLabel = el('div', 'integrity-label', 'ISLAND 100%');
    this.integrityBar = el('div', 'bar');
    this.integrityFill = el('div', 'bar-fill ground');
    this.integrityBar.appendChild(this.integrityFill);
    integrity.append(this.integrityLabel, this.integrityBar);
    hud.appendChild(integrity);

    const hotbar = el('div', 'hotbar');
    this.slots = HOTBAR.map((id, index) => {
      const slot = el('div', 'slot');
      slot.appendChild(blockIcon(id));
      const count = el('span', 'count', '0');
      const key = el('span', 'key', String(index + 1));
      slot.append(key, count);
      slot.title = BLOCKS[id].name;
      hotbar.appendChild(slot);
      return { slot, count };
    });
    this.hotbar = hotbar;
    hud.appendChild(hotbar);

    this.selectedName = el('div', 'selected-name', 'soil');
    hud.appendChild(this.selectedName);

    this.signal = el('div', 'signal', '');
    hud.appendChild(this.signal);

    this.message = el('div', 'message', '');
    hud.appendChild(this.message);

    this.mute = el('div', 'mute-tag', 'M  sound on');
    hud.appendChild(this.mute);

    this.flash = el('div', 'flash');
    hud.appendChild(this.flash);

    this.vignette = el('div', 'vignette');
    hud.appendChild(this.vignette);

    this.pauseNote = el('div', 'pause-note', 'PAUSED — click to go back to the island');
    hud.appendChild(this.pauseNote);
    this.root.appendChild(hud);
  }

  buildTitle() {
    const title = el('div', 'overlay title-screen');
    title.id = 'title-screen';

    const card = el('div', 'card');
    const kicker = el('div', 'kicker', 'a voxel island with a short future');
    const name = el('h1', 'game-title', 'RIMBREAK');
    const sub = el('p', 'tagline', 'The rim is breaking. Mine the deep, anchor the edge, and build the ground you stand on before it falls into the void.');

    const blocks = el('div', 'block-row');
    for (const id of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const fig = el('figure', 'block-card');
      fig.appendChild(blockIcon(id, 40));
      fig.appendChild(el('figcaption', '', BLOCKS[id].name));
      blocks.appendChild(fig);
    }

    const how = el('div', 'how');
    const steps = [
      ['01', 'DIG', 'Break turf, soil and basalt to reach emberglass and the keystones buried deep.'],
      ['02', 'ANCHOR', 'Set a keystone on the ground you need: its hold stops the rim and grows stone back.'],
      ['03', 'SURVIVE', 'Bring up eight emberglass before the collapse clock runs out. Three falls into the void and you are done.'],
    ];
    for (const [num, head, body] of steps) {
      const row = el('div', 'step');
      row.append(el('span', 'step-num', num), el('strong', '', head), el('span', 'step-body', body));
      how.appendChild(row);
    }

    const controls = el('div', 'controls');
    const pairs = [
      ['W A S D', 'walk'],
      ['Mouse', 'look'],
      ['Left click', 'mine'],
      ['Right click', 'place'],
      ['1 - 6 / wheel', 'pick block'],
      ['Space', 'jump'],
      ['Shift', 'sprint'],
      ['M', 'mute'],
    ];
    for (const [key, what] of pairs) {
      const pair = el('div', 'control');
      pair.append(el('kbd', '', key), el('span', '', what));
      controls.appendChild(pair);
    }

    this.startButton = el('button', 'start-button', 'Break ground');
    this.startButton.type = 'button';
    this.startButton.addEventListener('click', () => this.onStart && this.onStart());

    const hint = el('p', 'hint', 'Desktop only · click to capture the mouse · Esc releases it');

    card.append(kicker, name, sub, blocks, how, controls, this.startButton, hint);
    title.appendChild(card);
    this.title = title;
    this.root.appendChild(title);
  }

  buildEnd() {
    const end = el('div', 'overlay end-screen hidden');
    const card = el('div', 'card end-card');
    this.endKicker = el('div', 'kicker', '');
    this.endTitle = el('h2', 'end-title', '');
    this.endBody = el('p', 'end-body', '');
    const stats = el('div', 'end-stats');
    this.statGems = el('div', 'stat');
    this.statTime = el('div', 'stat');
    this.statIsland = el('div', 'stat');
    stats.append(this.statGems, this.statTime, this.statIsland);
    this.restartButton = el('button', 'start-button', 'Take up the pick again');
    this.restartButton.type = 'button';
    this.restartButton.addEventListener('click', () => this.onRestart && this.onRestart());
    card.append(this.endKicker, this.endTitle, this.endBody, stats, this.restartButton);
    end.appendChild(card);
    this.end = end;
    this.root.appendChild(end);
  }

  showTitle() {
    this.title.classList.remove('hidden');
    this.end.classList.add('hidden');
    this.hud.classList.add('dim');
  }

  hideTitle() {
    this.title.classList.add('hidden');
  }

  showEnd({ won, title, kicker, body, gems, goal, time, integrity }) {
    this.endKicker.textContent = kicker;
    this.endTitle.textContent = title;
    this.endBody.textContent = body;
    this.endKicker.classList.toggle('good', won);
    this.endTitle.classList.toggle('good', won);
    this.statGems.innerHTML = `<span>Gems</span><strong>${gems} / ${goal}</strong>`;
    this.statTime.innerHTML = `<span>Time</span><strong>${formatTime(time)}</strong>`;
    this.statIsland.innerHTML = `<span>Island left</span><strong>${Math.round(integrity * 100)}%</strong>`;
    this.end.classList.remove('hidden');
    this.hud.classList.add('dim');
    this.restartButton.focus();
  }

  hideEnd() {
    this.end.classList.add('hidden');
    this.hud.classList.remove('dim');
  }

  /** Redraw the counters and the bars for the current run state. */
  update({ lives, gems, elapsed, integrity, inventory, selected, muted, progress, signal }) {
    while (this.livesRow.children.length < RULES.lives) {
      this.livesRow.appendChild(el('span', 'life'));
    }
    [...this.livesRow.children].forEach((node, i) => {
      node.classList.toggle('spent', i >= lives);
    });
    this.gemText.textContent = `${gems} / ${RULES.gemGoal}`;
    const left = Math.max(0, RULES.collapseSeconds - elapsed);
    this.clockValue.textContent = formatTime(left);
    this.clockValue.classList.toggle('urgent', left < 45);
    this.clockFill.style.width = `${Math.min(100, progress * 100)}%`;
    this.integrityLabel.textContent = `ISLAND ${Math.round(integrity * 100)}%`;
    this.integrityFill.style.width = `${Math.max(2, integrity * 100)}%`;

    HOTBAR.forEach((id, index) => {
      const { count, slot } = this.slots[index];
      count.textContent = id === 8 ? String(inventory[id] || 0) : String(inventory[id] || 0);
      slot.classList.toggle('active', index === selected);
      slot.classList.toggle('empty', (inventory[id] || 0) <= 0);
    });
    this.selectedName.textContent = BLOCKS[HOTBAR[selected]].name;
    if (!signal) {
      this.signal.textContent = 'no emberglass left in the stone';
      this.signal.classList.remove('close');
    } else {
      const arrows = ['\u2191', '\u2196', '\u2190', '\u2199', '\u2193', '\u2198', '\u2192', '\u2197'];
      this.signal.textContent = `emberglass ${arrows[signal.sector]} ${Math.round(signal.distance)} m`;
      this.signal.classList.toggle('close', signal.distance < 5);
    }
    this.mute.textContent = muted ? 'M  sound off' : 'M  sound on';
    this.mute.classList.toggle('off', muted);
  }

  setPaused(paused) {
    this.pauseNote.classList.toggle('visible', paused);
    this.crosshair.classList.toggle('hidden', paused);
  }

  toast(text) {
    this.message.textContent = text;
    this.message.classList.add('visible');
    this.messageTimer = 2.2;
  }

  damageFlash(strength = 1) {
    this.flash.style.opacity = String(Math.min(0.85, 0.35 + strength * 0.4));
    this.flashTimer = 0.5;
    this.vignette.classList.add('hurt');
  }

  tick(dt) {
    if (this.messageTimer > 0) {
      this.messageTimer -= dt;
      if (this.messageTimer <= 0) this.message.classList.remove('visible');
    }
    if (this.flashTimer > 0) {
      this.flashTimer -= dt;
      this.flash.style.opacity = String(Math.max(0, this.flashTimer / 0.5) * 0.5);
      if (this.flashTimer <= 0) this.vignette.classList.remove('hurt');
    }
  }

  /** The crosshair changes when there is nothing within reach. */
  setTargeting(hit) {
    this.crosshair.classList.toggle('on-block', Boolean(hit));
  }
}

export function formatTime(seconds) {
  const s = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}:${String(rem).padStart(2, '0')}`;
}
