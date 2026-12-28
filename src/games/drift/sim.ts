import { dist } from '../../core/juice';
import { DriftEngine } from './DriftGame';
import { ARENA_CX, ARENA_CY, TOTAL_ROOMS } from './rooms';
import { DRIFT_UPGRADES } from './upgrades';

export interface SimResult {
  won: boolean;
  roomsCleared: number;
  totalRooms: number;
  defeatedCount: number;
  seconds: number;
  maxRoomSeconds: number;
  nanFound: boolean;
  softlock: boolean;
  error?: string;
}

export interface UpgradeVerifyResult {
  ok: boolean;
  checked: number;
  failures: Array<{ id: string; reason: string }>;
}

function hasNaN(engine: DriftEngine): boolean {
  const p = engine.player;
  if (!Number.isFinite(p.x) || !Number.isFinite(p.y) || !Number.isFinite(p.vx) || !Number.isFinite(p.vy) || !Number.isFinite(p.hp)) {
    return true;
  }
  if (!Number.isFinite(engine.ghostX) || !Number.isFinite(engine.ghostY)) return true;
  for (const e of engine.enemies) {
    if (!Number.isFinite(e.x) || !Number.isFinite(e.y) || !Number.isFinite(e.vx) || !Number.isFinite(e.vy) || !Number.isFinite(e.hp)) {
      return true;
    }
  }
  for (const b of engine.bolts) {
    if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.vx) || !Number.isFinite(b.vy)) {
      return true;
    }
  }
  for (const o of engine.enemyOrbs) {
    if (!Number.isFinite(o.x) || !Number.isFinite(o.y) || !Number.isFinite(o.vx) || !Number.isFinite(o.vy)) {
      return true;
    }
  }
  for (const c of engine.crystals) {
    if (!Number.isFinite(c.x) || !Number.isFinite(c.y) || !Number.isFinite(c.hp)) {
      return true;
    }
  }
  for (const pip of engine.pips) {
    if (!Number.isFinite(pip.x) || !Number.isFinite(pip.y) || !Number.isFinite(pip.vx) || !Number.isFinite(pip.vy)) {
      return true;
    }
  }
  for (const a of engine.anchors) {
    if (!Number.isFinite(a.x) || !Number.isFinite(a.y)) return true;
  }
  for (const w of engine.pulseWaves) {
    if (!Number.isFinite(w.x) || !Number.isFinite(w.y) || !Number.isFinite(w.r)) return true;
  }
  return false;
}

function chooseBotInput(engine: DriftEngine, time: number): { x: number; y: number } {
  const p = engine.player;
  let vx = 0;
  let vy = 0;

  // Periodic gentle reversal when snap_dash is owned so snap dash actually fires during sim tests!
  if (engine.hasUpgrade('snap_dash') && Math.sin(time * 2.2) > 0.85) {
    vx -= p.smoothDirX * 1.4;
    vy -= p.smoothDirY * 1.4;
  }

  // Gentle circular drift around arena center
  const orbitA = time * 0.72;
  const targetX = ARENA_CX + Math.cos(orbitA) * 96;
  const targetY = ARENA_CY + 52 + Math.sin(orbitA) * 96;
  const dxC = targetX - p.x;
  const dyC = targetY - p.y;
  const dC = Math.hypot(dxC, dyC);
  if (dC > 1) {
    vx += (dxC / dC) * 0.75;
    vy += (dyC / dC) * 0.75;
  }

  // Avoid nearby enemies and boss petals
  for (const e of engine.enemies) {
    const d = dist(p.x, p.y, e.x, e.y);
    const dangerR = e.kind === 'boss' ? 140 : 95;
    if (d < dangerR && d > 0.01) {
      const w = Math.pow(1 - d / dangerR, 1.5) * (e.kind === 'boss' ? 2.4 : 2.1);
      vx += ((p.x - e.x) / d) * w;
      vy += ((p.y - e.y) / d) * w;
    }
    if (e.kind === 'boss') {
      for (const pet of engine.getBossPetalPositions(e)) {
        const dp = dist(p.x, p.y, pet.x, pet.y);
        if (dp < 60 && dp > 0.01) {
          vx += ((p.x - pet.x) / dp) * 2.5;
          vy += ((p.y - pet.y) / dp) * 2.5;
        }
      }
    }
  }

  // Avoid enemy orbs
  for (const o of engine.enemyOrbs) {
    const d = dist(p.x, p.y, o.x, o.y);
    if (d < 68 && d > 0.01) {
      const w = (1 - d / 68) * 2.6;
      vx += ((p.x - o.x) / d) * w;
      vy += ((p.y - o.y) / d) * w;
    }
  }

  // Pull toward nearby combo pips when safe
  for (const pip of engine.pips) {
    const d = dist(p.x, p.y, pip.x, pip.y);
    if (d < 120 && d > 0.01) {
      vx += ((pip.x - p.x) / d) * 0.35;
      vy += ((pip.y - p.y) / d) * 0.35;
    }
  }

  // Softly lean toward Calm Shrine when no immediate danger
  const ds = dist(p.x, p.y, engine.shrine.x, engine.shrine.y);
  if (ds > engine.shrine.r * 0.5 && ds < 140) {
    vx += ((engine.shrine.x - p.x) / ds) * 0.25;
    vy += ((engine.shrine.y - p.y) / ds) * 0.25;
  }

  const len = Math.hypot(vx, vy);
  if (len < 1e-4) return { x: 0, y: 0 };
  return { x: vx / Math.max(1, len), y: vy / Math.max(1, len) };
}

export function simulateDrift(seed: number, forcedUpgrades?: string[]): SimResult {
  const dt = 1 / 60;
  const maxSteps = 60 * 240; // 4 minutes hard cap
  let nanFound = false;
  let softlock = false;

  try {
    const engine = new DriftEngine(seed);
    if (forcedUpgrades) {
      for (const id of forcedUpgrades) {
        engine.applyUpgrade(id);
      }
    }

    let forcedQueue = forcedUpgrades ? forcedUpgrades.slice() : [];
    let steps = 0;

    while (steps < maxSteps && (engine.phase === 'playing' || engine.phase === 'upgrade')) {
      if (engine.phase === 'upgrade') {
        const nextForced = forcedQueue.find((id) => !engine.hasUpgrade(id));
        const pick =
          nextForced ??
          engine.offeredChoices[0]?.id ??
          DRIFT_UPGRADES.find((u) => !engine.hasUpgrade(u.id))?.id ??
          'boomerang';
        engine.applyUpgrade(pick);
        continue;
      }

      const inp = chooseBotInput(engine, steps * dt);
      engine.setInput(inp.x, inp.y);
      engine.step(dt);
      engine.drainEvents();

      if (hasNaN(engine)) {
        nanFound = true;
        break;
      }

      if (engine.roomElapsed > 95) {
        softlock = true;
        break;
      }

      steps++;
    }

    if (steps >= maxSteps) {
      softlock = true;
    }

    return {
      won: engine.phase === 'won',
      roomsCleared: engine.roomsCleared,
      totalRooms: TOTAL_ROOMS,
      defeatedCount: engine.defeatedCount,
      seconds: Number(engine.totalSeconds.toFixed(2)),
      maxRoomSeconds: Number(engine.maxRoomSeconds.toFixed(2)),
      nanFound,
      softlock,
    };
  } catch (err) {
    return {
      won: false,
      roomsCleared: 0,
      totalRooms: TOTAL_ROOMS,
      defeatedCount: 0,
      seconds: 0,
      maxRoomSeconds: 0,
      nanFound,
      softlock: true,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function verifyDriftUpgrades(): UpgradeVerifyResult {
  const failures: Array<{ id: string; reason: string }> = [];
  for (let i = 0; i < DRIFT_UPGRADES.length; i++) {
    const u = DRIFT_UPGRADES[i];
    const seed = 4100 + i * 37;
    const res = simulateDrift(seed, [u.id]);
    if (res.error) {
      failures.push({ id: u.id, reason: `error: ${res.error}` });
    } else if (res.nanFound) {
      failures.push({ id: u.id, reason: 'NaN detected' });
    } else if (res.softlock) {
      failures.push({ id: u.id, reason: `softlock (maxRoom=${res.maxRoomSeconds}s)` });
    } else if (res.roomsCleared < 1) {
      failures.push({ id: u.id, reason: 'did not clear room 1' });
    }
  }
  return {
    ok: failures.length === 0,
    checked: DRIFT_UPGRADES.length,
    failures,
  };
}
