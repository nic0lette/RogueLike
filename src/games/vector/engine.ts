import { clamp, dist, lerp } from '../../core/juice';
import { createRNG, normalizeSeedCode, type PRNG } from '../../core/prng';
import type { RouteOption, UpgradeDef, UpgradeOffer } from '../../core/types';
import {
  STARTER_VECTOR_MODS,
  VECTOR_ROUTE_MAP,
  VECTOR_UPGRADE_MAP,
  getVectorUpgrade,
  pickVectorBossRoutes,
  pickVectorRoutes,
  rollVectorDraft,
} from './upgrades';

// Logical world is 390×560; arena sits cleanly inside with room for the ceramic frame rail.
export const ARENA = {
  x: 18,
  y: 24,
  w: 354,
  h: 512,
  r: 22,
  right: 372,
  bottom: 536,
  cx: 195,
  cy: 280,
} as const;

export const TOTAL_STAGES = 7;
export const PLAYER_R = 13;
export const MINI_ORB_R = 7;
export const GEM_R = 10;
export const CHIME_R = 13;
export const PEDESTAL_R = 13;
export const MIN_DRAG_PX = 14;
export const MAX_DRAG_PX = 115;
export const MIN_LAUNCH_SPEED = 220;
export const MAX_LAUNCH_SPEED = 720;
export const MAX_SPEED = 790;
export const PLAYER_DRAG_BASE = 0.28;
export const ENEMY_DRAG_BASE = 0.24;
export const WALL_RESTITUTION = 0.97;
export const POWER_HIT_SPEED = 410;
export const BANK_POWER_MIN_SPEED = 165;
export const SOFT_DAMP_START = 3.2;
export const MAX_SHOT_SECONDS = 5.0;
export const SETTLE_SPEED = 18;
export const SUBSTEPS = 4;
export const WALL_SLAM_SPEED = 125;
export const SPIKE_WALL_SLAM_SPEED = 100;
export const BOSS_SPIKE_SLAM_SPEED = 90;
export const OVERTIME_ESCALATE_TURN = 9;
export const OVERTIME_DAMAGE_TURN = 12;

const MAX_SECONDARY_ORBS = 22;
const MAX_EMBERS = 20;
const MAX_PORTAL_WARPS = 4;
const MAX_ORB_PORTAL_WARPS = 2;

export type VectorPhase =
  | 'aim'
  | 'shot'
  | 'boomerang'
  | 'rest_settle'
  | 'enemy_turn'
  | 'offer_upgrade'
  | 'offer_route'
  | 'ended';

export type WallSide = 'top' | 'bottom' | 'left' | 'right';

export type EnemyKind = 'stepper' | 'block' | 'charger' | 'sniper' | 'splitter' | 'bomber' | 'boss';

export const BOMB_R = 12;
export const RELAY_R = 13;

export interface FuseBomb {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  fuse: number;
  alive: boolean;
  hitFlash: number;
  phase: number;
  armed: boolean;
}

export interface ChargeRelay {
  id: number;
  x: number;
  y: number;
  r: number;
  alive: boolean;
  phase: number;
  bossId: number;
  armed: boolean;
}

export interface OrbitSpec {
  cx: number;
  cy: number;
  orbitR: number;
  angle: number;
  speed: number;
}

export interface Pocket {
  id: string;
  x: number;
  y: number;
  r: number;
  nx: number;
  ny: number;
  isCorner: boolean;
  isInterior?: boolean;
}

export interface Obstacle {
  id: number;
  kind: 'bumper' | 'pillar';
  x: number;
  y: number;
  r: number;
  temp: boolean;
  ttl: number;
  pulse: number;
  orbit?: OrbitSpec;
}

export interface ChimePeg {
  id: number;
  x: number;
  y: number;
  r: number;
  noteIdx: number;
  pingFlash: number;
  orbit?: OrbitSpec;
}

export interface BoostLane {
  id: number;
  x: number;
  y: number;
  len: number;
  w: number;
  angle: number;
  dirX: number;
  dirY: number;
}

export interface BonusPedestal {
  id: number;
  x: number;
  y: number;
  r: number;
  collected: boolean;
  phase: number;
}

export interface PopGem {
  id: number;
  x: number;
  y: number;
  r: number;
  alive: boolean;
  phase: number;
}

export interface EmberMine {
  id: number;
  x: number;
  y: number;
  r: number;
  alive: boolean;
  age: number;
}

export interface GravityWell {
  id: number;
  x: number;
  y: number;
  r: number;
  ttl: number;
}

export interface EnemyIntent {
  type:
    | 'stunned'
    | 'step'
    | 'charge'
    | 'boss_charge'
    | 'laser'
    | 'radial'
    | 'overload_charge'
    | 'scorch_barrage'
    | 'toss_bomb';
  targetX: number;
  targetY: number;
  dirX: number;
  dirY: number;
  dashLen?: number;
  bouncePoint?: { x: number; y: number };
  scorchWalls?: WallSide[];
  relayCount?: number;
  bombTarget?: { x: number; y: number };
  summon?: boolean;
  summonKind?: 'stepper' | 'sniper';
  summonPos?: { x: number; y: number };
  rays?: { dirX: number; dirY: number; endX: number; endY: number }[];
}

export interface VectorEnemy {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hp: number;
  maxHp: number;
  isMini: boolean;
  stunned: boolean;
  disrupted: boolean;
  hasFrontArmor: boolean;
  armorAngle: number;
  linked: boolean;
  alive: boolean;
  hitFlash: number;
  squash: number;
  squashAngle: number;
  eyeAngle: number;
  shieldAngle: number;
  shieldOrbitR: number;
  shieldR: number;
  shieldBrokenTurns: [number, number];
  wallSlamCd: number;
  intent: EnemyIntent | null;
}

export interface VectorOrb {
  id: number;
  kind: 'echo' | 'ghost' | 'mini' | 'chime' | 'bead';
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  bounces: number;
  portalWarps: number;
  distSinceEmber: number;
  wallBeams: number;
  splitDone: boolean;
}

export interface PlayerPuck {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  bounces: number;
  wallBounces: number;
  portalWarps: number;
  wallBeams: number;
  splitDone: boolean;
  secondWindUsed: boolean;
  bankPulseCharge: number;
  bumperWakeUsed: boolean;
  distSinceEmber: number;
  squash: number;
  squashAngle: number;
  hitFlash: number;
  tetherCd: number;
}

export interface WakeLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  ttl: number;
  maxTtl: number;
}

export interface PreviewPoint {
  x: number;
  y: number;
  warpBreak?: boolean;
  warpResume?: boolean;
}

export interface ShotPreview {
  points: PreviewPoint[];
  bouncePoints: { x: number; y: number; kind: 'wall' | 'bumper' | 'pillar' | 'warp' | 'shield' | 'scorch' }[];
  mirrorPoints: PreviewPoint[] | null;
  hitTarget: {
    id: number;
    x: number;
    y: number;
    r: number;
    kind: EnemyKind;
    phaseThrough: boolean;
    predictedDmg: number;
    isLethal: boolean;
    isBankShot: boolean;
    impactSpeed: number;
  } | null;
  knockback: {
    x: number;
    y: number;
    dx: number;
    dy: number;
    len: number;
    path: { x: number; y: number }[];
    outcome: 'void' | 'domino' | 'gem' | 'slam' | 'open';
  } | null;
  gemHits: { x: number; y: number; r: number }[];
  relayHits: { x: number; y: number; r: number }[];
  bombHit: {
    id: number;
    x: number;
    y: number;
    path: { x: number; y: number }[];
    outcome: 'defuse' | 'enemy' | 'open';
  } | null;
  scorchedHit: boolean;
  armorBlocked: boolean;
  pedestalHit: boolean;
  boomArc: { x: number; y: number }[] | null;
  restRings: { kind: 'magnet' | 'repulse'; x: number; y: number; r: number }[];
  restInDanger: boolean;
  ghostBumper: { x: number; y: number; r: number } | null;
  bankPulseMarks: { x: number; y: number; charge: number }[];
  postHitPoints: PreviewPoint[];
  restCertain: boolean;
  endX: number;
  endY: number;
  power01: number;
}

export type VectorEvent =
  | { type: 'launch'; x: number; y: number; angle: number; power: number }
  | { type: 'wall_bounce'; x: number; y: number; speed: number; warp: boolean }
  | { type: 'bumper_hit'; x: number; y: number; pinball: boolean; shield?: boolean }
  | {
      type: 'enemy_hit';
      x: number;
      y: number;
      enemyId: number;
      kind: EnemyKind;
      dmg: number;
      powerHit: boolean;
      bankShot?: boolean;
      combo: number;
      angle: number;
    }
  | { type: 'enemy_ko'; x: number; y: number; enemyId: number; kind: EnemyKind; source: string; combo: number; isVoid: boolean }
  | { type: 'domino_hit'; x: number; y: number; fused: boolean }
  | { type: 'gem_pop'; x: number; y: number; combo: number }
  | { type: 'chime_ping'; x: number; y: number; noteIdx: number }
  | { type: 'pedestal_hit'; x: number; y: number }
  | { type: 'boost_pad'; x: number; y: number }
  | { type: 'ember_pop'; x: number; y: number }
  | { type: 'shield_crack'; x: number; y: number }
  | { type: 'friendly_fire'; x: number; y: number }
  | { type: 'shockwave'; x: number; y: number; r: number; color: string; label?: string }
  | { type: 'beam'; x1: number; y1: number; x2: number; y2: number; color: string; width: number; isEnemy?: boolean }
  | { type: 'tether'; x1: number; y1: number; x2: number; y2: number; color: string }
  | { type: 'mod_trigger'; modId: string; label: string; x: number; y: number }
  | { type: 'player_hurt'; x: number; y: number; guardBlocked: boolean; cozySaved: boolean }
  | { type: 'guard_gain'; x: number; y: number }
  | { type: 'stage_clear'; stage: number; isEncore: boolean }
  | { type: 'run_end'; won: boolean; isEncore: boolean }
  | { type: 'overtime'; x: number; y: number }
  | { type: 'bomb_hit'; x: number; y: number }
  | { type: 'bomb_defuse'; x: number; y: number }
  | { type: 'bomb_explode'; x: number; y: number; r: number; hitPlayer: boolean }
  | { type: 'relay_break'; x: number; y: number; remaining: number }
  | { type: 'overload_broken'; x: number; y: number }
  | { type: 'scorch_burn'; x: number; y: number; isPlayer: boolean }
  | { type: 'armor_block'; x: number; y: number }
  | { type: 'flank_hit'; x: number; y: number }
  | { type: 'sniper_disrupt'; x: number; y: number };

export interface VectorStats {
  kills: number;
  voidFalls: number;
  wallBounces: number;
  dominoHits: number;
  modTriggers: number;
  chimePings: number;
  pedestalsCollected: number;
  bestChain: number;
  damageTaken: number;
}

export interface VectorSimOptions {
  onEvent?: (ev: VectorEvent) => void;
  onOfferUpgrades?: (choices: UpgradeOffer[], subtitle?: string) => void;
  onOfferRoutes?: (routes: RouteOption[], subtitle?: string) => void;
  onRunEnd?: (won: boolean) => void;
}

interface EnemyTurnAction {
  enemyId: number;
  startX: number;
  startY: number;
  bouncePoint: { x: number; y: number } | null;
  targetX: number;
  targetY: number;
  intent: EnemyIntent;
  crashEnemyId: number | null;
  pillarCrash: boolean;
  fired: boolean;
  hitChecked: boolean;
}

function normalize(dx: number, dy: number): { x: number; y: number; d: number } {
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return { x: 0, y: -1, d: 0 };
  return { x: dx / d, y: dy / d, d };
}

function wrapAngle(a: number): number {
  let out = a;
  while (out > Math.PI) out -= Math.PI * 2;
  while (out < -Math.PI) out += Math.PI * 2;
  return out;
}

function enemyMass(kind: EnemyKind): number {
  return kind === 'boss' ? 0.3 : kind === 'block' ? 0.62 : 1.0;
}

function rayCircleIntersect(
  ox: number,
  oy: number,
  dx: number,
  dy: number,
  cx: number,
  cy: number,
  r: number,
  maxDist: number
): number | null {
  const fx = ox - cx;
  const fy = oy - cy;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  let disc = b * b - 4 * c;
  if (disc < 0) return null;
  disc = Math.sqrt(disc);
  const t1 = (-b - disc) / 2;
  if (t1 >= 0.5 && t1 <= maxDist) return t1;
  const t2 = (-b + disc) / 2;
  if (t2 >= 0.5 && t2 <= maxDist) return t2;
  return null;
}

function pointToSegmentDist(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len2 = dx * dx + dy * dy;
  if (len2 < 1e-4) return dist(px, py, x1, y1);
  const t = clamp(((px - x1) * dx + (py - y1) * dy) / len2, 0, 1);
  return dist(px, py, x1 + dx * t, y1 + dy * t);
}

function pointInBoostLane(px: number, py: number, lane: BoostLane, pad = 4): boolean {
  const dx = px - lane.x;
  const dy = py - lane.y;
  const along = dx * lane.dirX + dy * lane.dirY;
  const across = dx * -lane.dirY + dy * lane.dirX;
  return Math.abs(along) <= lane.len * 0.5 + pad && Math.abs(across) <= lane.w * 0.5 + pad;
}

function buildPockets(archetypeId: string, isBoss = false): Pocket[] {
  const cr = archetypeId === 'six_pockets' ? 34 : archetypeId === 'center_pit' ? 24 : 26;
  const s = Math.SQRT1_2;
  const pockets: Pocket[] = [
    { id: 'TL', x: ARENA.x, y: ARENA.y, r: cr, nx: s, ny: s, isCorner: true },
    { id: 'TR', x: ARENA.right, y: ARENA.y, r: cr, nx: -s, ny: s, isCorner: true },
    { id: 'BL', x: ARENA.x, y: ARENA.bottom, r: cr, nx: s, ny: -s, isCorner: true },
    { id: 'BR', x: ARENA.right, y: ARENA.bottom, r: cr, nx: -s, ny: -s, isCorner: true },
  ];
  if (archetypeId === 'six_pockets') {
    pockets.push(
      { id: 'ML', x: ARENA.x, y: ARENA.cy, r: 25, nx: 1, ny: 0, isCorner: false },
      { id: 'MR', x: ARENA.right, y: ARENA.cy, r: 25, nx: -1, ny: 0, isCorner: false }
    );
  } else if (archetypeId === 'center_pit') {
    if (isBoss) {
      pockets.push(
        { id: 'ML', x: ARENA.x, y: ARENA.cy, r: 24, nx: 1, ny: 0, isCorner: false },
        { id: 'MR', x: ARENA.right, y: ARENA.cy, r: 24, nx: -1, ny: 0, isCorner: false }
      );
    } else {
      pockets.push({
        id: 'CENTER',
        x: ARENA.cx,
        y: ARENA.cy - 14,
        r: 38,
        nx: 0,
        ny: 1,
        isCorner: false,
        isInterior: true,
      });
    }
  }
  return pockets;
}

export class VectorSim {
  seedCode = 'VEC001';
  rng: PRNG = createRNG('VEC001');
  phase: VectorPhase = 'aim';
  stage = 1;
  isEncore = false;
  cozy = false;
  roomArchetype = 'classic';
  starterModId: string | null = null;
  bonusChime = false;
  bonusGem = false;

  hp = 5;
  maxHp = 5;
  tempShields = 0;
  stageCushionProcs = 0;

  upgrades: string[] = [];
  upgradeSet = new Set<string>();
  draftOptions: UpgradeOffer[] = [];
  routeOptions: RouteOption[] = [];

  turns = 0;
  stageTurn = 0;
  turnChain = 0;
  turnChimeIdx = 0;
  bossPhaseTick = 0;
  private bossOverloadBrokenThisCycle = false;
  shotTime = 0;
  maxShotSeconds = 0;
  won = false;
  time = 0;

  player: PlayerPuck = this.makePlayer(ARENA.cx, ARENA.bottom - 76);
  startPos: { x: number; y: number } = { x: ARENA.cx, y: ARENA.bottom - 76 };
  orbs: VectorOrb[] = [];
  echoOrigin: { x: number; y: number; vx: number; vy: number } = { x: ARENA.cx, y: ARENA.bottom - 76, vx: 0, vy: 0 };
  echoSpawnDelay = -1;

  pockets: Pocket[] = buildPockets('classic');
  obstacles: Obstacle[] = [];
  chimes: ChimePeg[] = [];
  boostLanes: BoostLane[] = [];
  pedestals: BonusPedestal[] = [];
  gems: PopGem[] = [];
  bombs: FuseBomb[] = [];
  relays: ChargeRelay[] = [];
  scorchedWalls: WallSide[] = [];
  embers: EmberMine[] = [];
  gravityWells: GravityWell[] = [];
  enemies: VectorEnemy[] = [];
  wakeLines: WakeLine[] = [];
  private playerScorchedThisShot = false;

  orbiterAngle = 0;
  private orbiterCds = new Map<number, number>();
  private pairCds = new Map<string, number>();
  private chimeCds = new Map<string, number>();
  private boostCds = new Map<string, number>();
  private draftPulled = new Set<number>();
  private spawnedTempBumperId = -1;
  private tempBumperGrace = 0;
  private turnOrbsSpawned = 0;
  private nextId = 1;
  private allClearTimer = -1;
  private pendingRepulsorBlast = false;
  private distSinceBoomEmber = 0;
  private lastBoomPos = { x: 0, y: 0 };

  // Boomerang rest animation
  private boomFrom = { x: 0, y: 0 };
  private boomTo = { x: 0, y: 0 };
  private boomTimer = 0;
  private boomDuration = 0.22;
  private boomSwept = new Set<number>();

  // Rest settle timer
  private restTimer = 0;

  // Enemy turn state
  enemyTurnTimer = 0;
  enemyTurnDuration = 0.44;
  private enemyTurnDamageDone = 0;
  private enemyBombIds: number[] = [];
  private enemyBombsTicked = false;
  private enemyActions: EnemyTurnAction[] = [];

  // Pending spawns (splitter minis / boss summons)
  private pendingMinis: { x: number; y: number; vx: number; vy: number; kind?: 'stepper' | 'sniper'; hp?: number }[] = [];

  stats: VectorStats = this.freshStats();
  private opts: VectorSimOptions;

  constructor(opts: VectorSimOptions = {}) {
    this.opts = opts;
    this.startNewRun('VEC001', false);
  }

  private freshStats(): VectorStats {
    return {
      kills: 0,
      voidFalls: 0,
      wallBounces: 0,
      dominoHits: 0,
      modTriggers: 0,
      chimePings: 0,
      pedestalsCollected: 0,
      bestChain: 0,
      damageTaken: 0,
    };
  }

  private makePlayer(x: number, y: number): PlayerPuck {
    return {
      x,
      y,
      vx: 0,
      vy: 0,
      r: PLAYER_R,
      bounces: 0,
      wallBounces: 0,
      portalWarps: 0,
      wallBeams: 0,
      splitDone: false,
      secondWindUsed: false,
      bankPulseCharge: 0,
      bumperWakeUsed: false,
      distSinceEmber: 0,
      squash: 0,
      squashAngle: 0,
      hitFlash: 0,
      tetherCd: 0,
    };
  }

  private emit(ev: VectorEvent): void {
    this.opts.onEvent?.(ev);
  }

  private emitMod(modId: string, label: string, x: number, y: number): void {
    this.stats.modTriggers++;
    this.emit({ type: 'mod_trigger', modId, label, x, y });
  }

  has(id: string): boolean {
    return this.upgradeSet.has(id);
  }

  livingEnemies(): VectorEnemy[] {
    return this.enemies.filter((e) => e.alive && e.hp > 0);
  }

  getActiveUpgradeDefs(): UpgradeDef[] {
    return this.upgrades
      .map((id) => VECTOR_UPGRADE_MAP[id])
      .filter((u): u is UpgradeDef => Boolean(u));
  }

  isBossStage(stage = this.stage): boolean {
    return stage === TOTAL_STAGES || (stage > TOTAL_STAGES && stage % 5 === 2);
  }

  getAllBossShields(boss: VectorEnemy): { x: number; y: number; r: number; index: 0 | 1; broken: boolean; turnsLeft: number }[] {
    return [
      {
        x: boss.x + Math.cos(boss.shieldAngle) * boss.shieldOrbitR,
        y: boss.y + Math.sin(boss.shieldAngle) * boss.shieldOrbitR,
        r: boss.shieldR,
        index: 0,
        broken: boss.shieldBrokenTurns[0] > 0,
        turnsLeft: boss.shieldBrokenTurns[0],
      },
      {
        x: boss.x + Math.cos(boss.shieldAngle + Math.PI) * boss.shieldOrbitR,
        y: boss.y + Math.sin(boss.shieldAngle + Math.PI) * boss.shieldOrbitR,
        r: boss.shieldR,
        index: 1,
        broken: boss.shieldBrokenTurns[1] > 0,
        turnsLeft: boss.shieldBrokenTurns[1],
      },
    ];
  }

  getBossShieldPositions(boss: VectorEnemy): { x: number; y: number; r: number; index: 0 | 1 }[] {
    return this.getAllBossShields(boss)
      .filter((s) => !s.broken)
      .map(({ x, y, r, index }) => ({ x, y, r, index }));
  }

  getBossCoverBlockers(): { x: number; y: number; r: number }[] {
    const blockers: { x: number; y: number; r: number }[] = [];
    for (const o of this.obstacles) {
      if (o.kind === 'pillar') blockers.push({ x: o.x, y: o.y, r: o.r });
    }
    for (const e of this.enemies) {
      if (e.alive && e.kind === 'block') blockers.push({ x: e.x, y: e.y, r: e.r });
    }
    return blockers;
  }

  isPointShieldedFromBoss(boss: VectorEnemy, px: number, py: number): boolean {
    const dx = px - boss.x;
    const dy = py - boss.y;
    const d = Math.hypot(dx, dy);
    if (d < boss.r + 4) return false;
    const dirX = dx / d;
    const dirY = dy / d;
    for (const b of this.getBossCoverBlockers()) {
      const pad = b.r + 2;
      const t = rayCircleIntersect(boss.x, boss.y, dirX, dirY, b.x, b.y, pad, d - 4);
      if (t !== null && t > 1) return true;
    }
    return false;
  }

  getOrbitSatellitePos(): { x: number; y: number; r: number } {
    return {
      x: this.player.x + Math.cos(this.orbiterAngle) * (this.player.r + 22),
      y: this.player.y + Math.sin(this.orbiterAngle) * (this.player.r + 22),
      r: 7,
    };
  }

  getOvertimeTurnsLeft(): number {
    return Math.max(0, OVERTIME_DAMAGE_TURN - this.stageTurn);
  }

  private getPlayerDragBase(): number {
    return this.roomArchetype === 'six_pockets' ? 0.36 : PLAYER_DRAG_BASE;
  }

  private getEnemyDragBase(): number {
    return this.roomArchetype === 'six_pockets' ? 0.34 : ENEMY_DRAG_BASE;
  }

  private getBumperRestitution(hasPinballCoil: boolean): number {
    if (this.roomArchetype === 'pinball') return hasPinballCoil ? 1.26 : 1.22;
    return hasPinballCoil ? 1.16 : 1.08;
  }

  private getEnemyBumperRestitution(): number {
    return this.roomArchetype === 'pinball' ? 1.3 : 1.16;
  }

  private getBoostAccelMult(): number {
    return this.roomArchetype === 'speed_track' ? 1.3 : 1.0;
  }

  private deflectFromInteriorPockets(tx: number, ty: number, r: number): { x: number; y: number } {
    let x = tx;
    let y = ty;
    for (const pkt of this.pockets) {
      if (!pkt.isInterior) continue;
      const dx = x - pkt.x;
      const dy = y - pkt.y;
      const d = Math.hypot(dx, dy);
      const minD = pkt.r + r + 6;
      if (d < minD) {
        const n = d > 1e-4 ? { x: dx / d, y: dy / d } : { x: 0, y: 1 };
        x = clamp(pkt.x + n.x * minD, ARENA.x + r + 6, ARENA.right - r - 6);
        y = clamp(pkt.y + n.y * minD, ARENA.y + r + 6, ARENA.bottom - r - 6);
      }
    }
    return { x, y };
  }

  private bounceOffPockets(body: { x: number; y: number; vx: number; vy: number; r: number }): void {
    for (const pkt of this.pockets) {
      const dx = body.x - pkt.x;
      const dy = body.y - pkt.y;
      const d = Math.hypot(dx, dy);
      if (pkt.isInterior) {
        if (d < pkt.r + body.r && d > 1e-4) {
          const nx = dx / d;
          const ny = dy / d;
          const dot = body.vx * nx + body.vy * ny;
          if (dot < 0) {
            body.vx = (body.vx - 2 * dot * nx) * WALL_RESTITUTION;
            body.vy = (body.vy - 2 * dot * ny) * WALL_RESTITUTION;
          }
          body.x = pkt.x + nx * (pkt.r + body.r + 0.6);
          body.y = pkt.y + ny * (pkt.r + body.r + 0.6);
        }
      } else if (d < pkt.r + body.r * 0.55) {
        const dot = body.vx * pkt.nx + body.vy * pkt.ny;
        if (dot < 0) {
          body.vx = (body.vx - 2 * dot * pkt.nx) * WALL_RESTITUTION;
          body.vy = (body.vy - 2 * dot * pkt.ny) * WALL_RESTITUTION;
        }
        body.x = pkt.x + pkt.nx * (pkt.r + body.r * 0.65);
        body.y = pkt.y + pkt.ny * (pkt.r + body.r * 0.65);
      }
    }
  }

  startNewRun(seedCode?: string, cozy = false, skipStarterMod = false): void {
    this.seedCode = normalizeSeedCode(seedCode);
    this.rng = createRNG(this.seedCode);
    this.cozy = Boolean(cozy);
    this.stage = 1;
    this.isEncore = false;
    this.won = false;
    this.roomArchetype = 'classic';
    this.starterModId = null;
    this.bonusChime = false;
    this.bonusGem = false;
    this.hp = 5;
    this.maxHp = 5;
    this.tempShields = 0;
    this.stageCushionProcs = 0;
    this.upgrades = [];
    this.upgradeSet.clear();
    this.draftOptions = [];
    this.routeOptions = [];
    this.turns = 0;
    this.stageTurn = 0;
    this.turnChain = 0;
    this.shotTime = 0;
    this.maxShotSeconds = 0;
    this.allClearTimer = -1;
    this.pendingRepulsorBlast = false;
    this.bombs = [];
    this.relays = [];
    this.bossOverloadBrokenThisCycle = false;
    this.scorchedWalls = [];
    this.playerScorchedThisShot = false;
    this.nextId = 1;
    this.stats = this.freshStats();

    if (!skipStarterMod) {
      const starter = this.rng.pick(STARTER_VECTOR_MODS);
      this.starterModId = starter;
      this.upgradeSet.add(starter);
      this.upgrades.push(starter);
    }

    this.setupStage();
  }

  setCozy(cozy: boolean): void {
    this.cozy = Boolean(cozy);
    if (this.cozy && this.phase !== 'ended') {
      this.hp = Math.max(this.hp, this.maxHp);
    }
  }

  forceAddUpgrade(id: string): void {
    if (!getVectorUpgrade(id)) return;
    if (!this.upgradeSet.has(id)) {
      this.upgradeSet.add(id);
      this.upgrades.push(id);
    }
  }

  applyUpgrade(id: string): void {
    if (this.phase !== 'offer_upgrade') return;
    const valid = getVectorUpgrade(id) && !this.upgradeSet.has(id);
    const chosenId = valid ? id : this.draftOptions[0]?.id;
    if (chosenId && !this.upgradeSet.has(chosenId)) {
      this.upgradeSet.add(chosenId);
      this.upgrades.push(chosenId);
    }
    this.draftOptions = [];
    this.openRouteOffer();
  }

  chooseRoute(routeId: string): void {
    if (this.phase !== 'offer_route') return;
    const valid = VECTOR_ROUTE_MAP[routeId] && this.routeOptions.some((r) => r.id === routeId);
    const chosen = valid ? VECTOR_ROUTE_MAP[routeId] : this.routeOptions[0] ?? VECTOR_ROUTE_MAP.pinball;
    this.roomArchetype = chosen.id;
    this.routeOptions = [];

    if (chosen.id === 'boss_vault_heal') {
      this.roomArchetype = 'boss_vault';
      this.hp = Math.min(this.maxHp, this.hp + 2);
      this.bonusGem = true;
    } else if (chosen.id === 'boss_vault_guard') {
      this.roomArchetype = 'boss_vault';
      this.tempShields = Math.min(2, this.tempShields + 2);
      this.bonusChime = true;
      this.emit({ type: 'guard_gain', x: this.player.x, y: this.player.y });
    } else if (chosen.id === 'pinball' || chosen.id === 'orbital') {
      this.tempShields = Math.min(1, this.tempShields + 1);
      this.emit({ type: 'guard_gain', x: this.player.x, y: this.player.y });
    } else if (chosen.id === 'center_pit' || chosen.id === 'six_pockets') {
      this.hp = Math.min(this.maxHp, this.hp + 1);
    } else if (chosen.id === 'speed_track') {
      this.bonusChime = true;
    } else if (chosen.id === 'alley') {
      this.bonusChime = true;
      this.bonusGem = true;
    }

    this.stage += 1;
    this.setupStage();
  }

  continueEncore(): void {
    if (this.phase !== 'ended' || !this.won) return;
    this.isEncore = true;
    this.won = false;
    this.openUpgradeOrRouteOffer();
  }

  private openUpgradeOrRouteOffer(): void {
    const draft = rollVectorDraft(this.upgrades, this.rng);
    if (draft.length > 0) {
      this.draftOptions = draft;
      this.phase = 'offer_upgrade';
      const label = this.isEncore ? `Encore Stage ${this.stage} cleared!` : `Stage ${this.stage} cleared!`;
      this.opts.onOfferUpgrades?.(draft, `${label} Pick 1 rule-bending mod.`);
    } else {
      this.openRouteOffer();
    }
  }

  private openRouteOffer(): void {
    const nextStage = this.stage + 1;
    const isNextBoss = this.isBossStage(nextStage);
    const routes = isNextBoss ? pickVectorBossRoutes() : pickVectorRoutes(this.roomArchetype, this.rng);
    this.routeOptions = routes;
    this.phase = 'offer_route';
    const subtitle = isNextBoss
      ? `Stage ${nextStage}: Enter The Hex Vault! Choose your prep bonus.`
      : `Choose Stage ${nextStage} arena layout & bonus.`;
    this.opts.onOfferRoutes?.(routes, subtitle);
  }

  private makeObstacle(
    kind: 'bumper' | 'pillar',
    x: number,
    y: number,
    r: number,
    temp = false,
    ttl = 99,
    orbit?: OrbitSpec
  ): Obstacle {
    return {
      id: this.nextId++,
      kind,
      x: orbit ? x : Math.round(x),
      y: orbit ? y : Math.round(y),
      r,
      temp,
      ttl,
      pulse: 0,
      orbit,
    };
  }

  private makeChime(x: number, y: number, noteIdx: number, orbit?: OrbitSpec): ChimePeg {
    return {
      id: this.nextId++,
      x: orbit ? x : Math.round(x),
      y: orbit ? y : Math.round(y),
      r: CHIME_R,
      noteIdx: noteIdx % 8,
      pingFlash: 0,
      orbit,
    };
  }

  private makeBoostLane(x: number, y: number, angle: number, len = 88, w = 26): BoostLane {
    return {
      id: this.nextId++,
      x: Math.round(x),
      y: Math.round(y),
      len,
      w,
      angle,
      dirX: Math.cos(angle),
      dirY: Math.sin(angle),
    };
  }

  private makeGem(x: number, y: number): PopGem {
    return {
      id: this.nextId++,
      x: Math.round(x),
      y: Math.round(y),
      r: GEM_R,
      alive: true,
      phase: this.rng.float(0, Math.PI * 2),
    };
  }

  private makeEnemySpec(kind: EnemyKind, isMini = false): { r: number; hp: number } {
    const encoreBonus = this.stage >= 8 ? Math.min(3, Math.floor((this.stage - 6) / 2)) : 0;
    switch (kind) {
      case 'stepper':
        return { r: isMini ? 10 : 14, hp: isMini ? 1 : (this.stage >= 5 ? 4 : 3) + encoreBonus };
      case 'block':
        return { r: 18, hp: (this.stage >= 5 ? 6 : 5) + Math.floor(encoreBonus / 2) };
      case 'charger':
        return { r: 15, hp: (this.stage >= 4 ? 5 : 4) + encoreBonus };
      case 'sniper':
        return { r: 14, hp: (this.stage >= 5 ? 3 : 2) + Math.floor(encoreBonus / 2) };
      case 'splitter':
        return { r: 15, hp: (this.stage >= 4 ? 5 : 4) + encoreBonus };
      case 'bomber':
        return { r: 14, hp: (this.stage >= 6 ? 4 : 3) + Math.floor(encoreBonus / 2) };
      case 'boss': {
        const encoreBoss = this.stage > TOTAL_STAGES ? Math.floor((this.stage - TOTAL_STAGES) / 5 + 1) * 6 : 0;
        return { r: 26, hp: 28 + encoreBoss };
      }
    }
  }

  private createEnemy(kind: EnemyKind, x: number, y: number, hpOverride?: number, isMini = false): VectorEnemy {
    const spec = this.makeEnemySpec(kind, isMini);
    const hp = hpOverride ?? spec.hp;
    return {
      id: this.nextId++,
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      r: spec.r,
      hp,
      maxHp: Math.max(hp, spec.hp),
      isMini,
      stunned: false,
      disrupted: false,
      hasFrontArmor: kind === 'block' && (this.stage >= 3 || this.isBossStage()),
      armorAngle: Math.PI / 2,
      linked: false,
      alive: true,
      hitFlash: 0,
      squash: 0,
      squashAngle: 0,
      eyeAngle: Math.PI / 2,
      shieldAngle: this.rng.float(0, Math.PI * 2),
      shieldOrbitR: kind === 'boss' ? 54 : 0,
      shieldR: kind === 'boss' ? 10.5 : 0,
      shieldBrokenTurns: [0, 0],
      wallSlamCd: 0,
      intent: null,
    };
  }

  private clearOfGeometry(x: number, y: number, r: number, minGap = 20): boolean {
    if (x - r < ARENA.x + minGap || x + r > ARENA.right - minGap) return false;
    if (y - r < ARENA.y + minGap || y + r > ARENA.bottom - minGap) return false;
    for (const p of this.pockets) {
      if (dist(x, y, p.x, p.y) < p.r + r + minGap * 0.75) return false;
    }
    for (const o of this.obstacles) {
      if (dist(x, y, o.x, o.y) < o.r + r + minGap) return false;
    }
    return true;
  }

  private findClearSpot(prefX: number, prefY: number, r: number, minGap = 12): { x: number; y: number } {
    const clampedX = clamp(prefX, ARENA.x + r + minGap, ARENA.right - r - minGap);
    const clampedY = clamp(prefY, ARENA.y + r + minGap, ARENA.bottom - r - minGap);
    if (
      this.clearOfGeometry(clampedX, clampedY, r, minGap) &&
      this.enemies.every((e) => !e.alive || dist(clampedX, clampedY, e.x, e.y) >= e.r + r + 8) &&
      dist(clampedX, clampedY, this.player.x, this.player.y) >= this.player.r + r + 20
    ) {
      return { x: Math.round(clampedX), y: Math.round(clampedY) };
    }
    for (let rad = 18; rad <= 120; rad += 18) {
      for (let i = 0; i < 8; i++) {
        const a = (i * Math.PI * 2) / 8;
        const tx = clamp(clampedX + Math.cos(a) * rad, ARENA.x + r + minGap, ARENA.right - r - minGap);
        const ty = clamp(clampedY + Math.sin(a) * rad, ARENA.y + r + minGap, ARENA.bottom - r - minGap);
        if (!this.clearOfGeometry(tx, ty, r, minGap)) continue;
        if (this.enemies.some((e) => e.alive && dist(tx, ty, e.x, e.y) < e.r + r + 8)) continue;
        if (dist(tx, ty, this.player.x, this.player.y) < this.player.r + r + 20) continue;
        return { x: Math.round(tx), y: Math.round(ty) };
      }
    }
    return { x: Math.round(clampedX), y: Math.round(clampedY) };
  }

  private setupStage(): void {
    const stageRng = createRNG(`${this.seedCode}:S${this.stage}:${this.roomArchetype}`);
    this.rng = stageRng;
    this.player = this.makePlayer(ARENA.cx, ARENA.bottom - 76);
    this.startPos = { x: this.player.x, y: this.player.y };
    this.orbs = [];
    this.echoSpawnDelay = -1;
    this.embers = [];
    this.bombs = [];
    this.relays = [];
    this.scorchedWalls = [];
    this.playerScorchedThisShot = false;
    this.gravityWells = [];
    this.wakeLines = [];
    this.pendingMinis = [];
    this.pairCds.clear();
    this.chimeCds.clear();
    this.boostCds.clear();
    this.orbiterCds.clear();
    this.draftPulled.clear();
    this.spawnedTempBumperId = -1;
    this.tempBumperGrace = 0;
    this.stageTurn = 0;
    this.stageCushionProcs = 0;
    this.bossPhaseTick = 0;
    this.bossOverloadBrokenThisCycle = false;
    this.shotTime = 0;
    this.turnChain = 0;
    this.allClearTimer = -1;
    this.pendingRepulsorBlast = false;

    if (this.cozy) {
      this.hp = this.maxHp;
    }

    const archetypeId = this.isBossStage()
      ? 'boss_vault'
      : this.stage === 1
        ? 'classic'
        : this.roomArchetype || 'pinball';
    this.roomArchetype = archetypeId;
    this.pockets = buildPockets(archetypeId, this.isBossStage());
    this.obstacles = [];
    this.chimes = [];
    this.boostLanes = [];
    this.pedestals = [];
    this.gems = [];
    this.enemies = [];

    const ox = ARENA.x;
    const oy = ARENA.y;
    const aw = ARENA.w;

    if (this.isBossStage()) {
      // Dedicated Hex Vault (Pinball Chaos edition):
      // 2 stone pillars for baiting Pillar Crashes, 4 elastic bumpers for wild ricochets,
      // 2 central spine chimes, 2 mid-flank Pop-Gems, and 1 top bank Guard Pedestal.
      this.obstacles.push(
        this.makeObstacle('pillar', ox + 92, oy + 225, 20),
        this.makeObstacle('pillar', ox + aw - 92, oy + 225, 20),
        this.makeObstacle('bumper', ox + 48, oy + 146, 15),
        this.makeObstacle('bumper', ox + aw - 48, oy + 146, 15),
        this.makeObstacle('bumper', ox + 56, oy + 336, 15),
        this.makeObstacle('bumper', ox + aw - 56, oy + 336, 15)
      );
      this.chimes.push(
        this.makeChime(ARENA.cx, oy + 286, 0),
        this.makeChime(ARENA.cx, oy + 392, 2)
      );
      this.gems.push(
        this.makeGem(ox + 62, oy + 195),
        this.makeGem(ox + aw - 62, oy + 195)
      );
      this.pedestals.push({
        id: this.nextId++,
        x: ARENA.cx,
        y: oy + 58,
        r: PEDESTAL_R,
        collected: false,
        phase: 0,
      });

      const boss = this.createEnemy('boss', ARENA.cx, oy + 116);
      this.enemies.push(boss);
      const sSpot = this.findClearSpot(ox + 58, oy + 190, 14, 12);
      this.enemies.push(this.createEnemy('sniper', sSpot.x, sSpot.y, 2));
      const bSpot = this.findClearSpot(ox + aw - 58, oy + 190, 18, 12);
      this.enemies.push(this.createEnemy('block', bSpot.x, bSpot.y, 4));
    } else {
      this.buildStageLayout(archetypeId);
      const roster = this.buildEnemyRoster();
      for (const item of roster) {
        const spec = this.makeEnemySpec(item.kind);
        let placed = false;
        const yMax = item.kind === 'sniper' ? oy + 206 : oy + 292;
        for (let attempt = 0; attempt < 95; attempt++) {
          const x = this.rng.float(ox + 48, ox + aw - 48);
          const y = this.rng.float(oy + 64, yMax);
          if (!this.clearOfGeometry(x, y, spec.r, 15)) continue;
          if (archetypeId === 'orbital' && Math.abs(dist(x, y, ARENA.cx, oy + 246) - 88) < spec.r + 18) continue;
          if (dist(x, y, this.player.x, this.player.y) < 130) continue;
          if (this.enemies.some((e) => dist(x, y, e.x, e.y) < spec.r + e.r + 18)) continue;
          this.enemies.push(this.createEnemy(item.kind, Math.round(x), Math.round(y), item.hp));
          placed = true;
          break;
        }
        if (!placed) {
          const idx = this.enemies.length;
          const fx = clamp(ox + 72 + ((idx * 68) % 210), ox + 46, ox + aw - 46);
          const fy = clamp(oy + 82 + Math.floor(idx / 4) * 56, oy + 60, oy + 236);
          const spot = this.findClearSpot(fx, fy, spec.r, 12);
          this.enemies.push(this.createEnemy(item.kind, spot.x, spot.y, item.hp));
        }
      }

      // 1–2 Pop-Gems per room for joyful confetti knockback chains
      const gemCount = this.stage === 1 ? 2 : this.rng.chance(0.75) ? 2 : 1;
      for (let g = 0; g < gemCount; g++) {
        this.placeRandomGem();
      }
    }

    if (this.bonusChime) {
      this.bonusChime = false;
      this.placeRandomChime(oy + 125, oy + 350);
      if (this.roomArchetype === 'speed_track') {
        this.placeRandomChime(oy + 125, oy + 350);
      }
    }
    if (this.bonusGem) {
      this.bonusGem = false;
      this.placeRandomGem();
    }

    // Optional bonus guard pedestal behind a fun bank shot (Stage 2+)
    if (this.stage >= 2 && !this.isBossStage() && this.rng.chance(0.45)) {
      const spots = [
        { x: ox + 52, y: oy + 96 },
        { x: ox + aw - 52, y: oy + 96 },
        { x: ox + 48, y: oy + 210 },
        { x: ox + aw - 48, y: oy + 210 },
        { x: ARENA.cx, y: oy + 72 },
      ];
      for (const sp of this.rng.shuffle(spots)) {
        if (this.clearOfGeometry(sp.x, sp.y, PEDESTAL_R, 10) && this.enemies.every((e) => dist(sp.x, sp.y, e.x, e.y) > e.r + 24)) {
          this.pedestals.push({
            id: this.nextId++,
            x: sp.x,
            y: sp.y,
            r: PEDESTAL_R,
            collected: false,
            phase: this.rng.float(0, Math.PI * 2),
          });
          break;
        }
      }
    }

    this.phase = 'aim';
    this.computeIntents();
  }

  private placeRandomGem(): void {
    const ox = ARENA.x;
    const oy = ARENA.y;
    const aw = ARENA.w;
    for (let attempt = 0; attempt < 60; attempt++) {
      const gx = this.rng.float(ox + 50, ox + aw - 50);
      const gy = this.rng.float(oy + 96, oy + 365);
      if (!this.clearOfGeometry(gx, gy, GEM_R, 16)) continue;
      if (dist(gx, gy, this.player.x, this.player.y) < 58) continue;
      if (this.enemies.some((e) => dist(gx, gy, e.x, e.y) < e.r + GEM_R + 18)) continue;
      if (this.gems.some((gm) => dist(gx, gy, gm.x, gm.y) < 62)) continue;
      this.gems.push(this.makeGem(gx, gy));
      return;
    }
  }

  private placeRandomChime(yMin: number, yMax: number): void {
    for (let attempt = 0; attempt < 60; attempt++) {
      const x = this.rng.float(ARENA.x + 50, ARENA.right - 50);
      const y = this.rng.float(yMin, yMax);
      if (dist(x, y, this.player.x, this.player.y) < 46) continue;
      if (!this.clearOfGeometry(x, y, CHIME_R, 14)) continue;
      if (this.chimes.some((c) => dist(x, y, c.x, c.y) < 44)) continue;
      this.chimes.push(this.makeChime(x, y, this.chimes.length));
      return;
    }
  }

  private buildStageLayout(archetypeId: string): void {
    const ox = ARENA.x;
    const oy = ARENA.y;
    const aw = ARENA.w;

    if (archetypeId === 'center_pit') {
      const cy = ARENA.cy - 14;
      this.obstacles.push(
        this.makeObstacle('bumper', ox + 68, cy, 16),
        this.makeObstacle('bumper', ox + aw - 68, cy, 16)
      );
      this.chimes.push(this.makeChime(ARENA.cx, oy + 122, 0), this.makeChime(ARENA.cx, oy + 382, 2));
      this.gems.push(this.makeGem(ox + 96, cy - 66), this.makeGem(ox + aw - 96, cy + 66));
    } else if (archetypeId === 'speed_track') {
      const dir = this.rng.chance(0.5) ? 1 : -1;
      this.boostLanes.push(
        this.makeBoostLane(ox + 34, oy + 256, dir > 0 ? -Math.PI / 2 : Math.PI / 2, 240, 24),
        this.makeBoostLane(ox + aw - 34, oy + 256, dir > 0 ? Math.PI / 2 : -Math.PI / 2, 240, 24),
        this.makeBoostLane(ARENA.cx, oy + 46, dir > 0 ? 0 : Math.PI, 165, 24),
        this.makeBoostLane(ARENA.cx, oy + 392, dir > 0 ? Math.PI : 0, 165, 24)
      );
      this.obstacles.push(
        this.makeObstacle('pillar', ARENA.cx - 46, oy + 225, 17),
        this.makeObstacle('pillar', ARENA.cx + 46, oy + 225, 17)
      );
      this.chimes.push(this.makeChime(ox + 74, oy + 110, 0), this.makeChime(ox + aw - 74, oy + 340, 3));
    } else if (archetypeId === 'pinball') {
      this.obstacles.push(
        // Top triangle
        this.makeObstacle('bumper', ARENA.cx, oy + 118, 18),
        this.makeObstacle('bumper', ox + 102, oy + 178, 17),
        this.makeObstacle('bumper', ox + aw - 102, oy + 178, 17),
        // Mid flanks
        this.makeObstacle('bumper', ox + 76, oy + 272, 16),
        this.makeObstacle('bumper', ox + aw - 76, oy + 272, 16),
        // Lower kickers
        this.makeObstacle('bumper', ox + 102, oy + 368, 17),
        this.makeObstacle('bumper', ox + aw - 102, oy + 368, 17)
      );
      this.chimes.push(this.makeChime(ARENA.cx, oy + 245, 0), this.makeChime(ARENA.cx, oy + 335, 3));
    } else if (archetypeId === 'alley') {
      this.obstacles.push(
        // Left horizontal stone wall
        this.makeObstacle('pillar', ox + 68, oy + 270, 16),
        this.makeObstacle('pillar', ox + 98, oy + 270, 16),
        this.makeObstacle('pillar', ox + 128, oy + 270, 16),
        // Right horizontal stone wall
        this.makeObstacle('pillar', ox + aw - 128, oy + 210, 16),
        this.makeObstacle('pillar', ox + aw - 98, oy + 210, 16),
        this.makeObstacle('pillar', ox + aw - 68, oy + 210, 16),
        // Top rebound bumper
        this.makeObstacle('bumper', ARENA.cx, oy + 112, 17)
      );
      this.boostLanes.push(this.makeBoostLane(ARENA.cx, oy + 266, -Math.PI / 2, 158, 34));
      this.chimes.push(this.makeChime(ox + 44, oy + 185, 1), this.makeChime(ox + aw - 44, oy + 315, 3));
    } else if (archetypeId === 'six_pockets') {
      this.obstacles.push(
        this.makeObstacle('bumper', ox + 114, oy + 195, 15),
        this.makeObstacle('bumper', ox + aw - 114, oy + 195, 15)
      );
      this.chimes.push(this.makeChime(ARENA.cx, oy + 126, 0), this.makeChime(ARENA.cx, oy + 356, 2));
    } else if (archetypeId === 'orbital') {
      const cx = ARENA.cx;
      const cy = oy + 246;
      const ringR = 88;
      const speed = 0.42;
      this.obstacles.push(this.makeObstacle('bumper', cx, cy, 20));
      for (let i = 0; i < 3; i++) {
        const bAng = (i * Math.PI * 2) / 3;
        const bOrb: OrbitSpec = { cx, cy, orbitR: ringR, angle: bAng, speed };
        this.obstacles.push(
          this.makeObstacle('bumper', cx + Math.cos(bAng) * ringR, cy + Math.sin(bAng) * ringR, 14, false, 99, bOrb)
        );
        const cAng = bAng + Math.PI / 3;
        const cOrb: OrbitSpec = { cx, cy, orbitR: ringR, angle: cAng, speed };
        this.chimes.push(
          this.makeChime(cx + Math.cos(cAng) * ringR, cy + Math.sin(cAng) * ringR, i * 2, cOrb)
        );
      }
    } else {
      // Stage 1: Welcoming classic tabletop with 2 elastic bumpers, chimes, and a central boost strip
      this.obstacles.push(
        this.makeObstacle('bumper', ox + 102, oy + 276, 16),
        this.makeObstacle('bumper', ox + aw - 102, oy + 276, 16)
      );
      this.chimes.push(this.makeChime(ARENA.cx, oy + 220, 0), this.makeChime(ARENA.cx, oy + 342, 2));
      this.boostLanes.push(this.makeBoostLane(ARENA.cx, oy + 282, -Math.PI / 2, 82, 26));
    }
  }

  private buildEnemyRoster(): { kind: EnemyKind; hp?: number }[] {
    if (this.stage === 1) {
      return [
        { kind: 'stepper', hp: 3 },
        { kind: 'stepper', hp: 3 },
        { kind: 'stepper', hp: 2 },
      ];
    }
    if (this.stage === 2) {
      return [
        { kind: 'stepper', hp: 3 },
        { kind: 'block', hp: 4 },
        { kind: 'charger', hp: 3 },
        { kind: 'sniper', hp: 2 },
      ];
    }
    if (this.stage === 3) {
      return [
        { kind: 'stepper', hp: 3 },
        { kind: 'block', hp: 4 },
        { kind: 'splitter', hp: 4 },
        { kind: 'sniper', hp: 2 },
        { kind: 'charger', hp: 3 },
      ];
    }
    if (this.stage === 4) {
      return [
        { kind: 'block', hp: 5 },
        { kind: 'bomber', hp: 3 },
        { kind: 'charger', hp: 4 },
        { kind: 'splitter', hp: 4 },
        { kind: 'sniper', hp: 2 },
      ];
    }
    if (this.stage === 5) {
      return [
        { kind: 'bomber', hp: 3 },
        { kind: 'block', hp: 5 },
        { kind: 'charger', hp: 4 },
        { kind: 'splitter', hp: 4 },
        { kind: 'sniper', hp: 3 },
        { kind: 'sniper', hp: 2 },
      ];
    }
    if (this.stage === 6) {
      return [
        { kind: 'bomber', hp: 4 },
        { kind: 'block', hp: 5 },
        { kind: 'charger', hp: 4 },
        { kind: 'charger', hp: 4 },
        { kind: 'splitter', hp: 5 },
        { kind: 'sniper', hp: 3 },
      ];
    }
    // Encore escalating mix
    const pool: EnemyKind[] = ['stepper', 'block', 'charger', 'sniper', 'splitter', 'bomber'];
    const count = Math.min(7, 5 + Math.floor((this.stage - 7) / 2));
    const list: { kind: EnemyKind }[] = [];
    for (let i = 0; i < count; i++) {
      list.push({ kind: this.rng.pick(pool) });
    }
    return list;
  }

  castLaserRay(
    ox: number,
    oy: number,
    dirX: number,
    dirY: number,
    maxLen = 650,
    ignoreEnemyId = -1
  ): { endX: number; endY: number; dist: number; blocker: { kind: string; id: number | null } } {
    let bestT = maxLen;
    let blocker: { kind: string; id: number | null } = { kind: 'wall', id: null };

    if (dirX > 1e-6) {
      const t = (ARENA.right - ox) / dirX;
      if (t > 0 && t < bestT) {
        bestT = t;
        blocker = { kind: 'wall', id: null };
      }
    } else if (dirX < -1e-6) {
      const t = (ARENA.x - ox) / dirX;
      if (t > 0 && t < bestT) {
        bestT = t;
        blocker = { kind: 'wall', id: null };
      }
    }
    if (dirY > 1e-6) {
      const t = (ARENA.bottom - oy) / dirY;
      if (t > 0 && t < bestT) {
        bestT = t;
        blocker = { kind: 'wall', id: null };
      }
    } else if (dirY < -1e-6) {
      const t = (ARENA.y - oy) / dirY;
      if (t > 0 && t < bestT) {
        bestT = t;
        blocker = { kind: 'wall', id: null };
      }
    }

    for (const obs of this.obstacles) {
      const t = rayCircleIntersect(ox, oy, dirX, dirY, obs.x, obs.y, obs.r, bestT);
      if (t !== null && t < bestT) {
        bestT = t;
        blocker = { kind: obs.kind, id: obs.id };
      }
    }

    for (const e of this.enemies) {
      if (!e.alive || e.hp <= 0 || e.id === ignoreEnemyId) continue;
      const t = rayCircleIntersect(ox, oy, dirX, dirY, e.x, e.y, e.r, bestT);
      if (t !== null && t < bestT) {
        bestT = t;
        blocker = { kind: 'enemy', id: e.id };
      }
    }

    return { endX: ox + dirX * bestT, endY: oy + dirY * bestT, dist: bestT, blocker };
  }

  spawnBomb(prefX: number, prefY: number, fuse = 2): FuseBomb | null {
    const aliveBombs = this.bombs.filter((b) => b.alive);
    if (aliveBombs.length >= 3) return null;
    const spot = this.findClearSpot(prefX, prefY, BOMB_R, 10);
    const bomb: FuseBomb = {
      id: this.nextId++,
      x: spot.x,
      y: spot.y,
      vx: 0,
      vy: 0,
      r: BOMB_R,
      fuse,
      alive: true,
      hitFlash: 0,
      phase: this.rng.float(0, Math.PI * 2),
      armed: false,
    };
    this.bombs.push(bomb);
    return bomb;
  }

  private spawnRelaysForBoss(boss: VectorEnemy, count: number, armed = false): void {
    this.relays = this.relays.filter((r) => r.alive && r.bossId !== boss.id);
    const ox = ARENA.x;
    const oy = ARENA.y;
    const aw = ARENA.w;
    const spots = [
      { x: ox + 58, y: oy + 128 },
      { x: ox + aw - 58, y: oy + 128 },
      { x: ARENA.cx, y: oy + 236 },
    ];
    for (let i = 0; i < Math.min(count, spots.length); i++) {
      const sp = this.findClearSpot(spots[i].x, spots[i].y, RELAY_R, 10);
      this.relays.push({
        id: this.nextId++,
        x: sp.x,
        y: sp.y,
        r: RELAY_R,
        alive: true,
        phase: i * 1.4,
        bossId: boss.id,
        armed,
      });
    }
  }

  private hitRelay(relay: ChargeRelay, breakerBody?: { vx: number; vy: number }): void {
    if (!relay.alive) return;
    relay.alive = false;
    this.turnChain++;
    if (breakerBody) {
      const spd = Math.hypot(breakerBody.vx, breakerBody.vy);
      if (spd > 20) {
        const boost = Math.min(MAX_SPEED, Math.max(spd * 1.18, 420));
        breakerBody.vx = (breakerBody.vx / spd) * boost;
        breakerBody.vy = (breakerBody.vy / spd) * boost;
      }
    }
    const remaining = this.relays.filter((r) => r.alive && r.bossId === relay.bossId).length;
    this.emit({ type: 'relay_break', x: relay.x, y: relay.y, remaining });
    if (remaining === 0) {
      const boss = this.enemies.find((e) => e.alive && e.id === relay.bossId);
      if (boss) {
        if (boss.intent?.type !== 'overload_charge') {
          this.bossOverloadBrokenThisCycle = true;
        }
        boss.stunned = true;
        boss.intent = { type: 'stunned', targetX: boss.x, targetY: boss.y, dirX: 0, dirY: 0 };
        this.emit({ type: 'overload_broken', x: boss.x, y: boss.y });
        this.emit({ type: 'shockwave', x: boss.x, y: boss.y, r: 120, color: '#E5A93B', label: 'OVERLOAD BROKEN!' });
        this.crackBossShield(boss);
        this.damageEnemy(boss, 4, 'overload_broken', 0, 0);
      }
    }
  }

  private detonateBombOnEnemies(bomb: FuseBomb, struckEnemy: VectorEnemy): void {
    if (!bomb.alive) return;
    bomb.alive = false;
    const rad = 92;
    this.emit({ type: 'bomb_explode', x: bomb.x, y: bomb.y, r: rad, hitPlayer: false });
    this.emit({ type: 'shockwave', x: bomb.x, y: bomb.y, r: rad, color: '#D95D39', label: 'RETURNED!' });
    if (struckEnemy.kind === 'boss') {
      this.crackBossShield(struckEnemy);
    }
    this.damageEnemy(struckEnemy, 4, 'fuse_bomb', 0, 0);
    for (const other of this.enemies) {
      if (!other.alive || other.id === struckEnemy.id) continue;
      const d = dist(bomb.x, bomb.y, other.x, other.y);
      if (d <= rad + other.r) {
        const n = normalize(other.x - bomb.x, other.y - bomb.y);
        const m = enemyMass(other.kind);
        this.applyEnemyKnock(other, n.x * 300 * m, n.y * 300 * m);
        this.damageEnemy(other, 2, 'fuse_bomb', 0, 0);
      }
    }
    for (const rel of this.relays) {
      if (rel.alive && dist(bomb.x, bomb.y, rel.x, rel.y) <= rad + rel.r) {
        this.hitRelay(rel);
      }
    }
  }

  private traceRicochetCharge(
    ox: number,
    oy: number,
    dirX: number,
    dirY: number,
    totalLen: number,
    enemyId: number,
    isBoss: boolean,
    enemyR: number
  ): {
    targetX: number;
    targetY: number;
    bouncePoint: { x: number; y: number } | null;
    crashEnemyId: number | null;
    pillarCrash: boolean;
  } {
    const ray1 = this.castLaserRay(ox, oy, dirX, dirY, totalLen, enemyId);
    const stopD1 = Math.max(0, ray1.dist - enemyR);
    const leg1X = clamp(ox + dirX * stopD1, ARENA.x + enemyR + 4, ARENA.right - enemyR - 4);
    const leg1Y = clamp(oy + dirY * stopD1, ARENA.y + enemyR + 4, ARENA.bottom - enemyR - 4);

    if (ray1.blocker.kind === 'enemy' && ray1.blocker.id !== null) {
      return { targetX: leg1X, targetY: leg1Y, bouncePoint: null, crashEnemyId: ray1.blocker.id, pillarCrash: false };
    }
    if (isBoss && ray1.blocker.kind === 'pillar') {
      return { targetX: leg1X, targetY: leg1Y, bouncePoint: null, crashEnemyId: null, pillarCrash: true };
    }

    const rem = totalLen - ray1.dist;
    if (ray1.blocker.kind === 'wall' && rem > 30) {
      // Determine which wall was hit and reflect direction
      const hitLeft = Math.abs(ray1.endX - ARENA.x) < 2;
      const hitRight = Math.abs(ray1.endX - ARENA.right) < 2;
      const hitTop = Math.abs(ray1.endY - ARENA.y) < 2;
      const hitBottom = Math.abs(ray1.endY - ARENA.bottom) < 2;
      const rdx = hitLeft || hitRight ? -dirX : dirX;
      const rdy = hitTop || hitBottom ? -dirY : dirY;
      const ray2 = this.castLaserRay(leg1X, leg1Y, rdx, rdy, rem, enemyId);
      const stopD2 = Math.max(0, ray2.dist - enemyR);
      const endX = clamp(leg1X + rdx * stopD2, ARENA.x + enemyR + 4, ARENA.right - enemyR - 4);
      const endY = clamp(leg1Y + rdy * stopD2, ARENA.y + enemyR + 4, ARENA.bottom - enemyR - 4);
      let crashEnemyId: number | null = null;
      let pillarCrash = false;
      if (ray2.blocker.kind === 'enemy' && ray2.blocker.id !== null) {
        crashEnemyId = ray2.blocker.id;
      } else if (isBoss && ray2.blocker.kind === 'pillar') {
        pillarCrash = true;
      }
      return {
        targetX: endX,
        targetY: endY,
        bouncePoint: { x: leg1X, y: leg1Y },
        crashEnemyId,
        pillarCrash,
      };
    }

    return { targetX: leg1X, targetY: leg1Y, bouncePoint: null, crashEnemyId: null, pillarCrash: false };
  }

  computeIntents(): void {
    const px = this.player.x;
    const py = this.player.y;
    const overtime = Math.max(0, this.stageTurn - (OVERTIME_ESCALATE_TURN - 1));

    // Reset scorched rails at start of turn computation; preserve surviving relays while their boss lives
    this.scorchedWalls = [];
    this.relays = this.relays.filter((r) => r.alive && this.enemies.some((e) => e.alive && e.id === r.bossId));

    // Stage 6 foreshadows Scorched Rails (1 wall per turn while enemies live)
    if (!this.isBossStage() && this.stage === 6 && this.livingEnemies().length > 0) {
      const cycle = this.stageTurn % 3;
      this.scorchedWalls = cycle === 0 ? ['top'] : cycle === 1 ? ['left'] : ['right'];
    }

    for (const e of this.enemies) {
      if (!e.alive || e.hp <= 0) continue;
      e.disrupted = false;
      const n = normalize(px - e.x, py - e.y);
      e.eyeAngle = Math.atan2(n.y, n.x);
      if (e.hasFrontArmor) {
        e.armorAngle = Math.atan2(n.y, n.x);
      }

      if (e.stunned) {
        e.intent = { type: 'stunned', targetX: e.x, targetY: e.y, dirX: 0, dirY: 0 };
        continue;
      }

      if (e.kind === 'stepper' || e.kind === 'splitter' || e.kind === 'block') {
        const baseStep = e.kind === 'block' ? 64 : e.kind === 'splitter' ? 92 : e.isMini ? 82 : 118;
        const stepDist = baseStep + Math.min(125, overtime * 24);
        const d = Math.min(stepDist, Math.max(0, n.d - (e.r + this.player.r - 2)));
        const rawTx = clamp(e.x + n.x * d, ARENA.x + e.r + 6, ARENA.right - e.r - 6);
        const rawTy = clamp(e.y + n.y * d, ARENA.y + e.r + 6, ARENA.bottom - e.r - 6);
        const safeT = this.deflectFromInteriorPockets(rawTx, rawTy, e.r);
        e.intent = {
          type: 'step',
          targetX: safeT.x,
          targetY: safeT.y,
          dirX: n.x,
          dirY: n.y,
        };
      } else if (e.kind === 'bomber') {
        const idealD = 185;
        let moveDir = 1;
        let stepDist = 38;
        if (n.d < idealD - 30) {
          moveDir = -1;
          stepDist = 34;
        } else if (Math.abs(n.d - idealD) <= 30) {
          stepDist = 20;
        }
        const rawTx = clamp(e.x + n.x * stepDist * moveDir, ARENA.x + e.r + 8, ARENA.right - e.r - 8);
        const rawTy = clamp(e.y + n.y * stepDist * moveDir, ARENA.y + e.r + 8, ARENA.bottom - e.r - 8);
        const safeT = this.deflectFromInteriorPockets(rawTx, rawTy, e.r);
        const midX = lerp(e.x, px, 0.5) + (this.stageTurn % 2 === 0 ? -24 : 24);
        const midY = lerp(e.y, py, 0.5);
        const bSpot = this.findClearSpot(midX, midY, BOMB_R, 12);
        e.intent = {
          type: 'toss_bomb',
          targetX: safeT.x,
          targetY: safeT.y,
          dirX: n.x,
          dirY: n.y,
          bombTarget: bSpot,
        };
      } else if (e.kind === 'charger') {
        const dashLen = 250 + Math.min(130, overtime * 22);
        const trace = this.traceRicochetCharge(e.x, e.y, n.x, n.y, dashLen, e.id, false, e.r);
        e.intent = {
          type: 'charge',
          targetX: trace.targetX,
          targetY: trace.targetY,
          dirX: n.x,
          dirY: n.y,
          dashLen,
          bouncePoint: trace.bouncePoint ?? undefined,
        };
      } else if (e.kind === 'sniper') {
        const ray = this.castLaserRay(e.x, e.y, n.x, n.y, 640, e.id);
        e.intent = {
          type: 'laser',
          targetX: ray.endX,
          targetY: ray.endY,
          dirX: n.x,
          dirY: n.y,
        };
      } else if (e.kind === 'boss') {
        let cycle = this.bossPhaseTick % 3;
        if (cycle === 2 && this.bossOverloadBrokenThisCycle) {
          this.bossOverloadBrokenThisCycle = false;
          this.bossPhaseTick++;
          cycle = this.bossPhaseTick % 3;
        }
        if (cycle === 2) {
          // Phase 3: Surviving relays arm & detonate unless broken (1 dmg per surviving relay; break all to stun Boss for 4 dmg!)
          let aliveRelays = this.relays.filter((r) => r.alive && r.bossId === e.id);
          if (aliveRelays.length === 0) {
            const relayCount = e.hp <= e.maxHp * 0.5 || this.isEncore ? 3 : 2;
            this.spawnRelaysForBoss(e, relayCount, true);
            aliveRelays = this.relays.filter((r) => r.alive && r.bossId === e.id);
          } else {
            for (const rel of aliveRelays) rel.armed = true;
          }
          e.intent = {
            type: 'overload_charge',
            targetX: e.x,
            targetY: e.y,
            dirX: n.x,
            dirY: n.y,
            relayCount: aliveRelays.length,
          };
        } else if (cycle === 0) {
          // Phase 1: 1-Bounce Ricochet Charge (bait into Pillar for 4 dmg + shield crack!) + tosses Fuse Bomb
          this.bossOverloadBrokenThisCycle = false;
          this.relays = this.relays.filter((r) => r.bossId !== e.id);
          const dashLen = 300 + Math.min(115, overtime * 20);
          const trace = this.traceRicochetCharge(e.x, e.y, n.x, n.y, dashLen, e.id, true, e.r);
          const bombTarget =
            this.bombs.filter((b) => b.alive).length < 2
              ? this.findClearSpot(lerp(e.x, px, 0.45), lerp(e.y, py, 0.45), BOMB_R, 12)
              : undefined;
          e.intent = {
            type: 'boss_charge',
            targetX: trace.targetX,
            targetY: trace.targetY,
            dirX: n.x,
            dirY: n.y,
            dashLen,
            bouncePoint: trace.bouncePoint ?? undefined,
            bombTarget,
          };
        } else {
          // Phase 2: Scorched Rails (2 hot walls) + Disruptible Crimson Beam + Summon + Drop charging relays for Phase 3!
          this.bossOverloadBrokenThisCycle = false;
          const relayCount = e.hp <= e.maxHp * 0.5 || this.isEncore ? 3 : 2;
          this.spawnRelaysForBoss(e, relayCount, false);
          const setIdx = Math.floor(this.bossPhaseTick / 3) % 3;
          const scorchWalls: WallSide[] =
            setIdx === 0 ? ['left', 'right'] : setIdx === 1 ? ['top', 'left'] : ['top', 'right'];
          this.scorchedWalls = scorchWalls;
          const ray = this.castLaserRay(e.x, e.y, n.x, n.y, 640, e.id);
          const shouldSummon = this.enemies.filter((x) => x.alive && x.kind !== 'boss').length < 2;
          const summonKind: 'stepper' | 'sniper' = this.bossPhaseTick % 2 === 0 ? 'stepper' : 'sniper';
          let summonPos: { x: number; y: number } | undefined;
          if (shouldSummon) {
            const prefX = clamp(e.x + (this.stageTurn % 2 === 0 ? -74 : 74), ARENA.x + 42, ARENA.right - 42);
            const prefY = clamp(e.y + 58, ARENA.y + 62, ARENA.bottom - 180);
            summonPos = this.findClearSpot(prefX, prefY, summonKind === 'sniper' ? 14 : 10, 12);
          }
          e.intent = {
            type: 'scorch_barrage',
            targetX: ray.endX,
            targetY: ray.endY,
            dirX: n.x,
            dirY: n.y,
            scorchWalls,
            summon: shouldSummon,
            summonKind,
            summonPos,
          };
        }
      }
    }
  }

  /**
   * True-physics preview using the exact same substepped drag, restitution, boost lanes,
   * pocket lip bounces, chimes, boss shields, WARP_WALLS, PHASE_BANK, Pop-Gems,
   * Guard Pedestals, Boomerang arc, knockback simulation, and rest-position danger check.
   */
  previewShot(dx: number, dy: number): ShotPreview {
    const dragLen = Math.hypot(dx, dy);
    const n = normalize(dx, dy);
    const power01 = clamp(dragLen / MAX_DRAG_PX, 0.12, 1);
    const startSpeed = lerp(MIN_LAUNCH_SPEED, MAX_LAUNCH_SPEED, power01);

    let x = this.player.x;
    let y = this.player.y;
    let vx = n.x * startSpeed;
    let vy = n.y * startSpeed;
    const r = this.player.r;
    const dt = 1 / 60;
    const previewSubsteps = SUBSTEPS;
    const subDt = dt / previewSubsteps;

    const hasWarp = this.has('WARP_WALLS');
    const hasPhase = this.has('PHASE_BANK');
    const hasPinball = this.has('PINBALL_COIL');
    const hasMag = this.has('MAGNETIC_REST');
    const hasRep = this.has('REPULSOR_HALO');
    const hasBumperWake = this.has('BUMPER_WAKE');
    const hasBankPulse = this.has('BANK_PULSE');
    const hasBoom = this.has('BOOMERANG_REST');

    const points: PreviewPoint[] = [{ x, y }];
    const postHitPoints: PreviewPoint[] = [];
    const bouncePoints: ShotPreview['bouncePoints'] = [];
    const bankPulseMarks: ShotPreview['bankPulseMarks'] = [];
    const gemHits: ShotPreview['gemHits'] = [];
    const relayHits: ShotPreview['relayHits'] = [];
    const gemSeen = new Set<number>();
    const relaySeen = new Set<number>();
    const chimeCds = new Map<number, number>();
    const postHitEnemyCds = new Map<number, number>();
    let bombHit: ShotPreview['bombHit'] = null;
    let scorchedHit = false;
    let armorBlocked = false;
    let pedestalHit = false;
    let firstWallBounce: { x: number; y: number } | null = null;
    let hitTarget: ShotPreview['hitTarget'] = null;
    let knockback: ShotPreview['knockback'] = null;
    let bounces = 0;
    let pulseCharge = 0;
    let warps = 0;
    let tElapsed = 0;
    let postHitFrames = 0;

    // Collect boss shield snapshots (live intact shields at current angle)
    const shields: { x: number; y: number; r: number }[] = [];
    for (const e of this.enemies) {
      if (!e.alive || e.kind !== 'boss') continue;
      for (const sh of this.getBossShieldPositions(e)) {
        shields.push({ x: sh.x, y: sh.y, r: sh.r });
      }
    }

    const maxFrames = 240;
    for (let i = 0; i < maxFrames; i++) {
      tElapsed += dt;
      const dampBase = tElapsed > SOFT_DAMP_START ? 0.06 : this.getPlayerDragBase();

      let stopAfterFrame = false;
      for (let s = 0; s < previewSubsteps; s++) {
        for (const [k, v] of chimeCds) {
          if (v - subDt <= 0) chimeCds.delete(k);
          else chimeCds.set(k, v - subDt);
        }
        for (const [k, v] of postHitEnemyCds) {
          if (v - subDt <= 0) postHitEnemyCds.delete(k);
          else postHitEnemyCds.set(k, v - subDt);
        }

        // Boost lanes
        const pBoost = 980 * this.getBoostAccelMult() * subDt;
        for (const lane of this.boostLanes) {
          if (pointInBoostLane(x, y, lane, 4)) {
            vx += lane.dirX * pBoost;
            vy += lane.dirY * pBoost;
            const spd = Math.hypot(vx, vy);
            if (spd > MAX_SPEED) {
              vx = (vx / spd) * MAX_SPEED;
              vy = (vy / spd) * MAX_SPEED;
            }
          }
        }

        x += vx * subDt;
        y += vy * subDt;

        // Chime speed refresh
        for (const ch of this.chimes) {
          if (chimeCds.has(ch.id)) continue;
          if (dist(x, y, ch.x, ch.y) < r + ch.r) {
            chimeCds.set(ch.id, 0.34);
            const spd = Math.hypot(vx, vy);
            if (spd > 20 && spd < MAX_SPEED) {
              const boost = Math.min(MAX_SPEED, Math.max(spd * 1.24, 380));
              vx = (vx / spd) * boost;
              vy = (vy / spd) * boost;
            }
          }
        }

        // Charge Relays (match physics: pass-through + speed surge!)
        for (const rel of this.relays) {
          if (rel.alive && !relaySeen.has(rel.id) && dist(x, y, rel.x, rel.y) < r + rel.r) {
            relaySeen.add(rel.id);
            relayHits.push({ x: rel.x, y: rel.y, r: rel.r });
            const spd = Math.hypot(vx, vy);
            if (spd > 20) {
              const boost = Math.min(MAX_SPEED, Math.max(spd * 1.18, 420));
              vx = (vx / spd) * boost;
              vy = (vy / spd) * boost;
            }
          }
        }

        // Pedestal & Gem detection (only record before stopping too far post-hit)
        if (!hitTarget || postHitFrames < 30) {
          for (const ped of this.pedestals) {
            if (!ped.collected && dist(x, y, ped.x, ped.y) < r + ped.r + 3) {
              pedestalHit = true;
            }
          }
          for (const g of this.gems) {
            if (g.alive && !gemSeen.has(g.id) && dist(x, y, g.x, g.y) < r + g.r) {
              gemSeen.add(g.id);
              gemHits.push({ x: g.x, y: g.y, r: 74 });
            }
          }
        }

        // Fuse Bomb billiard strike preview
        if (!bombHit && !hitTarget) {
          for (const b of this.bombs) {
            if (!b.alive) continue;
            const bdx = b.x - x;
            const bdy = b.y - y;
            const bd = Math.hypot(bdx, bdy);
            if (bd < r + b.r && bd > 1e-4) {
              const bnx = bdx / bd;
              const bny = bdy / bd;
              const impactSpeed = Math.hypot(vx, vy);
              const kbSpeed = clamp(290 + impactSpeed * 0.62, 290, 620);
              const bSim = this.predictBombOutcome(b, bnx * kbSpeed, bny * kbSpeed);
              bombHit = {
                id: b.id,
                x: b.x,
                y: b.y,
                path: bSim.path,
                outcome: bSim.outcome,
              };
              const ov = r + b.r - bd;
              x -= bnx * ov * 0.55;
              y -= bny * ov * 0.55;
              const vn = vx * bnx + vy * bny;
              if (vn > 0) {
                vx -= 1.55 * vn * bnx;
                vy -= 1.55 * vn * bny;
              }
              points.push({ x, y });
              break;
            }
          }
        }

        // Drag
        const drag = Math.pow(dampBase, subDt);
        vx *= drag;
        vy *= drag;
        if (Math.hypot(vx, vy) < 8) {
          vx = 0;
          vy = 0;
        }

        // Void pocket lip bounce (matches player physics, including interior pits!)
        const pBody = { x, y, vx, vy, r };
        this.bounceOffPockets(pBody);
        x = pBody.x;
        y = pBody.y;
        vx = pBody.vx;
        vy = pBody.vy;

        // Walls & WARP_WALLS & Scorched Rails
        const preWallSpd = Math.hypot(vx, vy);
        let bounced = false;
        let wasWarp = false;
        let wallSideHit: WallSide | null = null;
        const minX = ARENA.x + r;
        const maxX = ARENA.right - r;
        const minY = ARENA.y + r;
        const maxY = ARENA.bottom - r;

        if (hasWarp && warps < MAX_PORTAL_WARPS) {
          if (x < ARENA.x - 1) {
            if (!hitTarget) points.push({ x: ARENA.x, y, warpBreak: true });
            else if (!hitTarget.phaseThrough && postHitFrames <= 18) postHitPoints.push({ x: ARENA.x, y, warpBreak: true });
            x = ARENA.right - 3;
            if (!hitTarget) points.push({ x, y, warpResume: true });
            else if (!hitTarget.phaseThrough && postHitFrames <= 18) postHitPoints.push({ x, y, warpResume: true });
            warps++;
            bounced = true;
            wasWarp = true;
          } else if (x > ARENA.right + 1) {
            if (!hitTarget) points.push({ x: ARENA.right, y, warpBreak: true });
            else if (!hitTarget.phaseThrough && postHitFrames <= 18) postHitPoints.push({ x: ARENA.right, y, warpBreak: true });
            x = ARENA.x + 3;
            if (!hitTarget) points.push({ x, y, warpResume: true });
            else if (!hitTarget.phaseThrough && postHitFrames <= 18) postHitPoints.push({ x, y, warpResume: true });
            warps++;
            bounced = true;
            wasWarp = true;
          }
        } else {
          if (x < minX) {
            x = minX;
            vx = Math.abs(vx) * WALL_RESTITUTION;
            bounced = true;
            wallSideHit = 'left';
          } else if (x > maxX) {
            x = maxX;
            vx = -Math.abs(vx) * WALL_RESTITUTION;
            bounced = true;
            wallSideHit = 'right';
          }
        }
        if (y < minY) {
          y = minY;
          vy = Math.abs(vy) * WALL_RESTITUTION;
          bounced = true;
          wallSideHit = 'top';
        } else if (y > maxY) {
          y = maxY;
          vy = -Math.abs(vy) * WALL_RESTITUTION;
          bounced = true;
          wallSideHit = 'bottom';
        }

        if (bounced) {
          const isScorch =
            !wasWarp &&
            wallSideHit !== null &&
            this.scorchedWalls.includes(wallSideHit) &&
            preWallSpd >= 150;
          if (isScorch && !hitTarget) scorchedHit = true;

          bounces++;
          if (!wasWarp && !firstWallBounce) firstWallBounce = { x, y };
          if (!hitTarget) {
            bouncePoints.push({ x, y, kind: wasWarp ? 'warp' : isScorch ? 'scorch' : 'wall' });
            if (hasBankPulse && pulseCharge < 3) {
              pulseCharge++;
              bankPulseMarks.push({ x, y, charge: pulseCharge });
            }
            if (!wasWarp) points.push({ x, y });
          } else if (!hitTarget.phaseThrough && !wasWarp && postHitFrames <= 18) {
            postHitPoints.push({ x, y });
          }
        }

        // Obstacles (bumpers & pillars)
        for (const obs of this.obstacles) {
          const odx = x - obs.x;
          const ody = y - obs.y;
          const od = Math.hypot(odx, ody);
          if (od < r + obs.r && od > 1e-4) {
            const onx = odx / od;
            const ony = ody / od;
            x = obs.x + onx * (r + obs.r + 0.5);
            y = obs.y + ony * (r + obs.r + 0.5);
            const vn = vx * onx + vy * ony;
            if (vn < 0) {
              const rest = obs.kind === 'bumper' ? this.getBumperRestitution(hasPinball) : 0.94;
              vx -= (1 + rest) * vn * onx;
              vy -= (1 + rest) * vn * ony;
              if (obs.kind === 'bumper' && hasPinball) {
                const spd = Math.hypot(vx, vy);
                const boosted = Math.min(MAX_SPEED, Math.max(spd * 1.1, 440));
                if (spd > 1e-3) {
                  vx = (vx / spd) * boosted;
                  vy = (vy / spd) * boosted;
                }
              } else {
                const spd = Math.hypot(vx, vy);
                if (spd > MAX_SPEED) {
                  vx = (vx / spd) * MAX_SPEED;
                  vy = (vy / spd) * MAX_SPEED;
                }
              }
              bounces++;
              if (!hitTarget) {
                bouncePoints.push({ x, y, kind: obs.kind });
                if (hasBankPulse && pulseCharge < 3) {
                  pulseCharge++;
                  bankPulseMarks.push({ x, y, charge: pulseCharge });
                }
                points.push({ x, y });
              } else if (!hitTarget.phaseThrough && postHitFrames <= 18) {
                postHitPoints.push({ x, y });
              }
            }
          }
        }

        // Boss orbiting shields (current snapshot)
        for (const sh of shields) {
          const sdx = x - sh.x;
          const sdy = y - sh.y;
          const sd = Math.hypot(sdx, sdy);
          if (sd < r + sh.r && sd > 1e-4) {
            const snx = sdx / sd;
            const sny = sdy / sd;
            x = sh.x + snx * (r + sh.r + 0.6);
            y = sh.y + sny * (r + sh.r + 0.6);
            const vn = vx * snx + vy * sny;
            if (vn < 0) {
              vx -= 2.04 * vn * snx;
              vy -= 2.04 * vn * sny;
              const spd = Math.hypot(vx, vy);
              if (spd > MAX_SPEED) {
                vx = (vx / spd) * MAX_SPEED;
                vy = (vy / spd) * MAX_SPEED;
              }
              bounces++;
              if (!hitTarget) {
                bouncePoints.push({ x, y, kind: 'shield' });
                points.push({ x, y });
              } else if (!hitTarget.phaseThrough && postHitFrames <= 18) {
                postHitPoints.push({ x, y });
              }
            }
          }
        }

        // First enemy hit prediction + lightweight post-hit secondary deflections
        if (!hitTarget) {
          for (const e of this.enemies) {
            if (!e.alive || e.hp <= 0) continue;
            const edx = e.x - x;
            const edy = e.y - y;
            const ed = Math.hypot(edx, edy);
            if (ed < r + e.r && ed > 1e-4) {
              const knx = edx / ed;
              const kny = edy / ed;
              const impactSpeed = Math.hypot(vx, vy);
              const isBankShot = bounces >= 1 && impactSpeed >= BANK_POWER_MIN_SPEED;
              const isPower = impactSpeed >= POWER_HIT_SPEED || isBankShot;
              const phaseThrough = hasPhase && bounces >= 1;

              // Check Armored Block frontal shield
              let blockedByArmor = false;
              let flankBonus = 0;
              if (e.hasFrontArmor && !phaseThrough) {
                const hitAngle = Math.atan2(y - e.y, x - e.x);
                const diff = Math.abs(wrapAngle(hitAngle - e.armorAngle));
                if (diff <= 1.0) {
                  blockedByArmor = true;
                  armorBlocked = true;
                } else if (bounces >= 1) {
                  flankBonus = 1;
                }
              }

              const pulseBonusDmg =
                hasBankPulse && pulseCharge > 0 && !blockedByArmor ? (pulseCharge >= 3 ? 2 : 1) : 0;
              const predictedDmg = blockedByArmor ? 0 : (isPower ? 2 : 1) + flankBonus + pulseBonusDmg;
              const mass = enemyMass(e.kind);
              const baseKb =
                clamp(275 + impactSpeed * 0.56, 265, 560) *
                mass *
                (isBankShot ? 1.12 : 1) *
                (blockedByArmor ? 0.22 : 1);
              const pulseKb =
                hasBankPulse && pulseCharge > 0 && !blockedByArmor ? (90 + pulseCharge * 25) * mass : 0;
              const kbSpeed = baseKb + pulseKb;
              const ov = r + e.r - ed;
              const separatedEnemy = phaseThrough
                ? e
                : { ...e, x: e.x + knx * ov * 0.38, y: e.y + kny * ov * 0.38 };
              const diesOnImpact = !blockedByArmor && e.hp <= predictedDmg;
              const kbSim = diesOnImpact ? null : this.predictKnockOutcome(separatedEnemy, knx * kbSpeed, kny * kbSpeed);
              const isLethal = !blockedByArmor && (diesOnImpact || (e.kind !== 'boss' && kbSim?.outcome === 'void'));

              hitTarget = {
                id: e.id,
                x: e.x,
                y: e.y,
                r: e.r,
                kind: e.kind,
                phaseThrough,
                predictedDmg,
                isLethal,
                isBankShot,
                impactSpeed,
              };
              knockback = kbSim
                ? {
                    x: e.x,
                    y: e.y,
                    dx: knx,
                    dy: kny,
                    len: Math.round(kbSim.dist),
                    path: kbSim.path,
                    outcome: kbSim.outcome,
                  }
                : null;
              points.push({ x, y });

              // Simulate bounce for accurate post-hit rest position (unless phasing through)
              if (phaseThrough) {
                const spd = Math.min(MAX_SPEED, impactSpeed * 1.1);
                if (impactSpeed > 1e-3) {
                  vx = (vx / impactSpeed) * spd;
                  vy = (vy / impactSpeed) * spd;
                }
              } else {
                x -= knx * ov * 0.62;
                y -= kny * ov * 0.62;
                const vn = vx * knx + vy * kny;
                if (vn > 0) {
                  const bounceRest = blockedByArmor ? 1.15 : e.kind === 'block' ? 1.08 : 0.88;
                  vx -= (1 + bounceRest * 0.68) * vn * knx;
                  vy -= (1 + bounceRest * 0.68) * vn * kny;
                }
                postHitPoints.push({ x, y });
                postHitEnemyCds.set(e.id, 0.11);
              }
              break;
            }
          }
        } else if (!hitTarget.phaseThrough) {
          for (const e of this.enemies) {
            if (!e.alive || e.hp <= 0 || e.id === hitTarget.id || postHitEnemyCds.has(e.id)) continue;
            const edx = e.x - x;
            const edy = e.y - y;
            const ed = Math.hypot(edx, edy);
            if (ed < r + e.r && ed > 1e-4) {
              const knx = edx / ed;
              const kny = edy / ed;
              const ov = r + e.r - ed;
              let blockedByArmor = false;
              if (e.hasFrontArmor && !(hasPhase && bounces >= 1)) {
                const hitAngle = Math.atan2(y - e.y, x - e.x);
                if (Math.abs(wrapAngle(hitAngle - e.armorAngle)) <= 1.0) {
                  blockedByArmor = true;
                }
              }
              x -= knx * ov * 0.62;
              y -= kny * ov * 0.62;
              const vn = vx * knx + vy * kny;
              if (vn > 0) {
                const bounceRest = blockedByArmor ? 1.15 : e.kind === 'block' ? 1.08 : 0.88;
                vx -= (1 + bounceRest * 0.68) * vn * knx;
                vy -= (1 + bounceRest * 0.68) * vn * kny;
              }
              postHitEnemyCds.set(e.id, 0.11);
              if (postHitFrames <= 18) postHitPoints.push({ x, y });
              break;
            }
          }
        }
      }

      if (!hitTarget && i % 3 === 0) points.push({ x, y });
      if (hitTarget && !hitTarget.phaseThrough) {
        postHitFrames++;
        if (postHitFrames <= 18 && postHitFrames % 2 === 0) {
          postHitPoints.push({ x, y });
        }
      } else if (hitTarget && hitTarget.phaseThrough && i % 4 === 0) {
        points.push({ x, y });
      }
      if (Math.hypot(vx, vy) < SETTLE_SPEED) stopAfterFrame = true;
      if (stopAfterFrame) break;
    }

    if (!hitTarget) {
      const last = points[points.length - 1];
      if (!last || last.x !== x || last.y !== y) points.push({ x, y });
    }

    // Boomerang predicted rest point & arc
    let finalX = x;
    let finalY = y;
    let boomArc: ShotPreview['boomArc'] = null;
    if (hasBoom) {
      const bdx = this.player.x - x;
      const bdy = this.player.y - y;
      const bd = Math.hypot(bdx, bdy);
      if (bd >= 26) {
        const rn = normalize(bdx, bdy);
        const reel = clamp(bd * 0.36, 44, 112);
        const bx2 = clamp(x + rn.x * reel, ARENA.x + r + 6, ARENA.right - r - 6);
        const by2 = clamp(y + rn.y * reel, ARENA.y + r + 6, ARENA.bottom - r - 6);
        const rn2 = normalize(bx2 - x, by2 - y);
        const perpX = -rn2.y;
        const perpY = rn2.x;
        boomArc = [];
        for (let k = 0; k <= 8; k++) {
          const tt = k / 8;
          const bulge = Math.sin(tt * Math.PI) * 18;
          boomArc.push({
            x: clamp(lerp(x, bx2, tt) + perpX * bulge, ARENA.x + r + 4, ARENA.right - r - 4),
            y: clamp(lerp(y, by2, tt) + perpY * bulge, ARENA.y + r + 4, ARENA.bottom - r - 4),
          });
        }
        finalX = boomArc[boomArc.length - 1].x;
        finalY = boomArc[boomArc.length - 1].y;
      }
    }

    // Mirror preview for GHOST_TWIN
    let mirrorPoints: PreviewPoint[] | null = null;
    if (this.has('GHOST_TWIN')) {
      const baseAngle = Math.atan2(n.y, -n.x);
      let mDirX = -n.x;
      let mDirY = n.y;
      if (Math.abs(n.x) < 0.14) {
        const spread = n.x >= 0 ? 0.24 : -0.24;
        mDirX = Math.cos(baseAngle + spread);
        mDirY = Math.sin(baseAngle + spread);
      }
      mirrorPoints = this.traceMirrorPreview(mDirX, mDirY, startSpeed);
    }

    const restRings: ShotPreview['restRings'] = [];
    if (hasMag) restRings.push({ kind: 'magnet', x: finalX, y: finalY, r: 165 });
    if (hasRep) restRings.push({ kind: 'repulse', x: finalX, y: finalY, r: hasMag ? 145 : 130 });

    const restInDanger = this.evaluateRestSafety(finalX, finalY, hitTarget?.isLethal ? hitTarget.id : -1);
    const restCertain = !hitTarget && !bombHit && gemHits.length === 0;

    const ghostBumper =
      hasBumperWake && firstWallBounce
        ? {
            x: clamp(firstWallBounce.x, ARENA.x + 36, ARENA.right - 36),
            y: clamp(firstWallBounce.y, ARENA.y + 36, ARENA.bottom - 36),
            r: 14,
          }
        : null;

    return {
      points,
      bouncePoints,
      mirrorPoints,
      hitTarget,
      knockback,
      gemHits,
      relayHits,
      bombHit,
      scorchedHit,
      armorBlocked,
      pedestalHit,
      boomArc,
      restRings,
      restInDanger,
      ghostBumper,
      bankPulseMarks,
      postHitPoints,
      restCertain,
      endX: finalX,
      endY: finalY,
      power01,
    };
  }

  private evaluateRestSafety(px: number, py: number, ignoreEnemyId: number): boolean {
    for (const e of this.enemies) {
      if (!e.alive || e.id === ignoreEnemyId || e.stunned || !e.intent) continue;
      const intent = e.intent;
      if (intent.type === 'charge' || intent.type === 'boss_charge') {
        if (intent.bouncePoint) {
          if (
            pointToSegmentDist(px, py, e.x, e.y, intent.bouncePoint.x, intent.bouncePoint.y) <= e.r + this.player.r + 2 ||
            pointToSegmentDist(px, py, intent.bouncePoint.x, intent.bouncePoint.y, intent.targetX, intent.targetY) <= e.r + this.player.r + 2
          ) {
            return true;
          }
        } else if (pointToSegmentDist(px, py, e.x, e.y, intent.targetX, intent.targetY) <= e.r + this.player.r + 2) {
          return true;
        }
      } else if (intent.type === 'step') {
        const stepDist = e.kind === 'block' ? 64 : e.kind === 'splitter' ? 92 : e.isMini ? 82 : 118;
        if (dist(e.x, e.y, px, py) <= stepDist + e.r + this.player.r + 4) {
          return true;
        }
      }
    }
    return false;
  }

  private predictBombOutcome(
    bomb: FuseBomb,
    initVx: number,
    initVy: number
  ): { outcome: 'defuse' | 'enemy' | 'open'; path: { x: number; y: number }[] } {
    let x = bomb.x;
    let y = bomb.y;
    let vx = initVx;
    let vy = initVy;
    const dt = 1 / 60;
    const subDt = dt / SUBSTEPS;
    const drag = Math.pow(this.getEnemyDragBase(), subDt);
    const path: { x: number; y: number }[] = [{ x, y }];

    for (let i = 0; i < 48; i++) {
      for (let s = 0; s < SUBSTEPS; s++) {
        const spd = Math.hypot(vx, vy);
        if (spd < 10) break;

        const bBoost = 860 * this.getBoostAccelMult() * subDt;
        for (const lane of this.boostLanes) {
          if (pointInBoostLane(x, y, lane, 4)) {
            vx += lane.dirX * bBoost;
            vy += lane.dirY * bBoost;
            const ns = Math.hypot(vx, vy);
            if (ns > 600) {
              vx = (vx / ns) * 600;
              vy = (vy / ns) * 600;
            }
          }
        }

        for (const pkt of this.pockets) {
          const pd = dist(x, y, pkt.x, pkt.y);
          const funPad = pkt.isInterior ? 20 : 18;
          if (pd < pkt.r + bomb.r + funPad && pd > 1e-3) {
            vx += ((pkt.x - x) / pd) * 230 * subDt;
            vy += ((pkt.y - y) / pd) * 230 * subDt;
          }
        }

        x += vx * subDt;
        y += vy * subDt;
        vx *= drag;
        vy *= drag;

        for (const pkt of this.pockets) {
          if (dist(x, y, pkt.x, pkt.y) < pkt.r + (pkt.isInterior ? 6 : 11)) {
            path.push({ x: pkt.x, y: pkt.y });
            return { outcome: 'defuse', path };
          }
        }

        if (spd >= 85) {
          for (const e of this.enemies) {
            if (!e.alive) continue;
            if (dist(x, y, e.x, e.y) < bomb.r + e.r) {
              path.push({ x: e.x, y: e.y });
              return { outcome: 'enemy', path };
            }
          }
        }

        for (const obs of this.obstacles) {
          const odx = x - obs.x;
          const ody = y - obs.y;
          const od = Math.hypot(odx, ody);
          if (od < bomb.r + obs.r && od > 1e-4) {
            const onx = odx / od;
            const ony = ody / od;
            x = obs.x + onx * (bomb.r + obs.r + 0.5);
            y = obs.y + ony * (bomb.r + obs.r + 0.5);
            const vn = vx * onx + vy * ony;
            if (vn < 0) {
              const rest = obs.kind === 'bumper' ? 1.12 : 0.85;
              vx -= (1 + rest) * vn * onx;
              vy -= (1 + rest) * vn * ony;
            }
          }
        }

        if (x - bomb.r < ARENA.x) {
          x = ARENA.x + bomb.r;
          vx = Math.abs(vx) * 0.84;
          path.push({ x, y });
        } else if (x + bomb.r > ARENA.right) {
          x = ARENA.right - bomb.r;
          vx = -Math.abs(vx) * 0.84;
          path.push({ x, y });
        }
        if (y - bomb.r < ARENA.y) {
          y = ARENA.y + bomb.r;
          vy = Math.abs(vy) * 0.84;
          path.push({ x, y });
        } else if (y + bomb.r > ARENA.bottom) {
          y = ARENA.bottom - bomb.r;
          vy = -Math.abs(vy) * 0.84;
          path.push({ x, y });
        }
      }
      if (i % 4 === 0) path.push({ x, y });
      if (Math.hypot(vx, vy) < 16) break;
    }

    path.push({ x, y });
    return { outcome: 'open', path };
  }

  private traceMirrorPreview(dirX: number, dirY: number, startSpeed: number): PreviewPoint[] {
    let x = this.player.x;
    let y = this.player.y;
    let vx = dirX * startSpeed;
    let vy = dirY * startSpeed;
    const r = this.player.r - 1;
    const dt = 1 / 60;
    const hasWarp = this.has('WARP_WALLS');
    const pts: PreviewPoint[] = [{ x, y }];
    let warps = 0;

    for (let i = 0; i < 85; i++) {
      const mBoost = 850 * this.getBoostAccelMult() * dt;
      for (const lane of this.boostLanes) {
        if (pointInBoostLane(x, y, lane, 4)) {
          vx += lane.dirX * mBoost;
          vy += lane.dirY * mBoost;
          const spd = Math.hypot(vx, vy);
          if (spd > MAX_SPEED) {
            vx = (vx / spd) * MAX_SPEED;
            vy = (vy / spd) * MAX_SPEED;
          }
        }
      }
      x += vx * dt;
      y += vy * dt;
      const mBody = { x, y, vx, vy, r };
      this.bounceOffPockets(mBody);
      x = mBody.x;
      y = mBody.y;
      vx = mBody.vx;
      vy = mBody.vy;
      let hit = false;
      if (hasWarp && warps < MAX_ORB_PORTAL_WARPS) {
        if (x < ARENA.x - 1) {
          pts.push({ x: ARENA.x, y, warpBreak: true });
          x = ARENA.right - 3;
          pts.push({ x, y, warpResume: true });
          warps++;
        } else if (x > ARENA.right + 1) {
          pts.push({ x: ARENA.right, y, warpBreak: true });
          x = ARENA.x + 3;
          pts.push({ x, y, warpResume: true });
          warps++;
        }
      } else {
        if (x - r < ARENA.x) {
          x = ARENA.x + r;
          vx = Math.abs(vx) * WALL_RESTITUTION;
          hit = true;
        } else if (x + r > ARENA.right) {
          x = ARENA.right - r;
          vx = -Math.abs(vx) * WALL_RESTITUTION;
          hit = true;
        }
      }
      if (y - r < ARENA.y) {
        y = ARENA.y + r;
        vy = Math.abs(vy) * WALL_RESTITUTION;
        hit = true;
      } else if (y + r > ARENA.bottom) {
        y = ARENA.bottom - r;
        vy = -Math.abs(vy) * WALL_RESTITUTION;
        hit = true;
      }
      for (const obs of this.obstacles) {
        const odx = x - obs.x;
        const ody = y - obs.y;
        const od = Math.hypot(odx, ody);
        if (od < r + obs.r && od > 1e-4) {
          const onx = odx / od;
          const ony = ody / od;
          x = obs.x + onx * (r + obs.r + 0.5);
          y = obs.y + ony * (r + obs.r + 0.5);
          const vn = vx * onx + vy * ony;
          if (vn < 0) {
            const rest = obs.kind === 'bumper' ? (this.has('PINBALL_COIL') ? 1.18 : 1.06) : 0.92;
            vx -= (1 + rest) * vn * onx;
            vy -= (1 + rest) * vn * ony;
            hit = true;
          }
        }
      }
      if (hit || i % 4 === 0) pts.push({ x, y });
      const drag = Math.pow(this.getPlayerDragBase(), dt);
      vx *= drag;
      vy *= drag;
      if (Math.hypot(vx, vy) < SETTLE_SPEED) break;
    }
    pts.push({ x, y });
    return pts;
  }

  private predictKnockOutcome(
    enemy: VectorEnemy,
    initVx: number,
    initVy: number
  ): { outcome: 'void' | 'domino' | 'gem' | 'slam' | 'open'; dist: number; path: { x: number; y: number }[] } {
    let x = enemy.x;
    let y = enemy.y;
    let vx = initVx;
    let vy = initVy;
    const dt = 1 / 60;
    const subDt = dt / SUBSTEPS;
    const slamSpeed = this.has('SPIKE_WALLS')
      ? enemy.kind === 'boss'
        ? BOSS_SPIKE_SLAM_SPEED
        : SPIKE_WALL_SLAM_SPEED
      : WALL_SLAM_SPEED;
    const drag = Math.pow(this.getEnemyDragBase(), subDt);
    const path: { x: number; y: number }[] = [{ x, y }];
    let totalDist = 0;

    for (let i = 0; i < 48; i++) {
      for (let s = 0; s < SUBSTEPS; s++) {
        const spd = Math.hypot(vx, vy);
        if (spd < 10) break;

        const eBoost = 820 * this.getBoostAccelMult() * subDt;
        for (const lane of this.boostLanes) {
          if (pointInBoostLane(x, y, lane, 4)) {
            vx += lane.dirX * eBoost;
            vy += lane.dirY * eBoost;
            const ns = Math.hypot(vx, vy);
            if (ns > 560) {
              vx = (vx / ns) * 560;
              vy = (vy / ns) * 560;
            }
          }
        }

        // Gentle pocket lip funneling (non-boss only)
        if (enemy.kind !== 'boss' && spd >= 24) {
          for (const pkt of this.pockets) {
            const pd = dist(x, y, pkt.x, pkt.y);
            const funPad = pkt.isInterior ? 20 : 18;
            if (pd < pkt.r + enemy.r + funPad && pd > 1e-3) {
              vx += ((pkt.x - x) / pd) * 220 * subDt;
              vy += ((pkt.y - y) / pd) * 220 * subDt;
            }
          }
        }

        const nxPos = x + vx * subDt;
        const nyPos = y + vy * subDt;
        totalDist += Math.hypot(nxPos - x, nyPos - y);
        x = nxPos;
        y = nyPos;
        vx *= drag;
        vy *= drag;

        // Pockets
        for (const pkt of this.pockets) {
          if (dist(x, y, pkt.x, pkt.y) < pkt.r + (pkt.isInterior ? 6 : 11)) {
            path.push({ x: pkt.x, y: pkt.y });
            if (enemy.kind === 'boss') {
              return { outcome: 'slam', dist: totalDist, path };
            }
            return { outcome: 'void', dist: totalDist, path };
          }
        }

        // Other enemies (domino)
        for (const other of this.enemies) {
          if (!other.alive || other.id === enemy.id) continue;
          if (dist(x, y, other.x, other.y) < enemy.r + other.r + 1) {
            path.push({ x, y });
            return { outcome: 'domino', dist: totalDist, path };
          }
        }

        // Pop-Gems
        for (const g of this.gems) {
          if (g.alive && dist(x, y, g.x, g.y) < enemy.r + g.r) {
            path.push({ x: g.x, y: g.y });
            return { outcome: 'gem', dist: totalDist, path };
          }
        }

        // Obstacles (both bumpers and pillars!)
        for (const obs of this.obstacles) {
          const odx = x - obs.x;
          const ody = y - obs.y;
          const od = Math.hypot(odx, ody);
          if (od < enemy.r + obs.r && od > 1e-4) {
            path.push({ x, y });
            if (obs.kind === 'bumper' && spd >= 95) {
              return { outcome: 'slam', dist: totalDist, path };
            }
            const onx = odx / od;
            const ony = ody / od;
            x = obs.x + onx * (enemy.r + obs.r + 0.5);
            y = obs.y + ony * (enemy.r + obs.r + 0.5);
            const vn = vx * onx + vy * ony;
            if (vn < 0) {
              const rest = obs.kind === 'bumper' ? this.getEnemyBumperRestitution() : 0.78;
              vx -= (1 + rest) * vn * onx;
              vy -= (1 + rest) * vn * ony;
            }
          }
        }

        // Outer walls
        const hitWall =
          x - enemy.r < ARENA.x ||
          x + enemy.r > ARENA.right ||
          y - enemy.r < ARENA.y ||
          y + enemy.r > ARENA.bottom;
        if (hitWall) {
          const wx = clamp(x, ARENA.x + enemy.r, ARENA.right - enemy.r);
          const wy = clamp(y, ARENA.y + enemy.r, ARENA.bottom - enemy.r);
          path.push({ x: wx, y: wy });
          if (spd >= slamSpeed) {
            return { outcome: 'slam', dist: totalDist, path };
          }
          return { outcome: 'open', dist: totalDist, path };
        }
      }
      if (i % 4 === 0) path.push({ x, y });
      if (Math.hypot(vx, vy) < 16) break;
    }

    path.push({ x, y });
    return { outcome: 'open', dist: totalDist, path };
  }

  launchShot(dirX: number, dirY: number, power01: number): boolean {
    if (this.phase !== 'aim') return false;
    const len = Math.hypot(dirX, dirY);
    if (len < 1e-4) return false;
    const nx = dirX / len;
    const ny = dirY / len;
    const p = clamp(power01, 0.08, 1);
    const speed = lerp(MIN_LAUNCH_SPEED, MAX_LAUNCH_SPEED, p);

    this.turns++;
    this.stageTurn++;
    this.turnChain = 0;
    this.turnChimeIdx = 0;
    this.turnOrbsSpawned = 0;
    this.shotTime = 0;
    this.allClearTimer = -1;
    this.pendingRepulsorBlast = false;
    this.playerScorchedThisShot = false;
    this.phase = 'shot';

    this.startPos = { x: this.player.x, y: this.player.y };
    this.player.vx = nx * speed;
    this.player.vy = ny * speed;
    this.player.bounces = 0;
    this.player.wallBounces = 0;
    this.player.portalWarps = 0;
    this.player.wallBeams = 0;
    this.player.splitDone = false;
    this.player.secondWindUsed = false;
    this.player.bankPulseCharge = 0;
    this.player.bumperWakeUsed = false;
    this.player.distSinceEmber = 0;
    this.player.tetherCd = 0;
    this.player.squash = 0.28;
    this.player.squashAngle = Math.atan2(ny, nx);

    this.orbs = [];
    this.pairCds.clear();
    this.chimeCds.clear();
    this.boostCds.clear();
    this.orbiterCds.clear();
    this.draftPulled.clear();
    this.spawnedTempBumperId = -1;
    this.tempBumperGrace = 0;

    for (const e of this.enemies) {
      e.linked = false;
      e.wallSlamCd = 0;
    }

    if (this.has('ECHO_PUCK')) {
      this.echoOrigin = { x: this.player.x, y: this.player.y, vx: this.player.vx, vy: this.player.vy };
      this.echoSpawnDelay = 0.16;
    } else {
      this.echoSpawnDelay = -1;
    }

    if (this.has('GHOST_TWIN') && this.turnOrbsSpawned < MAX_SECONDARY_ORBS) {
      const baseAngle = Math.atan2(ny, -nx);
      let gvx = -this.player.vx;
      let gvy = this.player.vy;
      if (Math.abs(nx) < 0.14) {
        const spread = nx >= 0 ? 0.24 : -0.24;
        gvx = Math.cos(baseAngle + spread) * speed;
        gvy = Math.sin(baseAngle + spread) * speed;
      }
      this.orbs.push({
        id: this.nextId++,
        kind: 'ghost',
        x: this.player.x,
        y: this.player.y,
        vx: gvx,
        vy: gvy,
        r: PLAYER_R - 1,
        life: 2.8,
        bounces: 0,
        portalWarps: 0,
        distSinceEmber: 0,
        wallBeams: 0,
        splitDone: false,
      });
      this.turnOrbsSpawned++;
      this.emitMod('GHOST_TWIN', 'TWIN!', this.player.x, this.player.y);
    }

    this.emit({ type: 'launch', x: this.player.x, y: this.player.y, angle: Math.atan2(ny, nx), power: p });
    return true;
  }

  step(dt: number, freezeOrbits = false): void {
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
    this.time += safeDt;

    // Visual decay timers
    this.player.hitFlash = Math.max(0, this.player.hitFlash - safeDt * 5);
    this.player.squash = Math.max(0, this.player.squash - safeDt * 2.6);
    for (const o of this.obstacles) o.pulse = Math.max(0, o.pulse - safeDt * 4.5);
    for (const c of this.chimes) c.pingFlash = Math.max(0, c.pingFlash - safeDt * 3.5);
    for (const g of this.gems) g.phase += safeDt * 2.8;
    for (const b of this.bombs) {
      b.phase += safeDt * 6.5;
      b.hitFlash = Math.max(0, b.hitFlash - safeDt * 5);
    }
    for (const rel of this.relays) rel.phase += safeDt * 4.2;
    for (const ped of this.pedestals) ped.phase += safeDt * 2.5;
    for (const em of this.embers) em.age += safeDt;
    for (let i = this.wakeLines.length - 1; i >= 0; i--) {
      this.wakeLines[i].ttl -= safeDt;
      if (this.wakeLines[i].ttl <= 0) this.wakeLines.splice(i, 1);
    }

    // Continuous boss shield orbit + player-tracking eyes
    for (const e of this.enemies) {
      if (!e.alive) continue;
      e.hitFlash = Math.max(0, e.hitFlash - safeDt * 5.2);
      e.squash = Math.max(0, e.squash - safeDt * 2.8);
      if (e.kind === 'boss') {
        if (!freezeOrbits) e.shieldAngle += safeDt * 1.15;
        e.eyeAngle = Math.atan2(this.player.y - e.y, this.player.x - e.x);
      }
    }

    if (!freezeOrbits) {
      // Continuous satellite orbit around player
      this.orbiterAngle += safeDt * 4.8;

      // Advance Spinning Ring orbiting bumpers & chimes
      for (const o of this.obstacles) {
        if (!o.orbit) continue;
        o.orbit.angle += safeDt * o.orbit.speed;
        o.x = o.orbit.cx + Math.cos(o.orbit.angle) * o.orbit.orbitR;
        o.y = o.orbit.cy + Math.sin(o.orbit.angle) * o.orbit.orbitR;
        if (this.phase !== 'ended') {
          if (this.phase === 'aim') {
            const pd = dist(this.player.x, this.player.y, o.x, o.y);
            const pMin = this.player.r + o.r + 2;
            if (pd < pMin && pd > 1e-4) {
              this.player.x = clamp(o.x + ((this.player.x - o.x) / pd) * pMin, ARENA.x + this.player.r + 4, ARENA.right - this.player.r - 4);
              this.player.y = clamp(o.y + ((this.player.y - o.y) / pd) * pMin, ARENA.y + this.player.r + 4, ARENA.bottom - this.player.r - 4);
            }
          }
          for (const e of this.enemies) {
            if (!e.alive) continue;
            const ed = dist(e.x, e.y, o.x, o.y);
            const eMin = e.r + o.r + 2;
            if (ed < eMin && ed > 1e-4) {
              e.x = clamp(o.x + ((e.x - o.x) / ed) * eMin, ARENA.x + e.r + 4, ARENA.right - e.r - 4);
              e.y = clamp(o.y + ((e.y - o.y) / ed) * eMin, ARENA.y + e.r + 4, ARENA.bottom - e.r - 4);
            }
          }
        }
      }
      for (const c of this.chimes) {
        if (!c.orbit) continue;
        c.orbit.angle += safeDt * c.orbit.speed;
        c.x = c.orbit.cx + Math.cos(c.orbit.angle) * c.orbit.orbitR;
        c.y = c.orbit.cy + Math.sin(c.orbit.angle) * c.orbit.orbitR;
      }
    }

    if (this.phase === 'shot') {
      this.stepShot(safeDt);
    } else if (this.phase === 'boomerang') {
      this.stepBoomerang(safeDt);
    } else if (this.phase === 'rest_settle') {
      this.stepRestSettle(safeDt);
    } else if (this.phase === 'enemy_turn') {
      this.stepEnemyTurn(safeDt);
    }
  }

  private tickCooldowns(dt: number): void {
    const decMap = <K,>(map: Map<K, number>) => {
      for (const [k, v] of map) {
        const nv = v - dt;
        if (nv <= 0) map.delete(k);
        else map.set(k, nv);
      }
    };
    decMap(this.pairCds);
    decMap(this.chimeCds);
    decMap(this.boostCds);
    decMap(this.orbiterCds);
    if (this.tempBumperGrace > 0) this.tempBumperGrace = Math.max(0, this.tempBumperGrace - dt);
    if (this.player.tetherCd > 0) this.player.tetherCd = Math.max(0, this.player.tetherCd - dt);
    for (const e of this.enemies) {
      if (e.wallSlamCd > 0) e.wallSlamCd = Math.max(0, e.wallSlamCd - dt);
    }
  }

  private stepShot(dt: number): void {
    this.shotTime = Math.min(MAX_SHOT_SECONDS, this.shotTime + dt);
    if (this.shotTime > this.maxShotSeconds) {
      this.maxShotSeconds = this.shotTime;
    }

    // Echo puck delayed spawn
    if (this.echoSpawnDelay > 0) {
      this.echoSpawnDelay -= dt;
      if (this.echoSpawnDelay <= 0 && this.turnOrbsSpawned < MAX_SECONDARY_ORBS) {
        this.orbs.push({
          id: this.nextId++,
          kind: 'echo',
          x: this.echoOrigin.x,
          y: this.echoOrigin.y,
          vx: this.echoOrigin.vx,
          vy: this.echoOrigin.vy,
          r: PLAYER_R - 1,
          life: 2.8,
          bounces: 0,
          portalWarps: 0,
          distSinceEmber: 0,
          wallBeams: 0,
          splitDone: false,
        });
        this.turnOrbsSpawned++;
        this.emitMod('ECHO_PUCK', 'ECHO!', this.echoOrigin.x, this.echoOrigin.y);
      }
    }

    const subDt = dt / SUBSTEPS;
    const dampBase = this.shotTime > SOFT_DAMP_START ? 0.06 : this.getPlayerDragBase();

    for (let s = 0; s < SUBSTEPS; s++) {
      this.tickCooldowns(subDt);
      this.stepPlayerPhysics(subDt, dampBase);
      this.stepOrbsPhysics(subDt, dampBase);
      this.stepMoonOrbit();
      this.stepBombsPhysics(subDt);
      this.stepEnemiesPhysics(subDt);
      this.resolveEnemyVsEnemy();
      this.flushPendingMinis();
    }

    // Clean dead orbs
    this.orbs = this.orbs.filter((o) => o.life > 0 && Math.hypot(o.vx, o.vy) >= SETTLE_SPEED);

    // Early-clear snap: never wait 3–5 seconds after the last enemy is popped!
    if (this.livingEnemies().length === 0) {
      if (this.allClearTimer < 0) this.allClearTimer = 0.36;
      this.allClearTimer -= dt;
      if (this.allClearTimer <= 0) {
        this.player.vx = 0;
        this.player.vy = 0;
        this.orbs = [];
        this.finishTurnBeforeEnemy();
        return;
      }
    }

    const pSpd = Math.hypot(this.player.vx, this.player.vy);
    const anyOrb = this.orbs.length > 0;
    const anyEnemyMoving = this.enemies.some((e) => e.alive && Math.hypot(e.vx, e.vy) >= SETTLE_SPEED);
    const anyBombMoving = this.bombs.some((b) => b.alive && Math.hypot(b.vx, b.vy) >= SETTLE_SPEED);
    const timedOut = this.shotTime >= MAX_SHOT_SECONDS;

    if (timedOut || (pSpd < SETTLE_SPEED && !anyOrb && !anyEnemyMoving && !anyBombMoving)) {
      this.player.vx = 0;
      this.player.vy = 0;
      this.orbs = [];
      for (const e of this.enemies) {
        if (!e.alive) continue;
        e.vx = 0;
        e.vy = 0;
      }
      for (const b of this.bombs) {
        if (!b.alive) continue;
        b.vx = 0;
        b.vy = 0;
      }
      this.beginPostShot();
    }
  }

  private dropEmber(x: number, y: number): void {
    if (this.embers.length >= MAX_EMBERS) {
      this.embers.shift();
    }
    this.embers.push({ id: this.nextId++, x, y, r: 6.5, alive: true, age: 0 });
  }

  private applyDraftingWake(cx: number, cy: number, vx: number, vy: number, subDt: number): void {
    if (!this.has('DRAFTING_WAKE')) return;
    const spd = Math.hypot(vx, vy);
    if (spd < 150) return;
    const wakeX = cx - (vx / spd) * 18;
    const wakeY = cy - (vy / spd) * 18;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = dist(cx, cy, e.x, e.y);
      if (d >= this.player.r + e.r + 4 && d <= this.player.r + e.r + 92) {
        const toW = normalize(wakeX - e.x, wakeY - e.y);
        const pull = enemyMass(e.kind) * 520 * subDt;
        e.vx += toW.x * pull;
        e.vy += toW.y * pull;
        if (!this.draftPulled.has(e.id)) {
          this.draftPulled.add(e.id);
          this.emitMod('DRAFTING_WAKE', 'WAKE', e.x, e.y);
        }
        this.pushWakeLine(e.x, e.y, wakeX, wakeY, '#257A57', 0.14);
      }
    }
  }

  private stepPlayerPhysics(subDt: number, dampBase: number): void {
    const p = this.player;
    this.applyBoostLanes(p, 'player', 980 * this.getBoostAccelMult() * subDt, MAX_SPEED);

    const prevX = p.x;
    const prevY = p.y;
    p.x += p.vx * subDt;
    p.y += p.vy * subDt;

    // EMBER_TRAIL drops persistent popping mines along player path
    if (this.has('EMBER_TRAIL') && Math.hypot(p.vx, p.vy) >= 65) {
      p.distSinceEmber += Math.hypot(p.x - prevX, p.y - prevY);
      if (p.distSinceEmber >= 34) {
        p.distSinceEmber = 0;
        this.dropEmber(p.x, p.y);
      }
    }

    // DRAFTING_WAKE
    this.applyDraftingWake(p.x, p.y, p.vx, p.vy, subDt);

    // Toys: Chime Pegs, Charge Relays, Pedestals, Pop-Gems, Fuse Bombs
    this.checkChimes(p, 'player', true);
    for (const rel of this.relays) {
      if (rel.alive && dist(p.x, p.y, rel.x, rel.y) < p.r + rel.r) {
        this.hitRelay(rel, p);
      }
    }
    this.checkPedestals(p);
    this.checkGems(p);
    this.resolveBodyVsBombs(p, 'p');

    // Damping
    const drag = Math.pow(dampBase, subDt);
    p.vx *= drag;
    p.vy *= drag;
    if (Math.hypot(p.vx, p.vy) < 8) {
      p.vx = 0;
      p.vy = 0;
    }

    // Pockets (player bounces cleanly off edge & interior pockets so WARP_WALLS side wrap stays distinct)
    this.bounceOffPockets(p);

    // Walls (with WARP_WALLS horizontal wrap & Scorched Rails)
    const preWallSpd = Math.hypot(p.vx, p.vy);
    const minX = ARENA.x + p.r;
    const maxX = ARENA.right - p.r;
    const minY = ARENA.y + p.r;
    const maxY = ARENA.bottom - p.r;

    const tryScorchPlayer = (side: WallSide, hx: number, hy: number) => {
      if (!this.playerScorchedThisShot && preWallSpd >= 150 && this.scorchedWalls.includes(side)) {
        this.playerScorchedThisShot = true;
        this.emit({ type: 'scorch_burn', x: hx, y: hy, isPlayer: true });
        this.damagePlayerMidShot(1);
      }
    };

    if (this.has('WARP_WALLS') && p.portalWarps < MAX_PORTAL_WARPS) {
      if (p.x < ARENA.x - 1) {
        p.x = ARENA.right - 3;
        p.portalWarps++;
        this.onPlayerWallBounce(p.x, p.y, -1, 0, true);
      } else if (p.x > ARENA.right + 1) {
        p.x = ARENA.x + 3;
        p.portalWarps++;
        this.onPlayerWallBounce(p.x, p.y, 1, 0, true);
      }
    } else {
      if (p.x < minX) {
        p.x = minX;
        p.vx = Math.abs(p.vx) * WALL_RESTITUTION;
        tryScorchPlayer('left', ARENA.x, p.y);
        this.onPlayerWallBounce(ARENA.x, p.y, 1, 0, false);
      } else if (p.x > maxX) {
        p.x = maxX;
        p.vx = -Math.abs(p.vx) * WALL_RESTITUTION;
        tryScorchPlayer('right', ARENA.right, p.y);
        this.onPlayerWallBounce(ARENA.right, p.y, -1, 0, false);
      }
    }

    if (p.y < minY) {
      p.y = minY;
      p.vy = Math.abs(p.vy) * WALL_RESTITUTION;
      tryScorchPlayer('top', p.x, ARENA.y);
      this.onPlayerWallBounce(p.x, ARENA.y, 0, 1, false);
    } else if (p.y > maxY) {
      p.y = maxY;
      p.vy = -Math.abs(p.vy) * WALL_RESTITUTION;
      tryScorchPlayer('bottom', p.x, ARENA.bottom);
      this.onPlayerWallBounce(p.x, ARENA.bottom, 0, -1, false);
    }

    // Obstacles
    for (const obs of this.obstacles) {
      if (obs.id === this.spawnedTempBumperId && this.tempBumperGrace > 0) continue;
      const dx = p.x - obs.x;
      const dy = p.y - obs.y;
      const d = Math.hypot(dx, dy);
      if (d < p.r + obs.r && d > 1e-4) {
        const nx = dx / d;
        const ny = dy / d;
        p.x = obs.x + nx * (p.r + obs.r + 0.5);
        p.y = obs.y + ny * (p.r + obs.r + 0.5);
        const vn = p.vx * nx + p.vy * ny;
        if (vn < 0) {
          const rest = obs.kind === 'bumper' ? this.getBumperRestitution(this.has('PINBALL_COIL')) : 0.94;
          p.vx -= (1 + rest) * vn * nx;
          p.vy -= (1 + rest) * vn * ny;
          this.capSpeed(p);
          obs.pulse = 1;
          this.onPlayerBumperBounce(obs.x, obs.y, nx, ny, obs.kind === 'bumper', false);
        }
      }
    }

    // Boss orbiting Shield Bumpers (intact only — crackable on hard/banked hits!)
    for (const e of this.enemies) {
      if (!e.alive || e.kind !== 'boss') continue;
      for (const sh of this.getBossShieldPositions(e)) {
        const dx = p.x - sh.x;
        const dy = p.y - sh.y;
        const d = Math.hypot(dx, dy);
        if (d < p.r + sh.r && d > 1e-4) {
          const nx = dx / d;
          const ny = dy / d;
          const preSpd = Math.hypot(p.vx, p.vy);
          p.x = sh.x + nx * (p.r + sh.r + 0.6);
          p.y = sh.y + ny * (p.r + sh.r + 0.6);
          const vn = p.vx * nx + p.vy * ny;
          if (vn < 0) {
            p.vx -= 2.04 * vn * nx;
            p.vy -= 2.04 * vn * ny;
            this.capSpeed(p);
            if (preSpd >= 350 || p.bounces >= 1) {
              this.crackBossShield(e, sh.index, sh.x, sh.y);
            }
            this.onPlayerBumperBounce(sh.x, sh.y, nx, ny, true, true);
          }
        }
      }
    }

    // Player vs Enemies
    for (const e of this.enemies) {
      if (!e.alive) continue;
      this.resolvePlayerEnemy(e);
    }
  }

  private resolveBodyVsBombs(body: { x: number; y: number; vx: number; vy: number; r: number }, prefix: string): void {
    for (const b of this.bombs) {
      if (!b.alive) continue;
      const dx = b.x - body.x;
      const dy = b.y - body.y;
      const d = Math.hypot(dx, dy);
      const minD = body.r + b.r;
      if (d >= minD || d < 1e-4) continue;

      const nx = dx / d;
      const ny = dy / d;
      const ov = minD - d;
      body.x -= nx * ov * 0.55;
      body.y -= ny * ov * 0.55;
      b.x += nx * ov * 0.45;
      b.y += ny * ov * 0.45;

      const key = `${prefix}:b${b.id}`;
      if (this.pairCds.has(key)) continue;
      this.pairCds.set(key, 0.12);

      const spd = Math.hypot(body.vx, body.vy);
      const kb = clamp(290 + spd * 0.62, 290, 620);
      b.vx = nx * kb;
      b.vy = ny * kb;
      b.armed = true;
      b.hitFlash = 1;

      const vn = body.vx * nx + body.vy * ny;
      if (vn > 0) {
        body.vx -= 1.55 * vn * nx;
        body.vy -= 1.55 * vn * ny;
      }
      this.emit({ type: 'bomb_hit', x: b.x, y: b.y });
    }
  }

  private stepBombsPhysics(subDt: number): void {
    const drag = Math.pow(this.shotTime > SOFT_DAMP_START ? 0.06 : this.getEnemyDragBase(), subDt);
    for (const b of this.bombs) {
      if (!b.alive) continue;
      const spd = Math.hypot(b.vx, b.vy);
      if (spd < 4) {
        b.vx = 0;
        b.vy = 0;
        continue;
      }

      this.applyBoostLanes(b, `b:${b.id}`, 860 * this.getBoostAccelMult() * subDt, 600);

      for (const pkt of this.pockets) {
        const pd = dist(b.x, b.y, pkt.x, pkt.y);
        const funPad = pkt.isInterior ? 20 : 18;
        if (pd < pkt.r + b.r + funPad && pd > 1e-3) {
          b.vx += ((pkt.x - b.x) / pd) * 230 * subDt;
          b.vy += ((pkt.y - b.y) / pd) * 230 * subDt;
        }
      }

      b.x += b.vx * subDt;
      b.y += b.vy * subDt;
      b.vx *= drag;
      b.vy *= drag;

      // Void Pocket defuse!
      let defused = false;
      for (const pkt of this.pockets) {
        const catchR = pkt.r + (pkt.isInterior ? 6 : 11);
        if (dist(b.x, b.y, pkt.x, pkt.y) < catchR) {
          b.alive = false;
          this.turnChain++;
          this.emit({ type: 'bomb_defuse', x: pkt.x, y: pkt.y });
          defused = true;
          break;
        }
      }
      if (defused || !b.alive) continue;

      // Armed bomb hitting an enemy detonates for 4 dmg (+2 splash)!
      if (b.armed && spd >= 85) {
        let hitEnemy: VectorEnemy | null = null;
        for (const e of this.enemies) {
          if (!e.alive) continue;
          if (dist(b.x, b.y, e.x, e.y) < b.r + e.r) {
            hitEnemy = e;
            break;
          }
        }
        if (hitEnemy) {
          this.detonateBombOnEnemies(b, hitEnemy);
          continue;
        }
      }

      // Outer walls
      if (b.x - b.r < ARENA.x) {
        b.x = ARENA.x + b.r;
        b.vx = Math.abs(b.vx) * 0.84;
      } else if (b.x + b.r > ARENA.right) {
        b.x = ARENA.right - b.r;
        b.vx = -Math.abs(b.vx) * 0.84;
      }
      if (b.y - b.r < ARENA.y) {
        b.y = ARENA.y + b.r;
        b.vy = Math.abs(b.vy) * 0.84;
      } else if (b.y + b.r > ARENA.bottom) {
        b.y = ARENA.bottom - b.r;
        b.vy = -Math.abs(b.vy) * 0.84;
      }

      // Obstacles
      for (const obs of this.obstacles) {
        const dx = b.x - obs.x;
        const dy = b.y - obs.y;
        const d = Math.hypot(dx, dy);
        if (d < b.r + obs.r && d > 1e-4) {
          const nx = dx / d;
          const ny = dy / d;
          b.x = obs.x + nx * (b.r + obs.r + 0.5);
          b.y = obs.y + ny * (b.r + obs.r + 0.5);
          const vn = b.vx * nx + b.vy * ny;
          if (vn < 0) {
            const rest = obs.kind === 'bumper' ? 1.12 : 0.85;
            b.vx -= (1 + rest) * vn * nx;
            b.vy -= (1 + rest) * vn * ny;
            obs.pulse = 0.85;
          }
        }
      }

      // Moving bombs trigger Pop-Gems and break Charge Relays!
      this.checkGems(b);
      for (const rel of this.relays) {
        if (rel.alive && dist(b.x, b.y, rel.x, rel.y) < b.r + rel.r) {
          this.hitRelay(rel, b);
        }
      }
    }
  }

  private crackBossShield(boss: VectorEnemy, index?: 0 | 1, hitX?: number, hitY?: number): boolean {
    if (!boss.alive || boss.kind !== 'boss') return false;
    let targetIdx: 0 | 1 | -1 = -1;
    if (index !== undefined && boss.shieldBrokenTurns[index] <= 0) {
      targetIdx = index;
    } else if (boss.shieldBrokenTurns[0] <= 0) {
      targetIdx = 0;
    } else if (boss.shieldBrokenTurns[1] <= 0) {
      targetIdx = 1;
    }
    if (targetIdx === -1) return false;

    const sx =
      hitX ??
      boss.x + Math.cos(boss.shieldAngle + (targetIdx === 1 ? Math.PI : 0)) * boss.shieldOrbitR;
    const sy =
      hitY ??
      boss.y + Math.sin(boss.shieldAngle + (targetIdx === 1 ? Math.PI : 0)) * boss.shieldOrbitR;

    boss.shieldBrokenTurns[targetIdx] = 2;
    this.emit({ type: 'shield_crack', x: sx, y: sy });
    this.damageEnemy(boss, 1, 'shield_crack', 0, 0);
    return true;
  }

  private onPlayerWallBounce(hx: number, hy: number, nx: number, ny: number, warp: boolean): void {
    const p = this.player;
    p.bounces++;
    p.wallBounces++;
    this.stats.wallBounces++;
    p.squash = 0.25;
    p.squashAngle = Math.atan2(ny, nx);
    const spd = Math.hypot(p.vx, p.vy);
    this.emit({ type: 'wall_bounce', x: hx, y: hy, speed: spd, warp });

    if (warp) {
      this.emitMod('WARP_WALLS', 'WARP!', hx, hy);
    }

    // SPLITTER_ORBS triggers on 1st bounce OR 1st enemy hit
    this.trySplitterOrbs(p.x, p.y, p.vx, p.vy, nx, ny, 2);

    // WALL_BEAM fires on wall bounces AND WARP_WALLS portal wraps!
    if (this.has('WALL_BEAM') && p.wallBeams < 5 && spd > 90) {
      p.wallBeams++;
      const endX = warp ? (nx > 0 ? ARENA.right : ARENA.x) : nx !== 0 ? (nx > 0 ? ARENA.right : ARENA.x) : hx;
      const startX = warp ? (nx > 0 ? ARENA.x : ARENA.right) : hx;
      const endY = warp ? hy : ny !== 0 ? (ny > 0 ? ARENA.bottom : ARENA.y) : hy;
      this.emitMod('WALL_BEAM', warp ? 'PORTAL BEAM!' : 'BEAM!', hx, hy);
      this.fireBeam(startX, hy, endX, endY, '#D99B26', 9, 'WALL_BEAM');
    }

    // BANK_PULSE charge
    if (this.has('BANK_PULSE') && p.bankPulseCharge < 3) {
      p.bankPulseCharge++;
      this.emitMod('BANK_PULSE', `PULSE +${p.bankPulseCharge}`, hx, hy);
    }

    // BUMPER_WAKE spawns temp bumper on 1st valid wall bounce (lasts 2 full future turns!)
    if (this.has('BUMPER_WAKE') && !warp && !p.bumperWakeUsed && this.obstacles.length < 11) {
      const candidates = [
        { x: p.x, y: p.y },
        { x: p.x + nx * 18, y: p.y + ny * 18 },
        { x: p.x + nx * 32, y: p.y + ny * 32 },
      ];
      for (const c of candidates) {
        const bx = clamp(c.x, ARENA.x + 36, ARENA.right - 36);
        const by = clamp(c.y, ARENA.y + 36, ARENA.bottom - 36);
        if (this.clearOfGeometry(bx, by, 14, 6)) {
          p.bumperWakeUsed = true;
          const obs = this.makeObstacle('bumper', bx, by, 14, true, 3);
          this.obstacles.push(obs);
          this.spawnedTempBumperId = obs.id;
          this.tempBumperGrace = 0.24;
          this.emitMod('BUMPER_WAKE', 'BUMPER!', bx, by);
          break;
        }
      }
    }

    // RICOCHET_ECHO every 3rd bounce
    this.tryRicochetEcho(hx, hy, p.bounces, 3);
  }

  private onPlayerBumperBounce(hx: number, hy: number, nx: number, ny: number, isBumper: boolean, isShield: boolean): void {
    const p = this.player;
    p.bounces++;
    p.squash = 0.28;
    p.squashAngle = Math.atan2(ny, nx);

    const pinball = isBumper && this.has('PINBALL_COIL');
    if (pinball) {
      const spd = Math.hypot(p.vx, p.vy);
      const boosted = Math.min(MAX_SPEED, Math.max(spd * 1.1, 440));
      if (spd > 1e-3) {
        p.vx = (p.vx / spd) * boosted;
        p.vy = (p.vy / spd) * boosted;
      }
      this.emit({ type: 'shockwave', x: hx, y: hy, r: 62, color: '#E5A93B' });
      this.emitMod('PINBALL_COIL', 'COIL!', hx, hy);
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (dist(hx, hy, e.x, e.y) <= e.r + 62) {
          this.damageEnemy(e, 1, 'PINBALL_COIL', 0, 0);
        }
      }
      for (const rel of this.relays) {
        if (rel.alive && dist(hx, hy, rel.x, rel.y) <= rel.r + 62) {
          this.hitRelay(rel);
        }
      }
    }

    // Charge BANK_PULSE on all obstacle bounces (bumpers & pillars)
    if (this.has('BANK_PULSE') && p.bankPulseCharge < 3) {
      p.bankPulseCharge++;
      this.emitMod('BANK_PULSE', `PULSE +${p.bankPulseCharge}`, hx, hy);
    }

    this.emit({ type: 'bumper_hit', x: hx, y: hy, pinball, shield: isShield });
    this.trySplitterOrbs(p.x, p.y, p.vx, p.vy, nx, ny, 2);
    this.tryRicochetEcho(hx, hy, p.bounces, 3);
  }

  private trySplitterOrbs(
    x: number,
    y: number,
    vx: number,
    vy: number,
    nx: number,
    ny: number,
    count: number,
    fromOrb?: VectorOrb
  ): void {
    if (!this.has('SPLITTER_ORBS')) return;
    if (fromOrb) {
      if (fromOrb.splitDone) return;
      fromOrb.splitDone = true;
    } else {
      if (this.player.splitDone) return;
      this.player.splitDone = true;
    }
    const v = normalize(vx, vy);
    const angles = count === 1 ? [Math.atan2(v.x, -v.y)] : [Math.atan2(v.x, -v.y), Math.atan2(-v.x, v.y)];
    let spawned = 0;
    for (const a of angles) {
      if (this.turnOrbsSpawned >= MAX_SECONDARY_ORBS) break;
      let ox = Math.cos(a);
      let oy = Math.sin(a);
      // Bias inward so mini-orbs don't immediately slam back into the rail
      const dot = ox * nx + oy * ny;
      if (dot < -0.35 && Math.hypot(nx, ny) > 0.5) {
        ox += nx * 0.9;
        oy += ny * 0.9;
        const rn = normalize(ox, oy);
        ox = rn.x;
        oy = rn.y;
      }
      this.orbs.push({
        id: this.nextId++,
        kind: 'mini',
        x: clamp(x + ox * 14, ARENA.x + 12, ARENA.right - 12),
        y: clamp(y + oy * 14, ARENA.y + 12, ARENA.bottom - 12),
        vx: ox * 425,
        vy: oy * 425,
        r: MINI_ORB_R,
        life: 2.2,
        bounces: 0,
        portalWarps: 0,
        distSinceEmber: 0,
        wallBeams: 0,
        splitDone: true,
      });
      this.turnOrbsSpawned++;
      spawned++;
    }
    if (spawned > 0) this.emitMod('SPLITTER_ORBS', 'SPLIT!', x, y);
  }

  private tryRicochetEcho(bx: number, by: number, bounceCount: number, every: number): void {
    if (!this.has('RICOCHET_ECHO')) return;
    if (bounceCount <= 0 || bounceCount % every !== 0) return;
    if (this.turnOrbsSpawned >= MAX_SECONDARY_ORBS) return;
    const alive = this.livingEnemies();
    const target = alive.reduce<VectorEnemy | null>((best, e) => {
      if (!best) return e;
      return dist(bx, by, e.x, e.y) < dist(bx, by, best.x, best.y) ? e : best;
    }, null);
    const dir = target ? normalize(target.x - bx, target.y - by) : { x: 0, y: -1 };
    this.orbs.push({
      id: this.nextId++,
      kind: 'chime',
      x: clamp(bx + dir.x * 12, ARENA.x + 12, ARENA.right - 12),
      y: clamp(by + dir.y * 12, ARENA.y + 12, ARENA.bottom - 12),
      vx: dir.x * 430,
      vy: dir.y * 430,
      r: MINI_ORB_R,
      life: 2.4,
      bounces: 0,
      portalWarps: 0,
      distSinceEmber: 0,
      wallBeams: 0,
      splitDone: true,
    });
    this.turnOrbsSpawned++;
    this.emitMod('RICOCHET_ECHO', 'CHIME!', bx, by);
  }

  private resolvePlayerEnemy(e: VectorEnemy): void {
    const p = this.player;
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d = Math.hypot(dx, dy);
    const minD = p.r + e.r;
    if (d >= minD || d < 1e-4) return;

    const nx = dx / d;
    const ny = dy / d;
    const phaseSlice = this.has('PHASE_BANK') && p.bounces >= 1;

    if (!phaseSlice) {
      const ov = minD - d;
      p.x -= nx * ov * 0.62;
      p.y -= ny * ov * 0.62;
      e.x += nx * ov * 0.38;
      e.y += ny * ov * 0.38;
    }

    const key = `p:${e.id}`;
    if (this.pairCds.has(key)) return;
    this.pairCds.set(key, phaseSlice ? 0.18 : 0.11);

    const pSpd = Math.hypot(p.vx, p.vy);
    const bankShot = p.bounces >= 1 && pSpd >= BANK_POWER_MIN_SPEED;
    const powerHit = pSpd >= POWER_HIT_SPEED || bankShot;
    const mass = enemyMass(e.kind);

    // Armored Block directional front shield (bypassed by PHASE_BANK!)
    let flankBonus = 0;
    if (e.hasFrontArmor && !phaseSlice) {
      const hitAngle = Math.atan2(p.y - e.y, p.x - e.x);
      const diff = Math.abs(wrapAngle(hitAngle - e.armorAngle));
      if (diff <= 1.0) {
        const vn = p.vx * nx + p.vy * ny;
        if (vn > 0) {
          p.vx -= (1 + 1.15 * 0.68) * vn * nx;
          p.vy -= (1 + 1.15 * 0.68) * vn * ny;
          p.squash = 0.28;
          p.squashAngle = Math.atan2(ny, nx);
        }
        const smallKb = clamp(275 + pSpd * 0.56, 265, 560) * mass * 0.22;
        this.applyEnemyKnock(e, nx * smallKb, ny * smallKb);
        this.emit({ type: 'armor_block', x: e.x + Math.cos(e.armorAngle) * e.r, y: e.y + Math.sin(e.armorAngle) * e.r });
        return;
      } else if (p.bounces >= 1) {
        flankBonus = 1;
        this.emit({ type: 'flank_hit', x: e.x, y: e.y });
      }
    }

    const dmg = (powerHit ? 2 : 1) + flankBonus;
    const kb = clamp(275 + pSpd * 0.56, 265, 560) * mass * (bankShot ? 1.12 : 1);

    // Apply player velocity change BEFORE damageEnemy() so SECOND_WIND boosts post-bounce speed!
    if (phaseSlice) {
      const boosted = Math.min(MAX_SPEED, pSpd * 1.1);
      if (pSpd > 1e-3) {
        p.vx = (p.vx / pSpd) * boosted;
        p.vy = (p.vy / pSpd) * boosted;
      }
      this.emitMod('PHASE_BANK', 'PHASE!', e.x, e.y);
    } else {
      const vn = p.vx * nx + p.vy * ny;
      if (vn > 0) {
        const bounceRest = e.kind === 'block' ? 1.08 : 0.88;
        p.vx -= (1 + bounceRest * 0.68) * vn * nx;
        p.vy -= (1 + bounceRest * 0.68) * vn * ny;
        p.squash = 0.28;
        p.squashAngle = Math.atan2(ny, nx);
      }
    }

    this.applyEnemyKnock(e, nx * kb, ny * kb);
    this.damageEnemy(e, dmg, 'striker', 0, 0, powerHit, Math.atan2(ny, nx), bankShot);

    // SPLITTER_ORBS also triggers on 1st enemy hit
    this.trySplitterOrbs(e.x, e.y, p.vx, p.vy, -nx, -ny, 2);

    // SNAP_TETHER zaps nearest other foe
    if (this.has('SNAP_TETHER') && p.tetherCd <= 0) {
      p.tetherCd = 0.08;
      this.triggerSnapTether(e);
    }

    // BANK_PULSE discharge (never kicks primary target upward via normalize(0,0)!)
    if (this.has('BANK_PULSE') && p.bankPulseCharge > 0) {
      const ch = p.bankPulseCharge;
      p.bankPulseCharge = 0;
      const rad = 70 + ch * 24;
      const pulseDmg = ch >= 3 ? 2 : 1;
      this.emit({ type: 'shockwave', x: e.x, y: e.y, r: rad, color: '#D95D39' });
      this.emitMod('BANK_PULSE', `PULSE ×${ch}`, e.x, e.y);
      if (e.alive) {
        const em = enemyMass(e.kind);
        this.applyEnemyKnock(e, nx * (90 + ch * 25) * em, ny * (90 + ch * 25) * em);
        this.damageEnemy(e, pulseDmg, 'BANK_PULSE', 0, 0);
      }
      for (const other of this.enemies) {
        if (!other.alive || other.id === e.id) continue;
        const od = dist(e.x, e.y, other.x, other.y);
        if (od <= rad + other.r) {
          const on = normalize(other.x - e.x, other.y - e.y);
          const m = enemyMass(other.kind);
          this.applyEnemyKnock(other, on.x * (220 + ch * 65) * m, on.y * (220 + ch * 65) * m);
          this.damageEnemy(other, pulseDmg, 'BANK_PULSE', 0, 0);
        }
      }
      for (const rel of this.relays) {
        if (rel.alive && dist(e.x, e.y, rel.x, rel.y) <= rad + rel.r) {
          this.hitRelay(rel);
        }
      }
    }
  }

  private triggerSnapTether(source: VectorEnemy): void {
    let best: VectorEnemy | null = null;
    let bestD = 175;
    for (const other of this.enemies) {
      if (!other.alive || other.id === source.id) continue;
      const d = dist(source.x, source.y, other.x, other.y);
      if (d < bestD) {
        bestD = d;
        best = other;
      }
    }
    if (best) {
      this.emit({ type: 'tether', x1: source.x, y1: source.y, x2: best.x, y2: best.y, color: '#366899' });
      this.emitMod('SNAP_TETHER', 'ZAP!', best.x, best.y);
      const tug = normalize(source.x - best.x, source.y - best.y);
      const m = enemyMass(best.kind);
      best.vx += tug.x * 110 * m;
      best.vy += tug.y * 110 * m;
      if (this.has('LINK_ARC')) best.linked = true;
      this.damageEnemy(best, 1, 'SNAP_TETHER', 0, 0);
    }
  }

  private stepMoonOrbit(): void {
    if (!this.has('MOON_ORBIT')) return;
    const sat = this.getOrbitSatellitePos();
    for (const rel of this.relays) {
      if (rel.alive && dist(sat.x, sat.y, rel.x, rel.y) < sat.r + rel.r) {
        this.hitRelay(rel);
      }
    }
    for (const e of this.enemies) {
      if (!e.alive || this.orbiterCds.has(e.id)) continue;
      if (dist(sat.x, sat.y, e.x, e.y) < sat.r + e.r) {
        this.orbiterCds.set(e.id, 0.26);
        const n = normalize(e.x - this.player.x, e.y - this.player.y);
        const m = enemyMass(e.kind);
        this.applyEnemyKnock(e, n.x * 225 * m, n.y * 225 * m);
        this.emitMod('MOON_ORBIT', 'ORBIT!', sat.x, sat.y);
        this.damageEnemy(e, 1, 'MOON_ORBIT', 0, 0);
        if (this.has('SNAP_TETHER') && this.player.tetherCd <= 0) {
          this.player.tetherCd = 0.08;
          this.triggerSnapTether(e);
        }
      }
    }
  }

  private stepOrbsPhysics(subDt: number, dampBase: number): void {
    for (const orb of this.orbs) {
      if (orb.life <= 0) continue;
      orb.life -= subDt;
      const isHeavyCopy = orb.kind === 'echo' || orb.kind === 'ghost';

      // Homing steer for RICOCHET_ECHO chime orbs
      if (orb.kind === 'chime') {
        const alive = this.livingEnemies();
        if (alive.length > 0) {
          const target = alive.reduce((best, e) =>
            dist(orb.x, orb.y, e.x, e.y) < dist(orb.x, orb.y, best.x, best.y) ? e : best
          );
          const spd = Math.hypot(orb.vx, orb.vy);
          if (spd > 30) {
            const curA = Math.atan2(orb.vy, orb.vx);
            const tgtA = Math.atan2(target.y - orb.y, target.x - orb.x);
            let diff = tgtA - curA;
            while (diff > Math.PI) diff -= Math.PI * 2;
            while (diff < -Math.PI) diff += Math.PI * 2;
            const maxTurn = 5.5 * subDt;
            const newA = curA + clamp(diff, -maxTurn, maxTurn);
            orb.vx = Math.cos(newA) * spd;
            orb.vy = Math.sin(newA) * spd;
          }
        }
      }

      this.applyBoostLanes(orb, `orb:${orb.id}`, 900 * this.getBoostAccelMult() * subDt, MAX_SPEED);
      const prevX = orb.x;
      const prevY = orb.y;
      orb.x += orb.vx * subDt;
      orb.y += orb.vy * subDt;

      // EMBER_TRAIL synergy on Echo Puck & Ghost Twin
      if (isHeavyCopy && this.has('EMBER_TRAIL') && Math.hypot(orb.vx, orb.vy) >= 85) {
        orb.distSinceEmber += Math.hypot(orb.x - prevX, orb.y - prevY);
        if (orb.distSinceEmber >= 46) {
          orb.distSinceEmber = 0;
          this.dropEmber(orb.x, orb.y);
        }
      }

      this.checkChimes(orb, `orb:${orb.id}`, false);
      this.checkPedestals(orb);
      this.checkGems(orb);
      for (const rel of this.relays) {
        if (rel.alive && dist(orb.x, orb.y, rel.x, rel.y) < orb.r + rel.r) {
          this.hitRelay(rel, orb);
        }
      }
      this.resolveBodyVsBombs(orb, `o${orb.id}`);

      const drag = Math.pow(orb.kind === 'mini' || orb.kind === 'bead' ? 0.38 : dampBase, subDt);
      orb.vx *= drag;
      orb.vy *= drag;

      // Void pocket lip bounce on Echo/Ghost copies
      if (isHeavyCopy) {
        this.bounceOffPockets(orb);
      }

      // Walls (+ WARP_WALLS & WALL_BEAM synergies on Echo/Ghost!)
      let wallBounced = false;
      let orbWarp = false;
      let bnx = 0;
      let bny = 0;
      if (isHeavyCopy && this.has('WARP_WALLS') && orb.portalWarps < MAX_ORB_PORTAL_WARPS) {
        if (orb.x < ARENA.x - 1) {
          orb.x = ARENA.right - 3;
          orb.portalWarps++;
          wallBounced = true;
          orbWarp = true;
          bnx = -1;
        } else if (orb.x > ARENA.right + 1) {
          orb.x = ARENA.x + 3;
          orb.portalWarps++;
          wallBounced = true;
          orbWarp = true;
          bnx = 1;
        }
      } else {
        if (orb.x - orb.r < ARENA.x) {
          orb.x = ARENA.x + orb.r;
          orb.vx = Math.abs(orb.vx) * WALL_RESTITUTION;
          wallBounced = true;
          bnx = 1;
        } else if (orb.x + orb.r > ARENA.right) {
          orb.x = ARENA.right - orb.r;
          orb.vx = -Math.abs(orb.vx) * WALL_RESTITUTION;
          wallBounced = true;
          bnx = -1;
        }
      }
      if (orb.y - orb.r < ARENA.y) {
        orb.y = ARENA.y + orb.r;
        orb.vy = Math.abs(orb.vy) * WALL_RESTITUTION;
        wallBounced = true;
        bny = 1;
      } else if (orb.y + orb.r > ARENA.bottom) {
        orb.y = ARENA.bottom - orb.r;
        orb.vy = -Math.abs(orb.vy) * WALL_RESTITUTION;
        wallBounced = true;
        bny = -1;
      }

      if (wallBounced) {
        orb.bounces++;
        if (isHeavyCopy && this.has('WALL_BEAM') && orb.wallBeams < 2 && Math.hypot(orb.vx, orb.vy) > 90) {
          orb.wallBeams++;
          const startX = orbWarp ? (bnx > 0 ? ARENA.x : ARENA.right) : orb.x;
          const endX = bnx !== 0 ? (bnx > 0 ? ARENA.right : ARENA.x) : orb.x;
          const endY = orbWarp ? orb.y : bny !== 0 ? (bny > 0 ? ARENA.bottom : ARENA.y) : orb.y;
          this.emitMod('WALL_BEAM', orbWarp ? 'PORTAL BEAM!' : 'BEAM!', orb.x, orb.y);
          this.fireBeam(startX, orb.y, endX, endY, '#D99B26', 7, 'WALL_BEAM');
        }
        if (isHeavyCopy) {
          this.tryRicochetEcho(orb.x, orb.y, orb.bounces, 4);
        }
      }

      // Obstacles (+ PINBALL_COIL synergy on Echo/Ghost!)
      for (const obs of this.obstacles) {
        const dx = orb.x - obs.x;
        const dy = orb.y - obs.y;
        const d = Math.hypot(dx, dy);
        if (d < orb.r + obs.r && d > 1e-4) {
          const nx = dx / d;
          const ny = dy / d;
          orb.x = obs.x + nx * (orb.r + obs.r + 0.4);
          orb.y = obs.y + ny * (orb.r + obs.r + 0.4);
          const vn = orb.vx * nx + orb.vy * ny;
          if (vn < 0) {
            const coil = isHeavyCopy && obs.kind === 'bumper' && this.has('PINBALL_COIL');
            const rest = obs.kind === 'bumper' ? (coil ? 1.18 : 1.06) : 0.92;
            orb.vx -= (1 + rest) * vn * nx;
            orb.vy -= (1 + rest) * vn * ny;
            orb.bounces++;
            if (coil) {
              obs.pulse = 0.85;
              this.emit({ type: 'shockwave', x: obs.x, y: obs.y, r: 46, color: '#E5A93B' });
              this.emitMod('PINBALL_COIL', 'COIL!', obs.x, obs.y);
              for (const e of this.enemies) {
                if (e.alive && dist(obs.x, obs.y, e.x, e.y) <= e.r + 46) {
                  this.damageEnemy(e, 1, 'PINBALL_COIL', 0, 0);
                }
              }
              for (const rel of this.relays) {
                if (rel.alive && dist(obs.x, obs.y, rel.x, rel.y) <= rel.r + 46) {
                  this.hitRelay(rel);
                }
              }
            }
          }
        }
      }

      // Boss orbiting shields block orbs too
      for (const e of this.enemies) {
        if (!e.alive || e.kind !== 'boss') continue;
        for (const sh of this.getBossShieldPositions(e)) {
          const dx = orb.x - sh.x;
          const dy = orb.y - sh.y;
          const d = Math.hypot(dx, dy);
          if (d < orb.r + sh.r && d > 1e-4) {
            const nx = dx / d;
            const ny = dy / d;
            orb.x = sh.x + nx * (orb.r + sh.r + 0.5);
            orb.y = sh.y + ny * (orb.r + sh.r + 0.5);
            const vn = orb.vx * nx + orb.vy * ny;
            if (vn < 0) {
              orb.vx -= 2.0 * vn * nx;
              orb.vy -= 2.0 * vn * ny;
              if (isHeavyCopy && Math.hypot(orb.vx, orb.vy) >= 340) {
                this.crackBossShield(e, sh.index, sh.x, sh.y);
              }
            }
          }
        }
      }

      // Orbs vs enemies
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const dx = e.x - orb.x;
        const dy = e.y - orb.y;
        const d = Math.hypot(dx, dy);
        if (d < orb.r + e.r && d > 1e-4) {
          const nx = dx / d;
          const ny = dy / d;
          const ov = orb.r + e.r - d;
          orb.x -= nx * ov * 0.6;
          orb.y -= ny * ov * 0.6;
          e.x += nx * ov * 0.4;
          e.y += ny * ov * 0.4;

          const key = `o${orb.id}:${e.id}`;
          if (!this.pairCds.has(key)) {
            this.pairCds.set(key, 0.14);
            const orbSpd = Math.hypot(orb.vx, orb.vy);
            const echoPower = orb.kind === 'echo' && (orbSpd >= POWER_HIT_SPEED || orb.bounces >= 1);
            const m = enemyMass(e.kind);
            const kb = (isHeavyCopy ? 305 : 225) * m;
            this.applyEnemyKnock(e, nx * kb, ny * kb);
            this.damageEnemy(e, echoPower ? 2 : 1, orb.kind, 0, 0, echoPower, Math.atan2(ny, nx));

            const vn = orb.vx * nx + orb.vy * ny;
            if (vn > 0) {
              orb.vx -= 1.8 * vn * nx;
              orb.vy -= 1.8 * vn * ny;
            }

            if ((isHeavyCopy || orb.kind === 'mini') && this.has('SNAP_TETHER') && this.player.tetherCd <= 0) {
              this.player.tetherCd = 0.08;
              this.triggerSnapTether(e);
            }
          }
        }
      }
    }
  }

  private stepEnemiesPhysics(subDt: number): void {
    const eDrag = Math.pow(this.shotTime > SOFT_DAMP_START ? 0.06 : this.getEnemyDragBase(), subDt);

    // Continuous GRAVITY_SINK pull (now works in shot, boomerang, AND rest_settle!)
    if (this.gravityWells.length > 0) {
      for (const w of this.gravityWells) {
        for (const e of this.enemies) {
          if (!e.alive) continue;
          const d = dist(e.x, e.y, w.x, w.y);
          if (d < w.r && d > 8) {
            const n = normalize(w.x - e.x, w.y - e.y);
            const m = enemyMass(e.kind);
            e.vx += n.x * 290 * m * subDt;
            e.vy += n.y * 290 * m * subDt;
          }
        }
      }
    }

    for (const e of this.enemies) {
      if (!e.alive) continue;
      const spd = Math.hypot(e.vx, e.vy);
      if (spd < 4) {
        e.vx = 0;
        e.vy = 0;
        continue;
      }

      this.applyBoostLanes(e, `e:${e.id}`, 820 * this.getBoostAccelMult() * subDt, 560);

      // Gentle Void Pocket lip funneling for moving non-boss enemies (edge & interior pits)
      if (e.kind !== 'boss' && spd >= 24) {
        for (const pkt of this.pockets) {
          const pd = dist(e.x, e.y, pkt.x, pkt.y);
          const funPad = pkt.isInterior ? 20 : 18;
          if (pd < pkt.r + e.r + funPad && pd > 1e-3) {
            e.vx += ((pkt.x - e.x) / pd) * 220 * subDt;
            e.vy += ((pkt.y - e.y) / pd) * 220 * subDt;
          }
        }
      }

      e.x += e.vx * subDt;
      e.y += e.vy * subDt;
      e.vx *= eDrag;
      e.vy *= eDrag;

      // Void pocket KO check (instant KO non-boss & suppresses Splitter split!)
      let fellInPocket = false;
      for (const pkt of this.pockets) {
        const catchR = pkt.r + (pkt.isInterior ? 6 : 11);
        if (dist(e.x, e.y, pkt.x, pkt.y) < catchR) {
          if (e.kind === 'boss') {
            const bn = pkt.isInterior ? normalize(e.x - pkt.x, e.y - pkt.y) : { x: pkt.nx, y: pkt.ny };
            e.x = pkt.x + bn.x * (pkt.r + e.r + 6);
            e.y = pkt.y + bn.y * (pkt.r + e.r + 6);
            e.vx = bn.x * 240;
            e.vy = bn.y * 240;
            this.crackBossShield(e);
            this.damageEnemy(e, 3, 'void', 0, 0);
          } else {
            this.damageEnemy(e, 999, 'void', 0, 0);
          }
          fellInPocket = true;
          break;
        }
      }
      if (fellInPocket || !e.alive) continue;

      // Outer walls (baseline slam dmg on knocked foes + SPIKE_WALLS bonus + Scorched Rail +2 Burn!)
      let wallHit = false;
      let hitScorchedSide = false;
      if (e.x - e.r < ARENA.x) {
        e.x = ARENA.x + e.r;
        e.vx = Math.abs(e.vx) * 0.8;
        wallHit = true;
        if (this.scorchedWalls.includes('left')) hitScorchedSide = true;
      } else if (e.x + e.r > ARENA.right) {
        e.x = ARENA.right - e.r;
        e.vx = -Math.abs(e.vx) * 0.8;
        wallHit = true;
        if (this.scorchedWalls.includes('right')) hitScorchedSide = true;
      }
      if (e.y - e.r < ARENA.y) {
        e.y = ARENA.y + e.r;
        e.vy = Math.abs(e.vy) * 0.8;
        wallHit = true;
        if (this.scorchedWalls.includes('top')) hitScorchedSide = true;
      } else if (e.y + e.r > ARENA.bottom) {
        e.y = ARENA.bottom - e.r;
        e.vy = -Math.abs(e.vy) * 0.8;
        wallHit = true;
        if (this.scorchedWalls.includes('bottom')) hitScorchedSide = true;
      }

      const spike = this.has('SPIKE_WALLS');
      const slamThresh = spike
        ? e.kind === 'boss'
          ? BOSS_SPIKE_SLAM_SPEED
          : SPIKE_WALL_SLAM_SPEED
        : WALL_SLAM_SPEED;
      if (wallHit && hitScorchedSide && spd >= 90 && e.wallSlamCd <= 0) {
        this.emit({ type: 'scorch_burn', x: e.x, y: e.y, isPlayer: false });
        if (e.kind === 'boss') {
          this.crackBossShield(e);
        }
        this.damageEnemy(e, 2, 'scorch', 0, 0);
      }
      if (e.alive && wallHit && spd >= slamThresh && e.wallSlamCd <= 0) {
        e.wallSlamCd = 0.22;
        this.damageEnemy(e, spike ? 2 : 1, spike ? 'SPIKE_WALLS' : 'wall_slam', 0, 0);
        if (spike) {
          if (e.alive && e.kind === 'boss') {
            this.crackBossShield(e);
            this.emitMod('SPIKE_WALLS', 'SPIKE!', e.x, e.y);
          } else if (e.alive) {
            e.stunned = true;
            e.vx *= 1.25;
            e.vy *= 1.25;
            this.emitMod('SPIKE_WALLS', 'STUN!', e.x, e.y);
          } else {
            this.emitMod('SPIKE_WALLS', 'SPIKE!', e.x, e.y);
          }
        }
      } else if (e.alive && wallHit && hitScorchedSide && spd >= 90 && e.wallSlamCd <= 0) {
        e.wallSlamCd = 0.22;
      }

      // Moving knocked enemies can smash Charge Relays!
      if (e.alive && spd >= 60) {
        for (const rel of this.relays) {
          if (rel.alive && dist(e.x, e.y, rel.x, rel.y) < e.r + rel.r) {
            this.hitRelay(rel);
          }
        }
      }

      // Obstacles (baseline bumper slam dmg on fast knocked foes)
      for (const obs of this.obstacles) {
        const dx = e.x - obs.x;
        const dy = e.y - obs.y;
        const d = Math.hypot(dx, dy);
        if (d < e.r + obs.r && d > 1e-4) {
          const nx = dx / d;
          const ny = dy / d;
          e.x = obs.x + nx * (e.r + obs.r + 0.5);
          e.y = obs.y + ny * (e.r + obs.r + 0.5);
          const vn = e.vx * nx + e.vy * ny;
          if (vn < 0) {
            const rest = obs.kind === 'bumper' ? this.getEnemyBumperRestitution() : 0.78;
            e.vx -= (1 + rest) * vn * nx;
            e.vy -= (1 + rest) * vn * ny;
            obs.pulse = 0.85;
            if (obs.kind === 'bumper' && spd >= 95 && e.wallSlamCd <= 0) {
              e.wallSlamCd = 0.18;
              this.damageEnemy(e, 1, 'bumper', 0, 0);
            }
          }
        }
      }

      // Knocked non-boss enemies slamming into intact Boss shields crack them!
      if (e.kind !== 'boss' && spd >= 110) {
        for (const boss of this.enemies) {
          if (!boss.alive || boss.kind !== 'boss') continue;
          for (const sh of this.getBossShieldPositions(boss)) {
            if (dist(e.x, e.y, sh.x, sh.y) < e.r + sh.r) {
              const n = normalize(e.x - sh.x, e.y - sh.y);
              e.x = sh.x + n.x * (e.r + sh.r + 1);
              e.y = sh.y + n.y * (e.r + sh.r + 1);
              e.vx = n.x * 160;
              e.vy = n.y * 160;
              this.crackBossShield(boss, sh.index, sh.x, sh.y);
              break;
            }
          }
        }
      }

      // Ember mines
      for (const em of this.embers) {
        if (!em.alive) continue;
        if (dist(e.x, e.y, em.x, em.y) < e.r + em.r + 5) {
          em.alive = false;
          this.emit({ type: 'ember_pop', x: em.x, y: em.y });
          this.emitMod('EMBER_TRAIL', 'POP!', em.x, em.y);
          this.damageEnemy(e, 1, 'EMBER_TRAIL', 0, 0);
        }
      }

      // Pop-Gems triggered by knocked enemies too!
      this.checkGems(e);
    }
  }

  private resolveEnemyVsEnemy(): void {
    for (let i = 0; i < this.enemies.length; i++) {
      const a = this.enemies[i];
      if (!a.alive) continue;
      for (let j = i + 1; j < this.enemies.length; j++) {
        const b = this.enemies[j];
        if (!b.alive) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const minD = a.r + b.r;
        if (d >= minD || d < 1e-4) continue;

        const nx = dx / d;
        const ny = dy / d;
        const ov = minD - d;
        a.x -= nx * ov * 0.5;
        a.y -= ny * ov * 0.5;
        b.x += nx * ov * 0.5;
        b.y += ny * ov * 0.5;

        const rel = Math.hypot(a.vx - b.vx, a.vy - b.vy);
        if (rel >= 60) {
          const key = `ee:${Math.min(a.id, b.id)}:${Math.max(a.id, b.id)}`;
          if (!this.pairCds.has(key)) {
            this.pairCds.set(key, 0.2);
            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2;
            this.stats.dominoHits++;
            const fuse = this.has('DOMINO_FUSE');
            this.emit({ type: 'domino_hit', x: mx, y: my, fused: fuse });

            const p = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
            if (p > 0) {
              a.vx -= p * 0.92 * nx;
              a.vy -= p * 0.92 * ny;
              b.vx += p * 0.92 * nx;
              b.vy += p * 0.92 * ny;
            }

            const dominoDmg = fuse ? 2 : 1;
            const aBonus = a.kind === 'boss' ? 1 : 0;
            const bBonus = b.kind === 'boss' ? 1 : 0;
            this.damageEnemy(a, dominoDmg + aBonus, fuse ? 'DOMINO_FUSE' : 'domino', 0, 0);
            this.damageEnemy(b, dominoDmg + bBonus, fuse ? 'DOMINO_FUSE' : 'domino', 0, 0);

            if (fuse) {
              this.emitMod('DOMINO_FUSE', 'FUSE!', mx, my);
              this.emit({ type: 'shockwave', x: mx, y: my, r: 84, color: '#D95D39' });
              for (const c of this.enemies) {
                if (!c.alive || c.id === a.id || c.id === b.id) continue;
                if (dist(c.x, c.y, mx, my) <= 84 + c.r) {
                  this.damageEnemy(c, 1, 'DOMINO_FUSE', 0, 0);
                }
              }
              for (const rel of this.relays) {
                if (rel.alive && dist(rel.x, rel.y, mx, my) <= 84 + rel.r) {
                  this.hitRelay(rel);
                }
              }
              if (this.has('SNAP_TETHER') && this.player.tetherCd <= 0) {
                this.player.tetherCd = 0.08;
                this.triggerSnapTether(a.alive ? a : b);
              }
            }
          }
        }
      }
    }
  }

  private checkChimes(body: { x: number; y: number; vx: number; vy: number; r: number }, keyPrefix: string, isPlayer: boolean): void {
    for (const ch of this.chimes) {
      const k = `${keyPrefix}:${ch.id}`;
      if (this.chimeCds.has(k)) continue;
      if (dist(body.x, body.y, ch.x, ch.y) < body.r + ch.r) {
        this.chimeCds.set(k, 0.34);
        ch.pingFlash = 1;
        this.turnChain++;
        this.stats.chimePings++;
        const spd = Math.hypot(body.vx, body.vy);
        if (spd > 20 && spd < MAX_SPEED) {
          const boost = isPlayer
            ? Math.min(MAX_SPEED, Math.max(spd * 1.24, 380))
            : Math.min(MAX_SPEED, spd * 1.12);
          body.vx = (body.vx / spd) * boost;
          body.vy = (body.vy / spd) * boost;
        }
        this.emit({ type: 'chime_ping', x: ch.x, y: ch.y, noteIdx: this.turnChimeIdx++ % 10 });
      }
    }
  }

  private checkPedestals(body: { x: number; y: number; r: number }): void {
    for (const ped of this.pedestals) {
      if (ped.collected) continue;
      if (dist(body.x, body.y, ped.x, ped.y) < body.r + ped.r + 3) {
        ped.collected = true;
        this.stats.pedestalsCollected++;
        this.tempShields = Math.min(2, this.tempShields + 1);
        this.turnChain++;
        this.emit({ type: 'pedestal_hit', x: ped.x, y: ped.y });
        this.emit({ type: 'guard_gain', x: this.player.x, y: this.player.y });
      }
    }
  }

  private checkGems(body: { x: number; y: number; r: number }): void {
    for (const g of this.gems) {
      if (!g.alive) continue;
      if (dist(body.x, body.y, g.x, g.y) < body.r + g.r) {
        g.alive = false;
        this.turnChain++;
        this.emit({ type: 'gem_pop', x: g.x, y: g.y, combo: this.turnChain });
        this.emit({ type: 'shockwave', x: g.x, y: g.y, r: 74, color: '#E5A93B' });
        for (const rel of this.relays) {
          if (rel.alive && dist(g.x, g.y, rel.x, rel.y) <= rel.r + 74) {
            this.hitRelay(rel);
          }
        }
        for (const b of this.bombs) {
          if (!b.alive) continue;
          const bd = dist(g.x, g.y, b.x, b.y);
          if (bd <= b.r + 74) {
            const n = normalize(b.x - g.x, b.y - g.y);
            b.vx += n.x * 320;
            b.vy += n.y * 320;
            b.armed = true;
            b.hitFlash = 0.8;
          }
        }
        for (const e of this.enemies) {
          if (!e.alive) continue;
          if (e.kind === 'boss') {
            for (const sh of this.getBossShieldPositions(e)) {
              if (dist(g.x, g.y, sh.x, sh.y) <= sh.r + 74) {
                this.crackBossShield(e, sh.index, sh.x, sh.y);
                break;
              }
            }
          }
          const d = dist(g.x, g.y, e.x, e.y);
          if (d <= e.r + 74) {
            const n = normalize(e.x - g.x, e.y - g.y);
            const m = enemyMass(e.kind);
            this.applyEnemyKnock(e, n.x * 265 * m, n.y * 265 * m);
            this.damageEnemy(e, 1, 'gem', 0, 0);
          }
        }
      }
    }
  }

  private applyBoostLanes(body: { x: number; y: number; vx: number; vy: number }, keyPrefix: string, accel: number, maxSpd: number): void {
    for (const lane of this.boostLanes) {
      if (pointInBoostLane(body.x, body.y, lane, 4)) {
        body.vx += lane.dirX * accel;
        body.vy += lane.dirY * accel;
        const spd = Math.hypot(body.vx, body.vy);
        if (spd > maxSpd) {
          body.vx = (body.vx / spd) * maxSpd;
          body.vy = (body.vy / spd) * maxSpd;
        }
        const k = `${keyPrefix}:${lane.id}`;
        if (!this.boostCds.has(k)) {
          this.boostCds.set(k, 0.45);
          if (keyPrefix === 'player') {
            this.emit({ type: 'boost_pad', x: body.x, y: body.y });
          }
        }
      }
    }
  }

  private applyEnemyKnock(e: VectorEnemy, ivx: number, ivy: number): void {
    e.vx += ivx;
    e.vy += ivy;
    const impulse = Math.hypot(ivx, ivy);
    if (impulse >= 80 && !e.disrupted && (e.kind === 'sniper' || (e.kind === 'boss' && e.intent?.type === 'scorch_barrage'))) {
      e.disrupted = true;
      this.emit({ type: 'sniper_disrupt', x: e.x, y: e.y });
    }
    if (this.has('LINK_ARC') && e.linked) {
      let triggered = false;
      for (const other of this.enemies) {
        if (!other.alive || other.id === e.id || !other.linked) continue;
        const n = normalize(e.x - other.x, e.y - other.y);
        if (n.d > 4) {
          const m = enemyMass(other.kind);
          other.vx += n.x * 205 * m;
          other.vy += n.y * 205 * m;
          this.pushWakeLine(e.x, e.y, other.x, other.y, '#366899', 0.28);
          triggered = true;
        }
      }
      if (triggered) this.emitMod('LINK_ARC', 'LINK!', e.x, e.y);
    }
  }

  private fireBeam(x1: number, y1: number, x2: number, y2: number, color: string, width: number, source: string): void {
    this.emit({ type: 'beam', x1, y1, x2, y2, color, width });
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1) return;
    for (const rel of this.relays) {
      if (!rel.alive) continue;
      const t = clamp(((rel.x - x1) * dx + (rel.y - y1) * dy) / len2, 0, 1);
      if (dist(rel.x, rel.y, x1 + dx * t, y1 + dy * t) <= rel.r + 10) {
        this.hitRelay(rel);
      }
    }
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const t = clamp(((e.x - x1) * dx + (e.y - y1) * dy) / len2, 0, 1);
      if (dist(e.x, e.y, x1 + dx * t, y1 + dy * t) <= e.r + 10) {
        this.damageEnemy(e, 1, source, 0, 0);
      }
    }
  }

  private damageEnemy(
    e: VectorEnemy,
    dmg: number,
    source: string,
    knockX: number,
    knockY: number,
    powerHit = false,
    angle = 0,
    bankShot = false
  ): void {
    if (!e.alive || e.hp <= 0 || dmg <= 0) return;
    e.hp = Math.max(0, e.hp - dmg);
    e.vx += knockX;
    e.vy += knockY;
    e.hitFlash = 1;
    e.squash = 0.3;
    e.squashAngle = angle;
    this.turnChain++;

    if (e.hp > 0 && !e.disrupted && (e.kind === 'sniper' || (e.kind === 'boss' && e.intent?.type === 'scorch_barrage'))) {
      e.disrupted = true;
      this.emit({ type: 'sniper_disrupt', x: e.x, y: e.y });
    }

    // LINK_ARC now links foes hit by ANY damage source!
    if (this.has('LINK_ARC') && e.hp > 0) {
      e.linked = true;
    }

    if (e.hp <= 0) {
      e.alive = false;
      e.vx = 0;
      e.vy = 0;
      this.stats.kills++;
      const isVoid = source === 'void';
      if (isVoid) this.stats.voidFalls++;
      this.emit({ type: 'enemy_ko', x: e.x, y: e.y, enemyId: e.id, kind: e.kind, source, combo: this.turnChain, isVoid });

      // Splitter spawns 2 mini-steppers ONLY if NOT void-KO'd
      if (e.kind === 'splitter' && !e.isMini && !isVoid) {
        const hasV = Math.hypot(this.player.vx, this.player.vy) > 1;
        const perp = hasV ? normalize(-this.player.vy, this.player.vx) : { x: 1, y: 0, d: 1 };
        for (const sign of [-1, 1]) {
          const spot = this.findClearSpot(e.x + perp.x * 18 * sign, e.y + perp.y * 18 * sign, 10, 10);
          this.pendingMinis.push({ x: spot.x, y: spot.y, vx: perp.x * 145 * sign, vy: perp.y * 145 * sign });
        }
      }

      // PINATA_SPLIT bursts 2 ricocheting pinball beads
      if (this.has('PINATA_SPLIT')) {
        const baseA = (this.turns * 1.13 + e.x * 0.04) % (Math.PI * 2);
        let spawned = 0;
        for (let bi = 0; bi < 2; bi++) {
          if (this.turnOrbsSpawned >= MAX_SECONDARY_ORBS) break;
          const a = baseA + bi * Math.PI + 0.35;
          this.orbs.push({
            id: this.nextId++,
            kind: 'bead',
            x: clamp(e.x + Math.cos(a) * 14, ARENA.x + 12, ARENA.right - 12),
            y: clamp(e.y + Math.sin(a) * 14, ARENA.y + 12, ARENA.bottom - 12),
            vx: Math.cos(a) * 380,
            vy: Math.sin(a) * 380,
            r: 6,
            life: 1.6,
            bounces: 0,
            portalWarps: 0,
            distSinceEmber: 0,
            wallBeams: 0,
            splitDone: true,
          });
          this.turnOrbsSpawned++;
          spawned++;
        }
        if (spawned > 0) this.emitMod('PINATA_SPLIT', 'BURST!', e.x, e.y);
      }

      // GRAVITY_SINK leaves a gravity well persisting through the entire next turn (ttl: 2!)
      if (this.has('GRAVITY_SINK')) {
        this.gravityWells.push({ id: this.nextId++, x: e.x, y: e.y, r: 118, ttl: 2 });
        this.emitMod('GRAVITY_SINK', 'SINK!', e.x, e.y);
        for (const other of this.enemies) {
          if (!other.alive || other.id === e.id) continue;
          const n = normalize(e.x - other.x, e.y - other.y);
          if (n.d < 130 && n.d > 6) {
            const m = enemyMass(other.kind);
            const pull = 245 * (1 - n.d / 140) * m;
            other.vx += n.x * pull;
            other.vy += n.y * pull;
            this.pushWakeLine(other.x, other.y, e.x, e.y, '#895B87', 0.3);
          }
        }
      }

      // SECOND_WIND refreshes striker speed once per turn (post-bounce!)
      if (this.has('SECOND_WIND') && !this.player.secondWindUsed && this.phase === 'shot') {
        const ps = Math.hypot(this.player.vx, this.player.vy);
        if (ps > 18) {
          const n = normalize(this.player.vx, this.player.vy);
          const spd = Math.min(MAX_SPEED, Math.max(ps * 1.35, 520));
          this.player.vx = n.x * spd;
          this.player.vy = n.y * spd;
          this.player.secondWindUsed = true;
          this.emitMod('SECOND_WIND', 'WIND!', this.player.x, this.player.y);
        } else {
          const nearest = this.livingEnemies().reduce<VectorEnemy | null>((best, foe) => {
            if (!best) return foe;
            return dist(this.player.x, this.player.y, foe.x, foe.y) <
              dist(this.player.x, this.player.y, best.x, best.y)
              ? foe
              : best;
          }, null);
          const dir = nearest
            ? normalize(nearest.x - this.player.x, nearest.y - this.player.y)
            : normalize(this.startPos.x - this.player.x, this.startPos.y - this.player.y);
          this.player.vx = dir.x * 460;
          this.player.vy = dir.y * 460;
          this.player.secondWindUsed = true;
          this.emitMod('SECOND_WIND', 'WIND!', this.player.x, this.player.y);
        }
      }
    } else {
      this.emit({
        type: 'enemy_hit',
        x: e.x,
        y: e.y,
        enemyId: e.id,
        kind: e.kind,
        dmg,
        powerHit,
        bankShot,
        combo: this.turnChain,
        angle,
      });
    }
  }

  private flushPendingMinis(): void {
    while (this.pendingMinis.length > 0) {
      const m = this.pendingMinis.shift()!;
      const kind = m.kind ?? 'stepper';
      const isMini = kind === 'stepper';
      const r = isMini ? 10 : 14;
      const spot = this.findClearSpot(m.x, m.y, r, 10);
      const mini = this.createEnemy(kind, spot.x, spot.y, m.hp ?? 1, isMini);
      mini.vx = m.vx;
      mini.vy = m.vy;
      mini.squash = 0.35;
      this.enemies.push(mini);
    }
  }

  private beginPostShot(): void {
    // CUSHION_GUARD: ending a shot after 2+ wall or obstacle bounces grants +1 temp Guard (up to 1, max 2/stage)
    if (this.has('CUSHION_GUARD') && this.player.bounces >= 2 && this.tempShields < 1 && this.stageCushionProcs < 2) {
      this.tempShields = Math.min(1, this.tempShields + 1);
      this.stageCushionProcs++;
      this.emit({ type: 'guard_gain', x: this.player.x, y: this.player.y });
      this.emitMod('CUSHION_GUARD', '+GUARD', this.player.x, this.player.y);
    }

    // BOOMERANG_REST animated arc reel-back
    if (this.has('BOOMERANG_REST')) {
      const dx = this.startPos.x - this.player.x;
      const dy = this.startPos.y - this.player.y;
      const d = Math.hypot(dx, dy);
      if (d >= 26) {
        const rn = normalize(dx, dy);
        const reel = clamp(d * 0.36, 44, 112);
        this.boomFrom = { x: this.player.x, y: this.player.y };
        this.boomTo = {
          x: clamp(this.player.x + rn.x * reel, ARENA.x + this.player.r + 6, ARENA.right - this.player.r - 6),
          y: clamp(this.player.y + rn.y * reel, ARENA.y + this.player.r + 6, ARENA.bottom - this.player.r - 6),
        };
        this.boomTimer = 0;
        this.distSinceBoomEmber = 0;
        this.lastBoomPos = { x: this.player.x, y: this.player.y };
        this.boomSwept.clear();
        this.phase = 'boomerang';
        this.emitMod('BOOMERANG_REST', 'REEL!', this.player.x, this.player.y);
        return;
      }
    }

    this.triggerRestEffects();
  }

  private stepBoomerang(dt: number): void {
    this.boomTimer += dt;
    const t = clamp(this.boomTimer / this.boomDuration, 0, 1);
    const rn = normalize(this.boomTo.x - this.boomFrom.x, this.boomTo.y - this.boomFrom.y);
    const perpX = -rn.y;
    const perpY = rn.x;
    const bulge = Math.sin(t * Math.PI) * 18;
    let nx = lerp(this.boomFrom.x, this.boomTo.x, t) + perpX * bulge;
    let ny = lerp(this.boomFrom.y, this.boomTo.y, t) + perpY * bulge;
    nx = clamp(nx, ARENA.x + this.player.r + 4, ARENA.right - this.player.r - 4);
    ny = clamp(ny, ARENA.y + this.player.r + 4, ARENA.bottom - this.player.r - 4);
    for (const obs of this.obstacles) {
      const od = dist(nx, ny, obs.x, obs.y);
      if (od < this.player.r + obs.r + 2 && od > 1e-4) {
        nx = obs.x + ((nx - obs.x) / od) * (this.player.r + obs.r + 2);
        ny = obs.y + ((ny - obs.y) / od) * (this.player.r + obs.r + 2);
      }
    }

    const moveDx = nx - this.lastBoomPos.x;
    const moveDy = ny - this.lastBoomPos.y;
    const moveD = Math.hypot(moveDx, moveDy);
    this.player.x = nx;
    this.player.y = ny;

    if (this.has('EMBER_TRAIL')) {
      this.distSinceBoomEmber += moveD;
      if (this.distSinceBoomEmber >= 38) {
        this.distSinceBoomEmber = 0;
        this.dropEmber(nx, ny);
      }
    }
    if (dt > 0) {
      this.applyDraftingWake(nx, ny, moveDx / dt, moveDy / dt, dt);
    }
    this.lastBoomPos = { x: nx, y: ny };

    this.checkChimes(this.player, 'boom', true);
    this.checkPedestals(this.player);
    this.checkGems(this.player);
    for (const rel of this.relays) {
      if (rel.alive && dist(this.player.x, this.player.y, rel.x, rel.y) <= this.player.r + rel.r + 6) {
        this.hitRelay(rel);
      }
    }
    this.stepMoonOrbit();

    for (const e of this.enemies) {
      if (!e.alive || this.boomSwept.has(e.id)) continue;
      if (dist(e.x, e.y, nx, ny) <= 58 + e.r) {
        this.boomSwept.add(e.id);
        const m = enemyMass(e.kind);
        this.applyEnemyKnock(e, rn.x * 245 * m, rn.y * 245 * m);
        this.damageEnemy(e, 1, 'BOOMERANG_REST', 0, 0);
      }
    }

    if (t >= 1) {
      this.pushWakeLine(this.boomFrom.x, this.boomFrom.y, this.player.x, this.player.y, '#895B87', 0.35);
      this.triggerRestEffects();
    }
  }

  private triggerRepulsorHalo(isSlamNova: boolean): boolean {
    const px = this.player.x;
    const py = this.player.y;
    const rad = isSlamNova ? 145 : 130;
    const dmgRad = isSlamNova ? 85 : 70;
    const nearby = this.enemies.filter((e) => e.alive && dist(e.x, e.y, px, py) <= rad + e.r);
    const nearBombs = this.bombs.filter((b) => b.alive && dist(b.x, b.y, px, py) <= rad + b.r);
    if (nearby.length === 0 && nearBombs.length === 0) return false;
    this.emit({ type: 'shockwave', x: px, y: py, r: rad, color: '#D99B26' });
    this.emitMod('REPULSOR_HALO', isSlamNova ? 'SLAM NOVA!' : 'BLAST!', px, py);
    for (const e of nearby) {
      const n = normalize(e.x - px, e.y - py);
      const m = enemyMass(e.kind);
      this.applyEnemyKnock(e, n.x * (isSlamNova ? 420 : 380) * m, n.y * (isSlamNova ? 420 : 380) * m);
      if (n.d <= dmgRad + e.r) {
        this.damageEnemy(e, 1, 'REPULSOR_HALO', 0, 0);
      }
    }
    for (const b of nearBombs) {
      const n = normalize(b.x - px, b.y - py);
      b.vx += n.x * (isSlamNova ? 440 : 390);
      b.vy += n.y * (isSlamNova ? 440 : 390);
      b.armed = true;
      b.hitFlash = 0.8;
    }
    return true;
  }

  private triggerRestEffects(): void {
    const px = this.player.x;
    const py = this.player.y;
    let triggeredAny = false;
    let magPulled = false;

    if (this.has('MAGNETIC_REST')) {
      let pulled = 0;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const n = normalize(px - e.x, py - e.y);
        if (n.d <= 165 && n.d > this.player.r + e.r + 18) {
          const m = enemyMass(e.kind);
          const force = Math.min(290, 145 + (165 - n.d) * 0.9) * m;
          this.applyEnemyKnock(e, n.x * force, n.y * force);
          this.pushWakeLine(e.x, e.y, px, py, '#D99B26', 0.3);
          pulled++;
        }
      }
      for (const b of this.bombs) {
        if (!b.alive) continue;
        const n = normalize(px - b.x, py - b.y);
        if (n.d <= 165 && n.d > this.player.r + b.r + 18) {
          const force = Math.min(290, 145 + (165 - n.d) * 0.9);
          b.vx += n.x * force;
          b.vy += n.y * force;
          b.armed = true;
          this.pushWakeLine(b.x, b.y, px, py, '#D99B26', 0.3);
          pulled++;
        }
      }
      if (pulled > 0) {
        this.emitMod('MAGNETIC_REST', 'PULL!', px, py);
        this.emit({ type: 'shockwave', x: px, y: py, r: 165, color: '#D99B26' });
        triggeredAny = true;
        magPulled = true;
      }
    }

    // 2-beat Pull → Blast Slam-Nova synergy when owning both MAGNETIC_REST & REPULSOR_HALO!
    if (this.has('REPULSOR_HALO')) {
      if (magPulled) {
        this.pendingRepulsorBlast = true;
      } else if (this.triggerRepulsorHalo(false)) {
        triggeredAny = true;
      }
    }

    this.flushPendingMinis();

    if (
      triggeredAny ||
      this.orbs.length > 0 ||
      this.enemies.some((e) => e.alive && Math.hypot(e.vx, e.vy) >= 18) ||
      this.bombs.some((b) => b.alive && Math.hypot(b.vx, b.vy) >= 18)
    ) {
      this.restTimer = 0;
      this.phase = 'rest_settle';
    } else {
      this.finishTurnBeforeEnemy();
    }
  }

  private stepRestSettle(dt: number): void {
    this.restTimer += dt;
    const subDt = dt / SUBSTEPS;

    // Beat 2 of MAGNETIC_REST + REPULSOR_HALO Slam-Nova!
    if (this.pendingRepulsorBlast && this.restTimer >= 0.3) {
      this.pendingRepulsorBlast = false;
      if (this.triggerRepulsorHalo(true)) {
        this.restTimer = 0.05;
      }
    }

    for (let s = 0; s < SUBSTEPS; s++) {
      this.tickCooldowns(subDt);
      this.stepOrbsPhysics(subDt, this.getPlayerDragBase());
      this.stepMoonOrbit();
      this.stepBombsPhysics(subDt);
      this.stepEnemiesPhysics(subDt);
      this.resolveEnemyVsEnemy();
      this.flushPendingMinis();

      // Keep knocked/pulled enemies safely outside enemy contact range (e.r + p.r + 8)
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const d = dist(e.x, e.y, this.player.x, this.player.y);
        const safeD = e.r + this.player.r + 15;
        if (d < safeD && d > 1e-4) {
          const nx = (e.x - this.player.x) / d;
          const ny = (e.y - this.player.y) / d;
          e.x = clamp(this.player.x + nx * safeD, ARENA.x + e.r + 2, ARENA.right - e.r - 2);
          e.y = clamp(this.player.y + ny * safeD, ARENA.y + e.r + 2, ARENA.bottom - e.r - 2);
          const vn = e.vx * nx + e.vy * ny;
          if (vn < 0) {
            e.vx -= 1.3 * vn * nx;
            e.vy -= 1.3 * vn * ny;
          }
        }
      }
    }

    this.orbs = this.orbs.filter((o) => o.life > 0 && Math.hypot(o.vx, o.vy) >= SETTLE_SPEED);

    const moving =
      this.enemies.some((e) => e.alive && Math.hypot(e.vx, e.vy) >= SETTLE_SPEED) ||
      this.bombs.some((b) => b.alive && Math.hypot(b.vx, b.vy) >= SETTLE_SPEED);
    if ((!moving && this.orbs.length === 0 && !this.pendingRepulsorBlast) || this.restTimer >= 1.45) {
      for (const e of this.enemies) {
        e.vx = 0;
        e.vy = 0;
      }
      for (const b of this.bombs) {
        b.vx = 0;
        b.vy = 0;
      }
      this.orbs = [];
      this.pendingRepulsorBlast = false;
      this.finishTurnBeforeEnemy();
    }
  }

  private finishTurnBeforeEnemy(): void {
    this.orbs = [];
    this.enemies = this.enemies.filter((e) => e.alive && e.hp > 0);
    this.embers = this.embers.filter((em) => em.alive);
    this.bombs = this.bombs.filter((b) => b.alive);
    if (this.turnChain > this.stats.bestChain) {
      this.stats.bestChain = this.turnChain;
    }

    if (!this.cozy && this.hp <= 0) {
      this.hp = 0;
      this.won = false;
      this.phase = 'ended';
      this.emit({ type: 'run_end', won: false, isEncore: this.isEncore });
      this.opts.onRunEnd?.(false);
      return;
    }

    if (this.enemies.length === 0) {
      this.handleStageClear();
      return;
    }

    const overtime = Math.max(0, this.stageTurn - (OVERTIME_ESCALATE_TURN - 1));

    // Snapshot existing bomb IDs so newly tossed bombs this turn don't immediately tick down
    this.enemyBombIds = this.bombs.filter((b) => b.alive).map((b) => b.id);
    this.enemyBombsTicked = false;

    // Recompute every enemy's actual turn action from its POST-KNOCKBACK position (fixes stale-target teleport bug!)
    this.enemyTurnTimer = 0;
    this.enemyTurnDamageDone = 0;
    this.enemyActions = this.enemies.map((e) => {
      if (e.stunned) {
        const stunnedIntent: EnemyIntent = { type: 'stunned', targetX: e.x, targetY: e.y, dirX: 0, dirY: 0 };
        e.intent = stunnedIntent;
        return {
          enemyId: e.id,
          startX: e.x,
          startY: e.y,
          bouncePoint: null,
          targetX: e.x,
          targetY: e.y,
          intent: stunnedIntent,
          crashEnemyId: null,
          pillarCrash: false,
          fired: false,
          hitChecked: false,
        };
      }

      const oldIntent = e.intent ?? { type: 'stunned', targetX: e.x, targetY: e.y, dirX: 0, dirY: 0 };
      let intent = oldIntent;
      let targetX = oldIntent.targetX;
      let targetY = oldIntent.targetY;
      let bouncePoint: { x: number; y: number } | null = null;
      let crashEnemyId: number | null = null;
      let pillarCrash = false;

      if (oldIntent.type === 'step') {
        const baseStep = e.kind === 'block' ? 64 : e.kind === 'splitter' ? 92 : e.isMini ? 82 : 118;
        const stepDist = baseStep + Math.min(125, overtime * 24);
        const n = normalize(this.player.x - e.x, this.player.y - e.y);
        const maxD = Math.min(stepDist, Math.max(0, n.d - (e.r + this.player.r - 2)));
        const ray = this.castLaserRay(e.x, e.y, n.x, n.y, maxD + e.r, e.id);
        const d = Math.min(maxD, Math.max(0, ray.dist - e.r));
        const safeT = this.deflectFromInteriorPockets(
          clamp(e.x + n.x * d, ARENA.x + e.r + 6, ARENA.right - e.r - 6),
          clamp(e.y + n.y * d, ARENA.y + e.r + 6, ARENA.bottom - e.r - 6),
          e.r
        );
        targetX = safeT.x;
        targetY = safeT.y;
        intent = { ...oldIntent, dirX: n.x, dirY: n.y, targetX, targetY };
      } else if (oldIntent.type === 'toss_bomb') {
        const n = normalize(this.player.x - e.x, this.player.y - e.y);
        const idealD = 185;
        let moveDir = 1;
        let stepDist = 38;
        if (n.d < idealD - 30) {
          moveDir = -1;
          stepDist = 34;
        } else if (Math.abs(n.d - idealD) <= 30) {
          stepDist = 20;
        }
        const safeT = this.deflectFromInteriorPockets(
          clamp(e.x + n.x * stepDist * moveDir, ARENA.x + e.r + 8, ARENA.right - e.r - 8),
          clamp(e.y + n.y * stepDist * moveDir, ARENA.y + e.r + 8, ARENA.bottom - e.r - 8),
          e.r
        );
        targetX = safeT.x;
        targetY = safeT.y;
        intent = { ...oldIntent, targetX, targetY };
      } else if (oldIntent.type === 'charge' || oldIntent.type === 'boss_charge') {
        const dashLen = oldIntent.dashLen ?? (e.kind === 'boss' ? 300 : 250);
        const trace = this.traceRicochetCharge(e.x, e.y, oldIntent.dirX, oldIntent.dirY, dashLen, e.id, e.kind === 'boss', e.r);
        targetX = trace.targetX;
        targetY = trace.targetY;
        bouncePoint = trace.bouncePoint;
        crashEnemyId = trace.crashEnemyId;
        pillarCrash = trace.pillarCrash;
        intent = { ...oldIntent, targetX, targetY, bouncePoint: bouncePoint ?? undefined };
      }

      e.intent = intent;
      return {
        enemyId: e.id,
        startX: e.x,
        startY: e.y,
        bouncePoint,
        targetX,
        targetY,
        intent,
        crashEnemyId,
        pillarCrash,
        fired: false,
        hitChecked: false,
      };
    });
    this.phase = 'enemy_turn';
  }

  private checkEmberStepOnEnemy(e: VectorEnemy): void {
    for (const em of this.embers) {
      if (!em.alive) continue;
      if (dist(e.x, e.y, em.x, em.y) < e.r + em.r + 5) {
        em.alive = false;
        this.emit({ type: 'ember_pop', x: em.x, y: em.y });
        this.emitMod('EMBER_TRAIL', 'POP!', em.x, em.y);
        this.damageEnemy(e, 1, 'EMBER_TRAIL', 0, 0);
      }
    }
  }

  private stepEnemyTurn(dt: number): void {
    this.enemyTurnTimer += dt;
    const t = clamp(this.enemyTurnTimer / this.enemyTurnDuration, 0, 1);
    const ease = 1 - Math.pow(1 - t, 3);

    // Tick existing bombs once per enemy turn (before newly tossed bombs arrive at t >= 0.65)
    if (!this.enemyBombsTicked && t >= 0.55) {
      this.enemyBombsTicked = true;
      const snapSet = new Set(this.enemyBombIds);
      for (const b of this.bombs) {
        if (!b.alive || !snapSet.has(b.id)) continue;
        b.fuse -= 1;
        if (b.fuse <= 0) {
          b.alive = false;
          this.emit({ type: 'bomb_explode', x: b.x, y: b.y, r: 180, hitPlayer: true });
          this.emit({ type: 'shockwave', x: b.x, y: b.y, r: 180, color: '#D95D39', label: 'BOOM!' });
          this.damagePlayer(1);
          for (const victim of this.enemies) {
            if (!victim.alive) continue;
            if (dist(b.x, b.y, victim.x, victim.y) <= 90 + victim.r) {
              this.emit({ type: 'friendly_fire', x: victim.x, y: victim.y });
              this.damageEnemy(victim, 1, 'friendly_fire', 0, 0);
            }
          }
        }
      }
    }

    for (const act of this.enemyActions) {
      const e = this.enemies.find((x) => x.id === act.enemyId);
      if (!e || !e.alive) continue;
      const intent = act.intent;

      if (intent.type === 'stunned') {
        if (t >= 1) e.stunned = false;
        continue;
      }

      if (intent.type === 'step') {
        e.x = lerp(act.startX, act.targetX, ease);
        e.y = lerp(act.startY, act.targetY, ease);
        this.checkEmberStepOnEnemy(e);
        if (e.alive && !act.hitChecked && dist(e.x, e.y, this.player.x, this.player.y) <= e.r + this.player.r + 8) {
          act.hitChecked = true;
          this.damagePlayer(1);
          const n = normalize(e.x - this.player.x, e.y - this.player.y);
          e.x = clamp(this.player.x + n.x * (e.r + this.player.r + 14), ARENA.x + e.r + 4, ARENA.right - e.r - 4);
          e.y = clamp(this.player.y + n.y * (e.r + this.player.r + 14), ARENA.y + e.r + 4, ARENA.bottom - e.r - 4);
          act.targetX = e.x;
          act.targetY = e.y;
        }
      } else if (intent.type === 'toss_bomb') {
        e.x = lerp(act.startX, act.targetX, ease);
        e.y = lerp(act.startY, act.targetY, ease);
        this.checkEmberStepOnEnemy(e);
        if (e.alive && !act.fired && t >= 0.65) {
          act.fired = true;
          const bt = intent.bombTarget ?? { x: lerp(e.x, this.player.x, 0.5), y: lerp(e.y, this.player.y, 0.5) };
          this.spawnBomb(bt.x, bt.y, 2);
        }
      } else if (intent.type === 'charge' || intent.type === 'boss_charge') {
        if (act.bouncePoint) {
          const l1 = Math.max(1, dist(act.startX, act.startY, act.bouncePoint.x, act.bouncePoint.y));
          const l2 = Math.max(1, dist(act.bouncePoint.x, act.bouncePoint.y, act.targetX, act.targetY));
          const split = l1 / (l1 + l2);
          if (ease <= split) {
            const k = ease / Math.max(0.01, split);
            e.x = lerp(act.startX, act.bouncePoint.x, k);
            e.y = lerp(act.startY, act.bouncePoint.y, k);
          } else {
            const k = (ease - split) / Math.max(0.01, 1 - split);
            e.x = lerp(act.bouncePoint.x, act.targetX, k);
            e.y = lerp(act.bouncePoint.y, act.targetY, k);
          }
        } else {
          e.x = lerp(act.startX, act.targetX, ease);
          e.y = lerp(act.startY, act.targetY, ease);
        }
        this.checkEmberStepOnEnemy(e);
        if (e.alive && !act.hitChecked && dist(e.x, e.y, this.player.x, this.player.y) <= e.r + this.player.r + 4) {
          act.hitChecked = true;
          this.damagePlayer(1);
          const n = normalize(e.x - this.player.x, e.y - this.player.y);
          e.x = clamp(this.player.x + n.x * (e.r + this.player.r + 14), ARENA.x + e.r + 4, ARENA.right - e.r - 4);
          e.y = clamp(this.player.y + n.y * (e.r + this.player.r + 14), ARENA.y + e.r + 4, ARENA.bottom - e.r - 4);
          act.targetX = e.x;
          act.targetY = e.y;
          act.bouncePoint = null;
        }
        if (e.alive && t >= 0.92) {
          if (act.crashEnemyId !== null) {
            const victim = this.enemies.find((x) => x.id === act.crashEnemyId && x.alive);
            act.crashEnemyId = null;
            if (victim) {
              this.emit({ type: 'friendly_fire', x: victim.x, y: victim.y });
              this.damageEnemy(victim, 2, 'friendly_fire', 0, 0);
            }
          }
          if (act.pillarCrash && e.kind === 'boss') {
            act.pillarCrash = false;
            this.emit({ type: 'shockwave', x: e.x, y: e.y, r: 66, color: '#E5A93B', label: 'PILLAR CRASH!' });
            this.crackBossShield(e);
            this.damageEnemy(e, 4, 'pillar_crash', 0, 0);
          }
          if (intent.type === 'boss_charge' && intent.bombTarget && !act.fired) {
            act.fired = true;
            this.spawnBomb(intent.bombTarget.x, intent.bombTarget.y, 2);
          }
        }
      } else if (intent.type === 'overload_charge' && !act.fired && t >= 0.45) {
        act.fired = true;
        const aliveRelays = this.relays.filter((r) => r.alive && r.bossId === e.id);
        if (aliveRelays.length > 0) {
          const dmg = Math.min(3, aliveRelays.length);
          this.relays = this.relays.filter((r) => r.bossId !== e.id);
          this.emit({ type: 'shockwave', x: e.x, y: e.y, r: 520, color: '#7A2418', label: `HEX OVERLOAD (-${dmg})!` });
          this.damagePlayer(dmg, Math.max(2, dmg));
        }
      } else if ((intent.type === 'laser' || intent.type === 'scorch_barrage') && !act.fired && t >= 0.45) {
        act.fired = true;
        let aimDir = normalize(this.player.x - e.x, this.player.y - e.y);
        if (e.disrupted) {
          const baseA = Math.atan2(aimDir.y, aimDir.x);
          const sign = (e.id + this.stageTurn) % 2 === 0 ? 1 : -1;
          const deflA = baseA + sign * 0.75;
          aimDir = { x: Math.cos(deflA), y: Math.sin(deflA), d: 1 };
        }
        const ray = this.castLaserRay(e.x, e.y, aimDir.x, aimDir.y, 640, e.id);
        const hitP = rayCircleIntersect(e.x, e.y, aimDir.x, aimDir.y, this.player.x, this.player.y, this.player.r, ray.dist);
        this.emit({
          type: 'beam',
          x1: e.x,
          y1: e.y,
          x2: hitP !== null ? e.x + aimDir.x * hitP : ray.endX,
          y2: hitP !== null ? e.y + aimDir.y * hitP : ray.endY,
          color: e.kind === 'boss' ? '#7A2418' : '#D95D39',
          width: e.kind === 'boss' ? 9 : 7,
          isEnemy: true,
        });
        if (hitP !== null) {
          this.damagePlayer(1);
        } else if (ray.blocker.kind === 'enemy' && ray.blocker.id !== null) {
          const victim = this.enemies.find((x) => x.id === ray.blocker.id && x.alive);
          if (victim) {
            this.emit({ type: 'friendly_fire', x: victim.x, y: victim.y });
            this.damageEnemy(victim, 2, 'friendly_fire', 0, 0);
          }
        }
        if (e.kind === 'boss' && intent.summon) {
          const kind = intent.summonKind ?? 'stepper';
          const sp = intent.summonPos ?? this.findClearSpot(e.x + (this.stageTurn % 2 === 0 ? -74 : 74), e.y + 58, kind === 'sniper' ? 14 : 10, 12);
          this.pendingMinis.push({ x: sp.x, y: sp.y, vx: 0, vy: 0, kind, hp: 2 });
        }
      } else if (intent.type === 'radial' && intent.rays && !act.fired && t >= 0.45) {
        act.fired = true;
        let hitAny = false;
        for (const rSpec of intent.rays) {
          const ray = this.castLaserRay(e.x, e.y, rSpec.dirX, rSpec.dirY, 540, e.id);
          const hitP = rayCircleIntersect(e.x, e.y, rSpec.dirX, rSpec.dirY, this.player.x, this.player.y, this.player.r, ray.dist);
          this.emit({
            type: 'beam',
            x1: e.x,
            y1: e.y,
            x2: hitP !== null ? e.x + rSpec.dirX * hitP : ray.endX,
            y2: hitP !== null ? e.y + rSpec.dirY * hitP : ray.endY,
            color: '#7A2418',
            width: 6,
            isEnemy: true,
          });
          if (hitP !== null) {
            hitAny = true;
          } else if (ray.blocker.kind === 'enemy' && ray.blocker.id !== null) {
            const victim = this.enemies.find((x) => x.id === ray.blocker.id && x.alive);
            if (victim && victim.kind !== 'boss') {
              this.emit({ type: 'friendly_fire', x: victim.x, y: victim.y });
              this.damageEnemy(victim, 1, 'friendly_fire', 0, 0);
            }
          }
        }
        if (hitAny) this.damagePlayer();
      }
    }

    this.flushPendingMinis();

    if (t >= 1) {
      // Gentle overtime pulse past 12 turns (only emit when it actually triggers)
      if (this.stageTurn >= OVERTIME_DAMAGE_TURN && this.livingEnemies().length > 0 && this.enemyTurnDamageDone === 0) {
        this.emit({ type: 'overtime', x: this.player.x, y: this.player.y });
        if (!this.cozy) this.damagePlayer(1);
      }

      for (const e of this.enemies) {
        if (e.alive && e.kind === 'boss') {
          this.bossPhaseTick++;
          if (e.shieldBrokenTurns[0] > 0) e.shieldBrokenTurns[0]--;
          if (e.shieldBrokenTurns[1] > 0) e.shieldBrokenTurns[1]--;
        }
      }

      // Decay temp obstacles & gravity wells
      this.obstacles = this.obstacles.filter((o) => {
        if (!o.temp) return true;
        o.ttl -= 1;
        return o.ttl > 0;
      });
      this.gravityWells = this.gravityWells.filter((w) => {
        w.ttl -= 1;
        return w.ttl > 0;
      });
      this.embers = this.embers.filter((em) => em.alive);
      this.bombs = this.bombs.filter((b) => b.alive);
      this.enemies = this.enemies.filter((e) => e.alive && e.hp > 0);

      if (!this.cozy && this.hp <= 0) {
        this.hp = 0;
        this.won = false;
        this.phase = 'ended';
        this.emit({ type: 'run_end', won: false, isEncore: this.isEncore });
        this.opts.onRunEnd?.(false);
        return;
      }

      if (this.enemies.length === 0) {
        this.handleStageClear();
        return;
      }

      this.phase = 'aim';
      this.computeIntents();
    }
  }

  private damagePlayer(amount = 1, maxCap = 2): void {
    // Allow up to 2 total damage per enemy_turn (or 3 for an ignored 3-relay Hex Overload).
    const cap = Math.max(2, maxCap);
    const remaining = Math.min(amount, cap - this.enemyTurnDamageDone);
    if (remaining <= 0) return;
    this.enemyTurnDamageDone += remaining;
    this.applyPlayerDamage(remaining);
  }

  private damagePlayerMidShot(amount = 1): void {
    this.applyPlayerDamage(amount);
  }

  private applyPlayerDamage(amount: number): void {
    let guardBlocked = false;
    let cozySaved = false;
    let left = amount;

    if (this.tempShields > 0 && left > 0) {
      const absorbed = Math.min(this.tempShields, left);
      this.tempShields -= absorbed;
      left -= absorbed;
      guardBlocked = left === 0;
    }

    if (left > 0) {
      this.hp -= left;
      if (this.cozy && this.hp < 1) {
        this.hp = 1;
        cozySaved = true;
      }
      this.stats.damageTaken += left;
    }

    this.player.hitFlash = 1;
    this.emit({ type: 'player_hurt', x: this.player.x, y: this.player.y, guardBlocked, cozySaved });
  }

  private handleStageClear(): void {
    this.bombs = [];
    this.relays = [];
    this.bossOverloadBrokenThisCycle = false;
    this.scorchedWalls = [];
    this.emit({ type: 'stage_clear', stage: this.stage, isEncore: this.isEncore });
    if (!this.isEncore && this.stage >= TOTAL_STAGES) {
      this.won = true;
      this.phase = 'ended';
      this.emit({ type: 'run_end', won: true, isEncore: false });
      this.opts.onRunEnd?.(true);
    } else {
      this.openUpgradeOrRouteOffer();
    }
  }

  private capSpeed(body: { vx: number; vy: number }): void {
    const spd = Math.hypot(body.vx, body.vy);
    if (spd > MAX_SPEED) {
      body.vx = (body.vx / spd) * MAX_SPEED;
      body.vy = (body.vy / spd) * MAX_SPEED;
    }
  }

  private pushWakeLine(x1: number, y1: number, x2: number, y2: number, color: string, duration = 0.2): void {
    if (this.wakeLines.length > 36) this.wakeLines.shift();
    this.wakeLines.push({ x1, y1, x2, y2, color, ttl: duration, maxTtl: duration });
  }

  hasNaN(): boolean {
    if (!Number.isFinite(this.player.x) || !Number.isFinite(this.player.y)) return true;
    if (!Number.isFinite(this.player.vx) || !Number.isFinite(this.player.vy)) return true;
    for (const e of this.enemies) {
      if (!Number.isFinite(e.x) || !Number.isFinite(e.y) || !Number.isFinite(e.vx) || !Number.isFinite(e.vy)) {
        return true;
      }
    }
    for (const o of this.orbs) {
      if (!Number.isFinite(o.x) || !Number.isFinite(o.y) || !Number.isFinite(o.vx) || !Number.isFinite(o.vy)) {
        return true;
      }
    }
    for (const b of this.bombs) {
      if (!Number.isFinite(b.x) || !Number.isFinite(b.y) || !Number.isFinite(b.vx) || !Number.isFinite(b.vy)) {
        return true;
      }
    }
    return false;
  }
}
