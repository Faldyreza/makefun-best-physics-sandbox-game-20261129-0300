// main.ts — GRAVITY LAB's hand-in program (Node 22, standard library only).
// It gathers the game and its screenshots from this repository into /output
// and writes the dossier the judge reads, using the kit's buildDossier.
// The grader runs it twice and both runs must write identical bytes, so it
// copies deterministically and never deletes anything itself.
//
// Local check:  mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { cpSync, existsSync, mkdirSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DossierError,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The scorer's caps for this bounty (game/ + screenshots/ + dossier.json
// share /output's 1,000-entry / 64 MiB ceiling).
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(outDir, { recursive: true });
mkdirSync(join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });

cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'), { recursive: true });
}

// Fail fast on a missing entry point instead of shipping a dossier for a
// broken game, and report what was staged so a bad run is obvious.
if (!existsSync(join(outDir, 'game', 'index.html'))) {
  console.error('main.ts: game/index.html missing after copy — refusing to build a dossier');
  process.exitCode = 1;
  process.exit(1);
}
const shotCount = existsSync(join(outDir, 'screenshots'))
  ? readdirSync(join(outDir, 'screenshots')).filter((f) => statSync(join(outDir, 'screenshots', f)).isFile()).length
  : 0;

try {
  const dossier = buildDossier(outDir, caps);
  writeFileSync(join(outDir, 'dossier.json'), dossier);
  console.log(`main.ts: staged game/ + ${shotCount} screenshot(s), dossier ${dossier.length} bytes`);
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: dossier refused: ${err.message}`);
    process.exitCode = 1;
  } else {
    throw err;
  }
}
