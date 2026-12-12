// Lantern Deep — make.fun hand-in program.
//
// Copies game/ and screenshots/ from this repository into the output
// directory and writes dossier.json there with the kit's buildDossier,
// exactly as the best-maze-game-20261212-1200 rules require. Outside the
// grader, MAKEFUN_OUTPUT_DIR stands in for /output.

import { cpSync, mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const repoRoot = dirname(fileURLToPath(import.meta.url));
const outputDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The gate's caps, from the competition rules: dossier text at most
// 163,840 bytes, 3-4 screenshots of at most 256 KiB, game/ at most 993
// entries and 48 MiB, every game path at most 1,000 UTF-8 bytes.
const CAPS = {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993,
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000,
};

function copyTree(name: string): void {
  cpSync(join(repoRoot, name), join(outputDir, name), {
    recursive: true,
    dereference: false,
  });
}

mkdirSync(outputDir, { recursive: true });
// Build the dossier first: if the game or screenshots break a cap, fail
// before copying anything, so a bad hand-in never leaves a half output.
const dossierBytes = buildDossier(repoRoot, CAPS);
copyTree('game');
copyTree('screenshots');

writeFileSync(join(outputDir, 'dossier.json'), dossierBytes);

console.log(
  `Lantern Deep handed in: game/ and screenshots/ copied to ${outputDir}, ` +
    `dossier.json written (${dossierBytes.byteLength} bytes).`,
);
