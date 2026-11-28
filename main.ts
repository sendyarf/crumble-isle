// RIMBREAK's hand-in program. The game is the static site in game/ (index.html and the ES modules
// beside it, Three.js vendored under game/vendor/, no build step, no network request), and the
// pictures in screenshots/ are real renders of it. This program copies both into the output folder
// and writes dossier.json there with the vendored make.fun library, then prints what it wrote.
//
//   node main.ts                        writes /output (or $MAKEFUN_OUTPUT_DIR)
//   MAKEFUN_OUTPUT_DIR=out node main.ts writes ./out, the same tree the grader reads
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

/** Where the entry's files come from, and where they go. */
const REPO = dirname(fileURLToPath(import.meta.url));
const OUT = resolve(process.env.MAKEFUN_OUTPUT_DIR ?? '/output');

/** The caps the sealed scorer holds the entry to; passing them keeps the dossier inside its limits. */
const CAPS = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

/** Every file under a folder, counted the way the gate counts entries. */
function countFiles(dir) {
  let total = 0;
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.isDirectory()) total += countFiles(join(dir, entry.name));
    else total += 1;
  }
  return total;
}

/** Copy one folder into the output tree, replacing any earlier copy, and say how many files it holds. */
function stage(source, target) {
  if (!existsSync(source)) throw new Error(`${source} is missing: the entry cannot be handed in without it`);
  if (!statSync(source).isDirectory()) throw new Error(`${source} is not a folder`);
  rmSync(target, { recursive: true, force: true });
  cpSync(source, target, { recursive: true });
  return countFiles(target);
}

mkdirSync(OUT, { recursive: true });
const gameFiles = stage(join(REPO, 'game'), join(OUT, 'game'));
const images = stage(join(REPO, 'screenshots'), join(OUT, 'screenshots'));
const dossier = buildDossier(OUT, CAPS);
writeFileSync(join(OUT, 'dossier.json'), dossier);

console.log(`RIMBREAK handed in to ${OUT}`);
console.log(`  game/        ${gameFiles} files`);
console.log(`  screenshots/ ${images} images`);
console.log(`  dossier.json ${dossier.byteLength} bytes`);
