// Embermap — Chart the Hollow, an entry for make.fun's "Make the best maze
// game" bounty (best-maze-game-20261212-1200).
//
// The game itself is the static site under game/: game/index.html plus its
// ES modules, no library, no build step and no network request, so it plays
// offline in a desktop browser from its own files. This program is the
// hand-in: it copies game/ and screenshots/ from beside this file into the
// output directory (/output in the grader, MAKEFUN_OUTPUT_DIR elsewhere)
// and writes dossier.json there with the vendored make.fun library, which
// is what the judge reads.
//
// Run it the way the grader does:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
// Or play the game locally first:
//   node serve.ts        then open http://localhost:8080

import { cpSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, type DossierCaps } from "./vendor/makefun-game.ts";

const here = fileURLToPath(new URL(".", import.meta.url));
const out = process.env.MAKEFUN_OUTPUT_DIR ?? "/output";

// The gate's caps: four screenshots of at most 256 KiB, a game tree of at
// most 993 entries and 48 MiB, paths of at most 1,000 bytes, and a dossier
// text of at most 160 KiB. Embermap sits far inside every one of them.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};

mkdirSync(out, { recursive: true });
cpSync(join(here, "game"), join(out, "game"), { recursive: true });
mkdirSync(join(out, "screenshots"), { recursive: true });
if (existsSync(join(here, "screenshots"))) {
  cpSync(join(here, "screenshots"), join(out, "screenshots"), { recursive: true });
}

try {
  const dossier = buildDossier(out, caps);
  writeFileSync(join(out, "dossier.json"), dossier);
  console.log(`Embermap handed in: game/, screenshots/ and dossier.json (${dossier.length} bytes) in ${out}`);
} catch (error) {
  console.error(`Embermap hand-in refused: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
