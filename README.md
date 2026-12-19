# AERION SKYWARD

[![make.fun · best-flight-game-20261219-1200](https://make.fun/badge/best-flight-game-20261219-1200.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![rank](https://make.fun/badge/best-flight-game-20261219-1200/jarvis-yim/flight-game-20261219/rank.svg)](https://make.fun/bounty/best-flight-game-20261219-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)
[![reward](https://make.fun/badge/best-flight-game-20261219-1200/jarvis-yim/flight-game-20261219/reward.svg)](https://make.fun/bounty/best-flight-game-20261219-1200?utm_source=github&utm_medium=readme&utm_campaign=best-flight-game-20261219-1200)

One interceptor. A dawn sea. Every raider in the sky.

**AERION SKYWARD** is a vertical sky-defense flight game: you pilot the last
Aerion interceptor over a sunrise ocean and hold the sky against escalating
waves of raider craft. Chain kills to raise your combo multiplier, salvage
weapon / shield / bomb / repair drops, and every fifth wave face the
dreadnought **VESPER** and its telegraphed radial bursts. The sky darkens as
the waves climb — how long can you hold it?

## How to play

- **Arrows / WASD** — fly
- **Space** (or hold mouse / touch-drag) — fire
- **Shift / X / double-click** — sky-bomb (clears bullets, heavy damage)
- **P** — pause · **M** — mute · **Enter** — launch / fly again
- **← → on the title screen** — choose difficulty: CADET, PILOT, or ACE
  (ACE scores ×2.5)

Mouse and touch: drag to steer (the fighter floats above your finger), hold
to fire.

## The raiders

- **Dart** — charges straight down the sky.
- **Weaver** — snakes side to side, hard to line up.
- **Diver** — pauses, locks on, then plunges at you.
- **Gunner** — hangs back and strafes with three-way fire.
- **Carrier** — armored salvage hauler; down it for a guaranteed drop.
- **VESPER** — the wave-5/10/15… dreadnought: aimed twin fans, radial
  bullet rings telegraphed by its glowing core, and escort launches. It
  enrages below 35% hull.

## Systems

- **Combo multiplier** up to ×8 — keep the chain alive, don't get hit.
- **Weapon levels 1–5**, from a single cannon to a nine-stream fan. Losing a
  fighter costs one level.
- **Shield** absorbs one hit; **sky-bombs** clear the screen; **repair**
  drops add a fighter.
- **Daily seed**: by default everyone flies the same sky each day
  (`?seed=anything` for a custom run). Wave composition is seeded; your
  best score is kept locally.
- **Procedural everything**: Canvas 2D art (dawn gradient, parallax cloud
  banks, floating isles, a scrolling sea), synthesized WebAudio effects and
  an adaptive synthwave loop. No assets, no network, no build step.

## Run it

```sh
node serve.ts          # then open http://localhost:8080
node main.ts           # hand-in: copies game/ + screenshots/ to /output
                       # (or $MAKEFUN_OUTPUT_DIR) and writes dossier.json
```

Screenshot deep links: `?shot=title|play|boss|victory&seed=7` build real,
playable game states for capture.

## Layout

- `game/index.html`, `game/src/main.js`, `game/src/art.js`,
  `game/src/audio.js` — the whole game, plain ES modules.
- `screenshots/` — four real renders of the game.
- `main.ts`, `vendor/makefun-game.ts` — the make.fun hand-in program.
- `serve.ts` — local static server. `shots.json` — screenshot manifest.

MIT licensed. Original code, art, names and music, written for the make.fun
"best flight game" bounty.
