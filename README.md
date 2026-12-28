# Roguelike Prototype Lab (Unthemed, Mobile-First, Zen)

Three short, relaxing, zero-timer mobile-web roguelike prototypes built to explore **core gameplay feel** and **100% horizontal upgrades** (no `+10% damage` / `+2 HP` stat sticks!) before choosing a theme.

Designed specifically for a **5–15 minute workday break** — low mental load, instant visual previews, warm tactile tabletop styling (`#F6F2EA` paper, `#1E242B` ink, terracotta, sage, ochre, cobalt), gentle pentatonic Web Audio chimes, seeded procedural generation, and permadeath.

## Prototypes

| Game | Core Verb | Input | Upgrades | Standout Trait |
|---|---|---|---:|---|
| **VECTOR v2** *(Zen Pick)* | Billiards / Ricochet | Pull-anywhere slingshot + bank/mod preview | 24 | Pure brain-off flow, 5 arena archetypes, Chime Pegs, Boost Lanes, Cozy Mode, Encore endless |
| **CASCADE** | Domino-Circuit Relay Web | Tap tile → preview glowing web → tap to ripple | 24 (10 tiles + 14 relics) | Huge Rube-Goldberg chains (`5.44` mod triggers/turn) at your own pace |
| **SLIDE** | 5×5 Kinetic Push Grid | Tap/swipe highlighted tile + Wait/Pulse | 18 | Friendly-fire shoves with full landing previews across Ice, Springs, and Wrap edges |

## Run Locally

Zero dependencies and no build step required — any static HTTP server works:

```bash
python3 -m http.server 8765
# Open http://localhost:8765/
```

## Run Headless Simulations

Every prototype separates its pure deterministic `engine.js` (zero DOM references) from rendering and input:

```bash
node scripts/run-sims.mjs 300 --vector=500
```

## Build Self-Contained Offline Bundle

```bash
node scripts/bundle-artifact.mjs /path/to/roguelike-lab.html
```

Outputs a single zero-network HTML file containing the Lab hub and all three playable games.

## Project Structure

```text
shared/
  prng.js          # Seeded Mulberry32 PRNG
  audio.js         # Pentatonic marimba/kalimba Web Audio foley
  theme.css        # Warm-paper tactile mobile-first design tokens
  ui.js            # HUD, draft cards, route picker, inspector, run summary, SVG glyphs
prototypes/
  vector/          # Winner v2: 24 mods, 5 archetypes, Cozy Mode, Encore
  cascade/         # Runner-up #2: 10 tiles + 14 relics, preview web, golden best-socket hint
  slide/           # Runner-up #3: 18 mods, 5×5 grid, full shove-destination previews
scripts/
  run-sims.mjs     # Unified Monte Carlo simulation harness
  bundle-artifact.mjs  # Zero-dependency single-file HTML bundler
index.html         # Mobile-first Prototype Lab hub
PLAYTEST_REPORT.md # Simulation progression, critique, v2 upgrades & theme ideas
```
