import { clamp, dist, type Rng } from '../../core/juice';

export const TOTAL_ROOMS = 6;

export const ARENA = {
  x: 18,
  y: 18,
  w: 354,
  h: 524,
  r: 22,
} as const;

export const PLAYER_R = 14;
export const MINI_PUCK_R = 8.5;
export const GEM_R = 10;

export type EnemyKind = 'orb' | 'block' | 'dart' | 'splitter' | 'boss';

export interface Bumper {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  r: number;
  pulse: number;
}

export interface PopGem {
  id: number;
  x: number;
  y: number;
  r: number;
  alive: boolean;
  phase: number;
}

export interface SlingEnemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hp: number;
  maxHp: number;
  isMini?: boolean;
  hitFlash: number;
  squash: number;
  angle: number;
  // Telegraph state (for dart & boss)
  telegraph: 'none' | 'charge' | 'wave' | 'summon';
  aimX: number;
  aimY: number;
  bossStep: number;
  shieldAngle: number;
  shieldOrbitR: number;
  shieldR: number;
  alive: boolean;
}

export interface SlingRoomData {
  roomIndex: number;
  isBoss: boolean;
  playerStart: { x: number; y: number };
  bumpers: Bumper[];
  gems: PopGem[];
  enemies: SlingEnemy[];
}

function makeEnemy(
  id: number,
  kind: EnemyKind,
  x: number,
  y: number,
  isMini = false
): SlingEnemy {
  if (kind === 'boss') {
    return {
      id,
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      r: 29,
      hp: 14,
      maxHp: 14,
      hitFlash: 0,
      squash: 0,
      angle: 0,
      telegraph: 'wave',
      aimX: 0,
      aimY: 1,
      bossStep: 0,
      shieldAngle: 0,
      shieldOrbitR: 58,
      shieldR: 10.5,
      alive: true,
    };
  }
  if (kind === 'block') {
    return {
      id,
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      r: 19,
      hp: 3,
      maxHp: 3,
      hitFlash: 0,
      squash: 0,
      angle: 0,
      telegraph: 'none',
      aimX: 0,
      aimY: 1,
      bossStep: 0,
      shieldAngle: 0,
      shieldOrbitR: 0,
      shieldR: 0,
      alive: true,
    };
  }
  if (kind === 'dart') {
    return {
      id,
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      r: 16,
      hp: 2,
      maxHp: 2,
      hitFlash: 0,
      squash: 0,
      angle: Math.PI / 2,
      telegraph: 'charge',
      aimX: 0,
      aimY: 1,
      bossStep: 0,
      shieldAngle: 0,
      shieldOrbitR: 0,
      shieldR: 0,
      alive: true,
    };
  }
  if (kind === 'splitter') {
    return {
      id,
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      r: 17,
      hp: 2,
      maxHp: 2,
      hitFlash: 0,
      squash: 0,
      angle: 0,
      telegraph: 'none',
      aimX: 0,
      aimY: 1,
      bossStep: 0,
      shieldAngle: 0,
      shieldOrbitR: 0,
      shieldR: 0,
      alive: true,
    };
  }
  // orb or mini-orb
  return {
    id,
    kind: 'orb',
    x,
    y,
    vx: 0,
    vy: 0,
    r: isMini ? 11.5 : 15.5,
    hp: isMini ? 1 : 2,
    maxHp: isMini ? 1 : 2,
    isMini,
    hitFlash: 0,
    squash: 0,
    angle: 0,
    telegraph: 'none',
    aimX: 0,
    aimY: 1,
    bossStep: 0,
    shieldAngle: 0,
    shieldOrbitR: 0,
    shieldR: 0,
    alive: true,
  };
}

function circleOverlapsRect(cx: number, cy: number, cr: number, b: Bumper, pad = 0): boolean {
  const closestX = clamp(cx, b.x - pad, b.x + b.w + pad);
  const closestY = clamp(cy, b.y - pad, b.y + b.h + pad);
  return dist(cx, cy, closestX, closestY) < cr + pad;
}

function rectOverlapsRect(a: Bumper, b: Bumper, pad = 16): boolean {
  return !(
    a.x + a.w + pad < b.x ||
    b.x + b.w + pad < a.x ||
    a.y + a.h + pad < b.y ||
    b.y + b.h + pad < a.y
  );
}

export function generateSlingRoom(roomIndex: number, rng: Rng): SlingRoomData {
  const cx = ARENA.x + ARENA.w / 2;
  const playerStart = { x: cx, y: ARENA.y + ARENA.h - 76 };
  const bumpers: Bumper[] = [];
  const gems: PopGem[] = [];
  const enemies: SlingEnemy[] = [];
  let nextId = 1;

  const isBoss = roomIndex >= TOTAL_ROOMS - 1;

  const canPlaceCircle = (x: number, y: number, r: number, extraPad = 14): boolean => {
    const margin = r + 14;
    if (
      x < ARENA.x + margin ||
      x > ARENA.x + ARENA.w - margin ||
      y < ARENA.y + margin ||
      y > ARENA.y + ARENA.h - margin
    ) {
      return false;
    }
    if (dist(x, y, playerStart.x, playerStart.y) < r + PLAYER_R + 78) return false;
    for (const b of bumpers) {
      if (circleOverlapsRect(x, y, r, b, extraPad)) return false;
    }
    for (const e of enemies) {
      if (dist(x, y, e.x, e.y) < r + e.r + extraPad) return false;
    }
    for (const g of gems) {
      if (dist(x, y, g.x, g.y) < r + g.r + extraPad) return false;
    }
    return true;
  };

  const addBumper = (x: number, y: number, w: number, h: number, r = 11): boolean => {
    const b: Bumper = { id: nextId++, x, y, w, h, r, pulse: 0 };
    if (circleOverlapsRect(playerStart.x, playerStart.y, PLAYER_R, b, 30)) return false;
    for (const existing of bumpers) {
      if (rectOverlapsRect(b, existing, 24)) return false;
    }
    bumpers.push(b);
    return true;
  };

  const placeEnemyRandom = (kind: EnemyKind, yMin: number, yMax: number): void => {
    const temp = makeEnemy(nextId, kind, cx, yMin);
    for (let attempt = 0; attempt < 90; attempt++) {
      const x = rng.range(ARENA.x + temp.r + 22, ARENA.x + ARENA.w - temp.r - 22);
      const y = rng.range(yMin, yMax);
      if (canPlaceCircle(x, y, temp.r, 14)) {
        temp.x = x;
        temp.y = y;
        enemies.push(temp);
        nextId++;
        return;
      }
    }
    // Deterministic safe fallback grid scan
    for (let y = yMin; y <= yMax; y += 22) {
      for (let x = ARENA.x + 48; x <= ARENA.x + ARENA.w - 48; x += 26) {
        if (canPlaceCircle(x, y, temp.r, 8)) {
          temp.x = x;
          temp.y = y;
          enemies.push(temp);
          nextId++;
          return;
        }
      }
    }
  };

  const placeGemRandom = (yMin: number, yMax: number): void => {
    for (let attempt = 0; attempt < 60; attempt++) {
      const x = rng.range(ARENA.x + 44, ARENA.x + ARENA.w - 44);
      const y = rng.range(yMin, yMax);
      if (canPlaceCircle(x, y, GEM_R, 14)) {
        gems.push({
          id: nextId++,
          x,
          y,
          r: GEM_R,
          alive: true,
          phase: rng.range(0, Math.PI * 2),
        });
        return;
      }
    }
  };

  if (roomIndex === 0) {
    // Room 1: Welcoming & instant-fun (3 enemies, 2 flanking bumpers, clear center sightline)
    const wide = rng.chance(0.5);
    if (wide) {
      addBumper(ARENA.x + 48, ARENA.y + 245, 58, 22, 11);
      addBumper(ARENA.x + ARENA.w - 106, ARENA.y + 245, 58, 22, 11);
    } else {
      addBumper(cx - 28, ARENA.y + 258, 56, 22, 11);
    }

    // Triangle formation with clear shot paths
    const e1 = makeEnemy(nextId++, 'orb', cx, ARENA.y + 115);
    const e2 = makeEnemy(nextId++, 'orb', cx - 84, ARENA.y + 178);
    const e3 = makeEnemy(nextId++, rng.chance(0.4) ? 'block' : 'orb', cx + 84, ARENA.y + 178);
    enemies.push(e1, e2, e3);

    // Bonus pop-gems for joyful first confetti pop
    placeGemRandom(ARENA.y + 140, ARENA.y + 225);
    placeGemRandom(ARENA.y + 280, ARENA.y + 355);
  } else if (isBoss) {
    // Room 6: Hexagon Boss with 2 rotating shield bumpers + subtle corner bumpers + pop-gems
    const bossX = cx;
    const bossY = ARENA.y + 148;
    const boss = makeEnemy(nextId++, 'boss', bossX, bossY);
    boss.shieldAngle = rng.range(0, Math.PI * 2);
    enemies.push(boss);

    // Corner angled/block bumpers for fun bank shots behind the shields
    addBumper(ARENA.x + 36, ARENA.y + 295, 58, 22, 11);
    addBumper(ARENA.x + ARENA.w - 94, ARENA.y + 295, 58, 22, 11);

    // 2 pop-gems flanking boss
    const leftGemX = ARENA.x + 56;
    const rightGemX = ARENA.x + ARENA.w - 56;
    const gemY = ARENA.y + 108;
    gems.push(
      { id: nextId++, x: leftGemX, y: gemY, r: GEM_R, alive: true, phase: 0 },
      { id: nextId++, x: rightGemX, y: gemY, r: GEM_R, alive: true, phase: Math.PI }
    );
  } else {
    // Rooms 2–5: Escalating tactical billiard layouts
    const pattern = rng.int(0, 2);
    if (pattern === 0) {
      addBumper(cx - 32, ARENA.y + 226, 64, 22, 11);
      addBumper(ARENA.x + 42, ARENA.y + 318, 52, 22, 11);
      addBumper(ARENA.x + ARENA.w - 94, ARENA.y + 318, 52, 22, 11);
    } else if (pattern === 1) {
      addBumper(ARENA.x + 58, ARENA.y + 206, 22, 68, 11);
      addBumper(ARENA.x + ARENA.w - 80, ARENA.y + 206, 22, 68, 11);
      if (roomIndex >= 3) {
        addBumper(cx - 26, ARENA.y + 324, 52, 22, 11);
      }
    } else {
      addBumper(ARENA.x + 44, ARENA.y + 240, 62, 22, 11);
      addBumper(ARENA.x + ARENA.w - 106, ARENA.y + 178, 62, 22, 11);
      if (roomIndex >= 2) {
        addBumper(cx - 26, ARENA.y + 326, 52, 20, 10);
      }
    }

    const pools: EnemyKind[][] = [
      ['orb', 'orb', 'dart', 'block'], // Room 2
      ['orb', 'dart', 'splitter', 'block'], // Room 3
      ['orb', 'dart', 'dart', 'splitter', 'block'], // Room 4
      ['orb', 'dart', 'dart', 'splitter', 'splitter', 'block'], // Room 5
    ];
    const roster = pools[Math.min(pools.length - 1, roomIndex - 1)];
    const yMin = ARENA.y + 58;
    const yMax = ARENA.y + 295;

    for (const kind of roster) {
      placeEnemyRandom(kind, yMin, yMax);
    }

    // Add 2 pop-gems per room
    placeGemRandom(ARENA.y + 72, ARENA.y + 210);
    placeGemRandom(ARENA.y + 220, ARENA.y + 345);
  }

  return {
    roomIndex,
    isBoss,
    playerStart,
    bumpers,
    gems,
    enemies,
  };
}
