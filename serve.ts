/**
 * Tiny static server for local play (Node 22+, standard library only).
 * Usage: node serve.ts [port]   →  http://localhost:8080
 * The game itself needs no server: game/index.html also opens from disk.
 */
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
import { dirname, extname, join, normalize } from "node:path";
import { fileURLToPath } from "node:url";

const root: string = join(dirname(fileURLToPath(import.meta.url)), "game");
const port: number = Number(process.argv[2] ?? 8080);
const types: Record<string, string> = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".svg": "image/svg+xml",
};

createServer(async (req, res) => {
  const urlPath: string = decodeURIComponent(new URL(req.url ?? "/", "http://x").pathname);
  const rel: string = normalize(urlPath === "/" ? "index.html" : urlPath.slice(1));
  if (rel.startsWith("..")) { res.writeHead(403).end("Forbidden"); return; }
  try {
    const body: Buffer = await readFile(join(root, rel));
    res.writeHead(200, { "content-type": types[extname(rel)] ?? "application/octet-stream" });
    res.end(body);
  } catch {
    res.writeHead(404).end("Not found");
  }
}).listen(port, () =>
  console.log(`🏮 Aurelia Vale at http://localhost:${port}  (Ctrl+C to stop)`));
