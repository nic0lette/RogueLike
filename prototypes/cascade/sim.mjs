// Headless Monte Carlo simulation harness for CASCADE.
// Run directly: node prototypes/cascade/sim.mjs [numSeeds]

import { fileURLToPath } from 'url';
import path from 'path';
import {
  createRun,
  getValidPlacements,
  previewPlacement,
  placeTile,
  useShiftAbility,
  getDraftOptions,
  pickUpgrade,
  hasRelic,
  getBagCounts,
  getCell,
} from './engine.js';

const MAX_TURNS_PER_RUN = 180;

function seededPickIndex(seedInt, salt, len) {
  let h = (seedInt ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h % len;
}

function chooseRandomMove(state, seedInt, step) {
  const moves = getValidPlacements(state);
  if (!moves.length) return null;
  return moves[seededPickIndex(seedInt, step, moves.length)];
}

function scorePlacementForSmart(state, move, preview) {
  if (!preview || !preview.valid) return -1e9;

  let score = 0;

  // Threat damage and kills (weighted heavily by countdown urgency!)
  for (const tp of preview.threatPreview) {
    const cell = getCell(state, tp.col, tp.row);
    const threat = cell && cell.threat;
    const cd = threat ? threat.countdown : 3;
    const urgency = cd <= 1 ? 2.6 : cd === 2 ? 1.55 : 1.0;

    if (tp.killed) {
      score += 130 * urgency + (threat && threat.isBoss ? 80 : 0);
    } else {
      score += tp.totalDmg * 24 * urgency;
      if (tp.delayed) {
        score += cd <= 1 ? 110 : cd === 2 ? 42 : 14;
      }
    }
  }

  // Chain depth & mod synergy
  score += preview.chainCount * 11;
  score += preview.relayNodes.length * 6;
  score += preview.modTriggers.length * 4;
  if (preview.triggersBonus) score += 75;

  // Amp cell value & board positioning (prefer building web near center / threats)
  const targetCell = getCell(state, move.col, move.row);
  if (targetCell && targetCell.amp) score += 16;

  // Encourage laying down a connected web even when direct damage is low
  let adjTiles = 0;
  let adjThreats = 0;
  const dirs = [
    [0, -1], [1, 0], [0, 1], [-1, 0],
    [1, -1], [1, 1], [-1, 1], [-1, -1],
  ];
  for (const [dc, dr] of dirs) {
    const n = getCell(state, move.col + dc, move.row + dr);
    if (!n) continue;
    if (n.kind === 'tile') adjTiles += 1;
    if (n.kind === 'threat') adjThreats += 1;
  }
  score += adjTiles * 5 + adjThreats * 4;

  // Slight preference for placing long-life relay/support tiles early
  const tid = preview.tileId;
  if (tid === 'CONDUIT' || tid === 'PRISM' || tid === 'MIRROR') score += 9;
  if (tid === 'ECHO_SEED') score += 8;

  // Avoid pointlessly overwriting healthy friendly tiles unless it pays off
  if (move.isReplace && targetCell && targetCell.tile) {
    const oldDur = targetCell.tile.durability;
    const oldId = targetCell.tile.id;
    const goodReplace =
      hasRelic(state, 'OVERCLOCK_PUSH') ||
      hasRelic(state, 'DECAY_BURST') ||
      oldId === 'SPLITTER' ||
      preview.totalKills > 0 ||
      preview.chainCount >= 4;
    if (!goodReplace) {
      score -= 10 + oldDur * 9;
    } else if (hasRelic(state, 'OVERCLOCK_PUSH')) {
      score += 14;
    }
  }

  return score;
}

function chooseSmartDraft(state, options) {
  if (!options.length) return null;
  const ownedSet = new Set(state.ownedModIds);
  const bagCounts = getBagCounts(state.bag);
  let best = options[0];
  let bestScore = -1;

  for (const opt of options) {
    let sc = 10;
    // Value strong horizontal relics & board-changing tiles
    if (opt.kind === 'RELIC') sc += 8;
    if (opt.id === 'AMPLIFIER_SEED' || opt.id === 'OVERCLOCK_PUSH' || opt.id === 'DOMINO_SHATTER' || opt.id === 'RESONANCE_RING' || opt.id === 'BATTERY_CARRY' || opt.id === 'SYMMETRY_MIRROR' || opt.id === 'WRAP_EDGES') sc += 14;
    if (opt.id === 'NOVA_RING' || opt.id === 'BEAM_H' || opt.id === 'BEAM_V' || opt.id === 'CONDUIT' || opt.id === 'PRISM' || opt.id === 'MIRROR') sc += 11;
    if (opt.synergies) {
      for (const s of opt.synergies) {
        if (ownedSet.has(s)) sc += 8;
        if (bagCounts[s] > 0) sc += 3;
      }
    }
    if (sc > bestScore) {
      bestScore = sc;
      best = opt;
    }
  }
  return best;
}

function runSingleGame(seed, mode, seedInt) {
  let state = createRun(seed);
  let steps = 0;
  let crashed = false;
  let softlocked = false;

  try {
    while (state.phase === 'play' || state.phase === 'draft') {
      steps += 1;
      if (steps > MAX_TURNS_PER_RUN * 2 || state.stats.totalTurns > MAX_TURNS_PER_RUN) {
        softlocked = true;
        break;
      }

      if (state.phase === 'draft') {
        const opts = getDraftOptions(state);
        if (!opts.length) {
          softlocked = true;
          break;
        }
        const pick =
          mode === 'smart'
            ? chooseSmartDraft(state, opts)
            : opts[seededPickIndex(seedInt, steps + 777, opts.length)];
        const res = pickUpgrade(state, pick.id);
        if (!res.ok) {
          softlocked = true;
          break;
        }
        state = res.state;
        continue;
      }

      if (mode === 'smart' && hasRelic(state, 'GRAVITY_SHIFT') && !state.shiftUsedThisStage) {
        const tileCount = state.cells.filter((c) => c.kind === 'tile').length;
        const urgentThreat = state.cells.some(
          (c) => c.kind === 'threat' && c.threat && c.threat.countdown <= 2
        );
        if (tileCount >= 3 || (tileCount >= 2 && urgentThreat)) {
          const shiftRes = useShiftAbility(state);
          if (shiftRes.ok) {
            state = shiftRes.state;
            continue;
          }
        }
      }

      let chosenMove = null;
      if (mode === 'random') {
        chosenMove = chooseRandomMove(state, seedInt, steps);
      } else {
        const moves = getValidPlacements(state);
        let bestScore = -1e9;
        for (const mv of moves) {
          const prev = previewPlacement(state, mv.handIndex, mv.col, mv.row);
          const sc = scorePlacementForSmart(state, mv, prev);
          if (sc > bestScore) {
            bestScore = sc;
            chosenMove = mv;
          }
        }
      }

      if (!chosenMove) {
        softlocked = true;
        break;
      }

      const res = placeTile(state, chosenMove.handIndex, chosenMove.col, chosenMove.row);
      if (!res.ok) {
        softlocked = true;
        break;
      }
      state = res.state;
    }
  } catch (err) {
    crashed = true;
  }

  return {
    won: state.phase === 'won',
    stage: state.phase === 'won' ? state.totalStages : state.stage,
    turns: state.stats.totalTurns,
    modTriggers: state.stats.totalModTriggers,
    maxChain: state.stats.bestChain,
    ownedModIds: state.ownedModIds.slice(),
    crashed,
    softlocked,
  };
}

function summarize(results, includeUniqueWinningMods = false) {
  const n = results.length || 1;
  const wins = results.filter((r) => r.won).length;
  const totalStages = results.reduce((s, r) => s + r.stage, 0);
  const totalTurns = results.reduce((s, r) => s + r.turns, 0);
  const totalModTriggers = results.reduce((s, r) => s + r.modTriggers, 0);
  const maxChain = results.reduce((m, r) => Math.max(m, r.maxChain), 0);
  const crashes = results.filter((r) => r.crashed).length;
  const softlocks = results.filter((r) => r.softlocked).length;

  const out = {
    winRate: Number((wins / n).toFixed(3)),
    avgStages: Number((totalStages / n).toFixed(2)),
    avgTurns: Number((totalTurns / n).toFixed(1)),
    avgModTriggersPerTurn: Number((totalModTriggers / Math.max(1, totalTurns)).toFixed(2)),
    maxChain,
    crashes,
    softlocks,
  };

  if (includeUniqueWinningMods) {
    const uniq = new Set();
    for (const r of results) {
      if (r.won) {
        for (const id of r.ownedModIds) uniq.add(id);
      }
    }
    out.uniqueWinningMods = uniq.size;
  }
  return out;
}

export function runSimulation(numSeeds = 300) {
  const count = Math.max(1, Number(numSeeds) || 300);
  const randomResults = [];
  const smartResults = [];

  for (let i = 0; i < count; i++) {
    const seed = `CS${String(i + 1).padStart(4, '0')}`;
    randomResults.push(runSingleGame(seed, 'random', i + 1));
    smartResults.push(runSingleGame(seed, 'smart', i + 1));
  }

  return {
    prototype: 'cascade',
    seeds: count,
    random: summarize(randomResults, false),
    smart: summarize(smartResults, true),
  };
}

const isMain =
  process.argv[1] &&
  path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isMain) {
  const arg = Number(process.argv[2]);
  const seeds = Number.isFinite(arg) && arg > 0 ? Math.floor(arg) : 300;
  const report = runSimulation(seeds);
  process.stdout.write(`${JSON.stringify(report)}\n`);
}
