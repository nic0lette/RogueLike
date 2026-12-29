import { createRNG } from '../../core/prng';
import type { RouteOption, UpgradeOffer } from '../../core/types';
import { ARENA, MAX_DRAG_PX, TOTAL_STAGES, VectorSim, type VectorPhase } from './engine';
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
  modTriggerCounts: Record<string, number>;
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

  // Direct angles to every living enemy + slight side offsets for pocket/domino nudges
  for (const e of enemies) {
    const base = Math.atan2(e.y - sim.player.y, e.x - sim.player.x);
    candidates.push(
      { angle: base, power: 0.98 },
      { angle: base - 0.08, power: 0.92 },
      { angle: base + 0.08, power: 0.92 }
    );
  }

  // Aim at Pop-Gems
  for (const g of sim.gems) {
    if (!g.alive) continue;
    const base = Math.atan2(g.y - sim.player.y, g.x - sim.player.x);
    candidates.push({ angle: base, power: 0.88 });
  }
  if (sim.tempShields < 2) {
    for (const ped of sim.pedestals) {
      if (ped.collected) continue;
      const base = Math.atan2(ped.y - sim.player.y, ped.x - sim.player.x);
      candidates.push({ angle: base, power: 0.72 });
    }
  }

  // Focused bank-shot angle sweep
  for (const ang of [-2.55, -2.1, -1.57, -1.04, -0.59]) {
    candidates.push({ angle: ang, power: 0.95 });
  }

  // When Solar Nova is active, also sample lower-power shots toward cover behind pillars/blocks
  const novaActive = enemies.some((e) => e.intent?.type === 'solar_nova');
  if (novaActive) {
    const boss = enemies.find((e) => e.kind === 'boss');
    if (boss) {
      for (const b of sim.getBossCoverBlockers()) {
        const dx = b.x - boss.x;
        const dy = b.y - boss.y;
        const d = Math.hypot(dx, dy);
        if (d < 10) continue;
        const coverX = b.x + (dx / d) * (b.r + 36);
        const coverY = b.y + (dy / d) * (b.r + 36);
        const ca = Math.atan2(coverY - sim.player.y, coverX - sim.player.x);
        const cd = Math.hypot(coverX - sim.player.x, coverY - sim.player.y);
        candidates.push({ angle: ca, power: Math.min(0.85, Math.max(0.28, cd / 260)) });
      }
    }
  }

  for (const cand of candidates) {
    const dx = Math.cos(cand.angle) * cand.power * MAX_DRAG_PX;
    const dy = Math.sin(cand.angle) * cand.power * MAX_DRAG_PX;
    const preview = sim.previewShot(dx, dy);

    let score = 0;
    if (preview.hitTarget) {
      const target = enemies.find((e) => e.id === preview.hitTarget!.id);
      score += 40;
      if (preview.hitTarget.isLethal) score += 45;
      else if (target && target.kind !== 'boss' && target.hp <= 2) score += 22;
      if (preview.hitTarget.isBankShot) score += 16;
      if (target && target.kind === 'sniper') score += 18;
      if (target && target.kind === 'charger') score += 12;
      if (target && target.kind === 'splitter') score += 10;
      if (target && target.kind === 'boss') score += 18;
      if (preview.bouncePoints.length > 0 && sim.has('PHASE_BANK')) score += 14;
      if (preview.bouncePoints.length > 0 && sim.has('BANK_PULSE')) score += 12;
      if (preview.hitTarget.phaseThrough) score += 12;
    }

    if (preview.knockback) {
      if (preview.knockback.outcome === 'void') score += 68;
      else if (preview.knockback.outcome === 'gem') score += 34;
      else if (preview.knockback.outcome === 'domino') score += 38;
      else if (preview.knockback.outcome === 'slam') score += 24;
    }

    if (preview.gemHits.length > 0) {
      score += preview.gemHits.length * 24;
    }

    if (preview.pedestalHit && sim.tempShields < 2) {
      score += 18;
    }

    // Bonus for hitting enemies near rest halo
    if (preview.restRings.length > 0) {
      for (const rr of preview.restRings) {
        const nearCount = enemies.filter((e) => Math.hypot(e.x - rr.x, e.y - rr.y) <= rr.r).length;
        score += nearCount * 6;
      }
    }

    // Respect enemy threat zones and reward tucking into pillar/block cover!
    if (preview.restInDanger) {
      score -= novaActive ? 60 : 40;
    } else if (preview.restInCover) {
      score += novaActive ? 28 : 16;
    }

    score += cand.power * 8;

    if (score > bestScore) {
      bestScore = score;
      best = { dx, dy, power: cand.power };
    }
  }

  return best;
}

function runSingleBot(
  seed: string,
  mode: 'random' | 'smart',
  forcedMods?: string[],
  skipStarterMod = false
): BotRunStats {
  const botRng = createRNG(`${seed}:BOT:${mode}`);
  let offeredUpgrades: UpgradeOffer[] = [];
  let offeredRoutes: RouteOption[] = [];
  let won = false;
  const modTriggerCounts: Record<string, number> = {};

  const sim = new VectorSim({
    onEvent: (ev) => {
      if (ev.type === 'mod_trigger') {
        modTriggerCounts[ev.modId] = (modTriggerCounts[ev.modId] || 0) + 1;
      }
    },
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
    sim.startNewRun(seed, false, skipStarterMod);
    if (forcedMods && forcedMods.length > 0) {
      for (const id of forcedMods) sim.forceAddUpgrade(id);
    }

    const dt = 1 / 60;
    const maxTicks = 60 * 60 * 8;
    const maxTurns = 110;
    let ticks = 0;

    while (sim.phase !== 'ended' && ticks < maxTicks && sim.turns <= maxTurns) {
      if (sim.phase === 'aim') {
        if (mode === 'smart') {
          const shot = chooseSmartShot(sim);
          sim.launchShot(shot.dx, shot.dy, shot.power);
        } else {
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
          const bossHeal = offeredRoutes.find((r) => r.id === 'boss_vault_heal');
          const bossGuard = offeredRoutes.find((r) => r.id === 'boss_vault_guard');
          if (bossHeal || bossGuard) {
            routeId = (sim.hp <= 3 ? bossHeal ?? bossGuard : bossGuard ?? bossHeal)!.id;
          } else if (sim.hp <= 2) {
            const heal = offeredRoutes.find((r) => r.id === 'center_pit' || r.id === 'six_pockets');
            routeId = (heal ?? offeredRoutes[0]).id;
          } else {
            const guard = offeredRoutes.find((r) => r.id === 'pinball' || r.id === 'orbital' || r.id === 'alley');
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
          modTriggerCounts,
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
      modTriggerCounts,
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
      modTriggerCounts,
      bestChain: sim.stats.bestChain,
      winningMods: [],
      crashed: true,
      softlocked: false,
      maxShotSeconds: sim.maxShotSeconds,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

function runInvariantChecks(): string[] {
  const failures: string[] = [];
  const phaseOf = (s: VectorSim): VectorPhase => s.phase;

  // 1. SPIKE_WALLS stun cancels the enemy's attack on the SAME turn
  {
    const sim = new VectorSim();
    sim.startNewRun('INV_SPIKE', false, true);
    sim.forceAddUpgrade('SPIKE_WALLS');
    const e = sim.livingEnemies()[0];
    if (e) {
      e.hp = 5;
      e.maxHp = 5;
      e.x = ARENA.x + e.r + 4;
      e.y = ARENA.y + 120;
      e.vx = -220;
      e.vy = 0;
      e.intent = { type: 'step', targetX: sim.player.x, targetY: sim.player.y, dirX: 0, dirY: 1 };
      const preX = e.x;
      const preY = e.y;
      sim.phase = 'rest_settle';
      for (let i = 0; i < 120 && phaseOf(sim) !== 'enemy_turn' && phaseOf(sim) !== 'aim'; i++) {
        sim.step(1 / 60);
      }
      if (e.intent?.type !== 'stunned') {
        failures.push(`INVARIANT SPIKE_WALLS: expected intent='stunned' on same turn, got ${e.intent?.type}`);
      }
      const afterX = e.x;
      const afterY = e.y;
      for (let i = 0; i < 120 && phaseOf(sim) === 'enemy_turn'; i++) {
        sim.step(1 / 60);
      }
      if (Math.hypot(e.x - afterX, e.y - afterY) > 1 && Math.hypot(e.x - preX, e.y - preY) > 40) {
        failures.push('INVARIANT SPIKE_WALLS: stunned enemy still moved during enemy turn');
      }
    }
  }

  // 2. GRAVITY_SINK well persists into the NEXT turn (ttl: 2 -> 1 at end of turn)
  {
    const sim = new VectorSim();
    sim.startNewRun('INV_SINK', false, true);
    sim.forceAddUpgrade('GRAVITY_SINK');
    const e = sim.livingEnemies()[0];
    if (e) {
      sim.player.x = e.x;
      sim.player.y = e.y + e.r + 40;
      sim.launchShot(0, -1, 0.95);
      for (let i = 0; i < 360 && phaseOf(sim) !== 'aim' && phaseOf(sim) !== 'offer_upgrade'; i++) {
        sim.step(1 / 60);
      }
      if (phaseOf(sim) === 'aim' && sim.gravityWells.length === 0) {
        failures.push('INVARIANT GRAVITY_SINK: well was deleted before the next turn began');
      }
    }
  }

  // 3. Stale displacement fixed: knocking a Stepper backward keeps it moving from new position
  {
    const sim = new VectorSim();
    sim.startNewRun('INV_DISP', false, true);
    const e = sim.livingEnemies()[0];
    if (e) {
      e.x = ARENA.cx;
      e.y = 260;
      e.vx = 0;
      e.vy = 0;
      sim.computeIntents();
      const oldTargetY = e.intent?.targetY ?? 260;
      // Displace far backward toward top edge
      e.y = 90;
      e.vx = 0;
      e.vy = 0;
      sim.player.vx = 0;
      sim.player.vy = 0;
      sim.player.x = ARENA.cx;
      sim.player.y = ARENA.bottom - 60;
      sim.phase = 'rest_settle';
      for (let i = 0; i < 8 && phaseOf(sim) === 'rest_settle'; i++) {
        sim.step(1 / 60);
      }
      if (phaseOf(sim) === 'enemy_turn' && (e.intent?.targetY ?? 0) > oldTargetY - 40) {
        failures.push(`INVARIANT DISPLACEMENT: enemy snapped to stale targetY=${oldTargetY} from y=90 (got ${e.intent?.targetY})`);
      }
    }
  }

  // 4. Encore all-24-mods route offer transitions cleanly to offer_route
  {
    let routeOffered = false;
    const sim = new VectorSim({
      onOfferRoutes: () => {
        routeOffered = true;
      },
    });
    sim.startNewRun('INV_ENCORE', false, true);
    for (const id of VECTOR_UPGRADE_IDS) sim.forceAddUpgrade(id);
    sim.stage = TOTAL_STAGES;
    sim.won = true;
    sim.phase = 'ended';
    sim.continueEncore();
    if (phaseOf(sim) !== 'offer_route' || !routeOffered) {
      failures.push(`INVARIANT ENCORE: expected offer_route callback with all 24 mods owned (phase=${phaseOf(sim)}, offered=${routeOffered})`);
    }
  }

  // 5. Preview rest-position parity (< 10px error on unobstructed open shot)
  {
    const sim = new VectorSim();
    sim.startNewRun('INV_PREV', false, true);
    sim.obstacles = [];
    sim.chimes = [];
    sim.boostLanes = [];
    sim.gems = [];
    sim.pedestals = [];
    sim.enemies = sim.enemies.slice(0, 1);
    sim.enemies[0].x = ARENA.right - 30;
    sim.enemies[0].y = ARENA.bottom - 30;
    sim.player.x = ARENA.cx;
    sim.player.y = ARENA.bottom - 70;
    const dx = -38;
    const dy = -82;
    const prev = sim.previewShot(dx, dy);
    const power = Math.min(1, Math.max(0.12, Math.hypot(dx, dy) / MAX_DRAG_PX));
    sim.launchShot(dx, dy, power);
    for (let i = 0; i < 400 && phaseOf(sim) === 'shot'; i++) {
      sim.step(1 / 60);
    }
    const err = Math.hypot(sim.player.x - prev.endX, sim.player.y - prev.endY);
    if (err >= 10) {
      failures.push(`INVARIANT PREVIEW: rest position error ${err.toFixed(1)}px >= 10px`);
    }
  }

  // 6. SOLAR_NOVA_COVER: hiding behind a Vault pillar blocks Solar Nova (0 dmg), open ground takes 2 dmg
  {
    const sim = new VectorSim();
    sim.startNewRun('INV_NOVA', false, true);
    sim.stage = TOTAL_STAGES;
    sim.roomArchetype = 'boss_vault';
    sim.phase = 'offer_route';
    sim.routeOptions = [
      { id: 'boss_vault_heal', title: 'Vault', tag: 'BOSS', accent: 'terra', icon: 'pillar', rewardLabel: '', description: '' },
    ];
    sim.stage = TOTAL_STAGES - 1;
    sim.chooseRoute('boss_vault_heal');
    const boss = sim.enemies.find((e) => e.kind === 'boss')!;
    const pillar = sim.obstacles.find((o) => o.kind === 'pillar')!;
    // Keep only boss for isolated test
    sim.enemies = [boss];
    sim.hp = 4;
    sim.tempShields = 0;
    const dx = pillar.x - boss.x;
    const dy = pillar.y - boss.y;
    const d = Math.hypot(dx, dy);
    // Position player tucked directly behind the pillar relative to Boss
    sim.player.x = pillar.x + (dx / d) * (pillar.r + 24);
    sim.player.y = pillar.y + (dy / d) * (pillar.r + 24);
    sim.bossPhaseTick = 2;
    sim.computeIntents();
    if (!sim.isPointShieldedFromBoss(boss, sim.player.x, sim.player.y)) {
      failures.push('INVARIANT SOLAR_NOVA_COVER: player directly behind pillar was not reported shielded');
    }
    sim.phase = 'rest_settle';
    for (let i = 0; i < 90 && phaseOf(sim) !== 'aim'; i++) sim.step(1 / 60);
    if (sim.hp !== 4) {
      failures.push(`INVARIANT SOLAR_NOVA_COVER: shielded player took ${4 - sim.hp} dmg from Solar Nova`);
    }
    // Now move player into the open center and confirm Solar Nova hits for 2 dmg
    sim.player.x = ARENA.cx;
    sim.player.y = ARENA.bottom - 90;
    sim.bossPhaseTick = 2;
    sim.computeIntents();
    if (sim.isPointShieldedFromBoss(boss, sim.player.x, sim.player.y)) {
      failures.push('INVARIANT SOLAR_NOVA_COVER: open center player was wrongly reported shielded');
    }
    sim.phase = 'rest_settle';
    for (let i = 0; i < 90 && phaseOf(sim) !== 'aim'; i++) sim.step(1 / 60);
    if (sim.hp !== 2) {
      failures.push(`INVARIANT SOLAR_NOVA_COVER: exposed player expected hp=2 after 2-dmg Solar Nova, got hp=${sim.hp}`);
    }
  }

  return failures;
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
  const failures: string[] = [...runInvariantChecks()];
  let passed = 0;

  for (let i = 0; i < VECTOR_UPGRADE_IDS.length; i++) {
    const id = VECTOR_UPGRADE_IDS[i];
    let triggered = false;
    let hardErr: string | null = null;

    // Try up to 4 seeds so situational mods (e.g. SPIKE_WALLS, CUSHION_GUARD) get real chances to fire
    for (let attempt = 0; attempt < 4; attempt++) {
      const seed = `VMOD${String(i + 1).padStart(2, '0')}A${attempt}`;
      const res = runSingleBot(seed, 'smart', [id], true);

      if (res.crashed) {
        hardErr = `${id}: crash (${res.error ?? 'unknown'})`;
        break;
      }
      if (res.softlocked) {
        hardErr = `${id}: softlock`;
        break;
      }
      if (res.maxShotSeconds > 5.05) {
        hardErr = `${id}: maxShotSeconds=${res.maxShotSeconds.toFixed(2)}s > 5.05s`;
        break;
      }
      if (!Number.isFinite(res.turns) || res.turns <= 0) {
        hardErr = `${id}: invalid turn count`;
        break;
      }
      if ((res.modTriggerCounts[id] ?? 0) > 0) {
        triggered = true;
        break;
      }
    }

    if (hardErr) {
      failures.push(hardErr);
    } else if (!triggered) {
      failures.push(`${id}: 0 mod triggers across 4 seeds`);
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
