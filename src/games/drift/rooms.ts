import { clamp, dist, type Rng } from '../../core/juice';

export const TOTAL_ROOMS = 5;
export const SPAWN_WARN_TIME = 1.0;

export const ARENA = {
  x: 16,
  y: 16,
  w: 358,
  h: 528,
} as const;

export const ARENA_CX = ARENA.x + ARENA.w / 2;
export const ARENA_CY = ARENA.y + ARENA.h / 2;

export type EnemyKind = 'drifter' | 'pacer' | 'swarmlet' | 'pulsar' | 'boss';

export interface BouncePillar {
  x: number;
  y: number;
  r: number;
}

export interface WindCurrent {
  x: number;
  y: number;
  w: number;
  h: number;
  dx: number; // unit direction X
  dy: number; // unit direction Y
  strength: number; // px/s gentle nudge
}

export interface PopCrystalSeed {
  x: number;
  y: number;
}

export interface CalmShrine {
  x: number;
  y: number;
  r: number;
}

export interface SpawnEvent {
  time: number;
  kind: EnemyKind;
  x: number;
  y: number;
}

export interface RoomLayout {
  index: number; // 0..4
  name: string;
  duration: number; // calm wave survival duration in seconds (ignored for boss kill condition)
  isBoss: boolean;
  playerStart: { x: number; y: number };
  pillars: BouncePillar[];
  currents: WindCurrent[];
  crystals: PopCrystalSeed[];
  shrine: CalmShrine;
  spawns: SpawnEvent[];
}

export const ENEMY_STATS: Record<
  EnemyKind,
  { hp: number; r: number; speed: number; pips: number }
> = {
  drifter: { hp: 2, r: 12, speed: 56, pips: 1 },
  pacer: { hp: 4, r: 14, speed: 42, pips: 2 },
  swarmlet: { hp: 1, r: 9, speed: 74, pips: 1 },
  pulsar: { hp: 3, r: 13, speed: 34, pips: 2 },
  boss: { hp: 30, r: 30, speed: 30, pips: 5 },
};

function isSpotClear(
  x: number,
  y: number,
  minPad: number,
  pillars: BouncePillar[],
  playerStart: { x: number; y: number },
  minPlayerDist: number
): boolean {
  if (
    x < ARENA.x + minPad ||
    x > ARENA.x + ARENA.w - minPad ||
    y < ARENA.y + minPad ||
    y > ARENA.y + ARENA.h - minPad
  ) {
    return false;
  }
  if (dist(x, y, playerStart.x, playerStart.y) < minPlayerDist) return false;
  for (const p of pillars) {
    if (dist(x, y, p.x, p.y) < p.r + minPad + 10) return false;
  }
  return true;
}

function pickClearSpot(
  rng: Rng,
  pillars: BouncePillar[],
  playerStart: { x: number; y: number },
  opts?: { yMin?: number; yMax?: number; pad?: number; minPlayerDist?: number }
): { x: number; y: number } {
  const pad = opts?.pad ?? 28;
  const minPlayerDist = opts?.minPlayerDist ?? 115;
  const yMin = opts?.yMin ?? ARENA.y + pad;
  const yMax = opts?.yMax ?? ARENA.y + ARENA.h - pad;

  for (let i = 0; i < 40; i++) {
    const x = rng.range(ARENA.x + pad, ARENA.x + ARENA.w - pad);
    const y = rng.range(yMin, yMax);
    if (isSpotClear(x, y, pad, pillars, playerStart, minPlayerDist)) {
      return { x, y };
    }
  }
  // Safe fallback near top corners
  const sx = rng.chance(0.5) ? ARENA.x + 56 : ARENA.x + ARENA.w - 56;
  const sy = clamp(yMin + 30, ARENA.y + 44, ARENA.y + 150);
  return { x: sx, y: sy };
}

function addSwarmTrio(
  spawns: SpawnEvent[],
  time: number,
  rng: Rng,
  pillars: BouncePillar[],
  playerStart: { x: number; y: number }
): void {
  const center = pickClearSpot(rng, pillars, playerStart, {
    pad: 40,
    minPlayerDist: 120,
    yMax: ARENA_CY + 70,
  });
  const baseAngle = rng.range(0, Math.PI * 2);
  for (let i = 0; i < 3; i++) {
    const a = baseAngle + (i * Math.PI * 2) / 3;
    const tx = clamp(center.x + Math.cos(a) * 18, ARENA.x + 26, ARENA.x + ARENA.w - 26);
    const ty = clamp(center.y + Math.sin(a) * 18, ARENA.y + 26, ARENA.y + ARENA.h - 26);
    spawns.push({ time: time + i * 0.12, kind: 'swarmlet', x: tx, y: ty });
  }
}

export function generateDriftRoom(roomIndex: number, rng: Rng): RoomLayout {
  const idx = clamp(roomIndex, 0, TOTAL_ROOMS - 1);
  const mirrorX = rng.chance(0.5) ? 1 : -1;

  if (idx === 0) {
    // Room 1: Soft Opening — open space, two gentle pillars, welcoming pop crystals
    const playerStart = { x: ARENA_CX, y: ARENA.y + ARENA.h * 0.68 };
    const pillars: BouncePillar[] = [
      { x: ARENA_CX - 82 * mirrorX, y: ARENA.y + 178, r: 22 },
      { x: ARENA_CX + 82 * mirrorX, y: ARENA.y + 292, r: 22 },
    ];
    const currents: WindCurrent[] = [];
    const shrine: CalmShrine = {
      x: ARENA_CX - 54 * mirrorX,
      y: ARENA.y + ARENA.h * 0.72,
      r: 42,
    };
    const crystals: PopCrystalSeed[] = [
      { x: ARENA_CX, y: ARENA.y + 140 },
      { x: ARENA_CX + 86 * mirrorX, y: ARENA.y + 188 },
      { x: ARENA_CX - 76 * mirrorX, y: ARENA.y + 340 },
    ];
    const spawns: SpawnEvent[] = [
      { time: 0.25, kind: 'drifter', x: ARENA_CX - 76, y: ARENA.y + 92 },
      { time: 0.4, kind: 'drifter', x: ARENA_CX + 76, y: ARENA.y + 92 },
      { time: 3.4, kind: 'drifter', x: ARENA_CX, y: ARENA.y + 72 },
    ];
    addSwarmTrio(spawns, 5.8, rng, pillars, playerStart);
    spawns.push(
      { time: 9.2, kind: 'drifter', ...pickClearSpot(rng, pillars, playerStart) },
      { time: 9.5, kind: 'drifter', ...pickClearSpot(rng, pillars, playerStart) },
      { time: 13.0, kind: 'pacer', ...pickClearSpot(rng, pillars, playerStart, { yMax: ARENA.y + 180 }) }
    );
    addSwarmTrio(spawns, 15.2, rng, pillars, playerStart);

    return {
      index: 0,
      name: 'Paper Meadow',
      duration: 22,
      isBoss: false,
      playerStart,
      pillars,
      currents,
      crystals,
      shrine,
      spawns: spawns.sort((a, b) => a.time - b.time),
    };
  }

  if (idx === 1) {
    // Room 2: Drift Current — broad horizontal breeze across the middle
    const playerStart = { x: ARENA_CX, y: ARENA.y + ARENA.h * 0.72 };
    const pillars: BouncePillar[] = [
      { x: ARENA_CX - 94 * mirrorX, y: ARENA.y + 146, r: 21 },
      { x: ARENA_CX + 94 * mirrorX, y: ARENA.y + 356, r: 21 },
    ];
    const currents: WindCurrent[] = [
      {
        x: ARENA.x + 10,
        y: ARENA_CY - 52,
        w: ARENA.w - 20,
        h: 96,
        dx: mirrorX,
        dy: 0,
        strength: 40,
      },
    ];
    const shrine: CalmShrine = {
      x: ARENA_CX + 62 * mirrorX,
      y: ARENA.y + ARENA.h * 0.76,
      r: 40,
    };
    const crystals: PopCrystalSeed[] = [
      { x: ARENA_CX - 64, y: ARENA_CY - 4 },
      { x: ARENA_CX + 64, y: ARENA_CY - 4 },
      { x: ARENA_CX, y: ARENA.y + 128 },
      { x: ARENA_CX - 66 * mirrorX, y: ARENA.y + 392 },
    ];
    const spawns: SpawnEvent[] = [
      { time: 0.25, kind: 'drifter', x: ARENA_CX - 96, y: ARENA.y + 84 },
      { time: 0.4, kind: 'drifter', x: ARENA_CX + 96, y: ARENA.y + 84 },
      { time: 2.8, kind: 'pacer', x: ARENA_CX, y: ARENA.y + 78 },
    ];
    addSwarmTrio(spawns, 5.4, rng, pillars, playerStart);
    spawns.push(
      { time: 8.6, kind: 'pulsar', ...pickClearSpot(rng, pillars, playerStart, { yMax: ARENA.y + 190 }) },
      { time: 9.2, kind: 'drifter', ...pickClearSpot(rng, pillars, playerStart) },
      { time: 12.6, kind: 'pacer', ...pickClearSpot(rng, pillars, playerStart, { yMax: ARENA.y + 210 }) },
      { time: 14.0, kind: 'drifter', ...pickClearSpot(rng, pillars, playerStart) }
    );
    addSwarmTrio(spawns, 15.8, rng, pillars, playerStart);

    return {
      index: 1,
      name: 'Breeze Lane',
      duration: 23,
      isBoss: false,
      playerStart,
      pillars,
      currents,
      crystals,
      shrine,
      spawns: spawns.sort((a, b) => a.time - b.time),
    };
  }

  if (idx === 2) {
    // Room 3: Pillar Garden — 4 rhythmic bounce pillars & vertical breeze
    const playerStart = { x: ARENA_CX, y: ARENA.y + ARENA.h * 0.74 };
    const pillars: BouncePillar[] = [
      { x: ARENA_CX - 84, y: ARENA_CY - 96, r: 22 },
      { x: ARENA_CX + 84, y: ARENA_CY - 96, r: 22 },
      { x: ARENA_CX - 84, y: ARENA_CY + 84, r: 22 },
      { x: ARENA_CX + 84, y: ARENA_CY + 84, r: 22 },
    ];
    const currents: WindCurrent[] = [
      {
        x: ARENA_CX - 46,
        y: ARENA.y + 24,
        w: 92,
        h: ARENA.h - 48,
        dx: 0,
        dy: rng.chance(0.5) ? -1 : 1,
        strength: 34,
      },
    ];
    const shrine: CalmShrine = {
      x: ARENA_CX,
      y: ARENA_CY - 6,
      r: 40,
    };
    const crystals: PopCrystalSeed[] = [
      { x: ARENA_CX - 118, y: ARENA_CY - 6 },
      { x: ARENA_CX + 118, y: ARENA_CY - 6 },
      { x: ARENA_CX, y: ARENA.y + 102 },
      { x: ARENA_CX, y: ARENA.y + ARENA.h - 102 },
    ];
    const spawns: SpawnEvent[] = [
      { time: 0.3, kind: 'drifter', x: ARENA_CX - 110, y: ARENA.y + 72 },
      { time: 0.45, kind: 'drifter', x: ARENA_CX + 110, y: ARENA.y + 72 },
      { time: 2.6, kind: 'pulsar', x: ARENA_CX, y: ARENA.y + 66 },
    ];
    addSwarmTrio(spawns, 5.2, rng, pillars, playerStart);
    spawns.push(
      { time: 8.4, kind: 'pacer', ...pickClearSpot(rng, pillars, playerStart, { yMax: ARENA.y + 180 }) },
      { time: 9.0, kind: 'drifter', ...pickClearSpot(rng, pillars, playerStart) },
      { time: 11.4, kind: 'pulsar', ...pickClearSpot(rng, pillars, playerStart, { yMax: ARENA.y + 200 }) }
    );
    addSwarmTrio(spawns, 13.6, rng, pillars, playerStart);
    spawns.push(
      { time: 16.0, kind: 'pacer', ...pickClearSpot(rng, pillars, playerStart) },
      { time: 16.4, kind: 'drifter', ...pickClearSpot(rng, pillars, playerStart) }
    );

    return {
      index: 2,
      name: 'Pillar Garden',
      duration: 24,
      isBoss: false,
      playerStart,
      pillars,
      currents,
      crystals,
      shrine,
      spawns: spawns.sort((a, b) => a.time - b.time),
    };
  }

  if (idx === 3) {
    // Room 4: Crosswind Arena — dual opposite currents & rich crystal chain pops
    const playerStart = { x: ARENA_CX, y: ARENA.y + ARENA.h * 0.72 };
    const pillars: BouncePillar[] = [
      { x: ARENA_CX, y: ARENA_CY - 8, r: 24 },
      { x: ARENA_CX - 102, y: ARENA.y + 150, r: 19 },
      { x: ARENA_CX + 102, y: ARENA.y + 370, r: 19 },
    ];
    const currents: WindCurrent[] = [
      {
        x: ARENA.x + 12,
        y: ARENA_CY - 128,
        w: ARENA.w - 24,
        h: 82,
        dx: mirrorX,
        dy: 0,
        strength: 42,
      },
      {
        x: ARENA.x + 12,
        y: ARENA_CY + 38,
        w: ARENA.w - 24,
        h: 82,
        dx: -mirrorX,
        dy: 0,
        strength: 42,
      },
    ];
    const shrine: CalmShrine = {
      x: ARENA_CX - 68 * mirrorX,
      y: ARENA.y + ARENA.h * 0.8,
      r: 40,
    };
    const crystals: PopCrystalSeed[] = [
      { x: ARENA_CX - 76, y: ARENA_CY - 86 },
      { x: ARENA_CX + 76, y: ARENA_CY - 86 },
      { x: ARENA_CX - 76, y: ARENA_CY + 78 },
      { x: ARENA_CX + 76, y: ARENA_CY + 78 },
      { x: ARENA_CX + 96 * mirrorX, y: ARENA.y + 120 },
    ];
    const spawns: SpawnEvent[] = [
      { time: 0.25, kind: 'pacer', x: ARENA_CX - 60, y: ARENA.y + 82 },
      { time: 0.45, kind: 'pulsar', x: ARENA_CX + 90, y: ARENA.y + 82 },
    ];
    addSwarmTrio(spawns, 3.6, rng, pillars, playerStart);
    spawns.push(
      { time: 6.8, kind: 'drifter', ...pickClearSpot(rng, pillars, playerStart) },
      { time: 7.2, kind: 'drifter', ...pickClearSpot(rng, pillars, playerStart) },
      { time: 10.2, kind: 'pulsar', ...pickClearSpot(rng, pillars, playerStart, { yMax: ARENA.y + 200 }) },
      { time: 11.4, kind: 'pacer', ...pickClearSpot(rng, pillars, playerStart, { yMax: ARENA.y + 210 }) }
    );
    addSwarmTrio(spawns, 13.8, rng, pillars, playerStart);
    spawns.push(
      { time: 16.4, kind: 'pulsar', ...pickClearSpot(rng, pillars, playerStart, { yMax: ARENA.y + 180 }) },
      { time: 16.8, kind: 'drifter', ...pickClearSpot(rng, pillars, playerStart) }
    );

    return {
      index: 3,
      name: 'Crosswind',
      duration: 25,
      isBoss: false,
      playerStart,
      pillars,
      currents,
      crystals,
      shrine,
      spawns: spawns.sort((a, b) => a.time - b.time),
    };
  }

  // Room 5: Octagon Boss Sanctum
  const playerStart = { x: ARENA_CX, y: ARENA.y + ARENA.h * 0.78 };
  const pillars: BouncePillar[] = [
    { x: ARENA_CX - 110, y: ARENA_CY + 52, r: 22 },
    { x: ARENA_CX + 110, y: ARENA_CY + 52, r: 22 },
  ];
  const currents: WindCurrent[] = [];
  const shrine: CalmShrine = {
    x: ARENA_CX,
    y: ARENA.y + ARENA.h * 0.78,
    r: 42,
  };
  const crystals: PopCrystalSeed[] = [
    { x: ARENA_CX - 108, y: ARENA.y + 148 },
    { x: ARENA_CX + 108, y: ARENA.y + 148 },
    { x: ARENA_CX - 98, y: ARENA.y + ARENA.h - 118 },
    { x: ARENA_CX + 98, y: ARENA.y + ARENA.h - 118 },
  ];
  const spawns: SpawnEvent[] = [
    { time: 0.2, kind: 'boss', x: ARENA_CX, y: ARENA.y + 150 },
  ];

  return {
    index: 4,
    name: 'Octagon Sanctum',
    duration: 26,
    isBoss: true,
    playerStart,
    pillars,
    currents,
    crystals,
    shrine,
    spawns,
  };
}
