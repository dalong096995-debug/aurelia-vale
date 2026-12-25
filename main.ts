/**
 * Aurelia Vale — Lanterns of the Ember Coast (Node 22+, standard library only).
 *
 * Hand-in program: copies the static game (game/) and its screenshots
 * (screenshots/) into the output directory and writes dossier.json there
 * with the vendored make.fun library, exactly as the kit requires.
 *
 * Output directory resolution, first match wins:
 *   1. --out <dir>  /  --out=<dir>          (explicit parameter)
 *   2. MAKEFUN_OUTPUT_DIR / OUTPUT_DIR      (environment; the kit's name first)
 *   3. /output                              (the grader's container, if present)
 *   4. ./out                                (local default)
 *
 * Local check:  node main.ts              → writes ./out/{game,screenshots,dossier.json}
 *               MAKEFUN_OUTPUT_DIR=out node main.ts
 * Play:         open game/index.html in a desktop browser (fully offline),
 *               or run `node serve.ts` and visit the printed address.
 */
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { buildDossier, DossierError, type DossierCaps } from "./vendor/makefun-game.ts";

const here: string = dirname(fileURLToPath(import.meta.url));

function outputDir(): string {
  const args: string[] = process.argv.slice(2);
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--out" && args[i + 1]) return resolve(args[i + 1]);
    if (args[i].startsWith("--out=")) return resolve(args[i].slice(6));
  }
  const env: string | undefined = process.env.MAKEFUN_OUTPUT_DIR ?? process.env.OUTPUT_DIR;
  if (env) return resolve(env);
  if (existsSync("/output")) return "/output";
  return join(here, "out");
}

// Fail early with a clear message if the bundle is incomplete or online-only
// in disguise: the game must reference nothing outside game/.
function verifyOffline(): void {
  const gameDir: string = join(here, "game");
  for (const file of ["index.html", "style.css", "game.js"]) {
    if (!existsSync(join(gameDir, file))) throw new Error(`game/${file} is missing`);
  }
  const walk = (dir: string): string[] =>
    readdirSync(dir).flatMap((name: string): string[] => {
      const path: string = join(dir, name);
      return statSync(path).isDirectory() ? walk(path) : [path];
    });
  for (const path of walk(gameDir)) {
    const external: string[] =
      readFileSync(path, "utf8").match(/https?:\/\/[^\s"'<>)]+/g) ?? [];
    if (external.length > 0)
      throw new Error(`${path} references external resources: ${external.join(", ")}`);
  }
}

verifyOffline();

const out: string = outputDir();
mkdirSync(out, { recursive: true });
cpSync(join(here, "game"), join(out, "game"), { recursive: true });
mkdirSync(join(out, "screenshots"), { recursive: true });
if (existsSync(join(here, "screenshots")))
  cpSync(join(here, "screenshots"), join(out, "screenshots"), { recursive: true });

// The scorer's caps, as in the kit starter.
const caps: DossierCaps = {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
};
try {
  writeFileSync(join(out, "dossier.json"), buildDossier(out, caps));
} catch (err) {
  if (err instanceof DossierError) {
    console.error(`main.ts: no dossier.json written: ${err.message}`);
    process.exit(1);
  }
  throw err;
}

console.log(`🏮 Aurelia Vale handed in to ${out}`);
console.log("   game/ + screenshots/ copied, dossier.json written.");
console.log("   Play offline via game/index.html — WASD move/drive, E interact, M map.");
