# FARLIGHT — A Prospector's Run

[![bounty](https://make.fun/badge/best-space-exploration-game-20261204-1200.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![rank](https://make.fun/badge/best-space-exploration-game-20261204-1200/0xtrava/best-space-exploration-game-20261204-1200/rank.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)
[![reward](https://make.fun/badge/best-space-exploration-game-20261204-1200/0xtrava/best-space-exploration-game-20261204-1200/reward.svg)](https://make.fun/bounty/best-space-exploration-game-20261204-1200)

A complete 2D canvas space exploration game, built for the [make.fun bounty](https://make.fun/bounty/best-space-exploration-game-20261204-1200) — "Make the best space exploration game".

You are the lone prospector of the **ISV Kestrel**, mapping the uncharted **Sable Reach**. Scan five planets, mine three ores — Ferrum, Helium-3, Xenocrystals — fill the 60-unit hold, and dock at **Port Sable** before the carrier jumps at 4:00. Fuel burns when you thrust, the asteroid belt bites, and Sable itself burns closer in. The derelict **Hollow**, the alien **Shard** and the comet **Halvek** each change the route you should take next — and out past the belt, the wreck of the **Meridian**, a repeating **Signal** and drifting supply caches reward going further. First flight? A short on-screen guide walks you through thrust, scan and mine (ENTER skips it).

## How to play

Serve the game locally (no build step, no network):

```sh
node serve.ts
# open http://localhost:8080
```

| Key | Action |
| --- | --- |
| WASD / arrows | Thrust (real inertia — burn, coast, brake) |
| Space | Retro-brake |
| E (or click a planet) | Scan — 1.5 s, then the readout lands |
| Hold near a scanned planet | Mine — richer planets mine faster |
| H | Refine 5 Helium-3 into 25 fuel |
| Click a planet | Plot a route — distance and fuel estimate |
| P | Pause · M mute · R restart |

Win by docking at Port Sable with a full 60-unit hold before the clock hits 0:00. Your score is cargo credits plus a time bonus, a discovery bonus and a full-survey bonus.

## What is in the repo

- `game/` — the playable game, static files only: `index.html` plus `src/` (`config`, `random`, `world`, `input`, `audio`, `render`, `nebula`, `shots`, `tutorial`, `main`). All art is drawn in code; all sound is synthesised with WebAudio.
- `screenshots/` — four real renders of the game's own code (scan, title, discovery, win debrief — the scan is the cover, it shows the whole game at a glance).
- `main.ts` — the hand-in program: copies `game/` and `screenshots/` to `/output` and writes `dossier.json`.
- `vendor/makefun-game.ts` — the kit's dossier library, unchanged.

MIT licensed.
