import { createRng, dist } from '../../core/juice';
import {
  ARENA,
  clampToArena,
  LoopEngine,
  pointToSegmentDist,
  TOTAL_ROOMS,
  type Vec2,
} from './rooms';
import { LOOP_UPGRADE_IDS } from './upgrades';

export interface LoopSimResult {
  won: boolean;
  roomsCleared: number;
  totalRooms: number;
  defeatedCount: number;
  turns: number;
  nanFound: boolean;
  softlock: boolean;
  error?: string;
}

export interface LoopUpgradeCheck {
  upgradeId: string;
  ok: boolean;
  result: LoopSimResult;
}

function makeCircleStroke(cx: number, cy: number, radius: number, segments = 14): Vec2[] {
  const pts: Vec2[] = [];
  for (let i = 0; i <= segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const p = clampToArena(cx + Math.cos(a) * radius, cy + Math.sin(a) * radius, 8);
    pts.push(p);
  }
  return pts;
}

function findSafeDodgeSpot(engine: LoopEngine, botRng: ReturnType<typeof createRng>): Vec2 {
  const alive = engine.livingEnemies();
  let best = { x: ARENA.x + ARENA.w / 2, y: ARENA.y + ARENA.h - 85 };
  let bestScore = -1e9;
  for (let i = 0; i < 18; i++) {
    const cand = {
      x: botRng.range(ARENA.x + 48, ARENA.x + ARENA.w - 48),
      y: botRng.range(ARENA.y + 70, ARENA.y + ARENA.h - 60),
    };
    let minD = 1e9;
    let inDangerLane = false;
    for (const e of alive) {
      const dd = dist(cand.x, cand.y, e.x, e.y);
      if (dd < minD) minD = dd;
      if (e.intent.kind === 'slam' || e.intent.kind === 'charge') {
        const endX = e.x + Math.cos(e.intent.angle) * e.intent.len;
        const endY = e.y + Math.sin(e.intent.angle) * e.intent.len;
        if (pointToSegmentDist(cand.x, cand.y, e.x, e.y, endX, endY) < 48) {
          inDangerLane = true;
        }
      }
    }
    const score = minD - (inDangerLane ? 180 : 0);
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }
  return best;
}

function playerInImmediateDanger(engine: LoopEngine): boolean {
  const px = engine.player.x;
  const py = engine.player.y;
  for (const e of engine.livingEnemies()) {
    if (e.intent.kind === 'step') {
      if (dist(e.intent.tx, e.intent.ty, px, py) <= e.r + 22) return true;
    } else if (e.intent.kind === 'charge') {
      if (pointToSegmentDist(px, py, e.x, e.y, e.intent.tx, e.intent.ty) <= e.r + 20) return true;
    } else if (e.intent.kind === 'slam') {
      const endX = e.x + Math.cos(e.intent.angle) * e.intent.len;
      const endY = e.y + Math.sin(e.intent.angle) * e.intent.len;
      if (pointToSegmentDist(px, py, e.x, e.y, endX, endY) <= e.intent.width * 0.5 + 18) return true;
    }
  }
  return false;
}

export function simulateLoop(seed: number, forcedUpgrades?: string[]): LoopSimResult {
  const botRng = createRng((seed ^ 0x51f15e5) >>> 0);
  const engine = new LoopEngine();

  try {
    engine.startNewRun(seed);
    if (forcedUpgrades && forcedUpgrades.length > 0) {
      for (const id of forcedUpgrades) {
        engine.forceAddUpgrade(id);
      }
    }

    const maxTurns = 110;
    let nanFound = false;
    let softlock = false;
    let stallCount = 0;

    while (engine.phase !== 'won' && engine.phase !== 'lost' && engine.turns < maxTurns) {
      if (engine.phase === 'offer') {
        const pick =
          engine.offeredChoices.length > 0
            ? botRng.pick(engine.offeredChoices).id
            : LOOP_UPGRADE_IDS[0];
        engine.applyUpgrade(pick);
        continue;
      }

      const alive = engine.livingEnemies();
      if (alive.length === 0) {
        softlock = true;
        break;
      }

      let stroke: Vec2[];

      // Exercise special upgrades occasionally so every code path gets hit
      if (engine.has('bubble_shield') && !engine.playerShield && botRng.chance(0.28)) {
        stroke = makeCircleStroke(engine.player.x, engine.player.y, 28, 12);
      } else if (engine.has('rubber_band') && botRng.chance(0.22)) {
        const t = botRng.pick(alive);
        const a = botRng.range(0, Math.PI * 2);
        stroke = [
          clampToArena(t.x - Math.cos(a) * 55, t.y - Math.sin(a) * 55, 10),
          clampToArena(t.x + Math.cos(a) * 55, t.y + Math.sin(a) * 55, 10),
        ];
      } else if (playerInImmediateDanger(engine) && botRng.chance(0.42)) {
        const spot = findSafeDodgeSpot(engine, botRng);
        stroke = makeCircleStroke(spot.x, spot.y, 28, 12);
      } else {
        // Look for a close pair of enemies to multi-loop!
        let bestPair: [typeof alive[0], typeof alive[0]] | null = null;
        let bestPairD = 92;
        for (let i = 0; i < alive.length; i++) {
          for (let j = i + 1; j < alive.length; j++) {
            const d = dist(alive[i].x, alive[i].y, alive[j].x, alive[j].y);
            if (d < bestPairD) {
              bestPairD = d;
              bestPair = [alive[i], alive[j]];
            }
          }
        }

        if (bestPair && botRng.chance(0.88)) {
          const cx = (bestPair[0].x + bestPair[1].x) * 0.5;
          const cy = (bestPair[0].y + bestPair[1].y) * 0.5;
          const rad = Math.min(72, Math.max(40, bestPairD * 0.5 + 24));
          stroke = makeCircleStroke(cx, cy, rad, 14);
        } else {
          // Circle closest or boss-priority enemy
          const target = botRng.chance(0.8)
            ? alive.reduce((best, e) => {
                const db = dist(best.x, best.y, engine.player.x, engine.player.y);
                const de = dist(e.x, e.y, engine.player.x, engine.player.y);
                return de < db ? e : best;
              }, alive[0])
            : botRng.pick(alive);
          const rad = Math.max(30, target.r + 18);
          const cx = target.x + botRng.range(-4, 4);
          const cy = target.y + botRng.range(-4, 4);
          stroke = makeCircleStroke(cx, cy, rad, 13);
        }
      }

      const res = engine.submitStroke(stroke);
      if (!res.consumedTurn) {
        stallCount++;
        if (stallCount > 12) {
          softlock = true;
          break;
        }
      } else {
        stallCount = 0;
      }

      if (engine.hasNaN()) {
        nanFound = true;
        break;
      }
    }

    if (engine.phase !== 'won' && engine.phase !== 'lost' && engine.turns >= maxTurns) {
      softlock = true;
    }

    const won = engine.phase === 'won';
    return {
      won,
      roomsCleared: won ? TOTAL_ROOMS : engine.roomIndex,
      totalRooms: TOTAL_ROOMS,
      defeatedCount: engine.defeatedCount,
      turns: engine.turns,
      nanFound,
      softlock,
    };
  } catch (err) {
    return {
      won: false,
      roomsCleared: engine.roomIndex,
      totalRooms: TOTAL_ROOMS,
      defeatedCount: engine.defeatedCount,
      turns: engine.turns,
      nanFound: false,
      softlock: true,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function verifyLoopUpgrades(): { allOk: boolean; checks: LoopUpgradeCheck[] } {
  const checks: LoopUpgradeCheck[] = [];
  for (let i = 0; i < LOOP_UPGRADE_IDS.length; i++) {
    const id = LOOP_UPGRADE_IDS[i];
    const result = simulateLoop(7100 + i * 41, [id]);
    const ok = !result.error && !result.nanFound && !result.softlock && result.defeatedCount > 0;
    checks.push({ upgradeId: id, ok, result });
  }
  return {
    allOk: checks.every((c) => c.ok),
    checks,
  };
}
