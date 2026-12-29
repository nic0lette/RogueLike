import { createRNG } from '../../core/prng';
import type { RouteOption, UpgradeOffer } from '../../core/types';
import { MAX_DRAG_PX, MAX_SHOT_SECONDS, TOTAL_STAGES, VectorSim } from './engine';
import { VECTOR_UPGRADES, VECTOR_UPGRADE_IDS } from './upgrades';

export interface SimReport {
  game: 'vector';
  seeds: number;
  randomWinRate: number;
  smartWinRate: number;
  skillDelta: number;
  avgTurnsSmart: number;
  avgStageSmart: number;
  modTriggersPerTurn: number;
  maxChain: number;
  uniqueWinningMods: number;
  totalMods: number;
  crashes: number;
  softlocks: number;
  maxShotSeconds: number;
  warnings: string[];
}

export interface UpgradeCheckResult {
  total: number;
  passed: number;
  failures: string[];
}

interface BotRunStats {
  won: boolean;
  stage: number;
  turns: number;
  modTriggers: number;
  bestChain: number;
  winningMods: string[];
  crashed: boolean;
  softlocked: boolean;
  maxShotSeconds: number;
  error?: string;
}

function chooseSmartShot(sim: VectorSim): { dx: number; dy: number; power: number } {
  const enemies = sim.livingEnemies();
  if (enemies.length === 0) return { dx: 0, dy: -MAX_DRAG_PX, power: 0.85 };

  let bestScore = -Infinity;
  let best = { dx: 0, dy: -MAX_DRAG_PX, power: 0.9 };

  const candidates: { angle: number; power: number }[] = [];

  // Direct angles to every living enemy + fan offsets
  for (const e of enemies) {
    const base = Math.atan2(e.y - sim.player.y, e.x - sim.player.x);
    candidates.push(
      { angle: base, power: 0.98 },
      { angle: base - 0.08, power: 0.92 },
      { angle: base + 0.08, power: 0.92 }
    );
  }

  // Aim at Pop-Gems if enemies are nearby
  for (const g of sim.gems) {
    if (!g.alive) continue;
    const base = Math.atan2(g.y - sim.player.y, g.x - sim.player.x);
    candidates.push({ angle: base, power: 0.86 });
  }

  // Sample a couple bank angles
  for (const ang of [-2.45, -2.05, -1.57, -1.09, -0.69]) {
    candidates.push({ angle: ang, power: 0.95 });
  }

  for (const cand of candidates) {
    const dx = Math.cos(cand.angle) * cand.power * MAX_DRAG_PX;
    const dy = Math.sin(cand.angle) * cand.power * MAX_DRAG_PX;
    const preview = sim.previewShot(dx, dy);

    let score = 0;
    if (preview.hitTarget) {
      const target = enemies.find((e) => e.id === preview.hitTarget!.id);
      score += 40;
      if (target && target.kind !== 'boss' && target.hp <= 2) score += 26;
      if (target && target.kind === 'sniper') score += 16;
      if (target && target.kind === 'charger') score += 12;
      if (target && target.kind === 'splitter') score += 10;
      if (target && target.kind === 'boss') score += 18;
      if (preview.bouncePoints.length > 0 && sim.has('PHASE_BANK')) score += 14;
      if (preview.bouncePoints.length > 0 && sim.has('BANK_PULSE')) score += 12;
      if (preview.hitTarget.phaseThrough) score += 12;
    }

    if (preview.knockback) {
      if (preview.knockback.outcome === 'void') score += 62;
      else if (preview.knockback.outcome === 'domino') score += 36;
      else if (preview.knockback.outcome === 'slam') score += 22;
    }

    // Bonus for hitting enemies near rest halo
    if (preview.restRings.length > 0) {
      for (const rr of preview.restRings) {
        const nearCount = enemies.filter((e) => Math.hypot(e.x - rr.x, e.y - rr.y) <= rr.r).length;
        score += nearCount * 6;
      }
    }

    // Reward clean direct power shots
    score += cand.power * 10;

    if (score > bestScore) {
      bestScore = score;
      best = { dx, dy, power: cand.power };
    }
  }

  return best;
}

function runSingleBot(seed: string, mode: 'random' | 'smart', forcedMods?: string[]): BotRunStats {
  const botRng = createRNG(`${seed}:BOT:${mode}`);
  let offeredUpgrades: UpgradeOffer[] = [];
  let offeredRoutes: RouteOption[] = [];
  let won = false;

  const sim = new VectorSim({
    onOfferUpgrades: (choices) => {
      offeredUpgrades = choices;
    },
    onOfferRoutes: (routes) => {
      offeredRoutes = routes;
    },
    onRunEnd: (didWin) => {
      won = didWin;
    },
  });

  try {
    sim.startNewRun(seed, false);
    if (forcedMods && forcedMods.length > 0) {
      for (const id of forcedMods) sim.forceAddUpgrade(id);
    }

    const dt = 1 / 60;
    const maxTicks = 60 * 60 * 8; // 8 simulated minutes cap
    const maxTurns = 110;
    let ticks = 0;

    while (sim.phase !== 'ended' && ticks < maxTicks && sim.turns <= maxTurns) {
      if (sim.phase === 'aim') {
        if (mode === 'smart') {
          const shot = chooseSmartShot(sim);
          sim.launchShot(shot.dx, shot.dy, shot.power);
        } else {
          // Random bot: fires varied directions & powers
          const angle = botRng.float(-Math.PI, Math.PI);
          const power = botRng.float(0.35, 1.0);
          sim.launchShot(Math.cos(angle), Math.sin(angle), power);
        }
      } else if (sim.phase === 'offer_upgrade') {
        let pickId = offeredUpgrades[0]?.id ?? VECTOR_UPGRADE_IDS[0];
        if (mode === 'smart' && offeredUpgrades.length > 0) {
          const syn = offeredUpgrades.find((u) => Boolean(u.synergyNote));
          pickId = (syn ?? offeredUpgrades[0]).id;
        } else if (offeredUpgrades.length > 0) {
          pickId = botRng.pick(offeredUpgrades).id;
        }
        offeredUpgrades = [];
        sim.applyUpgrade(pickId);
      } else if (sim.phase === 'offer_route') {
        let routeId = offeredRoutes[0]?.id ?? 'pinball';
        if (mode === 'smart' && offeredRoutes.length > 0) {
          if (sim.hp <= 2) {
            const heal = offeredRoutes.find((r) => r.id === 'twin_pockets' || r.id === 'chime_gallery');
            routeId = (heal ?? offeredRoutes[0]).id;
          } else {
            const guard = offeredRoutes.find((r) => r.id === 'pinball' || r.id === 'orbital' || r.id === 'twin_pockets');
            routeId = (guard ?? offeredRoutes[0]).id;
          }
        } else if (offeredRoutes.length > 0) {
          routeId = botRng.pick(offeredRoutes).id;
        }
        offeredRoutes = [];
        sim.chooseRoute(routeId);
      } else {
        sim.step(dt);
      }

      if (sim.hasNaN()) {
        return {
          won: false,
          stage: sim.stage,
          turns: sim.turns,
          modTriggers: sim.stats.modTriggers,
          bestChain: sim.stats.bestChain,
          winningMods: [],
          crashed: true,
          softlocked: false,
          maxShotSeconds: sim.maxShotSeconds,
          error: 'NaN detected in physics state',
        };
      }

      ticks++;
    }

    const softlocked = sim.phase !== 'ended' && (ticks >= maxTicks || sim.turns > maxTurns);

    return {
      won,
      stage: won ? TOTAL_STAGES : sim.stage,
      turns: sim.turns,
      modTriggers: sim.stats.modTriggers,
      bestChain: sim.stats.bestChain,
      winningMods: won ? [...sim.upgrades] : [],
      crashed: false,
      softlocked,
      maxShotSeconds: sim.maxShotSeconds,
    };
  } catch (err) {
    return {
      won: false,
      stage: sim.stage,
      turns: sim.turns,
      modTriggers: sim.stats.modTriggers,
      bestChain: sim.stats.bestChain,
      winningMods: [],
      crashed: true,
      softlocked: false,
      maxShotSeconds: sim.maxShotSeconds,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function runVectorSims(seedCount: number): SimReport {
  const seeds = Math.max(1, Math.floor(seedCount));
  let randomWins = 0;
  let smartWins = 0;
  let totalTurnsSmart = 0;
  let totalStageSmart = 0;
  let totalTriggersSmart = 0;
  let maxChain = 0;
  let crashes = 0;
  let softlocks = 0;
  let maxShotSeconds = 0;
  const winModSet = new Set<string>();

  for (let i = 0; i < seeds; i++) {
    const seed = `VSIM${String(i + 1).padStart(3, '0')}`;

    const r = runSingleBot(seed, 'random');
    if (r.won) randomWins++;
    if (r.crashed) crashes++;
    if (r.softlocked) softlocks++;
    if (r.maxShotSeconds > maxShotSeconds) maxShotSeconds = r.maxShotSeconds;

    const s = runSingleBot(seed, 'smart');
    if (s.won) {
      smartWins++;
      s.winningMods.forEach((m) => winModSet.add(m));
    }
    totalTurnsSmart += s.turns;
    totalStageSmart += s.stage;
    totalTriggersSmart += s.modTriggers;
    if (s.bestChain > maxChain) maxChain = s.bestChain;
    if (s.crashed) crashes++;
    if (s.softlocked) softlocks++;
    if (s.maxShotSeconds > maxShotSeconds) maxShotSeconds = s.maxShotSeconds;
  }

  const randomWinRate = Number((randomWins / seeds).toFixed(3));
  const smartWinRate = Number((smartWins / seeds).toFixed(3));
  const skillDelta = Number((smartWinRate - randomWinRate).toFixed(3));
  const avgTurnsSmart = Number((totalTurnsSmart / seeds).toFixed(2));
  const avgStageSmart = Number((totalStageSmart / seeds).toFixed(2));
  const modTriggersPerTurn = Number((totalTriggersSmart / Math.max(1, totalTurnsSmart)).toFixed(2));
  const warnings: string[] = [];

  if (crashes > 0) warnings.push(`${crashes} simulation crash(es) detected`);
  if (softlocks > 0) warnings.push(`${softlocks} softlock(s) detected`);
  if (maxShotSeconds > 5.05) warnings.push(`maxShotSeconds ${maxShotSeconds.toFixed(2)}s exceeded 5.05s cap`);
  if (smartWinRate <= randomWinRate) warnings.push('Smart bot did not outperform random bot');
  if (modTriggersPerTurn < 0.3) warnings.push(`Low mod trigger rate (${modTriggersPerTurn}/turn)`);

  return {
    game: 'vector',
    seeds,
    randomWinRate,
    smartWinRate,
    skillDelta,
    avgTurnsSmart,
    avgStageSmart,
    modTriggersPerTurn,
    maxChain,
    uniqueWinningMods: winModSet.size,
    totalMods: VECTOR_UPGRADES.length,
    crashes,
    softlocks,
    maxShotSeconds: Number(maxShotSeconds.toFixed(3)),
    warnings,
  };
}

export function verifyVectorUpgrades(): UpgradeCheckResult {
  const failures: string[] = [];
  let passed = 0;

  for (let i = 0; i < VECTOR_UPGRADE_IDS.length; i++) {
    const id = VECTOR_UPGRADE_IDS[i];
    const seed = `VMOD${String(i + 1).padStart(2, '0')}`;
    const res = runSingleBot(seed, 'smart', [id]);

    if (res.crashed) {
      failures.push(`${id}: crash (${res.error ?? 'unknown'})`);
    } else if (res.softlocked) {
      failures.push(`${id}: softlock`);
    } else if (res.maxShotSeconds > 5.05) {
      failures.push(`${id}: maxShotSeconds=${res.maxShotSeconds.toFixed(2)}s > 5.05s`);
    } else if (!Number.isFinite(res.turns) || res.turns <= 0) {
      failures.push(`${id}: invalid turn count`);
    } else {
      passed++;
    }
  }

  return {
    total: VECTOR_UPGRADES.length,
    passed,
    failures,
  };
}
