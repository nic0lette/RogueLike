import { dist } from '../../core/juice';
import { createRNG, type PRNG } from '../../core/prng';
import {
  ARENA,
  clampToArena,
  LoopSim,
  pointToSegmentDist,
  TOTAL_STAGES,
  type LoopEnemy,
  type Vec2,
} from './engine';
import { LOOP_UPGRADE_IDS } from './upgrades';

export interface SimReport {
  game: 'loop';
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
  displacementBugFixed: boolean;
  warnings: string[];
}

export interface UpgradeCheckResult {
  total: number;
  passed: number;
  failures: string[];
}

interface RunOutcome {
  won: boolean;
  stageReached: number;
  turns: number;
  defeated: number;
  modTriggers: number;
  bestChain: number;
  upgrades: string[];
  crash: boolean;
  softlock: boolean;
}

function makeCircleStroke(cx: number, cy: number, radius: number, segments = 14): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    pts.push(clampToArena(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, 8));
  }
  return pts;
}

function makeFigureEightStroke(cx: number, cy: number, lobeR = 30): Vec2[] {
  const pts: Vec2[] = [];
  const segs = 12;
  // Left lobe CCW
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push(clampToArena(cx - lobeR + Math.cos(a) * lobeR, cy + Math.sin(a) * lobeR, 8));
  }
  // Right lobe CW
  for (let i = 1; i <= segs; i++) {
    const a = Math.PI - (i / segs) * Math.PI * 2;
    pts.push(clampToArena(cx + lobeR + Math.cos(a) * lobeR, cy + Math.sin(a) * lobeR, 8));
  }
  return pts;
}

function playerInImmediateDanger(sim: LoopSim): boolean {
  const px = sim.player.x;
  const py = sim.player.y;
  for (const e of sim.livingEnemies()) {
    if (e.intent.kind === 'step') {
      if (dist(e.intent.tx, e.intent.ty, px, py) <= e.r + 24) return true;
    } else if (e.intent.kind === 'charge') {
      if (pointToSegmentDist(px, py, e.x, e.y, e.intent.tx, e.intent.ty) <= e.r + 22) return true;
    } else if (e.intent.kind === 'slam') {
      if (pointToSegmentDist(px, py, e.x, e.y, e.intent.tx, e.intent.ty) <= e.intent.width * 0.5 + 20) {
        return true;
      }
    }
  }
  return false;
}

function findSafeDodgeSpot(sim: LoopSim, botRng: PRNG): Vec2 {
  const alive = sim.livingEnemies();
  let best: Vec2 = { x: ARENA.x + ARENA.w / 2, y: ARENA.y + ARENA.h - 86 };
  let bestScore = -1e9;
  for (let i = 0; i < 20; i++) {
    const cand = {
      x: botRng.range(ARENA.x + 48, ARENA.x + ARENA.w - 48),
      y: botRng.range(ARENA.y + 72, ARENA.y + ARENA.h - 62),
    };
    let minD = 1e9;
    let inDanger = false;
    for (const e of alive) {
      const dd = dist(cand.x, cand.y, e.x, e.y);
      if (dd < minD) minD = dd;
      if (e.intent.kind === 'slam' || e.intent.kind === 'charge') {
        if (pointToSegmentDist(cand.x, cand.y, e.x, e.y, e.intent.tx, e.intent.ty) < 52) {
          inDanger = true;
        }
      }
    }
    const pillarPenalty = sim.pillars.some((p) => dist(cand.x, cand.y, p.x, p.y) < p.r + 20) ? 300 : 0;
    const score = minD - (inDanger ? 220 : 0) - pillarPenalty;
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }
  return best;
}

function testDisplacementBugFixed(): { ok: boolean; reason?: string } {
  // 1. Pull test: enemy with step intent toward player gets pulled left by 40px
  const simPull = new LoopSim();
  simPull.startNewRun('DISP01');
  simPull.forceAddUpgrade('MAGNET_LOOP');
  const e = simPull.livingEnemies()[0];
  if (!e) return { ok: false, reason: 'No enemy in test room' };
  e.x = 200;
  e.y = 220;
  e.hp = 5;
  e.maxHp = 5;
  simPull.player.x = 200;
  simPull.player.y = 420;
  simPull.recomputeIntents();
  const preTx = e.intent.tx;
  const preStepDx = e.intent.dx;
  // Pull left by 40px (simulating MAGNET_LOOP / VORTEX_CORE pull)
  simPull.displaceEnemy(e, e.x - 40, e.y);
  if (Math.abs(e.x - 160) > 1) return { ok: false, reason: 'displaceEnemy did not move enemy' };
  if (Math.abs(e.intent.tx - (preTx - 40)) > 1.5) {
    return { ok: false, reason: `Intent tx did not offset (got ${e.intent.tx.toFixed(1)}, expected ${(preTx - 40).toFixed(1)})` };
  }
  // Execute enemy turn; enemy must stay shifted left by ~40px!
  simPull.enemyTurnPending = true;
  simPull.resolvePendingEnemyTurn();
  const expectedX = 160 + preStepDx;
  if (Math.abs(e.x - expectedX) > 12) {
    return {
      ok: false,
      reason: `Stepping enemy snapped back to stale intent x=${e.x.toFixed(1)} vs expected=${expectedX.toFixed(1)}`,
    };
  }

  // 2. Knockback test via DOUBLE_KNOT shockwave
  const simKb = new LoopSim();
  simKb.startNewRun('DISP02');
  simKb.forceAddUpgrade('DOUBLE_KNOT');
  const alive = simKb.livingEnemies();
  if (alive.length < 3) return { ok: false, reason: 'Need 3 enemies for knockback test' };
  const [a, b, c] = alive;
  a.x = 180; a.y = 220; a.hp = 4; a.maxHp = 4;
  b.x = 212; b.y = 220; b.hp = 4; b.maxHp = 4;
  c.x = 266; c.y = 220; c.hp = 5; c.maxHp = 5; // 70px right of centroid (196,220) -> inside DOUBLE_KNOT_R (96)
  simKb.player.x = 196;
  simKb.player.y = 430;
  simKb.recomputeIntents();
  const cOldX = c.x;
  // Loop a and b to trigger DOUBLE_KNOT pushback on c
  const loop = makeCircleStroke(196, 220, 32, 14);
  const res = simKb.beginPlayerStroke(loop);
  if (!res.consumedTurn) return { ok: false, reason: 'Double Knot stroke failed to consume turn' };
  const cAfterPlayer = c.x;
  if (cAfterPlayer <= cOldX + 10) {
    return { ok: false, reason: `DOUBLE_KNOT failed to knock back c (${cOldX} -> ${cAfterPlayer})` };
  }
  simKb.resolvePendingEnemyTurn();
  if (c.x < cOldX + 10) {
    return { ok: false, reason: `Knocked-back enemy snapped back after enemy turn (${cOldX} -> ${cAfterPlayer} -> ${c.x})` };
  }
  return { ok: true };
}

function testRubberBandFreeCancel(): { ok: boolean; reason?: string } {
  const sim = new LoopSim();
  sim.startNewRun('RB0001');
  sim.forceAddUpgrade('RUBBER_BAND');
  sim.forceAddUpgrade('ECHO_RING');
  const startTurns = sim.turns;
  const dummyEcho: Vec2[] = [
    { x: 100, y: 100 },
    { x: 140, y: 100 },
    { x: 120, y: 140 },
  ];
  sim.pendingEcho = dummyEcho;
  // Open straight stroke far away from any enemy (bottom strip)
  const missStroke: Vec2[] = [
    { x: 40, y: 500 },
    { x: 160, y: 500 },
  ];
  const missRes = sim.submitStroke(missStroke);
  if (missRes.consumedTurn) {
    return { ok: false, reason: 'RUBBER_BAND empty-air abort consumed a turn' };
  }
  if (sim.turns !== startTurns) {
    return { ok: false, reason: 'RUBBER_BAND empty-air abort incremented turn count' };
  }
  if (!sim.pendingEcho) {
    return { ok: false, reason: 'RUBBER_BAND empty-air abort ate pendingEcho' };
  }
  // Now slice directly across an enemy -> MUST consume turn!
  const target = sim.livingEnemies()[0];
  const hitStroke: Vec2[] = [
    clampToArena(target.x - 50, target.y, 8),
    clampToArena(target.x + 50, target.y, 8),
  ];
  const hitRes = sim.submitStroke(hitStroke);
  if (!hitRes.consumedTurn) {
    return { ok: false, reason: 'RUBBER_BAND hit stroke did not consume turn' };
  }
  return { ok: true };
}

function testCutThroughFreeCancel(): { ok: boolean; reason?: string } {
  const sim = new LoopSim();
  sim.startNewRun('CT0001');
  sim.forceAddUpgrade('CUT_THROUGH');
  const target = sim.livingEnemies()[0];
  const startHp = target.hp;
  // Go straight out over target and straight back to start (degenerate line, no loop, ends <=18px from start)
  const start = clampToArena(target.x - 55, target.y, 8);
  const out = clampToArena(target.x + 40, target.y, 8);
  const cancelStroke: Vec2[] = [start, out, { x: start.x + 4, y: start.y + 4 }];
  const res = sim.submitStroke(cancelStroke);
  if (res.consumedTurn) {
    return { ok: false, reason: 'CUT_THROUGH return-to-start cancel consumed a turn' };
  }
  if (target.hp !== startHp) {
    return { ok: false, reason: 'CUT_THROUGH return-to-start cancel dealt damage' };
  }
  return { ok: true };
}

function testChainFuseMultiHop(): { ok: boolean; reason?: string } {
  const sim = new LoopSim();
  sim.startNewRun('CF0001');
  sim.forceAddUpgrade('CHAIN_FUSE');
  // Replace room enemies with 4 × 1-HP orbs spaced 85px apart in a line
  const e1: LoopEnemy = { ...sim.enemies[0], id: 101, kind: 'orb', x: 70, y: 200, r: 15, hp: 1, maxHp: 1, alive: true };
  const e2: LoopEnemy = { ...sim.enemies[0], id: 102, kind: 'orb', x: 155, y: 200, r: 15, hp: 1, maxHp: 1, alive: true };
  const e3: LoopEnemy = { ...sim.enemies[0], id: 103, kind: 'orb', x: 240, y: 200, r: 15, hp: 1, maxHp: 1, alive: true };
  const e4: LoopEnemy = { ...sim.enemies[0], id: 104, kind: 'orb', x: 325, y: 200, r: 15, hp: 1, maxHp: 1, alive: true };
  sim.enemies = [e1, e2, e3, e4];
  sim.recomputeIntents();
  // Loop ONLY e1 -> genuine 3-hop chain should zap e2 -> e3 -> e4!
  const res = sim.beginPlayerStroke(makeCircleStroke(70, 200, 28, 14));
  const arcs = res.events.filter((ev) => ev.type === 'arc').length;
  const deadCount = [e1, e2, e3, e4].filter((e) => !e.alive).length;
  if (deadCount !== 4 || arcs < 3) {
    return {
      ok: false,
      reason: `CHAIN_FUSE expected 4 pops & 3 arcs (got ${deadCount} pops, ${arcs} arcs)`,
    };
  }
  return { ok: true };
}

function runSingleBot(
  seedCode: string,
  mode: 'random' | 'smart',
  forcedUpgrades?: string[]
): RunOutcome {
  const botRng = createRNG(`${seedCode}_${mode}`);
  const sim = new LoopSim();

  try {
    sim.startNewRun(seedCode, false);
    if (forcedUpgrades) {
      for (const id of forcedUpgrades) sim.forceAddUpgrade(id);
    }

    const maxTurns = 115;
    let stall = 0;

    while (sim.phase !== 'won' && sim.phase !== 'lost' && sim.turns < maxTurns) {
      if (sim.phase === 'offer') {
        const choices = sim.offeredChoices;
        let pickId = choices[0]?.id ?? LOOP_UPGRADE_IDS[0];
        if (mode === 'random') {
          pickId = choices.length > 0 ? botRng.pick(choices).id : pickId;
        } else {
          // Smart prefers synergy offers & high-impact board-control mods
          const preferred = choices.find((c) => c.synergyNote) ?? choices[0];
          if (preferred) pickId = preferred.id;
        }
        sim.applyUpgrade(pickId);
        continue;
      }

      if (sim.phase === 'route') {
        const opts = sim.routeOptions;
        let pickRoute = opts[0]?.id ?? 'open_inkwell';
        if (mode === 'random') {
          pickRoute = opts.length > 0 ? botRng.pick(opts).id : pickRoute;
        } else {
          const healRoute = sim.hp <= 3 ? opts.find((r) => r.id === 'twin_splitters') : undefined;
          const pipRoute = opts.find((r) => r.id === 'open_inkwell');
          pickRoute = (healRoute ?? pipRoute ?? opts[0])?.id ?? pickRoute;
        }
        sim.chooseRoute(pickRoute);
        continue;
      }

      const alive = sim.livingEnemies();
      if (alive.length === 0) {
        return {
          won: false,
          stageReached: sim.stageIndex + 1,
          turns: sim.turns,
          defeated: sim.defeatedCount,
          modTriggers: sim.modTriggers,
          bestChain: sim.bestChain,
          upgrades: sim.upgrades.slice(),
          crash: false,
          softlock: true,
        };
      }

      let stroke: Vec2[];

      if (mode === 'random') {
        // Sloppy/random bot: draws semi-random loops around arena, occasionally hits foes
        if (botRng.chance(0.55)) {
          const t = botRng.pick(alive);
          stroke = makeCircleStroke(
            t.x + botRng.range(-26, 26),
            t.y + botRng.range(-26, 26),
            botRng.range(24, 52),
            12
          );
        } else {
          stroke = makeCircleStroke(
            botRng.range(ARENA.x + 50, ARENA.x + ARENA.w - 50),
            botRng.range(ARENA.y + 80, ARENA.y + ARENA.h - 80),
            botRng.range(28, 60),
            12
          );
        }
      } else {
        // Smart bot: shields when threatened, prioritizes multi-loops & boss, dodges slam lanes
        if (sim.has('BUBBLE_SHIELD') && !sim.playerShield && playerInImmediateDanger(sim)) {
          stroke = makeCircleStroke(sim.player.x, sim.player.y, 28, 12);
        } else if (sim.has('FIGURE_EIGHT') && alive.length >= 2 && botRng.chance(0.32)) {
          const a = alive[0];
          stroke = makeFigureEightStroke(a.x, a.y, 32);
        } else if (sim.has('RUBBER_BAND') && botRng.chance(0.2)) {
          const t = botRng.pick(alive);
          const ang = botRng.range(0, Math.PI * 2);
          stroke = [
            clampToArena(t.x - Math.cos(ang) * 55, t.y - Math.sin(ang) * 55, 8),
            clampToArena(t.x + Math.cos(ang) * 55, t.y + Math.sin(ang) * 55, 8),
          ];
        } else if (playerInImmediateDanger(sim) && (sim.hp <= 2 || botRng.chance(0.58))) {
          const spot = findSafeDodgeSpot(sim, botRng);
          stroke = makeCircleStroke(spot.x, spot.y, 28, 12);
        } else {
          // Seek tightest pair for juicy multi-loop
          let bestPair: [LoopEnemy, LoopEnemy] | null = null;
          let bestPairD = 96;
          for (let i = 0; i < alive.length; i++) {
            for (let j = i + 1; j < alive.length; j++) {
              const d = dist(alive[i].x, alive[i].y, alive[j].x, alive[j].y);
              if (d < bestPairD) {
                bestPairD = d;
                bestPair = [alive[i], alive[j]];
              }
            }
          }
          if (bestPair) {
            const cx = (bestPair[0].x + bestPair[1].x) * 0.5;
            const cy = (bestPair[0].y + bestPair[1].y) * 0.5;
            const rad = Math.min(72, Math.max(40, bestPairD * 0.5 + 24));
            stroke = makeCircleStroke(cx, cy, rad, 14);
          } else {
            const target = alive.reduce((best, e) => {
              const db = dist(best.x, best.y, sim.player.x, sim.player.y) - (best.kind === 'boss' ? 40 : 0);
              const de = dist(e.x, e.y, sim.player.x, sim.player.y) - (e.kind === 'boss' ? 40 : 0);
              return de < db ? e : best;
            }, alive[0]);
            stroke = makeCircleStroke(target.x, target.y, Math.max(30, target.r + 18), 13);
          }
        }
      }

      const res = sim.submitStroke(stroke);
      if (!res.consumedTurn) {
        stall++;
        if (stall > 16) {
          return {
            won: false,
            stageReached: sim.stageIndex + 1,
            turns: sim.turns,
            defeated: sim.defeatedCount,
            modTriggers: sim.modTriggers,
            bestChain: sim.bestChain,
            upgrades: sim.upgrades.slice(),
            crash: false,
            softlock: true,
          };
        }
      } else {
        stall = 0;
      }

      if (sim.hasNaN()) {
        return {
          won: false,
          stageReached: sim.stageIndex + 1,
          turns: sim.turns,
          defeated: sim.defeatedCount,
          modTriggers: sim.modTriggers,
          bestChain: sim.bestChain,
          upgrades: sim.upgrades.slice(),
          crash: true,
          softlock: false,
        };
      }
    }

    const won = sim.phase === 'won';
    const softlock = sim.phase !== 'won' && sim.phase !== 'lost' && sim.turns >= maxTurns;
    return {
      won,
      stageReached: won ? TOTAL_STAGES : sim.stageIndex + 1,
      turns: sim.turns,
      defeated: sim.defeatedCount,
      modTriggers: sim.modTriggers,
      bestChain: sim.bestChain,
      upgrades: sim.upgrades.slice(),
      crash: false,
      softlock,
    };
  } catch {
    return {
      won: false,
      stageReached: sim.stageIndex + 1,
      turns: sim.turns,
      defeated: sim.defeatedCount,
      modTriggers: sim.modTriggers,
      bestChain: sim.bestChain,
      upgrades: sim.upgrades.slice(),
      crash: true,
      softlock: false,
    };
  }
}

export function runLoopSims(seedCount: number): SimReport {
  const seeds = Math.max(1, Math.floor(seedCount));
  let randomWins = 0;
  let smartWins = 0;
  let totalTurnsSmart = 0;
  let totalStageSmart = 0;
  let totalModTriggers = 0;
  let maxChain = 0;
  let crashes = 0;
  let softlocks = 0;
  const winningMods = new Set<string>();
  const warnings: string[] = [];

  for (let i = 0; i < seeds; i++) {
    const code = `SIM${String(i + 1).padStart(4, '0')}`;
    const rOut = runSingleBot(code, 'random');
    const sOut = runSingleBot(code, 'smart');

    if (rOut.won) randomWins++;
    if (sOut.won) {
      smartWins++;
      for (const m of sOut.upgrades) winningMods.add(m);
    }
    totalTurnsSmart += sOut.turns;
    totalStageSmart += sOut.stageReached;
    totalModTriggers += sOut.modTriggers;
    if (sOut.bestChain > maxChain) maxChain = sOut.bestChain;
    if (rOut.crash || sOut.crash) crashes++;
    if (rOut.softlock || sOut.softlock) softlocks++;
  }

  const dispCheck = testDisplacementBugFixed();
  if (!dispCheck.ok) {
    warnings.push(`Displacement bug check failed: ${dispCheck.reason}`);
  }

  const randomWinRate = randomWins / seeds;
  const smartWinRate = smartWins / seeds;
  const skillDelta = smartWinRate - randomWinRate;
  const avgTurnsSmart = totalTurnsSmart / seeds;
  const avgStageSmart = totalStageSmart / seeds;
  const modTriggersPerTurn = totalTurnsSmart > 0 ? totalModTriggers / totalTurnsSmart : 0;

  if (skillDelta <= 0.1) {
    warnings.push(`Low skill delta (${(skillDelta * 100).toFixed(1)}%)`);
  }
  if (crashes > 0) warnings.push(`Detected ${crashes} crash(es)`);
  if (softlocks > 0) warnings.push(`Detected ${softlocks} softlock(s)`);

  return {
    game: 'loop',
    seeds,
    randomWinRate,
    smartWinRate,
    skillDelta,
    avgTurnsSmart,
    avgStageSmart,
    modTriggersPerTurn,
    maxChain,
    uniqueWinningMods: winningMods.size,
    totalMods: LOOP_UPGRADE_IDS.length,
    crashes,
    softlocks,
    displacementBugFixed: dispCheck.ok,
    warnings,
  };
}

export function verifyLoopUpgrades(): UpgradeCheckResult {
  const failures: string[] = [];
  let passed = 0;

  for (let i = 0; i < LOOP_UPGRADE_IDS.length; i++) {
    const id = LOOP_UPGRADE_IDS[i];
    const out = runSingleBot(`UPG${String(i + 1).padStart(3, '0')}`, 'smart', [id]);
    if (out.crash || out.softlock || out.defeated <= 0) {
      failures.push(`${id}: crash=${out.crash} softlock=${out.softlock} defeated=${out.defeated}`);
    } else {
      passed++;
    }
  }

  const disp = testDisplacementBugFixed();
  if (!disp.ok) failures.push(`DISPLACEMENT_FIX: ${disp.reason}`);

  const rb = testRubberBandFreeCancel();
  if (!rb.ok) failures.push(`RUBBER_BAND_CANCEL: ${rb.reason}`);

  const ct = testCutThroughFreeCancel();
  if (!ct.ok) failures.push(`CUT_THROUGH_CANCEL: ${ct.reason}`);

  const cf = testChainFuseMultiHop();
  if (!cf.ok) failures.push(`CHAIN_FUSE_3HOP: ${cf.reason}`);

  return {
    total: LOOP_UPGRADE_IDS.length,
    passed,
    failures,
  };
}
