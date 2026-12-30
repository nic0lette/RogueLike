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

  // Highest priority: aim straight at any alive Charge Relays (with slight offsets)
  for (const rel of sim.relays) {
    if (!rel.alive) continue;
    const base = Math.atan2(rel.y - sim.player.y, rel.x - sim.player.x);
    candidates.push(
      { angle: base, power: 1.0 },
      { angle: base - 0.06, power: 0.95 },
      { angle: base + 0.06, power: 0.95 }
    );
  }

  // Aim at Fuse Bombs with side offsets to bank them into pockets or back into enemies/boss
  for (const b of sim.bombs) {
    if (!b.alive) continue;
    const base = Math.atan2(b.y - sim.player.y, b.x - sim.player.x);
    candidates.push(
      { angle: base, power: 0.95 },
      { angle: base - 0.09, power: 0.92 },
      { angle: base + 0.09, power: 0.92 },
      { angle: base - 0.16, power: 0.88 },
      { angle: base + 0.16, power: 0.88 }
    );
  }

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
      candidates.push({ angle: base, power: 0.78 });
    }
  }

  // Focused bank-shot angle sweep (wider sweep when facing Armored Blocks or active Relays)
  const hasArmored = enemies.some((e) => e.hasFrontArmor);
  const sweep =
    hasArmored || sim.relays.some((r) => r.alive)
      ? [-2.85, -2.55, -2.28, -2.02, -1.57, -1.12, -0.86, -0.59, -0.29]
      : [-2.55, -2.1, -1.57, -1.04, -0.59];
  for (const ang of sweep) {
    candidates.push({ angle: ang, power: 0.96 });
  }

  for (const cand of candidates) {
    const dx = Math.cos(cand.angle) * cand.power * MAX_DRAG_PX;
    const dy = Math.sin(cand.angle) * cand.power * MAX_DRAG_PX;
    const preview = sim.previewShot(dx, dy);

    let score = 0;

    // Smash Charge Relays to break Hex Overload!
    if (preview.relayHits.length > 0) {
      score += preview.relayHits.length * 95;
    }

    // Play billiard Fuse Bombs (return into foes or defuse in pocket!)
    if (preview.bombHit) {
      if (preview.bombHit.outcome === 'enemy') score += 90;
      else if (preview.bombHit.outcome === 'defuse') score += 68;
      else score += 10;
    }

    if (preview.hitTarget) {
      const target = enemies.find((e) => e.id === preview.hitTarget!.id);
      if (preview.armorBlocked) {
        score -= 58;
      } else {
        score += 40 + preview.hitTarget.predictedDmg * 8;
        if (preview.hitTarget.isLethal) score += 45;
        else if (target && target.kind !== 'boss' && target.hp <= 2) score += 22;
        if (preview.hitTarget.isBankShot) score += 18;
        if (target && target.kind === 'sniper' && !target.disrupted) score += 32;
        if (target && target.kind === 'bomber') score += 26;
        if (target && target.kind === 'charger') score += 14;
        if (target && target.kind === 'splitter') score += 10;
        if (target && target.kind === 'boss') score += 22;
        if (preview.bouncePoints.length > 0 && sim.has('PHASE_BANK')) score += 14;
        if (preview.bouncePoints.length > 0 && sim.has('BANK_PULSE')) score += 12;
        if (preview.hitTarget.phaseThrough) score += 12;
      }
    }

    if (preview.knockback && !preview.armorBlocked) {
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

    // Avoid Scorched Rails unless the payoff is huge
    if (preview.scorchedHit) {
      score -= 48;
    }

    // Respect obvious locked-lane charge danger (no cover-parking golf putts)
    if (preview.restInDanger) {
      score -= 22;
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

  // 6. OVERLOAD_RELAYS: boss drops unarmed relays in Phase 2; surviving relays arm & detonate in Phase 3 for 1 dmg each (up to 3); smashing all breaks Overload (4 dmg + shield crack + boss stun + 0 player dmg)
  {
    const sim = new VectorSim();
    sim.startNewRun('INV_RELAYS', false, true);
    sim.stage = TOTAL_STAGES - 1;
    sim.phase = 'offer_route';
    sim.routeOptions = [
      { id: 'boss_vault_heal', title: 'Vault', tag: 'BOSS', accent: 'terra', icon: 'pillar', rewardLabel: '', description: '' },
    ];
    sim.chooseRoute('boss_vault_heal');
    const boss = sim.enemies.find((e) => e.kind === 'boss')!;
    sim.enemies = [boss];
    sim.hp = 5;
    sim.tempShields = 0;

    // Helper to keep a pillar between boss and player during Phase 2 so the crimson beam misses
    const setBeamBlocker = () => {
      sim.obstacles = [
        { id: 9999, kind: 'pillar', x: boss.x, y: boss.y + 80, r: 24, temp: false, ttl: 99, pulse: 0 },
      ];
    };
    const smashRelays = (count: number) => {
      sim.obstacles = [];
      let smashed = 0;
      for (const rel of sim.relays) {
        if (!rel.alive || smashed >= count) continue;
        sim.player.x = rel.x - 18;
        sim.player.y = rel.y;
        sim.phase = 'aim';
        sim.launchShot(1, 0, 0.45);
        for (let i = 0; i < 6 && rel.alive; i++) sim.step(1 / 60);
        smashed++;
      }
    };

    // Part A: Phase 2 drops unarmed relays; breaking 1 leaves the rest armed in Phase 3 with 0 Phase 2 overload dmg
    sim.bossPhaseTick = 1;
    sim.computeIntents();
    if (sim.relays.length < 2 || sim.relays.some((r) => r.armed)) {
      failures.push(`INVARIANT OVERLOAD_RELAYS: expected >=2 unarmed relays in Phase 2, got ${sim.relays.length} (armed=${sim.relays.filter((r) => r.armed).length})`);
    } else {
      smashRelays(1);
      sim.player.x = boss.x;
      sim.player.y = ARENA.bottom - 60;
      setBeamBlocker();
      sim.phase = 'rest_settle';
      for (let i = 0; i < 120 && phaseOf(sim) !== 'aim'; i++) sim.step(1 / 60);
      sim.enemies = [boss];
      if (sim.hp !== 5) {
        failures.push(`INVARIANT OVERLOAD_RELAYS: Phase 2 dealt premature overload/beam dmg (hp=${sim.hp})`);
      }
      const aliveP3 = sim.relays.filter((r) => r.alive);
      if (boss.intent?.type !== 'overload_charge' || aliveP3.length === 0 || aliveP3.some((r) => !r.armed)) {
        failures.push(`INVARIANT OVERLOAD_RELAYS: expected surviving relays armed in Phase 3 (intent=${boss.intent?.type}, alive=${aliveP3.length}, armed=${aliveP3.filter((r) => r.armed).length})`);
      }
      // Smash remaining relay(s) during Phase 3 -> boss stunned, >=4 dmg, 0 player dmg
      const startHp = boss.hp;
      smashRelays(aliveP3.length);
      if (!boss.stunned || boss.intent?.type !== 'stunned') {
        failures.push(`INVARIANT OVERLOAD_RELAYS: boss was not stunned after smashing all relays (stunned=${boss.stunned}, intent=${boss.intent?.type})`);
      }
      if (startHp - boss.hp < 4) {
        failures.push(`INVARIANT OVERLOAD_RELAYS: expected boss to take >=4 dmg when overload broken, took ${startHp - boss.hp}`);
      }
      sim.phase = 'rest_settle';
      for (let i = 0; i < 120 && phaseOf(sim) !== 'aim'; i++) sim.step(1 / 60);
      if (sim.hp !== 5) {
        failures.push(`INVARIANT OVERLOAD_RELAYS: broken overload still hurt player (hp=${sim.hp})`);
      }

      // Part B: 3-relay scaling damage (<= 50% boss HP): 2 left -> 2 dmg, 3 left -> 3 dmg
      boss.hp = Math.floor(boss.maxHp * 0.4);
      boss.stunned = false;
      sim.enemies = [boss];
      sim.hp = 5;
      sim.tempShields = 0;
      sim.bossPhaseTick = 1;
      sim.computeIntents();
      if (sim.relays.length !== 3 || sim.relays.some((r) => r.armed)) {
        failures.push(`INVARIANT OVERLOAD_RELAYS: expected 3 unarmed relays below 50% HP, got ${sim.relays.length}`);
      }
      smashRelays(1); // 2 remain
      sim.player.x = boss.x;
      sim.player.y = ARENA.bottom - 60;
      setBeamBlocker();
      sim.phase = 'rest_settle';
      for (let i = 0; i < 120 && phaseOf(sim) !== 'aim'; i++) sim.step(1 / 60);
      sim.enemies = [boss];
      sim.phase = 'rest_settle';
      for (let i = 0; i < 120 && phaseOf(sim) !== 'aim'; i++) sim.step(1 / 60);
      if (sim.hp !== 3) {
        failures.push(`INVARIANT OVERLOAD_RELAYS: 2 surviving relays expected hp=3 (2 dmg), got hp=${sim.hp}`);
      }

      sim.enemies = [boss];
      sim.hp = 5;
      sim.tempShields = 0;
      sim.bossPhaseTick = 1;
      sim.computeIntents();
      sim.player.x = boss.x;
      sim.player.y = ARENA.bottom - 60;
      setBeamBlocker();
      sim.phase = 'rest_settle';
      for (let i = 0; i < 120 && phaseOf(sim) !== 'aim'; i++) sim.step(1 / 60);
      sim.enemies = [boss];
      sim.phase = 'rest_settle';
      for (let i = 0; i < 120 && phaseOf(sim) !== 'aim'; i++) sim.step(1 / 60);
      if (sim.hp !== 2) {
        failures.push(`INVARIANT OVERLOAD_RELAYS: 3 surviving relays expected hp=2 (3 dmg), got hp=${sim.hp}`);
      }
    }
  }

  // 7. FUSE_BOMB_PHYSICS: pocketing defuses; hitting into enemy deals 4 dmg; ticking to 0 deals 1 player dmg
  {
    const sim = new VectorSim();
    sim.startNewRun('INV_BOMB', false, true);
    sim.obstacles = [];
    sim.gems = [];
    sim.chimes = [];
    sim.pedestals = [];
    const enemy = sim.livingEnemies()[0];
    enemy.hp = 8;
    enemy.maxHp = 8;
    enemy.x = ARENA.cx + 100;
    enemy.y = ARENA.cy;
    sim.enemies = [enemy];
    sim.hp = 5;
    sim.tempShields = 0;

    // 7a. Pocket defuse
    const b1 = sim.spawnBomb(ARENA.x + 62, ARENA.y + 62, 2);
    if (!b1) {
      failures.push('INVARIANT FUSE_BOMB_PHYSICS: failed to spawn bomb 1');
    } else {
      b1.vx = -320;
      b1.vy = -320;
      b1.armed = true;
      sim.phase = 'shot';
      sim.player.x = ARENA.right - 40;
      sim.player.y = ARENA.bottom - 40;
      sim.player.vx = 0;
      sim.player.vy = 0;
      for (let i = 0; i < 60 && b1.alive; i++) sim.step(1 / 60);
      if (b1.alive) {
        failures.push('INVARIANT FUSE_BOMB_PHYSICS: bomb hurled into corner pocket was not defused');
      }
    }

    // 7b. Armed bomb hits enemy for 4 dmg
    sim.bombs = [];
    const b2 = sim.spawnBomb(enemy.x - 42, enemy.y, 2);
    if (b2) {
      b2.vx = 320;
      b2.vy = 0;
      b2.armed = true;
      const preHp = enemy.hp;
      sim.phase = 'shot';
      sim.player.vx = 0;
      sim.player.vy = 0;
      for (let i = 0; i < 40 && b2.alive; i++) sim.step(1 / 60);
      if (preHp - enemy.hp !== 4) {
        failures.push(`INVARIANT FUSE_BOMB_PHYSICS: expected 4 dmg from returned bomb, got ${preHp - enemy.hp}`);
      }
    }

    // 7c. Fuse ticking to 0 deals 1 player dmg
    sim.bombs = [];
    const b3 = sim.spawnBomb(ARENA.x + 60, ARENA.cy, 1);
    if (b3) {
      sim.player.x = ARENA.right - 50;
      sim.player.y = ARENA.bottom - 50;
      sim.hp = 5;
      sim.tempShields = 0;
      sim.computeIntents();
      sim.phase = 'rest_settle';
      for (let i = 0; i < 120 && phaseOf(sim) !== 'aim'; i++) sim.step(1 / 60);
      if (sim.hp !== 4) {
        failures.push(`INVARIANT FUSE_BOMB_PHYSICS: expected hp=4 after fuse=1 bomb explosion, got hp=${sim.hp}`);
      }
    }
  }

  // 8. SCORCHED_WALL: player fast hit deals 1 burn max/shot; WARP_WALLS skips side burn; enemy slam deals +2 burn
  {
    // 8a. Fast wall hit deals 1 burn (capped at 1 per shot)
    const sim = new VectorSim();
    sim.startNewRun('INV_SCORCH', false, true);
    sim.obstacles = [];
    sim.gems = [];
    sim.chimes = [];
    sim.enemies[0].x = ARENA.right - 40;
    sim.enemies[0].y = ARENA.bottom - 40;
    sim.enemies = [sim.enemies[0]];
    sim.scorchedWalls = ['top'];
    sim.hp = 5;
    sim.tempShields = 0;
    sim.player.x = ARENA.cx;
    sim.player.y = ARENA.y + 40;
    sim.player.vx = 0;
    sim.player.vy = 0;
    sim.phase = 'aim';
    sim.launchShot(0, -1, 0.9);
    for (let i = 0; i < 120 && phaseOf(sim) === 'shot'; i++) sim.step(1 / 60);
    if (sim.hp !== 4) {
      failures.push(`INVARIANT SCORCHED_WALL: expected player hp=4 after scorching top rail, got hp=${sim.hp}`);
    }

    // 8b. WARP_WALLS avoids side scorched burn
    const simW = new VectorSim();
    simW.startNewRun('INV_SCORCH_W', false, true);
    simW.forceAddUpgrade('WARP_WALLS');
    simW.obstacles = [];
    simW.gems = [];
    simW.chimes = [];
    simW.enemies = [simW.enemies[0]];
    simW.enemies[0].x = ARENA.cx;
    simW.enemies[0].y = ARENA.bottom - 40;
    simW.scorchedWalls = ['left', 'right'];
    simW.hp = 5;
    simW.tempShields = 0;
    simW.player.x = ARENA.x + 36;
    simW.player.y = ARENA.cy;
    simW.phase = 'aim';
    simW.launchShot(-1, 0, 0.9);
    for (let i = 0; i < 20 && phaseOf(simW) === 'shot'; i++) simW.step(1 / 60);
    if (simW.hp !== 5) {
      failures.push(`INVARIANT SCORCHED_WALL: WARP_WALLS failed to skip side scorch burn (hp=${simW.hp})`);
    }

    // 8c. Enemy slam into scorched wall deals +2 burn dmg (+1 slam = 3 total)
    const simE = new VectorSim();
    simE.startNewRun('INV_SCORCH_E', false, true);
    simE.obstacles = [];
    simE.gems = [];
    simE.chimes = [];
    const foe = simE.enemies[0];
    foe.hp = 6;
    foe.maxHp = 6;
    foe.x = ARENA.x + foe.r + 12;
    foe.y = ARENA.cy;
    foe.vx = -220;
    foe.vy = 0;
    simE.enemies = [foe];
    simE.scorchedWalls = ['left'];
    simE.phase = 'shot';
    simE.player.x = ARENA.right - 40;
    simE.player.y = ARENA.bottom - 40;
    simE.player.vx = 0;
    simE.player.vy = 0;
    for (let i = 0; i < 20; i++) simE.step(1 / 60);
    if (6 - foe.hp < 3) {
      failures.push(`INVARIANT SCORCHED_WALL: expected enemy to take >=3 dmg (2 burn + 1 slam), took ${6 - foe.hp}`);
    }
  }

  // 9. BLOCK_FRONT_ARMOR: frontal hit deals 0 dmg; flank bank hit deals bonus dmg
  {
    const sim = new VectorSim();
    sim.startNewRun('INV_ARMOR', false, true);
    sim.stage = 3;
    sim.obstacles = [];
    sim.gems = [];
    sim.chimes = [];
    sim.enemies = [];
    // Manually push an armored Block facing straight down (+PI/2)
    sim.stage = 3;
    sim.enemies = [
      {
        id: 901,
        kind: 'block',
        x: ARENA.cx,
        y: 220,
        vx: 0,
        vy: 0,
        r: 18,
        hp: 8,
        maxHp: 8,
        isMini: false,
        stunned: false,
        disrupted: false,
        hasFrontArmor: true,
        armorAngle: Math.PI / 2,
        linked: false,
        alive: true,
        hitFlash: 0,
        squash: 0,
        squashAngle: 0,
        eyeAngle: Math.PI / 2,
        shieldAngle: 0,
        shieldOrbitR: 0,
        shieldR: 0,
        shieldBrokenTurns: [0, 0],
        wallSlamCd: 0,
        intent: null,
      },
    ];
    const blk = sim.enemies[0];
    // 9a. Frontal shot -> 0 dmg
    sim.player.x = ARENA.cx;
    sim.player.y = 300;
    sim.phase = 'aim';
    sim.launchShot(0, -1, 0.9);
    for (let i = 0; i < 25 && blk.hp === 8; i++) sim.step(1 / 60);
    if (blk.hp !== 8) {
      failures.push(`INVARIANT BLOCK_FRONT_ARMOR: frontal hit should deal 0 dmg, dealt ${8 - blk.hp}`);
    }
    // 9b. Flank bank shot (1 bounce into rear/side) -> deals >= 3 dmg (2 bank + 1 flank)
    sim.player.x = ARENA.cx - 40;
    sim.player.y = 140;
    sim.player.vx = 0;
    sim.player.vy = 0;
    sim.player.bounces = 1;
    sim.phase = 'shot';
    // Move directly from top edge downward with bounces=1
    sim.player.x = blk.x;
    sim.player.y = blk.y - 44;
    sim.player.vx = 0;
    sim.player.vy = 450;
    sim.step(1 / 60);
    for (let i = 0; i < 20 && blk.hp === 8; i++) sim.step(1 / 60);
    if (8 - blk.hp < 3) {
      failures.push(`INVARIANT BLOCK_FRONT_ARMOR: expected >=3 dmg on banked flank hit, got ${8 - blk.hp}`);
    }
  }

  // 10. SNIPER_DISRUPT: hitting Sniper sets disrupted = true and deflects its laser away from the player
  {
    const sim = new VectorSim();
    sim.startNewRun('INV_SNIPER', false, true);
    sim.obstacles = [];
    sim.gems = [];
    sim.chimes = [];
    sim.enemies = [
      {
        id: 950,
        kind: 'sniper',
        x: ARENA.cx,
        y: 120,
        vx: 0,
        vy: 0,
        r: 14,
        hp: 4,
        maxHp: 4,
        isMini: false,
        stunned: false,
        disrupted: false,
        hasFrontArmor: false,
        armorAngle: Math.PI / 2,
        linked: false,
        alive: true,
        hitFlash: 0,
        squash: 0,
        squashAngle: 0,
        eyeAngle: Math.PI / 2,
        shieldAngle: 0,
        shieldOrbitR: 0,
        shieldR: 0,
        shieldBrokenTurns: [0, 0],
        wallSlamCd: 0,
        intent: null,
      },
    ];
    const sn = sim.enemies[0];
    sim.player.x = ARENA.cx;
    sim.player.y = 260;
    sim.hp = 5;
    sim.tempShields = 0;
    sim.computeIntents();
    sim.phase = 'aim';
    sim.launchShot(0, -1, 0.5);
    for (let i = 0; i < 40 && !sn.disrupted; i++) sim.step(1 / 60);
    if (!sn.disrupted) {
      failures.push('INVARIANT SNIPER_DISRUPT: hitting Sniper did not set disrupted=true');
    }
    sim.player.vx = 0;
    sim.player.vy = 0;
    sn.vx = 0;
    sn.vy = 0;
    sim.phase = 'rest_settle';
    for (let i = 0; i < 120 && phaseOf(sim) !== 'aim'; i++) sim.step(1 / 60);
    if (sim.hp !== 5) {
      failures.push(`INVARIANT SNIPER_DISRUPT: disrupted Sniper still hit player (hp=${sim.hp})`);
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
