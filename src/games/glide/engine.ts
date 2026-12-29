import { createRNG, fromState, type PRNG } from '../../core/prng';
import type { RouteOption, UpgradeDef, UpgradeOffer } from '../../core/types';
import {
  GLIDE_UPGRADE_MAP,
  GLIDE_UPGRADES,
  hasWaitPulseMod,
  pickGlideRoutes,
  rollGlideDraft,
  STARTER_GLIDE_MODS,
} from './upgrades';

export const GRID_SIZE = 6;
export const TILE_SIZE = 56;
export const BOARD_W = GRID_SIZE * TILE_SIZE; // 336
export const BOARD_H = GRID_SIZE * TILE_SIZE; // 336
export const BOARD_X = (390 - BOARD_W) / 2; // 27
export const BOARD_Y = 56; // Fits inside upper ~396px (56..392)
export const TOTAL_STAGES = 6;
export const PLAYER_MAX_HP = 5;
export const MAX_BOMBS = 6;
export const OVERTIME_TURN = 36;
export const OVERTIME_INTERVAL = 4;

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

export type TileType =
  | 'floor'
  | 'wall'
  | 'bumper_slash'
  | 'bumper_backslash'
  | 'crack'
  | 'anchor'
  | 'void';

export type EnemyKind = 'pawn' | 'guard' | 'hopper' | 'laser' | 'splitter' | 'boss';

export type EnemyIntent =
  | { kind: 'none' }
  | { kind: 'rest' }
  | { kind: 'step'; to: Pos; attacksPlayer: boolean }
  | { kind: 'leap'; to: Pos; dir: Pos; attacksPlayer: boolean; friendlyFire?: boolean }
  | { kind: 'aim_laser'; dir: Pos; tiles: Pos[] }
  | { kind: 'fire_laser'; dir: Pos; tiles: Pos[] }
  | { kind: 'boss_slam'; axis: 'row' | 'col'; laneStart: number; tiles: Pos[] };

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
  hopperDir: Pos | null;
  bossCycle: number;
  isMini?: boolean;
  intent: EnemyIntent;
}

export interface BombEntity {
  id: number;
  x: number;
  y: number;
  fuse: number;
}

export interface CrystalEntity {
  id: number;
  x: number;
  y: number;
  hp: number;
}

export interface ObeliskEntity {
  id: number;
  x: number;
  y: number;
  ttl: number;
}

export interface SpringPad {
  x: number;
  y: number;
}

export interface GlideRoom {
  stageIndex: number; // 0..5 (or higher in Encore)
  routeId: string;
  tiles: TileType[][]; // [y][x]
  playerStart: Pos;
  enemies: EnemyEntity[];
  crystals: CrystalEntity[];
  isBossRoom: boolean;
}

export interface RoomReachability {
  reachable: boolean;
  validDirections: number;
  visitedCount: number;
  nonWallCount: number;
  stopCount: number;
  interiorStopCount: number;
  sweptCount: number;
  noSinkTraps: boolean;
}

export type GlidePhase = 'playing' | 'upgrade' | 'route' | 'won' | 'lost';

export interface GlideEvent {
  type:
    | 'slide_step'
    | 'wrap'
    | 'deflect'
    | 'bump_wall'
    | 'void_rim'
    | 'wait_pulse'
    | 'hit_enemy'
    | 'pop_enemy'
    | 'void_ko'
    | 'slam_label'
    | 'swap'
    | 'shove'
    | 'crush'
    | 'pinball_rebound'
    | 'newton_transfer'
    | 'redirect_beam'
    | 'spring_launch'
    | 'spring_forge'
    | 'crack_break'
    | 'crystal_pop'
    | 'obelisk_drop'
    | 'obelisk_expire'
    | 'electrify'
    | 'electric_zap'
    | 'wake_sweep'
    | 'magnet_pull'
    | 'cross_rotate'
    | 'echo_slide'
    | 'bomb_drop'
    | 'bomb_explode'
    | 'chain_pop'
    | 'split_spawn'
    | 'enemy_move'
    | 'enemy_laser'
    | 'boss_slam'
    | 'friendly_fire'
    | 'overtime_ring'
    | 'player_hurt'
    | 'player_shield_block'
    | 'player_heal'
    | 'stage_clear'
    | 'run_won'
    | 'run_lost'
    | 'starter_mod';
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
  segments?: Pos[][];
  color?: string;
}

export interface GlideTurnResult {
  moved: boolean;
  events: GlideEvent[];
  playerPath: Pos[];
  pathSegments: Pos[][];
  echoPath: Pos[];
  hitSlam: boolean;
  stageCleared: boolean;
  phase: GlidePhase;
  chainCount: number;
  modTriggers: number;
  triggeredModIds: string[];
}

export interface PreviewHit {
  x: number;
  y: number;
  dmg: number;
  killed: boolean;
  label?: string;
  voidKo?: boolean;
  crystal?: boolean;
}

export interface PreviewPill {
  x: number;
  y: number;
  text: string;
  kind: 'slam' | 'ko' | 'crush' | 'void' | 'crystal' | 'zap' | 'swap' | 'dmg';
}

export interface SlidePreview {
  dir: Dir;
  moved: boolean;
  path: Pos[];
  segments: Pos[][];
  stopPos: Pos;
  stopPadHit: boolean;
  deflects: Pos[];
  hits: PreviewHit[];
  pills: PreviewPill[];
  echoPath: Pos[];
  echoSegments: Pos[][];
  wakeTiles: Pos[];
  crystalTiles: Pos[];
  isSlam: boolean;
  stepsMoved: number;
  wouldClearStage: boolean;
}

export function tileKey(x: number, y: number): string {
  return `${x},${y}`;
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

export function isSolidTerrain(tile: TileType): boolean {
  return tile === 'wall';
}

export function isPassableForPlayer(tile: TileType): boolean {
  return tile !== 'wall' && tile !== 'void';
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

export function rotateClockwise(v: Pos): Pos {
  return { x: -v.y, y: v.x };
}

export function vecToDir(dx: number, dy: number): Dir {
  if (dx > 0) return 'right';
  if (dx < 0) return 'left';
  if (dy > 0) return 'down';
  return 'up';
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

export function isOuterRing(x: number, y: number): boolean {
  return x === 0 || x === GRID_SIZE - 1 || y === 0 || y === GRID_SIZE - 1;
}

export function createEmptyGrid(): TileType[][] {
  return Array.from({ length: GRID_SIZE }, () =>
    Array.from({ length: GRID_SIZE }, () => 'floor' as TileType)
  );
}

/** Split a cell path into contiguous non-wrapping segments for clean rendering. */
export function splitPathSegments(path: Pos[]): Pos[][] {
  if (path.length === 0) return [];
  const segs: Pos[][] = [[path[0]]];
  for (let i = 1; i < path.length; i++) {
    const prev = path[i - 1];
    const cur = path[i];
    const d = Math.abs(cur.x - prev.x) + Math.abs(cur.y - prev.y);
    if (d > 1) {
      segs.push([cur]);
    } else {
      segs[segs.length - 1].push(cur);
    }
  }
  return segs;
}

/**
 * GLIDE's No-Sink-Trap Slide-Graph Reachability Verifier:
 * - Orthogonal connectivity across all passable tiles (floor, anchor, crack, bumpers)
 * - >=2 valid starting directions from playerStart
 * - All enemies reachable
 * - >=2 interior Stop Pads ('anchor')
 * - >=8 true stopping tiles
 * - 100% passable tile sweepability
 * - ZERO inescapable pockets: from every reachable stopping tile, 100% of passable tiles remain sweepable
 */
export function checkRoomReachability(room: GlideRoom): RoomReachability {
  let passableCount = 0;
  for (let y = 0; y < GRID_SIZE; y++) {
    for (let x = 0; x < GRID_SIZE; x++) {
      if (isPassableForPlayer(room.tiles[y][x])) passableCount++;
    }
  }

  const visited = Array.from({ length: GRID_SIZE }, () => Array<boolean>(GRID_SIZE).fill(false));
  const queue: Pos[] = [];

  if (
    inBounds(room.playerStart.x, room.playerStart.y) &&
    isPassableForPlayer(room.tiles[room.playerStart.y][room.playerStart.x])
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
      if (inBounds(nx, ny) && !visited[ny][nx] && isPassableForPlayer(room.tiles[ny][nx])) {
        visited[ny][nx] = true;
        queue.push({ x: nx, y: ny });
      }
    }
  }

  let validDirections = 0;
  for (const d of ALL_DIRS) {
    const nx = room.playerStart.x + DIR_VEC[d].x;
    const ny = room.playerStart.y + DIR_VEC[d].y;
    if (inBounds(nx, ny) && isPassableForPlayer(room.tiles[ny][nx])) {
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

  // Slide-graph BFS (ignores enemies & crystals) with No-Sink-Trap guarantee
  const stopSet = new Set<string>();
  const trueStops = new Set<string>();
  const sweptSet = new Set<string>();
  const adj = new Map<string, Array<{ to: string; swept: string[] }>>();
  const stopQueue: Pos[] = [];

  if (
    inBounds(room.playerStart.x, room.playerStart.y) &&
    isPassableForPlayer(room.tiles[room.playerStart.y][room.playerStart.x])
  ) {
    const sk = tileKey(room.playerStart.x, room.playerStart.y);
    stopSet.add(sk);
    sweptSet.add(sk);
    stopQueue.push({ ...room.playerStart });
  }

  while (stopQueue.length > 0) {
    const cur = stopQueue.shift()!;
    const ck = tileKey(cur.x, cur.y);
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
        if (slideStates.has(stateKey)) break;
        slideStates.add(stateKey);

        const nx = x + dx;
        const ny = y + dy;
        if (!inBounds(nx, ny) || !isPassableForPlayer(room.tiles[ny][nx])) {
          stoppedCleanly = true;
          break;
        }

        x = nx;
        y = ny;
        steps++;
        const nk = tileKey(x, y);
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
        const ek = tileKey(x, y);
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

  // Verify NO inescapable sink traps from ANY reachable stopping tile
  let noSinkTraps = true;
  if (trueStops.size >= 8 && sweptSet.size === passableCount) {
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
      if (sweptFromS.size !== passableCount) {
        noSinkTraps = false;
        break;
      }
    }
  } else {
    noSinkTraps = false;
  }

  const reachable =
    visitedCount === passableCount &&
    validDirections >= 2 &&
    enemiesReachable &&
    trueStops.size >= 8 &&
    interiorStopCount >= 2 &&
    sweptSet.size === passableCount &&
    noSinkTraps;

  return {
    reachable,
    validDirections,
    visitedCount,
    nonWallCount: passableCount,
    stopCount: trueStops.size,
    interiorStopCount,
    sweptCount: sweptSet.size,
    noSinkTraps,
  };
}

function makeEnemy(
  id: number,
  kind: EnemyKind,
  x: number,
  y: number,
  rng: PRNG,
  encoreScale = 0,
  isMini = false
): EnemyEntity {
  const isBoss = kind === 'boss';
  const baseHp = isBoss ? 12 + encoreScale * 3 : kind === 'guard' || kind === 'splitter' ? 2 : 1;
  return {
    id,
    kind,
    x,
    y,
    size: isBoss ? 2 : 1,
    hp: baseHp,
    maxHp: baseHp,
    restTurns: kind === 'guard' ? (rng.chance(0.5) ? 1 : 0) : 0,
    laserPhase: 'aim',
    laserDir: null,
    hopperDir: null,
    bossCycle: 0,
    isMini,
    intent: { kind: 'none' },
  };
}

function placeInteriorAnchors(
  tiles: TileType[][],
  occupied: Set<string>,
  targetCount: number,
  rng: PRNG
): void {
  const placed: Pos[] = [];
  const candidates: Pos[] = [];
  for (let y = 1; y <= GRID_SIZE - 2; y++) {
    for (let x = 1; x <= GRID_SIZE - 2; x++) {
      if (!occupied.has(tileKey(x, y)) && tiles[y][x] === 'floor') {
        candidates.push({ x, y });
      }
    }
  }

  const countAdjBlocked = (x: number, y: number): number => {
    let adj = 0;
    for (const d of ALL_DIRS) {
      const nx = x + DIR_VEC[d].x;
      const ny = y + DIR_VEC[d].y;
      if (inBounds(nx, ny) && !isPassableForPlayer(tiles[ny][nx])) adj++;
    }
    return adj;
  };

  const passes = [
    { maxAdj: 0, minDist: 3, distinctAxis: true },
    { maxAdj: 0, minDist: 2, distinctAxis: false },
    { maxAdj: 2, minDist: 2, distinctAxis: false },
  ];

  for (const pass of passes) {
    if (placed.length >= targetCount) break;
    for (const pos of rng.shuffle(candidates)) {
      if (placed.length >= targetCount) break;
      if (occupied.has(tileKey(pos.x, pos.y))) continue;
      if (countAdjBlocked(pos.x, pos.y) > pass.maxAdj) continue;
      const tooClose = placed.some(
        (p) =>
          Math.abs(p.x - pos.x) + Math.abs(p.y - pos.y) < pass.minDist ||
          (pass.distinctAxis && (p.x === pos.x || p.y === pos.y))
      );
      if (tooClose) continue;
      tiles[pos.y][pos.x] = 'anchor';
      occupied.add(tileKey(pos.x, pos.y));
      placed.push(pos);
    }
  }
}

function buildFallbackRoom(stageIndex: number, routeId: string, rng: PRNG, encoreWave = 0): GlideRoom {
  const tiles = createEmptyGrid();
  let nextId = 1;
  let nextCrystalId = 1;
  const enemies: EnemyEntity[] = [];
  const crystals: CrystalEntity[] = [];
  const isBossRoom = stageIndex >= TOTAL_STAGES - 1 || encoreWave > 0;

  if (isBossRoom) {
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
    tiles[4][0] = 'void';
    crystals.push({ id: nextCrystalId++, x: 4, y: 2, hp: 1 });
    enemies.push(makeEnemy(nextId++, 'boss', 2, 1, rng, encoreWave));
    enemies.push(makeEnemy(nextId++, 'pawn', 0, 3, rng));
    enemies.push(makeEnemy(nextId++, 'pawn', 5, 3, rng));
    return {
      stageIndex,
      routeId,
      tiles,
      playerStart: { x: 2, y: 5 },
      enemies,
      crystals,
      isBossRoom: true,
    };
  }

  tiles[2][0] = 'wall';
  tiles[3][5] = 'wall';
  tiles[0][2] = 'wall';
  if (stageIndex >= 1) {
    tiles[0][4] = 'bumper_backslash';
    tiles[3][3] = 'crack';
  }
  if (stageIndex >= 2) {
    tiles[5][5] = 'void';
  }
  if (stageIndex >= 3) {
    tiles[5][1] = 'bumper_slash';
    tiles[2][3] = 'crack';
  }
  tiles[4][1] = 'anchor';
  tiles[1][4] = 'anchor';

  crystals.push({ id: nextCrystalId++, x: 3, y: 2, hp: 1 });

  const spawns: Array<{ kind: EnemyKind; pos: Pos }> = [
    { kind: 'pawn', pos: { x: 2, y: 1 } },
    { kind: stageIndex >= 1 ? 'guard' : 'pawn', pos: { x: 3, y: 1 } },
    { kind: stageIndex >= 2 ? 'hopper' : 'pawn', pos: { x: 0, y: 0 } },
  ];
  if (stageIndex >= 1) spawns.push({ kind: 'pawn', pos: { x: 5, y: 1 } });
  if (stageIndex >= 2) spawns.push({ kind: 'splitter', pos: { x: 4, y: 0 } });
  if (stageIndex >= 3) spawns.push({ kind: 'laser', pos: { x: 5, y: 0 } });
  if (stageIndex >= 4) spawns.push({ kind: 'guard', pos: { x: 0, y: 3 } });

  for (const s of spawns) {
    if (!isPassableForPlayer(tiles[s.pos.y][s.pos.x])) tiles[s.pos.y][s.pos.x] = 'floor';
    enemies.push(makeEnemy(nextId++, s.kind, s.pos.x, s.pos.y, rng));
  }

  return {
    stageIndex,
    routeId,
    tiles,
    playerStart: { x: 2, y: 4 },
    enemies,
    crystals,
    isBossRoom: false,
  };
}

export function generateGlideRoom(
  stageIndex: number,
  rng: PRNG,
  routeId = 'standard',
  encoreWave = 0
): { room: GlideRoom; usedFallback: boolean } {
  const isBossRoom = stageIndex >= TOTAL_STAGES - 1 || encoreWave > 0;

  for (let attempt = 0; attempt < 240; attempt++) {
    const tiles = createEmptyGrid();
    let nextId = 1;
    let nextCrystalId = 1;
    const enemies: EnemyEntity[] = [];
    const crystals: CrystalEntity[] = [];
    const occupied = new Set<string>();

    const playerStart: Pos = isBossRoom
      ? { x: rng.int(1, 4), y: 5 }
      : { x: rng.int(1, 4), y: rng.int(4, 5) };
    occupied.add(tileKey(playerStart.x, playerStart.y));

    if (isBossRoom) {
      const bx = rng.int(1, 3);
      const by = rng.int(0, 1);
      const boss = makeEnemy(nextId++, 'boss', bx, by, rng, encoreWave);
      enemies.push(boss);
      for (const t of enemyTiles(boss)) occupied.add(tileKey(t.x, t.y));

      const wallCandidates: Pos[] = [
        { x: 0, y: 0 },
        { x: 5, y: 0 },
        { x: 0, y: 5 },
        { x: 5, y: 5 },
        { x: 0, y: 3 },
        { x: 5, y: 3 },
      ];
      const wallTarget = rng.int(2, 4);
      let wallsPlaced = 0;
      for (const wc of rng.shuffle(wallCandidates)) {
        if (wallsPlaced >= wallTarget) break;
        if (occupied.has(tileKey(wc.x, wc.y))) continue;
        tiles[wc.y][wc.x] = 'wall';
        occupied.add(tileKey(wc.x, wc.y));
        wallsPlaced++;
      }

      // 1 corner/edge void pit for minion Void KOs
      const voidCandidates = rng
        .shuffle([
          { x: 0, y: 0 },
          { x: 5, y: 0 },
          { x: 0, y: 4 },
          { x: 5, y: 4 },
        ])
        .filter((p) => !occupied.has(tileKey(p.x, p.y)));
      if (voidCandidates.length > 0) {
        tiles[voidCandidates[0].y][voidCandidates[0].x] = 'void';
        occupied.add(tileKey(voidCandidates[0].x, voidCandidates[0].y));
      }

      // 2 bumpers on side edges
      const bumperSpots = rng
        .shuffle([
          { x: 0, y: 2 },
          { x: 5, y: 2 },
          { x: 0, y: 4 },
          { x: 5, y: 4 },
        ])
        .filter((p) => !occupied.has(tileKey(p.x, p.y)));
      for (let i = 0; i < Math.min(2, bumperSpots.length); i++) {
        const bp = bumperSpots[i];
        tiles[bp.y][bp.x] = i % 2 === 0 ? 'bumper_slash' : 'bumper_backslash';
        occupied.add(tileKey(bp.x, bp.y));
      }

      // 2 crack tiles
      const crackSpots = rng
        .shuffle([
          { x: 1, y: 3 },
          { x: 4, y: 3 },
          { x: 2, y: 3 },
          { x: 3, y: 3 },
        ])
        .filter((p) => !occupied.has(tileKey(p.x, p.y)) && tiles[p.y][p.x] === 'floor');
      for (let i = 0; i < Math.min(2, crackSpots.length); i++) {
        tiles[crackSpots[i].y][crackSpots[i].x] = 'crack';
      }

      // 2 interior Stop Pads
      placeInteriorAnchors(tiles, occupied, 2, rng);

      // 1-2 volatile Pop Crystals
      const crystalPool: Pos[] = [];
      for (let y = 1; y <= 4; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          if (!occupied.has(tileKey(x, y)) && tiles[y][x] === 'floor') {
            const d = Math.abs(x - playerStart.x) + Math.abs(y - playerStart.y);
            if (d >= 2) crystalPool.push({ x, y });
          }
        }
      }
      for (const cp of rng.shuffle(crystalPool).slice(0, encoreWave > 0 ? 2 : 1)) {
        crystals.push({ id: nextCrystalId++, x: cp.x, y: cp.y, hp: 1 });
        occupied.add(tileKey(cp.x, cp.y));
      }

      // 2 helper pawns (or 1 pawn + 1 splitter in Encore!)
      const pawnSpots: Pos[] = [];
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          if (occupied.has(tileKey(x, y)) || tiles[y][x] !== 'floor') continue;
          const d = Math.abs(x - playerStart.x) + Math.abs(y - playerStart.y);
          if (d >= 3) pawnSpots.push({ x, y });
        }
      }
      const chosen = rng.shuffle(pawnSpots).slice(0, 2);
      chosen.forEach((pp, idx) => {
        const k: EnemyKind = encoreWave > 0 && idx === 1 ? 'splitter' : 'pawn';
        enemies.push(makeEnemy(nextId++, k, pp.x, pp.y, rng));
        occupied.add(tileKey(pp.x, pp.y));
      });
    } else {
      // Standard stage 1..5 shaped by route archetype
      const wallTarget =
        routeId === 'pillar_maze'
          ? rng.int(4, 5)
          : stageIndex === 0
            ? rng.int(2, 3)
            : stageIndex <= 2
              ? rng.int(2, 4)
              : rng.int(3, 4);
      const bumperTarget =
        routeId === 'bumper_lab'
          ? rng.int(3, 4)
          : stageIndex === 0
            ? rng.int(0, 1)
            : rng.int(1, 2);
      const voidTarget =
        routeId === 'void_rim'
          ? 2
          : stageIndex === 0
            ? 1
            : rng.chance(0.75)
              ? 1
              : 2;
      const crackTarget = stageIndex === 0 ? 1 : rng.int(1, 2);
      const crystalTarget = routeId === 'crystal_vault' ? rng.int(2, 3) : stageIndex >= 1 ? 1 : rng.chance(0.7) ? 1 : 0;
      const anchorTarget = routeId === 'pillar_maze' ? rng.int(2, 3) : 2;

      const allTiles: Pos[] = [];
      for (let y = 0; y < GRID_SIZE; y++) {
        for (let x = 0; x < GRID_SIZE; x++) {
          if (!occupied.has(tileKey(x, y))) allTiles.push({ x, y });
        }
      }

      // Walls
      let wallsPlaced = 0;
      for (const pos of rng.shuffle(allTiles)) {
        if (wallsPlaced >= wallTarget) break;
        const dPlayer = Math.abs(pos.x - playerStart.x) + Math.abs(pos.y - playerStart.y);
        if (dPlayer <= 1) continue;
        let adjBlocked = 0;
        for (const d of ALL_DIRS) {
          const nx = pos.x + DIR_VEC[d].x;
          const ny = pos.y + DIR_VEC[d].y;
          if (inBounds(nx, ny) && !isPassableForPlayer(tiles[ny][nx])) adjBlocked++;
        }
        if (adjBlocked >= 2) continue;
        tiles[pos.y][pos.x] = 'wall';
        occupied.add(tileKey(pos.x, pos.y));
        wallsPlaced++;
      }

      // Void Pits (great on outer corners or offset interior tiles)
      let voidsPlaced = 0;
      const voidPool = rng.shuffle(
        allTiles.filter((pos) => {
          if (occupied.has(tileKey(pos.x, pos.y))) return false;
          const dPlayer = Math.abs(pos.x - playerStart.x) + Math.abs(pos.y - playerStart.y);
          if (dPlayer <= 1) return false;
          if (routeId !== 'void_rim' && !isOuterRing(pos.x, pos.y) && rng.chance(0.65)) return false;
          return true;
        })
      );
      for (const pos of voidPool) {
        if (voidsPlaced >= voidTarget) break;
        let adjBlocked = 0;
        for (const d of ALL_DIRS) {
          const nx = pos.x + DIR_VEC[d].x;
          const ny = pos.y + DIR_VEC[d].y;
          if (inBounds(nx, ny) && !isPassableForPlayer(tiles[ny][nx])) adjBlocked++;
        }
        if (adjBlocked >= 1) continue;
        tiles[pos.y][pos.x] = 'void';
        occupied.add(tileKey(pos.x, pos.y));
        voidsPlaced++;
      }

      // Bumpers / deflectors
      let bumpersPlaced = 0;
      for (const pos of rng.shuffle(allTiles)) {
        if (bumpersPlaced >= bumperTarget) break;
        if (occupied.has(tileKey(pos.x, pos.y))) continue;
        const dPlayer = Math.abs(pos.x - playerStart.x) + Math.abs(pos.y - playerStart.y);
        if (dPlayer < 2) continue;
        let openSides = 0;
        for (const d of ALL_DIRS) {
          const nx = pos.x + DIR_VEC[d].x;
          const ny = pos.y + DIR_VEC[d].y;
          if (inBounds(nx, ny) && isPassableForPlayer(tiles[ny][nx])) openSides++;
        }
        if (openSides < 3) continue;
        tiles[pos.y][pos.x] = rng.chance(0.5) ? 'bumper_slash' : 'bumper_backslash';
        occupied.add(tileKey(pos.x, pos.y));
        bumpersPlaced++;
      }

      // Crack tiles
      let cracksPlaced = 0;
      for (const pos of rng.shuffle(allTiles)) {
        if (cracksPlaced >= crackTarget) break;
        if (occupied.has(tileKey(pos.x, pos.y)) || tiles[pos.y][pos.x] !== 'floor') continue;
        tiles[pos.y][pos.x] = 'crack';
        cracksPlaced++;
      }

      // Interior Stop Pads
      placeInteriorAnchors(tiles, occupied, anchorTarget, rng);

      // Volatile Pop Crystals
      let crystalsPlaced = 0;
      for (const pos of rng.shuffle(allTiles)) {
        if (crystalsPlaced >= crystalTarget) break;
        if (occupied.has(tileKey(pos.x, pos.y)) || tiles[pos.y][pos.x] !== 'floor') continue;
        const dPlayer = Math.abs(pos.x - playerStart.x) + Math.abs(pos.y - playerStart.y);
        if (dPlayer < 2) continue;
        crystals.push({ id: nextCrystalId++, x: pos.x, y: pos.y, hp: 1 });
        occupied.add(tileKey(pos.x, pos.y));
        crystalsPlaced++;
      }

      // Enemy Roster per stage (showcasing all 6 enemy types!)
      let roster: EnemyKind[];
      switch (stageIndex) {
        case 0:
          roster = ['pawn', 'pawn', 'pawn'];
          break;
        case 1:
          roster = ['pawn', 'pawn', 'guard', 'splitter'];
          break;
        case 2:
          roster = ['pawn', 'guard', 'hopper', 'splitter'];
          break;
        case 3:
          roster = ['pawn', 'guard', 'hopper', 'laser', 'splitter'];
          break;
        case 4:
        default:
          roster = ['guard', 'guard', 'hopper', 'laser', 'splitter', 'pawn'];
          break;
      }

      const enemyCandidates = rng.shuffle(
        allTiles.filter((p) => {
          if (occupied.has(tileKey(p.x, p.y))) return false;
          if (tiles[p.y][p.x] !== 'floor' && tiles[p.y][p.x] !== 'crack') return false;
          const distP = Math.abs(p.x - playerStart.x) + Math.abs(p.y - playerStart.y);
          return distP >= 2;
        })
      );
      if (enemyCandidates.length < roster.length) continue;

      for (let i = 0; i < roster.length; i++) {
        const pos = enemyCandidates[i];
        enemies.push(makeEnemy(nextId++, roster[i], pos.x, pos.y, rng));
        occupied.add(tileKey(pos.x, pos.y));
      }
    }

    const room: GlideRoom = {
      stageIndex,
      routeId,
      tiles,
      playerStart,
      enemies,
      crystals,
      isBossRoom,
    };

    const check = checkRoomReachability(room);
    if (check.reachable) {
      return { room, usedFallback: false };
    }
  }

  return { room: buildFallbackRoom(stageIndex, routeId, rng, encoreWave), usedFallback: true };
}

export class GlideSim {
  rng: PRNG;
  seedCode: string;
  stageIndex = 0; // 0..5 (or higher in Encore)
  encoreWave = 0;
  isEncore = false;
  cozy = false;
  routeId = 'standard';
  lastRouteId: string | null = null;

  tiles: TileType[][] = createEmptyGrid();
  player: Pos = { x: 2, y: 4 };
  hp = PLAYER_MAX_HP;
  maxHp = PLAYER_MAX_HP;
  tempShields = 0;

  enemies: EnemyEntity[] = [];
  bombs: BombEntity[] = [];
  crystals: CrystalEntity[] = [];
  obelisks: ObeliskEntity[] = [];
  springs: SpringPad[] = [];
  electrified = new Set<string>();

  upgrades = new Set<string>();
  ownedUpgradeDefs: UpgradeDef[] = [];
  phase: GlidePhase = 'playing';

  turns = 0;
  stageTurns = 0;
  defeatedCount = 0;
  stagesCleared = 0;
  bestChain = 0;
  maxChain = 0;
  modTriggersTotal = 0;
  isBossRoom = false;
  starterModName = '';
  unreachableRooms = 0;

  lastRoomReachability: RoomReachability = {
    reachable: true,
    validDirections: 4,
    visitedCount: 36,
    nonWallCount: 36,
    stopCount: 16,
    interiorStopCount: 2,
    sweptCount: 36,
    noSinkTraps: true,
  };

  private nextEnemyId = 100;
  private nextBombId = 1;
  private nextObeliskId = 1;
  private nextCrystalId = 100;
  private processedDeadIds = new Set<number>();

  // Per-turn tracking
  private activeChain = 0;
  private activeModTriggers = 0;
  private activeTriggeredMods = new Set<string>();

  constructor(rng?: PRNG, initialUpgrades: string[] = []) {
    this.rng = rng ?? createRNG();
    this.seedCode = this.rng.seedCode;
    for (const id of initialUpgrades) {
      this.addUpgrade(id);
    }
  }

  /** Deep snapshot clone used for exact preview parity & smart bot lookahead. */
  clone(): GlideSim {
    const c = new GlideSim(fromState(this.rng.getState(), this.seedCode));
    c.seedCode = this.seedCode;
    c.stageIndex = this.stageIndex;
    c.encoreWave = this.encoreWave;
    c.isEncore = this.isEncore;
    c.cozy = this.cozy;
    c.routeId = this.routeId;
    c.lastRouteId = this.lastRouteId;
    c.tiles = this.tiles.map((row) => row.slice());
    c.player = { ...this.player };
    c.hp = this.hp;
    c.maxHp = this.maxHp;
    c.tempShields = this.tempShields;
    c.enemies = this.enemies.map((e) => ({
      ...e,
      laserDir: e.laserDir ? { ...e.laserDir } : null,
      hopperDir: e.hopperDir ? { ...e.hopperDir } : null,
      intent:
        e.intent.kind === 'step'
          ? { ...e.intent, to: { ...e.intent.to } }
          : e.intent.kind === 'leap'
            ? { ...e.intent, to: { ...e.intent.to }, dir: { ...e.intent.dir } }
            : e.intent.kind === 'aim_laser' || e.intent.kind === 'fire_laser'
              ? { ...e.intent, dir: { ...e.intent.dir }, tiles: e.intent.tiles.map((t) => ({ ...t })) }
              : e.intent.kind === 'boss_slam'
                ? { ...e.intent, tiles: e.intent.tiles.map((t) => ({ ...t })) }
                : { kind: e.intent.kind },
    }));
    c.bombs = this.bombs.map((b) => ({ ...b }));
    c.crystals = this.crystals.map((cr) => ({ ...cr }));
    c.obelisks = this.obelisks.map((ob) => ({ ...ob }));
    c.springs = this.springs.map((sp) => ({ ...sp }));
    c.electrified = new Set(this.electrified);
    c.upgrades = new Set(this.upgrades);
    c.ownedUpgradeDefs = this.ownedUpgradeDefs.slice();
    c.phase = this.phase;
    c.turns = this.turns;
    c.stageTurns = this.stageTurns;
    c.defeatedCount = this.defeatedCount;
    c.stagesCleared = this.stagesCleared;
    c.bestChain = this.bestChain;
    c.maxChain = this.maxChain;
    c.modTriggersTotal = this.modTriggersTotal;
    c.isBossRoom = this.isBossRoom;
    c.starterModName = this.starterModName;
    c.unreachableRooms = this.unreachableRooms;
    c.lastRoomReachability = { ...this.lastRoomReachability };
    c.nextEnemyId = this.nextEnemyId;
    c.nextBombId = this.nextBombId;
    c.nextObeliskId = this.nextObeliskId;
    c.nextCrystalId = this.nextCrystalId;
    c.processedDeadIds = new Set(this.processedDeadIds);
    return c;
  }

  hasUpgrade(id: string): boolean {
    return this.upgrades.has(id);
  }

  hasPulseMod(): boolean {
    return hasWaitPulseMod(this.upgrades);
  }

  isOvertimeActive(): boolean {
    return !this.cozy && this.stageTurns >= OVERTIME_TURN;
  }

  addUpgrade(id: string): boolean {
    if (this.upgrades.has(id)) return false;
    const def = GLIDE_UPGRADE_MAP[id];
    if (!def) return false;
    this.upgrades.add(id);
    this.ownedUpgradeDefs.push(def);
    return true;
  }

  setCozy(cozy: boolean): void {
    this.cozy = cozy;
  }

  getDraftOffers(count = 3): UpgradeOffer[] {
    return rollGlideDraft(Array.from(this.upgrades), this.rng, count);
  }

  getRouteOptions(): RouteOption[] {
    return pickGlideRoutes(this.lastRouteId, this.rng);
  }

  startNewRun(seedCode?: string, cozy = false, forcedUpgrades?: string[]): GlideRoom {
    if (seedCode) {
      this.rng = createRNG(seedCode);
      this.seedCode = this.rng.seedCode;
    } else {
      this.seedCode = this.rng.seedCode;
    }
    this.cozy = cozy;
    this.hp = PLAYER_MAX_HP;
    this.maxHp = PLAYER_MAX_HP;
    this.tempShields = 0;
    this.stageIndex = 0;
    this.encoreWave = 0;
    this.isEncore = false;
    this.routeId = 'standard';
    this.lastRouteId = null;
    this.turns = 0;
    this.stageTurns = 0;
    this.defeatedCount = 0;
    this.stagesCleared = 0;
    this.bestChain = 0;
    this.maxChain = 0;
    this.modTriggersTotal = 0;
    this.unreachableRooms = 0;
    this.starterModName = '';
    this.upgrades.clear();
    this.ownedUpgradeDefs = [];

    if (forcedUpgrades !== undefined) {
      for (const id of forcedUpgrades) {
        this.addUpgrade(id);
      }
      if (forcedUpgrades.length === 1) {
        this.starterModName = GLIDE_UPGRADE_MAP[forcedUpgrades[0]]?.name ?? '';
      }
    } else {
      // Turn-1 free lively starter mod!
      const starterId = this.rng.pick(STARTER_GLIDE_MODS);
      this.addUpgrade(starterId);
      this.starterModName = GLIDE_UPGRADE_MAP[starterId]?.name ?? '';
    }

    this.phase = 'playing';
    return this.loadStage(0, 'standard');
  }

  loadStage(index: number, routeId = 'standard'): GlideRoom {
    this.stageIndex = index;
    this.routeId = routeId;
    this.stageTurns = 0;
    const { room, usedFallback } = generateGlideRoom(index, this.rng, routeId, this.encoreWave);
    if (usedFallback) {
      this.unreachableRooms += 0; // fallback still checked below
    }
    this.tiles = room.tiles.map((row) => row.slice());
    this.player = { ...room.playerStart };
    this.enemies = room.enemies.map((e) => ({ ...e, intent: { kind: 'none' } }));
    this.crystals = room.crystals.map((c) => ({ ...c }));
    this.bombs = [];
    this.obelisks = [];
    this.springs = [];
    this.electrified.clear();
    this.isBossRoom = room.isBossRoom;
    this.processedDeadIds.clear();
    this.nextEnemyId = Math.max(this.nextEnemyId, ...this.enemies.map((e) => e.id + 1), 100);
    this.nextCrystalId = Math.max(this.nextCrystalId, ...this.crystals.map((c) => c.id + 1), 100);
    this.phase = 'playing';

    this.lastRoomReachability = checkRoomReachability(room);
    if (!this.lastRoomReachability.reachable) {
      this.unreachableRooms++;
    }
    this.computeEnemyIntents();
    return room;
  }

  applyUpgradeChoice(chosenId: string): { nextPhase: GlidePhase; room: GlideRoom | null } {
    this.addUpgrade(chosenId);
    if (this.stageIndex + 1 >= TOTAL_STAGES && !this.isEncore) {
      this.phase = 'won';
      return { nextPhase: 'won', room: null };
    }
    this.phase = 'route';
    return { nextPhase: 'route', room: null };
  }

  chooseRoute(routeId: string): GlideRoom {
    this.lastRouteId = routeId;
    // Apply route reward bonus immediately!
    if (routeId === 'bumper_lab' || routeId === 'crystal_vault') {
      if (this.hp < this.maxHp) {
        this.hp = Math.min(this.maxHp, this.hp + 1);
      } else {
        this.tempShields = Math.min(3, this.tempShields + 1);
      }
    } else if (routeId === 'void_rim' || routeId === 'pillar_maze') {
      this.tempShields = Math.min(3, this.tempShields + 1);
    }

    const nextIdx = this.isEncore ? TOTAL_STAGES - 1 : this.stageIndex + 1;
    if (this.isEncore) {
      this.encoreWave++;
    }
    return this.loadStage(nextIdx, routeId);
  }

  continueEncore(): GlideRoom {
    this.isEncore = true;
    this.encoreWave++;
    this.hp = Math.min(this.maxHp, this.hp + 2);
    this.tempShields = Math.max(this.tempShields, 1);
    const route = this.rng.pick(['bumper_lab', 'void_rim', 'crystal_vault', 'pillar_maze']);
    this.lastRouteId = route;
    return this.loadStage(TOTAL_STAGES - 1, route);
  }

  private recordModTrigger(modId: string): void {
    this.activeModTriggers++;
    this.activeTriggeredMods.add(modId);
  }

  private bumpChain(): void {
    this.activeChain++;
    if (this.activeChain > this.bestChain) this.bestChain = this.activeChain;
    if (this.activeChain > this.maxChain) this.maxChain = this.activeChain;
  }

  getEnemyAt(x: number, y: number, ignoreId?: number): EnemyEntity | null {
    for (const e of this.enemies) {
      if (e.hp <= 0) continue;
      if (ignoreId !== undefined && e.id === ignoreId) continue;
      if (enemyOccupies(e, x, y)) return e;
    }
    return null;
  }

  getCrystalAt(x: number, y: number): CrystalEntity | null {
    for (const c of this.crystals) {
      if (c.hp > 0 && c.x === x && c.y === y) return c;
    }
    return null;
  }

  getObeliskAt(x: number, y: number): ObeliskEntity | null {
    for (const o of this.obelisks) {
      if (o.ttl > 0 && o.x === x && o.y === y) return o;
    }
    return null;
  }

  getSpringAt(x: number, y: number): SpringPad | null {
    for (const s of this.springs) {
      if (s.x === x && s.y === y) return s;
    }
    return null;
  }

  getBombAt(x: number, y: number): BombEntity | null {
    for (const b of this.bombs) {
      if (b.x === x && b.y === y) return b;
    }
    return null;
  }

  isBlockingPlayer(x: number, y: number): boolean {
    if (!inBounds(x, y)) return true;
    const t = this.tiles[y][x];
    if (t === 'wall' || t === 'void') return true;
    if (this.getObeliskAt(x, y)) return true;
    return false;
  }

  isSolidForUnit(x: number, y: number): boolean {
    if (!inBounds(x, y)) return true;
    if (this.tiles[y][x] === 'wall') return true;
    if (this.getObeliskAt(x, y)) return true;
    return false;
  }

  canSlideDir(dir: Dir): boolean {
    const v = DIR_VEC[dir];
    let nx = this.player.x + v.x;
    let ny = this.player.y + v.y;
    if (!inBounds(nx, ny)) {
      if (!this.hasUpgrade('WRAP_BOARD')) return false;
      nx = (nx + GRID_SIZE) % GRID_SIZE;
      ny = (ny + GRID_SIZE) % GRID_SIZE;
    }
    return !this.isBlockingPlayer(nx, ny);
  }

  getValidDirs(): Dir[] {
    return ALL_DIRS.filter((d) => this.canSlideDir(d));
  }

  /** Exact parity slide preview: runs the real slide logic on a cloned sim! */
  previewSlide(dir: Dir): SlidePreview {
    const sim = this.clone();
    const canMove = sim.canSlideDir(dir);
    if (!canMove) {
      return {
        dir,
        moved: false,
        path: [{ ...this.player }],
        segments: [[{ ...this.player }]],
        stopPos: { ...this.player },
        stopPadHit: false,
        deflects: [],
        hits: [],
        pills: [],
        echoPath: [],
        echoSegments: [],
        wakeTiles: [],
        crystalTiles: [],
        isSlam: false,
        stepsMoved: 0,
        wouldClearStage: false,
      };
    }

    const events: GlideEvent[] = [];
    const chainQueue: Pos[] = [];
    const crystalQueue: CrystalEntity[] = [];
    const exec = sim.executePlayerSlide(dir, events, chainQueue, crystalQueue);
    sim.pruneDeadEnemies();
    sim.crystals = sim.crystals.filter((c) => c.hp > 0);

    const deflects: Pos[] = [];
    const hits: PreviewHit[] = [];
    const pills: PreviewPill[] = [];
    const wakeTiles: Pos[] = [];
    const crystalTiles: Pos[] = [];
    const pillKeys = new Set<string>();

    const addPill = (p: PreviewPill) => {
      const k = `${p.x},${p.y},${p.text}`;
      if (pillKeys.has(k)) return;
      pillKeys.add(k);
      pills.push(p);
    };

    for (const ev of events) {
      if (ev.type === 'deflect' && ev.to) {
        deflects.push(ev.to);
      } else if (ev.type === 'wake_sweep' && ev.tiles) {
        wakeTiles.push(...ev.tiles);
      } else if (ev.type === 'crystal_pop' && ev.to) {
        crystalTiles.push(ev.to);
        addPill({ x: ev.to.x, y: ev.to.y, text: 'CRYSTAL!', kind: 'crystal' });
      } else if (ev.type === 'slam_label' && ev.to) {
        addPill({ x: ev.to.x, y: ev.to.y, text: 'SLAM!', kind: 'slam' });
      } else if (ev.type === 'crush' && ev.to) {
        addPill({ x: ev.to.x, y: ev.to.y, text: 'CRUSH!', kind: 'crush' });
      } else if (ev.type === 'void_ko' && ev.to) {
        hits.push({ x: ev.to.x, y: ev.to.y, dmg: 99, killed: true, voidKo: true, label: 'VOID!' });
        addPill({ x: ev.to.x, y: ev.to.y, text: 'VOID!', kind: 'void' });
      } else if (ev.type === 'electric_zap' && ev.to) {
        addPill({ x: ev.to.x, y: ev.to.y, text: 'ZAP!', kind: 'zap' });
      } else if (ev.type === 'swap' && ev.to) {
        addPill({ x: ev.to.x, y: ev.to.y, text: 'SWAP', kind: 'swap' });
      } else if (ev.type === 'pop_enemy' && ev.to) {
        hits.push({ x: ev.to.x, y: ev.to.y, dmg: ev.amount ?? 1, killed: true, label: 'KO' });
        addPill({ x: ev.to.x, y: ev.to.y, text: 'KO', kind: 'ko' });
      } else if (ev.type === 'hit_enemy' && ev.to) {
        hits.push({ x: ev.to.x, y: ev.to.y, dmg: ev.amount ?? 1, killed: false });
      }
    }

    const stopPadHit = this.tiles[sim.player.y]?.[sim.player.x] === 'anchor' && exec.stepsMoved > 0;

    return {
      dir,
      moved: true,
      path: exec.playerPath,
      segments: splitPathSegments(exec.playerPath),
      stopPos: { ...sim.player },
      stopPadHit,
      deflects,
      hits,
      pills,
      echoPath: exec.echoPath,
      echoSegments: splitPathSegments(exec.echoPath),
      wakeTiles,
      crystalTiles,
      isSlam: exec.hitSlam,
      stepsMoved: exec.stepsMoved,
      wouldClearStage: sim.enemies.length === 0,
    };
  }

  private damageEnemy(
    enemy: EnemyEntity,
    amount: number,
    events: GlideEvent[],
    chainQueue: Pos[],
    crystalQueue: CrystalEntity[],
    hitPos?: Pos,
    viaVoid = false
  ): boolean {
    if (enemy.hp <= 0 || this.processedDeadIds.has(enemy.id)) return false;
    enemy.hp -= amount;
    const pos = hitPos ? { ...hitPos } : { x: enemy.x, y: enemy.y };
    this.bumpChain();

    if (enemy.hp <= 0) {
      enemy.hp = 0;
      this.processedDeadIds.add(enemy.id);
      this.defeatedCount++;

      if (viaVoid) {
        events.push({
          type: 'void_ko',
          to: pos,
          enemyId: enemy.id,
          enemyKind: enemy.kind,
          text: 'VOID KO!',
        });
      } else {
        events.push({
          type: 'pop_enemy',
          to: pos,
          enemyId: enemy.id,
          enemyKind: enemy.kind,
          amount,
        });
      }

      // Splitter spawns 2 mini-pawns unless Void KO'd!
      if (enemy.kind === 'splitter' && !viaVoid && this.enemies.filter((e) => e.hp > 0).length < 11) {
        const openAdj: Pos[] = [];
        for (const d of ALL_DIRS) {
          const sx = enemy.x + DIR_VEC[d].x;
          const sy = enemy.y + DIR_VEC[d].y;
          if (
            inBounds(sx, sy) &&
            isPassableForPlayer(this.tiles[sy][sx]) &&
            !this.getObeliskAt(sx, sy) &&
            !this.getEnemyAt(sx, sy) &&
            !(this.player.x === sx && this.player.y === sy)
          ) {
            openAdj.push({ x: sx, y: sy });
          }
        }
        const spawns = this.rng.sample(openAdj, 2);
        for (const sp of spawns) {
          const mini = makeEnemy(this.nextEnemyId++, 'pawn', sp.x, sp.y, this.rng, 0, true);
          this.enemies.push(mini);
          events.push({
            type: 'split_spawn',
            from: pos,
            to: sp,
            enemyId: mini.id,
            text: 'SPLIT!',
          });
        }
      }

      // Chain Pop cross-blast
      if (this.hasUpgrade('CHAIN_POP')) {
        this.recordModTrigger('CHAIN_POP');
        for (const t of enemyTiles(enemy)) {
          chainQueue.push(t);
        }
      }

      // Obelisk Drop leaves a 2-turn Stop Pillar on floor
      if (
        !viaVoid &&
        enemy.size === 1 &&
        this.hasUpgrade('OBELISK_DROP') &&
        this.tiles[enemy.y]?.[enemy.x] === 'floor' &&
        !this.getObeliskAt(enemy.x, enemy.y) &&
        !(this.player.x === enemy.x && this.player.y === enemy.y)
      ) {
        this.recordModTrigger('OBELISK_DROP');
        this.obelisks.push({ id: this.nextObeliskId++, x: enemy.x, y: enemy.y, ttl: 2 });
        events.push({ type: 'obelisk_drop', to: { x: enemy.x, y: enemy.y } });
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

  private electrifyTile(
    x: number,
    y: number,
    events: GlideEvent[],
    chainQueue: Pos[],
    crystalQueue: CrystalEntity[],
    allowZap: boolean
  ): void {
    if (!this.hasUpgrade('CONDUCTIVE_GRID')) return;
    if (!inBounds(x, y) || !isPassableForPlayer(this.tiles[y][x])) return;
    const k = tileKey(x, y);
    const already = this.electrified.has(k);
    if (!already) {
      this.electrified.add(k);
      this.recordModTrigger('CONDUCTIVE_GRID');
      events.push({ type: 'electrify', to: { x, y } });
    } else if (allowZap) {
      this.triggerElectricGridZap(events, chainQueue, crystalQueue);
    }
  }

  private triggerElectricGridZap(
    events: GlideEvent[],
    chainQueue: Pos[],
    crystalQueue: CrystalEntity[]
  ): void {
    if (this.electrified.size === 0) return;
    this.recordModTrigger('CONDUCTIVE_GRID');
    const tiles: Pos[] = [];
    const hitBoss = new Set<number>();
    for (const k of this.electrified) {
      const [xs, ys] = k.split(',');
      const x = Number(xs);
      const y = Number(ys);
      tiles.push({ x, y });
      const foe = this.getEnemyAt(x, y);
      if (foe) {
        if (foe.size === 2) {
          if (hitBoss.has(foe.id)) continue;
          hitBoss.add(foe.id);
        }
        events.push({ type: 'electric_zap', to: { x, y }, text: 'ZAP!' });
        this.damageEnemy(foe, 1, events, chainQueue, crystalQueue, { x, y });
      }
      const cr = this.getCrystalAt(x, y);
      if (cr) {
        cr.hp = 0;
        crystalQueue.push(cr);
      }
    }
    if (tiles.length > 0) {
      events.push({ type: 'electrify', tiles, text: 'ZAP!' });
    }
  }

  private redirectEnemyTelegraph(enemy: EnemyEntity, events: GlideEvent[]): void {
    if (!this.hasUpgrade('REDIRECT_BEAM')) return;
    if (enemy.kind === 'laser' && enemy.laserDir) {
      enemy.laserDir = rotateClockwise(enemy.laserDir);
      this.recordModTrigger('REDIRECT_BEAM');
      events.push({ type: 'redirect_beam', to: { x: enemy.x, y: enemy.y }, text: 'TURN!' });
      if (enemy.intent.kind === 'aim_laser' || enemy.intent.kind === 'fire_laser') {
        enemy.intent = {
          kind: enemy.intent.kind,
          dir: { ...enemy.laserDir },
          tiles: this.computeLaserRay({ x: enemy.x, y: enemy.y }, enemy.laserDir),
        };
      }
    } else if (enemy.kind === 'hopper' && enemy.hopperDir) {
      enemy.hopperDir = rotateClockwise(enemy.hopperDir);
      this.recordModTrigger('REDIRECT_BEAM');
      events.push({ type: 'redirect_beam', to: { x: enemy.x, y: enemy.y }, text: 'TURN!' });
    }
  }

  private resolveCascades(
    events: GlideEvent[],
    chainQueue: Pos[],
    crystalQueue: CrystalEntity[]
  ): void {
    let guard = 0;
    while ((chainQueue.length > 0 || crystalQueue.length > 0) && guard < 48) {
      guard++;
      // Process Volatile Pop Crystals first (cross blast + 1-tile knockback!)
      if (crystalQueue.length > 0) {
        const cr = crystalQueue.shift()!;
        const blastTiles: Pos[] = [];
        events.push({ type: 'crystal_pop', to: { x: cr.x, y: cr.y }, text: 'CRYSTAL!' });
        const hitBoss = new Set<number>();
        for (const d of ALL_DIRS) {
          const v = DIR_VEC[d];
          const tx = cr.x + v.x;
          const ty = cr.y + v.y;
          if (!inBounds(tx, ty)) continue;
          blastTiles.push({ x: tx, y: ty });
          const otherCr = this.getCrystalAt(tx, ty);
          if (otherCr && otherCr.hp > 0) {
            otherCr.hp = 0;
            crystalQueue.push(otherCr);
          }
          const foe = this.getEnemyAt(tx, ty);
          if (foe) {
            if (foe.size === 2) {
              if (!hitBoss.has(foe.id)) {
                hitBoss.add(foe.id);
                this.damageEnemy(foe, 1, events, chainQueue, crystalQueue, { x: tx, y: ty });
              }
            } else {
              const killed = this.damageEnemy(foe, 1, events, chainQueue, crystalQueue, { x: tx, y: ty });
              if (!killed && foe.hp > 0) {
                this.shoveUnit(foe, v.x, v.y, 1, events, chainQueue, crystalQueue, 0);
              }
            }
          }
        }
        if (blastTiles.length > 0) {
          events.push({ type: 'chain_pop', from: { x: cr.x, y: cr.y }, tiles: blastTiles });
        }
        continue;
      }

      // Process Chain Pop blasts
      const origin = chainQueue.shift()!;
      const blastTiles: Pos[] = [];
      const bossHit = new Set<number>();
      for (const d of ALL_DIRS) {
        const tx = origin.x + DIR_VEC[d].x;
        const ty = origin.y + DIR_VEC[d].y;
        if (!inBounds(tx, ty)) continue;
        blastTiles.push({ x: tx, y: ty });
        const cr = this.getCrystalAt(tx, ty);
        if (cr && cr.hp > 0) {
          cr.hp = 0;
          crystalQueue.push(cr);
        }
        const target = this.getEnemyAt(tx, ty);
        if (target) {
          if (target.size === 2) {
            if (bossHit.has(target.id)) continue;
            bossHit.add(target.id);
          }
          this.damageEnemy(target, 1, events, chainQueue, crystalQueue, { x: tx, y: ty });
        }
      }
      events.push({ type: 'chain_pop', from: origin, tiles: blastTiles });
    }
    this.pruneDeadEnemies();
    this.crystals = this.crystals.filter((c) => c.hp > 0);
  }

  private pruneDeadEnemies(): void {
    this.enemies = this.enemies.filter((e) => e.hp > 0);
  }

  private checkCrackAt(
    enemy: EnemyEntity,
    x: number,
    y: number,
    events: GlideEvent[],
    chainQueue: Pos[],
    crystalQueue: CrystalEntity[]
  ): void {
    if (!inBounds(x, y)) return;
    if (this.tiles[y][x] === 'crack') {
      this.tiles[y][x] = 'floor';
      events.push({ type: 'crack_break', to: { x, y } });
      this.damageEnemy(enemy, 1, events, chainQueue, crystalQueue, { x, y });
    }
  }

  private shoveUnit(
    foe: EnemyEntity,
    dx: number,
    dy: number,
    maxDist: number,
    events: GlideEvent[],
    chainQueue: Pos[],
    crystalQueue: CrystalEntity[],
    depth: number
  ): { pushed: number; crushed: boolean; voidKo: boolean; vacated: boolean } {
    if (foe.size === 2 || foe.hp <= 0 || depth > 8) {
      return { pushed: 0, crushed: false, voidKo: false, vacated: false };
    }

    const startX = foe.x;
    const startY = foe.y;
    let fx = startX;
    let fy = startY;
    let pushed = 0;
    let crushed = false;
    let voidKo = false;
    let hitUnit: EnemyEntity | null = null;
    let hitCrystal: CrystalEntity | null = null;

    if (this.hasUpgrade('REDIRECT_BEAM') && (foe.kind === 'laser' || foe.kind === 'hopper')) {
      this.redirectEnemyTelegraph(foe, events);
    }

    for (let step = 0; step < maxDist; step++) {
      const tx = fx + dx;
      const ty = fy + dy;

      if (!inBounds(tx, ty) || this.isSolidForUnit(tx, ty)) {
        crushed = true;
        break;
      }

      if (this.tiles[ty][tx] === 'void') {
        fx = tx;
        fy = ty;
        pushed++;
        voidKo = true;
        break;
      }

      const cr = this.getCrystalAt(tx, ty);
      if (cr) {
        hitCrystal = cr;
        crushed = true;
        break;
      }

      const other = this.getEnemyAt(tx, ty, foe.id);
      if (other) {
        hitUnit = other;
        crushed = true;
        break;
      }

      if (this.player.x === tx && this.player.y === ty) {
        crushed = true;
        break;
      }

      fx = tx;
      fy = ty;
      pushed++;

      // Spring Pad launch!
      if (this.getSpringAt(fx, fy) && depth < 4) {
        events.push({ type: 'shove', from: { x: startX, y: startY }, to: { x: fx, y: fy }, enemyId: foe.id });
        foe.x = fx;
        foe.y = fy;
        this.recordModTrigger('SPRING_FORGE');
        events.push({ type: 'spring_launch', to: { x: fx, y: fy }, text: 'BOING!' });
        this.checkCrackAt(foe, fx, fy, events, chainQueue, crystalQueue);
        if (foe.hp > 0) {
          this.shoveUnit(foe, dx, dy, 2, events, chainQueue, crystalQueue, depth + 1);
        }
        return { pushed, crushed: false, voidKo: false, vacated: foe.x !== startX || foe.y !== startY || foe.hp <= 0 };
      }

      // Check crack mid-shove
      if (this.tiles[fy][fx] === 'crack') {
        this.tiles[fy][fx] = 'floor';
        events.push({ type: 'crack_break', to: { x: fx, y: fy } });
        this.damageEnemy(foe, 1, events, chainQueue, crystalQueue, { x: fx, y: fy });
        if (foe.hp <= 0) {
          return { pushed, crushed: false, voidKo: false, vacated: true };
        }
      }
    }

    if (voidKo) {
      events.push({ type: 'shove', from: { x: startX, y: startY }, to: { x: fx, y: fy }, enemyId: foe.id });
      foe.x = fx;
      foe.y = fy;
      this.damageEnemy(foe, 999, events, chainQueue, crystalQueue, { x: fx, y: fy }, true);
      return { pushed, crushed: false, voidKo: true, vacated: true };
    }

    if (pushed > 0) {
      events.push({ type: 'shove', from: { x: startX, y: startY }, to: { x: fx, y: fy }, enemyId: foe.id });
      foe.x = fx;
      foe.y = fy;
    }

    if (hitCrystal) {
      hitCrystal.hp = 0;
      crystalQueue.push(hitCrystal);
      events.push({ type: 'crush', to: { x: fx, y: fy }, text: 'CRUSH!' });
      this.damageEnemy(foe, 1, events, chainQueue, crystalQueue, { x: fx, y: fy });
      this.electrifyTile(fx, fy, events, chainQueue, crystalQueue, true);
    } else if (hitUnit) {
      events.push({ type: 'crush', to: { x: fx, y: fy }, text: 'CRUSH!' });
      this.damageEnemy(foe, 1, events, chainQueue, crystalQueue, { x: fx, y: fy });
      this.electrifyTile(fx, fy, events, chainQueue, crystalQueue, true);
      if (this.hasUpgrade('NEWTON_CRADLE') && hitUnit.size === 1) {
        this.recordModTrigger('NEWTON_CRADLE');
        events.push({
          type: 'newton_transfer',
          from: { x: fx, y: fy },
          to: { x: hitUnit.x, y: hitUnit.y },
        });
        this.damageEnemy(hitUnit, 1, events, chainQueue, crystalQueue, { x: hitUnit.x, y: hitUnit.y });
        if (hitUnit.hp > 0) {
          this.shoveUnit(hitUnit, dx, dy, Math.max(1, maxDist), events, chainQueue, crystalQueue, depth + 1);
        }
      } else {
        this.damageEnemy(hitUnit, 1, events, chainQueue, crystalQueue, { x: hitUnit.x, y: hitUnit.y });
      }
    } else if (crushed) {
      events.push({ type: 'crush', to: { x: fx, y: fy }, text: 'CRUSH!' });
      this.damageEnemy(foe, 1, events, chainQueue, crystalQueue, { x: fx, y: fy });
      this.electrifyTile(fx, fy, events, chainQueue, crystalQueue, true);

      // Pinball Wall rebound 1 tile back (+1 extra dmg)!
      if (this.hasUpgrade('PINBALL_WALL') && foe.hp > 0) {
        this.recordModTrigger('PINBALL_WALL');
        events.push({ type: 'pinball_rebound', to: { x: fx, y: fy }, text: 'BOUNCE!' });
        this.damageEnemy(foe, 1, events, chainQueue, crystalQueue, { x: fx, y: fy });
        if (foe.hp > 0) {
          const rx = fx - dx;
          const ry = fy - dy;
          if (
            inBounds(rx, ry) &&
            isPassableForPlayer(this.tiles[ry][rx]) &&
            !this.getObeliskAt(rx, ry) &&
            !this.getEnemyAt(rx, ry, foe.id) &&
            !this.getCrystalAt(rx, ry) &&
            !(this.player.x === rx && this.player.y === ry)
          ) {
            foe.x = rx;
            foe.y = ry;
            this.checkCrackAt(foe, rx, ry, events, chainQueue, crystalQueue);
          }
        }
      }
    } else if (pushed > 0 && this.electrified.has(tileKey(fx, fy))) {
      this.triggerElectricGridZap(events, chainQueue, crystalQueue);
    }

    return {
      pushed,
      crushed,
      voidKo: false,
      vacated: foe.x !== startX || foe.y !== startY || foe.hp <= 0,
    };
  }

  private dropBomb(x: number, y: number, events: GlideEvent[]): void {
    if (!inBounds(x, y) || !isPassableForPlayer(this.tiles[y][x])) return;
    if (this.getBombAt(x, y)) return;
    if (this.bombs.length >= MAX_BOMBS) this.bombs.shift();
    this.bombs.push({ id: this.nextBombId++, x, y, fuse: 2 });
    this.recordModTrigger('TRAIL_BOMBS');
    events.push({ type: 'bomb_drop', to: { x, y } });
  }

  private triggerWakeSweep(
    x: number,
    y: number,
    dx: number,
    dy: number,
    hitSet: Set<number>,
    events: GlideEvent[],
    chainQueue: Pos[],
    crystalQueue: CrystalEntity[]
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
      const cr = this.getCrystalAt(tx, ty);
      if (cr && cr.hp > 0) {
        cr.hp = 0;
        crystalQueue.push(cr);
        this.recordModTrigger('WAKE_WAVE');
      }
      const foe = this.getEnemyAt(tx, ty);
      if (foe && !hitSet.has(foe.id)) {
        hitSet.add(foe.id);
        this.recordModTrigger('WAKE_WAVE');
        this.damageEnemy(foe, 1, events, chainQueue, crystalQueue, { x: tx, y: ty });
      }
    }
    if (swept.length > 0) {
      events.push({ type: 'wake_sweep', from: { x, y }, tiles: swept });
    }
  }

  private executePlayerSlide(
    dir: Dir,
    events: GlideEvent[],
    chainQueue: Pos[],
    crystalQueue: CrystalEntity[]
  ): { playerPath: Pos[]; echoPath: Pos[]; hitSlam: boolean; stepsMoved: number } {
    const startPos: Pos = { ...this.player };
    const playerPath: Pos[] = [{ ...startPos }];
    const wrap = this.hasUpgrade('WRAP_BOARD');
    const pierce = this.hasUpgrade('PIERCE');
    const wakeWave = this.hasUpgrade('WAKE_WAVE');
    const bulldoze = this.hasUpgrade('BULLDOZE');
    const swapStep = this.hasUpgrade('SWAP_STEP');
    const trailBombs = this.hasUpgrade('TRAIL_BOMBS');
    const magnetLand = this.hasUpgrade('MAGNET_LAND');
    const cloneShadow = this.hasUpgrade('CLONE_SHADOW');

    let x = startPos.x;
    let y = startPos.y;
    let dx = DIR_VEC[dir].x;
    let dy = DIR_VEC[dir].y;
    let stepsMoved = 0;
    let hitSlam = false;
    const wakeHitIds = new Set<number>();
    const visitedStates = new Set<string>();

    for (let iter = 0; iter < GRID_SIZE * GRID_SIZE; iter++) {
      const stateKey = `${x},${y},${dx},${dy}`;
      if (visitedStates.has(stateKey)) break;
      visitedStates.add(stateKey);

      const rawNx = x + dx;
      const rawNy = y + dy;
      let nx = rawNx;
      let ny = rawNy;
      let wrapped = false;

      if (!inBounds(rawNx, rawNy)) {
        if (!wrap) {
          events.push({ type: 'bump_wall', to: { x, y }, dir: vecToDir(dx, dy) });
          break;
        }
        nx = (rawNx + GRID_SIZE) % GRID_SIZE;
        ny = (rawNy + GRID_SIZE) % GRID_SIZE;
        wrapped = true;
      }

      if (this.tiles[ny][nx] === 'void') {
        events.push({ type: 'void_rim', to: { x, y }, dir: vecToDir(dx, dy) });
        break;
      }

      if (this.tiles[ny][nx] === 'wall' || this.getObeliskAt(nx, ny)) {
        events.push({ type: 'bump_wall', to: { x, y }, dir: vecToDir(dx, dy) });
        break;
      }

      // Volatile Pop Crystal!
      const crystal = this.getCrystalAt(nx, ny);
      if (crystal) {
        if (trailBombs) this.dropBomb(x, y, events);
        if (wrapped) {
          this.recordModTrigger('WRAP_BOARD');
          events.push({ type: 'wrap', from: { x, y }, to: { x: nx, y: ny } });
        }
        x = nx;
        y = ny;
        stepsMoved++;
        playerPath.push({ x, y });
        crystal.hp = 0;
        crystalQueue.push(crystal);
        this.resolveCascades(events, chainQueue, crystalQueue);
        if (stepsMoved >= 2) hitSlam = true;
        if (pierce) {
          this.recordModTrigger('PIERCE');
          continue;
        }
        break;
      }

      // Enemy collision!
      const foe = this.getEnemyAt(nx, ny);
      if (foe) {
        const isSlam = stepsMoved >= 2; // 3+ tile momentum slam!
        if (isSlam) hitSlam = true;

        // Swap Step: 1-tile bump swaps cleanly with 1x1 foe
        if (swapStep && stepsMoved === 0 && foe.size === 1) {
          this.recordModTrigger('SWAP_STEP');
          const oldPlayer = { x, y };
          foe.x = oldPlayer.x;
          foe.y = oldPlayer.y;
          x = nx;
          y = ny;
          stepsMoved++;
          playerPath.push({ x, y });
          events.push({ type: 'swap', from: oldPlayer, to: { x, y }, enemyId: foe.id });
          if (trailBombs) this.dropBomb(oldPlayer.x, oldPlayer.y, events);
          const killed = this.damageEnemy(foe, 1, events, chainQueue, crystalQueue, { x: foe.x, y: foe.y });
          if (!killed) {
            this.checkCrackAt(foe, foe.x, foe.y, events, chainQueue, crystalQueue);
            if (this.getSpringAt(foe.x, foe.y) && foe.hp > 0) {
              this.shoveUnit(foe, -dx, -dy, 2, events, chainQueue, crystalQueue, 1);
            }
          }
          this.resolveCascades(events, chainQueue, crystalQueue);
          break;
        }

        const baseDmg = isSlam ? 2 : 1;
        if (isSlam) {
          events.push({ type: 'slam_label', to: { x: nx, y: ny }, text: 'SLAM!' });
        }

        // Bulldoze shoves 1x1 foe to the wall/void; standard 3+ tile SLAM shoves 1 tile!
        if ((bulldoze || isSlam) && foe.size === 1) {
          if (bulldoze) this.recordModTrigger('BULLDOZE');
          const maxPush = bulldoze ? GRID_SIZE : 1;
          const shoveRes = this.shoveUnit(foe, dx, dy, maxPush, events, chainQueue, crystalQueue, 0);
          if (!shoveRes.voidKo && foe.hp > 0) {
            this.damageEnemy(foe, baseDmg, events, chainQueue, crystalQueue, { x: foe.x, y: foe.y });
          } else if (shoveRes.voidKo) {
            // Already defeated by void KO
          }
          if (isSlam) {
            this.electrifyTile(nx, ny, events, chainQueue, crystalQueue, true);
          }
          this.resolveCascades(events, chainQueue, crystalQueue);

          if (shoveRes.vacated && !this.getEnemyAt(nx, ny) && !this.getObeliskAt(nx, ny)) {
            if (trailBombs) this.dropBomb(x, y, events);
            if (wrapped) {
              this.recordModTrigger('WRAP_BOARD');
              events.push({ type: 'wrap', from: { x, y }, to: { x: nx, y: ny } });
            }
            x = nx;
            y = ny;
            stepsMoved++;
            playerPath.push({ x, y });
            if (wakeWave) {
              this.triggerWakeSweep(x, y, dx, dy, wakeHitIds, events, chainQueue, crystalQueue);
              this.resolveCascades(events, chainQueue, crystalQueue);
            }
            if (pierce && foe.hp <= 0) {
              this.recordModTrigger('PIERCE');
              continue;
            }
          }
          break;
        }

        // Non-shove bump (1-2 tiles without Bulldoze, or 2x2 Monolith Boss)
        const killed = this.damageEnemy(foe, baseDmg, events, chainQueue, crystalQueue, { x: nx, y: ny });
        if (isSlam) {
          this.electrifyTile(nx, ny, events, chainQueue, crystalQueue, true);
        }
        this.resolveCascades(events, chainQueue, crystalQueue);

        if (killed && !this.getEnemyAt(nx, ny) && !this.getObeliskAt(nx, ny)) {
          if (trailBombs) this.dropBomb(x, y, events);
          if (wrapped) {
            this.recordModTrigger('WRAP_BOARD');
            events.push({ type: 'wrap', from: { x, y }, to: { x: nx, y: ny } });
          }
          x = nx;
          y = ny;
          stepsMoved++;
          playerPath.push({ x, y });
          if (wakeWave) {
            this.triggerWakeSweep(x, y, dx, dy, wakeHitIds, events, chainQueue, crystalQueue);
            this.resolveCascades(events, chainQueue, crystalQueue);
          }
          if (pierce) {
            this.recordModTrigger('PIERCE');
            continue;
          }
        }
        break;
      }

      // Open tile: advance!
      if (trailBombs) this.dropBomb(x, y, events);
      if (wrapped) {
        this.recordModTrigger('WRAP_BOARD');
        events.push({ type: 'wrap', from: { x, y }, to: { x: nx, y: ny } });
      }
      const prev = { x, y };
      x = nx;
      y = ny;
      stepsMoved++;
      playerPath.push({ x, y });
      events.push({ type: 'slide_step', from: prev, to: { x, y } });

      if (wakeWave) {
        this.triggerWakeSweep(x, y, dx, dy, wakeHitIds, events, chainQueue, crystalQueue);
        this.resolveCascades(events, chainQueue, crystalQueue);
      }

      const landed = this.tiles[y][x];
      if (isDeflector(landed)) {
        const nd = deflectDir(landed, dx, dy);
        dx = nd.x;
        dy = nd.y;
        events.push({ type: 'deflect', to: { x, y }, dir: vecToDir(dx, dy) });
      } else if (landed === 'anchor') {
        break;
      }
    }

    this.player = { x, y };

    // Magnet Land: pull nearby 1x1 enemies (Manhattan 2-3) 1 tile closer
    if (magnetLand && stepsMoved > 0 && this.enemies.length > 0) {
      let pulledAny = false;
      for (const e of this.enemies) {
        if (e.hp <= 0 || e.size === 2) continue;
        const dMan = Math.abs(e.x - x) + Math.abs(e.y - y);
        if (dMan <= 1 || dMan > 3) continue;
        const pdx = x - e.x;
        const pdy = y - e.y;
        const sx = Math.abs(pdx) >= Math.abs(pdy) ? Math.sign(pdx) : 0;
        const sy = sx === 0 ? Math.sign(pdy) : 0;
        const tx = e.x + sx;
        const ty = e.y + sy;
        if (
          inBounds(tx, ty) &&
          this.tiles[ty][tx] !== 'wall' &&
          !isDeflector(this.tiles[ty][tx]) &&
          !this.getObeliskAt(tx, ty) &&
          !this.getCrystalAt(tx, ty) &&
          !(tx === x && ty === y) &&
          !this.getEnemyAt(tx, ty, e.id)
        ) {
          pulledAny = true;
          this.recordModTrigger('MAGNET_LAND');
          if (this.tiles[ty][tx] === 'void') {
            events.push({ type: 'magnet_pull', from: { x: e.x, y: e.y }, to: { x: tx, y: ty }, enemyId: e.id });
            e.x = tx;
            e.y = ty;
            this.damageEnemy(e, 999, events, chainQueue, crystalQueue, { x: tx, y: ty }, true);
          } else {
            events.push({ type: 'magnet_pull', from: { x: e.x, y: e.y }, to: { x: tx, y: ty }, enemyId: e.id });
            e.x = tx;
            e.y = ty;
            this.checkCrackAt(e, tx, ty, events, chainQueue, crystalQueue);
            if (e.hp > 0 && this.getSpringAt(tx, ty)) {
              this.shoveUnit(e, sx, sy, 2, events, chainQueue, crystalQueue, 1);
            }
          }
        }
      }
      if (pulledAny) {
        this.resolveCascades(events, chainQueue, crystalQueue);
      }
    }

    // Shadow Echo slides opposite direction from startPos
    let echoPath: Pos[] = [];
    if (cloneShadow && (this.enemies.length > 0 || this.crystals.length > 0)) {
      this.recordModTrigger('CLONE_SHADOW');
      echoPath = this.runShadowEcho(startPos, OPPOSITE_DIR[dir], wrap, pierce, wakeWave, events, chainQueue, crystalQueue);
    }

    return { playerPath, echoPath, hitSlam, stepsMoved };
  }

  private runShadowEcho(
    start: Pos,
    dir: Dir,
    wrap: boolean,
    pierce: boolean,
    wakeWave: boolean,
    events: GlideEvent[],
    chainQueue: Pos[],
    crystalQueue: CrystalEntity[]
  ): Pos[] {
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
      if (this.isBlockingPlayer(nx, ny)) break;

      const cr = this.getCrystalAt(nx, ny);
      if (cr) {
        cr.hp = 0;
        crystalQueue.push(cr);
        this.resolveCascades(events, chainQueue, crystalQueue);
        echoPath.push({ x: nx, y: ny });
        ex = nx;
        ey = ny;
        steps++;
        if (!pierce) break;
        continue;
      }

      const foe = this.getEnemyAt(nx, ny);
      if (foe) {
        const dmg = steps >= 2 ? 2 : 1;
        const killed = this.damageEnemy(foe, dmg, events, chainQueue, crystalQueue, { x: nx, y: ny });
        this.resolveCascades(events, chainQueue, crystalQueue);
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
        this.triggerWakeSweep(ex, ey, edx, edy, echoWakeHits, events, chainQueue, crystalQueue);
        this.resolveCascades(events, chainQueue, crystalQueue);
      }

      const tile = this.tiles[ey][ex];
      if (isDeflector(tile)) {
        const nd = deflectDir(tile, edx, edy);
        edx = nd.x;
        edy = nd.y;
      }
    }

    if (echoPath.length > 1) {
      events.push({ type: 'echo_slide', path: echoPath, segments: splitPathSegments(echoPath) });
    }
    return echoPath;
  }

  applySlide(dir: Dir): GlideTurnResult {
    if (this.phase !== 'playing') {
      return {
        moved: false,
        events: [],
        playerPath: [{ ...this.player }],
        pathSegments: [[{ ...this.player }]],
        echoPath: [],
        hitSlam: false,
        stageCleared: false,
        phase: this.phase,
        chainCount: 0,
        modTriggers: 0,
        triggeredModIds: [],
      };
    }

    if (!this.canSlideDir(dir)) {
      return {
        moved: false,
        events: [{ type: 'bump_wall', to: { ...this.player }, dir }],
        playerPath: [{ ...this.player }],
        pathSegments: [[{ ...this.player }]],
        echoPath: [],
        hitSlam: false,
        stageCleared: false,
        phase: this.phase,
        chainCount: 0,
        modTriggers: 0,
        triggeredModIds: [],
      };
    }

    this.turns++;
    this.stageTurns++;
    this.activeChain = 0;
    this.activeModTriggers = 0;
    this.activeTriggeredMods.clear();

    const events: GlideEvent[] = [];
    const chainQueue: Pos[] = [];
    const crystalQueue: CrystalEntity[] = [];

    const exec = this.executePlayerSlide(dir, events, chainQueue, crystalQueue);
    return this.finishTurn(events, chainQueue, crystalQueue, exec.playerPath, exec.echoPath, exec.hitSlam);
  }

  performWait(): GlideTurnResult {
    if (this.phase !== 'playing') {
      return {
        moved: false,
        events: [],
        playerPath: [{ ...this.player }],
        pathSegments: [[{ ...this.player }]],
        echoPath: [],
        hitSlam: false,
        stageCleared: false,
        phase: this.phase,
        chainCount: 0,
        modTriggers: 0,
        triggeredModIds: [],
      };
    }

    this.turns++;
    this.stageTurns++;
    this.activeChain = 0;
    this.activeModTriggers = 0;
    this.activeTriggeredMods.clear();

    const events: GlideEvent[] = [{ type: 'wait_pulse', to: { ...this.player } }];
    const chainQueue: Pos[] = [];
    const crystalQueue: CrystalEntity[] = [];
    const px = this.player.x;
    const py = this.player.y;

    // 1. SPRING_FORGE: turn current tile into permanent Spring Pad
    if (this.hasUpgrade('SPRING_FORGE')) {
      if (!this.getSpringAt(px, py) && isPassableForPlayer(this.tiles[py][px])) {
        this.springs.push({ x: px, y: py });
        this.recordModTrigger('SPRING_FORGE');
        events.push({ type: 'spring_forge', to: { x: px, y: py }, text: 'SPRING!' });
      }
    }

    // 2. CROSS_SWAP: rotate all 4 orthogonal 1x1 enemies 90° clockwise around player
    if (this.hasUpgrade('CROSS_SWAP')) {
      const dirs: Pos[] = [
        { x: 0, y: -1 },
        { x: 1, y: 0 },
        { x: 0, y: 1 },
        { x: -1, y: 0 },
      ];
      const movers: Array<{ enemy: EnemyEntity; dest: Pos }> = [];
      for (let i = 0; i < 4; i++) {
        const cur = { x: px + dirs[i].x, y: py + dirs[i].y };
        const foe = inBounds(cur.x, cur.y) ? this.getEnemyAt(cur.x, cur.y) : null;
        if (foe && foe.size === 1) {
          const nd = dirs[(i + 1) % 4];
          const dest = { x: px + nd.x, y: py + nd.y };
          if (inBounds(dest.x, dest.y) && !this.isSolidForUnit(dest.x, dest.y)) {
            movers.push({ enemy: foe, dest });
          }
        }
      }
      if (movers.length > 0) {
        this.recordModTrigger('CROSS_SWAP');
        const movingIds = new Set(movers.map((m) => m.enemy.id));
        const destTaken = new Set<string>();
        for (const m of movers) {
          const occupant = this.getEnemyAt(m.dest.x, m.dest.y);
          if (occupant && !movingIds.has(occupant.id)) continue;
          const k = tileKey(m.dest.x, m.dest.y);
          if (destTaken.has(k)) continue;
          destTaken.add(k);
          events.push({
            type: 'cross_rotate',
            from: { x: m.enemy.x, y: m.enemy.y },
            to: { ...m.dest },
            enemyId: m.enemy.id,
          });
          m.enemy.x = m.dest.x;
          m.enemy.y = m.dest.y;
          if (this.tiles[m.dest.y][m.dest.x] === 'void') {
            this.damageEnemy(m.enemy, 999, events, chainQueue, crystalQueue, m.dest, true);
          } else {
            this.checkCrackAt(m.enemy, m.dest.x, m.dest.y, events, chainQueue, crystalQueue);
            const cr = this.getCrystalAt(m.dest.x, m.dest.y);
            if (cr) {
              cr.hp = 0;
              crystalQueue.push(cr);
            }
          }
          if (this.hasUpgrade('REDIRECT_BEAM')) {
            this.redirectEnemyTelegraph(m.enemy, events);
          }
        }
        this.resolveCascades(events, chainQueue, crystalQueue);
      }
    }

    // 3. GRAPPLE_WAIT: pull all 1x1 enemies in your row & column 1 tile toward you
    if (this.hasUpgrade('GRAPPLE_WAIT')) {
      const candidates = this.enemies
        .filter((e) => e.hp > 0 && e.size === 1 && (e.x === px || e.y === py))
        .sort((a, b) => Math.abs(a.x - px) + Math.abs(a.y - py) - (Math.abs(b.x - px) + Math.abs(b.y - py)));
      let pulled = false;
      for (const e of candidates) {
        const d = Math.abs(e.x - px) + Math.abs(e.y - py);
        if (d <= 1) continue;
        const sx = e.x === px ? 0 : Math.sign(px - e.x);
        const sy = e.y === py ? 0 : Math.sign(py - e.y);
        const tx = e.x + sx;
        const ty = e.y + sy;
        if (!inBounds(tx, ty) || this.isSolidForUnit(tx, ty) || this.getEnemyAt(tx, ty, e.id)) continue;
        if (tx === px && ty === py) continue;
        pulled = true;
        events.push({ type: 'magnet_pull', from: { x: e.x, y: e.y }, to: { x: tx, y: ty }, enemyId: e.id });
        e.x = tx;
        e.y = ty;
        if (this.tiles[ty][tx] === 'void') {
          this.damageEnemy(e, 999, events, chainQueue, crystalQueue, { x: tx, y: ty }, true);
        } else {
          const cr = this.getCrystalAt(tx, ty);
          if (cr) {
            cr.hp = 0;
            crystalQueue.push(cr);
          }
          this.checkCrackAt(e, tx, ty, events, chainQueue, crystalQueue);
          if (e.hp > 0 && this.getSpringAt(tx, ty)) {
            this.shoveUnit(e, sx, sy, 2, events, chainQueue, crystalQueue, 1);
          }
        }
      }
      if (pulled) {
        this.recordModTrigger('GRAPPLE_WAIT');
        this.resolveCascades(events, chainQueue, crystalQueue);
      }
    }

    // 4. SHOCKWAVE_WAIT: shove all 4 orthogonal neighbors outward 1 tile
    if (this.hasUpgrade('SHOCKWAVE_WAIT')) {
      let hitAny = false;
      for (const d of ALL_DIRS) {
        const v = DIR_VEC[d];
        const nx = px + v.x;
        const ny = py + v.y;
        if (!inBounds(nx, ny)) continue;
        const cr = this.getCrystalAt(nx, ny);
        if (cr) {
          cr.hp = 0;
          crystalQueue.push(cr);
          hitAny = true;
        }
        const foe = this.getEnemyAt(nx, ny);
        if (foe && foe.size === 1) {
          hitAny = true;
          this.shoveUnit(foe, v.x, v.y, 1, events, chainQueue, crystalQueue, 0);
        }
      }
      if (hitAny) {
        this.recordModTrigger('SHOCKWAVE_WAIT');
        this.resolveCascades(events, chainQueue, crystalQueue);
      }
    }

    return this.finishTurn(events, chainQueue, crystalQueue, [{ ...this.player }], [], false);
  }

  private tickBombs(
    events: GlideEvent[],
    chainQueue: Pos[],
    crystalQueue: CrystalEntity[]
  ): void {
    if (this.bombs.length === 0) return;
    const survivors: BombEntity[] = [];
    const exploding: BombEntity[] = [];
    for (const b of this.bombs) {
      b.fuse -= 1;
      if (b.fuse <= 0) exploding.push(b);
      else survivors.push(b);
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
        const cr = this.getCrystalAt(t.x, t.y);
        if (cr) {
          cr.hp = 0;
          crystalQueue.push(cr);
        }
        const foe = this.getEnemyAt(t.x, t.y);
        if (foe) {
          if (foe.size === 2) {
            if (hitBoss.has(foe.id)) continue;
            hitBoss.add(foe.id);
          }
          this.damageEnemy(foe, 1, events, chainQueue, crystalQueue, t);
        }
      }
      this.resolveCascades(events, chainQueue, crystalQueue);
    }
  }

  private tickObelisks(events: GlideEvent[]): void {
    if (this.obelisks.length === 0) return;
    const kept: ObeliskEntity[] = [];
    for (const ob of this.obelisks) {
      ob.ttl -= 1;
      if (ob.ttl <= 0) {
        events.push({ type: 'obelisk_expire', to: { x: ob.x, y: ob.y } });
      } else {
        kept.push(ob);
      }
    }
    this.obelisks = kept;
  }

  private finishTurn(
    events: GlideEvent[],
    chainQueue: Pos[],
    crystalQueue: CrystalEntity[],
    playerPath: Pos[],
    echoPath: Pos[],
    hitSlam: boolean
  ): GlideTurnResult {
    this.tickBombs(events, chainQueue, crystalQueue);

    if (this.checkStageClear(events)) {
      this.modTriggersTotal += this.activeModTriggers;
      return {
        moved: true,
        events,
        playerPath,
        pathSegments: splitPathSegments(playerPath),
        echoPath,
        hitSlam,
        stageCleared: true,
        phase: this.phase,
        chainCount: this.activeChain,
        modTriggers: this.activeModTriggers,
        triggeredModIds: Array.from(this.activeTriggeredMods),
      };
    }

    this.runEnemyPhase(events, chainQueue, crystalQueue);
    this.tickObelisks(events);

    // Gentle Overtime Ring (disabled in Cozy Mode): outer ring at turn 36+, full board at turn 56+
    if (
      !this.cozy &&
      this.stageTurns >= OVERTIME_TURN &&
      (this.stageTurns - OVERTIME_TURN) % OVERTIME_INTERVAL === 0
    ) {
      events.push({ type: 'overtime_ring', text: 'OVERTIME!' });
      if (this.stageTurns >= OVERTIME_TURN + 20 || isOuterRing(this.player.x, this.player.y)) {
        this.hurtPlayer(1, { x: this.player.x, y: this.player.y }, events);
      }
    }

    if (this.checkStageClear(events)) {
      this.modTriggersTotal += this.activeModTriggers;
      return {
        moved: true,
        events,
        playerPath,
        pathSegments: splitPathSegments(playerPath),
        echoPath,
        hitSlam,
        stageCleared: true,
        phase: this.phase,
        chainCount: this.activeChain,
        modTriggers: this.activeModTriggers,
        triggeredModIds: Array.from(this.activeTriggeredMods),
      };
    }

    if (this.hp <= 0) {
      if (this.cozy) {
        this.hp = 1;
      } else {
        this.hp = 0;
        this.phase = 'lost';
        events.push({ type: 'run_lost' });
      }
    }

    if (this.phase === 'playing') {
      this.computeEnemyIntents();
    }

    this.modTriggersTotal += this.activeModTriggers;
    return {
      moved: true,
      events,
      playerPath,
      pathSegments: splitPathSegments(playerPath),
      echoPath,
      hitSlam,
      stageCleared: false,
      phase: this.phase,
      chainCount: this.activeChain,
      modTriggers: this.activeModTriggers,
      triggeredModIds: Array.from(this.activeTriggeredMods),
    };
  }

  private checkStageClear(events: GlideEvent[]): boolean {
    this.pruneDeadEnemies();
    if (this.enemies.length > 0) return false;
    this.stagesCleared++;
    events.push({ type: 'stage_clear' });

    if (this.stageIndex >= TOTAL_STAGES - 1 && !this.isEncore) {
      this.phase = 'won';
      events.push({ type: 'run_won' });
    } else {
      // Bonus heart after Stage 3
      if (this.stageIndex === 2 && !this.isEncore && this.hp < this.maxHp) {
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
      if (this.isSolidForUnit(cx, cy)) break;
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

      if (e.kind === 'pawn' || e.kind === 'splitter') {
        e.intent = this.planStepIntent(e);
      } else if (e.kind === 'guard') {
        e.intent = e.restTurns > 0 ? { kind: 'rest' } : this.planStepIntent(e);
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
          const dir = e.laserDir ?? this.pickLaserAimDir(e);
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
              if (!enemyOccupies(e, x, y) && this.tiles[y][x] !== 'wall' && this.tiles[y][x] !== 'void') {
                tiles.push({ x, y });
              }
            }
          }
        } else {
          for (let x = laneStart; x <= laneStart + 1; x++) {
            for (let y = 0; y < GRID_SIZE; y++) {
              if (!enemyOccupies(e, x, y) && this.tiles[y][x] !== 'wall' && this.tiles[y][x] !== 'void') {
                tiles.push({ x, y });
              }
            }
          }
        }
        e.intent = { kind: 'boss_slam', axis, laneStart, tiles };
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
      if (this.isSolidForUnit(nx, ny) || isDeflector(this.tiles[ny][nx]) || this.tiles[ny][nx] === 'void') continue;
      if (this.getCrystalAt(nx, ny)) continue;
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
    // Respect redirected hopper direction if set!
    if (e.hopperDir) {
      const v = e.hopperDir;
      const tx = e.x + v.x * 2;
      const ty = e.y + v.y * 2;
      if (inBounds(tx, ty) && !this.isSolidForUnit(tx, ty) && !isDeflector(this.tiles[ty][tx])) {
        const attacksPlayer = tx === this.player.x && ty === this.player.y;
        const friendlyFire = !attacksPlayer && Boolean(this.getEnemyAt(tx, ty, e.id));
        return { kind: 'leap', to: { x: tx, y: ty }, dir: { ...v }, attacksPlayer, friendlyFire };
      }
    }

    const distNow = Math.abs(this.player.x - e.x) + Math.abs(this.player.y - e.y);
    let best: { pos: Pos; dir: Pos; score: number; attacksPlayer: boolean } | null = null;
    for (const d of ALL_DIRS) {
      const v = DIR_VEC[d];
      const mx = e.x + v.x;
      const my = e.y + v.y;
      const tx = e.x + v.x * 2;
      const ty = e.y + v.y * 2;
      if (!inBounds(tx, ty)) continue;
      if (this.isSolidForUnit(mx, my)) continue;
      if (this.isSolidForUnit(tx, ty) || isDeflector(this.tiles[ty][tx]) || this.tiles[ty][tx] === 'void') continue;
      const attacksPlayer = tx === this.player.x && ty === this.player.y;
      if (!attacksPlayer && this.getEnemyAt(tx, ty, e.id)) continue;
      const dAfter = Math.abs(this.player.x - tx) + Math.abs(this.player.y - ty);
      if (!attacksPlayer && dAfter >= distNow) continue;
      const score = attacksPlayer ? -10 : dAfter - distNow * 0.01;
      if (!best || score < best.score) {
        best = { pos: { x: tx, y: ty }, dir: { ...v }, score, attacksPlayer };
      }
    }

    if (best) {
      e.hopperDir = { ...best.dir };
      return { kind: 'leap', to: best.pos, dir: best.dir, attacksPlayer: best.attacksPlayer };
    }
    return this.planStepIntent(e);
  }

  private pickLaserAimDir(e: EnemyEntity): Pos {
    const dx = this.player.x - e.x;
    const dy = this.player.y - e.y;
    if (dx === 0 && dy !== 0) return { x: 0, y: Math.sign(dy) };
    if (dy === 0 && dx !== 0) return { x: Math.sign(dx), y: 0 };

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
      if (inBounds(nx, ny) && !this.isSolidForUnit(nx, ny)) return o;
    }
    for (const d of ALL_DIRS) {
      const v = DIR_VEC[d];
      if (inBounds(e.x + v.x, e.y + v.y) && !this.isSolidForUnit(e.x + v.x, e.y + v.y)) {
        return v;
      }
    }
    return { x: 0, y: 1 };
  }

  private canBossMoveTo(boss: EnemyEntity, nx: number, ny: number): boolean {
    if (nx < 0 || ny < 0 || nx + 1 >= GRID_SIZE || ny + 1 >= GRID_SIZE) return false;
    for (let y = ny; y <= ny + 1; y++) {
      for (let x = nx; x <= nx + 1; x++) {
        if (this.isSolidForUnit(x, y) || isDeflector(this.tiles[y][x]) || this.tiles[y][x] === 'void') return false;
        if (this.player.x === x && this.player.y === y) return false;
        if (this.getEnemyAt(x, y, boss.id)) return false;
      }
    }
    return true;
  }

  private runEnemyPhase(
    events: GlideEvent[],
    chainQueue: Pos[],
    crystalQueue: CrystalEntity[]
  ): void {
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

      if (intent.kind === 'step') {
        if (intent.attacksPlayer || (intent.to.x === this.player.x && intent.to.y === this.player.y)) {
          this.hurtPlayer(1, { x: e.x, y: e.y }, events);
        } else if (
          inBounds(intent.to.x, intent.to.y) &&
          !this.isSolidForUnit(intent.to.x, intent.to.y) &&
          this.tiles[intent.to.y][intent.to.x] !== 'void' &&
          !isDeflector(this.tiles[intent.to.y][intent.to.x]) &&
          !this.getCrystalAt(intent.to.x, intent.to.y) &&
          !this.getEnemyAt(intent.to.x, intent.to.y, e.id)
        ) {
          events.push({ type: 'enemy_move', from: { x: e.x, y: e.y }, to: { ...intent.to }, enemyId: e.id });
          e.x = intent.to.x;
          e.y = intent.to.y;
          this.checkCrackAt(e, e.x, e.y, events, chainQueue, crystalQueue);
          if (e.hp > 0 && this.getSpringAt(e.x, e.y)) {
            const sdx = Math.sign(intent.to.x - (events[events.length - 1]?.from?.x ?? e.x));
            const sdy = Math.sign(intent.to.y - (events[events.length - 1]?.from?.y ?? e.y));
            this.shoveUnit(e, sdx || 1, sdy, 2, events, chainQueue, crystalQueue, 1);
          }
          this.resolveCascades(events, chainQueue, crystalQueue);
        }
      } else if (intent.kind === 'leap') {
        const tx = intent.to.x;
        const ty = intent.to.y;
        const occupant = this.getEnemyAt(tx, ty, e.id);
        if (intent.attacksPlayer || (tx === this.player.x && ty === this.player.y)) {
          this.hurtPlayer(1, { x: e.x, y: e.y }, events);
        } else if (occupant) {
          // Friendly fire hopper crash!
          events.push({ type: 'friendly_fire', from: { x: e.x, y: e.y }, to: { x: tx, y: ty }, text: 'FRIENDLY!' });
          this.damageEnemy(occupant, 1, events, chainQueue, crystalQueue, { x: tx, y: ty });
          if (occupant.hp > 0 && occupant.size === 1) {
            this.shoveUnit(occupant, intent.dir.x, intent.dir.y, 1, events, chainQueue, crystalQueue, 0);
          }
          this.resolveCascades(events, chainQueue, crystalQueue);
        } else if (
          inBounds(tx, ty) &&
          !this.isSolidForUnit(tx, ty) &&
          !isDeflector(this.tiles[ty][tx])
        ) {
          events.push({ type: 'enemy_move', from: { x: e.x, y: e.y }, to: { x: tx, y: ty }, enemyId: e.id });
          e.x = tx;
          e.y = ty;
          if (this.tiles[ty][tx] === 'void') {
            this.damageEnemy(e, 999, events, chainQueue, crystalQueue, { x: tx, y: ty }, true);
          } else {
            const cr = this.getCrystalAt(tx, ty);
            if (cr) {
              cr.hp = 0;
              crystalQueue.push(cr);
            }
            this.checkCrackAt(e, tx, ty, events, chainQueue, crystalQueue);
            if (e.hp > 0 && this.getSpringAt(tx, ty)) {
              this.shoveUnit(e, intent.dir.x, intent.dir.y, 2, events, chainQueue, crystalQueue, 1);
            }
          }
          this.resolveCascades(events, chainQueue, crystalQueue);
        }
        e.hopperDir = null;
      } else if (intent.kind === 'aim_laser') {
        e.laserPhase = 'fire';
      } else if (intent.kind === 'fire_laser') {
        const beamTiles = this.computeLaserRay({ x: e.x, y: e.y }, intent.dir);
        events.push({ type: 'enemy_laser', from: { x: e.x, y: e.y }, tiles: beamTiles, enemyId: e.id });
        const hitBoss = new Set<number>();
        for (const t of beamTiles) {
          if (t.x === this.player.x && t.y === this.player.y) {
            this.hurtPlayer(1, { x: e.x, y: e.y }, events);
          }
          const cr = this.getCrystalAt(t.x, t.y);
          if (cr) {
            cr.hp = 0;
            crystalQueue.push(cr);
          }
          // Full systemic friendly fire!
          const foe = this.getEnemyAt(t.x, t.y, e.id);
          if (foe) {
            if (foe.size === 2) {
              if (hitBoss.has(foe.id)) continue;
              hitBoss.add(foe.id);
            }
            events.push({ type: 'friendly_fire', to: t, enemyId: foe.id, text: 'FRIENDLY!' });
            this.damageEnemy(foe, 1, events, chainQueue, crystalQueue, t);
          }
        }
        this.resolveCascades(events, chainQueue, crystalQueue);
        e.laserPhase = 'aim';
        e.laserDir = null;
      } else if (intent.kind === 'boss_slam') {
        events.push({ type: 'boss_slam', from: { x: e.x, y: e.y }, tiles: intent.tiles, enemyId: e.id });
        for (const t of intent.tiles) {
          if (t.x === this.player.x && t.y === this.player.y) {
            this.hurtPlayer(1, { x: e.x, y: e.y }, events);
          }
          const cr = this.getCrystalAt(t.x, t.y);
          if (cr) {
            cr.hp = 0;
            crystalQueue.push(cr);
          }
          // Boss slam friendly fire damages & pushes other 1x1 enemies!
          const foe = this.getEnemyAt(t.x, t.y, e.id);
          if (foe && foe.size === 1) {
            events.push({ type: 'friendly_fire', to: t, enemyId: foe.id, text: 'FRIENDLY!' });
            const pushDx = intent.axis === 'row' ? Math.sign(t.x - (e.x + 0.5)) : 0;
            const pushDy = intent.axis === 'col' ? Math.sign(t.y - (e.y + 0.5)) : 0;
            const killed = this.damageEnemy(foe, 1, events, chainQueue, crystalQueue, t);
            if (!killed && foe.hp > 0 && (pushDx !== 0 || pushDy !== 0)) {
              this.shoveUnit(foe, pushDx, pushDy, 1, events, chainQueue, crystalQueue, 0);
            }
          }
        }
        this.resolveCascades(events, chainQueue, crystalQueue);
        e.bossCycle++;
        if (e.bossCycle % 2 === 0) {
          const bdx = Math.sign(this.player.x - (e.x + 0.5));
          const bdy = Math.sign(this.player.y - (e.y + 0.5));
          for (const m of [
            { x: bdx, y: 0 },
            { x: 0, y: bdy },
          ]) {
            if (m.x === 0 && m.y === 0) continue;
            if (this.canBossMoveTo(e, e.x + m.x, e.y + m.y)) {
              events.push({ type: 'enemy_move', from: { x: e.x, y: e.y }, to: { x: e.x + m.x, y: e.y + m.y }, enemyId: e.id });
              e.x += m.x;
              e.y += m.y;
              break;
            }
          }
        }
      }
    }
  }

  private hurtPlayer(amount: number, from: Pos, events: GlideEvent[]): void {
    if (this.tempShields > 0) {
      this.tempShields -= 1;
      events.push({ type: 'player_shield_block', from, to: { ...this.player }, text: 'BLOCKED!' });
      return;
    }
    this.hp = Math.max(this.cozy ? 1 : 0, this.hp - amount);
    events.push({ type: 'player_hurt', from, to: { ...this.player }, amount });
  }
}

export { GLIDE_UPGRADES };
