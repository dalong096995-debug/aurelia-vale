# Aurelia Vale — Lanterns of the Ember Coast

[![make.fun · best-open-world-game-20261224-0000](https://make.fun/badge/best-open-world-game-20261224-0000.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![rank](https://make.fun/badge/best-open-world-game-20261224-0000/dalong096995-debug/aurelia-vale/rank.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)
[![reward](https://make.fun/badge/best-open-world-game-20261224-0000/dalong096995-debug/aurelia-vale/reward.svg)](https://make.fun/bounty/best-open-world-game-20261224-0000?utm_source=github&utm_medium=readme&utm_campaign=best-open-world-game-20261224-0000)


An original, fully offline open-world adventure that runs in a desktop browser
from static files. No build step, no network requests, no external assets —
every tree, rooftop, wave and chime is drawn or synthesised in code.

![Bramblewick Town](screenshots/1-town-quest.jpg)

## The story

A storm has scattered the five **ember shards** and darkened the three great
beacons of the Ember Coast. As the lantern-bearer, you cross a living valley —
Bramblewick Town, Pinewhisper Forest, Mirror Lake, Emberpeak, the Old Vale
Ruins and Gullhaven Harbour — on foot or by sail-cart, recover the shards,
relight the beacons, and bring the boats home for the Festival of First Light.

## How to play

Open `game/index.html` in a desktop browser (double-click works), or run:

```bash
node main.ts        # copies game/ + screenshots/ to out/ and writes dossier.json
```

| Input | Action |
|---|---|
| WASD / arrow keys | Walk · drive the sail-cart |
| Mouse click | Walk there · click a person to talk |
| Mouse wheel | Zoom |
| E | Talk · enter/leave cart · light a beacon |
| Shift | Sprint · cart boost |
| Space | Lantern swing (repel thorn sprites) |
| M | World map with gold road route to your objective |
| P / Esc | Pause |
| N | Sound on/off |

## What's in the world

- **A 3800 × 2800 open world** with nine named places: a market town with a
  fountain, pine forest, snow-capped Emberpeak, a lake and river with plank
  bridges, a working windmill, farm fields, ancient ruins, a harbour with
  bobbing boats, and a striped lighthouse with a rotating beam.
- **A four-step main quest**: meet Mira → recover 5 ember shards → deliver
  them to Keeper Sella → light the 3 beacons → return for the festival
  settlement screen with your time, distance and suncoin count.
- **A drivable sail-cart** that rolls faster on roads, boosts with Shift,
  kicks up dust, and carries you across the whole map.
- **Five NPCs** with stage-aware dialogue, a minimap and a full world map
  with Dijkstra road routing to the current objective, quest tracker HUD,
  health/stamina, 26 hidden suncoins, healing apples, and mischievous
  thorn sprites that chase and nip.
- **A day/night cycle** with dawn and sunset colour grading, glowing windows
  and street lamps, fireflies, beacon flames and the lighthouse beam.
- **Synthesised WebAudio sound** (pickups, dialogue, beacon chimes) with a
  mute toggle, and **automatic localStorage saving** with a Continue button.

## Project layout

```
main.ts                 Node 22 entry: verify bundle, copy game/ → out/
game/index.html         Page shell, HUD, dialogue, map, menus
game/style.css          UI styling (system fonts only)
game/game.js            The whole game: world data, terrain painting,
                        quest & dialogue, simulation, Canvas rendering,
                        minimap/world-map routing, save system
screenshots/            Real rendered frames (see scripts/screenshot.mjs)
scripts/screenshot.mjs  Reproducible headless-Chrome screenshot capture
vendor/makefun-game.ts  Official make.fun kit library, copied unchanged
shots.json              Screenshot scenes (cover first)
serve.ts                Optional local static server (node serve.ts)
LICENSE                 MIT
```

## Screenshots

| Start screen | Driving the coast road |
|---|---|
| ![Start](screenshots/4-start.jpg) | ![Driving](screenshots/2-driving.jpg) |

| World map & route | Town quest & dialogue |
|---|---|
| ![Map](screenshots/3-world-map.jpg) | ![Town](screenshots/1-town-quest.jpg) |

Together the four frames show the start screen, the character and task
tracker in town, sail-cart travel along the gold route, and the full world
map with its landmarks.

## Licence

MIT — see [LICENSE](LICENSE). All artwork, names, story and code are original.
