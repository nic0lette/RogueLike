// Deterministic headless simulation harness for SLIDE.
// Run directly: node prototypes/slide/sim.mjs [numSeeds]

import { fileURLToPath } from 'node:url';
import path from 'node:path';
import { createRng } from '../../shared/prng.js';
import {
  createRun,
  cloneState,
  getLegalActions,
  applyAction,
  getDraftOptions,
  pickUpgrade,
  getRouteOptions,
  pickRoute,
  getTelegraphCells,
} from './engine.js';

const MAX_TURNS_PER_RUN = 260;

function totalEnemyHp(state) {
  let sum = 0;
  for (const e of state.enemies) sum += Math.max(0, e.hp);
  return sum;
}

function dangerMapForState(state) {
  const playerDanger = new Set();
  const enemyDanger = new Set();
  for (const e of state.enemies) {
    const cells = getTelegraphCells(state, e);
    for (const c of cells) {
      if (c.kind !== 'danger') continue;
      const key = `${c.x},${c.y}`;
      playerDanger.add(key);
      enemyDanger.add(`${e.id}:${key}`);
    }
  }
  return { playerDanger, enemyDanger };
}

function scoreLookahead(prevState, nextState, action, events) {
  if (nextState.phase === 'gameover') return -10000;
  if (nextState.phase === 'victory') return 10000;
  if (nextState.phase === 'draft' || nextState.phase === 'route') return 4000 - nextState.turn;

  let score = 0;
  const shieldDiff =
    nextState.player.shields - prevState.player.shields +
    (nextState.player.tempShields - prevState.player.tempShields) * 0.7;
  const shieldWeight = prevState.player.shields + prevState.player.tempShields <= 2 ? 280 : 120;
  score += shieldDiff * shieldWeight;

  const hpRemoved = totalEnemyHp(prevState) - totalEnemyHp(nextState);
  score += hpRemoved * 280;

  const kills = nextState.stats.kills - prevState.stats.kills;
  score += kills * 420;

  const voidKills = nextState.stats.voidKills - prevState.stats.voidKills;
  score += voidKills * 110;

  const ffHits = nextState.stats.friendlyFireHits - prevState.stats.friendlyFireHits;
  score += ffHits * 110;

  const modTriggers = events.reduce((acc, ev) => acc + (ev.type === 'modTrigger' ? 1 : 0), 0);
  score += modTriggers * 15;

  const collisions = events.reduce((acc, ev) => acc + (ev.type === 'collision' ? 1 : 0), 0);
  score += collisions * 100;

  // Next-turn telegraph threat evaluation (mild enough that bot still rushes turrets/casters)
  let playerInDanger = 0;
  let enemiesInFriendlyDanger = 0;
  for (const e of nextState.enemies) {
    const cells = getTelegraphCells(nextState, e);
    for (const c of cells) {
      if (c.kind !== 'danger') continue;
      if (c.x === nextState.player.x && c.y === nextState.player.y) {
        playerInDanger++;
      } else {
        const victim = nextState.enemies.find((o) => o.id !== e.id && o.x === c.x && o.y === c.y);
        if (victim) enemiesInFriendlyDanger++;
      }
    }
  }
  const dangerWeight = nextState.player.shields + nextState.player.tempShields <= 2 ? 48 : 18;
  score -= playerInDanger * dangerWeight;
  score += enemiesInFriendlyDanger * 55;

  // Reward slamming setup (standing adjacent to an enemy with a hazard/wall behind it)
  for (const e of nextState.enemies) {
    const adx = e.x - nextState.player.x;
    const ady = e.y - nextState.player.y;
    if (Math.abs(adx) + Math.abs(ady) === 1) {
      const bx = e.x + adx;
      const by = e.y + ady;
      if (bx < 0 || bx >= 5 || by < 0 || by >= 5) score += 62;
      else {
        const bt = nextState.tiles[by * 5 + bx];
        if (bt.base === 'void') score += 98;
        else if (bt.base === 'pillar' || bt.echo > 0 || bt.obelisk > 0) score += 68;
        else if (nextState.enemies.some((o) => o.x === bx && o.y === by)) score += 72;
        else score += 36;
      }
    }
  }

  // Compact BFS distance so smart bot navigates cleanly around pillars/voids instead of stalling
  let minDist = 99;
  const distGrid = new Int8Array(25).fill(-1);
  const startIdx = nextState.player.y * 5 + nextState.player.x;
  const q = [startIdx];
  distGrid[startIdx] = 0;
  for (let head = 0; head < q.length; head++) {
    const idx = q[head];
    const cx = idx % 5;
    const cy = Math.floor(idx / 5);
    const cd = distGrid[idx];
    if (nextState.enemies.some((e) => e.x === cx && e.y === cy)) {
      if (cd < minDist) minDist = cd;
      break;
    }
    const dirs = [
      [0, -1],
      [1, 0],
      [0, 1],
      [-1, 0],
    ];
    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= 5 || ny < 0 || ny >= 5) continue;
      const ni = ny * 5 + nx;
      if (distGrid[ni] !== -1) continue;
      const tile = nextState.tiles[ni];
      const hasEnemy = nextState.enemies.some((e) => e.x === nx && e.y === ny);
      if (!hasEnemy && (tile.base === 'pillar' || tile.base === 'void' || tile.echo > 0 || tile.obelisk > 0)) {
        continue;
      }
      distGrid[ni] = cd + 1;
      q.push(ni);
    }
  }
  if (minDist < 99) {
    score -= Math.abs(minDist - 1) * 95;
  }

  // Prefer decisive shoves and productive waits over idling
  if (action.type === 'shove') score += 85;
  if (action.type === 'vault' || action.type === 'swap') score += 50;
  if (action.type === 'wait' && modTriggers === 0 && hpRemoved === 0) {
    score -= 110;
  }

  return score;
}

function chooseSmartAction(state, rng, seenCounts) {
  const actions = getLegalActions(state);
  if (!actions.length) return null;

  let bestScore = -Infinity;
  let bestActions = [];

  for (const act of actions) {
    const sim = cloneState(state);
    const { state: after, events } = applyAction(sim, act);
    let sc = scoreLookahead(state, after, act, events);
    if (seenCounts) {
      const sig = `${after.stage}|${after.player.x},${after.player.y}|${after.enemies
        .map((e) => `${e.x},${e.y},${e.hp}`)
        .sort()
        .join(';')}`;
      const visits = seenCounts.get(sig) || 0;
      if (visits > 0) sc -= visits * visits * 260;
    }
    if (sc > bestScore + 1e-6) {
      bestScore = sc;
      bestActions = [act];
    } else if (Math.abs(sc - bestScore) <= 1e-6) {
      bestActions.push(act);
    }
  }
  return rng.pick(bestActions) || actions[0];
}

function runBot(botType, numSeeds) {
  let wins = 0;
  let totalStages = 0;
  let totalTurns = 0;
  let totalModTriggersPerTurnSum = 0;
  let maxChain = 0;
  let crashes = 0;
  let softlocks = 0;
  const winningMods = new Set();

  for (let i = 0; i < numSeeds; i++) {
    const seed = `SLD${String(i + 1).padStart(4, '0')}`;
    const rng = createRng(`BOT_${botType}_${seed}`);

    try {
      const state = createRun(seed);
      let steps = 0;
      let turnsPlayed = 0;
      let runModTriggers = 0;
      const seenCounts = new Map();

      while (state.phase !== 'victory' && state.phase !== 'gameover') {
        if (steps++ > MAX_TURNS_PER_RUN * 2) {
          softlocks++;
          break;
        }

        if (state.phase === 'draft') {
          const opts = getDraftOptions(state);
          if (!opts.length) {
            softlocks++;
            break;
          }
          if (botType === 'smart') {
            const syn = opts.find((m) => m.synergyNote);
            const pick = syn && rng.chance(0.75) ? syn : rng.pick(opts);
            pickUpgrade(state, pick.id);
          } else {
            pickUpgrade(state, rng.pick(opts).id);
          }
          continue;
        }

        if (state.phase === 'route') {
          const routes = getRouteOptions(state);
          if (!routes.length) {
            softlocks++;
            break;
          }
          if (botType === 'smart') {
            const needsHeal = state.player.shields < state.player.maxShields;
            const healRoute = routes.find((r) => r.heal > 0);
            pickRoute(state, (needsHeal && healRoute ? healRoute : rng.pick(routes)).id);
          } else {
            pickRoute(state, rng.pick(routes).id);
          }
          continue;
        }

        const legal = getLegalActions(state);
        if (!legal.length) {
          softlocks++;
          break;
        }

        const action = botType === 'smart' ? chooseSmartAction(state, rng, seenCounts) : rng.pick(legal);
        const { events } = applyAction(state, action);
        if (botType === 'smart') {
          const sig = `${state.stage}|${state.player.x},${state.player.y}|${state.enemies
            .map((e) => `${e.x},${e.y},${e.hp}`)
            .sort()
            .join(';')}`;
          seenCounts.set(sig, (seenCounts.get(sig) || 0) + 1);
        }
        turnsPlayed++;
        for (const ev of events) {
          if (ev.type === 'modTrigger') runModTriggers++;
        }
        if (state.stats.bestChain > maxChain) {
          maxChain = state.stats.bestChain;
        }
        if (turnsPlayed >= MAX_TURNS_PER_RUN) {
          softlocks++;
          break;
        }
      }

      if (state.phase === 'victory') {
        wins++;
        for (const modId of state.ownedMods) winningMods.add(modId);
      }
      totalStages += state.stage;
      totalTurns += Math.max(1, turnsPlayed);
      totalModTriggersPerTurnSum += runModTriggers / Math.max(1, turnsPlayed);
    } catch {
      crashes++;
    }
  }

  const out = {
    winRate: Number((wins / numSeeds).toFixed(4)),
    avgStages: Number((totalStages / numSeeds).toFixed(2)),
    avgTurns: Number((totalTurns / numSeeds).toFixed(2)),
    avgModTriggersPerTurn: Number((totalModTriggersPerTurnSum / numSeeds).toFixed(3)),
    maxChain,
    crashes,
    softlocks,
  };
  if (botType === 'smart') {
    out.uniqueWinningMods = winningMods.size;
  }
  return out;
}

export function runSimulation(numSeeds = 300) {
  const n = Math.max(1, Number(numSeeds) || 300);
  return {
    prototype: 'slide',
    seeds: n,
    random: runBot('random', n),
    smart: runBot('smart', n),
  };
}

const isDirectRun =
  process.argv[1] && path.resolve(process.argv[1]) === path.resolve(fileURLToPath(import.meta.url));

if (isDirectRun) {
  const argSeeds = Number(process.argv[2]);
  const seeds = Number.isFinite(argSeeds) && argSeeds > 0 ? Math.floor(argSeeds) : 300;
  process.stdout.write(`${JSON.stringify(runSimulation(seeds), null, 2)}\n`);
}
