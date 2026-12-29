# Roguelike Lab — Tactile Ceramic Ink Edition

Four consolidated, unthemed, relaxing mobile-web roguelikes distilled from six prototypes (removing duplicate pairs and unifying onto a single **TypeScript + Vite** architecture and **Tactile Ceramic Ink** visual language).

Built for **5–15 minute workday breaks**: zero timers, deterministic 6-character shareable seeds, **Cozy Mode** (persisted no-fail toggle), **Encore** endless mode after victory, 2-choice between-stage **Route Pickers**, synergy-highlighted horizontal upgrade drafts (**86 unique mods, zero pure stat sticks**), and pentatonic marimba/kalimba Web Audio foley.

## Consolidated Prototypes

| Game | Core Verb | Merged From | Stages | Mods | Standout Mechanics |
|---|---|---|---:|---:|---|
| **VECTOR** | Slingshot Billiards | VECTOR v2 + SLING | 7 + Encore | 24 | Substepped real-time physics, corner void pockets, domino crashes, Pop-Gems, Chime Pegs, Boost Lanes, 5 arena archetypes, orbiting-shield Hexagon Boss |
| **GLIDE** | 6×6 Momentum Slide | GLIDE + SLIDE (+ DRIFT Pop Crystals) | 6 + Encore | 18 | Full-board slides, No-Sink-Trap generator, exact trajectory/deflector preview, 3+ tile slam shoves, friendly fire, Void Pits, Pop Crystals, Wait/Pulse mods, 2×2 Monolith Boss |
| **CASCADE** | Domino-Circuit Relay Web | CASCADE (elevated) | 7 + Encore | 24 | Snapshot-animated ripple chains (`7.38` mod triggers/turn), `SPLITTER`+`DECAY_BURST` 8-way Superburst, Reflector & Linked Seals, directional `GRAVITY_SHIFT`, Trim & Tune bag trimming |
| **LOOP** | Freehand Ink Lasso | LOOP (elevated) | 6 + Encore | 20 | Single-gesture attack/dodge, fixed displacement-vs-intent physics, 3-hop `CHAIN_FUSE`, `FIGURE_EIGHT` & ink toys, Stone Pillars, Chime Pegs, staged turn choreography |

## Unified Visual Language: Tactile Ceramic Ink

All four prototypes share one cohesive visual system with **zero external font or CDN dependencies** (100% identical offline and online):
- Warm paper `#F6F2EA` with subtle inline SVG paper grain over a dotted desk `#E6DFD1`.
- 3D tactile bottom-lip shadows on cards, buttons, and mod chips paired with crisp `#1E242B` `2px` ink outlines and drop shadows on every canvas entity.
- System monospace kickers, seed codes (`#SEED`), tags, and tabular metrics.
- Unified Hub landing view, compact top chrome, persistent `COZY` toggle, clickable **Mod Inspector** sheet, synergy-highlighted **Upgrade Draft** bottom sheets, **Route Choice** cards, **`?` Help & Shape Legend** drawer, and centralized `Hitstop` / `ScreenShake` / `ParticleSystem` (confetti, beams, non-overlapping pills, squash & stretch).

## Run & Build

```bash
npm install
npm run dev          # Hot-reload dev server (opens app.html)
npm run build:pages  # Type-check + bundle self-contained single-file index.html (378 KB / 114 KB gzipped)
```

Deep-link directly into any game or seed:
```text
index.html?game=vector&seed=LAB001
index.html?game=glide
index.html?game=cascade
index.html?game=loop
```

## Run Headless Simulations

Every prototype separates its pure deterministic simulation engine (`src/games/<id>/engine.ts`, zero DOM references) from canvas rendering and input:

```bash
npm run test:sim               # 100 seeds/game + 86 upgrade assertions
npm run test:sim -- --seeds=150
```

Outputs a Markdown summary table and updates `sim-results.json`.

## Project Structure

```text
src/
  core/
    audio.ts          # Unified pentatonic marimba/kalimba synth (localStorage mute)
    canvas.ts         # 390×560 logical CanvasController (ResizeObserver, DPR cap)
    juice.ts          # Hitstop, ScreenShake, ParticleSystem, squash/stretch
    palette.ts        # Tactile Ceramic Ink palette & inked canvas primitives
    prng.ts           # Mulberry32 + FNV-1a PRNG with 6-char shareable seeds
    types.ts          # Shared GamePrototype, HudState, RouteOption, SummaryState
  ui/
    icons.ts          # Unified 24×24 SVG emblems, upgrade glyphs & legend swatches
    shell.ts          # Hub view + LabShell chrome + bottom sheets + debug API
  games/
    vector/           # upgrades.ts, engine.ts, VectorGame.ts, sim.ts
    glide/            # upgrades.ts, engine.ts, GlideGame.ts, sim.ts
    cascade/          # upgrades.ts, engine.ts, CascadeGame.ts, sim.ts
    loop/             # upgrades.ts, engine.ts, LoopGame.ts, sim.ts
  styles.css          # Tactile Ceramic Ink stylesheet
  main.ts             # Registers all 4 games + URL deep-links + __ROGUE_LAB__ API
scripts/
  simulate.ts         # Unified dual-bot Monte Carlo + 86-upgrade verification harness
app.html              # Vite source entry
index.html            # Built self-contained offline & GitHub Pages bundle
sim-results.json      # Latest simulation telemetry
PLAYTEST_REPORT.md    # Consolidation summary & benchmark report
```
