import type { Rng } from '../../core/juice';
import type { UpgradeDef } from '../../core/types';
import { SLIDE_UPGRADES } from './upgrades';

export const GRID_SIZE = 6;
export const TILE_SIZE = 56;
export const BOARD_W = GRID_SIZE * TILE_SIZE; // 336
export const BOARD_H = GRID_SIZE * TILE_SIZE; // 336
export const BOARD_X = (390 - BOARD_W) / 2; // 27
export const BOARD_Y = 112;
export const TOTAL_ROOMS = 6;
export const PLAYER_MAX_HP = 5;
export const MAX_BOMBS = 6;

export type Dir = 'up' | 'down' | 'left' | 'right';

export interface Pos {
  x: number;
  y: number;
}

export const DIR_VEC: Record<Dir, Pos> = {
  up: { x: 0, y: -1 },
  down: { x: 0, y: 1 },
  left: { x: -1, y: 0 },
  right: { x: 1, y: 0 },
};

export const OPPOSITE_DIR: Record<Dir, Dir> = {
  up: 'down',
  down: 'up',
  left: 'right',
  right: 'left',
};

export const ALL_DIRS: Dir[] = ['up', 'down', 'left', 'right'];

export type TileType = 'floor' | 'wall' | 'bumper_slash' | 'bumper_backslash' | 'crack' | 'anchor';

export type EnemyKind = 'pawn' | 'guard' | 'hopper' | 'laser' | 'boss';

export type EnemyIntent =
  | { kind: 'none' }
  | { kind: 'rest' }
  | { kind: 'step'; to: Pos; attacksPlayer: boolean }
  | { kind: 'leap'; to: Pos; attacksPlayer: boolean }
  | { kind: 'aim_laser'; dir: Pos; tiles: Pos[] }
  | { kind: 'fire_laser'; dir: Pos; tiles: Pos[] }
  | { kind: 'boss_slam'; axis: 'row' | 'col'; laneStart: number; tiles: Pos[]; nudge?: Pos };

export interface EnemyEntity {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  size: 1 | 2;
  hp: number;
  maxHp: number;
  restTurns: number;
  laserPhase: 'aim' | 'fire';
  laserDir: Pos | null;
  bossCycle: number;
  intent: EnemyIntent;
}

export interface BombEntity {
  id: number;
  x: number;
  y: number;
  fuse: number; // explodes when reaching 0
}

export interface SlideRoom {
  roomIndex: number;
  tiles: TileType[][]; // [y][x]
  playerStart: Pos;
  enemies: EnemyEntity[];
  isBossRoom: boolean;
}

export interface RoomReachability {
  reachable: boolean;
  validDirections: number;
  visitedCount: number;
  nonWallCount: number;
  stopCount?: number;
  interiorStopCount?: number;
  sweptCount?: number;
}

export type SlidePhase = 'playing' | 'upgrade' | 'won' | 'lost';

export interface SlideEvent {
  type:
    | 'slide_step'
    | 'wrap'
    | 'deflect'
    | 'bump_wall'
    | 'wait_pulse'
    | 'hit_enemy'
    | 'pop_enemy'
    | 'slam_label'
    | 'swap'
    | 'shove'
    | 'bulldoze_crush'
    | 'crack_break'
    | 'wake_sweep'
    | 'corner_spark'
    | 'double_bounce'
    | 'cross_pulse'
    | 'magnet_pull'
    | 'echo_slide'
    | 'bomb_drop'
    | 'bomb_explode'
    | 'chain_pop'
    | 'enemy_move'
    | 'enemy_laser'
    | 'boss_slam'
    | 'player_hurt'
    | 'player_heal'
    | 'room_clear'
    | 'run_won'
    | 'run_lost';
  from?: Pos;
  to?: Pos;
  tiles?: Pos[];
  enemyId?: number;
  enemyKind?: EnemyKind;
  amount?: number;
  isSlam?: boolean;
  text?: string;
  dir?: Dir;
  path?: Pos[];
  color?: string;
}

export interface SlideTurnResult {
  moved: boolean;
  events: SlideEvent[];
  playerPath: Pos[];
  hitSlam: boolean;
  roomCleared: boolean;
  phase: SlidePhase;
}

export function tileCenter(x: number, y: number): { x: number; y: number } {
  return {
    x: BOARD_X + x * TILE_SIZE + TILE_SIZE / 2,
    y: BOARD_Y + y * TILE_SIZE + TILE_SIZE / 2,
  };
}

export function inBounds(x: number, y: number): boolean {
  return x >= 0 && x < GRID_SIZE && y >= 0 && y < GRID_SIZE;
}

export function samePos(a: Pos, b: Pos): boolean {
  return a.x === b.x && a.y === b.y;
}

export function enemyOccupies(e: EnemyEntity, x: number, y: number): boolean {
  if (e.size === 2) {
    return x >= e.x && x <= e.x + 1 && y >= e.y && y <= e.y + 1;
  }
  return e.x === x && e.y === y;
}

export function enemyTiles(e: EnemyEntity): Pos[] {
  if (e.size === 2) {
    return [
      { x: e.x, y: e.y },
      { x: e.x + 1, y: e.y },
      { x: e.x, y: e.y + 1 },
      { x: e.x + 1, y: e.y + 1 },
    ];
  }
  return [{ x: e.x, y: e.y }];
}

export function enemyCenterTile(e: EnemyEntity): { x: number; y: number } {
  if (e.size === 2) {
    return { x: e.x + 0.5, y: e.y + 0.5 };
  }
  return { x: e.x, y: e.y };
}

export function isDeflector(tile: TileType): boolean {
  return tile === 'bumper_slash' || tile === 'bumper_backslash';
}

export function deflectDir(tile: TileType, dx: number, dy: number): Pos {
  if (tile === 'bumper_slash') {
    // `/` reflects (1,0)->(0,-1), (-1,0)->(0,1), (0,-1)->(1,0), (0,1)->(-1,0)
    return { x: -dy, y: -dx };
  }
  if (tile === 'bumper_backslash') {
    // `\` reflects (1,0)->(0,1), (-1,0)->(0,-1), (0,-1)->(-1,0), (0,1)->(1,0)
    return { x: dy, y: dx };
  }
  return { x: dx, y: dy };
}

export function vecToDir(dx: number, dy: number): Dir {
  if (dx > 0) return 'right';
  if (dx < 0) return 'left';
  if (dy > 0) return 'down';
  return 'up';
}

export function createEmptyGrid(): TileType[][] {
  return Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => 'floor' as TileType)
  );
}

export function checkRoomReachability(room: SlideRoom): RoomReachability {
  let nonWallCount = 0;
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (room.tiles[y][x] !== 'wall') nonWallCount++;
    }
  }

  const visited = Array.from({ length: GRID_SIZE }, () => Array<boolean>(GRID_SIZE).fill(false));
  const queue: Pos[] = [];

  if (
    inBounds(room.playerStart.x, room.playerStart.y) &&
    room.tiles[room.playerStart.y][room.playerStart.x] !== 'wall'
  ) {
    visited[room.playerStart.y][room.playerStart.x] = true;
    queue.push({ ...room.playerStart });
  }

  let visitedCount = 0;
  while (queue.length > 0) {
    const cur = queue.shift()!;
    visitedCount++;
    for (const d of ALL_DIRS) {
      const nx = cur.x + DIR_VEC[d].x;
      const ny = cur.y + DIR_VEC[d].y;
      if (inBounds(nx, ny) && !visited[ny][nx] && room.tiles[ny][nx] !== 'wall') {
        visited[ny][nx] = true;
        queue.push({ x: nx, y: ny });
      }
    }
  }

  let validDirections = 0;
  for (const d of ALL_DIRS) {
    const nx = room.playerStart.x + DIR_VEC[d].x;
    const ny = room.playerStart.y + DIR_VEC[d].y;
    if (inBounds(nx, ny) && room.tiles[ny][nx] !== 'wall') {
      validDirections++;
    }
  }

  let enemiesReachable = true;
  for (const e of room.enemies) {
    for (const t of enemyTiles(e)) {
      if (!inBounds(t.x, t.y) || !visited[t.y][t.x]) {
        enemiesReachable = false;
      }
    }
  }

  // Slide-graph reachability BFS (ignores enemies) with No-Sink-Trap check
  const key = (x: number, y: number) => `${x},${y}`;
  const stopSet = new Set<string>();
  const trueStops = new Set<string>();
  const sweptSet = new Set<string>();
  const adj = new Map<string, Array<{ to: string; swept: string[] }>>();
  const stopQueue: Pos[] = [];

  if (
    inBounds(room.playerStart.x, room.playerStart.y) &&
    room.tiles[room.playerStart.y][room.playerStart.x] !== 'wall'
  ) {
    const sk = key(room.playerStart.x, room.playerStart.y);
    stopSet.add(sk);
    sweptSet.add(sk);
    stopQueue.push({ ...room.playerStart });
  }

  while (stopQueue.length > 0) {
    const cur = stopQueue.shift()!;
    const ck = key(cur.x, cur.y);
    const edges: Array<{ to: string; swept: string[] }> = [];
    adj.set(ck, edges);

    for (const d of ALL_DIRS) {
      let x = cur.x;
      let y = cur.y;
      let dx = DIR_VEC[d].x;
      let dy = DIR_VEC[d].y;
      let steps = 0;
      let stoppedCleanly = false;
      const slideStates = new Set<string>();
      const edgeSwept: string[] = [ck];

      for (let iter = 0; iter < GRID_SIZE * GRID_SIZE; iter++) {
        const stateKey = `${x},${y},${dx},${dy}`;
        if (slideStates.has(stateKey)) {
          break;
        }
        slideStates.add(stateKey);

        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny) || room.tiles[ny][nx] === 'wall') {
          stoppedCleanly = true;
          break;
        }

        x = nx;
        y = ny;
        steps++;
        const nk = key(x, y);
        sweptSet.add(nk);
        edgeSwept.push(nk);

        const landed = room.tiles[y][x];
        if (isDeflector(landed)) {
          const nd = deflectDir(landed, dx, dy);
          dx = nd.x;
          dy = nd.y;
        } else if (landed === 'anchor') {
          stoppedCleanly = true;
          break;
        }
      }

      if (steps > 0 && stoppedCleanly) {
        const ek = key(x, y);
        trueStops.add(ek);
        edges.push({ to: ek, swept: edgeSwept });
        if (!stopSet.has(ek)) {
          stopSet.add(ek);
          stopQueue.push({ x, y });
        }
      }
    }
  }

  let interiorStopCount = 0;
  for (const sk of trueStops) {
    const [xs, ys] = sk.split(',');
    const sx = Number(xs);
    const sy = Number(ys);
    if (sx >= 1 && sx <= GRID_SIZE - 2 && sy >= 1 && sy <= GRID_SIZE - 2) {
      interiorStopCount++;
    }
  }

  // No-sink-trap guarantee: from EVERY reachable true stopping tile, all non-wall tiles remain sweepable
  let noSinkTraps = true;
  if (trueStops.size >= 8 && sweptSet.size === nonWallCount) {
    for (const startStop of trueStops) {
      const seenStops = new Set<string>([startStop]);
      const sweptFromS = new Set<string>([startStop]);
      const q: string[] = [startStop];
      while (q.length > 0) {
        const u = q.shift()!;
        const edges = adj.get(u);
        if (!edges) continue;
        for (const e of edges) {
          for (const st of e.swept) sweptFromS.add(st);
          if (!seenStops.has(e.to)) {
            seenStops.add(e.to);
            q.push(e.to);
          }
        }
      }
      if (sweptFromS.size !== nonWallCount) {
        noSinkTraps = false;
        break;
      }
    }
  } else {
    noSinkTraps = false;
  }

  const reachable =
    visitedCount === nonWallCount &&
    validDirections >= 2 &&
    enemiesReachable &&
    trueStops.size >= 8 &&
    interiorStopCount >= 2 &&
    sweptSet.size === nonWallCount &&
    noSinkTraps;

  return {
    reachable,
    validDirections,
    visitedCount,
    nonWallCount,
    stopCount: trueStops.size,
    interiorStopCount,
    sweptCount: sweptSet.size,
  };
}

function makeEnemy(
  id: number,
  kind: EnemyKind,
  x: number,
  y: number,
  rng: Rng
): EnemyEntity {
  const isBoss = kind === 'boss';
  const maxHp = isBoss ? 10 : kind === 'guard' ? 2 : 1;
  return {
    id,
    kind,
    x,
    y,
    size: isBoss ? 2 : 1,
    hp: maxHp,
    maxHp,
    restTurns: kind === 'guard' ? (rng.chance(0.5) ? 1 : 0) : 0,
    laserPhase: 'aim',
    laserDir: null,
    bossCycle: 0,
    intent: { kind: 'none' },
  };
}

function placeAnchors(
  tiles: TileType[][],
  occupied: Set<string>,
  targetCount: number,
  rng: Rng
): void {
  const key = (x: number, y: number) => `${x},${y}`;
  const placed: Pos[] = [];

  const countAdjWalls = (x: number, y: number): number => {
    let adj = 0;
    for (const d of ALL_DIRS) {
      const nx = x + DIR_VEC[d].x;
      const ny = y + DIR_VEC[d].y;
      if (inBounds(nx, ny) && tiles[ny][nx] === 'wall') adj++;
    }
    return adj;
  };

  const candidates: Pos[] = [];
  for (let y = 1; y <= GRID_SIZE - 2; y++) {
    for (let x = 1; x <= GRID_SIZE - 2; x++) {
      if (occupied.has(key(x, y))) continue;
      if (tiles[y][x] !== 'floor') continue;
      candidates.push({ x, y });
    }
  }

  // Prefer open interior stops well separated from walls and each other
  const passes: Array<{ maxAdjWalls: number; minDist: number; distinctAxis: boolean }> = [
    { maxAdjWalls: 0, minDist: 3, distinctAxis: true },
    { maxAdjWalls: 0, minDist: 2, distinctAxis: false },
    { maxAdjWalls: 4, minDist: 2, distinctAxis: false },
  ];

  for (const pass of passes) {
    if (placed.length >= targetCount) break;
    for (const pos of rng.shuffle(candidates)) {
      if (placed.length >= targetCount) break;
      if (occupied.has(key(pos.x, pos.y))) continue;
      if (countAdjWalls(pos.x, pos.y) > pass.maxAdjWalls) continue;
      const tooClose = placed.some(
        (p) =>
          Math.abs(p.x - pos.x) + Math.abs(p.y - pos.y) < pass.minDist ||
          (pass.distinctAxis && (p.x === pos.x || p.y === pos.y))
      );
      if (tooClose) continue;
      tiles[pos.y][pos.x] = 'anchor';
      occupied.add(key(pos.x, pos.y));
      placed.push(pos);
    }
  }
}

function buildFallbackRoom(roomIndex: number, rng: Rng): SlideRoom {
  const tiles = createEmptyGrid();
  let nextId = 1;
  const enemies: EnemyEntity[] = [];
  const playerStart: Pos = { x: 2, y: 4 };

  if (roomIndex === TOTAL_ROOMS - 1) {
    tiles[0][0] = 'wall';
    tiles[0][5] = 'wall';
    tiles[5][0] = 'wall';
    tiles[5][5] = 'wall';
    tiles[2][0] = 'bumper_slash';
    tiles[2][5] = 'bumper_backslash';
    tiles[3][2] = 'crack';
    tiles[3][3] = 'crack';
    tiles[1][1] = 'anchor';
    tiles[3][4] = 'anchor';
    enemies.push(makeEnemy(nextId++, 'boss', 2, 1, rng));
    enemies.push(makeEnemy(nextId++, 'pawn', 0, 2, rng));
    enemies.push(makeEnemy(nextId++, 'pawn', 5, 2, rng));
    return {
      roomIndex,
      tiles,
      playerStart: { x: 2, y: 5 },
      enemies,
      isBossRoom: true,
    };
  }

  tiles[2][0] = 'wall';
  tiles[3][5] = 'wall';
  tiles[0][2] = 'wall';
  if (roomIndex >= 1) {
    tiles[0][4] = 'bumper_backslash';
    tiles[3][3] = 'crack';
  }
  if (roomIndex >= 3) {
    tiles[5][1] = 'bumper_slash';
    tiles[2][3] = 'crack';
  }
  // 2 interior Stop Pads on open floor tiles away from walls and spawns
  tiles[4][1] = 'anchor';
  tiles[1][4] = 'anchor';

  const spawns: Array<{ kind: EnemyKind; pos: Pos }> = [
    { kind: 'pawn', pos: { x: 2, y: 1 } },
    { kind: roomIndex >= 1 ? 'guard' : 'pawn', pos: { x: 3, y: 1 } },
    { kind: roomIndex >= 2 ? 'hopper' : 'pawn', pos: { x: 0, y: 0 } },
  ];
  if (roomIndex >= 1) spawns.push({ kind: 'pawn', pos: { x: 5, y: 1 } });
  if (roomIndex >= 2) spawns.push({ kind: 'hopper', pos: { x: 4, y: 0 } });
  if (roomIndex >= 3) spawns.push({ kind: 'laser', pos: { x: 5, y: 0 } });
  if (roomIndex >= 4) spawns.push({ kind: 'guard', pos: { x: 0, y: 3 } });

  for (const s of spawns) {
    if (tiles[s.pos.y][s.pos.x] !== 'floor') tiles[s.pos.y][s.pos.x] = 'floor';
    enemies.push(makeEnemy(nextId++, s.kind, s.pos.x, s.pos.y, rng));
  }

  return {
    roomIndex,
    tiles,
    playerStart,
    enemies,
    isBossRoom: false,
  };
}

export function generateSlideRoom(roomIndex: number, rng: Rng): SlideRoom {
  const isBossRoom = roomIndex === TOTAL_ROOMS - 1;

  for (let attempt = 0; attempt < 240; attempt++) {
    const tiles = createEmptyGrid();
    let nextId = 1;
    const enemies: EnemyEntity[] = [];

    const playerStart: Pos = isBossRoom
      ? { x: rng.int(1, 4), y: 5 }
      : { x: rng.int(1, 4), y: rng.int(4, 5) };

    const occupied = new Set<string>();
    const key = (x: number, y: number) => `${x},${y}`;
    occupied.add(key(playerStart.x, playerStart.y));

    if (isBossRoom) {
      // Place 2x2 Monolith Boss cleanly in upper-middle band
      const bx = rng.int(1, 3);
      const by = rng.int(0, 1);
      const boss = makeEnemy(nextId++, 'boss', bx, by, rng);
      enemies.push(boss);
      for (const t of enemyTiles(boss)) occupied.add(key(t.x, t.y));

      // Corner / edge walls for crisp wall-slam opportunities
      const wallCandidates: Pos[] = [
        { x: 0, y: 0 },
        { x: 5, y: 0 },
        { x: 0, y: 5 },
        { x: 5, y: 5 },
        { x: 0, y: 3 },
        { x: 5, y: 3 },
      ];
      const wallCount = rng.int(2, 4);
      for (const wc of rng.shuffle(wallCandidates)) {
        if (occupied.has(key(wc.x, wc.y))) continue;
        tiles[wc.y][wc.x] = 'wall';
        occupied.add(key(wc.x, wc.y));
        if (wallCount <= tiles.flat().filter((t) => t === 'wall').length) break;
      }

      // 2 bumpers on side edges
      const bumperSpots = rng
        .shuffle([
          { x: 0, y: 2 },
          { x: 5, y: 2 },
          { x: 0, y: 4 },
          { x: 5, y: 4 },
        ])
        .filter((p) => !occupied.has(key(p.x, p.y)));
      for (let i = 0; i < Math.min(2, bumperSpots.length); i++) {
        const bp = bumperSpots[i];
        tiles[bp.y][bp.x] = i % 2 === 0 ? 'bumper_slash' : 'bumper_backslash';
        occupied.add(key(bp.x, bp.y));
      }

      // 2 crack tiles
      const crackSpots = rng
        .shuffle([
          { x: 1, y: 3 },
          { x: 4, y: 3 },
          { x: 2, y: 3 },
          { x: 3, y: 3 },
          { x: 1, y: 4 },
          { x: 4, y: 4 },
        ])
        .filter((p) => !occupied.has(key(p.x, p.y)));
      for (let i = 0; i < Math.min(2, crackSpots.length); i++) {
        const cp = crackSpots[i];
        tiles[cp.y][cp.x] = 'crack';
      }

      // 1-2 interior Stop Pads on open floor
      placeAnchors(tiles, occupied, rng.int(1, 2), rng);

      // 2 helper pawns away from player
      const pawnSpots: Pos[] = [];
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          if (occupied.has(key(x, y))) continue;
          if (tiles[y][x] !== 'floor') continue;
          const d = Math.abs(x - playerStart.x) + Math.abs(y - playerStart.y);
          if (d >= 3) pawnSpots.push({ x, y });
        }
      }
      const chosenPawns = rng.shuffle(pawnSpots).slice(0, 2);
      for (const pp of chosenPawns) {
        enemies.push(makeEnemy(nextId++, 'pawn', pp.x, pp.y, rng));
        occupied.add(key(pp.x, pp.y));
      }
    } else {
      // Standard room 1..5
      const wallTarget = roomIndex === 0 ? rng.int(2, 3) : roomIndex <= 2 ? rng.int(3, 4) : rng.int(3, 5);
      const bumperTarget = roomIndex === 0 ? 0 : roomIndex <= 2 ? rng.int(1, 2) : 2;
      const crackTarget = roomIndex === 0 ? 1 : rng.int(1, 2);

      // Place walls keeping outer flow open and avoiding player adjacency cramming
      let wallsPlaced = 0;
      const allTiles: Pos[] = [];
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          if (!occupied.has(key(x, y))) allTiles.push({ x, y });
        }
      }

      for (const pos of rng.shuffle(allTiles)) {
        if (wallsPlaced >= wallTarget) break;
        const dPlayer = Math.abs(pos.x - playerStart.x) + Math.abs(pos.y - playerStart.y);
        if (dPlayer <= 1) continue;
        // Avoid clustering too many walls in one row/col
        let adjWalls = 0;
        for (const d of ALL_DIRS) {
          const nx = pos.x + DIR_VEC[d].x;
          const ny = pos.y + DIR_VEC[d].y;
          if (inBounds(nx, ny) && tiles[ny][nx] === 'wall') adjWalls++;
        }
        if (adjWalls >= 2) continue;
        tiles[pos.y][pos.x] = 'wall';
        occupied.add(key(pos.x, pos.y));
        wallsPlaced++;
      }

      // Place bumpers
      let bumpersPlaced = 0;
      for (const pos of rng.shuffle(allTiles)) {
        if (bumpersPlaced >= bumperTarget) break;
        if (occupied.has(key(pos.x, pos.y))) continue;
        const dPlayer = Math.abs(pos.x - playerStart.x) + Math.abs(pos.y - playerStart.y);
        if (dPlayer < 2) continue;
        // Keep bumpers off immediate walls on 3 sides
        let openSides = 0;
        for (const d of ALL_DIRS) {
          const nx = pos.x + DIR_VEC[d].x;
          const ny = pos.y + DIR_VEC[d].y;
          if (inBounds(nx, ny) && tiles[ny][nx] !== 'wall') openSides++;
        }
        if (openSides < 3) continue;
        tiles[pos.y][pos.x] = rng.chance(0.5) ? 'bumper_slash' : 'bumper_backslash';
        occupied.add(key(pos.x, pos.y));
        bumpersPlaced++;
      }

      // Place crack tiles (walkable by both player and enemies!)
      let cracksPlaced = 0;
      for (const pos of rng.shuffle(allTiles)) {
        if (cracksPlaced >= crackTarget) break;
        if (occupied.has(key(pos.x, pos.y))) continue;
        if (tiles[pos.y][pos.x] !== 'floor') continue;
        tiles[pos.y][pos.x] = 'crack';
        cracksPlaced++;
      }

      // Place 2 interior Stop Pads on open floor
      placeAnchors(tiles, occupied, 2, rng);

      // Roster per room
      let roster: EnemyKind[];
      switch (roomIndex) {
        case 0:
          roster = ['pawn', 'pawn', 'pawn'];
          break;
        case 1:
          roster = ['pawn', 'pawn', 'pawn', 'guard'];
          break;
        case 2:
          roster = ['pawn', 'pawn', 'guard', 'hopper', 'hopper'];
          break;
        case 3:
          roster = ['pawn', 'pawn', 'guard', 'hopper', 'laser'];
          break;
        case 4:
        default:
          roster = ['pawn', 'guard', 'guard', 'hopper', 'laser', 'laser'];
          break;
      }

      const enemyCandidates = rng.shuffle(
        allTiles.filter((p) => {
          if (occupied.has(key(p.x, p.y))) return false;
          if (tiles[p.y][p.x] !== 'floor' && tiles[p.y][p.x] !== 'crack') return false;
          const distP = Math.abs(p.x - playerStart.x) + Math.abs(p.y - playerStart.y);
          return distP >= 2;
        })
      );

      if (enemyCandidates.length < roster.length) continue;

      for (let i = 0; i < roster.length; i++) {
        const pos = enemyCandidates[i];
        enemies.push(makeEnemy(nextId++, roster[i], pos.x, pos.y, rng));
        occupied.add(key(pos.x, pos.y));
      }
    }

    const room: SlideRoom = {
      roomIndex,
      tiles,
      playerStart,
      enemies,
      isBossRoom,
    };

    const check = checkRoomReachability(room);
    if (check.reachable) {
      return room;
    }
  }

  return buildFallbackRoom(roomIndex, rng);
}

export class SlideEngine {
  rng: Rng;
  roomIndex = 0;
  tiles: TileType[][] = createEmptyGrid();
  player: Pos = { x: 2, y: 4 };
  hp = PLAYER_MAX_HP;
  maxHp = PLAYER_MAX_HP;
  enemies: EnemyEntity[] = [];
  bombs: BombEntity[] = [];
  upgrades: Set<string> = new Set();
  ownedUpgradeDefs: UpgradeDef[] = [];
  phase: SlidePhase = 'playing';
  turns = 0;
  defeatedCount = 0;
  roomsCleared = 0;
  isBossRoom = false;
  lastRoomReachability: RoomReachability = {
    reachable: true,
    validDirections: 4,
    visitedCount: 36,
    nonWallCount: 36,
  };
  private nextBombId = 1;
  private processedDeadIds = new Set<number>();

  constructor(rng: Rng, initialUpgrades: string[] = []) {
    this.rng = rng;
    for (const id of initialUpgrades) {
      this.addUpgrade(id);
    }
  }

  hasUpgrade(id: string): boolean {
    return this.upgrades.has(id);
  }

  addUpgrade(id: string): void {
    if (this.upgrades.has(id)) return;
    const def = SLIDE_UPGRADES.find((u) => u.id === id);
    if (!def) return;
    this.upgrades.add(id);
    this.ownedUpgradeDefs.push(def);
  }

  getUpgradeChoices(count = 3): UpgradeDef[] {
    const pool = SLIDE_UPGRADES.filter((u) => !this.upgrades.has(u.id));
    return this.rng.shuffle(pool).slice(0, Math.min(count, pool.length));
  }

  startRun(forcedUpgrades: string[] = []): SlideRoom {
    this.hp = PLAYER_MAX_HP;
    this.maxHp = PLAYER_MAX_HP;
    this.roomIndex = 0;
    this.turns = 0;
    this.defeatedCount = 0;
    this.roomsCleared = 0;
    this.upgrades.clear();
    this.ownedUpgradeDefs = [];
    for (const id of forcedUpgrades) {
      this.addUpgrade(id);
    }
    this.phase = 'playing';
    return this.loadRoom(0);
  }

  loadRoom(index: number): SlideRoom {
    this.roomIndex = index;
    const room = generateSlideRoom(index, this.rng);
    this.tiles = room.tiles.map((row) => row.slice());
    this.player = { ...room.playerStart };
    this.enemies = room.enemies.map((e) => ({ ...e, intent: { kind: 'none' } }));
    this.bombs = [];
    this.isBossRoom = room.isBossRoom;
    this.processedDeadIds.clear();
    this.phase = 'playing';
    this.lastRoomReachability = checkRoomReachability(room);
    this.computeEnemyIntents();
    return room;
  }

  advanceAfterUpgrade(chosenId: string): SlideRoom | null {
    this.addUpgrade(chosenId);
    if (this.roomIndex + 1 >= TOTAL_ROOMS) {
      this.phase = 'won';
      return null;
    }
    return this.loadRoom(this.roomIndex + 1);
  }

  getEnemyAt(x: number, y: number, ignoreId?: number): EnemyEntity | null {
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      if (ignoreId !== undefined && e.id === ignoreId) continue;
      if (enemyOccupies(e, x, y)) return e;
    }
    return null;
  }

  getBombAt(x: number, y: number): BombEntity | null {
    for (const b of this.bombs) {
      if (b.x === x && b.y === y) return b;
    }
    return null;
  }

  canSlideDir(dir: Dir): boolean {
    const v = DIR_VEC[dir];
    let nx = this.player.x + v.x;
    let ny = this.player.y + v.y;
    if (!inBounds(nx, ny)) {
      if (!this.hasUpgrade('wrap_board')) return false;
      nx = (nx + GRID_SIZE) % GRID_SIZE;
      ny = (ny + GRID_SIZE) % GRID_SIZE;
    }
    return this.tiles[ny][nx] !== 'wall';
  }

  getValidDirs(): Dir[] {
    return ALL_DIRS.filter((d) => this.canSlideDir(d));
  }

  private damageEnemy(
    enemy: EnemyEntity,
    amount: number,
    events: SlideEvent[],
    chainQueue: Pos[],
    hitPos?: Pos
  ): boolean {
    if (enemy.hp <= 0 || this.processedDeadIds.has(enemy.id)) return false;
    enemy.hp -= amount;
    const pos = hitPos ? { ...hitPos } : { x: enemy.x, y: enemy.y };
    if (enemy.hp <= 0) {
      enemy.hp = 0;
      this.processedDeadIds.add(enemy.id);
      this.defeatedCount++;
      events.push({
        type: 'pop_enemy',
        to: pos,
        enemyId: enemy.id,
        enemyKind: enemy.kind,
        amount,
      });
      if (this.hasUpgrade('chain_pop')) {
        for (const t of enemyTiles(enemy)) {
          chainQueue.push(t);
        }
      }
      return true;
    }
    events.push({
      type: 'hit_enemy',
      to: pos,
      enemyId: enemy.id,
      enemyKind: enemy.kind,
      amount,
    });
    return false;
  }

  private resolveChainPops(events: SlideEvent[], chainQueue: Pos[]): void {
    let guard = 0;
    while (chainQueue.length > 0 && guard < 40) {
      guard++;
      const origin = chainQueue.shift()!;
      const blastTiles: Pos[] = [];
      const bossHitThisPop = new Set<number>();
      for (const d of ALL_DIRS) {
        const tx = origin.x + DIR_VEC[d].x;
        const ty = origin.y + DIR_VEC[d].y;
        if (!inBounds(tx, ty)) continue;
        blastTiles.push({ x: tx, y: ty });
        const target = this.getEnemyAt(tx, ty);
        if (target) {
          if (target.size === 2) {
            if (bossHitThisPop.has(target.id)) continue;
            bossHitThisPop.add(target.id);
          }
          this.damageEnemy(target, 1, events, chainQueue, { x: tx, y: ty });
        }
      }
      events.push({
        type: 'chain_pop',
        from: origin,
        tiles: blastTiles,
      });
    }
    this.pruneDeadEnemies();
  }

  private pruneDeadEnemies(): void {
    this.enemies = this.enemies.filter((e) => e.hp > 0);
  }

  private checkCrackAt(enemy: EnemyEntity, x: number, y: number, events: SlideEvent[], chainQueue: Pos[]): void {
    if (!inBounds(x, y)) return;
    if (this.tiles[y][x] === 'crack') {
      this.tiles[y][x] = 'floor';
      events.push({ type: 'crack_break', to: { x, y } });
      this.damageEnemy(enemy, 1, events, chainQueue, { x, y });
    }
  }

  private dropBomb(x: number, y: number, events: SlideEvent[]): void {
    if (!inBounds(x, y) || this.tiles[y][x] === 'wall') return;
    if (this.getBombAt(x, y)) return;
    if (this.bombs.length >= MAX_BOMBS) {
      this.bombs.shift();
    }
    this.bombs.push({ id: this.nextBombId++, x, y, fuse: 2 });
    events.push({ type: 'bomb_drop', to: { x, y } });
  }

  private triggerWakeSweep(
    x: number,
    y: number,
    dx: number,
    dy: number,
    hitSet: Set<number>,
    events: SlideEvent[],
    chainQueue: Pos[]
  ): void {
    const sides: Pos[] = [
      { x: -dy, y: dx },
      { x: dy, y: -dx },
    ];
    const swept: Pos[] = [];
    for (const s of sides) {
      const tx = x + s.x;
      const ty = y + s.y;
      if (!inBounds(tx, ty)) continue;
      swept.push({ x: tx, y: ty });
      const foe = this.getEnemyAt(tx, ty);
      if (foe && !hitSet.has(foe.id)) {
        hitSet.add(foe.id);
        this.damageEnemy(foe, 1, events, chainQueue, { x: tx, y: ty });
      }
    }
    if (swept.length > 0) {
      events.push({ type: 'wake_sweep', from: { x, y }, tiles: swept });
    }
  }

  private tickBombs(events: SlideEvent[], chainQueue: Pos[]): void {
    if (this.bombs.length === 0) return;
    const survivors: BombEntity[] = [];
    const exploding: BombEntity[] = [];
    for (const b of this.bombs) {
      b.fuse -= 1;
      if (b.fuse <= 0) {
        exploding.push(b);
      } else {
        survivors.push(b);
      }
    }
    this.bombs = survivors;

    for (const b of exploding) {
      const blastTiles: Pos[] = [{ x: b.x, y: b.y }];
      const hitBoss = new Set<number>();
      for (const d of ALL_DIRS) {
        const tx = b.x + DIR_VEC[d].x;
        const ty = b.y + DIR_VEC[d].y;
        if (inBounds(tx, ty)) blastTiles.push({ x: tx, y: ty });
      }
      events.push({ type: 'bomb_explode', to: { x: b.x, y: b.y }, tiles: blastTiles });
      for (const t of blastTiles) {
        const foe = this.getEnemyAt(t.x, t.y);
        if (foe) {
          if (foe.size === 2) {
            if (hitBoss.has(foe.id)) continue;
            hitBoss.add(foe.id);
          }
          this.damageEnemy(foe, 1, events, chainQueue, t);
        }
      }
      this.resolveChainPops(events, chainQueue);
    }
  }

  private checkRoomClear(events: SlideEvent[]): boolean {
    this.pruneDeadEnemies();
    if (this.enemies.length > 0) return false;
    this.roomsCleared++;
    events.push({ type: 'room_clear' });
    if (this.roomIndex === TOTAL_ROOMS - 1) {
      this.phase = 'won';
      events.push({ type: 'run_won' });
    } else {
      // Cozy heal +1 HP after Room 3 (roomIndex === 2)
      if (this.roomIndex === 2 && this.hp < this.maxHp) {
        this.hp = Math.min(this.maxHp, this.hp + 1);
        events.push({ type: 'player_heal', amount: 1 });
      }
      this.phase = 'upgrade';
    }
    return true;
  }

  private computeLaserRay(from: Pos, dir: Pos): Pos[] {
    const tiles: Pos[] = [];
    let cx = from.x + dir.x;
    let cy = from.y + dir.y;
    while (inBounds(cx, cy)) {
      if (this.tiles[cy][cx] === 'wall') break;
      tiles.push({ x: cx, y: cy });
      cx += dir.x;
      cy += dir.y;
    }
    return tiles;
  }

  computeEnemyIntents(): void {
    for (const e of this.enemies) {
      if (e.hp <= 0) {
        e.intent = { kind: 'none' };
        continue;
      }

      if (e.kind === 'pawn') {
        e.intent = this.planStepIntent(e);
      } else if (e.kind === 'guard') {
        if (e.restTurns > 0) {
          e.intent = { kind: 'rest' };
        } else {
          e.intent = this.planStepIntent(e);
        }
      } else if (e.kind === 'hopper') {
        e.intent = this.planHopIntent(e);
      } else if (e.kind === 'laser') {
        if (e.laserPhase === 'fire' && e.laserDir) {
          e.intent = {
            kind: 'fire_laser',
            dir: { ...e.laserDir },
            tiles: this.computeLaserRay({ x: e.x, y: e.y }, e.laserDir),
          };
        } else {
          const dir = this.pickLaserAimDir(e);
          e.laserDir = dir;
          e.intent = {
            kind: 'aim_laser',
            dir: { ...dir },
            tiles: this.computeLaserRay({ x: e.x, y: e.y }, dir),
          };
        }
      } else if (e.kind === 'boss') {
        const axis: 'row' | 'col' = e.bossCycle % 2 === 0 ? 'row' : 'col';
        const laneStart = axis === 'row' ? e.y : e.x;
        const tiles: Pos[] = [];
        if (axis === 'row') {
          for (let y = laneStart; y <= laneStart + 1; y++) {
            for (let x = 0; x < GRID_SIZE; x++) {
              if (!enemyOccupies(e, x, y) && this.tiles[y][x] !== 'wall') {
                tiles.push({ x, y });
              }
            }
          }
        } else {
          for (let x = laneStart; x <= laneStart + 1; x++) {
            for (let y = 0; y < GRID_SIZE; y++) {
              if (!enemyOccupies(e, x, y) && this.tiles[y][x] !== 'wall') {
                tiles.push({ x, y });
              }
            }
          }
        }
        e.intent = {
          kind: 'boss_slam',
          axis,
          laneStart,
          tiles,
        };
      }
    }
  }

  private planStepIntent(e: EnemyEntity): EnemyIntent {
    const dx = this.player.x - e.x;
    const dy = this.player.y - e.y;
    const candidates: Pos[] = [];
    if (Math.abs(dx) >= Math.abs(dy)) {
      if (dx !== 0) candidates.push({ x: Math.sign(dx), y: 0 });
      if (dy !== 0) candidates.push({ x: 0, y: Math.sign(dy) });
    } else {
      if (dy !== 0) candidates.push({ x: 0, y: Math.sign(dy) });
      if (dx !== 0) candidates.push({ x: Math.sign(dx), y: 0 });
    }
    for (const d of ALL_DIRS) {
      const v = DIR_VEC[d];
      if (!candidates.some((c) => c.x === v.x && c.y === v.y)) candidates.push(v);
    }

    for (const step of candidates) {
      const nx = e.x + step.x;
      const ny = e.y + step.y;
      if (!inBounds(nx, ny)) continue;
      if (this.tiles[ny][nx] === 'wall' || isDeflector(this.tiles[ny][nx])) continue;
      if (nx === this.player.x && ny === this.player.y) {
        return { kind: 'step', to: { x: nx, y: ny }, attacksPlayer: true };
      }
      if (!this.getEnemyAt(nx, ny, e.id)) {
        return { kind: 'step', to: { x: nx, y: ny }, attacksPlayer: false };
      }
    }
    return { kind: 'rest' };
  }

  private planHopIntent(e: EnemyEntity): EnemyIntent {
    const distNow = Math.abs(this.player.x - e.x) + Math.abs(this.player.y - e.y);
    let best: { pos: Pos; score: number; attacksPlayer: boolean } | null = null;

    for (const d of ALL_DIRS) {
      const v = DIR_VEC[d];
      const mx = e.x + v.x;
      const my = e.y + v.y;
      const tx = e.x + v.x * 2;
      const ty = e.y + v.y * 2;
      if (!inBounds(tx, ty)) continue;
      if (this.tiles[my][mx] === 'wall') continue;
      if (this.tiles[ty][tx] === 'wall' || isDeflector(this.tiles[ty][tx])) continue;
      const attacksPlayer = tx === this.player.x && ty === this.player.y;
      if (!attacksPlayer && this.getEnemyAt(tx, ty, e.id)) continue;
      const dAfter = Math.abs(this.player.x - tx) + Math.abs(this.player.y - ty);
      if (!attacksPlayer && dAfter >= distNow) continue;
      const score = attacksPlayer ? -10 : dAfter - distNow * 0.01;
      if (!best || score < best.score) {
        best = { pos: { x: tx, y: ty }, score, attacksPlayer };
      }
    }

    if (best) {
      return { kind: 'leap', to: best.pos, attacksPlayer: best.attacksPlayer };
    }
    return this.planStepIntent(e);
  }

  private pickLaserAimDir(e: EnemyEntity): Pos {
    const dx = this.player.x - e.x;
    const dy = this.player.y - e.y;
    if (dx === 0 && dy !== 0) return { x: 0, y: Math.sign(dy) };
    if (dy === 0 && dx !== 0) return { x: Math.sign(dx), y: 0 };

    // Prefer the axis where the laser beam has unobstructed line of sight closest to player
    const options: Pos[] =
      Math.abs(dx) >= Math.abs(dy)
        ? [
            { x: Math.sign(dx) || 1, y: 0 },
            { x: 0, y: Math.sign(dy) || 1 },
          ]
        : [
            { x: 0, y: Math.sign(dy) || 1 },
            { x: Math.sign(dx) || 1, y: 0 },
          ];
    for (const o of options) {
      const nx = e.x + o.x;
      const ny = e.y + o.y;
      if (inBounds(nx, ny) && this.tiles[ny][nx] !== 'wall') return o;
    }
    for (const d of ALL_DIRS) {
      const v = DIR_VEC[d];
      if (inBounds(e.x + v.x, e.y + v.y) && this.tiles[e.y + v.y][e.x + v.x] !== 'wall') {
        return v;
      }
    }
    return { x: 0, y: 1 };
  }

  private canBossMoveTo(boss: EnemyEntity, nx: number, ny: number): boolean {
    if (nx < 0 || ny < 0 || nx + 1 >= GRID_SIZE || ny + 1 >= GRID_SIZE) return false;
    for (let y = ny; y <= ny + 1; y++) {
      for (let x = nx; x <= nx + 1; x++) {
        if (this.tiles[y][x] === 'wall' || isDeflector(this.tiles[y][x])) return false;
        if (this.player.x === x && this.player.y === y) return false;
        if (this.getEnemyAt(x, y, boss.id)) return false;
      }
    }
    return true;
  }

  performSlide(dir: Dir): SlideTurnResult {
    if (this.phase !== 'playing') {
      return {
        moved: false,
        events: [],
        playerPath: [{ ...this.player }],
        hitSlam: false,
        roomCleared: false,
        phase: this.phase,
      };
    }

    if (!this.canSlideDir(dir)) {
      return {
        moved: false,
        events: [{ type: 'bump_wall', to: { ...this.player }, dir }],
        playerPath: [{ ...this.player }],
        hitSlam: false,
        roomCleared: false,
        phase: this.phase,
      };
    }

    this.turns++;
    const events: SlideEvent[] = [];
    const chainQueue: Pos[] = [];
    const startPos: Pos = { ...this.player };
    const playerPath: Pos[] = [{ ...startPos }];
    const wrap = this.hasUpgrade('wrap_board');
    const pierce = this.hasUpgrade('pierce');
    const wakeWave = this.hasUpgrade('wake_wave');
    const bulldoze = this.hasUpgrade('bulldoze');
    const swapStep = this.hasUpgrade('swap_step');
    const trailBombs = this.hasUpgrade('trail_bombs');
    const doubleBounce = this.hasUpgrade('double_bounce');
    const cornerSpark = this.hasUpgrade('corner_spark');
    const crossPulse = this.hasUpgrade('cross_pulse');
    const magnetLand = this.hasUpgrade('magnet_land');
    const cloneShadow = this.hasUpgrade('clone_shadow');

    let x = startPos.x;
    let y = startPos.y;
    let dx = DIR_VEC[dir].x;
    let dy = DIR_VEC[dir].y;
    let stepsMoved = 0;
    let hitWall = false;
    let hitSlam = false;
    const wakeHitIds = new Set<number>();
    const visitedStates = new Set<string>();

    for (let iter = 0; iter < GRID_SIZE * GRID_SIZE; iter++) {
      const stateKey = `${x},${y},${dx},${dy}`;
      if (visitedStates.has(stateKey)) {
        break;
      }
      visitedStates.add(stateKey);

      const rawNx = x + dx;
      const rawNy = y + dy;
      let nx = rawNx;
      let ny = rawNy;
      let wrapped = false;

      if (!inBounds(rawNx, rawNy)) {
        if (!wrap) {
          hitWall = true;
          events.push({ type: 'bump_wall', to: { x, y }, dir: vecToDir(dx, dy) });
          break;
        }
        nx = (rawNx + GRID_SIZE) % GRID_SIZE;
        ny = (rawNy + GRID_SIZE) % GRID_SIZE;
        wrapped = true;
      }

      if (this.tiles[ny][nx] === 'wall') {
        hitWall = true;
        events.push({ type: 'bump_wall', to: { x, y }, dir: vecToDir(dx, dy) });
        break;
      }

      const foe = this.getEnemyAt(nx, ny);
      if (foe) {
        const isSlam = stepsMoved >= 2; // 3+ tile slide impact!
        if (isSlam) hitSlam = true;

        // Swap Step: 1-tile bump swaps cleanly with non-boss foe
        if (swapStep && stepsMoved === 0 && foe.size === 1) {
          const oldPlayer = { x, y };
          foe.x = oldPlayer.x;
          foe.y = oldPlayer.y;
          x = nx;
          y = ny;
          stepsMoved++;
          playerPath.push({ x, y });
          events.push({ type: 'swap', from: oldPlayer, to: { x, y }, enemyId: foe.id });
          if (trailBombs) {
            this.dropBomb(oldPlayer.x, oldPlayer.y, events);
          }
          // Swap gently deals 1 bump damage (or pops pawn), and checks crack under swapped foe!
          const killedBySwap = this.damageEnemy(foe, 1, events, chainQueue, { x: foe.x, y: foe.y });
          if (!killedBySwap) {
            this.checkCrackAt(foe, foe.x, foe.y, events, chainQueue);
          }
          this.resolveChainPops(events, chainQueue);
          break;
        }

        // Bulldoze: shove non-boss foe straight along slide direction into wall/enemy for bonus pop!
        if (bulldoze && foe.size === 1) {
          const bumpDmg = isSlam ? 2 : 1;
          if (isSlam) {
            events.push({ type: 'slam_label', to: { x: nx, y: ny }, text: 'SLAM!' });
          }

          let fx = foe.x;
          let fy = foe.y;
          let pushed = 0;
          let crushed = false;
          let slammedFoe: EnemyEntity | null = null;

          for (let p = 0; p < GRID_SIZE; p++) {
            const tx = fx + dx;
            const ty = fy + dy;
            if (!inBounds(tx, ty) || this.tiles[ty][tx] === 'wall') {
              crushed = true;
              break;
            }
            const other = this.getEnemyAt(tx, ty, foe.id);
            if (other) {
              crushed = true;
              slammedFoe = other;
              break;
            }
            fx = tx;
            fy = ty;
            pushed++;
          }

          if (pushed > 0) {
            events.push({
              type: 'shove',
              from: { x: foe.x, y: foe.y },
              to: { x: fx, y: fy },
              enemyId: foe.id,
            });
            foe.x = fx;
            foe.y = fy;
          }

          let totalDmg = bumpDmg;
          if (crushed) {
            totalDmg += 1;
            events.push({ type: 'bulldoze_crush', to: { x: fx, y: fy }, text: 'CRUSH!' });
          }
          const killed = this.damageEnemy(foe, totalDmg, events, chainQueue, { x: fx, y: fy });
          if (!killed && pushed > 0) {
            this.checkCrackAt(foe, fx, fy, events, chainQueue);
          }
          if (slammedFoe) {
            this.damageEnemy(slammedFoe, 1, events, chainQueue, { x: fx + dx, y: fy + dy });
          }
          this.resolveChainPops(events, chainQueue);

          // If foe vacated (nx, ny) (either shoved away or popped), player claims (nx, ny)!
          if (!this.getEnemyAt(nx, ny)) {
            if (trailBombs) this.dropBomb(x, y, events);
            x = nx;
            y = ny;
            stepsMoved++;
            playerPath.push({ x, y });
            if (wakeWave) {
              this.triggerWakeSweep(x, y, dx, dy, wakeHitIds, events, chainQueue);
              this.resolveChainPops(events, chainQueue);
            }
            if (pierce && killed) {
              // Keep sliding through!
              continue;
            }
          }
          break;
        }

        // Standard bump / momentum slam
        const dmg = isSlam ? 2 : 1;
        if (isSlam) {
          events.push({ type: 'slam_label', to: { x: nx, y: ny }, text: 'SLAM!' });
        }
        const killed = this.damageEnemy(foe, dmg, events, chainQueue, { x: nx, y: ny });
        this.resolveChainPops(events, chainQueue);

        if (killed && !this.getEnemyAt(nx, ny)) {
          if (trailBombs) this.dropBomb(x, y, events);
          if (wrapped) events.push({ type: 'wrap', from: { x, y }, to: { x: nx, y: ny } });
          x = nx;
          y = ny;
          stepsMoved++;
          playerPath.push({ x, y });
          if (wakeWave) {
            this.triggerWakeSweep(x, y, dx, dy, wakeHitIds, events, chainQueue);
            this.resolveChainPops(events, chainQueue);
          }
          if (pierce) {
            continue;
          }
        }
        break;
      }

      // Open tile: move onto it!
      if (trailBombs) {
        this.dropBomb(x, y, events);
      }
      if (wrapped) {
        events.push({ type: 'wrap', from: { x, y }, to: { x: nx, y: ny } });
      }
      x = nx;
      y = ny;
      stepsMoved++;
      playerPath.push({ x, y });
      events.push({ type: 'slide_step', from: playerPath[playerPath.length - 2], to: { x, y } });

      if (wakeWave) {
        this.triggerWakeSweep(x, y, dx, dy, wakeHitIds, events, chainQueue);
        this.resolveChainPops(events, chainQueue);
      }

      // Bumper redirect or Stop Pad brake
      const landedTile = this.tiles[y][x];
      if (isDeflector(landedTile)) {
        const nd = deflectDir(landedTile, dx, dy);
        dx = nd.x;
        dy = nd.y;
        events.push({ type: 'deflect', to: { x, y }, dir: vecToDir(dx, dy) });
      } else if (landedTile === 'anchor') {
        break;
      }
    }

    this.player = { x, y };

    // End-of-slide horizontal upgrades!
    if (doubleBounce && hitWall && this.enemies.length > 0) {
      const struckTiles: Pos[] = [];
      const hitBoss = new Set<number>();
      for (const dKey of ALL_DIRS) {
        const tx = x + DIR_VEC[dKey].x;
        const ty = y + DIR_VEC[dKey].y;
        if (!inBounds(tx, ty)) continue;
        struckTiles.push({ x: tx, y: ty });
        const foe = this.getEnemyAt(tx, ty);
        if (foe) {
          if (foe.size === 2) {
            if (hitBoss.has(foe.id)) continue;
            hitBoss.add(foe.id);
          }
          this.damageEnemy(foe, 1, events, chainQueue, { x: tx, y: ty });
        }
      }
      events.push({ type: 'double_bounce', from: { x, y }, to: { x, y }, tiles: struckTiles });
      this.resolveChainPops(events, chainQueue);
    }

    if (cornerSpark && hitWall && this.enemies.length > 0) {
      const sorted = this.enemies
        .filter((e) => e.hp > 0)
        .map((e) => {
          const c = enemyCenterTile(e);
          const d = Math.hypot(c.x - x, c.y - y);
          return { enemy: e, d };
        })
        .filter((item) => item.d <= 2.9)
        .sort((a, b) => a.d - b.d)
        .slice(0, 2);

      for (const item of sorted) {
        const targetTile = this.closestEnemyTile(item.enemy, { x, y });
        events.push({
          type: 'corner_spark',
          from: { x, y },
          to: targetTile,
          enemyId: item.enemy.id,
        });
        this.damageEnemy(item.enemy, 1, events, chainQueue, targetTile);
      }
      if (sorted.length > 0) {
        this.resolveChainPops(events, chainQueue);
      }
    }

    if (crossPulse && stepsMoved > 0 && this.enemies.length > 0) {
      const pulseTiles: Pos[] = [];
      const hitBoss = new Set<number>();
      for (const d of ALL_DIRS) {
        let cx = x + DIR_VEC[d].x;
        let cy = y + DIR_VEC[d].y;
        while (inBounds(cx, cy)) {
          if (this.tiles[cy][cx] === 'wall') break;
          pulseTiles.push({ x: cx, y: cy });
          const foe = this.getEnemyAt(cx, cy);
          if (foe) {
            if (foe.size === 2) {
              if (!hitBoss.has(foe.id)) {
                hitBoss.add(foe.id);
                this.damageEnemy(foe, 1, events, chainQueue, { x: cx, y: cy });
              }
            } else {
              this.damageEnemy(foe, 1, events, chainQueue, { x: cx, y: cy });
            }
          }
          cx += DIR_VEC[d].x;
          cy += DIR_VEC[d].y;
        }
      }
      if (pulseTiles.length > 0) {
        events.push({ type: 'cross_pulse', from: { x, y }, tiles: pulseTiles });
        this.resolveChainPops(events, chainQueue);
      }
    }

    if (magnetLand && stepsMoved > 0 && this.enemies.length > 0) {
      const pulledIds: Pos[] = [];
      for (const e of this.enemies) {
        if (e.hp <= 0 || e.size === 2) continue;
        const dMan = Math.abs(e.x - x) + Math.abs(e.y - y);
        if (dMan <= 1 || dMan > 3) continue;
        const pdx = x - e.x;
        const pdy = y - e.y;
        const stepX = Math.abs(pdx) >= Math.abs(pdy) ? Math.sign(pdx) : 0;
        const stepY = stepX === 0 ? Math.sign(pdy) : 0;
        const tx = e.x + stepX;
        const ty = e.y + stepY;
        if (
          inBounds(tx, ty) &&
          this.tiles[ty][tx] !== 'wall' &&
          !isDeflector(this.tiles[ty][tx]) &&
          !(tx === x && ty === y) &&
          !this.getEnemyAt(tx, ty, e.id)
        ) {
          events.push({
            type: 'magnet_pull',
            from: { x: e.x, y: e.y },
            to: { x: tx, y: ty },
            enemyId: e.id,
          });
          e.x = tx;
          e.y = ty;
          pulledIds.push({ x: tx, y: ty });
          this.checkCrackAt(e, tx, ty, events, chainQueue);
        }
      }
      if (pulledIds.length > 0) {
        this.resolveChainPops(events, chainQueue);
      }
    }

    if (cloneShadow && this.enemies.length > 0) {
      this.runShadowEcho(startPos, OPPOSITE_DIR[dir], wrap, pierce, wakeWave, events, chainQueue);
    }

    return this.finishTurnAfterPlayerAction(events, chainQueue, playerPath, hitSlam);
  }

  performWait(): SlideTurnResult {
    if (this.phase !== 'playing') {
      return {
        moved: false,
        events: [],
        playerPath: [{ ...this.player }],
        hitSlam: false,
        roomCleared: false,
        phase: this.phase,
      };
    }

    this.turns++;
    const events: SlideEvent[] = [{ type: 'wait_pulse', to: { ...this.player } }];
    const chainQueue: Pos[] = [];
    return this.finishTurnAfterPlayerAction(events, chainQueue, [{ ...this.player }], false);
  }

  private finishTurnAfterPlayerAction(
    events: SlideEvent[],
    chainQueue: Pos[],
    playerPath: Pos[],
    hitSlam: boolean
  ): SlideTurnResult {
    // Timer bombs tick down & pop before enemies act
    this.tickBombs(events, chainQueue);

    // Check room clear right after player + bomb effects
    if (this.checkRoomClear(events)) {
      return {
        moved: true,
        events,
        playerPath,
        hitSlam,
        roomCleared: true,
        phase: this.phase,
      };
    }

    // Execute enemy phase
    this.runEnemyPhase(events, chainQueue);

    // Check if crack/chain pops killed remaining enemies during enemy phase!
    if (this.checkRoomClear(events)) {
      return {
        moved: true,
        events,
        playerPath,
        hitSlam,
        roomCleared: true,
        phase: this.phase,
      };
    }

    if (this.hp <= 0) {
      this.hp = 0;
      this.phase = 'lost';
      events.push({ type: 'run_lost' });
    } else {
      this.computeEnemyIntents();
    }

    return {
      moved: true,
      events,
      playerPath,
      hitSlam,
      roomCleared: false,
      phase: this.phase,
    };
  }

  private closestEnemyTile(e: EnemyEntity, target: Pos): Pos {
    let best = { x: e.x, y: e.y };
    let bestD = Infinity;
    for (const t of enemyTiles(e)) {
      const d = Math.hypot(t.x - target.x, t.y - target.y);
      if (d < bestD) {
        bestD = d;
        best = t;
      }
    }
    return best;
  }

  private runShadowEcho(
    start: Pos,
    dir: Dir,
    wrap: boolean,
    pierce: boolean,
    wakeWave: boolean,
    events: SlideEvent[],
    chainQueue: Pos[]
  ): void {
    let ex = start.x;
    let ey = start.y;
    let edx = DIR_VEC[dir].x;
    let edy = DIR_VEC[dir].y;
    const echoPath: Pos[] = [{ x: ex, y: ey }];
    let steps = 0;
    const echoWakeHits = new Set<number>();
    const visited = new Set<string>();

    for (let i = 0; i < GRID_SIZE * GRID_SIZE; i++) {
      const sk = `${ex},${ey},${edx},${edy}`;
      if (visited.has(sk)) break;
      visited.add(sk);

      let nx = ex + edx;
      let ny = ey + edy;
      if (!inBounds(nx, ny)) {
        if (!wrap) break;
        nx = (nx + GRID_SIZE) % GRID_SIZE;
        ny = (ny + GRID_SIZE) % GRID_SIZE;
      }
      if (this.tiles[ny][nx] === 'wall') break;

      const foe = this.getEnemyAt(nx, ny);
      if (foe) {
        const dmg = steps >= 2 ? 2 : 1;
        const killed = this.damageEnemy(foe, dmg, events, chainQueue, { x: nx, y: ny });
        this.resolveChainPops(events, chainQueue);
        echoPath.push({ x: nx, y: ny });
        ex = nx;
        ey = ny;
        steps++;
        if (!pierce || !killed) break;
        continue;
      }

      ex = nx;
      ey = ny;
      steps++;
      echoPath.push({ x: ex, y: ey });

      if (wakeWave) {
        this.triggerWakeSweep(ex, ey, edx, edy, echoWakeHits, events, chainQueue);
        this.resolveChainPops(events, chainQueue);
      }

      const tile = this.tiles[ey][ex];
      if (isDeflector(tile)) {
        const nd = deflectDir(tile, edx, edy);
        edx = nd.x;
        edy = nd.y;
      }
    }

    if (echoPath.length > 1) {
      events.push({ type: 'echo_slide', path: echoPath });
    }
  }

  private runEnemyPhase(events: SlideEvent[], chainQueue: Pos[]): void {
    const snapshot = this.enemies.filter((e) => e.hp > 0);
    for (const e of snapshot) {
      if (e.hp <= 0) continue;
      const intent = e.intent;

      if (e.kind === 'guard') {
        if (intent.kind === 'rest') {
          e.restTurns = 0;
          continue;
        }
        e.restTurns = 1;
      }

      if (intent.kind === 'step' || intent.kind === 'leap') {
        if (intent.attacksPlayer || (intent.to.x === this.player.x && intent.to.y === this.player.y)) {
          this.hurtPlayer(1, { x: e.x, y: e.y }, events);
        } else if (
          inBounds(intent.to.x, intent.to.y) &&
          this.tiles[intent.to.y][intent.to.x] !== 'wall' &&
          !isDeflector(this.tiles[intent.to.y][intent.to.x]) &&
          !this.getEnemyAt(intent.to.x, intent.to.y, e.id)
        ) {
          events.push({
            type: 'enemy_move',
            from: { x: e.x, y: e.y },
            to: { ...intent.to },
            enemyId: e.id,
          });
          e.x = intent.to.x;
          e.y = intent.to.y;
          this.checkCrackAt(e, e.x, e.y, events, chainQueue);
          this.resolveChainPops(events, chainQueue);
        }
      } else if (intent.kind === 'aim_laser') {
        // Next turn it fires!
        e.laserPhase = 'fire';
      } else if (intent.kind === 'fire_laser') {
        const beamTiles = this.computeLaserRay({ x: e.x, y: e.y }, intent.dir);
        events.push({
          type: 'enemy_laser',
          from: { x: e.x, y: e.y },
          tiles: beamTiles,
          enemyId: e.id,
        });
        if (beamTiles.some((t) => t.x === this.player.x && t.y === this.player.y)) {
          this.hurtPlayer(1, { x: e.x, y: e.y }, events);
        }
        e.laserPhase = 'aim';
      } else if (intent.kind === 'boss_slam') {
        events.push({
          type: 'boss_slam',
          from: { x: e.x, y: e.y },
          tiles: intent.tiles,
          enemyId: e.id,
        });
        if (intent.tiles.some((t) => t.x === this.player.x && t.y === this.player.y)) {
          this.hurtPlayer(1, { x: e.x, y: e.y }, events);
        }
        e.bossCycle++;
        // Nudge boss 1 tile toward player if clear on every other cycle
        if (e.bossCycle % 2 === 0) {
          const bdx = Math.sign(this.player.x - (e.x + 0.5));
          const bdy = Math.sign(this.player.y - (e.y + 0.5));
          const moves: Pos[] = [
            { x: bdx, y: 0 },
            { x: 0, y: bdy },
          ];
          for (const m of moves) {
            if (m.x === 0 && m.y === 0) continue;
            if (this.canBossMoveTo(e, e.x + m.x, e.y + m.y)) {
              events.push({
                type: 'enemy_move',
                from: { x: e.x, y: e.y },
                to: { x: e.x + m.x, y: e.y + m.y },
                enemyId: e.id,
              });
              e.x += m.x;
              e.y += m.y;
              break;
            }
          }
        }
      }
    }
  }

  private hurtPlayer(amount: number, from: Pos, events: SlideEvent[]): void {
    this.hp = Math.max(0, this.hp - amount);
    events.push({ type: 'player_hurt', from, to: { ...this.player }, amount });
  }
}
