// Headless balance & stability simulator for VECTOR v2.
// Usage: node prototypes/vector/sim.mjs [numSeeds]

import { fileURLToPath } from 'node:url';
import path from 'node:path';
import {
  createRun,
  cloneState,
  fireShot,
  getDraftOptions,
  getRouteOptions,
  pickUpgrade,
  pickRoute,
  getRunSummary,
} from './engine.js';

const MAX_TURNS_PER_RUN = 140;

function seededFloat(stateRef) {
  stateRef.s = (stateRef.s + 0x6d2b79f5) >>> 0;
  let t = Math.imul(stateRef.s ^ (stateRef.s >>> 15), 1 | stateRef.s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function pointToSegDist(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const len2 = vx * vx + vy * vy;
  if (len2 < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / len2));
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
}

function evaluateDanger(state) {
  let danger = 0;
  const px = state.player.x;
  const py = state.player.y;
  for (const e of state.enemies) {
    if (e.hp <= 0 || !e.intent || e.intent.stunned) continue;
    const it = e.intent;
    if (it.type === 'laser') {
      const d = pointToSegDist(px, py, e.x, e.y, it.targetX, it.targetY);
      if (d <= state.player.r + 3) danger += 18;
    } else if (it.type === 'radial' && it.rays) {
      for (const r of it.rays) {
        if (pointToSegDist(px, py, e.x, e.y, r.endX, r.endY) <= state.player.r + 3) {
          danger += 18;
          break;
        }
      }
    } else if (it.type === 'charge' || it.type === 'boss_charge') {
      const d = pointToSegDist(px, py, e.x, e.y, it.targetX, it.targetY);
      if (d <= state.player.r + e.r * 0.72) danger += 16;
    } else if (it.type === 'step') {
      if (Math.hypot(px - it.targetX, py - it.targetY) <= state.player.r + e.r + 16) {
        danger += 14;
      }
    }
  }
  return danger;
}

function scoreDraftOption(opt, ownedIds, modPickCounts) {
  let score = 1;
  if (opt.synergyNote) score += 2.5;
  const topControl = [
    'DOMINO_FUSE',
    'MAGNETIC_REST',
    'REPULSOR_HALO',
    'GHOST_TWIN',
    'SPLITTER_ORBS',
    'SECOND_WIND',
    'PHASE_BANK',
    'BANK_PULSE',
    'CUSHION_GUARD',
    'SPIKE_WALLS',
    'RICOCHET_ECHO',
    'PINATA_SPLIT',
    'SLINGSHOT_TETHER',
    'BOOMERANG_REST',
    'WALL_MAGNET',
    'DRAFTING_WAKE',
  ];
  if (topControl.includes(opt.id)) score += 1.2;
  // Slightly prefer less-tested mods across the sim sweep to validate all 24 mods thoroughly
  const seen = modPickCounts.get(opt.id) || 0;
  score += Math.max(0, 1.8 - seen * 0.04);
  if (ownedIds.length === 0 && ['MAGNETIC_REST', 'GHOST_TWIN', 'SPLITTER_ORBS', 'BANK_PULSE', 'RICOCHET_ECHO'].includes(opt.id)) {
    score += 0.6;
  }
  return score;
}

function chooseSmartShot(state) {
  const candidates = [];
  const alive = state.enemies.filter((e) => e.hp > 0);

  for (const e of alive) {
    const a = Math.atan2(e.y - state.player.y, e.x - state.player.x);
    candidates.push({ angle: a, power: 0.96 });
    candidates.push({ angle: a + 0.08, power: 0.85 });
    candidates.push({ angle: a - 0.08, power: 0.85 });
    if (candidates.length >= 16) break;
  }

  let ringIdx = 0;
  while (candidates.length < 24) {
    const angle = -Math.PI + (ringIdx * (Math.PI * 2)) / Math.max(1, 24 - Math.min(16, alive.length * 3));
    const power = ringIdx % 2 === 0 ? 0.95 : 0.65;
    candidates.push({ angle, power });
    ringIdx++;
  }

  const beforeHp = alive.reduce((s, e) => s + e.hp, 0);
  const beforeCount = alive.length;
  const beforeShieldTotal = state.shields + state.tempShields;

  let best = candidates[0];
  let bestScore = -1e9;

  for (let i = 0; i < Math.min(24, candidates.length); i++) {
    const c = candidates[i];
    const sim = cloneState(state);
    const { events, turnStats } = fireShot(sim, c.angle, c.power);

    let score = 0;
    const afterCount = sim.enemies.filter((e) => e.hp > 0).length;
    const afterHp = sim.enemies.reduce((s, e) => s + Math.max(0, e.hp), 0);
    const hpDealt = beforeHp - afterHp;
    const kills = beforeCount - afterCount;

    if (sim.phase === 'draft' || sim.phase === 'route' || sim.phase === 'victory') {
      score += 1000;
    } else if (sim.phase === 'game_over') {
      score -= 1000;
    }

    score += kills * 120;
    score += hpDealt * 32;

    const voidFalls = events.filter((ev) => ev.type === 'void_fall').length;
    const dominoes = events.filter((ev) => ev.type === 'enemy_collision').length;
    const tempGain = sim.shields + sim.tempShields - beforeShieldTotal;

    score += voidFalls * 65;
    score += dominoes * 26;
    score += turnStats.modTriggers * 7;
    score += (turnStats.chimePings || 0) * 6;
    score += tempGain * 42;

    score -= evaluateDanger(sim) * 0.4;

    if (score > bestScore) {
      bestScore = score;
      best = c;
    }
  }

  return best;
}

function runBot(numSeeds, mode) {
  let wins = 0;
  let totalStages = 0;
  let totalTurns = 0;
  let totalModTriggers = 0;
  let maxChain = 0;
  let crashes = 0;
  let softlocks = 0;
  const winningMods = new Set();
  const modPickCounts = new Map();

  for (let i = 0; i < numSeeds; i++) {
    const seed = `VS${String(i + 1).padStart(4, '0')}`;
    const rng = { s: (i + 1) * 2654435761 };
    try {
      const state = createRun(seed);
      let safetyTurns = 0;

      while (state.phase !== 'victory' && state.phase !== 'game_over') {
        if (++safetyTurns > MAX_TURNS_PER_RUN) {
          softlocks += 1;
          break;
        }

        if (state.phase === 'draft') {
          const opts = getDraftOptions(state);
          if (opts.length === 0) {
            softlocks += 1;
            break;
          }
          if (mode === 'random') {
            const pick = opts[Math.floor(seededFloat(rng) * opts.length)];
            pickUpgrade(state, pick.id);
          } else {
            const sorted = opts
              .slice()
              .sort((a, b) => scoreDraftOption(b, state.ownedMods, modPickCounts) - scoreDraftOption(a, state.ownedMods, modPickCounts));
            const chosen = sorted[0];
            modPickCounts.set(chosen.id, (modPickCounts.get(chosen.id) || 0) + 1);
            pickUpgrade(state, chosen.id);
          }
          continue;
        }

        if (state.phase === 'route') {
          const routes = getRouteOptions(state);
          if (routes.length === 0) {
            softlocks += 1;
            break;
          }
          const chosenRoute = routes[Math.floor(seededFloat(rng) * routes.length)];
          pickRoute(state, chosenRoute.id);
          continue;
        }

        if (mode === 'random') {
          const angle = seededFloat(rng) * Math.PI * 2;
          const power = 0.25 + seededFloat(rng) * 0.75;
          fireShot(state, angle, power);
        } else {
          const shot = chooseSmartShot(state);
          fireShot(state, shot.angle, shot.power);
        }
      }

      const summary = getRunSummary(state);
      if (summary.won) {
        wins += 1;
        for (const id of summary.ownedMods) winningMods.add(id);
      }
      totalStages += Math.min(summary.stage, summary.totalStages);
      totalTurns += summary.turns;
      totalModTriggers += summary.modTriggers;
      if (summary.bestChain > maxChain) maxChain = summary.bestChain;
    } catch {
      crashes += 1;
    }
  }

  const out = {
    winRate: Number((wins / numSeeds).toFixed(4)),
    avgStages: Number((totalStages / numSeeds).toFixed(2)),
    avgTurns: Number((totalTurns / numSeeds).toFixed(2)),
    avgModTriggersPerTurn: totalTurns > 0 ? Number((totalModTriggers / totalTurns).toFixed(2)) : 0,
    maxChain,
    crashes,
    softlocks,
  };
  if (mode === 'smart') {
    out.uniqueWinningMods = winningMods.size;
  }
  return out;
}

export function runSimulation(numSeeds = 300) {
  const n = Math.max(1, Math.floor(Number(numSeeds) || 300));
  return {
    prototype: 'vector',
    seeds: n,
    random: runBot(n, 'random'),
    smart: runBot(n, 'smart'),
  };
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const argSeeds = Number(process.argv[2]);
  const numSeeds = Number.isFinite(argSeeds) && argSeeds > 0 ? argSeeds : 300;
  const result = runSimulation(numSeeds);
  process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
}
