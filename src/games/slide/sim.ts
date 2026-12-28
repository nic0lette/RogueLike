import { createRng } from '../../core/juice';
import {
  ALL_DIRS,
  checkRoomReachability,
  DIR_VEC,
  generateSlideRoom,
  GRID_SIZE,
  inBounds,
  SlideEngine,
  TOTAL_ROOMS,
  type Dir,
  type Pos,
} from './rooms';
import { SLIDE_UPGRADES } from './upgrades';

export interface SlideSimResult {
  won: boolean;
  roomsCleared: number;
  totalRooms: number;
  defeatedCount: number;
  turns: number;
  unreachableRooms: number;
  nanFound: boolean;
  softlock: boolean;
  error?: string;
}

export interface SlideVerifyResult {
  ok: boolean;
  seedsTested: number;
  upgradesTested: number;
  unreachableRooms: number;
  nanFound: number;
  exceptions: string[];
  upgradeStats: Record<string, { runs: number; totalDefeated: number; totalRoomsCleared: number }>;
}

function hasNaNState(engine: SlideEngine): boolean {
  if (!Number.isFinite(engine.player.x) || !Number.isFinite(engine.player.y)) return true;
  if (!Number.isFinite(engine.hp) || !Number.isFinite(engine.maxHp)) return true;
  if (!Number.isFinite(engine.turns) || !Number.isFinite(engine.defeatedCount)) return true;
  for (const e of engine.enemies) {
    if (!Number.isFinite(e.x) || !Number.isFinite(e.y) || !Number.isFinite(e.hp)) return true;
  }
  for (const b of engine.bombs) {
    if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.fuse)) return true;
  }
  return false;
}

function collectDangerTiles(engine: SlideEngine): Set<string> {
  const danger = new Set<string>();
  const key = (p: Pos) => `${p.x},${p.y}`;
  for (const e of engine.enemies) {
    const it = e.intent;
    if (it.kind === 'fire_laser' || it.kind === 'boss_slam') {
      for (const t of it.tiles) danger.add(key(t));
    } else if (it.kind === 'step' || it.kind === 'leap') {
      danger.add(key(it.to));
    }
  }
  return danger;
}

function cloneEngineForLookahead(src: SlideEngine): SlideEngine {
  const copy = new SlideEngine(createRng(1));
  copy.roomIndex = src.roomIndex;
  copy.tiles = src.tiles.map((row) => row.slice());
  copy.player = { ...src.player };
  copy.hp = src.hp;
  copy.maxHp = src.maxHp;
  copy.enemies = src.enemies.map((e) => ({
    ...e,
    laserDir: e.laserDir ? { ...e.laserDir } : null,
    intent:
      e.intent.kind === 'step' || e.intent.kind === 'leap'
        ? { ...e.intent, to: { ...e.intent.to } }
        : e.intent.kind === 'aim_laser' || e.intent.kind === 'fire_laser'
          ? { ...e.intent, dir: { ...e.intent.dir }, tiles: e.intent.tiles.map((t) => ({ ...t })) }
          : e.intent.kind === 'boss_slam'
            ? { ...e.intent, tiles: e.intent.tiles.map((t) => ({ ...t })) }
            : { kind: 'none' },
  }));
  copy.bombs = src.bombs.map((b) => ({ ...b }));
  copy.upgrades = new Set(src.upgrades);
  copy.ownedUpgradeDefs = src.ownedUpgradeDefs.slice();
  copy.phase = src.phase;
  copy.turns = src.turns;
  copy.defeatedCount = src.defeatedCount;
  copy.roomsCleared = src.roomsCleared;
  copy.isBossRoom = src.isBossRoom;
  return copy;
}

function chooseSmartDir(
  engine: SlideEngine,
  recentStates: Map<string, number>,
  prevAction: Dir | 'wait' | null
): Dir | 'wait' | null {
  const validDirs = engine.getValidDirs();
  if (validDirs.length === 0) return null;

  const candidates: Array<Dir | 'wait'> = [...validDirs, 'wait'];
  const dangerNow = collectDangerTiles(engine);
  const startHp = engine.hp;
  const startEnemies = engine.enemies.length;
  const startEnemyHp = engine.enemies.reduce((acc, e) => acc + e.hp, 0);

  let bestAction: Dir | 'wait' = validDirs[0];
  let bestScore = -Infinity;

  for (const action of candidates) {
    const sim = cloneEngineForLookahead(engine);
    const res = action === 'wait' ? sim.performWait() : sim.performSlide(action);
    if (!res.moved) continue;

    const hpDelta = sim.hp - startHp; // negative if hurt
    const kills = startEnemies - sim.enemies.length;
    const dmgDealt = startEnemyHp - sim.enemies.reduce((acc, e) => acc + e.hp, 0);

    let score = 0;
    if (res.roomCleared) score += 200;
    score += kills * 55;
    score += dmgDealt * 25;
    score += hpDelta * 55;
    if (res.hitSlam) score += 12;

    if (action === 'wait') {
      // Mild penalty so the bot prefers progress over stalling, stronger for consecutive waits
      score -= prevAction === 'wait' ? 18 : 2;
    }

    // Anti-oscillation penalty for revisiting exact board position without dealing damage
    const stateSig = `${sim.player.x},${sim.player.y}|${sim.enemies
      .map((e) => `${e.id}:${e.x},${e.y}`)
      .join(';')}`;
    const seenCount = recentStates.get(stateSig) ?? 0;
    if (dmgDealt === 0 && seenCount > 0) {
      score -= seenCount * 30;
    }

    // Prefer moving away from imminent hazard even before full resolution
    const endKey = `${sim.player.x},${sim.player.y}`;
    if (dangerNow.has(endKey)) score -= 6;

    // Avoid bouncing between the exact same spot unless attacking or intentionally waiting
    if (
      action !== 'wait' &&
      sim.player.x === engine.player.x &&
      sim.player.y === engine.player.y &&
      dmgDealt === 0
    ) {
      score -= 12;
    }

    // Small distance tie-breaker: BFS shortest path around walls to nearest enemy
    if (sim.enemies.length > 0) {
      let minBfs = 99;
      let aligned = false;
      const enemyKeys = new Set<string>();
      for (const e of sim.enemies) {
        if (e.x === sim.player.x || e.y === sim.player.y) aligned = true;
        enemyKeys.add(`${e.x},${e.y}`);
        if (e.kind === 'boss') {
          enemyKeys.add(`${e.x + 1},${e.y}`);
          enemyKeys.add(`${e.x},${e.y + 1}`);
          enemyKeys.add(`${e.x + 1},${e.y + 1}`);
        }
      }
      const q: Array<{ x: number; y: number; d: number }> = [{ x: sim.player.x, y: sim.player.y, d: 0 }];
      const seen = new Set<string>([`${sim.player.x},${sim.player.y}`]);
      while (q.length > 0) {
        const cur = q.shift()!;
        if (enemyKeys.has(`${cur.x},${cur.y}`)) {
          minBfs = cur.d;
          break;
        }
        for (const dKey of ALL_DIRS) {
          const dv = DIR_VEC[dKey];
          const nx = cur.x + dv.x;
          const ny = cur.y + dv.y;
          if (!inBounds(nx, ny)) continue;
          const t = sim.tiles[ny][nx];
          if (t === 'wall') continue;
          const k = `${nx},${ny}`;
          if (seen.has(k)) continue;
          seen.add(k);
          q.push({ x: nx, y: ny, d: cur.d + 1 });
        }
      }
      if (aligned) score += 6;
      score += Math.max(0, 12 - minBfs) * 1.4;
    }

    // Lightweight 2-ply lookahead when 1st move deals no damage so the bot plans 2-move approaches
    if (dmgDealt === 0 && sim.phase === 'playing') {
      const nextHp = sim.hp;
      const nextEnemies = sim.enemies.length;
      const nextEnemyHp = sim.enemies.reduce((acc, e) => acc + e.hp, 0);
      let best2 = -Infinity;
      const followups: Array<Dir | 'wait'> = [...sim.getValidDirs(), 'wait'];
      for (const f of followups) {
        const sim2 = cloneEngineForLookahead(sim);
        const r2 = f === 'wait' ? sim2.performWait() : sim2.performSlide(f);
        if (!r2.moved) continue;
        const k2 = nextEnemies - sim2.enemies.length;
        const d2 = nextEnemyHp - sim2.enemies.reduce((acc, e) => acc + e.hp, 0);
        const h2 = sim2.hp - nextHp;
        let s2 = 0;
        if (r2.roomCleared) s2 += 200;
        s2 += k2 * 55 + d2 * 25 + h2 * 55;
        if (r2.hitSlam) s2 += 12;
        if (f === 'wait') s2 -= 4;
        if (s2 > best2) best2 = s2;
      }
      if (best2 > -Infinity) {
        score += 0.45 * best2;
      }
    }

    // Deterministic slight jitter for variety
    score += engine.rng.range(0, 0.8);

    if (score > bestScore) {
      bestScore = score;
      bestAction = action;
    }
  }

  return bestAction;
}

function stateKeyForBfs(eng: SlideEngine): string {
  return `${eng.player.x},${eng.player.y}|${eng.enemies
    .map((e) => `${e.id}:${e.x},${e.y}:${e.hp}:${e.restTurns}:${e.laserPhase}`)
    .join(';')}`;
}

function findDamagingActionBfs(engine: SlideEngine, allowRisky: boolean): Dir | 'wait' | null {
  const startHp = engine.hp;
  const startEnemyHp = engine.enemies.reduce((acc, e) => acc + e.hp, 0);
  const visited = new Set<string>([stateKeyForBfs(engine)]);
  const queue: Array<{ sim: SlideEngine; firstAction: Dir | 'wait' | null; depth: number }> = [
    { sim: cloneEngineForLookahead(engine), firstAction: null, depth: 0 },
  ];
  let expanded = 0;

  while (queue.length > 0 && expanded < 450) {
    const node = queue.shift()!;
    if (node.depth >= 5) continue;
    expanded++;

    const acts: Array<Dir | 'wait'> = [...node.sim.getValidDirs(), 'wait'];
    for (const act of acts) {
      const next = cloneEngineForLookahead(node.sim);
      const r = act === 'wait' ? next.performWait() : next.performSlide(act);
      if (!r.moved) continue;
      if (next.phase === 'lost') continue;
      if (allowRisky ? next.hp < 1 : next.hp < startHp - 1) continue;

      const first = node.firstAction ?? act;
      const nextEnemyHp = next.enemies.reduce((acc, e) => acc + e.hp, 0);
      if (r.roomCleared || nextEnemyHp < startEnemyHp) {
        return first;
      }

      if (next.phase === 'playing' && node.depth + 1 < 5) {
        const k = stateKeyForBfs(next);
        if (!visited.has(k)) {
          visited.add(k);
          queue.push({ sim: next, firstAction: first, depth: node.depth + 1 });
        }
      }
    }
  }
  return null;
}

export function simulateSlide(seed: number, forcedUpgrades: string[] = []): SlideSimResult {
  let unreachableRooms = 0;
  let nanFound = false;
  let softlock = false;

  try {
    const rng = createRng(seed);
    const engine = new SlideEngine(rng);
    engine.startRun(forcedUpgrades);

    if (!engine.lastRoomReachability.reachable) unreachableRooms++;
    if (hasNaNState(engine)) nanFound = true;

    const maxTotalTurns = 280;
    let roomTurns = 0;
    const maxRoomTurns = 110;
    const recentStates = new Map<string, number>();
    let prevAction: Dir | 'wait' | null = null;
    let turnsSinceDamage = 0;

    while (engine.phase === 'playing' && engine.turns < maxTotalTurns) {
      const enemyHpBefore = engine.enemies.reduce((acc, e) => acc + e.hp, 0);
      let action: Dir | 'wait' | null = null;
      if (turnsSinceDamage >= 6) {
        action = findDamagingActionBfs(engine, turnsSinceDamage >= 12);
      }
      if (!action) {
        action = chooseSmartDir(engine, recentStates, prevAction);
      }
      if (!action) {
        softlock = true;
        break;
      }

      const res = action === 'wait' ? engine.performWait() : engine.performSlide(action);
      prevAction = action;
      roomTurns++;
      const enemyHpAfter = engine.enemies.reduce((acc, e) => acc + e.hp, 0);
      turnsSinceDamage = res.roomCleared || enemyHpAfter < enemyHpBefore ? 0 : turnsSinceDamage + 1;

      const sig = `${engine.player.x},${engine.player.y}|${engine.enemies
        .map((e) => `${e.id}:${e.x},${e.y}`)
        .join(';')}`;
      recentStates.set(sig, (recentStates.get(sig) ?? 0) + 1);

      if (hasNaNState(engine)) {
        nanFound = true;
        break;
      }

      if (!res.moved) {
        // Fallback try any other valid direction
        const alt = ALL_DIRS.find((d) => d !== action && engine.canSlideDir(d));
        if (!alt) {
          softlock = true;
          break;
        }
        engine.performSlide(alt);
        prevAction = alt;
      }

      if (roomTurns > maxRoomTurns) {
        softlock = true;
        break;
      }

      if (res.phase === 'upgrade') {
        const choices = engine.getUpgradeChoices(3);
        if (choices.length > 0) {
          engine.advanceAfterUpgrade(choices[0].id);
        } else {
          engine.advanceAfterUpgrade(SLIDE_UPGRADES[0].id);
        }
        roomTurns = 0;
        turnsSinceDamage = 0;
        recentStates.clear();
        prevAction = null;
        if (!engine.lastRoomReachability.reachable) unreachableRooms++;
        if (hasNaNState(engine)) {
          nanFound = true;
          break;
        }
      }
    }

    return {
      won: engine.phase === 'won',
      roomsCleared: engine.roomsCleared,
      totalRooms: TOTAL_ROOMS,
      defeatedCount: engine.defeatedCount,
      turns: engine.turns,
      unreachableRooms,
      nanFound,
      softlock,
    };
  } catch (err) {
    return {
      won: false,
      roomsCleared: 0,
      totalRooms: TOTAL_ROOMS,
      defeatedCount: 0,
      turns: 0,
      unreachableRooms,
      nanFound,
      softlock: true,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function verifySlideUpgrades(): SlideVerifyResult {
  const exceptions: string[] = [];
  let unreachableRooms = 0;
  let nanFound = 0;
  const seedsTested = 30;
  const upgradeStats: Record<string, { runs: number; totalDefeated: number; totalRoomsCleared: number }> = {};

  // 1. BFS reachability across 30 seeds x all 6 rooms
  for (let s = 1; s <= seedsTested; s++) {
    const rng = createRng(s * 7919 + 13);
    for (let r = 0; r < TOTAL_ROOMS; r++) {
      try {
        const room = generateSlideRoom(r, rng);
        const check = checkRoomReachability(room);
        if (!check.reachable) unreachableRooms++;
        if (
          room.tiles.length !== GRID_SIZE ||
          room.tiles.some((row) => row.length !== GRID_SIZE)
        ) {
          exceptions.push(`Invalid grid size at seed=${s} room=${r}`);
        }
      } catch (err) {
        exceptions.push(`Room gen seed=${s} room=${r}: ${err instanceof Error ? err.message : String(err)}`);
      }
    }
  }

  // 2. Force every single one of the 12 upgrades individually
  for (let i = 0; i < SLIDE_UPGRADES.length; i++) {
    const up = SLIDE_UPGRADES[i];
    upgradeStats[up.id] = { runs: 0, totalDefeated: 0, totalRoomsCleared: 0 };
    for (let k = 0; k < 3; k++) {
      const res = simulateSlide(1000 + i * 97 + k * 31, [up.id]);
      upgradeStats[up.id].runs++;
      upgradeStats[up.id].totalDefeated += res.defeatedCount;
      upgradeStats[up.id].totalRoomsCleared += res.roomsCleared;
      if (res.error) exceptions.push(`Upgrade ${up.id} seed ${k}: ${res.error}`);
      if (res.nanFound) nanFound++;
      unreachableRooms += res.unreachableRooms;
    }
  }

  // 3. Test synergistic combos
  const combos = [
    ['bulldoze', 'chain_pop'],
    ['pierce', 'wake_wave'],
    ['wrap_board', 'clone_shadow'],
    ['swap_step', 'trail_bombs'],
    ['double_bounce', 'corner_spark'],
    ['cross_pulse', 'magnet_land'],
    SLIDE_UPGRADES.map((u) => u.id), // kitchen sink synergy stress test!
  ];
  for (let c = 0; c < combos.length; c++) {
    const res = simulateSlide(5000 + c * 113, combos[c]);
    if (res.error) exceptions.push(`Combo ${combos[c].join('+')}: ${res.error}`);
    if (res.nanFound) nanFound++;
    unreachableRooms += res.unreachableRooms;
  }

  return {
    ok: exceptions.length === 0 && unreachableRooms === 0 && nanFound === 0,
    seedsTested,
    upgradesTested: SLIDE_UPGRADES.length,
    unreachableRooms,
    nanFound,
    exceptions,
    upgradeStats,
  };
}
