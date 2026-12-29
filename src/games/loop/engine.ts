import { clamp, dist, lerp } from '../../core/juice';
import { createRNG, normalizeSeedCode, type PRNG } from '../../core/prng';
import { WORLD_H, WORLD_W, type RouteOption, type UpgradeDef, type UpgradeOffer } from '../../core/types';
import {
  LOOP_UPGRADES,
  pickLoopRoutes,
  rollLoopDraft,
} from './upgrades';

export { WORLD_W, WORLD_H };

export const ARENA = { x: 18, y: 24, w: 354, h: 512 } as const;
export const TOTAL_STAGES = 6;
export const PLAYER_MAX_HP = 5;
export const PLAYER_R = 14;

export const BASE_RIBBON = 460;
export const LONG_RIBBON = 680;
export const GOLD_PIP_REFUND = 120;
export const GOLD_PIP_LONG_REFUND = 180;
export const GOLD_PIP_R = 12;
export const GOLD_PIP_SPLASH_R = 88;
export const CHIME_PEG_R = 11;
export const CHIME_PEG_REFUND = 80;

export const MIN_STROKE_LEN = 40;
export const AUTO_CLOSE_LEN = 65;
export const AUTO_CLOSE_DIST = 76;
export const AUTO_CLOSE_ANGLE = 3.84; // ~220 degrees
export const RUBBER_BAND_MIN_LEN = 48;
export const CANCEL_START_DIST = 18;

export const DART_CHARGE_LEN = 112;
export const BOSS_SLAM_LEN = 225;
export const BOSS_SLAM_WIDTH = 54;
export const DOUBLE_KNOT_R = 96;
export const MAGNET_LOOP_R = 118;
export const CHAIN_FUSE_R = 165;
export const SPLIT_SPARK_R = 124;
export const VORTEX_WELL_R = 142;
export const ECHO_WELL_R = 135;
export const TETHER_LINK_R = 145;
export const RIM_MARGIN = 18;
export const RIM_REFUND = 90;
export const INK_BLOT_R = 54;
export const INK_BLOT_TURNS = 2;
export const MAX_CHAIN_HOPS = 3;

export interface Vec2 {
  x: number;
  y: number;
}

export type EnemyKind = 'orb' | 'mini_orb' | 'block' | 'dart' | 'splitter' | 'boss';

export type IntentKind = 'step' | 'rest' | 'charge_aim' | 'charge' | 'slam' | 'spawn';

export interface EnemyIntent {
  kind: IntentKind;
  /** Relative planned displacement from current enemy position */
  dx: number;
  dy: number;
  /** World-space destination, kept strictly synchronized with position + displacement */
  tx: number;
  ty: number;
  angle: number;
  len: number;
  width: number;
  blockedByPillar?: boolean;
  slowedByBlot?: boolean;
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

export interface StonePillar {
  id: number;
  x: number;
  y: number;
  r: number;
}

export interface ChimePeg {
  id: number;
  x: number;
  y: number;
  r: number;
  hitTurn: number;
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

export interface InkBlot {
  id: number;
  x: number;
  y: number;
  r: number;
  turnsLeft: number;
}

export interface TetherLink {
  id: number;
  aId: number;
  bId: number;
  turnsLeft: number;
}

export type LoopPhase = 'play' | 'offer' | 'route' | 'won' | 'lost';

export type LoopEvent =
  | { type: 'stroke_cancel' }
  | {
      type: 'loop_snap';
      poly: Vec2[];
      lobes: Vec2[][];
      centroid: Vec2;
      caughtCount: number;
      isMulti: boolean;
      isFigureEight: boolean;
      rimBonus: boolean;
    }
  | { type: 'echo_snap'; poly: Vec2[]; centroid: Vec2; caughtCount: number }
  | { type: 'rubber_snap'; from: Vec2; to: Vec2; hitCount: number }
  | { type: 'cut_slice'; enemyId: number; x: number; y: number }
  | { type: 'slipstream_hit'; enemyId: number; x: number; y: number }
  | {
      type: 'enemy_hit';
      enemyId: number;
      x: number;
      y: number;
      dmg: number;
      source: string;
      popped: boolean;
    }
  | { type: 'enemy_move'; enemyId: number; from: Vec2; to: Vec2; kind: IntentKind }
  | { type: 'enemy_spawn'; enemyId: number; x: number; y: number; kind: EnemyKind }
  | { type: 'shockwave'; x: number; y: number; r: number; color: 'terra' | 'gold' | 'plum' | 'cobalt' }
  | { type: 'arc'; from: Vec2; to: Vec2; color: 'gold' | 'ochre' | 'cobalt' }
  | { type: 'fence_zap'; x: number; y: number; enemyId: number }
  | { type: 'pillar_block'; x: number; y: number; enemyId: number }
  | { type: 'chime_hit'; x: number; y: number; pegId: number }
  | { type: 'pip_collect'; x: number; y: number; splashR: number }
  | { type: 'pip_spawn'; x: number; y: number; pipId: number }
  | { type: 'blot_spawn'; x: number; y: number; r: number }
  | { type: 'tether_create'; aId: number; bId: number }
  | { type: 'player_hop'; from: Vec2; to: Vec2; isSnapBack?: boolean }
  | { type: 'player_hurt'; x: number; y: number; hp: number }
  | { type: 'player_heal'; x: number; y: number; hp: number }
  | { type: 'shield_gain'; x: number; y: number }
  | { type: 'shield_block'; x: number; y: number }
  | { type: 'label'; x: number; y: number; text: string; color: string }
  | { type: 'room_clear'; stage: number }
  | { type: 'offer_upgrades'; choices: UpgradeOffer[] }
  | { type: 'offer_routes'; routes: RouteOption[] }
  | { type: 'run_end'; won: boolean };

export interface StrokeResult {
  consumedTurn: boolean;
  loopClosed: boolean;
  caughtCount: number;
  isFigureEight: boolean;
  events: LoopEvent[];
  enemyTurnPending: boolean;
}

export interface RibbonClampResult {
  points: Vec2[];
  used: number;
  budget: number;
  touchedPipIds: number[];
  touchedPegIds: number[];
  touchedRim: boolean;
  exhausted: boolean;
}

export interface StrokePreview {
  points: Vec2[];
  used: number;
  budget: number;
  exhausted: boolean;
  poly: Vec2[] | null;
  lobes: Vec2[][];
  isFigureEight: boolean;
  caughtIds: number[];
  slicedIds: number[];
  predictedKoIds: number[];
  isHop: boolean;
  hopTo: Vec2 | null;
  isShield: boolean;
  isSnapBack: boolean;
  inkUsed: number;
  grazedPips: number[];
  grazedPegs: number[];
  touchedRim: boolean;
  canceledCut: boolean;
  hasPipInside: boolean;
  doubleKnotRadius: number | null;
  doubleKnotCenter: Vec2 | null;
  fenceWarnings: number[];
}

export interface RoomBlueprint {
  playerStart: Vec2;
  enemies: LoopEnemy[];
  pips: GoldPip[];
  pillars: StonePillar[];
  pegs: ChimePeg[];
  routeId: string;
  nextId: number;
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

function segmentCircleHitT(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  r: number
): number | null {
  const dx = bx - ax;
  const dy = by - ay;
  const fx = ax - cx;
  const fy = ay - cy;
  const a = dx * dx + dy * dy;
  if (a < 1e-9) return null;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  const disc = b * b - 4 * a * c;
  if (disc < 0) return null;
  const s = Math.sqrt(disc);
  const t1 = (-b - s) / (2 * a);
  const t2 = (-b + s) / (2 * a);
  if (t1 >= 0 && t1 <= 1) return t1;
  if (t2 >= 0 && t2 <= 1 && c <= 0) return 0;
  return null;
}

export function clipSegmentByPillars(
  start: Vec2,
  end: Vec2,
  radius: number,
  pillars: readonly StonePillar[]
): { end: Vec2; blocked: boolean; hitPoint?: Vec2 } {
  let bestT = 1;
  let blocked = false;
  let hitPoint: Vec2 | undefined;
  for (const p of pillars) {
    const t = segmentCircleHitT(start.x, start.y, end.x, end.y, p.x, p.y, p.r + radius);
    if (t !== null && t < bestT) {
      bestT = t;
      blocked = true;
      hitPoint = { x: p.x, y: p.y };
    }
  }
  if (!blocked) return { end, blocked: false };
  const safeT = Math.max(0, bestT - 0.01);
  return {
    end: {
      x: lerp(start.x, end.x, safeT),
      y: lerp(start.y, end.y, safeT),
    },
    blocked: true,
    hitPoint,
  };
}

function resolvePillarCollision(x: number, y: number, r: number, pillars: readonly StonePillar[]): Vec2 {
  let px = x;
  let py = y;
  for (let pass = 0; pass < 2; pass++) {
    for (const p of pillars) {
      const dx = px - p.x;
      const dy = py - p.y;
      const d = Math.hypot(dx, dy);
      const minD = p.r + r + 2;
      if (d < minD) {
        const nx = d > 0.01 ? dx / d : 0;
        const ny = d > 0.01 ? dy / d : 1;
        px = p.x + nx * minD;
        py = p.y + ny * minD;
      }
    }
  }
  return clampToArena(px, py, r + 8);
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

interface CrossingLoop {
  i: number;
  j: number;
  hit: Vec2;
  poly: Vec2[];
  area: number;
  centroid: Vec2;
}

function findSelfIntersectionLoops(rawPts: readonly Vec2[]): CrossingLoop[] {
  const n = rawPts.length;
  const found: CrossingLoop[] = [];
  for (let i = 0; i < n - 3; i++) {
    for (let j = i + 2; j < n - 1; j++) {
      const hit = segmentIntersectPoint(rawPts[i], rawPts[i + 1], rawPts[j], rawPts[j + 1]);
      if (!hit) continue;
      const sub = [hit, ...rawPts.slice(i + 1, j + 1)];
      const area = polyArea(sub);
      if (area >= 110 && sub.length >= 3) {
        found.push({ i, j, hit, poly: sub, area, centroid: polyCentroid(sub) });
      }
    }
  }
  return found;
}

export function extractFigureEightLobes(rawPts: readonly Vec2[]): {
  lobes: Vec2[][];
  isFigureEight: boolean;
} {
  if (rawPts.length < 3) return { lobes: [], isFigureEight: false };
  const totalLen = polylineLength(rawPts);
  if (totalLen < MIN_STROKE_LEN) return { lobes: [], isFigureEight: false };

  const crossings = findSelfIntersectionLoops(rawPts);
  if (crossings.length > 0) {
    // Pick the cleanest primary lobe
    crossings.sort((a, b) => b.area - a.area);
    const primary = crossings[0];

    // Check for a second distinct self-crossing lobe (true figure-8)
    for (let k = 1; k < crossings.length; k++) {
      const other = crossings[k];
      const overlaps = !(other.j <= primary.i + 1 || other.i >= primary.j - 1);
      const cDist = dist(primary.centroid.x, primary.centroid.y, other.centroid.x, other.centroid.y);
      if (!overlaps && cDist >= 24 && other.area >= 110) {
        return { lobes: [primary.poly, other.poly], isFigureEight: true };
      }
    }

    // Also accept a clean single-waist crossing whose remaining tail+head forms a second closed lobe
    const tail = rawPts.slice(primary.j + 1);
    const head = rawPts.slice(0, primary.i + 1);
    if (tail.length >= 2 && head.length >= 2) {
      const secondPoly = [primary.hit, ...tail, ...head];
      const secondArea = polyArea(secondPoly);
      const endDist = dist(
        rawPts[0].x,
        rawPts[0].y,
        rawPts[rawPts.length - 1].x,
        rawPts[rawPts.length - 1].y
      );
      if (secondArea >= 140 && endDist <= AUTO_CLOSE_DIST) {
        const c2 = polyCentroid(secondPoly);
        if (dist(primary.centroid.x, primary.centroid.y, c2.x, c2.y) >= 24) {
          return { lobes: [primary.poly, secondPoly], isFigureEight: true };
        }
      }
    } else if (tail.length >= 3) {
      const tailDist = dist(tail[tail.length - 1].x, tail[tail.length - 1].y, primary.hit.x, primary.hit.y);
      if (tailDist <= AUTO_CLOSE_DIST) {
        const secondPoly = [primary.hit, ...tail];
        const secondArea = polyArea(secondPoly);
        if (secondArea >= 140) {
          const c2 = polyCentroid(secondPoly);
          if (dist(primary.centroid.x, primary.centroid.y, c2.x, c2.y) >= 24) {
            return { lobes: [primary.poly, secondPoly], isFigureEight: true };
          }
        }
      }
    }

    return { lobes: [primary.poly], isFigureEight: false };
  }

  // Generous mobile auto-close fallback
  if (totalLen >= AUTO_CLOSE_LEN) {
    const n = rawPts.length;
    const endDist = dist(rawPts[0].x, rawPts[0].y, rawPts[n - 1].x, rawPts[n - 1].y);
    const turn = Math.abs(cumulativeSignedTurn(rawPts));
    if (endDist <= AUTO_CLOSE_DIST || turn >= AUTO_CLOSE_ANGLE) {
      const closed = rawPts.map((p) => ({ x: p.x, y: p.y }));
      const area = polyArea(closed);
      if (area >= 240 && area >= totalLen * 1.8) {
        return { lobes: [closed], isFigureEight: false };
      }
    }
  }

  return { lobes: [], isFigureEight: false };
}

export function extractClosedLoop(rawPts: readonly Vec2[]): Vec2[] | null {
  const { lobes } = extractFigureEightLobes(rawPts);
  return lobes.length > 0 ? lobes[0] : null;
}

export function computeRibbonBudget(
  rawPts: readonly Vec2[],
  hasLongRibbon: boolean,
  hasPinballRim: boolean,
  pips: readonly GoldPip[],
  pegs: readonly ChimePeg[] = []
): RibbonClampResult {
  let budget = hasLongRibbon ? LONG_RIBBON : BASE_RIBBON;
  const touchedPipIds: number[] = [];
  const touchedPegIds: number[] = [];
  let touchedRim = false;
  let exhausted = false;

  if (rawPts.length === 0) {
    return { points: [], used: 0, budget, touchedPipIds, touchedPegIds, touchedRim, exhausted };
  }

  const out: Vec2[] = [{ x: rawPts[0].x, y: rawPts[0].y }];
  let used = 0;

  const checkRim = (pt: Vec2) => {
    if (!hasPinballRim || touchedRim) return;
    if (
      pt.x <= ARENA.x + RIM_MARGIN ||
      pt.x >= ARENA.x + ARENA.w - RIM_MARGIN ||
      pt.y <= ARENA.y + RIM_MARGIN ||
      pt.y >= ARENA.y + ARENA.h - RIM_MARGIN
    ) {
      touchedRim = true;
      budget += RIM_REFUND;
    }
  };

  checkRim(rawPts[0]);

  for (let i = 1; i < rawPts.length; i++) {
    const prev = out[out.length - 1];
    const curr = rawPts[i];
    const seg = Math.hypot(curr.x - prev.x, curr.y - prev.y);
    if (seg < 0.001) continue;

    // Gold Pip ink refund
    for (const pip of pips) {
      if (!pip.alive || touchedPipIds.includes(pip.id)) continue;
      if (pointToSegmentDist(pip.x, pip.y, prev.x, prev.y, curr.x, curr.y) <= pip.r + 14) {
        touchedPipIds.push(pip.id);
        budget += hasLongRibbon ? GOLD_PIP_LONG_REFUND : GOLD_PIP_REFUND;
      }
    }

    // Chime Peg ink refund
    for (const peg of pegs) {
      if (touchedPegIds.includes(peg.id)) continue;
      if (pointToSegmentDist(peg.x, peg.y, prev.x, prev.y, curr.x, curr.y) <= peg.r + 12) {
        touchedPegIds.push(peg.id);
        budget += CHIME_PEG_REFUND;
      }
    }

    checkRim(curr);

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
      exhausted = true;
      break;
    }
  }

  return { points: out, used, budget, touchedPipIds, touchedPegIds, touchedRim, exhausted };
}

function makeEnemy(id: number, kind: EnemyKind, x: number, y: number, rng: PRNG, hpScale = 0): LoopEnemy {
  const pos = clampToArena(x, y, kind === 'boss' ? 40 : 28);
  const spec =
    kind === 'boss'
      ? { r: 30, hp: 14 + hpScale * 4 }
      : kind === 'block'
        ? { r: 18, hp: 3 + (hpScale >= 2 ? 1 : 0) }
        : kind === 'splitter'
          ? { r: 17, hp: 2 + (hpScale >= 2 ? 1 : 0) }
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
    intent: { kind: 'step', dx: 0, dy: 0, tx: pos.x, ty: pos.y, angle: Math.PI / 2, len: 0, width: 0 },
    hitFlash: 0,
  };
}

export function generateLoopRoom(stageIndex: number, routeId: string, rng: PRNG): RoomBlueprint {
  let nextId = 1;
  const cx = ARENA.x + ARENA.w / 2;
  const cy = ARENA.y + ARENA.h / 2;
  const playerStart: Vec2 = { x: cx, y: ARENA.y + ARENA.h - 112 };
  const enemies: LoopEnemy[] = [];
  const pips: GoldPip[] = [];
  const pillars: StonePillar[] = [];
  const pegs: ChimePeg[] = [];

  const isBossStage = (stageIndex + 1) % TOTAL_STAGES === 0;
  const encoreTier = Math.floor(stageIndex / TOTAL_STAGES);
  const localStage = stageIndex % TOTAL_STAGES;

  // Room archetype toys
  const effectiveRoute = isBossStage ? 'pillar_gallery' : stageIndex === 0 ? 'open_inkwell' : routeId;
  if (effectiveRoute === 'pillar_gallery') {
    if (isBossStage) {
      pillars.push({ id: nextId++, x: cx - 94, y: cy + 28, r: 22 });
      pillars.push({ id: nextId++, x: cx + 94, y: cy + 28, r: 22 });
    } else {
      pillars.push({ id: nextId++, x: cx - 82, y: cy - 16, r: 22 });
      pillars.push({ id: nextId++, x: cx + 82, y: cy + 16, r: 22 });
    }
  } else if (effectiveRoute === 'chime_circle') {
    const pegR = 88;
    const pegCount = 3;
    const baseAngle = rng.float(0, Math.PI * 2);
    for (let i = 0; i < pegCount; i++) {
      const a = baseAngle + (i * Math.PI * 2) / pegCount;
      pegs.push({
        id: nextId++,
        x: clamp(cx + Math.cos(a) * pegR, ARENA.x + 48, ARENA.x + ARENA.w - 48),
        y: clamp(cy - 18 + Math.sin(a) * pegR, ARENA.y + 84, ARENA.y + ARENA.h - 110),
        r: CHIME_PEG_R,
        hitTurn: -99,
      });
    }
  }

  const placeAway = (minDistPlayer: number, minDistEnemy: number, minY: number, maxY: number): Vec2 => {
    for (let attempt = 0; attempt < 48; attempt++) {
      const x = rng.range(ARENA.x + 44, ARENA.x + ARENA.w - 44);
      const y = rng.range(minY, maxY);
      if (dist(x, y, playerStart.x, playerStart.y) < minDistPlayer) continue;
      if (enemies.some((e) => dist(x, y, e.x, e.y) < minDistEnemy)) continue;
      if (pips.some((p) => dist(x, y, p.x, p.y) < 42)) continue;
      if (pillars.some((p) => dist(x, y, p.x, p.y) < p.r + 32)) continue;
      if (pegs.some((p) => dist(x, y, p.x, p.y) < p.r + 28)) continue;
      return { x, y };
    }
    return resolvePillarCollision(cx + rng.range(-80, 80), rng.range(minY, maxY), 24, pillars);
  };

  if (isBossStage) {
    const boss = makeEnemy(nextId++, 'boss', cx, ARENA.y + 178, rng, encoreTier);
    boss.bossNextSlam = true;
    enemies.push(boss);
    enemies.push(makeEnemy(nextId++, 'mini_orb', cx - 78, ARENA.y + 236, rng, encoreTier));
    enemies.push(makeEnemy(nextId++, 'mini_orb', cx + 78, ARENA.y + 236, rng, encoreTier));
    if (encoreTier >= 1) {
      const extra = placeAway(115, 52, ARENA.y + 120, ARENA.y + 290);
      enemies.push(makeEnemy(nextId++, 'dart', extra.x, extra.y, rng, encoreTier));
    }
  } else if (localStage === 0 && encoreTier === 0) {
    // Welcoming Stage 1: cozy orb cluster for instant multi-loop joy
    const clusterX = cx + rng.range(-30, 30);
    const clusterY = ARENA.y + 210;
    enemies.push(makeEnemy(nextId++, 'orb', clusterX - 28, clusterY - 12, rng));
    enemies.push(makeEnemy(nextId++, 'orb', clusterX + 28, clusterY + 14, rng));
    const third = placeAway(115, 56, ARENA.y + 128, ARENA.y + 300);
    enemies.push(makeEnemy(nextId++, 'orb', third.x, third.y, rng));
  } else if (effectiveRoute === 'twin_splitters') {
    const scx = cx + rng.range(-26, 26);
    const scy = ARENA.y + 210;
    enemies.push(makeEnemy(nextId++, 'splitter', scx - 32, scy, rng, encoreTier));
    enemies.push(makeEnemy(nextId++, 'splitter', scx + 32, scy + 10, rng, encoreTier));
    const extraCount = Math.min(4, 2 + Math.floor(localStage / 2) + encoreTier);
    for (let i = 0; i < extraCount; i++) {
      const k: EnemyKind = i === 0 && localStage >= 2 ? 'dart' : 'orb';
      const p = placeAway(100, 48, ARENA.y + 130, ARENA.y + 340);
      enemies.push(makeEnemy(nextId++, k, p.x, p.y, rng, encoreTier));
    }
  } else if (localStage === 1) {
    const pairX = cx + rng.range(-48, 48);
    const p1 = resolvePillarCollision(pairX - 26, ARENA.y + 230, 16, pillars);
    const p2 = resolvePillarCollision(pairX + 26, ARENA.y + 250, 16, pillars);
    enemies.push(makeEnemy(nextId++, 'orb', p1.x, p1.y, rng, encoreTier));
    enemies.push(makeEnemy(nextId++, 'orb', p2.x, p2.y, rng, encoreTier));
    const b1 = placeAway(105, 54, ARENA.y + 135, ARENA.y + 325);
    const o3 = placeAway(102, 50, ARENA.y + 135, ARENA.y + 325);
    enemies.push(makeEnemy(nextId++, 'block', b1.x, b1.y, rng, encoreTier));
    enemies.push(makeEnemy(nextId++, 'orb', o3.x, o3.y, rng, encoreTier));
  } else if (localStage === 2) {
    const d1 = placeAway(120, 52, ARENA.y + 128, ARENA.y + 295);
    enemies.push(makeEnemy(nextId++, 'dart', d1.x, d1.y, rng, encoreTier));
    const clusterX = cx + rng.range(-48, 48);
    const p1 = resolvePillarCollision(clusterX - 26, ARENA.y + 240, 16, pillars);
    const p2 = resolvePillarCollision(clusterX + 26, ARENA.y + 258, 16, pillars);
    enemies.push(makeEnemy(nextId++, 'orb', p1.x, p1.y, rng, encoreTier));
    enemies.push(makeEnemy(nextId++, 'orb', p2.x, p2.y, rng, encoreTier));
    const b1 = placeAway(102, 50, ARENA.y + 138, ARENA.y + 335);
    const o3 = placeAway(96, 48, ARENA.y + 148, ARENA.y + 340);
    enemies.push(makeEnemy(nextId++, 'block', b1.x, b1.y, rng, encoreTier));
    enemies.push(makeEnemy(nextId++, 'orb', o3.x, o3.y, rng, encoreTier));
  } else if (localStage === 3) {
    const s1 = placeAway(110, 50, ARENA.y + 132, ARENA.y + 320);
    const d1 = placeAway(120, 50, ARENA.y + 125, ARENA.y + 305);
    const b1 = placeAway(102, 48, ARENA.y + 140, ARENA.y + 330);
    enemies.push(makeEnemy(nextId++, 'splitter', s1.x, s1.y, rng, encoreTier));
    enemies.push(makeEnemy(nextId++, 'dart', d1.x, d1.y, rng, encoreTier));
    enemies.push(makeEnemy(nextId++, 'block', b1.x, b1.y, rng, encoreTier));
    for (let i = 0; i < 3; i++) {
      const o = placeAway(96, 48, ARENA.y + 146, ARENA.y + 340);
      enemies.push(makeEnemy(nextId++, 'orb', o.x, o.y, rng, encoreTier));
    }
  } else {
    const kinds: EnemyKind[] = ['splitter', 'splitter', 'dart', 'dart', 'block', 'orb', 'orb'];
    if (encoreTier >= 1) kinds.push('orb');
    for (const k of kinds) {
      const p = placeAway(96, 48, ARENA.y + 126, ARENA.y + 344);
      enemies.push(makeEnemy(nextId++, k, p.x, p.y, rng, encoreTier));
    }
  }

  // Gold pips: 2 guaranteed in open_inkwell, 1-2 elsewhere
  const pipCount =
    effectiveRoute === 'open_inkwell' && stageIndex > 0
      ? 2
      : stageIndex === 0
        ? 1
        : rng.chance(0.65)
          ? 2
          : 1;
  for (let i = 0; i < pipCount; i++) {
    const pos = placeAway(86, 40, ARENA.y + 105, ARENA.y + ARENA.h - 140);
    pips.push({ id: nextId++, x: pos.x, y: pos.y, r: GOLD_PIP_R, alive: true });
  }

  return { playerStart, enemies, pips, pillars, pegs, routeId: effectiveRoute, nextId };
}

function segmentCrossesPolyBoundary(a: Vec2, b: Vec2, poly: readonly Vec2[]): boolean {
  if (poly.length < 3) return false;
  for (let i = 0; i < poly.length; i++) {
    const p0 = poly[i];
    const p1 = poly[(i + 1) % poly.length];
    if (segmentIntersectPoint(a, b, p0, p1)) return true;
  }
  return pointInPoly(a.x, a.y, poly) !== pointInPoly(b.x, b.y, poly);
}

export class LoopSim {
  seedCode = 'LAB001';
  rng: PRNG = createRNG('LAB001');
  cozy = false;
  isEncore = false;
  stageIndex = 0;
  currentRoute = 'open_inkwell';
  hp = PLAYER_MAX_HP;
  maxHp = PLAYER_MAX_HP;
  player: Vec2 = { x: ARENA.x + ARENA.w / 2, y: ARENA.y + ARENA.h - 112 };
  playerShield = false;
  enemies: LoopEnemy[] = [];
  pips: GoldPip[] = [];
  pillars: StonePillar[] = [];
  pegs: ChimePeg[] = [];
  fences: InkFence[] = [];
  wells: VortexWell[] = [];
  blots: InkBlot[] = [];
  tethers: TetherLink[] = [];
  pendingEcho: Vec2[] | null = null;
  upgrades: string[] = [];
  phase: LoopPhase = 'play';
  turns = 0;
  defeatedCount = 0;
  bestChain = 0;
  modTriggers = 0;
  offeredChoices: UpgradeOffer[] = [];
  routeOptions: RouteOption[] = [];
  enemyTurnPending = false;
  private nextId = 1;
  private turnPopCount = 0;
  private turnChainCount = 0;
  private turnGoldRushSpawned = false;
  private pendingNextEcho: Vec2[] | null = null;
  private lastTetherHit = new Set<string>();

  startNewRun(seedCode?: string, cozy = false): void {
    this.seedCode = normalizeSeedCode(seedCode);
    this.rng = createRNG(this.seedCode);
    this.cozy = Boolean(cozy);
    this.isEncore = false;
    this.stageIndex = 0;
    this.currentRoute = 'open_inkwell';
    this.hp = PLAYER_MAX_HP;
    this.maxHp = PLAYER_MAX_HP;
    this.playerShield = false;
    this.upgrades = [];
    this.turns = 0;
    this.defeatedCount = 0;
    this.bestChain = 0;
    this.modTriggers = 0;
    this.offeredChoices = [];
    this.routeOptions = [];
    this.enemyTurnPending = false;
    this.loadRoom(0, 'open_inkwell');
  }

  setCozy(cozy: boolean): void {
    this.cozy = Boolean(cozy);
    if (this.cozy && this.hp < this.maxHp && this.phase === 'play') {
      this.hp = Math.max(1, this.hp);
    }
  }

  has(id: string): boolean {
    return this.upgrades.includes(id);
  }

  forceAddUpgrade(id: string): void {
    if (!this.upgrades.includes(id)) {
      this.upgrades.push(id);
    }
  }

  loadRoom(stageIndex: number, routeId = 'open_inkwell'): void {
    this.stageIndex = stageIndex;
    const bp = generateLoopRoom(stageIndex, routeId, this.rng);
    this.currentRoute = bp.routeId;
    this.player = { x: bp.playerStart.x, y: bp.playerStart.y };
    this.enemies = bp.enemies;
    this.pips = bp.pips;
    this.pillars = bp.pillars;
    this.pegs = bp.pegs;
    this.nextId = bp.nextId;
    this.fences = [];
    this.wells = [];
    this.blots = [];
    this.tethers = [];
    this.pendingEcho = null;
    this.pendingNextEcho = null;
    this.enemyTurnPending = false;
    this.phase = 'play';
    if (this.cozy) {
      this.hp = this.maxHp;
    }
    this.recomputeIntents();
  }

  continueEncore(): void {
    if (this.phase !== 'won') return;
    this.isEncore = true;
    this.hp = this.cozy ? this.maxHp : Math.min(this.maxHp, this.hp + 2);
    const routes = pickLoopRoutes(this.currentRoute, this.rng);
    this.loadRoom(this.stageIndex + 1, routes[0].id);
  }

  livingEnemies(): LoopEnemy[] {
    return this.enemies.filter((e) => e.alive);
  }

  livingPips(): GoldPip[] {
    return this.pips.filter((p) => p.alive);
  }

  isBossStage(): boolean {
    return (this.stageIndex + 1) % TOTAL_STAGES === 0;
  }

  hasNaN(): boolean {
    if (!Number.isFinite(this.player.x) || !Number.isFinite(this.player.y) || !Number.isFinite(this.hp)) {
      return true;
    }
    for (const e of this.enemies) {
      if (
        !Number.isFinite(e.x) ||
        !Number.isFinite(e.y) ||
        !Number.isFinite(e.hp) ||
        !Number.isFinite(e.intent.tx) ||
        !Number.isFinite(e.intent.ty)
      ) {
        return true;
      }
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

    const nextStageIndex = this.stageIndex + 1;
    const nextIsBoss = (nextStageIndex + 1) % TOTAL_STAGES === 0;
    if (nextIsBoss) {
      this.routeOptions = [];
      this.loadRoom(nextStageIndex, 'pillar_gallery');
      return true;
    }

    this.routeOptions = pickLoopRoutes(this.currentRoute, this.rng);
    this.phase = 'route';
    return true;
  }

  chooseRoute(routeId: string): boolean {
    if (this.phase !== 'route') return false;
    const valid = this.routeOptions.find((r) => r.id === routeId) ?? this.routeOptions[0];
    const nextRoute = valid ? valid.id : 'open_inkwell';
    this.routeOptions = [];
    this.loadRoom(this.stageIndex + 1, nextRoute);
    return true;
  }

  /**
   * Moves an enemy cleanly while keeping its telegraphed intent offset by the exact same
   * displacement (solving the stale absolute tx/ty displacement bug!).
   */
  displaceEnemy(e: LoopEnemy, targetX: number, targetY: number): { moved: boolean; from: Vec2; to: Vec2 } {
    const from = { x: e.x, y: e.y };
    const resolved = resolvePillarCollision(targetX, targetY, e.r, this.pillars);
    const dx = resolved.x - e.x;
    const dy = resolved.y - e.y;
    e.x = resolved.x;
    e.y = resolved.y;

    // Immediately offset absolute intent target by exact displacement and re-clamp / clip pillars
    if (e.intent.kind === 'step') {
      const nextTx = e.x + e.intent.dx;
      const nextTy = e.y + e.intent.dy;
      const clampedT = resolvePillarCollision(nextTx, nextTy, e.r, this.pillars);
      const clipped = clipSegmentByPillars({ x: e.x, y: e.y }, clampedT, e.r * 0.75, this.pillars);
      e.intent.tx = clipped.end.x;
      e.intent.ty = clipped.end.y;
      e.intent.blockedByPillar = clipped.blocked;
    } else if (e.intent.kind === 'charge' || e.intent.kind === 'charge_aim') {
      const rawEnd = {
        x: e.x + Math.cos(e.intent.angle) * e.intent.len,
        y: e.y + Math.sin(e.intent.angle) * e.intent.len,
      };
      const clampedEnd = clampToArena(rawEnd.x, rawEnd.y, e.r + 8);
      const clipped = clipSegmentByPillars({ x: e.x, y: e.y }, clampedEnd, e.r * 0.7, this.pillars);
      e.intent.tx = clipped.end.x;
      e.intent.ty = clipped.end.y;
      e.intent.dx = clipped.end.x - e.x;
      e.intent.dy = clipped.end.y - e.y;
      e.intent.blockedByPillar = clipped.blocked;
    } else if (e.intent.kind === 'slam') {
      const rawEnd = {
        x: e.x + Math.cos(e.intent.angle) * e.intent.len,
        y: e.y + Math.sin(e.intent.angle) * e.intent.len,
      };
      const clipped = clipSegmentByPillars({ x: e.x, y: e.y }, rawEnd, 14, this.pillars);
      e.intent.tx = clipped.end.x;
      e.intent.ty = clipped.end.y;
      e.intent.dx = clipped.end.x - e.x;
      e.intent.dy = clipped.end.y - e.y;
      e.intent.blockedByPillar = clipped.blocked;
    } else {
      e.intent.tx = e.x;
      e.intent.ty = e.y;
    }

    return { moved: Math.hypot(dx, dy) > 0.2, from, to: resolved };
  }

  private isInsideInkBlot(x: number, y: number): boolean {
    return this.blots.some((b) => dist(x, y, b.x, b.y) <= b.r + 8);
  }

  recomputeIntents(): void {
    const aliveCount = this.livingEnemies().length;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const toPlayerAngle = Math.atan2(this.player.y - e.y, this.player.x - e.x);
      const d = Math.hypot(this.player.x - e.x, this.player.y - e.y);
      const slowed = this.isInsideInkBlot(e.x, e.y);
      const slowMul = slowed ? 0.5 : 1;

      if (e.kind === 'orb' || e.kind === 'mini_orb') {
        const baseStep = e.kind === 'orb' ? 42 : 40;
        const step = Math.min(baseStep * slowMul, Math.max(0, d - (e.r + PLAYER_R - 4)));
        const rawT = clampToArena(
          e.x + Math.cos(toPlayerAngle) * step,
          e.y + Math.sin(toPlayerAngle) * step,
          e.r + 8
        );
        const clipped = clipSegmentByPillars({ x: e.x, y: e.y }, rawT, e.r * 0.75, this.pillars);
        e.intent = {
          kind: 'step',
          dx: clipped.end.x - e.x,
          dy: clipped.end.y - e.y,
          tx: clipped.end.x,
          ty: clipped.end.y,
          angle: toPlayerAngle,
          len: step,
          width: 0,
          blockedByPillar: clipped.blocked,
          slowedByBlot: slowed,
        };
      } else if (e.kind === 'splitter') {
        const step = Math.min(30 * slowMul, Math.max(0, d - (e.r + PLAYER_R - 4)));
        const rawT = clampToArena(
          e.x + Math.cos(toPlayerAngle) * step,
          e.y + Math.sin(toPlayerAngle) * step,
          e.r + 8
        );
        const clipped = clipSegmentByPillars({ x: e.x, y: e.y }, rawT, e.r * 0.75, this.pillars);
        e.intent = {
          kind: 'step',
          dx: clipped.end.x - e.x,
          dy: clipped.end.y - e.y,
          tx: clipped.end.x,
          ty: clipped.end.y,
          angle: toPlayerAngle,
          len: step,
          width: 0,
          blockedByPillar: clipped.blocked,
          slowedByBlot: slowed,
        };
      } else if (e.kind === 'block') {
        const shouldMove = (this.turns + e.turnParity) % 2 === 0;
        if (shouldMove) {
          const step = Math.min(34 * slowMul, Math.max(0, d - (e.r + PLAYER_R - 4)));
          const rawT = clampToArena(
            e.x + Math.cos(toPlayerAngle) * step,
            e.y + Math.sin(toPlayerAngle) * step,
            e.r + 8
          );
          const clipped = clipSegmentByPillars({ x: e.x, y: e.y }, rawT, e.r * 0.75, this.pillars);
          e.intent = {
            kind: 'step',
            dx: clipped.end.x - e.x,
            dy: clipped.end.y - e.y,
            tx: clipped.end.x,
            ty: clipped.end.y,
            angle: toPlayerAngle,
            len: step,
            width: 0,
            blockedByPillar: clipped.blocked,
            slowedByBlot: slowed,
          };
        } else {
          e.intent = {
            kind: 'rest',
            dx: 0,
            dy: 0,
            tx: e.x,
            ty: e.y,
            angle: toPlayerAngle,
            len: 0,
            width: 0,
            slowedByBlot: slowed,
          };
        }
      } else if (e.kind === 'dart') {
        if (slowed) {
          e.dartCharging = false;
          e.intent = {
            kind: 'rest',
            dx: 0,
            dy: 0,
            tx: e.x,
            ty: e.y,
            angle: toPlayerAngle,
            len: 0,
            width: 0,
            slowedByBlot: true,
          };
        } else if (e.dartCharging) {
          const rawEnd = clampToArena(
            e.x + Math.cos(e.lockedAngle) * DART_CHARGE_LEN,
            e.y + Math.sin(e.lockedAngle) * DART_CHARGE_LEN,
            e.r + 8
          );
          const clipped = clipSegmentByPillars({ x: e.x, y: e.y }, rawEnd, e.r * 0.7, this.pillars);
          e.intent = {
            kind: 'charge',
            dx: clipped.end.x - e.x,
            dy: clipped.end.y - e.y,
            tx: clipped.end.x,
            ty: clipped.end.y,
            angle: e.lockedAngle,
            len: DART_CHARGE_LEN,
            width: 22,
            blockedByPillar: clipped.blocked,
          };
        } else {
          e.lockedAngle = toPlayerAngle;
          const rawEnd = clampToArena(
            e.x + Math.cos(toPlayerAngle) * DART_CHARGE_LEN,
            e.y + Math.sin(toPlayerAngle) * DART_CHARGE_LEN,
            e.r + 8
          );
          const clipped = clipSegmentByPillars({ x: e.x, y: e.y }, rawEnd, e.r * 0.7, this.pillars);
          e.intent = {
            kind: 'charge_aim',
            dx: clipped.end.x - e.x,
            dy: clipped.end.y - e.y,
            tx: clipped.end.x,
            ty: clipped.end.y,
            angle: toPlayerAngle,
            len: DART_CHARGE_LEN,
            width: 14,
            blockedByPillar: clipped.blocked,
          };
        }
      } else if (e.kind === 'boss') {
        if (e.bossNextSlam || aliveCount >= 4) {
          e.lockedAngle = toPlayerAngle;
          const rawEnd = {
            x: e.x + Math.cos(toPlayerAngle) * BOSS_SLAM_LEN,
            y: e.y + Math.sin(toPlayerAngle) * BOSS_SLAM_LEN,
          };
          const clipped = clipSegmentByPillars({ x: e.x, y: e.y }, rawEnd, 14, this.pillars);
          e.intent = {
            kind: 'slam',
            dx: clipped.end.x - e.x,
            dy: clipped.end.y - e.y,
            tx: clipped.end.x,
            ty: clipped.end.y,
            angle: toPlayerAngle,
            len: Math.hypot(clipped.end.x - e.x, clipped.end.y - e.y),
            width: BOSS_SLAM_WIDTH,
            blockedByPillar: clipped.blocked,
          };
        } else {
          e.intent = {
            kind: 'spawn',
            dx: 0,
            dy: 0,
            tx: e.x,
            ty: e.y,
            angle: toPlayerAngle,
            len: 0,
            width: 0,
          };
        }
      }
    }
  }

  private damageEnemy(
    e: LoopEnemy,
    dmg: number,
    source: string,
    events: LoopEvent[],
    chainDepth = 0,
    visited: Set<number> = new Set<number>()
  ): boolean {
    if (!e.alive || dmg <= 0) return false;
    e.hp = Math.max(0, e.hp - dmg);
    e.hitFlash = 1;
    const popped = e.hp <= 0;
    events.push({ type: 'enemy_hit', enemyId: e.id, x: e.x, y: e.y, dmg, source, popped });

    // TETHER_KNOT: damaging one tethered foe arcs 1 dmg to linked allies
    if (this.has('TETHER_KNOT') && source !== 'tether') {
      const activeLinks = this.tethers.filter((t) => t.aId === e.id || t.bId === e.id);
      for (const link of activeLinks) {
        const allyId = link.aId === e.id ? link.bId : link.aId;
        const pairKey = `${link.id}:${e.id}->${allyId}`;
        if (this.lastTetherHit.has(pairKey)) continue;
        const ally = this.enemies.find((en) => en.id === allyId && en.alive);
        if (!ally) continue;
        this.lastTetherHit.add(pairKey);
        this.modTriggers++;
        this.turnChainCount++;
        events.push({
          type: 'arc',
          from: { x: e.x, y: e.y },
          to: { x: ally.x, y: ally.y },
          color: 'cobalt',
        });
        events.push({ type: 'label', x: ally.x, y: ally.y - 16, text: 'LINK!', color: '#366899' });
        this.damageEnemy(ally, 1, 'tether', events, chainDepth, visited);
      }
    }

    if (popped) {
      e.alive = false;
      this.defeatedCount++;
      this.turnPopCount++;
      this.turnChainCount++;
      visited.add(e.id);

      // GOLD_RUSH: popping 3+ foes in one turn spawns a fresh Gold Pip
      if (this.has('GOLD_RUSH') && this.turnPopCount >= 3 && !this.turnGoldRushSpawned) {
        this.turnGoldRushSpawned = true;
        this.modTriggers++;
        const spot = this.findOpenSpot(70);
        const pip: GoldPip = { id: this.nextId++, x: spot.x, y: spot.y, r: GOLD_PIP_R, alive: true };
        this.pips.push(pip);
        events.push({ type: 'pip_spawn', x: pip.x, y: pip.y, pipId: pip.id });
        events.push({ type: 'label', x: pip.x, y: pip.y - 16, text: 'GOLD RUSH!', color: '#B87C14' });
      }

      // Splitter splits into 2 mini-orbs on pop
      if (e.kind === 'splitter') {
        const ang = this.rng.range(0, Math.PI * 2);
        for (let k = 0; k < 2; k++) {
          const a = ang + k * Math.PI;
          const spawnPos = resolvePillarCollision(
            e.x + Math.cos(a) * 20,
            e.y + Math.sin(a) * 20,
            12,
            this.pillars
          );
          const mini = makeEnemy(this.nextId++, 'mini_orb', spawnPos.x, spawnPos.y, this.rng);
          this.enemies.push(mini);
          events.push({ type: 'enemy_spawn', enemyId: mini.id, x: mini.x, y: mini.y, kind: 'mini_orb' });
        }
      }

      // CHAIN_FUSE: genuine up-to-3-hop lightning cascade (NO source !== 'chain' blocker!)
      if (this.has('CHAIN_FUSE') && chainDepth < MAX_CHAIN_HOPS) {
        let nearest: LoopEnemy | null = null;
        let bestD = CHAIN_FUSE_R;
        for (const other of this.enemies) {
          if (!other.alive || other.id === e.id || visited.has(other.id)) continue;
          const dd = dist(e.x, e.y, other.x, other.y);
          if (dd <= bestD) {
            bestD = dd;
            nearest = other;
          }
        }
        if (nearest) {
          visited.add(nearest.id);
          this.modTriggers++;
          this.turnChainCount++;
          events.push({
            type: 'arc',
            from: { x: e.x, y: e.y },
            to: { x: nearest.x, y: nearest.y },
            color: 'gold',
          });
          events.push({
            type: 'label',
            x: nearest.x,
            y: nearest.y - 18,
            text: chainDepth === 0 ? 'ZAP!' : `ZAP ×${chainDepth + 1}!`,
            color: '#B87C14',
          });
          this.damageEnemy(nearest, 1, 'chain', events, chainDepth + 1, visited);
        }
      }
    }

    if (this.turnChainCount > this.bestChain) {
      this.bestChain = this.turnChainCount;
    }

    return popped;
  }

  private findOpenSpot(minDistPlayer: number): Vec2 {
    for (let i = 0; i < 36; i++) {
      const x = this.rng.range(ARENA.x + 48, ARENA.x + ARENA.w - 48);
      const y = this.rng.range(ARENA.y + 88, ARENA.y + ARENA.h - 98);
      if (dist(x, y, this.player.x, this.player.y) < minDistPlayer) continue;
      if (this.pillars.some((p) => dist(x, y, p.x, p.y) < p.r + 24)) continue;
      if (this.pips.some((p) => p.alive && dist(x, y, p.x, p.y) < 36)) continue;
      return { x, y };
    }
    return resolvePillarCollision(ARENA.x + ARENA.w / 2, ARENA.y + ARENA.h / 2, 16, this.pillars);
  }

  private collectPip(pip: GoldPip, events: LoopEvent[]): void {
    if (!pip.alive) return;
    pip.alive = false;
    events.push({ type: 'pip_collect', x: pip.x, y: pip.y, splashR: GOLD_PIP_SPLASH_R });
    events.push({ type: 'shockwave', x: pip.x, y: pip.y, r: GOLD_PIP_SPLASH_R, color: 'gold' });
    events.push({ type: 'label', x: pip.x, y: pip.y - 16, text: 'PIP!', color: '#B87C14' });
    for (const e of this.enemies.slice()) {
      if (!e.alive) continue;
      if (dist(pip.x, pip.y, e.x, e.y) <= GOLD_PIP_SPLASH_R + e.r * 0.5) {
        this.damageEnemy(e, 1, 'pip', events);
      }
    }
  }

  private triggerEchoWellPull(center: Vec2, events: LoopEvent[]): void {
    if (!this.has('ECHO_WELL')) return;
    let pulled = false;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = dist(e.x, e.y, center.x, center.y);
      if (d <= ECHO_WELL_R && d > 1) {
        const pull = Math.min(24, d - 14);
        const res = this.displaceEnemy(
          e,
          e.x + ((center.x - e.x) / d) * pull,
          e.y + ((center.y - e.y) / d) * pull
        );
        if (res.moved) {
          pulled = true;
          events.push({ type: 'enemy_move', enemyId: e.id, from: res.from, to: res.to, kind: 'step' });
        }
      }
    }
    if (pulled) {
      this.modTriggers++;
      events.push({ type: 'shockwave', x: center.x, y: center.y, r: 92, color: 'plum' });
      events.push({ type: 'label', x: center.x, y: center.y - 14, text: 'WELL PULL!', color: '#895B87' });
    }
  }

  private performHop(toRaw: Vec2, events: LoopEvent[], isSnapBack = false): void {
    const from = { x: this.player.x, y: this.player.y };
    const to = resolvePillarCollision(toRaw.x, toRaw.y, PLAYER_R + 2, this.pillars);
    this.player.x = to.x;
    this.player.y = to.y;
    events.push({ type: 'player_hop', from, to, isSnapBack });
    events.push({
      type: 'label',
      x: to.x,
      y: to.y - 24,
      text: isSnapBack ? 'SNAP BACK!' : 'HOP!',
      color: '#257A57',
    });

    // INK_BLOT: hopping leaves a slowing ink puddle at takeoff spot for 2 turns
    if (this.has('INK_BLOT')) {
      this.modTriggers++;
      const blot: InkBlot = { id: this.nextId++, x: from.x, y: from.y, r: INK_BLOT_R, turnsLeft: INK_BLOT_TURNS };
      this.blots.push(blot);
      if (this.blots.length > 3) this.blots.shift();
      events.push({ type: 'blot_spawn', x: blot.x, y: blot.y, r: blot.r });
    }

    // SLIPSTREAM_HOP: hopping across enemies deals 1 slipstream dmg to grazed foes
    if (this.has('SLIPSTREAM_HOP')) {
      let grazed = 0;
      for (const e of this.enemies.slice()) {
        if (!e.alive) continue;
        if (pointToSegmentDist(e.x, e.y, from.x, from.y, to.x, to.y) <= e.r + PLAYER_R + 12) {
          grazed++;
          this.modTriggers++;
          events.push({ type: 'slipstream_hit', enemyId: e.id, x: e.x, y: e.y });
          events.push({ type: 'label', x: e.x, y: e.y - 16, text: 'GRAZE!', color: '#257A57' });
          this.damageEnemy(e, 1, 'slipstream', events);
        }
      }
      if (grazed > 0) {
        this.turnChainCount += grazed;
      }
    }
  }

  private findSafeCenterSpot(): Vec2 {
    const cx = ARENA.x + ARENA.w / 2;
    const cy = ARENA.y + ARENA.h / 2;
    let best = resolvePillarCollision(cx, cy, PLAYER_R + 2, this.pillars);
    let bestScore = -1e9;
    const candidates: Vec2[] = [{ x: cx, y: cy }];
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI * 2) / 8;
      candidates.push({ x: cx + Math.cos(a) * 56, y: cy + Math.sin(a) * 56 });
    }
    const alive = this.livingEnemies();
    for (const raw of candidates) {
      const p = resolvePillarCollision(raw.x, raw.y, PLAYER_R + 2, this.pillars);
      let minD = 999;
      for (const e of alive) {
        const d = dist(p.x, p.y, e.x, e.y);
        if (d < minD) minD = d;
      }
      const centerBonus = -dist(p.x, p.y, cx, cy) * 0.25;
      const score = minD + centerBonus;
      if (score > bestScore) {
        bestScore = score;
        best = p;
      }
    }
    return best;
  }

  private checkRoomClear(events: LoopEvent[]): boolean {
    if (this.livingEnemies().length > 0) return false;
    const clearedStage = this.stageIndex + 1;
    events.push({ type: 'room_clear', stage: clearedStage });

    // Twin Splitters route bonus: +1 HP on clear
    if (this.currentRoute === 'twin_splitters' && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + 1);
      events.push({ type: 'player_heal', x: this.player.x, y: this.player.y, hp: this.hp });
      events.push({ type: 'label', x: this.player.x, y: this.player.y - 26, text: '+1 HP', color: '#257A57' });
    } else if (this.stageIndex % TOTAL_STAGES === 2 && this.hp < this.maxHp) {
      // Cozy midpoint breath after Room 3
      this.hp = Math.min(this.maxHp, this.hp + 1);
      events.push({ type: 'player_heal', x: this.player.x, y: this.player.y, hp: this.hp });
      events.push({ type: 'label', x: this.player.x, y: this.player.y - 26, text: '+1 HP', color: '#257A57' });
    }

    // Victory at stage 6 (first run)
    if (!this.isEncore && clearedStage >= TOTAL_STAGES) {
      this.phase = 'won';
      this.enemyTurnPending = false;
      events.push({ type: 'run_end', won: true });
      return true;
    }

    this.offeredChoices = rollLoopDraft(this.upgrades, this.rng);
    this.phase = 'offer';
    this.enemyTurnPending = false;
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
          this.displaceEnemy(a, a.x - nx * push, a.y - ny * push);
          this.displaceEnemy(b, b.x + nx * push, b.y + ny * push);
        }
      }
    }
  }

  previewStroke(rawPts: readonly Vec2[]): StrokePreview {
    const ribbon = computeRibbonBudget(
      rawPts,
      this.has('LONG_RIBBON'),
      this.has('PINBALL_RIM'),
      this.pips,
      this.pegs
    );
    const pts = ribbon.points;
    const totalLen = polylineLength(pts);
    const { lobes, isFigureEight: rawFig8 } = extractFigureEightLobes(pts);
    const poly = lobes.length > 0 ? lobes[0] : null;
    const isFigureEight = Boolean(this.has('FIGURE_EIGHT') && rawFig8 && lobes.length >= 2);
    const checkPolys = isFigureEight ? lobes : poly ? [poly] : [];

    const canceledCut =
      !poly &&
      totalLen >= MIN_STROKE_LEN &&
      pts.length >= 2 &&
      dist(pts[0].x, pts[0].y, pts[pts.length - 1].x, pts[pts.length - 1].y) <= CANCEL_START_DIST;

    const caughtIds: number[] = [];
    const slicedIds: number[] = [];
    const predictedKoIds: number[] = [];
    const dmgPreview = new Map<number, number>();
    const addDmg = (id: number, d: number) => {
      dmgPreview.set(id, (dmgPreview.get(id) ?? 0) + d);
    };

    let hasPipInside = false;
    let isShield = false;
    let isSnapBack = false;
    let isHop = false;
    let hopTo: Vec2 | null = null;
    let doubleKnotRadius: number | null = null;
    let doubleKnotCenter: Vec2 | null = null;

    if (poly && checkPolys.length > 0) {
      const centroid = polyCentroid(poly);
      const insideSet = new Set<number>();
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (checkPolys.some((lp) => pointInPoly(e.x, e.y, lp))) {
          insideSet.add(e.id);
          caughtIds.push(e.id);
        }
      }
      for (const p of this.pips) {
        if (p.alive && checkPolys.some((lp) => pointInPoly(p.x, p.y, lp))) {
          hasPipInside = true;
          for (const e of this.enemies) {
            if (e.alive && dist(p.x, p.y, e.x, e.y) <= GOLD_PIP_SPLASH_R + e.r * 0.5) {
              addDmg(e.id, 1);
            }
          }
        }
      }

      const playerInside = checkPolys.some((lp) => pointInPoly(this.player.x, this.player.y, lp));
      if (this.has('BUBBLE_SHIELD') && playerInside) {
        isShield = true;
      }

      if (caughtIds.length === 0) {
        isHop = true;
        hopTo = resolvePillarCollision(centroid.x, centroid.y, PLAYER_R + 2, this.pillars);
        if (this.has('SLIPSTREAM_HOP')) {
          for (const e of this.enemies) {
            if (
              e.alive &&
              pointToSegmentDist(e.x, e.y, this.player.x, this.player.y, hopTo.x, hopTo.y) <=
                e.r + PLAYER_R + 12
            ) {
              if (!slicedIds.includes(e.id)) slicedIds.push(e.id);
              addDmg(e.id, 1);
            }
          }
        }
      } else {
        const isMulti = caughtIds.length >= 2;
        const rimBonus = this.has('PINBALL_RIM') && ribbon.touchedRim ? 1 : 0;
        const fig8Bonus = isFigureEight ? 1 : 0;
        const crushBonus = this.has('SHRINK_CRUSH') && isMulti ? 1 : 0;
        const loopDmg = (isMulti ? 2 : 1) + rimBonus + fig8Bonus + crushBonus;
        for (const id of caughtIds) addDmg(id, loopDmg);

        if (this.has('SNAP_BACK') && playerInside) {
          isSnapBack = true;
          hopTo = this.findSafeCenterSpot();
        }
        if (this.has('DOUBLE_KNOT') && isMulti) {
          doubleKnotRadius = DOUBLE_KNOT_R;
          doubleKnotCenter = centroid;
          for (const e of this.enemies) {
            if (!e.alive || insideSet.has(e.id)) continue;
            if (dist(e.x, e.y, centroid.x, centroid.y) <= DOUBLE_KNOT_R) {
              addDmg(e.id, 1);
            }
          }
        }
      }
    } else if (!canceledCut && this.has('RUBBER_BAND') && totalLen >= RUBBER_BAND_MIN_LEN && pts.length >= 2) {
      const a = pts[0];
      const b = pts[pts.length - 1];
      for (const e of this.enemies) {
        if (e.alive && pointToSegmentDist(e.x, e.y, a.x, a.y, b.x, b.y) <= e.r + 10) {
          slicedIds.push(e.id);
          addDmg(e.id, 1 + (this.has('PINBALL_RIM') && ribbon.touchedRim ? 1 : 0));
        }
      }
    }

    if (!canceledCut && this.has('CUT_THROUGH')) {
      for (const e of this.enemies) {
        if (!e.alive) continue;
        for (let i = 1; i < pts.length; i++) {
          if (pointToSegmentDist(e.x, e.y, pts[i - 1].x, pts[i - 1].y, pts[i].x, pts[i].y) <= e.r + 6) {
            if (!slicedIds.includes(e.id)) slicedIds.push(e.id);
            addDmg(e.id, 1);
            break;
          }
        }
      }
    }

    for (const [id, dmg] of dmgPreview.entries()) {
      const e = this.enemies.find((en) => en.id === id && en.alive);
      if (e && e.hp - dmg <= 0) {
        predictedKoIds.push(id);
      }
    }

    const fenceWarnings: number[] = [];
    if (this.fences.length > 0) {
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (e.intent.kind === 'step' || e.intent.kind === 'charge') {
          const from = { x: e.x, y: e.y };
          const to = { x: e.intent.tx, y: e.intent.ty };
          if (this.fences.some((f) => segmentCrossesPolyBoundary(from, to, f.poly))) {
            fenceWarnings.push(e.id);
          }
        }
      }
    }

    return {
      points: pts,
      used: ribbon.used,
      budget: ribbon.budget,
      exhausted: ribbon.exhausted,
      poly,
      lobes: checkPolys,
      isFigureEight,
      caughtIds,
      slicedIds,
      predictedKoIds,
      isHop,
      hopTo,
      isShield,
      isSnapBack,
      inkUsed: ribbon.used,
      grazedPips: ribbon.touchedPipIds,
      grazedPegs: ribbon.touchedPegIds,
      touchedRim: ribbon.touchedRim,
      canceledCut,
      hasPipInside,
      doubleKnotRadius,
      doubleKnotCenter,
      fenceWarnings,
    };
  }

  /**
   * Resolves only the player phase of a stroke so LoopGame can stage a crisp 220ms beat
   * before calling resolvePendingEnemyTurn().
   */
  beginPlayerStroke(rawPts: readonly Vec2[]): StrokeResult {
    const events: LoopEvent[] = [];
    if (this.phase !== 'play' || this.enemyTurnPending) {
      return {
        consumedTurn: false,
        loopClosed: false,
        caughtCount: 0,
        isFigureEight: false,
        events,
        enemyTurnPending: this.enemyTurnPending,
      };
    }

    this.turnPopCount = 0;
    this.turnChainCount = 0;
    this.turnGoldRushSpawned = false;
    this.lastTetherHit.clear();

    const ribbon = computeRibbonBudget(
      rawPts,
      this.has('LONG_RIBBON'),
      this.has('PINBALL_RIM'),
      this.pips,
      this.pegs
    );
    const pts = ribbon.points;
    const totalLen = polylineLength(pts);
    if (pts.length < 2 || totalLen < MIN_STROKE_LEN) {
      events.push({ type: 'stroke_cancel' });
      return {
        consumedTurn: false,
        loopClosed: false,
        caughtCount: 0,
        isFigureEight: false,
        events,
        enemyTurnPending: false,
      };
    }

    // Chime peg audio/visual feedback on graze
    for (const pegId of ribbon.touchedPegIds) {
      const peg = this.pegs.find((p) => p.id === pegId);
      if (peg) {
        peg.hitTurn = this.turns;
        events.push({ type: 'chime_hit', x: peg.x, y: peg.y, pegId: peg.id });
      }
    }

    const { lobes, isFigureEight: rawFig8 } = extractFigureEightLobes(pts);
    const loopPoly = lobes.length > 0 ? lobes[0] : null;
    const isFigureEight = Boolean(this.has('FIGURE_EIGHT') && rawFig8 && lobes.length >= 2);
    const activePolys = isFigureEight ? lobes : loopPoly ? [loopPoly] : [];

    // Critical Fix #2a: CUT_THROUGH allows free cancellation if pointer returns within 18px of start without looping
    if (!loopPoly && dist(pts[0].x, pts[0].y, pts[pts.length - 1].x, pts[pts.length - 1].y) <= CANCEL_START_DIST) {
      events.push({ type: 'stroke_cancel' });
      return {
        consumedTurn: false,
        loopClosed: false,
        caughtCount: 0,
        isFigureEight: false,
        events,
        enemyTurnPending: false,
      };
    }

    // Track Cut Through hits (once per enemy per stroke)
    let cutHits = 0;
    const rimBonus = this.has('PINBALL_RIM') && ribbon.touchedRim ? 1 : 0;
    if (this.has('CUT_THROUGH')) {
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
          cutHits++;
          this.modTriggers++;
          events.push({ type: 'cut_slice', enemyId: e.id, x: e.x, y: e.y });
          this.damageEnemy(e, 1, 'cut', events);
        }
      }
      if (cutHits > 0) {
        const mid = pts[Math.floor(pts.length / 2)];
        events.push({ type: 'label', x: mid.x, y: mid.y - 16, text: 'SLICE!', color: '#D95D39' });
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
      const caught = this.enemies.filter(
        (e) => e.alive && activePolys.some((lp) => pointInPoly(e.x, e.y, lp))
      );
      caughtCount = caught.length;
      const isMulti = caughtCount >= 2;
      const playerInside = activePolys.some((lp) => pointInPoly(this.player.x, this.player.y, lp));

      events.push({
        type: 'loop_snap',
        poly: loopPoly,
        lobes: activePolys,
        centroid,
        caughtCount,
        isMulti,
        isFigureEight,
        rimBonus: rimBonus > 0,
      });

      if (rimBonus > 0) {
        this.modTriggers++;
        events.push({ type: 'label', x: centroid.x, y: centroid.y - 40, text: 'RIM +1!', color: '#B87C14' });
      }

      // Collect any Gold Pips inside loop(s)
      for (const pip of this.pips.slice()) {
        if (pip.alive && activePolys.some((lp) => pointInPoly(pip.x, pip.y, lp))) {
          this.collectPip(pip, events);
        }
      }

      // Bubble Shield if looping self
      if (this.has('BUBBLE_SHIELD') && playerInside) {
        if (!this.playerShield) {
          this.playerShield = true;
          this.modTriggers++;
          events.push({ type: 'shield_gain', x: this.player.x, y: this.player.y });
          events.push({ type: 'label', x: this.player.x, y: this.player.y - 26, text: 'SHIELD!', color: '#257A57' });
        }
      }

      // Ink Fence persists for 1 enemy turn
      if (this.has('INK_FENCE')) {
        this.modTriggers++;
        this.fences.push({ id: this.nextId++, poly: loopPoly.map((p) => ({ ...p })), turnsLeft: 1 });
        if (this.fences.length > 2) this.fences.shift();
      }

      // Vortex Core leaves a pulling well at centroid (+ Echo Well micro-pull on spawn)
      if (this.has('VORTEX_CORE')) {
        this.modTriggers++;
        this.wells.push({ id: this.nextId++, x: centroid.x, y: centroid.y, r: VORTEX_WELL_R, turnsLeft: 1 });
        if (this.wells.length > 2) this.wells.shift();
        this.triggerEchoWellPull(centroid, events);
      }

      // Echo Ring saves a 0.85x copy for next turn (+ Echo Well micro-pull on spawn)
      if (this.has('ECHO_RING')) {
        nextEcho = scalePolygon(loopPoly, 0.85);
        if (!this.has('VORTEX_CORE')) {
          this.triggerEchoWellPull(centroid, events);
        }
      }

      if (caughtCount >= 1) {
        let baseDmg = (isMulti ? 2 : 1) + rimBonus;
        if (isFigureEight) {
          baseDmg += 1;
          this.modTriggers++;
          events.push({ type: 'label', x: centroid.x, y: centroid.y - 36, text: 'FIGURE 8!', color: '#895B87' });
        }
        if (isMulti) {
          events.push({ type: 'label', x: centroid.x, y: centroid.y - 24, text: 'MULTI!', color: '#D95D39' });
        }

        const caughtIds = new Set(caught.map((e) => e.id));
        const caughtOrigins = caught.map((e) => ({ id: e.id, x: e.x, y: e.y }));

        // Magnet Loop pulls outside foes inward on close (displaceEnemy updates intent!)
        if (this.has('MAGNET_LOOP')) {
          let pulled = false;
          for (const e of this.enemies) {
            if (!e.alive || caughtIds.has(e.id)) continue;
            const d = dist(e.x, e.y, centroid.x, centroid.y);
            if (d <= MAGNET_LOOP_R && d > 1) {
              const pull = Math.min(40, d - 16);
              const res = this.displaceEnemy(
                e,
                e.x + ((centroid.x - e.x) / d) * pull,
                e.y + ((centroid.y - e.y) / d) * pull
              );
              if (res.moved) {
                pulled = true;
                events.push({ type: 'enemy_move', enemyId: e.id, from: res.from, to: res.to, kind: 'step' });
              }
            }
          }
          if (pulled) this.modTriggers++;
        }

        // Tether Knot links caught foes before applying damage
        if (this.has('TETHER_KNOT')) {
          if (caught.length >= 2) {
            for (let i = 0; i < caught.length - 1; i++) {
              this.tethers.push({
                id: this.nextId++,
                aId: caught[i].id,
                bId: caught[i + 1].id,
                turnsLeft: 1,
              });
              events.push({ type: 'tether_create', aId: caught[i].id, bId: caught[i + 1].id });
            }
          } else {
            const lone = caught[0];
            let nearest: LoopEnemy | null = null;
            let bestD = TETHER_LINK_R;
            for (const other of this.enemies) {
              if (!other.alive || other.id === lone.id) continue;
              const dd = dist(lone.x, lone.y, other.x, other.y);
              if (dd <= bestD) {
                bestD = dd;
                nearest = other;
              }
            }
            if (nearest) {
              this.tethers.push({ id: this.nextId++, aId: lone.id, bId: nearest.id, turnsLeft: 1 });
              events.push({ type: 'tether_create', aId: lone.id, bId: nearest.id });
            }
          }
        }

        // Apply base loop damage
        for (const e of caught) {
          if (!e.alive) continue;
          this.damageEnemy(e, baseDmg, 'loop', events);
        }

        // Shrink Crush: pull survivors inward via displaceEnemy; if 2+ caught, extra crush pop!
        if (this.has('SHRINK_CRUSH')) {
          let crushedAny = false;
          for (const e of caught) {
            if (!e.alive) continue;
            const d = dist(e.x, e.y, centroid.x, centroid.y);
            if (d > 2) {
              const pull = Math.min(34, d * 0.65);
              this.displaceEnemy(
                e,
                e.x + ((centroid.x - e.x) / d) * pull,
                e.y + ((centroid.y - e.y) / d) * pull
              );
            }
            if (isMulti) {
              crushedAny = true;
              this.damageEnemy(e, 1, 'crush', events);
            }
          }
          if (crushedAny) {
            this.modTriggers++;
            events.push({ type: 'label', x: centroid.x, y: centroid.y - 6, text: 'CRUSH!', color: '#895B87' });
          }
        }

        // Double Knot: 2+ caught sends outer shockwave (r = 96) dealing 1 dmg + pushback via displaceEnemy
        if (this.has('DOUBLE_KNOT') && isMulti) {
          this.modTriggers++;
          events.push({ type: 'shockwave', x: centroid.x, y: centroid.y, r: DOUBLE_KNOT_R, color: 'terra' });
          for (const e of this.enemies.slice()) {
            if (!e.alive || caughtIds.has(e.id)) continue;
            const d = dist(e.x, e.y, centroid.x, centroid.y);
            if (d <= DOUBLE_KNOT_R) {
              const nx = d > 0.1 ? (e.x - centroid.x) / d : 1;
              const ny = d > 0.1 ? (e.y - centroid.y) / d : 0;
              this.displaceEnemy(e, e.x + nx * 32, e.y + ny * 32);
              this.damageEnemy(e, 1, 'wave', events);
            }
          }
        }

        // Split Sparks: each caught origin fires 2 sparks at nearest outside foes within 124px
        if (this.has('SPLIT_SPARKS')) {
          for (const origin of caughtOrigins) {
            const candidates = this.enemies
              .filter((other) => other.alive && !caughtIds.has(other.id))
              .map((other) => ({ enemy: other, d: dist(origin.x, origin.y, other.x, other.y) }))
              .filter((item) => item.d <= SPLIT_SPARK_R)
              .sort((a, b) => a.d - b.d)
              .slice(0, 2);
            for (const c of candidates) {
              if (!c.enemy.alive) continue;
              this.modTriggers++;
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

        // SNAP_BACK: catching foes while inside the loop hops you back toward room center
        if (this.has('SNAP_BACK') && playerInside) {
          this.modTriggers++;
          const safe = this.findSafeCenterSpot();
          this.performHop(safe, events, true);
        }
      } else {
        // Free open-space loop hop!
        this.performHop(centroid, events, false);

        // Magnet Loop still gently pulls nearby foes inward when closing any loop
        if (this.has('MAGNET_LOOP')) {
          let pulled = false;
          for (const e of this.enemies) {
            if (!e.alive) continue;
            const d = dist(e.x, e.y, centroid.x, centroid.y);
            if (d <= MAGNET_LOOP_R && d > 1) {
              const pull = Math.min(40, d - 16);
              const res = this.displaceEnemy(
                e,
                e.x + ((centroid.x - e.x) / d) * pull,
                e.y + ((centroid.y - e.y) / d) * pull
              );
              if (res.moved) {
                pulled = true;
                events.push({ type: 'enemy_move', enemyId: e.id, from: res.from, to: res.to, kind: 'step' });
              }
            }
          }
          if (pulled) this.modTriggers++;
        }
      }
    } else if (this.has('RUBBER_BAND') && totalLen >= RUBBER_BAND_MIN_LEN) {
      // Critical Fix #2b: RUBBER_BAND ONLY consumes turn if hitCount > 0 (empty-air abort is free!)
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
          this.displaceEnemy(e, e.x + nx * side * 30, e.y + ny * side * 30);
          this.damageEnemy(e, 1 + rimBonus, 'rubber', events);
        }
      }

      if (hitCount > 0) {
        consumedTurn = true;
        this.modTriggers++;
        events.push({ type: 'rubber_snap', from: start, to: end, hitCount });
        events.push({
          type: 'label',
          x: (start.x + end.x) / 2,
          y: (start.y + end.y) / 2 - 14,
          text: 'SNAP!',
          color: '#D95D39',
        });
      }
    }

    if (cutHits > 0) {
      consumedTurn = true;
    }

    if (!consumedTurn) {
      // Restore previous echo so canceling a tiny stroke or empty Rubber Band doesn't eat it
      this.pendingEcho = oldPendingEcho;
      events.push({ type: 'stroke_cancel' });
      return {
        consumedTurn: false,
        loopClosed: false,
        caughtCount: 0,
        isFigureEight: false,
        events,
        enemyTurnPending: false,
      };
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
        this.modTriggers++;
        events.push({ type: 'label', x: echoCenter.x, y: echoCenter.y - 22, text: 'ECHO!', color: '#257A57' });
        for (const e of echoCaught) {
          if (e.alive) this.damageEnemy(e, 1, 'echo', events);
        }
      }
    }

    this.pendingNextEcho = nextEcho;
    this.pendingEcho = nextEcho;
    this.turns++;

    // Keep room tidy after player action (using displaceEnemy!)
    this.separateEnemies();

    if (this.checkRoomClear(events)) {
      return {
        consumedTurn: true,
        loopClosed: Boolean(loopPoly),
        caughtCount,
        isFigureEight,
        events,
        enemyTurnPending: false,
      };
    }

    this.enemyTurnPending = true;
    return {
      consumedTurn: true,
      loopClosed: Boolean(loopPoly),
      caughtCount,
      isFigureEight,
      events,
      enemyTurnPending: true,
    };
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
        this.modTriggers++;
        events.push({ type: 'fence_zap', x: e.x, y: e.y, enemyId: e.id });
        events.push({ type: 'label', x: e.x, y: e.y - 16, text: 'TRAP!', color: '#D99B26' });
        this.damageEnemy(e, 1, 'fence', events);
      }
    }
  }

  resolvePendingEnemyTurn(): LoopEvent[] {
    const events: LoopEvent[] = [];
    if (!this.enemyTurnPending || this.phase !== 'play') return events;
    this.enemyTurnPending = false;

    const zappedSet = new Set<string>();
    let hurtThisTurn = false;

    // 1. Vortex Core pulls nearby foes 38px inward before their step (using displaceEnemy!)
    for (const well of this.wells) {
      for (const e of this.enemies.slice()) {
        if (!e.alive) continue;
        const d = dist(e.x, e.y, well.x, well.y);
        if (d <= well.r && d > 1) {
          const pull = Math.min(38, d - 12);
          const res = this.displaceEnemy(
            e,
            e.x + ((well.x - e.x) / d) * pull,
            e.y + ((well.y - e.y) / d) * pull
          );
          if (res.moved) {
            events.push({ type: 'enemy_move', enemyId: e.id, from: res.from, to: res.to, kind: 'step' });
            this.applyFenceCrossings(e, res.from, res.to, zappedSet, events);
          }
        }
      }
      well.turnsLeft--;
    }
    this.wells = this.wells.filter((w) => w.turnsLeft > 0);

    // 2. Each living enemy executes its telegraphed RELATIVE intent from its CURRENT (displaced!) position
    const actorIds = this.livingEnemies().map((e) => e.id);
    for (const id of actorIds) {
      const e = this.enemies.find((en) => en.id === id);
      if (!e || !e.alive) continue;

      const intent = e.intent;
      const oldPos = { x: e.x, y: e.y };
      const inBlot = this.isInsideInkBlot(e.x, e.y);

      if (intent.kind === 'step') {
        const scale = inBlot && !intent.slowedByBlot ? 0.5 : 1;
        const rawTarget = { x: e.x + intent.dx * scale, y: e.y + intent.dy * scale };
        const clamped = resolvePillarCollision(rawTarget.x, rawTarget.y, e.r, this.pillars);
        const clipped = clipSegmentByPillars(oldPos, clamped, e.r * 0.75, this.pillars);
        e.x = clipped.end.x;
        e.y = clipped.end.y;
        if (clipped.blocked) {
          events.push({ type: 'pillar_block', x: e.x, y: e.y, enemyId: e.id });
        }
        events.push({ type: 'enemy_move', enemyId: e.id, from: oldPos, to: { x: e.x, y: e.y }, kind: 'step' });
        this.applyFenceCrossings(e, oldPos, { x: e.x, y: e.y }, zappedSet, events);
        if (e.alive && !hurtThisTurn && dist(e.x, e.y, this.player.x, this.player.y) <= e.r + PLAYER_R + 4) {
          hurtThisTurn = true;
          this.hitPlayer(events);
        }
      } else if (intent.kind === 'charge') {
        if (inBlot) {
          e.dartCharging = false;
          this.modTriggers++;
          events.push({ type: 'label', x: e.x, y: e.y - 16, text: 'SLOWED!', color: '#D99B26' });
        } else {
          const rawEnd = clampToArena(
            e.x + Math.cos(intent.angle) * intent.len,
            e.y + Math.sin(intent.angle) * intent.len,
            e.r + 8
          );
          const clipped = clipSegmentByPillars(oldPos, rawEnd, e.r * 0.7, this.pillars);
          e.x = clipped.end.x;
          e.y = clipped.end.y;
          e.dartCharging = false;
          if (clipped.blocked) {
            events.push({ type: 'pillar_block', x: e.x, y: e.y, enemyId: e.id });
            events.push({ type: 'label', x: e.x, y: e.y - 16, text: 'BLOCKED!', color: '#6B737B' });
          }
          events.push({
            type: 'enemy_move',
            enemyId: e.id,
            from: oldPos,
            to: { x: e.x, y: e.y },
            kind: 'charge',
          });
          this.applyFenceCrossings(e, oldPos, { x: e.x, y: e.y }, zappedSet, events);
          if (
            e.alive &&
            !hurtThisTurn &&
            pointToSegmentDist(this.player.x, this.player.y, oldPos.x, oldPos.y, e.x, e.y) <= e.r + PLAYER_R
          ) {
            hurtThisTurn = true;
            this.hitPlayer(events);
          }
        }
      } else if (intent.kind === 'charge_aim') {
        if (inBlot) {
          e.dartCharging = false;
          this.modTriggers++;
          events.push({ type: 'label', x: e.x, y: e.y - 16, text: 'SLOWED!', color: '#D99B26' });
        } else {
          e.dartCharging = true;
        }
      } else if (intent.kind === 'slam') {
        const rawEnd = {
          x: oldPos.x + Math.cos(intent.angle) * BOSS_SLAM_LEN,
          y: oldPos.y + Math.sin(intent.angle) * BOSS_SLAM_LEN,
        };
        const clipped = clipSegmentByPillars(oldPos, rawEnd, 14, this.pillars);
        const end = clipped.end;
        const lungeDist = Math.min(20, dist(oldPos.x, oldPos.y, end.x, end.y));
        const lunge = resolvePillarCollision(
          oldPos.x + Math.cos(intent.angle) * lungeDist,
          oldPos.y + Math.sin(intent.angle) * lungeDist,
          e.r,
          this.pillars
        );
        e.x = lunge.x;
        e.y = lunge.y;
        e.bossNextSlam = false;
        events.push({ type: 'enemy_move', enemyId: e.id, from: oldPos, to: lunge, kind: 'slam' });
        events.push({ type: 'shockwave', x: lunge.x, y: lunge.y, r: 58, color: 'plum' });
        if (clipped.blocked) {
          events.push({ type: 'pillar_block', x: end.x, y: end.y, enemyId: e.id });
        }
        if (
          !hurtThisTurn &&
          pointToSegmentDist(this.player.x, this.player.y, oldPos.x, oldPos.y, end.x, end.y) <=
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
          const pos = resolvePillarCollision(e.x + Math.cos(a) * 52, e.y + Math.sin(a) * 52, 12, this.pillars);
          const mini = makeEnemy(this.nextId++, 'mini_orb', pos.x, pos.y, this.rng);
          this.enemies.push(mini);
          events.push({ type: 'enemy_spawn', enemyId: mini.id, x: mini.x, y: mini.y, kind: 'mini_orb' });
        }
      }
    }

    // Expire fences, blots, and tethers
    for (const f of this.fences) f.turnsLeft--;
    this.fences = this.fences.filter((f) => f.turnsLeft > 0);
    for (const b of this.blots) b.turnsLeft--;
    this.blots = this.blots.filter((b) => b.turnsLeft > 0);
    for (const t of this.tethers) t.turnsLeft--;
    this.tethers = this.tethers.filter(
      (t) =>
        t.turnsLeft > 0 &&
        this.enemies.some((e) => e.id === t.aId && e.alive) &&
        this.enemies.some((e) => e.id === t.bId && e.alive)
    );

    this.separateEnemies();

    if (this.hp <= 0 && !this.cozy) {
      this.hp = 0;
      this.phase = 'lost';
      events.push({ type: 'run_end', won: false });
      return events;
    }

    if (this.checkRoomClear(events)) {
      return events;
    }

    this.recomputeIntents();
    return events;
  }

  /** Convenience synchronous full-turn resolver used by headless simulation & tests. */
  submitStroke(rawPts: readonly Vec2[]): StrokeResult {
    const res = this.beginPlayerStroke(rawPts);
    if (res.enemyTurnPending) {
      const enemyEvents = this.resolvePendingEnemyTurn();
      return {
        ...res,
        enemyTurnPending: false,
        events: [...res.events, ...enemyEvents],
      };
    }
    return res;
  }

  private hitPlayer(events: LoopEvent[]): void {
    if (this.playerShield) {
      this.playerShield = false;
      events.push({ type: 'shield_block', x: this.player.x, y: this.player.y });
      events.push({ type: 'label', x: this.player.x, y: this.player.y - 26, text: 'BLOCKED!', color: '#257A57' });
      return;
    }
    if (this.cozy) {
      this.hp = Math.max(1, this.hp - 1);
      events.push({ type: 'player_hurt', x: this.player.x, y: this.player.y, hp: this.hp });
      return;
    }
    this.hp = Math.max(0, this.hp - 1);
    events.push({ type: 'player_hurt', x: this.player.x, y: this.player.y, hp: this.hp });
  }
}

export { LOOP_UPGRADES };
