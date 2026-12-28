# Roguelike Prototype Lab (Unthemed, Mobile-First, Zen)

Six short, relaxing, zero-timer mobile-web roguelike prototypes built to explore **core gameplay feel** and **100% horizontal upgrades** (no `+10% damage` / `+2 HP` stat sticks!) before choosing a theme.

Designed specifically for a **5–15 minute workday break** — low mental load, instant visual previews, warm tactile tabletop styling, gentle pentatonic Web Audio chimes, seeded procedural generation, and permadeath.

## Prototypes

| Game | Core Verb | Input | Upgrades | Standout Trait |
|---|---|---|---:|---|
| **VECTOR v2** *(Zen Pick)* | Billiards / Ricochet | Pull-anywhere slingshot + bank/mod preview | 24 | Pure brain-off flow, 5 arena archetypes, Chime Pegs, Boost Lanes, Cozy Mode, Encore endless |
| **CASCADE** | Domino-Circuit Relay Web | Tap tile → preview glowing web → tap to ripple | 24 (10 tiles + 14 relics) | Huge Rube-Goldberg chains (`5.44` mod triggers/turn) at your own pace |
| **SLIDE** | 5×5 Kinetic Push Grid | Tap/swipe highlighted tile + Wait/Pulse | 18 | Friendly-fire shoves with full landing previews across Ice, Springs, and Wrap edges |
| **SLING** | Slingshot Billiards | Drag anywhere + 1st-bounce reflection preview | 12 | 6 compact bumper rooms, pop-gems, Hexagon Boss, 5.0s shot cap |
| **LOOP** | Freehand Ink Lasso | Circle foes to squish, or empty space to hop | 12 | One-gesture attack + dodge, multi-catch crush bonuses, auto-close mobile arcs |
| **GLIDE** *(renamed from SLIDE)* | 6×6 Momentum Grid | 4-way swipe + tap center `•` / self / Space to wait | 12 | Full-board slides, 3+ tile momentum slams, interior Stop Pads, No-Sink-Trap generator, Monolith Boss |

## Run Locally

The GitHub Pages hub and all 6 prototypes work directly from any static HTTP server:

```bash
python3 -m http.server 8765
# Open http://localhost:8765/
```

To develop or rebuild the TypeScript trio (`SLING`, `LOOP`, `GLIDE`) into `prototypes/lab/index.html`:

```bash
npm install
npm run dev          # Opens lab-app.html with hot reload
npm run build:pages  # Rebuilds self-contained prototypes/lab/index.html
```

## Run Headless Simulations

Every prototype separates its pure deterministic simulation engine (zero DOM references) from rendering and input:

```bash
node scripts/run-sims.mjs 300 --vector=500   # VECTOR v2, SLIDE, CASCADE
npm run test:sim                             # SLING, LOOP, GLIDE (150 runs + 36 upgrade checks)
```

## Build Self-Contained Offline Bundle

```bash
node scripts/bundle-artifact.mjs /path/to/roguelike-lab.html
```

## Project Structure

```text
shared/              # Warm-paper design tokens, PRNG, audio & HUD for VECTOR / SLIDE / CASCADE
prototypes/
  vector/            # VECTOR v2: 24 mods, 5 archetypes, Cozy Mode, Encore
  cascade/           # CASCADE: 10 tiles + 14 relics, preview web
  slide/             # SLIDE: 18 mods, 5×5 push grid
  lab/               # Built single-file bundle hosting SLING, LOOP, and GLIDE (?game=sling|loop|glide)
src/                 # TypeScript source for SLING, LOOP, and GLIDE (plus unused drift/ reference)
scripts/
  run-sims.mjs       # Monte Carlo harness for VECTOR / SLIDE / CASCADE
  simulate.ts        # Monte Carlo + upgrade-coverage harness for SLING / LOOP / GLIDE
  bundle-artifact.mjs
index.html           # 6-prototype GitHub Pages hub
lab-app.html         # Vite HTML entry for SLING / LOOP / GLIDE
PLAYTEST_REPORT.md   # Simulation notes & theme ideas for VECTOR / CASCADE / SLIDE
```
