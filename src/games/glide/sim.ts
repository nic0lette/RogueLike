import { createRNG } from '../../core/prng';
import {
  ALL_DIRS,
  checkRoomReachability,
  DIR_VEC,
  generateGlideRoom,
  GlideSim,
  GRID_SIZE,
  inBounds,
  isPassableForPlayer,
  TOTAL_STAGES,
  type Dir,
  type GlidePhase,
  type Pos,
} from './engine';
import { GLIDE_UPGRADES } from './upgrades';

export interface SimReport {
  game: 'glide';
  seeds: number;
  randomWinRate: number;
  smartWinRate: number;
  skillDelta: number;
  avgTurnsSmart: number;
  avgStageSmart: number;
  modTriggersPerTurn: number;
  maxChain: number;
  uniqueWinningMods: number;
  totalMods: 18;
  crashes: number;
  softlocks: number;
  unreachableRooms: number;
  previewParityErrors: number;
  warnings: string[];
}

export interface UpgradeCheckResult {
  total: 18;
  passed: number;
  failures: string[];
}

function samePath(a: Pos[], b: Pos[]): boolean {
  if (a.length !== b.length) return false;
  for (let i = 0; i < a.length; i++) {
    if (a[i].x !== b[i].x || a[i].y !== b[i].y) return false;
  }
  return true;
}

function hasNaNState(sim: GlideSim): boolean {
  if (!Number.isFinite(sim.player.x) || !Number.isFinite(sim.player.y)) return true;
  if (!Number.isFinite(sim.hp) || !Number.isFinite(sim.maxHp)) return true;
  if (!Number.isFinite(sim.turns) || !Number.isFinite(sim.defeatedCount)) return true;
  for (const e of sim.enemies) {
    if (!Number.isFinite(e.x) || !Number.isFinite(e.y) || !Number.isFinite(e.hp)) return true;
  }
  for (const b of sim.bombs) {
    if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.fuse)) return true;
  }
  for (const c of sim.crystals) {
    if (!Number.isFinite(c.x) || !Number.isFinite(c.y)) return true;
  }
  return false;
}

function collectDangerTiles(sim: GlideSim): Set<string> {
  const danger = new Set<string>();
  for (const e of sim.enemies) {
    const it = e.intent;
    if (it.kind === 'fire_laser' || it.kind === 'boss_slam') {
      for (const t of it.tiles) danger.add(`${t.x},${t.y}`);
    } else if (it.kind === 'step' || it.kind === 'leap') {
      danger.add(`${it.to.x},${it.to.y}`);
    }
  }
  return danger;
}

function chooseSmartAction(
  sim: GlideSim,
  recentStates: Map<string, number>,
  prevAction: Dir | 'wait' | null
): Dir | 'wait' {
  const validDirs = sim.getValidDirs();
  const candidates: Array<Dir | 'wait'> = [...validDirs, 'wait'];
  const startHp = sim.hp;
  const startShield = sim.tempShields;
  const startEnemies = sim.enemies.length;
  const startEnemyHp = sim.enemies.reduce((acc, e) => acc + e.hp, 0);
  const dangerNow = collectDangerTiles(sim);

  let bestAction: Dir | 'wait' = validDirs[0] ?? 'wait';
  let bestScore = -Infinity;

  for (const action of candidates) {
    const probe = sim.clone();
    const res = action === 'wait' ? probe.performWait() : probe.applySlide(action);
    if (!res.moved) continue;

    const hpDelta = probe.hp - startHp;
    const shieldDelta = probe.tempShields - startShield;
    const kills = startEnemies - probe.enemies.length;
    const dmgDealt = startEnemyHp - probe.enemies.reduce((acc, e) => acc + e.hp, 0);

    let score = 0;
    if (res.stageCleared) score += 260;
    score += kills * 62;
    score += dmgDealt * 28;
    score += hpDelta * 75;
    score += shieldDelta * 30;
    if (res.hitSlam) score += 14;
    if (res.chainCount >= 2) score += res.chainCount * 8;
    if (probe.phase === 'lost') score -= 400;

    if (action === 'wait') {
      if (sim.hasPulseMod() && dmgDealt > 0) score += 12;
      else score -= prevAction === 'wait' ? 22 : 6;
    }

    const sig = `${probe.player.x},${probe.player.y}|${probe.enemies.map((e) => `${e.id}:${e.x},${e.y}`).join(';')}`;
    const seen = recentStates.get(sig) ?? 0;
    if (dmgDealt === 0 && seen > 0) score -= seen * 32;

    if (dangerNow.has(`${probe.player.x},${probe.player.y}`)) score -= 8;

    // Slight attraction toward enemies / crystal setups
    if (probe.enemies.length > 0) {
      let minBfs = 99;
      let aligned = false;
      const targets = new Set<string>();
      for (const e of probe.enemies) {
        if (e.x === probe.player.x || e.y === probe.player.y) aligned = true;
        targets.add(`${e.x},${e.y}`);
        if (e.size === 2) {
          targets.add(`${e.x + 1},${e.y}`);
          targets.add(`${e.x},${e.y + 1}`);
          targets.add(`${e.x + 1},${e.y + 1}`);
        }
      }
      const q: Array<{ x: number; y: number; d: number }> = [{ x: probe.player.x, y: probe.player.y, d: 0 }];
      const vis = new Set<string>([`${probe.player.x},${probe.player.y}`]);
      while (q.length > 0) {
        const cur = q.shift()!;
        if (targets.has(`${cur.x},${cur.y}`)) {
          minBfs = cur.d;
          break;
        }
        for (const d of ALL_DIRS) {
          const nx = cur.x + DIR_VEC[d].x;
          const ny = cur.y + DIR_VEC[d].y;
          if (!inBounds(nx, ny) || !isPassableForPlayer(probe.tiles[ny][nx])) continue;
          const k = `${nx},${ny}`;
          if (vis.has(k)) continue;
          vis.add(k);
          q.push({ x: nx, y: ny, d: cur.d + 1 });
        }
      }
      if (aligned) score += 6;
      score += Math.max(0, 12 - minBfs) * 1.5;
    }

    // 2-ply lookahead when no immediate damage
    if (dmgDealt === 0 && probe.phase === 'playing') {
      let best2 = -Infinity;
      const nHp = probe.hp;
      const nEnemies = probe.enemies.length;
      const nEHp = probe.enemies.reduce((acc, e) => acc + e.hp, 0);
      for (const f of [...probe.getValidDirs(), 'wait'] as Array<Dir | 'wait'>) {
        const p2 = probe.clone();
        const r2 = f === 'wait' ? p2.performWait() : p2.applySlide(f);
        if (!r2.moved) continue;
        let s2 = (nEnemies - p2.enemies.length) * 60 + (nEHp - p2.enemies.reduce((a, e) => a + e.hp, 0)) * 28 + (p2.hp - nHp) * 75;
        if (r2.stageCleared) s2 += 260;
        if (p2.phase === 'lost') s2 -= 400;
        if (s2 > best2) best2 = s2;
      }
      if (best2 > -Infinity) score += 0.45 * best2;
    }

    // Mild deterministic tie-break
    score += sim.rng.float(0, 0.5);

    if (score > bestScore) {
      bestScore = score;
      bestAction = action;
    }
  }

  return bestAction;
}

interface SingleRunOutcome {
  won: boolean;
  turns: number;
  stageReached: number;
  modTriggers: number;
  maxChain: number;
  winningMods: string[];
  crashed: boolean;
  softlocked: boolean;
  unreachableRooms: number;
  previewParityErrors: number;
}

function runSingleBot(seed: string, mode: 'random' | 'smart', checkParity: boolean): SingleRunOutcome {
  let unreachableRooms = 0;
  let previewParityErrors = 0;
  let softlocked = false;
  try {
    const sim = new GlideSim(createRNG(seed));
    sim.startNewRun(seed, false);
    const botRng = createRNG(`${seed}_BOT`);

    const recentStates = new Map<string, number>();
    let prevAction: Dir | 'wait' | null = null;
    let stageTurnsGuard = 0;

    while (sim.phase === 'playing' && sim.turns < 260) {
      const validDirs = sim.getValidDirs();
      let action: Dir | 'wait';
      if (mode === 'random') {
        if (validDirs.length === 0 || botRng.chance(0.18)) action = 'wait';
        else action = botRng.pick(validDirs);
      } else {
        action = chooseSmartAction(sim, recentStates, prevAction);
      }

      let turnPhase: GlidePhase = sim.phase;
      if (action !== 'wait' && checkParity) {
        const pv = sim.previewSlide(action);
        const res = sim.applySlide(action);
        turnPhase = res.phase;
        if (pv.moved !== res.moved) previewParityErrors++;
        else if (pv.moved) {
          if (sim.player.x !== pv.stopPos.x || sim.player.y !== pv.stopPos.y) previewParityErrors++;
          if (!samePath(pv.path, res.playerPath)) previewParityErrors++;
          if (!samePath(pv.echoPath, res.echoPath)) previewParityErrors++;
          if (pv.isSlam !== res.hitSlam) previewParityErrors++;
        }
        prevAction = action;
        if (res.stageCleared) {
          recentStates.clear();
          prevAction = null;
          stageTurnsGuard = 0;
        }
      } else {
        const res = action === 'wait' ? sim.performWait() : sim.applySlide(action);
        turnPhase = res.phase;
        prevAction = action;
        if (res.stageCleared) {
          recentStates.clear();
          prevAction = null;
          stageTurnsGuard = 0;
        }
      }

      if (hasNaNState(sim)) {
        return {
          won: false,
          turns: sim.turns,
          stageReached: sim.stagesCleared,
          modTriggers: sim.modTriggersTotal,
          maxChain: sim.maxChain,
          winningMods: [],
          crashed: true,
          softlocked: false,
          unreachableRooms: sim.unreachableRooms,
          previewParityErrors,
        };
      }

      stageTurnsGuard++;
      const sig = `${sim.player.x},${sim.player.y}|${sim.enemies.map((e) => `${e.id}:${e.x},${e.y}`).join(';')}`;
      recentStates.set(sig, (recentStates.get(sig) ?? 0) + 1);

      if (stageTurnsGuard > 110) {
        softlocked = true;
        break;
      }

      if (turnPhase === 'upgrade') {
        const offers = sim.getDraftOffers(3);
        const pick = mode === 'smart'
          ? offers.find((o) => Boolean(o.synergyNote)) ?? offers[0]
          : botRng.pick(offers);
        const afterUpg = sim.applyUpgradeChoice(pick ? pick.id : GLIDE_UPGRADES[0].id);
        if (afterUpg.nextPhase === 'route') {
          const routes = sim.getRouteOptions();
          const chosenRoute = mode === 'smart'
            ? (sim.hp <= 3
                ? routes.find((r) => r.rewardLabel.includes('Heart')) ?? routes[0]
                : routes.find((r) => r.rewardLabel.includes('Shield')) ?? routes[0])
            : botRng.pick(routes);
          sim.chooseRoute(chosenRoute.id);
        }
        recentStates.clear();
        prevAction = null;
        stageTurnsGuard = 0;
      }
    }

    unreachableRooms += sim.unreachableRooms;
    return {
      won: sim.phase === 'won',
      turns: sim.turns,
      stageReached: Math.min(TOTAL_STAGES, sim.stagesCleared + (sim.phase === 'won' ? 0 : 0)),
      modTriggers: sim.modTriggersTotal,
      maxChain: sim.maxChain,
      winningMods: sim.phase === 'won' ? Array.from(sim.upgrades) : [],
      crashed: false,
      softlocked,
      unreachableRooms,
      previewParityErrors,
    };
  } catch {
    return {
      won: false,
      turns: 0,
      stageReached: 0,
      modTriggers: 0,
      maxChain: 0,
      winningMods: [],
      crashed: true,
      softlocked: false,
      unreachableRooms,
      previewParityErrors,
    };
  }
}

export function runGlideSims(seedCount: number): SimReport {
  const n = Math.max(1, Math.floor(seedCount));
  const randomOutcomes: SingleRunOutcome[] = [];
  const smartOutcomes: SingleRunOutcome[] = [];
  const winningMods = new Set<string>();

  for (let i = 0; i < n; i++) {
    const seed = `GLD${String(i + 1).padStart(3, '0')}`;
    randomOutcomes.push(runSingleBot(seed, 'random', false));
    const smart = runSingleBot(seed, 'smart', true);
    smartOutcomes.push(smart);
    for (const m of smart.winningMods) winningMods.add(m);
  }

  const randomWinRate = randomOutcomes.filter((o) => o.won).length / n;
  const smartWinRate = smartOutcomes.filter((o) => o.won).length / n;
  const totalSmartTurns = smartOutcomes.reduce((a, o) => a + o.turns, 0);
  const totalSmartTriggers = smartOutcomes.reduce((a, o) => a + o.modTriggers, 0);
  const avgTurnsSmart = totalSmartTurns / n;
  const avgStageSmart = smartOutcomes.reduce((a, o) => a + o.stageReached, 0) / n;
  const modTriggersPerTurn = totalSmartTurns > 0 ? totalSmartTriggers / totalSmartTurns : 0;
  const maxChain = Math.max(0, ...smartOutcomes.map((o) => o.maxChain));
  const crashes = randomOutcomes.filter((o) => o.crashed).length + smartOutcomes.filter((o) => o.crashed).length;
  const softlocks = smartOutcomes.filter((o) => o.softlocked).length;
  const unreachableRooms =
    randomOutcomes.reduce((a, o) => a + o.unreachableRooms, 0) +
    smartOutcomes.reduce((a, o) => a + o.unreachableRooms, 0);
  const previewParityErrors = smartOutcomes.reduce((a, o) => a + o.previewParityErrors, 0);

  const warnings: string[] = [];
  if (smartWinRate - randomWinRate < 0.15) {
    warnings.push(`Low skill delta: ${((smartWinRate - randomWinRate) * 100).toFixed(1)}%`);
  }
  if (unreachableRooms > 0) warnings.push(`${unreachableRooms} unreachable rooms generated`);
  if (previewParityErrors > 0) warnings.push(`${previewParityErrors} preview/apply parity mismatches`);
  if (crashes > 0) warnings.push(`${crashes} runtime crashes`);
  if (softlocks > 0) warnings.push(`${softlocks} smart-bot softlocks`);

  return {
    game: 'glide',
    seeds: n,
    randomWinRate,
    smartWinRate,
    skillDelta: smartWinRate - randomWinRate,
    avgTurnsSmart,
    avgStageSmart,
    modTriggersPerTurn,
    maxChain,
    uniqueWinningMods: winningMods.size,
    totalMods: 18,
    crashes,
    softlocks,
    unreachableRooms,
    previewParityErrors,
    warnings,
  };
}

export function verifyGlideUpgrades(): UpgradeCheckResult {
  const failures: string[] = [];
  let passed = 0;

  // 1. Validate room reachability across all 4 routes x 6 stages
  const routes = ['bumper_lab', 'void_rim', 'crystal_vault', 'pillar_maze'];
  for (let s = 0; s < 12; s++) {
    const rng = createRNG(`REACH${s}`);
    const route = routes[s % routes.length];
    for (let stage = 0; stage < TOTAL_STAGES; stage++) {
      const { room } = generateGlideRoom(stage, rng, route);
      const check = checkRoomReachability(room);
      if (!check.reachable) {
        failures.push(`Unreachable room: seed=REACH${s} route=${route} stage=${stage + 1}`);
      }
      if (room.tiles.length !== GRID_SIZE || room.tiles.some((r) => r.length !== GRID_SIZE)) {
        failures.push(`Invalid grid size: stage=${stage + 1}`);
      }
    }
  }

  // 2. Test all 18 mods individually + preview-vs-apply parity
  for (const mod of GLIDE_UPGRADES) {
    let modOk = true;
    try {
      for (let trial = 0; trial < 3; trial++) {
        const seed = `MOD_${mod.id}_${trial}`;
        const sim = new GlideSim(createRNG(seed));
        sim.startNewRun(seed, true, [mod.id]);
        if (!sim.hasUpgrade(mod.id)) {
          modOk = false;
          failures.push(`${mod.id}: failed to register upgrade`);
          break;
        }
        // Step through several slides + wait/pulse actions checking preview parity
        for (let step = 0; step < 8 && sim.phase === 'playing'; step++) {
          if (step === 3) {
            sim.performWait();
          } else {
            const dirs = sim.getValidDirs();
            if (dirs.length === 0) {
              sim.performWait();
              continue;
            }
            const d = dirs[step % dirs.length];
            const pv = sim.previewSlide(d);
            const res = sim.applySlide(d);
            if (
              pv.moved !== res.moved ||
              sim.player.x !== pv.stopPos.x ||
              sim.player.y !== pv.stopPos.y ||
              !samePath(pv.path, res.playerPath) ||
              !samePath(pv.echoPath, res.echoPath) ||
              pv.isSlam !== res.hitSlam
            ) {
              modOk = false;
              failures.push(`${mod.id}: preview parity mismatch on ${seed} step ${step} dir=${d}`);
              break;
            }
          }
          if (hasNaNState(sim)) {
            modOk = false;
            failures.push(`${mod.id}: NaN state on ${seed} step ${step}`);
            break;
          }
        }
        if (!modOk) break;
      }
    } catch (err) {
      modOk = false;
      failures.push(`${mod.id}: threw ${err instanceof Error ? err.message : String(err)}`);
    }
    if (modOk) passed++;
  }

  return {
    total: 18,
    passed,
    failures,
  };
}
