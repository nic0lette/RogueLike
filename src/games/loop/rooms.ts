import { clamp, createRng, dist, lerp, type Rng } from '../../core/juice';
import type { UpgradeDef } from '../../core/types';
import { LOOP_UPGRADES } from './upgrades';

export const ARENA = { x: 18, y: 18, w: 354, h: 524 } as const;
export const TOTAL_ROOMS = 6;
export const PLAYER_MAX_HP = 5;
export const PLAYER_R = 14;

export const BASE_RIBBON = 460;
export const LONG_RIBBON = 680;
export const GOLD_PIP_REFUND = 120;
export const GOLD_PIP_LONG_REFUND = 180;
export const GOLD_PIP_R = 12;
export const GOLD_PIP_SPLASH_R = 88;

export const MIN_STROKE_LEN = 40;
export const AUTO_CLOSE_LEN = 65;
export const AUTO_CLOSE_DIST = 76;
export const AUTO_CLOSE_ANGLE = 3.84; // ~220 degrees
export const RUBBER_BAND_MIN_LEN = 48;

export const DART_CHARGE_LEN = 110;
export const BOSS_SLAM_LEN = 225;
export const BOSS_SLAM_WIDTH = 56;
export const DOUBLE_KNOT_R = 95;
export const MAGNET_LOOP_R = 115;
export const CHAIN_FUSE_R = 160;
export const SPLIT_SPARK_R = 120;
export const VORTEX_WELL_R = 140;

export interface Vec2 {
  x: number;
  y: number;
}

export type EnemyKind = 'orb' | 'mini_orb' | 'block' | 'dart' | 'splitter' | 'boss';

export type IntentKind = 'step' | 'rest' | 'charge_aim' | 'charge' | 'slam' | 'spawn';

export interface EnemyIntent {
  kind: IntentKind;
  tx: number;
  ty: number;
  angle: number;
  len: number;
  width: number;
}

export interface LoopEnemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  alive: boolean;
  turnParity: number;
  dartCharging: boolean;
  bossNextSlam: boolean;
  lockedAngle: number;
  intent: EnemyIntent;
  hitFlash: number;
}

export interface GoldPip {
  id: number;
  x: number;
  y: number;
  r: number;
  alive: boolean;
}

export interface InkFence {
  id: number;
  poly: Vec2[];
  turnsLeft: number;
}

export interface VortexWell {
  id: number;
  x: number;
  y: number;
  r: number;
  turnsLeft: number;
}

export type LoopPhase = 'play' | 'offer' | 'won' | 'lost';

export type LoopEvent =
  | { type: 'stroke_cancel' }
  | { type: 'loop_snap'; poly: Vec2[]; centroid: Vec2; caughtCount: number; isMulti: boolean }
  | { type: 'echo_snap'; poly: Vec2[]; centroid: Vec2; caughtCount: number }
  | { type: 'rubber_snap'; from: Vec2; to: Vec2; hitCount: number }
  | { type: 'cut_slice'; enemyId: number; x: number; y: number }
  | { type: 'enemy_hit'; enemyId: number; x: number; y: number; dmg: number; source: string; popped: boolean }
  | { type: 'enemy_move'; enemyId: number; from: Vec2; to: Vec2; kind: IntentKind }
  | { type: 'enemy_spawn'; enemyId: number; x: number; y: number; kind: EnemyKind }
  | { type: 'shockwave'; x: number; y: number; r: number; color: 'coral' | 'gold' | 'plum' }
  | { type: 'arc'; from: Vec2; to: Vec2; color: 'gold' | 'ochre' }
  | { type: 'fence_zap'; x: number; y: number; enemyId: number }
  | { type: 'pip_collect'; x: number; y: number; splashR: number }
  | { type: 'player_hop'; from: Vec2; to: Vec2 }
  | { type: 'player_hurt'; x: number; y: number; hp: number }
  | { type: 'player_heal'; x: number; y: number; hp: number }
  | { type: 'shield_gain'; x: number; y: number }
  | { type: 'shield_block'; x: number; y: number }
  | { type: 'label'; x: number; y: number; text: string; color: string }
  | { type: 'room_clear'; room: number }
  | { type: 'offer_upgrades'; choices: UpgradeDef[] }
  | { type: 'run_end'; won: boolean };

export interface StrokeResult {
  consumedTurn: boolean;
  loopClosed: boolean;
  caughtCount: number;
  events: LoopEvent[];
}

export interface RibbonClampResult {
  points: Vec2[];
  used: number;
  budget: number;
  touchedPipIds: number[];
}

export function clampToArena(x: number, y: number, margin = 16): Vec2 {
  return {
    x: clamp(x, ARENA.x + margin, ARENA.x + ARENA.w - margin),
    y: clamp(y, ARENA.y + margin, ARENA.y + ARENA.h - margin),
  };
}

export function polylineLength(pts: readonly Vec2[]): number {
  let len = 0;
  for (let i = 1; i < pts.length; i++) {
    len += Math.hypot(pts[i].x - pts[i - 1].x, pts[i].y - pts[i - 1].y);
  }
  return len;
}

export function pointInPoly(px: number, py: number, poly: readonly Vec2[]): boolean {
  if (poly.length < 3) return false;
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersects = yi > py !== yj > py && px < ((xj - xi) * (py - yi)) / (yj - yi + 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

export function pointToSegmentDist(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number
): number {
  const vx = bx - ax;
  const vy = by - ay;
  const wx = px - ax;
  const wy = py - ay;
  const lenSq = vx * vx + vy * vy;
  if (lenSq <= 1e-9) return Math.hypot(px - ax, py - ay);
  const t = clamp((wx * vx + wy * vy) / lenSq, 0, 1);
  return Math.hypot(px - (ax + t * vx), py - (ay + t * vy));
}

export function segmentIntersectPoint(a1: Vec2, a2: Vec2, b1: Vec2, b2: Vec2): Vec2 | null {
  const dax = a2.x - a1.x;
  const day = a2.y - a1.y;
  const dbx = b2.x - b1.x;
  const dby = b2.y - b1.y;
  const denom = dax * dby - day * dbx;
  if (Math.abs(denom) < 1e-8) return null;
  const qpx = b1.x - a1.x;
  const qpy = b1.y - a1.y;
  const t = (qpx * dby - qpy * dbx) / denom;
  const u = (qpx * day - qpy * dax) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { x: a1.x + t * dax, y: a1.y + t * day };
  }
  return null;
}

export function polyArea(poly: readonly Vec2[]): number {
  if (poly.length < 3) return 0;
  let sum = 0;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    sum += poly[j].x * poly[i].y - poly[i].x * poly[j].y;
  }
  return Math.abs(sum) * 0.5;
}

export function polyCentroid(poly: readonly Vec2[]): Vec2 {
  if (poly.length === 0) return { x: ARENA.x + ARENA.w / 2, y: ARENA.y + ARENA.h / 2 };
  if (poly.length < 3) {
    let sx = 0;
    let sy = 0;
    for (const p of poly) {
      sx += p.x;
      sy += p.y;
    }
    return { x: sx / poly.length, y: sy / poly.length };
  }
  let twiceArea = 0;
  let cx = 0;
  let cy = 0;
  for (let i = 0; i < poly.length; i++) {
    const p0 = poly[i];
    const p1 = poly[(i + 1) % poly.length];
    const cross = p0.x * p1.y - p1.x * p0.y;
    twiceArea += cross;
    cx += (p0.x + p1.x) * cross;
    cy += (p0.y + p1.y) * cross;
  }
  if (Math.abs(twiceArea) < 1e-4) {
    let sx = 0;
    let sy = 0;
    for (const p of poly) {
      sx += p.x;
      sy += p.y;
    }
    return { x: sx / poly.length, y: sy / poly.length };
  }
  return { x: cx / (3 * twiceArea), y: cy / (3 * twiceArea) };
}

export function scalePolygon(poly: readonly Vec2[], scale: number): Vec2[] {
  const c = polyCentroid(poly);
  return poly.map((p) => ({
    x: c.x + (p.x - c.x) * scale,
    y: c.y + (p.y - c.y) * scale,
  }));
}

function cumulativeSignedTurn(pts: readonly Vec2[]): number {
  let prevAngle: number | null = null;
  let total = 0;
  let sx = 0;
  let sy = 0;
  for (let i = 0; i < pts.length; i++) {
    sx += pts[i].x;
    sy += pts[i].y;
    if (i === 0) continue;
    const dx = pts[i].x - pts[i - 1].x;
    const dy = pts[i].y - pts[i - 1].y;
    if (dx * dx + dy * dy < 9) continue;
    const a = Math.atan2(dy, dx);
    if (prevAngle !== null) {
      let delta = a - prevAngle;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      total += delta;
    }
    prevAngle = a;
  }

  // Also measure signed angular sweep around the mean center so coarse mobile arcs close cleanly
  const cx = sx / pts.length;
  const cy = sy / pts.length;
  let prevRay: number | null = null;
  let sweep = 0;
  for (const p of pts) {
    const rx = p.x - cx;
    const ry = p.y - cy;
    if (rx * rx + ry * ry < 25) continue;
    const a = Math.atan2(ry, rx);
    if (prevRay !== null) {
      let delta = a - prevRay;
      while (delta > Math.PI) delta -= Math.PI * 2;
      while (delta < -Math.PI) delta += Math.PI * 2;
      sweep += delta;
    }
    prevRay = a;
  }

  return Math.abs(sweep) > Math.abs(total) ? sweep : total;
}

export function extractClosedLoop(rawPts: readonly Vec2[]): Vec2[] | null {
  if (rawPts.length < 3) return null;
  const totalLen = polylineLength(rawPts);
  if (totalLen < MIN_STROKE_LEN) return null;

  // 1. Check for self-intersection to slice out a crisp closed loop sub-polygon
  let bestPoly: Vec2[] | null = null;
  let bestArea = 0;
  const n = rawPts.length;
  for (let i = 0; i < n - 3; i++) {
    for (let j = i + 2; j < n - 1; j++) {
      if (i === 0 && j === n - 2) {
        const hit = segmentIntersectPoint(rawPts[i], rawPts[i + 1], rawPts[j], rawPts[j + 1]);
        if (!hit) continue;
        const sub = [hit, ...rawPts.slice(i + 1, j + 1)];
        const area = polyArea(sub);
        if (area >= 120 && sub.length >= 3 && area > bestArea) {
          bestArea = area;
          bestPoly = sub;
        }
        continue;
      }
      const hit = segmentIntersectPoint(rawPts[i], rawPts[i + 1], rawPts[j], rawPts[j + 1]);
      if (hit) {
        const sub = [hit, ...rawPts.slice(i + 1, j + 1)];
        const area = polyArea(sub);
        if (area >= 120 && sub.length >= 3 && area > bestArea) {
          bestArea = area;
          bestPoly = sub;
        }
      }
    }
  }
  if (bestPoly) return bestPoly;

  // 2. Generous mobile auto-close
  if (totalLen >= AUTO_CLOSE_LEN) {
    const endDist = dist(rawPts[0].x, rawPts[0].y, rawPts[n - 1].x, rawPts[n - 1].y);
    const turn = Math.abs(cumulativeSignedTurn(rawPts));
    if (endDist <= AUTO_CLOSE_DIST || turn >= AUTO_CLOSE_ANGLE) {
      const closed = rawPts.map((p) => ({ x: p.x, y: p.y }));
      if (polyArea(closed) >= 90) return closed;
    }
  }

  return null;
}

export function computeRibbonBudget(
  rawPts: readonly Vec2[],
  hasLongRibbon: boolean,
  pips: readonly GoldPip[]
): RibbonClampResult {
  let budget = hasLongRibbon ? LONG_RIBBON : BASE_RIBBON;
  const touchedPipIds: number[] = [];
  if (rawPts.length === 0) {
    return { points: [], used: 0, budget, touchedPipIds };
  }

  const out: Vec2[] = [{ x: rawPts[0].x, y: rawPts[0].y }];
  let used = 0;

  for (let i = 1; i < rawPts.length; i++) {
    const prev = out[out.length - 1];
    const curr = rawPts[i];
    const seg = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    if (seg < 0.001) continue;

    // Grant refund when ribbon touches a gold pip
    for (const pip of pips) {
      if (!pip.alive || touchedPipIds.includes(pip.id)) continue;
      if (pointToSegmentDist(pip.x, pip.y, prev.x, prev.y, curr.x, curr.y) <= pip.r + 14) {
        touchedPipIds.push(pip.id);
        budget += hasLongRibbon ? GOLD_PIP_LONG_REFUND : GOLD_PIP_REFUND;
      }
    }

    if (used + seg <= budget) {
      out.push({ x: curr.x, y: curr.y });
      used += seg;
    } else {
      const remain = budget - used;
      if (remain > 0.5) {
        const t = remain / seg;
        out.push({ x: lerp(prev.x, curr.x, t), y: lerp(prev.y, curr.y, t) });
        used = budget;
      }
      break;
    }
  }

  return { points: out, used, budget, touchedPipIds };
}

function makeEnemy(id: number, kind: EnemyKind, x: number, y: number, rng: Rng): LoopEnemy {
  const pos = clampToArena(x, y, kind === 'boss' ? 40 : 28);
  const spec =
    kind === 'boss'
      ? { r: 30, hp: 14 }
      : kind === 'block'
        ? { r: 18, hp: 3 }
        : kind === 'splitter'
          ? { r: 17, hp: 2 }
          : kind === 'dart'
            ? { r: 15, hp: 2 }
            : kind === 'mini_orb'
              ? { r: 11, hp: 1 }
              : { r: 15, hp: 2 };

  return {
    id,
    kind,
    x: pos.x,
    y: pos.y,
    r: spec.r,
    hp: spec.hp,
    maxHp: spec.hp,
    alive: true,
    turnParity: rng.chance(0.5) ? 0 : 1,
    dartCharging: false,
    bossNextSlam: true,
    lockedAngle: Math.PI / 2,
    intent: { kind: 'step', tx: pos.x, ty: pos.y, angle: Math.PI / 2, len: 0, width: 0 },
    hitFlash: 0,
  };
}

export interface RoomBlueprint {
  playerStart: Vec2;
  enemies: LoopEnemy[];
  pips: GoldPip[];
  nextId: number;
}

export function generateLoopRoom(roomIndex: number, rng: Rng): RoomBlueprint {
  let nextId = 1;
  const cx = ARENA.x + ARENA.w / 2;
  const playerStart: Vec2 = { x: cx, y: ARENA.y + ARENA.h - 118 };
  const enemies: LoopEnemy[] = [];
  const pips: GoldPip[] = [];

  const placeAway = (minDistPlayer: number, minDistEnemy: number, minY: number, maxY: number): Vec2 => {
    for (let attempt = 0; attempt < 40; attempt++) {
      const x = rng.range(ARENA.x + 42, ARENA.x + ARENA.w - 42);
      const y = rng.range(minY, maxY);
      if (dist(x, y, playerStart.x, playerStart.y) < minDistPlayer) continue;
      if (enemies.some((e) => dist(x, y, e.x, e.y) < minDistEnemy)) continue;
      if (pips.some((p) => dist(x, y, p.x, p.y) < 42)) continue;
      return { x, y };
    }
    return clampToArena(
      cx + rng.range(-90, 90),
      rng.range(minY, maxY),
      44
    );
  };

  if (roomIndex === 0) {
    // Welcoming Room 1: cozy orb cluster to invite instant multi-loop!
    const clusterX = cx + rng.range(-36, 36);
    const clusterY = ARENA.y + 215;
    enemies.push(makeEnemy(nextId++, 'orb', clusterX - 28, clusterY - 12, rng));
    enemies.push(makeEnemy(nextId++, 'orb', clusterX + 28, clusterY + 14, rng));
    const third = placeAway(115, 58, ARENA.y + 135, ARENA.y + 305);
    enemies.push(makeEnemy(nextId++, 'orb', third.x, third.y, rng));
  } else if (roomIndex === 1) {
    // Room 2: introduce Block & friendly grouping
    const pairX = cx + rng.range(-55, 55);
    enemies.push(makeEnemy(nextId++, 'orb', pairX - 26, ARENA.y + 235, rng));
    enemies.push(makeEnemy(nextId++, 'orb', pairX + 26, ARENA.y + 255, rng));
    const b1 = placeAway(105, 54, ARENA.y + 145, ARENA.y + 330);
    const b2 = placeAway(105, 54, ARENA.y + 145, ARENA.y + 330);
    enemies.push(makeEnemy(nextId++, 'block', b1.x, b1.y, rng));
    enemies.push(makeEnemy(nextId++, 'orb', b2.x, b2.y, rng));
  } else if (roomIndex === 2) {
    // Room 3: introduce Dart with lively orb flanks
    const d1 = placeAway(120, 54, ARENA.y + 135, ARENA.y + 300);
    enemies.push(makeEnemy(nextId++, 'dart', d1.x, d1.y, rng));
    const clusterX = cx + rng.range(-60, 60);
    enemies.push(makeEnemy(nextId++, 'orb', clusterX - 25, ARENA.y + 245, rng));
    enemies.push(makeEnemy(nextId++, 'orb', clusterX + 25, ARENA.y + 262, rng));
    const extra = placeAway(105, 50, ARENA.y + 145, ARENA.y + 340);
    enemies.push(makeEnemy(nextId++, 'block', extra.x, extra.y, rng));
    const o3 = placeAway(98, 48, ARENA.y + 155, ARENA.y + 345);
    enemies.push(makeEnemy(nextId++, 'orb', o3.x, o3.y, rng));
  } else if (roomIndex === 3) {
    // Room 4: introduce Splitter
    const s1 = placeAway(110, 52, ARENA.y + 135, ARENA.y + 325);
    enemies.push(makeEnemy(nextId++, 'splitter', s1.x, s1.y, rng));
    const d1 = placeAway(120, 52, ARENA.y + 130, ARENA.y + 310);
    enemies.push(makeEnemy(nextId++, 'dart', d1.x, d1.y, rng));
    const b1 = placeAway(102, 50, ARENA.y + 145, ARENA.y + 335);
    enemies.push(makeEnemy(nextId++, 'block', b1.x, b1.y, rng));
    const o1 = placeAway(96, 48, ARENA.y + 150, ARENA.y + 345);
    enemies.push(makeEnemy(nextId++, 'orb', o1.x, o1.y, rng));
    const o2 = placeAway(96, 48, ARENA.y + 150, ARENA.y + 345);
    enemies.push(makeEnemy(nextId++, 'orb', o2.x, o2.y, rng));
    const o3 = placeAway(96, 48, ARENA.y + 150, ARENA.y + 345);
    enemies.push(makeEnemy(nextId++, 'orb', o3.x, o3.y, rng));
  } else if (roomIndex === 4) {
    // Room 5: playful mixed ensemble before Boss
    const kinds: EnemyKind[] = ['splitter', 'splitter', 'dart', 'dart', 'block', 'orb', 'orb'];
    for (const k of kinds) {
      const p = placeAway(96, 48, ARENA.y + 130, ARENA.y + 350);
      enemies.push(makeEnemy(nextId++, k, p.x, p.y, rng));
    }
  } else {
    // Room 6: Boss arena (14 HP plum hexagon + 2 flanking mini-orbs)
    const boss = makeEnemy(nextId++, 'boss', cx, ARENA.y + 195, rng);
    boss.bossNextSlam = true;
    enemies.push(boss);
    enemies.push(makeEnemy(nextId++, 'mini_orb', cx - 80, ARENA.y + 255, rng));
    enemies.push(makeEnemy(nextId++, 'mini_orb', cx + 80, ARENA.y + 255, rng));
  }

  // Spawn 1–2 bonus gold pips per room
  const pipCount = roomIndex === 0 ? 1 : rng.chance(0.65) ? 2 : 1;
  for (let i = 0; i < pipCount; i++) {
    const pos = placeAway(88, 40, ARENA.y + 110, ARENA.y + ARENA.h - 140);
    pips.push({ id: nextId++, x: pos.x, y: pos.y, r: GOLD_PIP_R, alive: true });
  }

  return { playerStart, enemies, pips, nextId };
}

function segmentCrossesPolyBoundary(a: Vec2, b: Vec2, poly: readonly Vec2[]): boolean {
  if (poly.length < 3) return false;
  for (let i = 0; i < poly.length; i++) {
    const p0 = poly[i];
    const p1 = poly[(i + 1) % poly.length];
    if (segmentIntersectPoint(a, b, p0, p1)) return true;
  }
  const inA = pointInPoly(a.x, a.y, poly);
  const inB = pointInPoly(b.x, b.y, poly);
  return inA !== inB;
}

export class LoopEngine {
  seed = 1;
  rng: Rng = createRng(1);
  roomIndex = 0;
  hp = PLAYER_MAX_HP;
  maxHp = PLAYER_MAX_HP;
  player: Vec2 = { x: ARENA.x + ARENA.w / 2, y: ARENA.y + ARENA.h - 90 };
  playerShield = false;
  enemies: LoopEnemy[] = [];
  pips: GoldPip[] = [];
  fences: InkFence[] = [];
  wells: VortexWell[] = [];
  pendingEcho: Vec2[] | null = null;
  upgrades: string[] = [];
  phase: LoopPhase = 'play';
  turns = 0;
  defeatedCount = 0;
  offeredChoices: UpgradeDef[] = [];
  private nextId = 1;

  startNewRun(seed = 1): void {
    this.seed = seed >>> 0 || 1;
    this.rng = createRng(this.seed);
    this.roomIndex = 0;
    this.hp = PLAYER_MAX_HP;
    this.maxHp = PLAYER_MAX_HP;
    this.playerShield = false;
    this.upgrades = [];
    this.turns = 0;
    this.defeatedCount = 0;
    this.offeredChoices = [];
    this.loadRoom(0);
  }

  has(id: string): boolean {
    return this.upgrades.includes(id);
  }

  forceAddUpgrade(id: string): void {
    if (!this.upgrades.includes(id)) {
      this.upgrades.push(id);
    }
  }

  loadRoom(index: number): void {
    this.roomIndex = index;
    const bp = generateLoopRoom(index, this.rng);
    this.player = { x: bp.playerStart.x, y: bp.playerStart.y };
    this.enemies = bp.enemies;
    this.pips = bp.pips;
    this.nextId = bp.nextId;
    this.fences = [];
    this.wells = [];
    this.pendingEcho = null;
    this.phase = 'play';
    this.recomputeIntents();
  }

  livingEnemies(): LoopEnemy[] {
    return this.enemies.filter((e) => e.alive);
  }

  livingPips(): GoldPip[] {
    return this.pips.filter((p) => p.alive);
  }

  hasNaN(): boolean {
    if (!Number.isFinite(this.player.x) || !Number.isFinite(this.player.y) || !Number.isFinite(this.hp)) {
      return true;
    }
    for (const e of this.enemies) {
      if (!Number.isFinite(e.x) || !Number.isFinite(e.y) || !Number.isFinite(e.hp)) return true;
    }
    for (const p of this.pips) {
      if (!Number.isFinite(p.x) || !Number.isFinite(p.y)) return true;
    }
    return false;
  }

  applyUpgrade(id: string): boolean {
    if (this.phase !== 'offer') return false;
    if (!this.upgrades.includes(id)) {
      this.upgrades.push(id);
    }
    this.offeredChoices = [];
    const nextRoom = this.roomIndex + 1;
    if (nextRoom >= TOTAL_ROOMS) {
      this.phase = 'won';
      return true;
    }
    this.loadRoom(nextRoom);
    return true;
  }

  private recomputeIntents(): void {
    const aliveCount = this.livingEnemies().length;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const toPlayerAngle = Math.atan2(this.player.y - e.y, this.player.x - e.x);
      const d = Math.hypot(this.player.x - e.x, this.player.y - e.y);

      if (e.kind === 'orb' || e.kind === 'mini_orb') {
        const step = Math.min(e.kind === 'orb' ? 42 : 40, Math.max(0, d - (e.r + PLAYER_R - 4)));
        const t = clampToArena(e.x + Math.cos(toPlayerAngle) * step, e.y + Math.sin(toPlayerAngle) * step, e.r + 8);
        e.intent = { kind: 'step', tx: t.x, ty: t.y, angle: toPlayerAngle, len: step, width: 0 };
      } else if (e.kind === 'splitter') {
        const step = Math.min(30, Math.max(0, d - (e.r + PLAYER_R - 4)));
        const t = clampToArena(e.x + Math.cos(toPlayerAngle) * step, e.y + Math.sin(toPlayerAngle) * step, e.r + 8);
        e.intent = { kind: 'step', tx: t.x, ty: t.y, angle: toPlayerAngle, len: step, width: 0 };
      } else if (e.kind === 'block') {
        const shouldMove = (this.turns + e.turnParity) % 2 === 0;
        if (shouldMove) {
          const step = Math.min(34, Math.max(0, d - (e.r + PLAYER_R - 4)));
          const t = clampToArena(e.x + Math.cos(toPlayerAngle) * step, e.y + Math.sin(toPlayerAngle) * step, e.r + 8);
          e.intent = { kind: 'step', tx: t.x, ty: t.y, angle: toPlayerAngle, len: step, width: 0 };
        } else {
          e.intent = { kind: 'rest', tx: e.x, ty: e.y, angle: toPlayerAngle, len: 0, width: 0 };
        }
      } else if (e.kind === 'dart') {
        if (e.dartCharging) {
          const tx = e.x + Math.cos(e.lockedAngle) * DART_CHARGE_LEN;
          const ty = e.y + Math.sin(e.lockedAngle) * DART_CHARGE_LEN;
          const cl = clampToArena(tx, ty, e.r + 8);
          e.intent = { kind: 'charge', tx: cl.x, ty: cl.y, angle: e.lockedAngle, len: DART_CHARGE_LEN, width: 22 };
        } else {
          e.lockedAngle = toPlayerAngle;
          const cl = clampToArena(
            e.x + Math.cos(toPlayerAngle) * DART_CHARGE_LEN,
            e.y + Math.sin(toPlayerAngle) * DART_CHARGE_LEN,
            e.r + 8
          );
          e.intent = { kind: 'charge_aim', tx: cl.x, ty: cl.y, angle: toPlayerAngle, len: DART_CHARGE_LEN, width: 14 };
        }
      } else if (e.kind === 'boss') {
        if (e.bossNextSlam || aliveCount >= 4) {
          e.lockedAngle = toPlayerAngle;
          const cl = clampToArena(
            e.x + Math.cos(toPlayerAngle) * BOSS_SLAM_LEN,
            e.y + Math.sin(toPlayerAngle) * BOSS_SLAM_LEN,
            e.r + 8
          );
          e.intent = {
            kind: 'slam',
            tx: cl.x,
            ty: cl.y,
            angle: toPlayerAngle,
            len: BOSS_SLAM_LEN,
            width: BOSS_SLAM_WIDTH,
          };
        } else {
          e.intent = { kind: 'spawn', tx: e.x, ty: e.y, angle: toPlayerAngle, len: 0, width: 0 };
        }
      }
    }
  }

  private damageEnemy(
    e: LoopEnemy,
    dmg: number,
    source: string,
    events: LoopEvent[],
    chainDepth = 0
  ): boolean {
    if (!e.alive || dmg <= 0) return false;
    e.hp = Math.max(0, e.hp - dmg);
    e.hitFlash = 1;
    const popped = e.hp <= 0;
    events.push({ type: 'enemy_hit', enemyId: e.id, x: e.x, y: e.y, dmg, source, popped });

    if (popped) {
      e.alive = false;
      this.defeatedCount++;

      // Splitter splits into 2 mini-orbs on pop
      if (e.kind === 'splitter') {
        const ang = this.rng.range(0, Math.PI * 2);
        for (let k = 0; k < 2; k++) {
          const a = ang + k * Math.PI;
          const spawnPos = clampToArena(e.x + Math.cos(a) * 20, e.y + Math.sin(a) * 20, 18);
          const mini = makeEnemy(this.nextId++, 'mini_orb', spawnPos.x, spawnPos.y, this.rng);
          this.enemies.push(mini);
          events.push({ type: 'enemy_spawn', enemyId: mini.id, x: mini.x, y: mini.y, kind: 'mini_orb' });
        }
      }

      // Chain Fuse: popped foe zaps nearest outside living shape within 160px
      if (this.has('chain_fuse') && chainDepth < 3 && source !== 'chain') {
        let nearest: LoopEnemy | null = null;
        let bestD = CHAIN_FUSE_R;
        for (const other of this.enemies) {
          if (!other.alive || other.id === e.id) continue;
          const dd = dist(e.x, e.y, other.x, other.y);
          if (dd <= bestD) {
            bestD = dd;
            nearest = other;
          }
        }
        if (nearest) {
          events.push({ type: 'arc', from: { x: e.x, y: e.y }, to: { x: nearest.x, y: nearest.y }, color: 'gold' });
          events.push({ type: 'label', x: nearest.x, y: nearest.y - 18, text: 'ZAP!', color: '#D98E2B' });
          this.damageEnemy(nearest, 1, 'chain', events, chainDepth + 1);
        }
      }
    }
    return popped;
  }

  private collectPip(pip: GoldPip, events: LoopEvent[]): void {
    if (!pip.alive) return;
    pip.alive = false;
    events.push({ type: 'pip_collect', x: pip.x, y: pip.y, splashR: GOLD_PIP_SPLASH_R });
    events.push({ type: 'shockwave', x: pip.x, y: pip.y, r: GOLD_PIP_SPLASH_R, color: 'gold' });
    events.push({ type: 'label', x: pip.x, y: pip.y - 16, text: 'PIP!', color: '#D98E2B' });
    for (const e of this.enemies.slice()) {
      if (!e.alive) continue;
      if (dist(pip.x, pip.y, e.x, e.y) <= GOLD_PIP_SPLASH_R + e.r * 0.5) {
        this.damageEnemy(e, 1, 'pip', events);
      }
    }
  }

  private checkRoomClear(events: LoopEvent[]): boolean {
    if (this.livingEnemies().length > 0) return false;
    const clearedRoom = this.roomIndex + 1;
    events.push({ type: 'room_clear', room: clearedRoom });

    if (clearedRoom >= TOTAL_ROOMS) {
      this.phase = 'won';
      events.push({ type: 'run_end', won: true });
      return true;
    }

    // Heal +1 heart after Room 3
    if (this.roomIndex === 2 && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + 1);
      events.push({ type: 'player_heal', x: this.player.x, y: this.player.y, hp: this.hp });
      events.push({ type: 'label', x: this.player.x, y: this.player.y - 26, text: '+1 HP', color: '#1E8A70' });
    }

    const pool = LOOP_UPGRADES.filter((u) => !this.upgrades.includes(u.id));
    const shuffled = this.rng.shuffle(pool.length > 0 ? pool : LOOP_UPGRADES);
    this.offeredChoices = shuffled.slice(0, Math.min(3, shuffled.length));
    this.phase = 'offer';
    events.push({ type: 'offer_upgrades', choices: this.offeredChoices });
    return true;
  }

  private separateEnemies(): void {
    const alive = this.livingEnemies();
    for (let i = 0; i < alive.length; i++) {
      for (let j = i + 1; j < alive.length; j++) {
        const a = alive[i];
        const b = alive[j];
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const minD = a.r + b.r + 3;
        if (d < minD) {
          const nx = d > 0.01 ? dx / d : 1;
          const ny = d > 0.01 ? dy / d : 0;
          const push = (minD - d) * 0.5;
          const pa = clampToArena(a.x - nx * push, a.y - ny * push, a.r + 8);
          const pb = clampToArena(b.x + nx * push, b.y + ny * push, b.r + 8);
          a.x = pa.x;
          a.y = pa.y;
          b.x = pb.x;
          b.y = pb.y;
        }
      }
    }
  }

  submitStroke(rawPts: readonly Vec2[]): StrokeResult {
    const events: LoopEvent[] = [];
    if (this.phase !== 'play') {
      return { consumedTurn: false, loopClosed: false, caughtCount: 0, events };
    }

    const ribbon = computeRibbonBudget(rawPts, this.has('long_ribbon'), this.pips);
    const pts = ribbon.points;
    const totalLen = polylineLength(pts);
    if (pts.length < 2 || totalLen < MIN_STROKE_LEN) {
      events.push({ type: 'stroke_cancel' });
      return { consumedTurn: false, loopClosed: false, caughtCount: 0, events };
    }

    const loopPoly = extractClosedLoop(pts);

    // Track Cut Through hits (once per enemy per stroke)
    let cutHits = 0;
    const cutIds = new Set<number>();
    if (this.has('cut_through')) {
      for (const e of this.enemies.slice()) {
        if (!e.alive) continue;
        let hit = false;
        for (let i = 1; i < pts.length; i++) {
          if (pointToSegmentDist(e.x, e.y, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y) <= e.r + 6) {
            hit = true;
            break;
          }
        }
        if (hit) {
          cutIds.add(e.id);
          cutHits++;
          events.push({ type: 'cut_slice', enemyId: e.id, x: e.x, y: e.y });
          this.damageEnemy(e, 1, 'cut', events);
        }
      }
      if (cutHits > 0) {
        events.push({
          type: 'label',
          x: pts[Math.floor(pts.length / 2)].x,
          y: pts[Math.floor(pts.length / 2)].y - 16,
          text: 'SLICE!',
          color: '#DE5B46',
        });
      }
    }

    let consumedTurn = false;
    let caughtCount = 0;
    let nextEcho: Vec2[] | null = null;
    const oldPendingEcho = this.pendingEcho;
    this.pendingEcho = null;

    if (loopPoly) {
      consumedTurn = true;
      const centroid = polyCentroid(loopPoly);
      const caught = this.enemies.filter((e) => e.alive && pointInPoly(e.x, e.y, loopPoly));
      caughtCount = caught.length;
      const isMulti = caughtCount >= 2;

      events.push({
        type: 'loop_snap',
        poly: loopPoly,
        centroid,
        caughtCount,
        isMulti,
      });

      // Collect any gold pips inside loop
      for (const pip of this.pips.slice()) {
        if (pip.alive && pointInPoly(pip.x, pip.y, loopPoly)) {
          this.collectPip(pip, events);
        }
      }

      // Bubble shield if looping self
      if (this.has('bubble_shield') && pointInPoly(this.player.x, this.player.y, loopPoly)) {
        if (!this.playerShield) {
          this.playerShield = true;
          events.push({ type: 'shield_gain', x: this.player.x, y: this.player.y });
          events.push({ type: 'label', x: this.player.x, y: this.player.y - 26, text: 'SHIELD!', color: '#1E8A70' });
        }
      }

      // Ink fence persists for 1 enemy turn
      if (this.has('ink_fence')) {
        this.fences.push({ id: this.nextId++, poly: loopPoly.map((p) => ({ ...p })), turnsLeft: 1 });
        if (this.fences.length > 2) this.fences.shift();
      }

      // Vortex core leaves a pulling well at centroid
      if (this.has('vortex_core')) {
        this.wells.push({ id: this.nextId++, x: centroid.x, y: centroid.y, r: VORTEX_WELL_R, turnsLeft: 1 });
        if (this.wells.length > 2) this.wells.shift();
      }

      // Echo ring saves a 0.85x copy for next turn
      if (this.has('echo_ring')) {
        nextEcho = scalePolygon(loopPoly, 0.85);
      }

      if (caughtCount >= 1) {
        const baseDmg = isMulti ? 2 : 1;
        if (isMulti) {
          events.push({ type: 'label', x: centroid.x, y: centroid.y - 24, text: 'MULTI!', color: '#DE5B46' });
        }

        const caughtIds = new Set(caught.map((e) => e.id));
        const caughtOrigins = caught.map((e) => ({ id: e.id, x: e.x, y: e.y }));

        // Magnet loop pulls outside foes inward on close
        if (this.has('magnet_loop')) {
          for (const e of this.enemies) {
            if (!e.alive || caughtIds.has(e.id)) continue;
            const d = dist(e.x, e.y, centroid.x, centroid.y);
            if (d <= MAGNET_LOOP_R && d > 1) {
              const pull = Math.min(38, d - 16);
              const np = clampToArena(
                e.x + ((centroid.x - e.x) / d) * pull,
                e.y + ((centroid.y - e.y) / d) * pull,
                e.r + 8
              );
              events.push({ type: 'enemy_move', enemyId: e.id, from: { x: e.x, y: e.y }, to: np, kind: 'step' });
              e.x = np.x;
              e.y = np.y;
            }
          }
        }

        // Apply base loop damage
        for (const e of caught) {
          if (!e.alive) continue;
          this.damageEnemy(e, baseDmg, 'loop', events);
        }

        // Shrink crush: pull survivors toward centroid; if 2+ caught, extra crush pop!
        if (this.has('shrink_crush')) {
          let crushedAny = false;
          for (const e of caught) {
            if (!e.alive) continue;
            const d = dist(e.x, e.y, centroid.x, centroid.y);
            if (d > 2) {
              const pull = Math.min(34, d * 0.65);
              const np = clampToArena(
                e.x + ((centroid.x - e.x) / d) * pull,
                e.y + ((centroid.y - e.y) / d) * pull,
                e.r + 8
              );
              e.x = np.x;
              e.y = np.y;
            }
            if (isMulti) {
              crushedAny = true;
              this.damageEnemy(e, 1, 'crush', events);
            }
          }
          if (crushedAny) {
            events.push({ type: 'label', x: centroid.x, y: centroid.y - 6, text: 'CRUSH!', color: '#895B87' });
          }
        }

        // Double knot: 2+ caught sends outer shockwave (r = 95) dealing 1 dmg + pushback
        if (this.has('double_knot') && isMulti) {
          events.push({ type: 'shockwave', x: centroid.x, y: centroid.y, r: DOUBLE_KNOT_R, color: 'coral' });
          for (const e of this.enemies.slice()) {
            if (!e.alive || caughtIds.has(e.id)) continue;
            const d = dist(e.x, e.y, centroid.x, centroid.y);
            if (d <= DOUBLE_KNOT_R) {
              const nx = d > 0.1 ? (e.x - centroid.x) / d : 1;
              const ny = d > 0.1 ? (e.y - centroid.y) / d : 0;
              const np = clampToArena(e.x + nx * 28, e.y + ny * 28, e.r + 8);
              e.x = np.x;
              e.y = np.y;
              this.damageEnemy(e, 1, 'wave', events);
            }
          }
        }

        // Split sparks: each caught enemy fires 2 spark checks at nearest outside foes within 120px
        if (this.has('split_sparks')) {
          for (const origin of caughtOrigins) {
            const candidates = this.enemies
              .filter((other) => other.alive && !caughtIds.has(other.id))
              .map((other) => ({ enemy: other, d: dist(origin.x, origin.y, other.x, other.y) }))
              .filter((item) => item.d <= SPLIT_SPARK_R)
              .sort((a, b) => a.d - b.d)
              .slice(0, 2);
            for (const c of candidates) {
              if (!c.enemy.alive) continue;
              events.push({
                type: 'arc',
                from: { x: origin.x, y: origin.y },
                to: { x: c.enemy.x, y: c.enemy.y },
                color: 'ochre',
              });
              this.damageEnemy(c.enemy, 1, 'spark', events);
            }
          }
        }
      } else {
        // Open-space loop: tactile chill hop to centroid!
        const from = { x: this.player.x, y: this.player.y };
        const to = clampToArena(centroid.x, centroid.y, PLAYER_R + 10);
        this.player.x = to.x;
        this.player.y = to.y;
        events.push({ type: 'player_hop', from, to });
        events.push({ type: 'label', x: to.x, y: to.y - 24, text: 'HOP!', color: '#1E8A70' });

        // Magnet loop still gently pulls nearby foes inward when closing any loop
        if (this.has('magnet_loop')) {
          for (const e of this.enemies) {
            if (!e.alive) continue;
            const d = dist(e.x, e.y, centroid.x, centroid.y);
            if (d <= MAGNET_LOOP_R && d > 1) {
              const pull = Math.min(38, d - 16);
              const np = clampToArena(
                e.x + ((centroid.x - e.x) / d) * pull,
                e.y + ((centroid.y - e.y) / d) * pull,
                e.r + 8
              );
              e.x = np.x;
              e.y = np.y;
            }
          }
        }
      }
    } else if (this.has('rubber_band') && totalLen >= RUBBER_BAND_MIN_LEN) {
      // Rubber Band: open stroke snaps straight between start and end and bumps foes!
      consumedTurn = true;
      const start = pts[0];
      const end = pts[pts.length - 1];
      const dx = end.x - start.x;
      const dy = end.y - start.y;
      const segLen = Math.hypot(dx, dy) || 1;
      const nx = -dy / segLen;
      const ny = dx / segLen;
      let hitCount = 0;

      for (const e of this.enemies.slice()) {
        if (!e.alive) continue;
        if (pointToSegmentDist(e.x, e.y, start.x, start.y, end.x, end.y) <= e.r + 10) {
          hitCount++;
          const side = (e.x - start.x) * nx + (e.y - start.y) * ny >= 0 ? 1 : -1;
          const np = clampToArena(e.x + nx * side * 26, e.y + ny * side * 26, e.r + 8);
          e.x = np.x;
          e.y = np.y;
          this.damageEnemy(e, 1, 'rubber', events);
        }
      }

      events.push({ type: 'rubber_snap', from: start, to: end, hitCount });
      if (hitCount > 0) {
        events.push({
          type: 'label',
          x: (start.x + end.x) / 2,
          y: (start.y + end.y) / 2 - 14,
          text: 'SNAP!',
          color: '#DE5B46',
        });
      }
    } else if (cutHits > 0) {
      consumedTurn = true;
    }

    if (!consumedTurn) {
      // Restore previous echo so canceling a tiny stroke doesn't eat it
      this.pendingEcho = oldPendingEcho;
      events.push({ type: 'stroke_cancel' });
      return { consumedTurn: false, loopClosed: false, caughtCount: 0, events };
    }

    // Resolve lingering Echo Ring from previous turn AFTER player's new stroke resolves
    if (oldPendingEcho && this.livingEnemies().length > 0) {
      const echoCenter = polyCentroid(oldPendingEcho);
      const echoCaught = this.enemies.filter((e) => e.alive && pointInPoly(e.x, e.y, oldPendingEcho));
      events.push({
        type: 'echo_snap',
        poly: oldPendingEcho,
        centroid: echoCenter,
        caughtCount: echoCaught.length,
      });
      if (echoCaught.length > 0) {
        events.push({ type: 'label', x: echoCenter.x, y: echoCenter.y - 22, text: 'ECHO!', color: '#1E8A70' });
        for (const e of echoCaught) {
          if (e.alive) this.damageEnemy(e, 1, 'echo', events);
        }
      }
    }

    this.pendingEcho = nextEcho;
    this.turns++;

    // Keep room tidy after player action
    this.separateEnemies();

    if (this.checkRoomClear(events)) {
      return { consumedTurn: true, loopClosed: !!loopPoly, caughtCount, events };
    }

    // Enemy turn
    this.resolveEnemyTurn(events);

    return { consumedTurn: true, loopClosed: !!loopPoly, caughtCount, events };
  }

  private applyFenceCrossings(
    e: LoopEnemy,
    oldPos: Vec2,
    newPos: Vec2,
    zappedSet: Set<string>,
    events: LoopEvent[]
  ): void {
    for (const fence of this.fences) {
      if (!e.alive) break;
      const key = `${fence.id}:${e.id}`;
      if (zappedSet.has(key)) continue;
      if (segmentCrossesPolyBoundary(oldPos, newPos, fence.poly)) {
        zappedSet.add(key);
        events.push({ type: 'fence_zap', x: e.x, y: e.y, enemyId: e.id });
        events.push({ type: 'label', x: e.x, y: e.y - 16, text: 'TRAP!', color: '#D98E2B' });
        this.damageEnemy(e, 1, 'fence', events);
      }
    }
  }

  private resolveEnemyTurn(events: LoopEvent[]): void {
    const zappedSet = new Set<string>();
    let hurtThisTurn = false;

    // 1. Vortex core pulls nearby foes 36px inward before their step
    for (const well of this.wells) {
      for (const e of this.enemies.slice()) {
        if (!e.alive) continue;
        const d = dist(e.x, e.y, well.x, well.y);
        if (d <= well.r && d > 1) {
          const oldPos = { x: e.x, y: e.y };
          const pull = Math.min(36, d - 12);
          const np = clampToArena(
            e.x + ((well.x - e.x) / d) * pull,
            e.y + ((well.y - e.y) / d) * pull,
            e.r + 8
          );
          e.x = np.x;
          e.y = np.y;
          events.push({ type: 'enemy_move', enemyId: e.id, from: oldPos, to: np, kind: 'step' });
          this.applyFenceCrossings(e, oldPos, np, zappedSet, events);
        }
      }
      well.turnsLeft--;
    }
    this.wells = this.wells.filter((w) => w.turnsLeft > 0);

    // 2. Each living enemy executes its telegraphed intent
    const actorIds = this.livingEnemies().map((e) => e.id);
    for (const id of actorIds) {
      const e = this.enemies.find((en) => en.id === id);
      if (!e || !e.alive) continue;

      const intent = e.intent;
      const oldPos = { x: e.x, y: e.y };

      if (intent.kind === 'step') {
        const np = clampToArena(intent.tx, intent.ty, e.r + 8);
        e.x = np.x;
        e.y = np.y;
        events.push({ type: 'enemy_move', enemyId: e.id, from: oldPos, to: np, kind: 'step' });
        this.applyFenceCrossings(e, oldPos, np, zappedSet, events);
        if (e.alive && !hurtThisTurn && dist(e.x, e.y, this.player.x, this.player.y) <= e.r + PLAYER_R + 4) {
          hurtThisTurn = true;
          this.hitPlayer(events);
        }
      } else if (intent.kind === 'charge') {
        const np = clampToArena(intent.tx, intent.ty, e.r + 8);
        e.x = np.x;
        e.y = np.y;
        e.dartCharging = false;
        events.push({ type: 'enemy_move', enemyId: e.id, from: oldPos, to: np, kind: 'charge' });
        this.applyFenceCrossings(e, oldPos, np, zappedSet, events);
        if (
          e.alive &&
          !hurtThisTurn &&
          pointToSegmentDist(this.player.x, this.player.y, oldPos.x, oldPos.y, np.x, np.y) <= e.r + PLAYER_R
        ) {
          hurtThisTurn = true;
          this.hitPlayer(events);
        }
      } else if (intent.kind === 'charge_aim') {
        e.dartCharging = true;
      } else if (intent.kind === 'slam') {
        const endX = oldPos.x + Math.cos(intent.angle) * intent.len;
        const endY = oldPos.y + Math.sin(intent.angle) * intent.len;
        const lunge = clampToArena(oldPos.x + Math.cos(intent.angle) * 20, oldPos.y + Math.sin(intent.angle) * 20, e.r + 8);
        e.x = lunge.x;
        e.y = lunge.y;
        e.bossNextSlam = false;
        events.push({ type: 'enemy_move', enemyId: e.id, from: oldPos, to: lunge, kind: 'slam' });
        events.push({ type: 'shockwave', x: lunge.x, y: lunge.y, r: 58, color: 'plum' });
        if (
          !hurtThisTurn &&
          pointToSegmentDist(this.player.x, this.player.y, oldPos.x, oldPos.y, endX, endY) <=
            intent.width * 0.5 + PLAYER_R - 2
        ) {
          hurtThisTurn = true;
          this.hitPlayer(events);
        }
      } else if (intent.kind === 'spawn') {
        e.bossNextSlam = true;
        const canSpawn = Math.max(0, 4 - this.livingEnemies().length);
        const spawnCount = Math.min(2, canSpawn);
        for (let k = 0; k < spawnCount; k++) {
          const a = this.rng.range(0, Math.PI * 2);
          const pos = clampToArena(e.x + Math.cos(a) * 52, e.y + Math.sin(a) * 52, 22);
          const mini = makeEnemy(this.nextId++, 'mini_orb', pos.x, pos.y, this.rng);
          this.enemies.push(mini);
          events.push({ type: 'enemy_spawn', enemyId: mini.id, x: mini.x, y: mini.y, kind: 'mini_orb' });
        }
      }
    }

    // Expire fences
    for (const f of this.fences) {
      f.turnsLeft--;
    }
    this.fences = this.fences.filter((f) => f.turnsLeft > 0);

    this.separateEnemies();

    if (this.hp <= 0) {
      this.hp = 0;
      this.phase = 'lost';
      events.push({ type: 'run_end', won: false });
      return;
    }

    if (this.checkRoomClear(events)) {
      return;
    }

    this.recomputeIntents();
  }

  private hitPlayer(events: LoopEvent[]): void {
    if (this.playerShield) {
      this.playerShield = false;
      events.push({ type: 'shield_block', x: this.player.x, y: this.player.y });
      events.push({ type: 'label', x: this.player.x, y: this.player.y - 26, text: 'BLOCKED!', color: '#1E8A70' });
      return;
    }
    this.hp = Math.max(0, this.hp - 1);
    events.push({ type: 'player_hurt', x: this.player.x, y: this.player.y, hp: this.hp });
  }
}
