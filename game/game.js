"use strict";
/* =====================================================================
   AURELIA VALE — Lanterns of the Ember Coast
   An original top-down open-world adventure in a single dependency-free
   script. Everything is drawn with Canvas 2D; audio is synthesised with
   WebAudio; the game runs fully offline from static files.
   Sections: 1 World data · 2 Terrain painting · 3 Entities & quest
             4 Input · 5 Simulation · 6 Rendering · 7 HUD / map / save
   ===================================================================== */

// ---------- 1. World data ----------
const WORLD = { w: 3800, h: 2800 };
const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");
let view = { w: innerWidth, h: innerHeight, zoom: 1 };
function resize() {
  view.w = innerWidth; view.h = innerHeight;
  canvas.width = Math.round(innerWidth * devicePixelRatio);
  canvas.height = Math.round(innerHeight * devicePixelRatio);
}
addEventListener("resize", resize); resize();

// Deterministic RNG so the Vale looks the same on every visit.
let seed = 20261227;
function rnd() { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }
function rr(a, b) { return a + rnd() * (b - a); }
function pick(arr) { return arr[Math.floor(rnd() * arr.length)]; }
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const dist = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);
const lerp = (a, b, t) => a + (b - a) * t;

// Named places (also shown on the world map).
const PLACES = [
  { name: "Bramblewick Town", x: 1050, y: 1750, icon: "⌂" },
  { name: "Pinewhisper Forest", x: 520, y: 720, icon: "♣" },
  { name: "Emberpeak Shrine", x: 1980, y: 430, icon: "▲" },
  { name: "Mirror Lake", x: 2380, y: 850, icon: "≈" },
  { name: "Windmill Hill", x: 1720, y: 1180, icon: "✿" },
  { name: "Sunmeadow Farm", x: 680, y: 2380, icon: "❀" },
  { name: "Old Vale Ruins", x: 2520, y: 2380, icon: "♜" },
  { name: "Gullhaven Harbour", x: 3220, y: 1980, icon: "⚓" },
  { name: "Ember Coast Lighthouse", x: 3440, y: 1500, icon: "✦" },
];

// Road network: nodes + edges double as the route-finding graph for the map.
const NODES = [
  [1050,1750],[1400,1720],[1720,1400],[1720,1180],[2050,1050],[2380,1050],
  [2750,1300],[3050,1600],[3220,1980],[3440,1500],[3300,1720],[700,2050],
  [680,2380],[1500,2150],[2050,2280],[2520,2380],[2900,2250],[760,1400],
  [620,1050],[520,720],[1050,900],[1500,650],[1980,430],[2380,700],
].map(([x, y]) => ({ x, y }));
const EDGES = [[0,1],[1,2],[2,3],[3,4],[4,5],[5,6],[6,7],[7,8],[7,10],[10,9],
  [0,11],[11,12],[0,13],[13,14],[14,15],[15,16],[16,8],[0,17],[17,18],[18,19],
  [17,20],[20,21],[21,22],[21,3],[22,23],[23,5],[23,6]];
function nearestNode(p) {
  let best = 0, bd = 1e12;
  NODES.forEach((n, i) => { const d = dist(p, n); if (d < bd) { bd = d; best = i; } });
  return best;
}
function findRoute(from, to) { // Dijkstra over the road graph
  const s = nearestNode(from), t = nearestNode(to);
  const D = NODES.map(() => Infinity), prev = NODES.map(() => -1), done = new Set();
  D[s] = 0;
  while (done.size < NODES.length) {
    let u = -1, bd = Infinity;
    NODES.forEach((_, i) => { if (!done.has(i) && D[i] < bd) { bd = D[i]; u = i; } });
    if (u < 0 || u === t) break;
    done.add(u);
    for (const [a, b] of EDGES) {
      const v = a === u ? b : b === u ? a : -1;
      if (v >= 0 && D[u] + dist(NODES[a], NODES[b]) < D[v]) {
        D[v] = D[u] + dist(NODES[a], NODES[b]); prev[v] = u;
      }
    }
  }
  const path = []; let cur = t;
  while (cur !== -1) { path.unshift(NODES[cur]); cur = prev[cur]; }
  return [{ x: from.x, y: from.y }, ...path, { x: to.x, y: to.y }];
}

// Water shapes (also used for collision): lake ellipse + river ribbon + sea.
const LAKE = { x: 2380, y: 850, rx: 330, ry: 215 };
const RIVER = [[2380,1010],[2520,1250],[2680,1520],[2920,1780],[3180,2050],[3450,2280]];
function inWater(x, y) {
  if (x > 3520 - Math.sin(y / 420) * 90) return true;                    // the sea
  const dx = (x - LAKE.x) / LAKE.rx, dy = (y - LAKE.y) / LAKE.ry;
  if (dx * dx + dy * dy < 1) return true;                                 // the lake
  for (let i = 0; i < RIVER.length - 1; i++) {                            // the river
    const [ax, ay] = RIVER[i], [bx, by] = RIVER[i + 1];
    const t = clamp(((x - ax) * (bx - ax) + (y - ay) * (by - ay)) /
      ((bx - ax) ** 2 + (by - ay) ** 2), 0, 1);
    if (Math.hypot(x - (ax + (bx - ax) * t), y - (ay + (by - ay) * t)) < 52) return true;
  }
  return false;
}
const BRIDGES = [{ x: 2750, y: 1300, w: 190, h: 74, rot: 0.62 },
                 { x: 2900, y: 2250, w: 200, h: 74, rot: -0.5 }];
function onBridge(x, y) {
  return BRIDGES.some(b => {
    const c = Math.cos(-b.rot), s = Math.sin(-b.rot);
    const lx = (x - b.x) * c - (y - b.y) * s, ly = (x - b.x) * s + (y - b.y) * c;
    return Math.abs(lx) < b.w / 2 && Math.abs(ly) < b.h / 2;
  });
}
function onRoad(x, y) { // near any road edge → the sail-cart rolls faster
  for (const [a, b] of EDGES) {
    const A = NODES[a], B = NODES[b];
    const t = clamp(((x - A.x) * (B.x - A.x) + (y - A.y) * (B.y - A.y)) /
      ((B.x - A.x) ** 2 + (B.y - A.y) ** 2), 0, 1);
    if (Math.hypot(x - (A.x + (B.x - A.x) * t), y - (A.y + (B.y - A.y) * t)) < 46) return true;
  }
  return false;
}

// ---------- 2. Terrain painting (pre-rendered once) ----------
const terrain = document.createElement("canvas");
terrain.width = WORLD.w; terrain.height = WORLD.h;
function paintTerrain() {
  const g = terrain.getContext("2d");
  const grad = g.createLinearGradient(0, 0, WORLD.w, WORLD.h);
  grad.addColorStop(0, "#5d9c52"); grad.addColorStop(0.45, "#74b45e");
  grad.addColorStop(0.8, "#8fbf63"); grad.addColorStop(1, "#a8c66b");
  g.fillStyle = grad; g.fillRect(0, 0, WORLD.w, WORLD.h);

  // Meadow mottling + flower speckles
  for (let i = 0; i < 2600; i++) {
    g.fillStyle = `rgba(${90 + rnd() * 70 | 0},${140 + rnd() * 60 | 0},70,${0.10 + rnd() * 0.14})`;
    g.beginPath(); g.ellipse(rr(0, WORLD.w), rr(0, WORLD.h), rr(24, 130), rr(14, 60), rr(0, 3), 0, 7); g.fill();
  }
  for (let i = 0; i < 5200; i++) {
    g.fillStyle = pick(["#ffffff", "#ffd94d", "#ff9ec4", "#c9a7ff", "#ffb35c"]);
    g.globalAlpha = rr(0.35, 0.9);
    g.beginPath(); g.arc(rr(0, WORLD.w), rr(0, WORLD.h), rr(1.4, 3), 0, 7); g.fill();
  }
  g.globalAlpha = 1;

  // Farm fields (striped plots south-west)
  const fields = [[430,2240,300,210,"#d9b84f"],[760,2260,260,190,"#7fae4c"],
                  [470,2480,330,170,"#b98a44"],[840,2480,240,160,"#93bd57"]];
  for (const [x, y, w, h, col] of fields) {
    g.fillStyle = col; g.beginPath(); g.roundRect(x, y, w, h, 18); g.fill();
    g.strokeStyle = "rgba(90,60,20,.35)"; g.lineWidth = 3;
    for (let lx = x + 16; lx < x + w - 8; lx += 24) {
      g.beginPath(); g.moveTo(lx, y + 8); g.lineTo(lx, y + h - 8); g.stroke();
    }
  }

  // Sandy shore, then sea / lake / river
  g.fillStyle = "#ecd9a0";
  g.beginPath(); g.moveTo(WORLD.w, 0);
  for (let y = 0; y <= WORLD.h; y += 60) g.lineTo(3470 - Math.sin(y / 420) * 90, y);
  g.lineTo(WORLD.w, WORLD.h); g.closePath(); g.fill();
  g.beginPath(); g.ellipse(LAKE.x, LAKE.y, LAKE.rx + 34, LAKE.ry + 30, 0, 0, 7); g.fill();
  const water = g.createLinearGradient(0, 0, WORLD.w, WORLD.h);
  water.addColorStop(0, "#3f9db8"); water.addColorStop(0.6, "#2e7fa8"); water.addColorStop(1, "#256b96");
  g.fillStyle = water;
  g.beginPath(); g.moveTo(WORLD.w, 0);
  for (let y = 0; y <= WORLD.h; y += 60) g.lineTo(3520 - Math.sin(y / 420) * 90, y);
  g.lineTo(WORLD.w, WORLD.h); g.closePath(); g.fill();
  g.beginPath(); g.ellipse(LAKE.x, LAKE.y, LAKE.rx, LAKE.ry, 0, 0, 7); g.fill();
  g.strokeStyle = "#2e7fa8"; g.lineCap = "round"; g.lineJoin = "round"; g.lineWidth = 104;
  g.beginPath(); RIVER.forEach(([x, y], i) => i ? g.lineTo(x, y) : g.moveTo(x, y)); g.stroke();
  g.strokeStyle = "rgba(255,255,255,.35)"; g.lineWidth = 5;   // foam edges
  g.beginPath(); g.ellipse(LAKE.x, LAKE.y, LAKE.rx - 6, LAKE.ry - 6, 0, 0, 7); g.stroke();

  // Roads: dark edge, warm dirt, pale centre dashes
  const road = (width, style, dash) => {
    g.strokeStyle = style; g.lineWidth = width; g.setLineDash(dash || []);
    for (const [a, b] of EDGES) {
      g.beginPath(); g.moveTo(NODES[a].x, NODES[a].y);
      const mx = (NODES[a].x + NODES[b].x) / 2 + rr(-26, 26);
      const my = (NODES[a].y + NODES[b].y) / 2 + rr(-26, 26);
      g.quadraticCurveTo(mx, my, NODES[b].x, NODES[b].y); g.stroke();
    }
    g.setLineDash([]);
  };
  seed = 777; road(58, "#a87f4e"); seed = 777; road(46, "#c9a468"); seed = 777;
  road(5, "rgba(255,240,200,.55)", [26, 30]);

  // Town plaza + harbour quay + ruins floor
  g.fillStyle = "#cbb489"; g.beginPath(); g.arc(1050, 1750, 190, 0, 7); g.fill();
  g.strokeStyle = "rgba(120,90,50,.5)"; g.lineWidth = 4;
  [70, 125, 180].forEach(r => { g.beginPath(); g.arc(1050, 1750, r, 0, 7); g.stroke(); });
  g.fillStyle = "#b59a6d"; g.beginPath(); g.roundRect(3060, 1820, 330, 330, 26); g.fill();
  g.fillStyle = "#a9a294"; g.beginPath(); g.roundRect(2330, 2210, 390, 340, 20); g.fill();
  g.strokeStyle = "rgba(70,66,58,.45)";
  for (let x = 2350; x < 2710; x += 44) { g.beginPath(); g.moveTo(x, 2220); g.lineTo(x, 2540); g.stroke(); }

  // Bridges (planks over the river)
  for (const b of BRIDGES) {
    g.save(); g.translate(b.x, b.y); g.rotate(b.rot);
    g.fillStyle = "#8a6238"; g.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
    g.fillStyle = "#a87a46";
    for (let x = -b.w / 2 + 4; x < b.w / 2 - 6; x += 22) g.fillRect(x, -b.h / 2 + 4, 16, b.h - 8);
    g.fillStyle = "#6e4c26"; g.fillRect(-b.w / 2, -b.h / 2, b.w, 7); g.fillRect(-b.w / 2, b.h / 2 - 7, b.w, 7);
    g.restore();
  }
  // Harbour docks
  g.fillStyle = "#8a6238";
  [[3260,1900,260,34],[3260,2050,300,34],[3180,2140,34,190]].forEach(([x, y, w, h]) => g.fillRect(x, y, w, h));
}
paintTerrain();

// ---------- 3. Entities & quest ----------
const colliders = [];   // {x,y,r} circles the player / cart cannot pass
const scenery = [];     // drawn sorted by y for a 2.5D feel
function addScenery(kind, x, y, s, extra) {
  const o = Object.assign({ kind, x, y, s: s || 1, phase: rr(0, 6.28) }, extra || {});
  scenery.push(o); return o;
}
function scatter(kind, cx, cy, rx, ry, n, sMin, sMax, collideR) {
  let placed = 0, guard = 0;
  while (placed < n && guard++ < n * 30) {
    const x = cx + rr(-rx, rx), y = cy + rr(-ry, ry);
    if (x < 50 || y < 50 || x > WORLD.w - 60 || y > WORLD.h - 50) continue;
    if (inWater(x, y) || onRoad(x, y)) continue;
    if (Math.hypot(x - 1050, y - 1750) < 250) continue;
    addScenery(kind, x, y, rr(sMin, sMax));
    if (collideR) colliders.push({ x, y: y - 6, r: collideR });
    placed++;
  }
}
seed = 4242;
scatter("pine", 520, 720, 470, 430, 150, 0.8, 1.5, 15);       // Pinewhisper Forest
scatter("pine", 1500, 520, 620, 300, 60, 0.8, 1.4, 15);      // northern woods
scatter("tree", 1050, 1750, 900, 800, 70, 0.8, 1.35, 16);    // around town
scatter("tree", 2500, 1900, 800, 700, 55, 0.8, 1.3, 16);     // eastern meadows
scatter("tree", 700, 2450, 520, 300, 26, 0.8, 1.25, 16);     // farm
scatter("rock", 1980, 430, 620, 330, 46, 0.7, 1.7, 26);      // Emberpeak
scatter("rock", 2520, 2380, 480, 380, 22, 0.6, 1.3, 22);     // ruins
scatter("bush", 1900, 1500, 1500, 1100, 130, 0.7, 1.3, 0);
scatter("lamp", 1050, 1750, 170, 170, 8, 1, 1, 8);
scatter("lamp", 3220, 1980, 150, 150, 6, 1, 1, 8);

// Buildings: [x, y, w, h, wall, roof, label]
const BUILDINGS = [
  [880,1560,150,110,"#f3e2c2","#b5523c","The Gilded Acorn Inn"],
  [1220,1560,140,105,"#f7ead0","#3f7d8c","Bakery"],
  [850,1960,145,105,"#efe0bd","#7a4a8c","Alchemist"],
  [1240,1960,150,110,"#f3e2c2","#c97a1e","Smithy"],
  [1050,1470,120,95,"#fbf0d8","#a03d55","Town Hall"],
  [700,2280,150,105,"#f3e2c2","#b5523c","Farmhouse"],
  [3080,1880,140,100,"#e8eef2","#2e6b8c","Fish Market"],
  [3120,2100,130,95,"#f3e2c2","#3f7d8c","Sail Loft"],
];
for (const [x, y, w, h, wall, roof, label] of BUILDINGS) {
  addScenery("house", x, y, 1, { w, h, wall, roof, label });
  colliders.push({ x, y: y + h * 0.18, r: Math.max(w, h) * 0.42 });
}
addScenery("fountain", 1050, 1750, 1); colliders.push({ x: 1050, y: 1750, r: 52 });
addScenery("windmill", 1720, 1120, 1); colliders.push({ x: 1720, y: 1140, r: 46 });
addScenery("lighthouse", 3440, 1500, 1); colliders.push({ x: 3440, y: 1520, r: 52 });
addScenery("shrine", 1980, 430, 1); colliders.push({ x: 1980, y: 448, r: 44 });
addScenery("obelisk", 2520, 2380, 1); colliders.push({ x: 2520, y: 2400, r: 42 });
[[2380,2260],[2660,2260],[2380,2500],[2660,2500],[2520,2220]].forEach(([x, y]) => {
  addScenery("column", x, y, rr(0.8, 1.15)); colliders.push({ x, y, r: 24 });
});
[[3340,1860],[3380,2010],[3300,2200]].forEach(([x, y]) =>
  addScenery("boat", x, y, rr(0.9, 1.15), { hue: pick(["#b5523c", "#3f7d8c", "#c97a1e"]) }));
[[960,1660],[1140,1660],[960,1850],[1150,1850]].forEach(([x, y]) =>
  addScenery("stall", x, y, 1, { hue: pick(["#c94f6d", "#3f8c6d", "#e8a33d", "#5b6ee1"]) }));

const NPCS = [
  { id: "mira", name: "Mira the Lantern-Keeper", x: 1120, y: 1680, cloak: "#c94f6d", hat: "#7a2d45", home: [1120, 1680] },
  { id: "bram", name: "Bram the Smith", x: 1180, y: 1900, cloak: "#5b6ee1", hat: "#33406e", home: [1180, 1900] },
  { id: "sella", name: "Keeper Sella", x: 3380, y: 1600, cloak: "#2e8c7a", hat: "#17594c", home: [3380, 1600] },
  { id: "rowan", name: "Elder Rowan", x: 560, y: 820, cloak: "#4c7a3f", hat: "#2e4d26", home: [560, 820] },
  { id: "pip", name: "Pip of Sunmeadow", x: 760, y: 2360, cloak: "#e8a33d", hat: "#a86a14", home: [760, 2360] },
];
const SHARDS = [[420,560],[660,940],[2380,640],[1980,600],[2520,2520]]
  .map(([x, y], i) => ({ id: i, x, y, taken: false }));
const BEACONS = [
  { id: "lighthouse", name: "Ember Coast Lighthouse", x: 3440, y: 1565, lit: false },
  { id: "shrine", name: "Emberpeak Shrine", x: 1980, y: 500, lit: false },
  { id: "ruins", name: "Old Vale Obelisk", x: 2520, y: 2455, lit: false },
];
seed = 99;
const COINS = Array.from({ length: 26 }, () => {
  let x, y; do { x = rr(200, 3350); y = rr(200, 2600); } while (inWater(x, y));
  return { x, y, taken: false };
});
const APPLES = Array.from({ length: 10 }, () => {
  let x, y; do { x = rr(300, 3200); y = rr(300, 2500); } while (inWater(x, y));
  return { x, y, taken: false };
});
const SPRITES = [ // thorn sprites: mischievous forest/ruin pests
  { x: 480, y: 640 }, { x: 700, y: 880 }, { x: 2440, y: 2320 }, { x: 2620, y: 2460 },
].map(p => ({ ...p, home: { ...p }, hp: 2, vx: 0, vy: 0, stun: 0, phase: rr(0, 6) }));

const QUEST_TEXT = [
  "Talk to Mira by the fountain in Bramblewick Town.",
  "Recover the 5 lost ember shards scattered across the Vale.",
  "Carry the shards to Keeper Sella at the Ember Coast Lighthouse.",
  "Light the three great beacons: Lighthouse, Emberpeak Shrine, Old Vale Obelisk.",
  "Return to Mira in Bramblewick Town for the Festival of First Light.",
  "The beacons burn bright again. The Vale is yours to explore!",
];

const S = { // mutable game state (saved to localStorage)
  mode: "start",            // start | play | pause | dialogue | map | complete
  stage: 0, shards: 0, coins: 0, hp: 100, stamina: 100,
  player: { x: 1050, y: 1860, vx: 0, vy: 0, face: 1, walk: 0, swing: 0 },
  cart: { x: 1420, y: 1780, angle: 0.2, speed: 0, wheel: 0 },
  driving: false, time: 0.32, day: 1, elapsed: 0, distance: 0,
  cam: { x: 1050, y: 1750 }, clickTarget: null, muted: false,
  dialogue: null, toastUntil: 0, particles: [], hurtAt: -9,
};
function objective() {
  switch (S.stage) {
    case 0: case 4: return { x: NPCS[0].x, y: NPCS[0].y, label: "Mira" };
    case 1: { const s = SHARDS.find(s => !s.taken); return s ? { x: s.x, y: s.y, label: "Ember shard" } : null; }
    case 2: return { x: NPCS[2].x, y: NPCS[2].y, label: "Keeper Sella" };
    case 3: { const b = BEACONS.find(b => !b.lit); return b ? { x: b.x, y: b.y, label: b.name } : null; }
    default: return null;
  }
}

// Synthesised audio (no audio files): tiny WebAudio chimes.
let audio = null;
function beep(freq, dur, type, gain, slide) {
  if (S.muted) return;
  try {
    audio = audio || new (window.AudioContext || window.webkitAudioContext)();
    const o = audio.createOscillator(), g = audio.createGain();
    o.type = type || "sine"; o.frequency.value = freq;
    if (slide) o.frequency.exponentialRampToValueAtTime(slide, audio.currentTime + dur);
    g.gain.setValueAtTime(gain || 0.12, audio.currentTime);
    g.gain.exponentialRampToValueAtTime(0.001, audio.currentTime + dur);
    o.connect(g).connect(audio.destination); o.start(); o.stop(audio.currentTime + dur);
  } catch (e) { /* audio is optional */ }
}
const sfx = {
  talk: () => beep(660, 0.09, "triangle", 0.08),
  pickup: () => { beep(880, 0.12, "sine", 0.12); setTimeout(() => beep(1320, 0.16, "sine", 0.1), 70); },
  coin: () => beep(1560, 0.1, "square", 0.05),
  hurt: () => beep(180, 0.2, "sawtooth", 0.1, 90),
  swing: () => beep(420, 0.14, "sine", 0.06, 900),
  beacon: () => [523, 659, 784, 1046].forEach((f, i) => setTimeout(() => beep(f, 0.5, "triangle", 0.12), i * 130)),
  quest: () => [659, 880].forEach((f, i) => setTimeout(() => beep(f, 0.3, "triangle", 0.11), i * 120)),
};

// ---------- 4. Input ----------
const keys = {};
addEventListener("keydown", e => {
  const k = e.key.toLowerCase();
  if (["arrowup", "arrowdown", "arrowleft", "arrowright", " "].includes(k)) e.preventDefault();
  keys[k] = true;
  if (k === "e") interact();
  if (k === " ") swing();
  if (k === "m") toggleMap();
  if (k === "p" || k === "escape") togglePause();
  if (k === "n") toggleSound();
});
addEventListener("keyup", e => { keys[e.key.toLowerCase()] = false; });
canvas.addEventListener("click", e => {
  if (S.mode !== "play" || S.driving) return;
  const wx = S.cam.x + (e.clientX - view.w / 2) / view.zoom;
  const wy = S.cam.y + (e.clientY - view.h / 2) / view.zoom;
  const npc = NPCS.find(n => Math.hypot(n.x - wx, n.y - wy) < 70);
  if (npc && dist(S.player, npc) < 110) { talkTo(npc); return; }
  S.clickTarget = { x: clamp(wx, 40, WORLD.w - 40), y: clamp(wy, 40, WORLD.h - 40) };
  burst(S.clickTarget.x, S.clickTarget.y, "#ffd98a", 8, 60);
});
canvas.addEventListener("wheel", e => {
  view.zoom = clamp(view.zoom * (e.deltaY < 0 ? 1.09 : 0.92), 0.62, 1.5);
}, { passive: true });

const $ = id => document.getElementById(id);
$("btn-new").onclick = () => startGame(false);
$("btn-continue").onclick = () => startGame(true);
$("btn-resume").onclick = togglePause;
$("btn-restart").onclick = () => { localStorage.removeItem(SAVE_KEY); location.reload(); };
$("btn-again").onclick = () => { localStorage.removeItem(SAVE_KEY); location.reload(); };
$("btn-roam").onclick = () => { $("complete-screen").classList.add("hidden"); S.mode = "play"; };
$("btn-map").onclick = toggleMap;
$("btn-close-map").onclick = toggleMap;
$("btn-pause").onclick = togglePause;
$("btn-sound").onclick = toggleSound;
$("dialogue-next").onclick = advanceDialogue;

function toggleSound() {
  S.muted = !S.muted;
  $("btn-sound").textContent = S.muted ? "Muted" : "Sound";
  toast(S.muted ? "Sound off" : "Sound on");
}
function togglePause() {
  if (S.mode === "play") { S.mode = "pause"; $("pause-screen").classList.remove("hidden"); save(); }
  else if (S.mode === "pause") { S.mode = "play"; $("pause-screen").classList.add("hidden"); }
}
function toggleMap() {
  if (S.mode === "play") { S.mode = "map"; $("worldmap").classList.remove("hidden"); drawBigMap(); }
  else if (S.mode === "map") { S.mode = "play"; $("worldmap").classList.add("hidden"); }
}
function toast(msg, secs) {
  const t = $("toast"); t.textContent = msg; t.classList.remove("hidden");
  S.toastUntil = performance.now() / 1000 + (secs || 3.2);
}

// ---------- 5. Simulation ----------
function burst(x, y, color, n, speed) {
  for (let i = 0; i < n; i++) {
    const a = Math.random() * 6.28, v = (0.3 + Math.random()) * (speed || 120);
    S.particles.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - 40,
      life: 0.7 + Math.random() * 0.6, color, r: 2 + Math.random() * 3 });
  }
}
function blocked(x, y, r) {
  if (x < 36 || y < 36 || x > WORLD.w - 36 || y > WORLD.h - 36) return true;
  if (inWater(x, y) && !onBridge(x, y)) return true;
  return colliders.some(c => Math.hypot(x - c.x, y - c.y) < c.r + r);
}
function moveEntity(e, dx, dy, r) { // axis-separated sliding collision
  if (!blocked(e.x + dx, e.y, r)) e.x += dx;
  if (!blocked(e.x, e.y + dy, r)) e.y += dy;
}

function interact() {
  if (S.mode === "dialogue") { advanceDialogue(); return; }
  if (S.mode !== "play") return;
  if (S.driving) { // step out of the sail-cart
    S.driving = false;
    S.player.x = S.cart.x + 44; S.player.y = S.cart.y + 20;
    toast("You step down from the sail-cart."); return;
  }
  const npc = NPCS.find(n => dist(S.player, n) < 84);
  if (npc) { talkTo(npc); return; }
  const beacon = BEACONS.find(b => !b.lit && dist(S.player, b) < 96);
  if (beacon && S.stage === 3) { lightBeacon(beacon); return; }
  if (dist(S.player, S.cart) < 92) {
    S.driving = true; S.clickTarget = null;
    toast("🛒 Sail-cart! WASD to drive, Shift to boost, E to step down.", 4);
    sfx.talk(); return;
  }
}
function swing() {
  if (S.mode !== "play" || S.driving || S.player.swing > 0) return;
  S.player.swing = 0.32; sfx.swing();
  for (const sp of SPRITES) {
    if (dist(S.player, sp) < 96) {
      sp.hp--; sp.stun = 1.6;
      const a = Math.atan2(sp.y - S.player.y, sp.x - S.player.x);
      sp.vx = Math.cos(a) * 320; sp.vy = Math.sin(a) * 320;
      burst(sp.x, sp.y, "#b7e26b", 14, 160);
      if (sp.hp <= 0) { sp.x = sp.home.x; sp.y = sp.home.y; sp.hp = 2; toast("The thorn sprite scampers off! +1 suncoin"); S.coins++; sfx.coin(); }
    }
  }
}
function lightBeacon(b) {
  b.lit = true; sfx.beacon();
  burst(b.x, b.y - 60, "#ffb35c", 60, 220); burst(b.x, b.y - 60, "#ffe9bd", 40, 150);
  const left = BEACONS.filter(x => !x.lit).length;
  if (left === 0) { setStage(4); toast("✦ All three beacons are lit! Return to Mira.", 5); }
  else toast(`✦ ${b.name} is lit! ${left} beacon${left > 1 ? "s" : ""} to go.`, 4.5);
  save();
}
function setStage(n) {
  S.stage = n; sfx.quest(); updateQuestCard(); save();
}

// Dialogue scripts depend on quest stage; talking drives the quest forward.
function dialogueFor(npc) {
  const st = S.stage;
  if (npc.id === "mira") {
    if (st === 0) return { lines: [
      "Oh, thank the dawn you're here! Last night's storm scattered the five ember shards, and every beacon on the Ember Coast went dark.",
      "Without them, Gullhaven's boats can't find the harbour, and the Festival of First Light is in three days.",
      "Please — recover the shards. One glows in Pinewhisper Forest, one by Mirror Lake, one below Emberpeak, one in the Old Vale Ruins… and Elder Rowan may know the last.",
      "Take my sail-cart by the east gate if your legs tire. Follow the gold route on your map (M). Go well, lantern-bearer!"],
      after: () => { setStage(1); toast("✦ New quest: recover the 5 ember shards"); } };
    if (st === 4) return { lines: [
      "Look at them burn! Lighthouse, shrine and obelisk — the whole coast is shining again.",
      "The boats are coming home, the bunting is up… and it's all thanks to you, lantern-bearer.",
      "Stay for the Festival of First Light. You've earned every dance."],
      after: completeQuest };
    return { lines: ["The gold route on your map (M) will guide you. And mind the thorn sprites — a swing of your lantern (Space) sends them packing!"] };
  }
  if (npc.id === "sella") {
    if (st === 2) return { lines: [
      "Ember shards! Still warm. You clever, brave soul.",
      "Set them in the beacon cradles and they'll catch like sunrise. Start with my lighthouse, then Emberpeak Shrine to the north-west, then the obelisk in the Old Vale Ruins.",
      "Drive the coast road while the light lasts — and watch for sprites among the ruins."],
      after: () => { setStage(3); toast("✦ Light the three great beacons"); } };
    return { lines: ["Forty years I've kept this light. On a clear night you can see all three beacons answer each other across the Vale."] };
  }
  if (npc.id === "rowan") return { lines: [
    "The forest remembers every footstep, child. A shard fell near the old hollow pine, west of here.",
    "Apples restore your strength; the town fountain mends you whole. Walk gently."] };
  if (npc.id === "bram") return { lines: [
    "That sail-cart of Mira's? I greased her axles myself. She rolls twice as fast on a proper road.",
    "Hold Shift and she'll fairly fly — just mind the river bridges!"] };
  return { lines: ["I counted twenty-six suncoins hidden all over the Vale! If you find them all, you're officially richer than me.",
    "The windmill looks best at sunset. Race you there someday!"] };
}
function talkTo(npc) {
  const d = dialogueFor(npc);
  S.dialogue = { npc, lines: d.lines, i: 0, after: d.after };
  S.mode = "dialogue"; S.clickTarget = null; sfx.talk();
  $("dialogue-name").textContent = npc.name;
  $("dialogue-text").textContent = d.lines[0];
  $("dialogue").classList.remove("hidden");
}
function advanceDialogue() {
  if (!S.dialogue) return;
  S.dialogue.i++; sfx.talk();
  if (S.dialogue.i < S.dialogue.lines.length) {
    $("dialogue-text").textContent = S.dialogue.lines[S.dialogue.i];
  } else {
    const after = S.dialogue.after;
    S.dialogue = null; S.mode = "play";
    $("dialogue").classList.add("hidden");
    if (after) after();
  }
}
function completeQuest() {
  setStage(5);
  const mins = Math.floor(S.elapsed / 60), secs = Math.floor(S.elapsed % 60);
  $("complete-stats").innerHTML =
    `You relit the Ember Coast in <b>${mins}m ${secs}s</b>, travelled <b>${(S.distance / 1000).toFixed(1)} km</b> ` +
    `across Aurelia Vale, and collected <b>${S.coins}</b> suncoins.<br>The festival lanterns are lit — the Vale thanks you. 🏮`;
  S.mode = "complete";
  $("complete-screen").classList.remove("hidden");
  for (let i = 0; i < 5; i++)
    setTimeout(() => burst(S.player.x + rr(-260, 260), S.player.y - rr(120, 300),
      pick(["#ffb35c", "#ff9ec4", "#7dd6ff", "#b7e26b"]), 42, 240), i * 260);
  sfx.beacon();
}

function update(dt) {
  // Day / night cycle (a full day ≈ 4 minutes)
  S.time += dt / 240;
  if (S.time >= 1) { S.time -= 1; S.day++; }
  S.elapsed += dt;

  // NPCs amble around their homes
  for (const n of NPCS) {
    n.phase = (n.phase || rr(0, 6)) + dt * 0.35;
    n.x = n.home[0] + Math.sin(n.phase) * 34;
    n.y = n.home[1] + Math.cos(n.phase * 0.8) * 22;
  }
  // Particles
  S.particles = S.particles.filter(p => (p.life -= dt) > 0);
  for (const p of S.particles) { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 130 * dt; }
  if (S.mode !== "play") return;

  const p = S.player;
  p.swing = Math.max(0, p.swing - dt);
  let ix = (keys.d || keys.arrowright ? 1 : 0) - (keys.a || keys.arrowleft ? 1 : 0);
  let iy = (keys.s || keys.arrowdown ? 1 : 0) - (keys.w || keys.arrowup ? 1 : 0);

  if (S.driving) {
    const c = S.cart;
    const boost = keys.shift && S.stamina > 1;
    const top = (onRoad(c.x, c.y) ? 470 : 285) * (boost ? 1.45 : 1);
    if (boost) S.stamina = Math.max(0, S.stamina - 26 * dt);
    if (ix || iy) {
      const want = Math.atan2(iy, ix);
      let diff = want - c.angle;
      while (diff > Math.PI) diff -= 6.283; while (diff < -Math.PI) diff += 6.283;
      c.angle += clamp(diff, -3.4 * dt, 3.4 * dt);
      c.speed = Math.min(top, c.speed + 420 * dt);
    } else c.speed = Math.max(0, c.speed - 340 * dt);
    const ox = c.x, oy = c.y;
    moveEntity(c, Math.cos(c.angle) * c.speed * dt, Math.sin(c.angle) * c.speed * dt, 30);
    if (Math.hypot(c.x - ox, c.y - oy) < c.speed * dt * 0.25) c.speed *= 0.55; // bumped
    c.wheel += c.speed * dt / 22;
    S.distance += Math.hypot(c.x - ox, c.y - oy);
    p.x = c.x; p.y = c.y - 6; p.face = Math.cos(c.angle) >= 0 ? 1 : -1;
    if (c.speed > 180 && Math.random() < 0.5)
      S.particles.push({ x: c.x - Math.cos(c.angle) * 40, y: c.y + 16, vx: rr(-24, 24),
        vy: rr(-46, -8), life: 0.55, color: "rgba(214,190,150,.8)", r: rr(3, 6) });
  } else {
    if ((ix || iy) && S.clickTarget) S.clickTarget = null;
    if (!ix && !iy && S.clickTarget) {
      const d = dist(p, S.clickTarget);
      if (d < 14) S.clickTarget = null;
      else { ix = (S.clickTarget.x - p.x) / d; iy = (S.clickTarget.y - p.y) / d; }
    }
    const sprint = keys.shift && S.stamina > 1 && (ix || iy);
    if (sprint) S.stamina = Math.max(0, S.stamina - 24 * dt);
    const speed = sprint ? 335 : 218;
    const len = Math.hypot(ix, iy) || 1;
    const ox = p.x, oy = p.y;
    if (ix || iy) {
      moveEntity(p, ix / len * speed * dt, iy / len * speed * dt, 16);
      p.face = ix < -0.1 ? -1 : ix > 0.1 ? 1 : p.face;
      p.walk += dt * (sprint ? 13 : 9.5);
      S.distance += Math.hypot(p.x - ox, p.y - oy);
    }
  }
  if (!keys.shift) S.stamina = Math.min(100, S.stamina + 15 * dt);
  if (Math.hypot(p.x - 1050, p.y - 1750) < 130) S.hp = Math.min(100, S.hp + 9 * dt); // fountain

  // Pickups
  for (const s of SHARDS) if (!s.taken && S.stage >= 1 && dist(p, s) < 52) {
    s.taken = true; S.shards++; sfx.pickup();
    burst(s.x, s.y, "#ffb35c", 30, 170);
    if (S.shards >= 5 && S.stage === 1) { setStage(2); toast("✦ All 5 shards found! Take them to Keeper Sella.", 5); }
    else toast(`◆ Ember shard recovered (${S.shards}/5)`);
    updateQuestCard(); save();
  }
  for (const c of COINS) if (!c.taken && dist(p, c) < 42) {
    c.taken = true; S.coins++; sfx.coin(); burst(c.x, c.y, "#ffd94d", 10, 110); updateQuestCard();
  }
  for (const a of APPLES) if (!a.taken && dist(p, a) < 42) {
    a.taken = true; S.hp = Math.min(100, S.hp + 30); S.stamina = 100;
    toast("🍎 Crisp apple — strength restored"); sfx.pickup();
  }
  // Thorn sprites chase and nip
  for (const sp of SPRITES) {
    sp.phase += dt * 3;
    if (sp.stun > 0) { sp.stun -= dt; sp.x += sp.vx * dt; sp.y += sp.vy * dt; sp.vx *= 0.9; sp.vy *= 0.9; continue; }
    const d = dist(p, sp);
    if (d < 300 && d > 40) {
      const a = Math.atan2(p.y - sp.y, p.x - sp.x);
      sp.x += Math.cos(a) * 118 * dt; sp.y += Math.sin(a) * 118 * dt;
    } else {
      sp.x += Math.sin(sp.phase * 0.6) * 26 * dt; sp.y += Math.cos(sp.phase * 0.5) * 26 * dt;
    }
    if (d < 46 && S.elapsed - S.hurtAt > 1.1 && !S.driving) {
      S.hurtAt = S.elapsed; S.hp = Math.max(1, S.hp - 9); sfx.hurt();
      burst(p.x, p.y - 20, "#e14b4b", 12, 130);
      toast("🌵 A thorn sprite nips you! Swing your lantern (Space).");
    }
  }
  // Camera follows smoothly (slightly ahead while driving)
  const tx = p.x + (S.driving ? Math.cos(S.cart.angle) * 90 : 0);
  const ty = p.y + (S.driving ? Math.sin(S.cart.angle) * 70 : 0);
  S.cam.x = lerp(S.cam.x, clamp(tx, view.w / view.zoom / 2 - 60, WORLD.w - view.w / view.zoom / 2 + 60), 1 - Math.pow(0.0018, dt));
  S.cam.y = lerp(S.cam.y, clamp(ty, view.h / view.zoom / 2 - 60, WORLD.h - view.h / view.zoom / 2 + 60), 1 - Math.pow(0.0018, dt));
}

// ---------- 6. Rendering ----------
function darkness() { // 0 = noon, 1 = deep night
  const t = S.time; // 0.25 sunrise, 0.5 noon, 0.75 sunset
  return clamp(1 - Math.sin(clamp((t - 0.2) / 0.6, 0, 1) * Math.PI) * 1.25, 0, 0.82);
}
function shadow(x, y, rx, ry) {
  ctx.fillStyle = "rgba(20,40,25,.30)";
  ctx.beginPath(); ctx.ellipse(x + 8, y, rx, ry, 0, 0, 7); ctx.fill();
}
function drawTree(o, t) {
  const sway = Math.sin(t * 1.3 + o.phase) * 2.2, s = o.s;
  shadow(o.x, o.y, 34 * s, 11 * s);
  ctx.fillStyle = "#6e4c26"; ctx.fillRect(o.x - 5 * s, o.y - 34 * s, 10 * s, 36 * s);
  const blobs = [[0, -78, 42, "#3e7d3a"], [-30, -56, 30, "#4c9040"], [30, -56, 30, "#478a3c"], [0, -52, 34, "#57a047"]];
  for (const [dx, dy, r, col] of blobs) {
    ctx.fillStyle = col; ctx.beginPath();
    ctx.arc(o.x + dx * s + sway, o.y + dy * s, r * s, 0, 7); ctx.fill();
  }
  ctx.fillStyle = "rgba(255,240,180,.35)";
  ctx.beginPath(); ctx.arc(o.x - 14 * s + sway, o.y - 88 * s, 17 * s, 0, 7); ctx.fill();
  ctx.fillStyle = "#e14b4b";
  [[-20, -64], [16, -48], [4, -92]].forEach(([dx, dy]) => {
    ctx.beginPath(); ctx.arc(o.x + dx * s + sway, o.y + dy * s, 4 * s, 0, 7); ctx.fill();
  });
}
function drawPine(o, t) {
  const sway = Math.sin(t * 1.1 + o.phase) * 1.6, s = o.s;
  shadow(o.x, o.y, 30 * s, 10 * s);
  ctx.fillStyle = "#5a3d1e"; ctx.fillRect(o.x - 4 * s, o.y - 26 * s, 8 * s, 28 * s);
  const tiers = [[46, -18, "#2c5c38"], [37, -58, "#357047"], [27, -96, "#3f8452"], [16, -130, "#4c9a5e"]];
  for (const [w, dy, col] of tiers) {
    ctx.fillStyle = col; ctx.beginPath();
    ctx.moveTo(o.x - w * s, o.y + dy * s);
    ctx.lineTo(o.x + sway, o.y + (dy - 52) * s);
    ctx.lineTo(o.x + w * s, o.y + dy * s); ctx.closePath(); ctx.fill();
  }
}
function drawHouse(o) {
  const { w, h } = o, x = o.x - w / 2, y = o.y - h / 2;
  shadow(o.x, o.y + h / 2, w * 0.56, 16);
  ctx.fillStyle = o.wall; ctx.beginPath(); ctx.roundRect(x, y, w, h, 8); ctx.fill();
  ctx.strokeStyle = "rgba(110,76,38,.55)"; ctx.lineWidth = 3; ctx.stroke();
  // timber beams
  ctx.strokeStyle = "rgba(110,76,38,.7)"; ctx.lineWidth = 5;
  ctx.beginPath(); ctx.moveTo(x + 6, y + h); ctx.lineTo(x + 6, y + 14);
  ctx.moveTo(x + w - 6, y + h); ctx.lineTo(x + w - 6, y + 14); ctx.stroke();
  // roof (two slabs + ridge)
  ctx.fillStyle = o.roof; ctx.beginPath();
  ctx.moveTo(x - 16, y + 16); ctx.lineTo(o.x, y - h * 0.52); ctx.lineTo(x + w + 16, y + 16);
  ctx.lineTo(x + w + 4, y + 30); ctx.lineTo(o.x, y - h * 0.52 + 16); ctx.lineTo(x - 4, y + 30);
  ctx.closePath(); ctx.fill();
  ctx.strokeStyle = "rgba(0,0,0,.22)"; ctx.lineWidth = 2; ctx.stroke();
  // chimney + door + glowing windows
  ctx.fillStyle = "#9a8d7d"; ctx.fillRect(x + w * 0.68, y - h * 0.42, 16, 34);
  ctx.fillStyle = "#6e4c26"; ctx.beginPath(); ctx.roundRect(o.x - 14, y + h - 46, 28, 46, 12); ctx.fill();
  ctx.fillStyle = darkness() > 0.25 ? "#ffd94d" : "#bfe3ef";
  [[x + 20, y + 34], [x + w - 42, y + 34]].forEach(([wx, wy]) => {
    ctx.beginPath(); ctx.roundRect(wx, wy, 22, 24, 4); ctx.fill();
    ctx.strokeStyle = "#6e4c26"; ctx.lineWidth = 2.5; ctx.stroke();
    ctx.beginPath(); ctx.moveTo(wx + 11, wy); ctx.lineTo(wx + 11, wy + 24); ctx.stroke();
  });
  ctx.fillStyle = "rgba(60,40,18,.9)"; ctx.font = "600 14px Georgia";
  ctx.textAlign = "center"; ctx.fillText(o.label, o.x, y + h + 20);
}
function drawLandmark(o, t) {
  const dark = darkness();
  if (o.kind === "fountain") {
    shadow(o.x, o.y + 34, 58, 15);
    ctx.fillStyle = "#b9c4c9"; ctx.beginPath(); ctx.ellipse(o.x, o.y + 18, 56, 30, 0, 0, 7); ctx.fill();
    ctx.fillStyle = "#4db3d6"; ctx.beginPath(); ctx.ellipse(o.x, o.y + 14, 47, 23, 0, 0, 7); ctx.fill();
    ctx.fillStyle = "#9fb2ba"; ctx.fillRect(o.x - 7, o.y - 42, 14, 52);
    ctx.beginPath(); ctx.ellipse(o.x, o.y - 40, 24, 11, 0, 0, 7); ctx.fill();
    ctx.strokeStyle = "rgba(210,245,255,.9)"; ctx.lineWidth = 3;
    for (let i = -2; i <= 2; i++) {
      ctx.beginPath(); ctx.moveTo(o.x + i * 5, o.y - 58);
      ctx.quadraticCurveTo(o.x + i * 17, o.y - 34, o.x + i * 21, o.y + 8 + Math.sin(t * 6 + i) * 2); ctx.stroke();
    }
  } else if (o.kind === "windmill") {
    shadow(o.x, o.y + 58, 52, 15);
    ctx.fillStyle = "#f3e2c2"; ctx.beginPath();
    ctx.moveTo(o.x - 38, o.y + 58); ctx.lineTo(o.x - 24, o.y - 78);
    ctx.lineTo(o.x + 24, o.y - 78); ctx.lineTo(o.x + 38, o.y + 58); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#b5523c"; ctx.beginPath();
    ctx.moveTo(o.x - 32, o.y - 76); ctx.lineTo(o.x, o.y - 122); ctx.lineTo(o.x + 32, o.y - 76); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#6e4c26"; ctx.beginPath(); ctx.roundRect(o.x - 13, o.y + 14, 26, 44, 11); ctx.fill();
    ctx.fillStyle = dark > 0.25 ? "#ffd94d" : "#bfe3ef";
    ctx.beginPath(); ctx.roundRect(o.x - 10, o.y - 56, 20, 22, 4); ctx.fill();
    ctx.save(); ctx.translate(o.x, o.y - 92); ctx.rotate(t * 0.55);
    for (let i = 0; i < 4; i++) {
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = "#e8dcc0"; ctx.beginPath();
      ctx.moveTo(0, 0); ctx.lineTo(13, -86); ctx.lineTo(34, -80); ctx.lineTo(9, -4); ctx.closePath(); ctx.fill();
      ctx.strokeStyle = "#8a6238"; ctx.lineWidth = 3; ctx.stroke();
    }
    ctx.restore();
    ctx.fillStyle = "#6e4c26"; ctx.beginPath(); ctx.arc(o.x, o.y - 92, 9, 0, 7); ctx.fill();
  } else if (o.kind === "lighthouse") {
    shadow(o.x, o.y + 66, 54, 15);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? "#f7ead0" : "#c94f4f";
      const wTop = 30 - i * 2.4, wBot = 34 - i * 2.4, yy = o.y + 62 - i * 44;
      ctx.beginPath(); ctx.moveTo(o.x - wBot, yy); ctx.lineTo(o.x - wTop, yy - 44);
      ctx.lineTo(o.x + wTop, yy - 44); ctx.lineTo(o.x + wBot, yy); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = "#33404d"; ctx.fillRect(o.x - 30, o.y - 168, 60, 12);
    const lit = BEACONS[0].lit;
    ctx.fillStyle = lit || dark > 0.3 ? "#ffe27a" : "#bfe3ef";
    ctx.beginPath(); ctx.roundRect(o.x - 17, o.y - 196, 34, 30, 6); ctx.fill();
    ctx.strokeStyle = "#33404d"; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = "#c94f4f"; ctx.beginPath();
    ctx.moveTo(o.x - 26, o.y - 194); ctx.lineTo(o.x, o.y - 228); ctx.lineTo(o.x + 26, o.y - 194); ctx.closePath(); ctx.fill();
    if (lit || dark > 0.35) { // rotating beam
      const a = t * 0.7;
      const grad = ctx.createRadialGradient(o.x, o.y - 182, 10, o.x, o.y - 182, 560);
      grad.addColorStop(0, "rgba(255,226,122,.5)"); grad.addColorStop(1, "rgba(255,226,122,0)");
      ctx.fillStyle = grad; ctx.beginPath(); ctx.moveTo(o.x, o.y - 182);
      ctx.arc(o.x, o.y - 182, 560, a - 0.16, a + 0.16); ctx.closePath(); ctx.fill();
      ctx.beginPath(); ctx.moveTo(o.x, o.y - 182);
      ctx.arc(o.x, o.y - 182, 560, a + Math.PI - 0.16, a + Math.PI + 0.16); ctx.closePath(); ctx.fill();
    }
  } else if (o.kind === "shrine" || o.kind === "obelisk") {
    const lit = o.kind === "shrine" ? BEACONS[1].lit : BEACONS[2].lit;
    shadow(o.x, o.y + 40, 48, 13);
    ctx.fillStyle = "#8d99a3"; ctx.beginPath(); ctx.roundRect(o.x - 44, o.y + 22, 88, 22, 6); ctx.fill();
    ctx.fillStyle = "#a7b4bc"; ctx.beginPath();
    ctx.moveTo(o.x - 20, o.y + 24); ctx.lineTo(o.x - 11, o.y - 118);
    ctx.lineTo(o.x, o.y - 148); ctx.lineTo(o.x + 11, o.y - 118); ctx.lineTo(o.x + 20, o.y + 24);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = lit ? "#ffb35c" : "#5d6b73";
    ctx.beginPath(); ctx.arc(o.x, o.y - 92, 11, 0, 7); ctx.fill();
    if (lit) drawFlame(o.x, o.y - 128, t, 1.25);
    ctx.fillStyle = "rgba(60,40,18,.9)"; ctx.font = "600 14px Georgia"; ctx.textAlign = "center";
    ctx.fillText(o.kind === "shrine" ? "Emberpeak Shrine" : "Old Vale Obelisk", o.x, o.y + 66);
  } else if (o.kind === "column") {
    shadow(o.x, o.y + 8, 30 * o.s, 9 * o.s);
    ctx.fillStyle = "#c9c2b2"; ctx.fillRect(o.x - 15 * o.s, o.y - 96 * o.s, 30 * o.s, 100 * o.s);
    ctx.fillStyle = "#b3ab97";
    for (let i = -1; i <= 1; i++) ctx.fillRect(o.x + i * 10 * o.s - 2, o.y - 96 * o.s, 4, 100 * o.s);
    ctx.fillStyle = "#ddd5c2"; ctx.fillRect(o.x - 21 * o.s, o.y - 108 * o.s, 42 * o.s, 14 * o.s);
    ctx.fillRect(o.x - 21 * o.s, o.y - 2, 42 * o.s, 12 * o.s);
  } else if (o.kind === "boat") {
    const bob = Math.sin(t * 1.6 + o.phase) * 3;
    ctx.fillStyle = "rgba(20,60,80,.3)";
    ctx.beginPath(); ctx.ellipse(o.x, o.y + 20 + bob, 58 * o.s, 13 * o.s, 0, 0, 7); ctx.fill();
    ctx.fillStyle = o.hue; ctx.beginPath();
    ctx.moveTo(o.x - 58 * o.s, o.y + bob); ctx.lineTo(o.x + 58 * o.s, o.y + bob);
    ctx.lineTo(o.x + 38 * o.s, o.y + 26 * o.s + bob); ctx.lineTo(o.x - 38 * o.s, o.y + 26 * o.s + bob);
    ctx.closePath(); ctx.fill();
    ctx.strokeStyle = "#6e4c26"; ctx.lineWidth = 4;
    ctx.beginPath(); ctx.moveTo(o.x, o.y + bob); ctx.lineTo(o.x, o.y - 92 * o.s + bob); ctx.stroke();
    ctx.fillStyle = "#fff8e7"; ctx.beginPath();
    ctx.moveTo(o.x + 4, o.y - 90 * o.s + bob); ctx.lineTo(o.x + 4, o.y - 8 + bob);
    ctx.lineTo(o.x + 44 * o.s, o.y - 10 + bob); ctx.closePath(); ctx.fill();
  } else if (o.kind === "stall") {
    shadow(o.x, o.y + 26, 46, 12);
    ctx.fillStyle = "#8a6238"; ctx.fillRect(o.x - 40, o.y - 6, 80, 32);
    for (let i = 0; i < 5; i++) {
      ctx.fillStyle = i % 2 ? "#fff8e7" : o.hue;
      ctx.beginPath(); ctx.moveTo(o.x - 48 + i * 19, o.y - 8);
      ctx.lineTo(o.x - 38 + i * 19, o.y - 42); ctx.lineTo(o.x - 19 + i * 19, o.y - 42);
      ctx.lineTo(o.x - 29 + i * 19, o.y - 8); ctx.closePath(); ctx.fill();
    }
    ["#e14b4b", "#ffb35c", "#b7e26b", "#ff9ec4"].forEach((c, i) => {
      ctx.fillStyle = c; ctx.beginPath(); ctx.arc(o.x - 26 + i * 17, o.y + 6, 7, 0, 7); ctx.fill();
    });
  } else if (o.kind === "lamp") {
    ctx.strokeStyle = "#33404d"; ctx.lineWidth = 5;
    ctx.beginPath(); ctx.moveTo(o.x, o.y); ctx.lineTo(o.x, o.y - 58); ctx.stroke();
    ctx.fillStyle = dark > 0.2 ? "#ffe27a" : "#d9e6ea";
    ctx.beginPath(); ctx.arc(o.x, o.y - 66, 10, 0, 7); ctx.fill();
    ctx.strokeStyle = "#33404d"; ctx.lineWidth = 2.5; ctx.stroke();
  } else if (o.kind === "rock") {
    shadow(o.x, o.y + 8 * o.s, 38 * o.s, 11 * o.s);
    ctx.fillStyle = "#8d99a3"; ctx.beginPath();
    ctx.moveTo(o.x - 40 * o.s, o.y + 8 * o.s); ctx.lineTo(o.x - 22 * o.s, o.y - 38 * o.s);
    ctx.lineTo(o.x + 6 * o.s, o.y - 58 * o.s); ctx.lineTo(o.x + 36 * o.s, o.y - 26 * o.s);
    ctx.lineTo(o.x + 42 * o.s, o.y + 8 * o.s); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#aebbc2"; ctx.beginPath();
    ctx.moveTo(o.x - 22 * o.s, o.y - 38 * o.s); ctx.lineTo(o.x + 6 * o.s, o.y - 58 * o.s);
    ctx.lineTo(o.x + 14 * o.s, o.y - 20 * o.s); ctx.lineTo(o.x - 8 * o.s, o.y - 8 * o.s); ctx.closePath(); ctx.fill();
    if (o.y < 620) { ctx.fillStyle = "#ffffff"; ctx.beginPath();
      ctx.moveTo(o.x - 8 * o.s, o.y - 46 * o.s); ctx.lineTo(o.x + 6 * o.s, o.y - 58 * o.s);
      ctx.lineTo(o.x + 18 * o.s, o.y - 40 * o.s); ctx.lineTo(o.x + 4 * o.s, o.y - 34 * o.s); ctx.closePath(); ctx.fill(); }
  } else if (o.kind === "bush") {
    ctx.fillStyle = "#4c9040";
    [[-14, 0, 17], [14, 0, 17], [0, -12, 20]].forEach(([dx, dy, r]) => {
      ctx.beginPath(); ctx.arc(o.x + dx * o.s, o.y + dy * o.s, r * o.s, 0, 7); ctx.fill();
    });
    ctx.fillStyle = "#ff9ec4";
    [[-12, -14], [10, -20], [16, -4]].forEach(([dx, dy]) => {
      ctx.beginPath(); ctx.arc(o.x + dx * o.s, o.y + dy * o.s, 3.4 * o.s, 0, 7); ctx.fill();
    });
  }
}
function drawFlame(x, y, t, s) {
  const f = 1 + Math.sin(t * 9 + x) * 0.14;
  const grad = ctx.createRadialGradient(x, y, 2, x, y, 74 * s);
  grad.addColorStop(0, "rgba(255,190,90,.75)"); grad.addColorStop(1, "rgba(255,140,40,0)");
  ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(x, y, 74 * s, 0, 7); ctx.fill();
  ctx.fillStyle = "#ff9a3d"; ctx.beginPath();
  ctx.moveTo(x - 13 * s, y + 12 * s);
  ctx.quadraticCurveTo(x - 15 * s, y - 22 * s * f, x, y - 46 * s * f);
  ctx.quadraticCurveTo(x + 15 * s, y - 22 * s * f, x + 13 * s, y + 12 * s);
  ctx.closePath(); ctx.fill();
  ctx.fillStyle = "#ffe27a"; ctx.beginPath();
  ctx.moveTo(x - 6 * s, y + 10 * s);
  ctx.quadraticCurveTo(x, y - 24 * s * f, x + 6 * s, y + 10 * s); ctx.closePath(); ctx.fill();
}
function drawPerson(x, y, cloak, hat, face, walk, isPlayer, t) {
  shadow(x, y + 4, 21, 7);
  const bob = Math.abs(Math.sin(walk)) * 3, leg = Math.sin(walk) * 9;
  ctx.strokeStyle = "#4a3520"; ctx.lineWidth = 6; ctx.lineCap = "round";
  ctx.beginPath(); ctx.moveTo(x - 6, y - 14 - bob); ctx.lineTo(x - 6 + leg, y + 2); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x + 6, y - 14 - bob); ctx.lineTo(x + 6 - leg, y + 2); ctx.stroke();
  ctx.fillStyle = cloak; ctx.beginPath(); // cloak body
  ctx.moveTo(x - 16, y - 8 - bob); ctx.quadraticCurveTo(x - 18, y - 42 - bob, x, y - 46 - bob);
  ctx.quadraticCurveTo(x + 18, y - 42 - bob, x + 16, y - 8 - bob);
  ctx.quadraticCurveTo(x, y - 2 - bob, x - 16, y - 8 - bob); ctx.fill();
  ctx.fillStyle = "#f2c79b"; ctx.beginPath(); ctx.arc(x, y - 56 - bob, 13, 0, 7); ctx.fill(); // head
  ctx.fillStyle = hat; ctx.beginPath(); // hat / hair
  ctx.arc(x, y - 60 - bob, 13.5, Math.PI, 0); ctx.fill();
  ctx.fillRect(x - 17, y - 62 - bob, 34, 5);
  ctx.fillStyle = "#2b2018";
  ctx.beginPath(); ctx.arc(x + face * 5 - 4, y - 54 - bob, 1.8, 0, 7); ctx.fill();
  ctx.beginPath(); ctx.arc(x + face * 5 + 4, y - 54 - bob, 1.8, 0, 7); ctx.fill();
  ctx.strokeStyle = "#a85b4a"; ctx.lineWidth = 2;
  ctx.beginPath(); ctx.arc(x + face * 5, y - 49 - bob, 4, 0.2, Math.PI - 0.2); ctx.stroke();
  if (isPlayer) { // lantern in hand (+ swing arc)
    const lx = x + face * 22, ly = y - 26 - bob + Math.sin(t * 3) * 2;
    if (S.player.swing > 0) {
      ctx.strokeStyle = "rgba(255,210,110,.85)"; ctx.lineWidth = 7;
      ctx.beginPath(); ctx.arc(x, y - 30, 62, face > 0 ? -1.1 : 2.0, face > 0 ? 0.7 : 3.8); ctx.stroke();
    }
    const grad = ctx.createRadialGradient(lx, ly, 2, lx, ly, 66);
    grad.addColorStop(0, "rgba(255,210,110,.8)"); grad.addColorStop(1, "rgba(255,180,70,0)");
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(lx, ly, 66, 0, 7); ctx.fill();
    ctx.fillStyle = "#33404d"; ctx.beginPath(); ctx.roundRect(lx - 7, ly - 10, 14, 19, 4); ctx.fill();
    ctx.fillStyle = "#ffe27a"; ctx.beginPath(); ctx.roundRect(lx - 4, ly - 6, 8, 11, 3); ctx.fill();
  }
}
function drawCart(t) {
  const c = S.cart;
  ctx.save(); ctx.translate(c.x, c.y); ctx.rotate(c.angle);
  ctx.fillStyle = "rgba(20,40,25,.32)";
  ctx.beginPath(); ctx.ellipse(6, 24, 58, 15, 0, 0, 7); ctx.fill();
  // wheels
  for (const wy of [-30, 30]) {
    ctx.save(); ctx.translate(-6, wy); ctx.rotate(c.wheel);
    ctx.strokeStyle = "#5a3d1e"; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.arc(0, 0, 19, 0, 7); ctx.stroke();
    ctx.lineWidth = 4;
    for (let i = 0; i < 4; i++) { ctx.rotate(Math.PI / 4);
      ctx.beginPath(); ctx.moveTo(-18, 0); ctx.lineTo(18, 0); ctx.stroke(); }
    ctx.restore();
  }
  // hull + bench + cargo
  ctx.fillStyle = "#a87a46"; ctx.beginPath(); ctx.roundRect(-46, -27, 96, 54, 14); ctx.fill();
  ctx.strokeStyle = "#6e4c26"; ctx.lineWidth = 4; ctx.stroke();
  ctx.fillStyle = "#c94f6d"; ctx.beginPath(); ctx.roundRect(-42, -22, 34, 44, 9); ctx.fill();
  ctx.fillStyle = "#8a6238"; ctx.beginPath(); ctx.roundRect(22, -20, 24, 40, 7); ctx.fill();
  ctx.fillStyle = "#e8a33d"; ctx.beginPath(); ctx.arc(34, -8, 9, 0, 7); ctx.fill();
  ctx.fillStyle = "#b7e26b"; ctx.beginPath(); ctx.arc(34, 10, 8, 0, 7); ctx.fill();
  // mast + striped sail with sun emblem
  ctx.strokeStyle = "#5a3d1e"; ctx.lineWidth = 6;
  ctx.beginPath(); ctx.moveTo(2, 0); ctx.lineTo(2, -104); ctx.stroke();
  const billow = Math.sin(t * 2.4) * 5 + Math.min(16, c.speed / 26);
  for (let i = 0; i < 4; i++) {
    ctx.fillStyle = i % 2 ? "#fff3d6" : "#e8a33d";
    ctx.beginPath();
    ctx.moveTo(6, -102 + i * 21);
    ctx.quadraticCurveTo(46 + billow, -92 + i * 21, 8, -81 + i * 21);
    ctx.lineTo(6, -81 + i * 21); ctx.closePath(); ctx.fill();
  }
  ctx.fillStyle = "#c94f4f"; ctx.beginPath(); ctx.arc(20 + billow * 0.4, -62, 10, 0, 7); ctx.fill();
  ctx.fillStyle = "#ffe27a"; ctx.beginPath(); ctx.arc(20 + billow * 0.4, -62, 5.5, 0, 7); ctx.fill();
  ctx.restore();
  if (S.driving) drawPerson(c.x, c.y - 4, "#2e8c7a", "#e8a33d", S.player.face, 0, false, t);
}

function draw(t) {
  const dpr = devicePixelRatio || 1;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.fillStyle = "#79b45e"; ctx.fillRect(0, 0, view.w, view.h);
  ctx.save();
  ctx.translate(view.w / 2, view.h / 2); ctx.scale(view.zoom, view.zoom);
  ctx.translate(-S.cam.x, -S.cam.y);
  const vx = S.cam.x - view.w / view.zoom / 2 - 160, vy = S.cam.y - view.h / view.zoom / 2 - 200;
  const vw = view.w / view.zoom + 320, vh = view.h / view.zoom + 400;
  ctx.drawImage(terrain, vx, vy, vw, vh, vx, vy, vw, vh);

  // Animated water sparkles
  ctx.strokeStyle = "rgba(255,255,255,.5)"; ctx.lineWidth = 3; ctx.lineCap = "round";
  for (let i = 0; i < 46; i++) {
    const wx = vx + ((i * 379 + t * 26) % vw), wy = vy + ((i * 263) % vh);
    if (!inWater(wx, wy)) continue;
    ctx.beginPath(); ctx.moveTo(wx, wy); ctx.lineTo(wx + 26 + Math.sin(t * 2 + i) * 8, wy); ctx.stroke();
  }
  // Objective route on the ground (subtle gold dashes along roads)
  const obj = objective();
  if (obj && S.mode !== "start") {
    ctx.strokeStyle = "rgba(255,205,90,.55)"; ctx.lineWidth = 6; ctx.setLineDash([4, 26]);
    ctx.lineDashOffset = -t * 60;
    ctx.beginPath();
    findRoute(S.player, obj).forEach((pt, i) => i ? ctx.lineTo(pt.x, pt.y) : ctx.moveTo(pt.x, pt.y));
    ctx.stroke(); ctx.setLineDash([]);
  }
  // Pickups
  for (const s of SHARDS) if (!s.taken && S.stage >= 1) {
    const bob = Math.sin(t * 3 + s.id) * 6;
    const grad = ctx.createRadialGradient(s.x, s.y + bob, 2, s.x, s.y + bob, 58);
    grad.addColorStop(0, "rgba(255,170,70,.85)"); grad.addColorStop(1, "rgba(255,140,40,0)");
    ctx.fillStyle = grad; ctx.beginPath(); ctx.arc(s.x, s.y + bob, 58, 0, 7); ctx.fill();
    ctx.fillStyle = "#ff9a3d"; ctx.beginPath();
    ctx.moveTo(s.x, s.y - 26 + bob); ctx.lineTo(s.x + 15, s.y + bob);
    ctx.lineTo(s.x, s.y + 26 + bob); ctx.lineTo(s.x - 15, s.y + bob); ctx.closePath(); ctx.fill();
    ctx.fillStyle = "#ffe27a"; ctx.beginPath();
    ctx.moveTo(s.x, s.y - 13 + bob); ctx.lineTo(s.x + 7, s.y + bob);
    ctx.lineTo(s.x, s.y + 13 + bob); ctx.lineTo(s.x - 7, s.y + bob); ctx.closePath(); ctx.fill();
  }
  for (const c of COINS) if (!c.taken) {
    const bob = Math.sin(t * 3.4 + c.x) * 3;
    ctx.fillStyle = "#ffd94d"; ctx.beginPath(); ctx.arc(c.x, c.y + bob, 10, 0, 7); ctx.fill();
    ctx.strokeStyle = "#c9971e"; ctx.lineWidth = 3; ctx.stroke();
    ctx.fillStyle = "#c9971e"; ctx.font = "bold 12px Georgia"; ctx.textAlign = "center";
    ctx.fillText("☀", c.x, c.y + 4 + bob);
  }
  for (const a of APPLES) if (!a.taken) {
    ctx.fillStyle = "#e14b4b"; ctx.beginPath(); ctx.arc(a.x, a.y, 11, 0, 7); ctx.fill();
    ctx.strokeStyle = "#6e4c26"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.moveTo(a.x, a.y - 10); ctx.lineTo(a.x + 3, a.y - 18); ctx.stroke();
    ctx.fillStyle = "#57a047"; ctx.beginPath(); ctx.ellipse(a.x + 9, a.y - 16, 7, 4, 0.6, 0, 7); ctx.fill();
  }
  if (S.clickTarget) {
    ctx.strokeStyle = "#ffd98a"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(S.clickTarget.x, S.clickTarget.y, 14 + Math.sin(t * 6) * 3, 0, 7); ctx.stroke();
  }

  // Depth-sorted world: scenery + NPCs + sprites + cart + player
  const drawables = [];
  for (const o of scenery)
    if (o.x > vx - 140 && o.x < vx + vw + 140 && o.y > vy - 260 && o.y < vy + vh + 140)
      drawables.push({ y: o.y, fn: () =>
        (o.kind === "tree" ? drawTree(o, t) : o.kind === "pine" ? drawPine(o, t) : drawLandmark(o, t)) });
  for (const n of NPCS) drawables.push({ y: n.y, fn: () => {
    drawPerson(n.x, n.y, n.cloak, n.hat, Math.sin(n.phase || 0) >= 0 ? 1 : -1,
      Math.abs(Math.sin((n.phase || 0) * 2.4)) > 0.4 ? t * 8 : 0, false, t);
    ctx.fillStyle = "rgba(255,248,231,.95)"; ctx.font = "600 15px Georgia"; ctx.textAlign = "center";
    ctx.strokeStyle = "rgba(40,28,14,.75)"; ctx.lineWidth = 4;
    ctx.strokeText(n.name.split(" ")[0], n.x, n.y - 84); ctx.fillText(n.name.split(" ")[0], n.x, n.y - 84);
    if (obj && Math.hypot(obj.x - n.x, obj.y - n.y) < 60) drawMarker(n.x, n.y - 118, t);
  }});
  for (const sp of SPRITES) drawables.push({ y: sp.y, fn: () => {
    const bob = Math.sin(sp.phase) * 5;
    shadow(sp.x, sp.y + 16, 24, 8);
    ctx.fillStyle = sp.stun > 0 ? "#8a9a5b" : "#4c6b35";
    ctx.beginPath(); ctx.arc(sp.x, sp.y + bob, 24, 0, 7); ctx.fill();
    ctx.strokeStyle = "#33491f"; ctx.lineWidth = 4; ctx.lineCap = "round";
    for (let i = 0; i < 8; i++) {
      const a = i / 8 * 6.28 + sp.phase * 0.2;
      ctx.beginPath(); ctx.moveTo(sp.x + Math.cos(a) * 18, sp.y + bob + Math.sin(a) * 18);
      ctx.lineTo(sp.x + Math.cos(a) * 34, sp.y + bob + Math.sin(a) * 34); ctx.stroke();
    }
    ctx.fillStyle = "#ffe27a";
    ctx.beginPath(); ctx.arc(sp.x - 8, sp.y - 3 + bob, 4, 0, 7); ctx.fill();
    ctx.beginPath(); ctx.arc(sp.x + 8, sp.y - 3 + bob, 4, 0, 7); ctx.fill();
    ctx.strokeStyle = "#223312"; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(sp.x, sp.y + 9 + bob, 7, Math.PI + 0.4, -0.4); ctx.stroke();
  }});
  drawables.push({ y: S.cart.y + 10, fn: () => drawCart(t) });
  if (!S.driving) drawables.push({ y: S.player.y, fn: () =>
    drawPerson(S.player.x, S.player.y, "#2e8c7a", "#e8a33d", S.player.face,
      (keys.w || keys.a || keys.s || keys.d || S.clickTarget) ? S.player.walk : 0, true, t) });
  drawables.sort((a, b) => a.y - b.y).forEach(d => d.fn());

  if (obj && S.stage !== 0 && S.stage !== 4) drawMarker(obj.x, obj.y - 92, t);
  // Particles + chimney smoke + fireflies
  for (const p of S.particles) {
    ctx.globalAlpha = clamp(p.life, 0, 1); ctx.fillStyle = p.color;
    ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, 7); ctx.fill();
  }
  ctx.globalAlpha = 1;
  if (darkness() > 0.35) {
    ctx.fillStyle = "#ffe9a0";
    for (let i = 0; i < 36; i++) {
      const fx = vx + ((i * 331 + Math.sin(t * 0.7 + i) * 60 + vw) % vw);
      const fy = vy + ((i * 197 + Math.cos(t * 0.9 + i * 2) * 40 + vh) % vh);
      ctx.globalAlpha = 0.35 + 0.6 * Math.abs(Math.sin(t * 2 + i * 1.7));
      ctx.beginPath(); ctx.arc(fx, fy, 2.6, 0, 7); ctx.fill();
    }
    ctx.globalAlpha = 1;
  }
  ctx.restore();

  // Day/night colour grade + warm vignette (screen space)
  const dark = darkness();
  if (dark > 0.02) { ctx.fillStyle = `rgba(16,24,58,${dark * 0.62})`; ctx.fillRect(0, 0, view.w, view.h); }
  const sunset = clamp(1 - Math.abs(S.time - 0.74) / 0.07, 0, 1) + clamp(1 - Math.abs(S.time - 0.26) / 0.07, 0, 1);
  if (sunset > 0) { ctx.fillStyle = `rgba(255,140,60,${sunset * 0.16})`; ctx.fillRect(0, 0, view.w, view.h); }
  const vg = ctx.createRadialGradient(view.w / 2, view.h / 2, view.h * 0.42, view.w / 2, view.h / 2, view.h * 0.95);
  vg.addColorStop(0, "rgba(0,0,0,0)"); vg.addColorStop(1, "rgba(20,14,6,.34)");
  ctx.fillStyle = vg; ctx.fillRect(0, 0, view.w, view.h);
  if (performance.now() / 1000 - S.hurtAt < 0.35) {
    ctx.fillStyle = "rgba(200,40,40,.18)"; ctx.fillRect(0, 0, view.w, view.h);
  }
}
function drawMarker(x, y, t) {
  const bob = Math.sin(t * 4) * 7;
  ctx.fillStyle = "#ffd94d"; ctx.strokeStyle = "#8a5a17"; ctx.lineWidth = 3;
  ctx.beginPath(); ctx.moveTo(x, y + 26 + bob); ctx.lineTo(x - 15, y + bob);
  ctx.lineTo(x + 15, y + bob); ctx.closePath(); ctx.fill(); ctx.stroke();
  ctx.fillStyle = "#5a3d0d"; ctx.font = "bold 19px Georgia"; ctx.textAlign = "center";
  ctx.fillText("!", x, y + 2 + bob);
}

// ---------- 7. HUD / map / save ----------
function updateQuestCard() {
  $("quest-text").textContent = QUEST_TEXT[S.stage];
  $("quest-progress").textContent =
    S.stage === 1 ? `◆ Ember shards: ${S.shards} / 5` :
    S.stage === 3 ? `✦ Beacons lit: ${BEACONS.filter(b => b.lit).length} / 3` :
    S.stage === 5 ? "🏮 Quest complete — free roam" : "";
  $("shard-count").textContent = `${S.shards}/5`;
  $("coin-count").textContent = S.coins;
}
function updateHUD() {
  $("hp-fill").style.width = S.hp + "%"; $("hp-text").textContent = Math.round(S.hp);
  $("st-fill").style.width = S.stamina + "%"; $("st-text").textContent = Math.round(S.stamina);
  const names = ["Night", "Dawn", "Morning", "Midday", "Afternoon", "Sunset", "Night"];
  const idx = clamp(Math.floor(((S.time + 0.04) % 1) / 0.165), 0, 6);
  $("clock").textContent = `${names[idx]} · Day ${S.day}` + (S.driving ? " · 🛒 driving" : "");
  if (performance.now() / 1000 > S.toastUntil) $("toast").classList.add("hidden");
  // Context prompt
  let prompt = "";
  if (S.mode === "play") {
    if (S.driving) prompt = "E — step down from the sail-cart";
    else {
      const npc = NPCS.find(n => dist(S.player, n) < 84);
      const beacon = BEACONS.find(b => !b.lit && dist(S.player, b) < 96);
      if (npc) prompt = `E — talk to ${npc.name.split(" ")[0]}`;
      else if (beacon && S.stage === 3) prompt = `E — light the ${beacon.name}`;
      else if (dist(S.player, S.cart) < 92) prompt = "E — drive the sail-cart 🛒";
    }
  }
  $("prompt").textContent = prompt;
  $("prompt").classList.toggle("hidden", !prompt);
}
function drawMapInto(g, w, h, labels) {
  const sx = w / WORLD.w, sy = h / WORLD.h;
  g.drawImage(terrain, 0, 0, w, h);
  g.fillStyle = "rgba(244,230,196,.18)"; g.fillRect(0, 0, w, h);
  const obj = objective();
  if (obj) { // gold route along roads
    g.strokeStyle = "#e8a33d"; g.lineWidth = labels ? 5 : 3; g.setLineDash([12, 9]);
    g.beginPath();
    findRoute(S.player, obj).forEach((pt, i) =>
      i ? g.lineTo(pt.x * sx, pt.y * sy) : g.moveTo(pt.x * sx, pt.y * sy));
    g.stroke(); g.setLineDash([]);
    g.fillStyle = "#ffd94d"; g.strokeStyle = "#8a5a17"; g.lineWidth = 2.5;
    g.beginPath(); g.arc(obj.x * sx, obj.y * sy, labels ? 13 : 8, 0, 7); g.fill(); g.stroke();
    g.fillStyle = "#5a3d0d"; g.font = `bold ${labels ? 17 : 11}px Georgia`; g.textAlign = "center";
    g.fillText("!", obj.x * sx, obj.y * sy + (labels ? 6 : 4));
  }
  for (const b of BEACONS) {
    g.fillStyle = b.lit ? "#ffb35c" : "#7d8a91";
    g.beginPath(); g.arc(b.x * sx, b.y * sy, labels ? 8 : 5, 0, 7); g.fill();
    g.strokeStyle = "#fff8e7"; g.lineWidth = 2; g.stroke();
  }
  if (labels) for (const pl of PLACES) {
    g.font = "600 16px Georgia";
    g.textAlign = pl.x > 3050 ? "right" : pl.x < 700 ? "left" : "center";
    g.strokeStyle = "rgba(255,248,231,.9)"; g.lineWidth = 4;
    g.strokeText(`${pl.icon} ${pl.name}`, pl.x * sx, pl.y * sy - 12);
    g.fillStyle = "#43301a"; g.fillText(`${pl.icon} ${pl.name}`, pl.x * sx, pl.y * sy - 12);
  }
  // player arrow
  g.save(); g.translate(S.player.x * sx, S.player.y * sy);
  g.rotate(S.driving ? S.cart.angle : (S.player.face > 0 ? 0 : Math.PI));
  g.fillStyle = "#2e8c7a"; g.strokeStyle = "#ffffff"; g.lineWidth = 2.5;
  g.beginPath(); g.moveTo(13, 0); g.lineTo(-9, -8); g.lineTo(-5, 0); g.lineTo(-9, 8);
  g.closePath(); g.fill(); g.stroke(); g.restore();
}
function drawMinimap() {
  const mm = $("minimap");
  drawMapInto(mm.getContext("2d"), mm.width, mm.height, false);
}
function drawBigMap() {
  const bm = $("bigmap");
  drawMapInto(bm.getContext("2d"), bm.width, bm.height, true);
}

const SAVE_KEY = "aurelia-vale-save-v1";
function save() {
  try {
    localStorage.setItem(SAVE_KEY, JSON.stringify({
      stage: S.stage, shards: S.shards, coins: S.coins, hp: S.hp,
      px: S.player.x, py: S.player.y, cx: S.cart.x, cy: S.cart.y, ca: S.cart.angle,
      time: S.time, day: S.day, elapsed: S.elapsed, distance: S.distance,
      takenShards: SHARDS.map(s => s.taken), takenCoins: COINS.map(c => c.taken),
      lit: BEACONS.map(b => b.lit),
    }));
  } catch (e) { /* private mode etc. — game still plays */ }
}
function load() {
  try {
    const d = JSON.parse(localStorage.getItem(SAVE_KEY));
    if (!d) return false;
    S.stage = d.stage; S.shards = d.shards; S.coins = d.coins; S.hp = d.hp;
    S.player.x = d.px; S.player.y = d.py;
    S.cart.x = d.cx; S.cart.y = d.cy; S.cart.angle = d.ca;
    S.time = d.time; S.day = d.day; S.elapsed = d.elapsed; S.distance = d.distance;
    d.takenShards.forEach((v, i) => SHARDS[i].taken = v);
    d.takenCoins.forEach((v, i) => COINS[i].taken = v);
    d.lit.forEach((v, i) => BEACONS[i].lit = v);
    S.cam.x = S.player.x; S.cam.y = S.player.y;
    return true;
  } catch (e) { return false; }
}
function startGame(continued) {
  if (continued) load();
  $("start-screen").classList.add("hidden");
  $("hud").classList.remove("hidden");
  S.mode = "play"; updateQuestCard();
  toast(continued ? "Welcome back to Aurelia Vale 🏮" :
    "🏮 Talk to Mira by the fountain — follow the gold route!", 4.5);
  beep(523, 0.25, "triangle", 0.1);
}
if (localStorage.getItem(SAVE_KEY)) $("btn-continue").classList.remove("hidden");
setInterval(() => { if (S.mode === "play") save(); }, 6000);

// Screenshot / demo scenes: ?shot=start|town|drive|map|night
// (used by scripts/screenshot.mjs to capture real rendered frames)
(function shotMode() {
  const shot = new URLSearchParams(location.search).get("shot");
  if (!shot) return;
  if (shot === "start") { S.cam.x = 1050; S.cam.y = 1680; S.time = 0.36; return; }
  startGame(false);
  if (shot === "town") {
    S.stage = 1; S.shards = 2; SHARDS[0].taken = SHARDS[1].taken = true;
    S.player.x = 1086; S.player.y = 1746; S.cam.x = 1060; S.cam.y = 1700; S.time = 0.4;
    talkTo(NPCS[0]);
  } else if (shot === "drive") {
    S.stage = 2; S.shards = 5; SHARDS.forEach(s => s.taken = true);
    S.driving = true; S.cart.x = 2050; S.cart.y = 1050; S.cart.angle = 0.12; S.cart.speed = 430;
    S.player.x = 2050; S.player.y = 1044; S.cam.x = 2140; S.cam.y = 1030; S.time = 0.66;
    for (let i = 0; i < 26; i++)
      S.particles.push({ x: 2050 - i * 9 + rr(-14, 14), y: 1072 + rr(-8, 14),
        vx: -60, vy: -18, life: 0.9, color: "rgba(214,190,150,.85)", r: rr(3, 7) });
  } else if (shot === "map") {
    S.stage = 3; S.shards = 5; SHARDS.forEach(s => s.taken = true); BEACONS[0].lit = true;
    S.player.x = 3220; S.player.y = 1980; S.cam.x = 3220; S.cam.y = 1900; S.time = 0.42;
    toggleMap();
  } else if (shot === "night") {
    S.stage = 3; S.shards = 5; SHARDS.forEach(s => s.taken = true); BEACONS[0].lit = true;
    S.player.x = 3360; S.player.y = 1630; S.cam.x = 3380; S.cam.y = 1560; S.time = 0.02;
  }
  updateQuestCard();
})();

// Main loop (start screen slowly pans across the town)
let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000); last = now;
  const t = now / 1000;
  if (S.mode === "start") {
    S.cam.x = 1050 + Math.sin(t * 0.11) * 260;
    S.cam.y = 1700 + Math.cos(t * 0.09) * 130;
    S.time = 0.36;
  } else if (S.mode !== "pause") {
    update(dt);
  }
  draw(t);
  if (S.mode !== "start") { updateHUD(); drawMinimap(); }
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
