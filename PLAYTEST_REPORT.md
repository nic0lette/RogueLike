# Roguelike Prototype Lab — Playtest & Experiment Report

**Goal:** Find genuinely fun, **chill, relaxing, low-mental-load ("zen") 5–15 minute workday-break roguelikes** — mobile-web first, unthemed abstract aesthetic, seeded procgen, permadeath, and **100% horizontal upgrades** (no `+10% dmg` / `+2 HP` stat sticks).

---

## 1. What We Built & Tested

Three distinct core loops sharing a warm-paper tabletop design system (`shared/theme.css`), Mulberry32 PRNG (`shared/prng.js`), pentatonic marimba/kalimba Web Audio foley (`shared/audio.js`), and shared HUD/Draft/Summary components (`shared/ui.js`):

1. **VECTOR (Slingshot Ricochet Roguelike)** — Pull anywhere to aim bank shots, bounce off walls/pegs, trigger physics toys, knock pieces into void pockets.
2. **CASCADE (Spatial Domino-Circuit Relay)** — Draft geometric tiles & relics, preview glowing pulse webs, tap to ripple ascending pentatonic chains.
3. **SLIDE (5×5 Kinetic Push Grid)** — Tap/swipe to shove enemies into walls, void pits, ice wakes, spring pads, and each other's telegraphed attacks.

---

## 2. Simulation Progression (Baseline → Zen-Tuned → Final v2)

### Initial Baseline (80 seeds, pre-zen pivot)

| Prototype | Random Win | Smart Win | Avg Turns (Smart) | Avg Stage (Smart) | Mod Trig/Turn | Max Chain | Crashes/Softlocks |
|---|---:|---:|---:|---:|---:|---:|---:|
| **VECTOR** | 6.3% | 100.0% | 23.2 | 7.00 | 2.63 | 20 | 4 |
| **SLIDE** | 0.0% | 10.0% | 152.2 | 4.59 | 0.28 | 11 | 45 |
| **CASCADE** | 0.0% | 37.5% | 21.3 | 5.40 | 4.38 | 9 | 0 |

### Final Benchmark (2,200 total runs: 500 Vector / 300 Slide / 300 Cascade × 2 bots)

| Prototype | Seeds | Random Win (Avg Stage) | Smart Win | Skill Delta | Avg Turns (Smart) | Mod Trig/Turn | Max Chain | Unique Win Mods | Crashes/Softlocks |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **VECTOR v2** | 500 | **32.6%** (`4.73`) | **100.0%** | +67.4% | **18.3** | **4.00** | **39** | **24/24** | **0** |
| **SLIDE** | 300 | 0.0% (`2.10`) | 85.7% | +85.7% | 46.8 | 1.08 | 8 | **18/18** | **0** |
| **CASCADE** | 300 | 0.0% (`2.34`) | 89.7% | +89.7% | 27.8 | **5.44** | 12 | **24/24** | **0** |

*Every single upgrade across all three games (`66/66` unique horizontal mods) contributed to winning runs with zero crashes and zero softlocks.*

---

## 3. Game Design Critic Scorecard (1–10, Workday-Break Zen Lens)

| Criterion | **VECTOR** | **CASCADE** | **SLIDE** |
|---|---:|---:|---:|
| Zen / Low-Mental-Load | **9.5** | 8.0 | 5.5 |
| One-Thumb Mobile Ergonomics | **9.5** | 8.5 | 8.0 |
| Horizontal Upgrade Toy-Factor | 8.5 | **9.5** | 7.5 |
| Replayability & 5–15 Min Pacing | 7.5 → **9.0 (v2)** | 8.5 | 6.0 |
| Theme Adaptability | **10.0** | 8.5 | 8.0 |
| **Overall Fit** | **#1 — 9.0** | **#2 — 8.6** | **#3 — 7.0** |

### Why **VECTOR** Won
- **2-second pick-up, zero rules text required** during play — pull anywhere, watch the live dotted bank preview, release, hear the pentatonic clink symphony.
- **Even absent-minded play feels great:** after v2, even a completely random bot cruises to **Stage 4.73** on average and wins **32.6%** of runs with chains up to `33` (`39` smart!).
- **Lowest cognitive load of the three:** CASCADE asks you to scan board countdowns & durability dots; SLIDE asks you to track enemy counter-moves & grid lanes.

---

## 4. What Changed in VECTOR v2 ("Zen Toy-Box")

1. **Horizontal Mods `18 → 24`:** Added `RICOCHET_ECHO`, `PINATA_SPLIT`, `SLINGSHOT_TETHER`, `BOOMERANG_REST`, `WALL_MAGNET`, and `DRAFTING_WAKE` — all zero stat sticks, driving `avgModTriggersPerTurn` from `2.63 → 4.00` and `maxChain` from `20 → 39`.
2. **5 Arena Archetypes + Cozy Route Picker:** `Bumper Pinball`, `Twin Pockets`, `Bank Alley`, `Orbital Ring`, and `Chime Gallery` chosen between stages.
3. **Interactive Arena Toys:** Pass-through **Chime Pegs** (pentatonic bells + gentle speed refresh), directional **Boost Lanes**, and optional **Bonus Toy Pedestals** (`+1` temp Guard).
4. **Full Toy-Effect Aim Preview:** Ghost rest ring (`MAGNETIC_REST`/`REPULSOR_HALO`), ghost bounce bumper (`BUMPER_WAKE`), bounce pulse ticks (`BANK_PULSE`), and static trail shimmer (`STATIC_TRAIL`).
5. **Cozy Mode & Encore (Endless):** Optional no-fail **Cozy** toggle in the status strip (persisted in `localStorage`) + **`Encore →`** after Stage 7 Victory + one-tap **Copy Seed** on run summary.

### Runner-Up Polish Fixes Applied
- **CASCADE:** Deduplicated preview `SHATTER!` badges (`×N • K KO` on placed tile, golden `SHATTER!` kept on target Threat), replaced gold `×N` hand hints with distinct cobalt `C{n}` pills, suppressed overlapping `-${dmg}` floats on kills, softened countdown breathing rings, and added a gentle golden "Best glow" socket hint.
- **SLIDE:** Added pure `previewShovePath` + full visual landing previews across Ice, Springs, Corner Wrap, Void Pits (`KO`), and slams (`SLAM`) (177/177 parity checks vs `applyAction`), switched HUD Restart to roll a fresh seed, and added a gentle turn-36 overtime ring that eliminated all stall softlocks (verified `0/1000`).
- **Shared / Hub:** Fixed `.hud-metric-pill` wrapping (`BEST ×N` stays on 1 line at `390×844`), fixed SLIDE card copy (`8 Rooms → 6 Stages`), and added inline SVG favicons to every page.

---

## 5. Browser Verification Findings

Verified cleanly with **zero console errors** and **zero horizontal/vertical clipping**:
- Live Lab server (`390×844` mobile portrait): Hub, VECTOR v2 (`COZY` toggle, aim preview, Chime Pegs, Boost Lane, Mod Draft, Route Choice), CASCADE (`C{n}` pills, `1 KO` summary, single-line `BEST ×2`), SLIDE (live shove `KO` preview, fresh-seed restart).
- Self-contained offline bundle (`roguelike-lab.html`, `616 KB`, `1280×800` desktop): Zero external URLs, zero console errors, all 3 games load smoothly inside the centered phone frame and return cleanly to the Lab hub.

---

## 6. Theme Ideas Each Prototype Naturally Unlocks

Since all three are 100% unthemed right now, pick the theme that matches whichever loop felt best during your workday break:

### **VECTOR** *(10/10 adaptability)*
1. **Zen Garden / River Stones** — smooth pebbles clacking across raked sand, bamboo chime pegs, mossy koi pockets.
2. **Wooden Tabletop Crokinole** — warm varnished wood discs, brass pegs, gentle acoustic marimba clicks.
3. **Celadon Teahouse / Ceramic Bowls** — glazed porcelain tokens gliding on linen, porcelain clinks.
4. **Constellation Chimes** — drifting brass stars pinging harmonic bells across a warm star-chart parchment.
5. **Clockwork Music Box / Terrarium Pinball** — miniature marbles waking moss springs and brass chimes.

### **CASCADE** *(9.5/10 synergy ceiling)*
1. **Stained-Glass Lantern Courtyard** — lighting geometric tiles sends warm ripples across neighboring lanterns.
2. **Botanical Conservatory** — placing seed tiles blooms adjacent flower circuits before dusk.
3. **Soundboard / Step Sequencer** — each relay tile plays a voice in a cozy ambient loop.
4. **Kintsugi Ceramic Mosaic** — golden seams connect cracked pottery tiles into glowing patterns.

### **SLIDE** *(8/10 adaptability)*
1. **Curl & Sweep / Ice Pond** — sliding stones across a frozen garden pond between lantern pillars.
2. **Miniature Sumo / Paper Automata** — folding-paper robots bumping each other off a tabletop ring.
3. **Harbor Tugboats** — gentle wooden boats nudging barges across locks and whirlpools.
4. **Magnet Workshop** — repulsing brass pucks across copper coils and bumper blocks.
