# Roguelike Lab — Consolidation & Simulation Report

Consolidated 6 overlapping prototypes (plus 1 unmounted prototype `src/games/drift/`) into **4 distinct, polished, zero-timer mobile-web roguelikes** sharing one **TypeScript + Vite** architecture and the **Tactile Ceramic Ink** visual language.

---

## 1. Consolidation Decisions

| Original Prototypes | Outcome | Key Changes |
|---|---|---|
| **VECTOR v2** (`prototypes/vector/`) + **SLING** (`src/games/sling/`) | **→ `VECTOR`** (`src/games/vector/`) | Combined VECTOR v2's corner pockets, domino collisions, Chime Pegs, Boost Lanes, 5 archetypes, Cozy, and Encore with SLING's real-time substepped loop (`SUBSTEPS = 4`), `3.5s` soft brake / `5.0s` shot cap, mass-differentiated `Block`, Pop-Gems, orbiting Boss shields + player-tracking eyes, max-1-shield/turn fairness, Hitstop/squash-stretch, and 6 SLING mod imports (`24` mods total). |
| **GLIDE** (`src/games/slide/`) + **SLIDE** (`prototypes/slide/`) + **DRIFT** pop crystals | **→ `GLIDE`** (`src/games/glide/`) | Kept GLIDE's iconic 6×6 full-board momentum slide, No-Sink-Trap Slide-Graph generator, and 2×2 Monolith Boss; added SLIDE's exact trajectory/outcome previews (`100%` parity), systemic friendly fire, baseline 3+ tile slam shoves, Void Pits, Wait-Pulse mods (`WAIT` → ochre `PULSE`), turn-1 starter mod, Route Picker, Cozy Mode, full-board Overtime escalation (turn 56), and DRIFT's Volatile Pop Crystals (`18` mods total). |
| **CASCADE** (`prototypes/cascade/`) | **→ `CASCADE`** (`src/games/cascade/`) | Ported to TS core and fixed pre-animation state snap (now renders wave-by-wave from `snapshotBefore` with lerped `tileMove` and no 1.2s hard cut), `SPLITTER`+`DECAY_BURST` stacking (8-way 3-dmg Superburst), `ECHO_SEED` false triggers + EoT preview, `NOVA_RING` buff (`dur 4, +1 dmg`), directional `GRAVITY_SHIFT` preview picker, Reflector & Linked Seals, `trim_tune` bag trimming, Cozy, and Encore (`24` mods total). |
| **LOOP** (`src/games/loop/`) | **→ `LOOP`** (`src/games/loop/`) | Fixed critical stale-intent displacement bug (pulls/knockbacks now persist permanently across enemy turns), fixed `RUBBER_BAND` & `CUT_THROUGH` free stroke-cancels, fixed `CHAIN_FUSE` 3-hop cascades, removed double upgrade audio, added `220ms` staged turn beat, near-tip low-ink warning arc, Stone Pillars, Chime Pegs, Cozy, Encore, Route Picker, and 8 new horizontal ink toys (`20` mods total). |
| **DRIFT** (`src/games/drift/`) | **Removed** (Pop Crystal concept moved into `GLIDE`) | Unmounted real-time auto-shooter removed during cleanup to keep the repo focused on the 4 turn-based/physics tabletop roguelikes. |

---

## 2. Final Benchmark (1,200 Total Runs — 150 Seeds × 2 Bots × 4 Games)

Run via `npm run test:sim -- --seeds=150` (telemetry saved to `sim-results.json`):

| Game | Seeds | Random Win | Smart Win | Skill Delta | Avg Turns | Avg Stage | Mod Trig/Turn | Max Chain | Win Mods | Upgrades | Crashes/Soft |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| **VECTOR** | 150 | 2.0% | **80.7%** | +78.7% | 38.8 | 6.96 | 2.56 | **32** | **24/24** | **24/24** | **0/0** |
| **GLIDE** | 150 | 2.0% | **94.0%** | +92.0% | 59.9 | 5.79 | 1.05 | 9 | **18/18** | **18/18** | **0/0** |
| **CASCADE** | 150 | 0.0% | **88.7%** | +88.7% | 25.7 | 6.83 | **7.38** | 11 | **24/24** | **24/24** | **0/0** |
| **LOOP** | 150 | 14.0% | **94.0%** | +80.0% | 33.9 | 5.99 | 1.31 | 19 | **20/20** | **20/20** | **0/0** |

### Verified Invariants
- **86 / 86** horizontal upgrade unit checks pass (`24 VECTOR + 18 GLIDE + 24 CASCADE + 20 LOOP`).
- **86 / 86** unique upgrades appear in winning smart-bot runs.
- **0 crashes, 0 NaN states, 0 softlocks** across all 1,200 runs (including fixing GLIDE's single initial inner-ring stall by escalating Overtime Ring from outer ring at turn 36 to full-board at turn 56).
- **VECTOR**: `maxShotSeconds <= 5.0` (hard cap respected).
- **GLIDE**: `unreachableRooms === 0`, `previewParityErrors === 0` (`100%` exact slide preview parity).
- **CASCADE**: `SPLITTER` + `DECAY_BURST` verified to fire 8-way 3-dmg Superburst; `ECHO_SEED` verified zero false triggers; `NOVA_RING` !== `FREEZE_RING`.
- **LOOP**: `displacementBugFixed === true`, `RUBBER_BAND` & `CUT_THROUGH` free abort verified, `CHAIN_FUSE` 3-hop chain verified.

---

## 3. Unified Visual System & Offline Bundle

- **Tactile Ceramic Ink** (`src/styles.css`, `src/core/palette.ts`, `src/ui/icons.ts`, `src/ui/shell.ts`):
  - Blends warm paper `#F6F2EA` + SVG grain + 3D bottom-lip shadows + monospace tags/seeds + synergy-highlighted drafts + Route Picker + Mod Inspector with crisp `#1E242B` ink-outlined canvas pieces, solid accent icon boxes, bottom-sheet modals, `?` Help & Shape Legend drawer, and centralized `Hitstop` / `ScreenShake` / `ParticleSystem`.
- **Single-File Output (`npm run build:pages`)**:
  - `tsc --noEmit` passes with **0 errors**.
  - Built self-contained `index.html`: **378 KB** (**114 KB gzipped**), zero external fonts or scripts.
