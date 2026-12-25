// Capture real rendered screenshots with headless Chrome/Chromium.
// Usage: node scripts/screenshot.mjs [chrome-binary]
// The game exposes ?shot=start|town|drive|map|night demo scenes that set up
// genuine gameplay states; frames are rendered by the game itself.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const candidates = [process.argv[2], process.env.CHROME_BIN,
  "/opt/meta-chromium/chrome", "google-chrome", "google-chrome-stable",
  "chromium", "chromium-browser"].filter(Boolean);
const chrome = candidates.find(c => c.includes("/") ? existsSync(c) : true);
if (!chrome) { console.error("No Chrome/Chromium binary found."); process.exit(1); }

const shots = [
  ["town", "1-town-quest.jpg"], ["drive", "2-driving.jpg"],
  ["map", "3-world-map.jpg"], ["start", "4-start.jpg"],
];
mkdirSync(join(root, "screenshots"), { recursive: true });
for (const [scene, file] of shots) {
  const url = pathToFileURL(join(root, "game", "index.html"));
  url.search = `shot=${scene}`;
  const out = join(root, "screenshots", file);
  const r = spawnSync(chrome, [
    "--headless=new", "--no-sandbox", "--disable-gpu", "--hide-scrollbars",
    "--window-size=1280,800", "--virtual-time-budget=6000",
    `--screenshot=${out}`, url.href,
  ], { encoding: "utf8", timeout: 60000 });
  console.log(r.status === 0 && existsSync(out) ? `✓ ${file}` : `✗ ${file}\n${r.stderr}`);
  if (r.status !== 0) process.exitCode = 1;
}
