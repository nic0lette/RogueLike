import { clamp, dist, lerp } from '../../core/juice';
import { createRNG, normalizeSeedCode, type PRNG } from '../../core/prng';
import type { RouteOption, UpgradeDef, UpgradeOffer } from '../../core/types';
import {
  VECTOR_ROUTE_MAP,
  VECTOR_UPGRADE_MAP,
  getVectorUpgrade,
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
export const SOFT_DAMP_START = 3.5;
export const MAX_SHOT_SECONDS = 5.0;
export const SETTLE_SPEED = 18;
export const SUBSTEPS = 4;
const MAX_SECONDARY_ORBS = 18;
const MAX_EMBERS = 16;
const MAX_PORTAL_WARPS = 4;

export type VectorPhase =
  | 'aim'
  | 'shot'
  | 'boomerang'
  | 'rest_settle'
  | 'enemy_turn'
  | 'offer_upgrade'
  | 'offer_route'
  | 'ended';

export type EnemyKind = 'stepper' | 'block' | 'charger' | 'sniper' | 'splitter' | 'boss';

export interface Pocket {
  id: string;
  x: number;
  y: number;
  r: number;
  nx: number;
  ny: number;
  isCorner: boolean;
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
}

export interface ChimePeg {
  id: number;
  x: number;
  y: number;
  r: number;
  noteIdx: number;
  pingFlash: number;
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
  type: 'stunned' | 'step' | 'charge' | 'boss_charge' | 'laser' | 'radial';
  targetX: number;
  targetY: number;
  dirX: number;
  dirY: number;
  dashLen?: number;
  summon?: boolean;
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
  linked: boolean;
  alive: boolean;
  hitFlash: number;
  squash: number;
  squashAngle: number;
  eyeAngle: number;
  shieldAngle: number;
  shieldOrbitR: number;
  shieldR: number;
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
  distSinceEmber: number;
  wallBeams: number;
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
  bouncePoints: { x: number; y: number; kind: 'wall' | 'bumper' | 'pillar' | 'warp' }[];
  mirrorPoints: PreviewPoint[] | null;
  hitTarget: { id: number; x: number; y: number; r: number; kind: EnemyKind; phaseThrough: boolean } | null;
  knockback: { x: number; y: number; dx: number; dy: number; len: number; outcome: 'void' | 'domino' | 'slam' | 'open' } | null;
  restRings: { kind: 'magnet' | 'repulse'; x: number; y: number; r: number }[];
  ghostBumper: { x: number; y: number; r: number } | null;
  bankPulseMarks: { x: number; y: number; charge: number }[];
  endX: number;
  endY: number;
  power01: number;
}

export type VectorEvent =
  | { type: 'launch'; x: number; y: number; angle: number; power: number }
  | { type: 'wall_bounce'; x: number; y: number; speed: number; warp: boolean }
  | { type: 'bumper_hit'; x: number; y: number; pinball: boolean; shield?: boolean }
  | { type: 'enemy_hit'; x: number; y: number; enemyId: number; kind: EnemyKind; dmg: number; powerHit: boolean; combo: number; angle: number }
  | { type: 'enemy_ko'; x: number; y: number; enemyId: number; kind: EnemyKind; source: string; combo: number; isVoid: boolean }
  | { type: 'domino_hit'; x: number; y: number; fused: boolean }
  | { type: 'gem_pop'; x: number; y: number; combo: number }
  | { type: 'chime_ping'; x: number; y: number; noteIdx: number }
  | { type: 'pedestal_hit'; x: number; y: number }
  | { type: 'boost_pad'; x: number; y: number }
  | { type: 'ember_pop'; x: number; y: number }
  | { type: 'shockwave'; x: number; y: number; r: number; color: string; label?: string }
  | { type: 'beam'; x1: number; y1: number; x2: number; y2: number; color: string; width: number; isEnemy?: boolean }
  | { type: 'tether'; x1: number; y1: number; x2: number; y2: number; color: string }
  | { type: 'mod_trigger'; modId: string; label: string; x: number; y: number }
  | { type: 'player_hurt'; x: number; y: number; guardBlocked: boolean; cozySaved: boolean }
  | { type: 'guard_gain'; x: number; y: number }
  | { type: 'stage_clear'; stage: number; isEncore: boolean }
  | { type: 'run_end'; won: boolean; isEncore: boolean }
  | { type: 'overtime'; x: number; y: number };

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
  targetX: number;
  targetY: number;
  intent: EnemyIntent;
  fired: boolean;
  hitChecked: boolean;
}

function normalize(dx: number, dy: number): { x: number; y: number; d: number } {
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return { x: 0, y: -1, d: 0 };
  return { x: dx / d, y: dy / d, d };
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

function pointInBoostLane(px: number, py: number, lane: BoostLane, pad = 4): boolean {
  const dx = px - lane.x;
  const dy = py - lane.y;
  const along = dx * lane.dirX + dy * lane.dirY;
  const across = dx * -lane.dirY + dy * lane.dirX;
  return Math.abs(along) <= lane.len * 0.5 + pad && Math.abs(across) <= lane.w * 0.5 + pad;
}

function buildPockets(archetypeId: string): Pocket[] {
  const cr = archetypeId === 'twin_pockets' ? 28 : 24;
  const s = Math.SQRT1_2;
  const pockets: Pocket[] = [
    { id: 'TL', x: ARENA.x, y: ARENA.y, r: cr, nx: s, ny: s, isCorner: true },
    { id: 'TR', x: ARENA.right, y: ARENA.y, r: cr, nx: -s, ny: s, isCorner: true },
    { id: 'BL', x: ARENA.x, y: ARENA.bottom, r: cr, nx: s, ny: -s, isCorner: true },
    { id: 'BR', x: ARENA.right, y: ARENA.bottom, r: cr, nx: -s, ny: -s, isCorner: true },
  ];
  if (archetypeId === 'twin_pockets') {
    pockets.push(
      { id: 'ML', x: ARENA.x, y: ARENA.cy, r: 18, nx: 1, ny: 0, isCorner: false },
      { id: 'MR', x: ARENA.right, y: ARENA.cy, r: 18, nx: -1, ny: 0, isCorner: false }
    );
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
  bonusChime = false;

  hp = 4;
  maxHp = 4;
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
  embers: EmberMine[] = [];
  gravityWells: GravityWell[] = [];
  enemies: VectorEnemy[] = [];
  wakeLines: WakeLine[] = [];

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

  // Boomerang rest animation
  private boomFrom = { x: 0, y: 0 };
  private boomTo = { x: 0, y: 0 };
  private boomTimer = 0;
  private boomDuration = 0.22;
  private boomSwept = new Set<number>();

  // Rest settle timer
  private restTimer = 0;

  // Enemy turn state
  private enemyTurnTimer = 0;
  private enemyTurnDuration = 0.44;
  private enemyTurnHurtDone = false;
  private enemyActions: EnemyTurnAction[] = [];

  // Pending spawns (splitter minis)
  private pendingMinis: { x: number; y: number; vx: number; vy: number }[] = [];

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

  isBossStage(): boolean {
    return this.stage === 7 || (this.stage > 7 && this.stage % 5 === 2);
  }

  getBossShieldPositions(boss: VectorEnemy): { x: number; y: number; r: number }[] {
    return [
      {
        x: boss.x + Math.cos(boss.shieldAngle) * boss.shieldOrbitR,
        y: boss.y + Math.sin(boss.shieldAngle) * boss.shieldOrbitR,
        r: boss.shieldR,
      },
      {
        x: boss.x + Math.cos(boss.shieldAngle + Math.PI) * boss.shieldOrbitR,
        y: boss.y + Math.sin(boss.shieldAngle + Math.PI) * boss.shieldOrbitR,
        r: boss.shieldR,
      },
    ];
  }

  getOrbitSatellitePos(): { x: number; y: number; r: number } {
    return {
      x: this.player.x + Math.cos(this.orbiterAngle) * (this.player.r + 22),
      y: this.player.y + Math.sin(this.orbiterAngle) * (this.player.r + 22),
      r: 7,
    };
  }

  startNewRun(seedCode?: string, cozy = false): void {
    this.seedCode = normalizeSeedCode(seedCode);
    this.rng = createRNG(this.seedCode);
    this.cozy = Boolean(cozy);
    this.stage = 1;
    this.isEncore = false;
    this.won = false;
    this.roomArchetype = 'classic';
    this.bonusChime = false;
    this.hp = 4;
    this.maxHp = 4;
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
    this.nextId = 1;
    this.stats = this.freshStats();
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

    if (chosen.id === 'pinball' || chosen.id === 'orbital') {
      this.tempShields = Math.min(1, this.tempShields + 1);
      this.emit({ type: 'guard_gain', x: this.player.x, y: this.player.y });
    } else if (chosen.id === 'twin_pockets' || chosen.id === 'chime_gallery') {
      this.hp = Math.min(this.maxHp, this.hp + 1);
    } else if (chosen.id === 'alley') {
      this.bonusChime = true;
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
    const routes = pickVectorRoutes(this.roomArchetype, this.rng);
    this.routeOptions = routes;
    this.phase = 'offer_route';
    this.opts.onOfferRoutes?.(routes, `Choose Stage ${this.stage + 1} arena layout & bonus.`);
  }

  private makeObstacle(kind: 'bumper' | 'pillar', x: number, y: number, r: number, temp = false, ttl = 99): Obstacle {
    return {
      id: this.nextId++,
      kind,
      x: Math.round(x),
      y: Math.round(y),
      r,
      temp,
      ttl,
      pulse: 0,
    };
  }

  private makeChime(x: number, y: number, noteIdx: number): ChimePeg {
    return { id: this.nextId++, x: Math.round(x), y: Math.round(y), r: CHIME_R, noteIdx: noteIdx % 8, pingFlash: 0 };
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
        return { r: isMini ? 10 : 14, hp: isMini ? 1 : (this.stage >= 4 ? 3 : 2) + encoreBonus };
      case 'block':
        return { r: 18, hp: (this.stage >= 5 ? 4 : 3) + Math.floor(encoreBonus / 2) };
      case 'charger':
        return { r: 15, hp: (this.stage >= 4 ? 4 : 3) + encoreBonus };
      case 'sniper':
        return { r: 14, hp: (this.stage >= 5 ? 3 : 2) + encoreBonus };
      case 'splitter':
        return { r: 15, hp: (this.stage >= 4 ? 4 : 3) + encoreBonus };
      case 'boss':
        return { r: 26, hp: 20 + (this.stage >= 8 ? (this.stage - 7) * 4 : 0) };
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
      linked: false,
      alive: true,
      hitFlash: 0,
      squash: 0,
      squashAngle: 0,
      eyeAngle: Math.PI / 2,
      shieldAngle: this.rng.float(0, Math.PI * 2),
      shieldOrbitR: kind === 'boss' ? 54 : 0,
      shieldR: kind === 'boss' ? 10.5 : 0,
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

  private setupStage(): void {
    const stageRng = createRNG(`${this.seedCode}:S${this.stage}:${this.roomArchetype}`);
    this.rng = stageRng;
    this.player = this.makePlayer(ARENA.cx, ARENA.bottom - 76);
    this.startPos = { x: this.player.x, y: this.player.y };
    this.orbs = [];
    this.echoSpawnDelay = -1;
    this.embers = [];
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
    this.shotTime = 0;
    this.turnChain = 0;

    if (this.cozy) {
      this.hp = this.maxHp;
    }

    const archetypeId = this.stage === 1 ? 'classic' : this.roomArchetype || 'pinball';
    this.roomArchetype = archetypeId;
    this.pockets = buildPockets(archetypeId);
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
      // Boss Arena with 2 orbiting Shield Bumpers + tactical cover + flanking Pop-Gems
      this.obstacles.push(
        this.makeObstacle('pillar', ox + 88, oy + 266, 18),
        this.makeObstacle('pillar', ox + aw - 88, oy + 266, 18),
        this.makeObstacle('bumper', ox + 78, oy + 124, 15),
        this.makeObstacle('bumper', ox + aw - 78, oy + 124, 15)
      );
      this.chimes.push(
        this.makeChime(ARENA.cx, oy + 266, 0),
        this.makeChime(ARENA.cx, oy + 356, 2)
      );
      if (archetypeId === 'pinball') {
        this.obstacles.push(this.makeObstacle('bumper', ARENA.cx, oy + 318, 14));
      } else if (archetypeId === 'orbital') {
        this.chimes.push(
          this.makeChime(ox + 114, oy + 206, 1),
          this.makeChime(ox + aw - 114, oy + 206, 3),
          this.makeChime(ox + 114, oy + 324, 4),
          this.makeChime(ox + aw - 114, oy + 324, 5)
        );
      } else if (archetypeId === 'chime_gallery' || archetypeId === 'alley') {
        this.boostLanes.push(this.makeBoostLane(ARENA.cx, oy + 365, -Math.PI / 2, 86, 26));
      }
      this.gems.push(this.makeGem(ox + 58, oy + 178), this.makeGem(ox + aw - 58, oy + 178));

      const boss = this.createEnemy('boss', ARENA.cx, oy + 132);
      this.enemies.push(
        boss,
        this.createEnemy('sniper', ox + 66, oy + 196),
        this.createEnemy('block', ox + aw - 68, oy + 202)
      );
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
          this.enemies.push(this.createEnemy(item.kind, fx, fy, item.hp));
        }
      }

      // 1–2 Pop-Gems per room for joyful confetti knockback chains
      const gemCount = this.stage === 1 ? 2 : this.rng.chance(0.75) ? 2 : 1;
      for (let g = 0; g < gemCount; g++) {
        for (let attempt = 0; attempt < 60; attempt++) {
          const gx = this.rng.float(ox + 50, ox + aw - 50);
          const gy = this.rng.float(oy + 96, oy + 365);
          if (!this.clearOfGeometry(gx, gy, GEM_R, 16)) continue;
          if (dist(gx, gy, this.player.x, this.player.y) < 58) continue;
          if (this.enemies.some((e) => dist(gx, gy, e.x, e.y) < e.r + GEM_R + 18)) continue;
          if (this.gems.some((gm) => dist(gx, gy, gm.x, gm.y) < 62)) continue;
          this.gems.push(this.makeGem(gx, gy));
          break;
        }
      }
    }

    if (this.bonusChime) {
      this.bonusChime = false;
      this.placeRandomChime(oy + 125, oy + 350);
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

    if (archetypeId === 'pinball') {
      const presets = [
        { x: ox + 104, y: oy + 168 },
        { x: ox + aw - 104, y: oy + 168 },
        { x: ARENA.cx, y: oy + 258 },
        { x: ox + 104, y: oy + 350 },
        { x: ox + aw - 104, y: oy + 350 },
      ];
      const count = this.rng.chance(0.55) ? 5 : 4;
      for (let i = 0; i < count; i++) {
        const p = presets[i];
        this.obstacles.push(
          this.makeObstacle('bumper', p.x + this.rng.float(-8, 8), p.y + this.rng.float(-8, 8), 15)
        );
      }
      this.chimes.push(this.makeChime(ARENA.cx, oy + 124, 0), this.makeChime(ARENA.cx, oy + 388, 2));
      if (this.rng.chance(0.5)) {
        this.boostLanes.push(this.makeBoostLane(ox + 58, oy + 260, -Math.PI / 2, 92, 24));
      }
    } else if (archetypeId === 'twin_pockets') {
      this.obstacles.push(
        this.makeObstacle('bumper', ox + 118, oy + 214, 15),
        this.makeObstacle('bumper', ox + aw - 118, oy + 214, 15),
        this.makeObstacle('pillar', ARENA.cx, oy + 312, 17)
      );
      this.chimes.push(this.makeChime(ox + 70, oy + 150, 0), this.makeChime(ox + aw - 70, oy + 150, 2));
      this.boostLanes.push(this.makeBoostLane(ARENA.cx, oy + 214, this.rng.chance(0.5) ? 0 : Math.PI, 84, 24));
    } else if (archetypeId === 'alley') {
      this.obstacles.push(
        this.makeObstacle('pillar', ox + 108, oy + 220, 19),
        this.makeObstacle('pillar', ox + aw - 108, oy + 220, 19),
        this.makeObstacle('pillar', ox + 108, oy + 316, 17),
        this.makeObstacle('pillar', ox + aw - 108, oy + 316, 17),
        this.makeObstacle('bumper', ARENA.cx, oy + 148, 15)
      );
      this.boostLanes.push(this.makeBoostLane(ARENA.cx, oy + 268, -Math.PI / 2, 108, 28));
      this.chimes.push(this.makeChime(ox + 52, oy + 268, 1), this.makeChime(ox + aw - 52, oy + 268, 3));
    } else if (archetypeId === 'orbital') {
      const cy = oy + 250;
      this.obstacles.push(
        this.makeObstacle('bumper', ARENA.cx, cy, 18),
        this.makeObstacle('bumper', ARENA.cx - 72, cy - 16, 14),
        this.makeObstacle('bumper', ARENA.cx + 72, cy - 16, 14)
      );
      const ringR = 84;
      for (let i = 0; i < 6; i++) {
        const a = (i * Math.PI * 2) / 6 - Math.PI / 2;
        const x = clamp(ARENA.cx + Math.cos(a) * ringR, ox + 42, ox + aw - 42);
        const y = clamp(cy + Math.sin(a) * ringR, oy + 72, ARENA.bottom - 120);
        if (this.obstacles.every((o) => dist(x, y, o.x, o.y) >= o.r + 18)) {
          this.chimes.push(this.makeChime(x, y, i));
        }
      }
    } else if (archetypeId === 'chime_gallery') {
      this.obstacles.push(
        this.makeObstacle('bumper', ox + 90, oy + 190, 15),
        this.makeObstacle('bumper', ox + aw - 90, oy + 190, 15)
      );
      this.boostLanes.push(this.makeBoostLane(ARENA.cx, oy + 306, -Math.PI / 2, 112, 28));
      const pts = [
        { x: ARENA.cx, y: oy + 116 },
        { x: ox + 92, y: oy + 268 },
        { x: ox + aw - 92, y: oy + 268 },
        { x: ox + 128, y: oy + 198 },
        { x: ox + aw - 128, y: oy + 198 },
        { x: ox + 90, y: oy + 356 },
        { x: ox + aw - 90, y: oy + 356 },
      ];
      pts.forEach((pt, i) => {
        this.chimes.push(this.makeChime(pt.x + this.rng.float(-6, 6), pt.y + this.rng.float(-6, 6), i));
      });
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
        { kind: 'stepper', hp: 2 },
        { kind: 'stepper', hp: 2 },
        { kind: 'stepper', hp: 1 },
      ];
    }
    if (this.stage === 2) {
      return [
        { kind: 'stepper', hp: 2 },
        { kind: 'block', hp: 3 },
        { kind: 'charger', hp: 2 },
        { kind: 'sniper', hp: 2 },
      ];
    }
    if (this.stage === 3) {
      return [
        { kind: 'stepper', hp: 2 },
        { kind: 'splitter', hp: 3 },
        { kind: 'sniper', hp: 2 },
        { kind: 'charger', hp: 3 },
      ];
    }
    if (this.stage === 4) {
      return [
        { kind: 'block', hp: 3 },
        { kind: 'charger', hp: 3 },
        { kind: 'splitter', hp: 3 },
        { kind: 'sniper', hp: 2 },
        { kind: 'stepper', hp: 2 },
      ];
    }
    if (this.stage === 5) {
      return [
        { kind: 'sniper', hp: 3 },
        { kind: 'block', hp: 3 },
        { kind: 'charger', hp: 4 },
        { kind: 'splitter', hp: 4 },
        { kind: 'stepper', hp: 3 },
      ];
    }
    if (this.stage === 6) {
      return [
        { kind: 'splitter', hp: 4 },
        { kind: 'charger', hp: 4 },
        { kind: 'block', hp: 4 },
        { kind: 'sniper', hp: 3 },
        { kind: 'sniper', hp: 3 },
      ];
    }
    // Encore escalating mix
    const pool: EnemyKind[] = ['stepper', 'block', 'charger', 'sniper', 'splitter'];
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

  computeIntents(): void {
    const px = this.player.x;
    const py = this.player.y;
    const overtime = Math.max(0, this.stageTurn - 9);

    for (const e of this.enemies) {
      if (!e.alive || e.hp <= 0) continue;
      const n = normalize(px - e.x, py - e.y);
      e.eyeAngle = Math.atan2(n.y, n.x);

      if (e.stunned) {
        e.intent = { type: 'stunned', targetX: e.x, targetY: e.y, dirX: 0, dirY: 0 };
        continue;
      }

      if (e.kind === 'stepper' || e.kind === 'splitter' || e.kind === 'block') {
        const baseStep = e.kind === 'block' ? 50 : e.kind === 'splitter' ? 70 : e.isMini ? 62 : 84;
        const stepDist = baseStep + Math.min(125, overtime * 24);
        const d = Math.min(stepDist, Math.max(0, n.d - (e.r + this.player.r - 2)));
        e.intent = {
          type: 'step',
          targetX: clamp(e.x + n.x * d, ARENA.x + e.r + 6, ARENA.right - e.r - 6),
          targetY: clamp(e.y + n.y * d, ARENA.y + e.r + 6, ARENA.bottom - e.r - 6),
          dirX: n.x,
          dirY: n.y,
        };
      } else if (e.kind === 'charger') {
        const dashLen = 175 + Math.min(130, overtime * 22);
        const ray = this.castLaserRay(e.x, e.y, n.x, n.y, dashLen, e.id);
        const stopD = Math.max(0, ray.dist - e.r);
        e.intent = {
          type: 'charge',
          targetX: clamp(e.x + n.x * stopD, ARENA.x + e.r + 4, ARENA.right - e.r - 4),
          targetY: clamp(e.y + n.y * stopD, ARENA.y + e.r + 4, ARENA.bottom - e.r - 4),
          dirX: n.x,
          dirY: n.y,
          dashLen,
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
        const cycle = this.bossPhaseTick % 3;
        if (cycle === 0) {
          const spokeCount = overtime > 0 ? 8 : 6;
          const baseAngle = this.bossPhaseTick % 2 === 0 ? 0 : Math.PI / spokeCount;
          const rays: { dirX: number; dirY: number; endX: number; endY: number }[] = [];
          for (let k = 0; k < spokeCount; k++) {
            const a = baseAngle + (k * Math.PI * 2) / spokeCount;
            const dx = Math.cos(a);
            const dy = Math.sin(a);
            const ray = this.castLaserRay(e.x, e.y, dx, dy, 540, e.id);
            rays.push({ dirX: dx, dirY: dy, endX: ray.endX, endY: ray.endY });
          }
          e.intent = { type: 'radial', targetX: e.x, targetY: e.y, dirX: n.x, dirY: n.y, rays };
        } else if (cycle === 1) {
          const dashLen = 205 + Math.min(115, overtime * 20);
          const ray = this.castLaserRay(e.x, e.y, n.x, n.y, dashLen, e.id);
          const stopD = Math.max(0, ray.dist - e.r);
          e.intent = {
            type: 'boss_charge',
            targetX: clamp(e.x + n.x * stopD, ARENA.x + e.r + 4, ARENA.right - e.r - 4),
            targetY: clamp(e.y + n.y * stopD, ARENA.y + e.r + 4, ARENA.bottom - e.r - 4),
            dirX: n.x,
            dirY: n.y,
            dashLen,
          };
        } else {
          const ray = this.castLaserRay(e.x, e.y, n.x, n.y, 640, e.id);
          e.intent = {
            type: 'laser',
            targetX: ray.endX,
            targetY: ray.endY,
            dirX: n.x,
            dirY: n.y,
            summon: this.enemies.filter((x) => x.alive && x.kind !== 'boss').length < 2,
          };
        }
      }
    }
  }

  /**
   * Predict shot trajectory, bounces (up to 2), horizontal WARP_WALLS wrap,
   * GHOST_TWIN mirror path, first hit target + knockback outcome, and rest halos.
   * `(dx, dy)` is the launch vector in world px (opposite of drag pullback).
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

    const hasWarp = this.has('WARP_WALLS');
    const hasPhase = this.has('PHASE_BANK');
    const hasMag = this.has('MAGNETIC_REST');
    const hasRep = this.has('REPULSOR_HALO');
    const hasBumperWake = this.has('BUMPER_WAKE');
    const hasBankPulse = this.has('BANK_PULSE');

    const points: PreviewPoint[] = [{ x, y }];
    const bouncePoints: ShotPreview['bouncePoints'] = [];
    const bankPulseMarks: ShotPreview['bankPulseMarks'] = [];
    let firstWallBounce: { x: number; y: number } | null = null;
    let hitTarget: ShotPreview['hitTarget'] = null;
    let knockback: ShotPreview['knockback'] = null;
    let bounces = 0;
    let pulseCharge = 0;
    let warps = 0;
    let traveled = 0;
    const maxTravel = lerp(340, 740, power01);

    for (let i = 0; i < 200 && traveled < maxTravel; i++) {
      for (const lane of this.boostLanes) {
        if (pointInBoostLane(x, y, lane, 4)) {
          vx += lane.dirX * 14;
          vy += lane.dirY * 14;
          const spd = Math.hypot(vx, vy);
          if (spd > MAX_SPEED) {
            vx = (vx / spd) * MAX_SPEED;
            vy = (vy / spd) * MAX_SPEED;
          }
        }
      }

      const sx = vx * dt;
      const sy = vy * dt;
      x += sx;
      y += sy;
      traveled += Math.hypot(sx, sy);

      // Horizontal warp or side walls
      let bounced = false;
      if (hasWarp && warps < 2 && (x < ARENA.x + 1 || x > ARENA.right - 1)) {
        const fromX = x < ARENA.x + 1 ? ARENA.x : ARENA.right;
        const toX = x < ARENA.x + 1 ? ARENA.right - r * 0.5 : ARENA.x + r * 0.5;
        points.push({ x: fromX, y, warpBreak: true });
        x = toX;
        points.push({ x, y, warpResume: true });
        bouncePoints.push({ x: toX, y, kind: 'warp' });
        warps++;
        bounces++;
        if (hasBankPulse && pulseCharge < 3) {
          pulseCharge++;
          bankPulseMarks.push({ x, y, charge: pulseCharge });
        }
      } else {
        if (x - r < ARENA.x) {
          x = ARENA.x + r;
          vx = Math.abs(vx) * 0.94;
          bounced = true;
        } else if (x + r > ARENA.right) {
          x = ARENA.right - r;
          vx = -Math.abs(vx) * 0.94;
          bounced = true;
        }
      }
      if (y - r < ARENA.y) {
        y = ARENA.y + r;
        vy = Math.abs(vy) * 0.94;
        bounced = true;
      } else if (y + r > ARENA.bottom) {
        y = ARENA.bottom - r;
        vy = -Math.abs(vy) * 0.94;
        bounced = true;
      }

      if (bounced) {
        if (!firstWallBounce) firstWallBounce = { x, y };
        bouncePoints.push({ x, y, kind: 'wall' });
        if (hasBankPulse && pulseCharge < 3) {
          pulseCharge++;
          bankPulseMarks.push({ x, y, charge: pulseCharge });
        }
        bounces++;
        points.push({ x, y });
        if (bounces >= 2 && hitTarget) break;
      }

      // Obstacles
      for (const obs of this.obstacles) {
        const odx = x - obs.x;
        const ody = y - obs.y;
        const od = Math.hypot(odx, ody);
        if (od < r + obs.r && od > 1e-4) {
          const onx = odx / od;
          const ony = ody / od;
          x = obs.x + onx * (r + obs.r + 0.5);
          y = obs.y + ony * (r + obs.r + 0.5);
          const dot = vx * onx + vy * ony;
          if (dot < 0) {
            const rest = obs.kind === 'bumper' ? (this.has('PINBALL_COIL') ? 1.16 : 1.06) : 0.94;
            vx = (vx - 2 * dot * onx) * rest;
            vy = (vy - 2 * dot * ony) * rest;
            bouncePoints.push({ x, y, kind: obs.kind });
            if (hasBankPulse && pulseCharge < 3 && obs.kind === 'bumper') {
              pulseCharge++;
              bankPulseMarks.push({ x, y, charge: pulseCharge });
            }
            bounces++;
            points.push({ x, y });
          }
        }
      }

      // First enemy hit prediction
      if (!hitTarget) {
        for (const e of this.enemies) {
          if (!e.alive || e.hp <= 0) continue;
          const edx = e.x - x;
          const edy = e.y - y;
          const ed = Math.hypot(edx, edy);
          if (ed < r + e.r) {
            const kn = normalize(edx, edy);
            const kbLen = Math.round(48 + power01 * 34);
            const outcome = this.predictKnockOutcome(e, kn.x, kn.y, kbLen);
            hitTarget = {
              id: e.id,
              x: e.x,
              y: e.y,
              r: e.r,
              kind: e.kind,
              phaseThrough: hasPhase && bounces >= 1,
            };
            knockback = { x: e.x, y: e.y, dx: kn.x, dy: kn.y, len: kbLen, outcome };
            points.push({ x, y });
            if (!hasPhase || bounces === 0) break;
          }
        }
        if (hitTarget && (!hasPhase || bounces === 0)) break;
      }

      if (i % 4 === 0) points.push({ x, y });
      const drag = Math.pow(0.46, dt);
      vx *= drag;
      vy *= drag;
      if (bounces >= 2 && traveled > 230) break;
      if (Math.hypot(vx, vy) < SETTLE_SPEED) break;
    }

    const last = points[points.length - 1];
    if (last.x !== x || last.y !== y) points.push({ x, y });

    // Mirror preview for GHOST_TWIN
    let mirrorPoints: PreviewPoint[] | null = null;
    if (this.has('GHOST_TWIN')) {
      mirrorPoints = this.traceMirrorPreview(-n.x, n.y, startSpeed);
    }

    const restRings: ShotPreview['restRings'] = [];
    if (hasMag) restRings.push({ kind: 'magnet', x, y, r: 160 });
    if (hasRep) restRings.push({ kind: 'repulse', x, y, r: 130 });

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
      restRings,
      ghostBumper,
      bankPulseMarks,
      endX: x,
      endY: y,
      power01,
    };
  }

  private traceMirrorPreview(dirX: number, dirY: number, startSpeed: number): PreviewPoint[] {
    let x = this.player.x;
    let y = this.player.y;
    let vx = dirX * startSpeed;
    let vy = dirY * startSpeed;
    const r = this.player.r - 1;
    const dt = 1 / 60;
    const pts: PreviewPoint[] = [{ x, y }];
    let bounces = 0;

    for (let i = 0; i < 110; i++) {
      x += vx * dt;
      y += vy * dt;
      let hit = false;
      if (x - r < ARENA.x) {
        x = ARENA.x + r;
        vx = Math.abs(vx) * 0.94;
        hit = true;
      } else if (x + r > ARENA.right) {
        x = ARENA.right - r;
        vx = -Math.abs(vx) * 0.94;
        hit = true;
      }
      if (y - r < ARENA.y) {
        y = ARENA.y + r;
        vy = Math.abs(vy) * 0.94;
        hit = true;
      } else if (y + r > ARENA.bottom) {
        y = ARENA.bottom - r;
        vy = -Math.abs(vy) * 0.94;
        hit = true;
      }
      if (hit) {
        bounces++;
        pts.push({ x, y });
        if (bounces >= 2) break;
      }
      if (i % 5 === 0) pts.push({ x, y });
      vx *= Math.pow(0.42, dt);
      vy *= Math.pow(0.42, dt);
      if (Math.hypot(vx, vy) < SETTLE_SPEED) break;
    }
    pts.push({ x, y });
    return pts;
  }

  private predictKnockOutcome(
    enemy: VectorEnemy,
    dx: number,
    dy: number,
    len: number
  ): 'void' | 'domino' | 'slam' | 'open' {
    const maxD = len * 1.45;
    const steps = 12;
    for (let i = 1; i <= steps; i++) {
      const t = (i / steps) * maxD;
      const px = enemy.x + dx * t;
      const py = enemy.y + dy * t;
      for (const p of this.pockets) {
        if (dist(px, py, p.x, p.y) < p.r + 12) return 'void';
      }
      for (const other of this.enemies) {
        if (!other.alive || other.id === enemy.id) continue;
        if (dist(px, py, other.x, other.y) < enemy.r + other.r + 3) return 'domino';
      }
      for (const obs of this.obstacles) {
        if (obs.kind === 'bumper' && dist(px, py, obs.x, obs.y) < enemy.r + obs.r + 2) return 'slam';
      }
      if (
        px - enemy.r <= ARENA.x + 2 ||
        px + enemy.r >= ARENA.right - 2 ||
        py - enemy.r <= ARENA.y + 2 ||
        py + enemy.r >= ARENA.bottom - 2
      ) {
        return 'slam';
      }
    }
    return 'open';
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
      this.echoSpawnDelay = 0.18;
    } else {
      this.echoSpawnDelay = -1;
    }

    if (this.has('GHOST_TWIN') && this.turnOrbsSpawned < MAX_SECONDARY_ORBS) {
      this.orbs.push({
        id: this.nextId++,
        kind: 'ghost',
        x: this.player.x,
        y: this.player.y,
        vx: -this.player.vx,
        vy: this.player.vy,
        r: PLAYER_R - 1,
        life: 3.4,
        bounces: 0,
        distSinceEmber: 0,
        wallBeams: 0,
      });
      this.turnOrbsSpawned++;
      this.emitMod('GHOST_TWIN', 'TWIN!', this.player.x, this.player.y);
    }

    this.emit({ type: 'launch', x: this.player.x, y: this.player.y, angle: Math.atan2(ny, nx), power: p });
    return true;
  }

  step(dt: number): void {
    const safeDt = clamp(Number.isFinite(dt) ? dt : 0, 0, 0.05);
    this.time += safeDt;

    // Visual decay timers
    this.player.hitFlash = Math.max(0, this.player.hitFlash - safeDt * 5);
    this.player.squash = Math.max(0, this.player.squash - safeDt * 2.6);
    for (const o of this.obstacles) o.pulse = Math.max(0, o.pulse - safeDt * 4.5);
    for (const c of this.chimes) c.pingFlash = Math.max(0, c.pingFlash - safeDt * 3.5);
    for (const g of this.gems) g.phase += safeDt * 2.8;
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
        e.shieldAngle += safeDt * 1.15;
        e.eyeAngle = Math.atan2(this.player.y - e.y, this.player.x - e.x);
      }
    }

    // Continuous satellite orbit around player
    this.orbiterAngle += safeDt * 4.8;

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
          life: 3.4,
          bounces: 0,
          distSinceEmber: 0,
          wallBeams: 0,
        });
        this.turnOrbsSpawned++;
        this.emitMod('ECHO_PUCK', 'ECHO!', this.echoOrigin.x, this.echoOrigin.y);
      }
    }

    const subDt = dt / SUBSTEPS;
    const dampBase = this.shotTime > SOFT_DAMP_START ? 0.06 : 0.22;

    for (let s = 0; s < SUBSTEPS; s++) {
      this.tickCooldowns(subDt);
      this.stepPlayerPhysics(subDt, dampBase);
      this.stepOrbsPhysics(subDt, dampBase);
      this.stepMoonOrbit();
      this.stepEnemiesPhysics(subDt, dampBase);
      this.resolveEnemyVsEnemy();
      this.flushPendingMinis();
    }

    // Clean dead orbs
    this.orbs = this.orbs.filter((o) => o.life > 0 && Math.hypot(o.vx, o.vy) >= SETTLE_SPEED);

    // Check immediate all-clear? Wait briefly for stop only if enemies remain
    const pSpd = Math.hypot(this.player.vx, this.player.vy);
    const anyOrb = this.orbs.length > 0;
    const anyEnemyMoving = this.enemies.some((e) => e.alive && Math.hypot(e.vx, e.vy) >= SETTLE_SPEED);
    const timedOut = this.shotTime >= MAX_SHOT_SECONDS;

    if (timedOut || (pSpd < SETTLE_SPEED && !anyOrb && !anyEnemyMoving)) {
      this.player.vx = 0;
      this.player.vy = 0;
      this.orbs = [];
      for (const e of this.enemies) {
        if (!e.alive) continue;
        e.vx = 0;
        e.vy = 0;
      }
      this.beginPostShot();
    }
  }

  private stepPlayerPhysics(subDt: number, dampBase: number): void {
    const p = this.player;
    this.applyBoostLanes(p, 'player', 980 * subDt, MAX_SPEED);

    const prevX = p.x;
    const prevY = p.y;
    p.x += p.vx * subDt;
    p.y += p.vy * subDt;

    // EMBER_TRAIL drops persistent popping mines along player path
    if (this.has('EMBER_TRAIL') && Math.hypot(p.vx, p.vy) >= 65) {
      p.distSinceEmber += Math.hypot(p.x - prevX, p.y - prevY);
      if (p.distSinceEmber >= 34) {
        p.distSinceEmber = 0;
        if (this.embers.length >= MAX_EMBERS) {
          this.embers.shift();
        }
        this.embers.push({ id: this.nextId++, x: p.x, y: p.y, r: 6.5, alive: true, age: 0 });
      }
    }

    // DRAFTING_WAKE continuously pulls nearby foes toward slipstream + emits live dashed lines
    if (this.has('DRAFTING_WAKE')) {
      const spd = Math.hypot(p.vx, p.vy);
      if (spd >= 180) {
        const wakeX = p.x - (p.vx / spd) * 18;
        const wakeY = p.y - (p.vy / spd) * 18;
        for (const e of this.enemies) {
          if (!e.alive) continue;
          const d = dist(p.x, p.y, e.x, e.y);
          if (d >= p.r + e.r + 4 && d <= p.r + e.r + 84) {
            const toW = normalize(wakeX - e.x, wakeY - e.y);
            const pull = (e.kind === 'boss' ? 0.25 : e.kind === 'block' ? 0.55 : 1) * 460 * subDt;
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
    }

    // Gravity sink continuous pull
    for (const w of this.gravityWells) {
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const d = dist(e.x, e.y, w.x, w.y);
        if (d < w.r && d > 8) {
          const n = normalize(w.x - e.x, w.y - e.y);
          const mass = e.kind === 'boss' ? 0.25 : e.kind === 'block' ? 0.55 : 1;
          e.vx += n.x * 260 * mass * subDt;
          e.vy += n.y * 260 * mass * subDt;
        }
      }
    }

    // Toys: Chime Pegs, Pedestals, Pop-Gems
    this.checkChimes(p, 'player', true);
    this.checkPedestals(p);
    this.checkGems(p);

    // Damping
    const drag = Math.pow(dampBase, subDt);
    p.vx *= drag;
    p.vy *= drag;
    if (Math.hypot(p.vx, p.vy) < 8) {
      p.vx = 0;
      p.vy = 0;
    }

    // Pockets (player bounces cleanly off pockets so WARP_WALLS side wrap stays distinct)
    for (const pkt of this.pockets) {
      const d = dist(p.x, p.y, pkt.x, pkt.y);
      if (d < pkt.r + p.r * 0.55) {
        const dot = p.vx * pkt.nx + p.vy * pkt.ny;
        if (dot < 0) {
          p.vx = (p.vx - 2 * dot * pkt.nx) * 0.94;
          p.vy = (p.vy - 2 * dot * pkt.ny) * 0.94;
        }
        p.x = pkt.x + pkt.nx * (pkt.r + p.r * 0.65);
        p.y = pkt.y + pkt.ny * (pkt.r + p.r * 0.65);
      }
    }

    // Walls (with WARP_WALLS horizontal wrap)
    const minX = ARENA.x + p.r;
    const maxX = ARENA.right - p.r;
    const minY = ARENA.y + p.r;
    const maxY = ARENA.bottom - p.r;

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
        p.vx = Math.abs(p.vx) * 0.94;
        this.onPlayerWallBounce(ARENA.x, p.y, 1, 0, false);
      } else if (p.x > maxX) {
        p.x = maxX;
        p.vx = -Math.abs(p.vx) * 0.94;
        this.onPlayerWallBounce(ARENA.right, p.y, -1, 0, false);
      }
    }

    if (p.y < minY) {
      p.y = minY;
      p.vy = Math.abs(p.vy) * 0.94;
      this.onPlayerWallBounce(p.x, ARENA.y, 0, 1, false);
    } else if (p.y > maxY) {
      p.y = maxY;
      p.vy = -Math.abs(p.vy) * 0.94;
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
          const rest = obs.kind === 'bumper' ? (this.has('PINBALL_COIL') ? 1.18 : 1.08) : 0.94;
          p.vx = (p.vx - (1 + rest) * vn * nx);
          p.vy = (p.vy - (1 + rest) * vn * ny);
          this.capSpeed(p);
          obs.pulse = 1;
          this.onPlayerBumperBounce(obs.x, obs.y, nx, ny, obs.kind === 'bumper', false);
        }
      }
    }

    // Boss orbiting Shield Bumpers
    for (const e of this.enemies) {
      if (!e.alive || e.kind !== 'boss') continue;
      for (const sh of this.getBossShieldPositions(e)) {
        const dx = p.x - sh.x;
        const dy = p.y - sh.y;
        const d = Math.hypot(dx, dy);
        if (d < p.r + sh.r && d > 1e-4) {
          const nx = dx / d;
          const ny = dy / d;
          p.x = sh.x + nx * (p.r + sh.r + 0.6);
          p.y = sh.y + ny * (p.r + sh.r + 0.6);
          const vn = p.vx * nx + p.vy * ny;
          if (vn < 0) {
            p.vx -= 2.04 * vn * nx;
            p.vy -= 2.04 * vn * ny;
            this.capSpeed(p);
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
    this.trySplitterOrbs(p.x, p.y, nx, ny);

    // WALL_BEAM
    if (this.has('WALL_BEAM') && !warp && p.wallBeams < 4 && spd > 90) {
      p.wallBeams++;
      const endX = nx !== 0 ? (nx > 0 ? ARENA.right : ARENA.x) : hx;
      const endY = ny !== 0 ? (ny > 0 ? ARENA.bottom : ARENA.y) : hy;
      this.fireBeam(hx, hy, endX, endY, '#D99B26', 9, 'WALL_BEAM');
    }

    // BANK_PULSE charge
    if (this.has('BANK_PULSE') && p.bankPulseCharge < 3) {
      p.bankPulseCharge++;
      this.emitMod('BANK_PULSE', `PULSE +${p.bankPulseCharge}`, hx, hy);
    }

    // BUMPER_WAKE spawns temp bumper on 1st wall bounce
    if (this.has('BUMPER_WAKE') && !warp && !p.bumperWakeUsed) {
      p.bumperWakeUsed = true;
      const bx = clamp(p.x, ARENA.x + 36, ARENA.right - 36);
      const by = clamp(p.y, ARENA.y + 36, ARENA.bottom - 36);
      if (this.clearOfGeometry(bx, by, 14, 6) && this.obstacles.length < 11) {
        const obs = this.makeObstacle('bumper', bx, by, 14, true, 2);
        this.obstacles.push(obs);
        this.spawnedTempBumperId = obs.id;
        this.tempBumperGrace = 0.22;
        this.emitMod('BUMPER_WAKE', 'BUMPER!', bx, by);
      }
    }

    // RICOCHET_ECHO every 3rd bounce
    this.tryRicochetEcho(hx, hy);
  }

  private onPlayerBumperBounce(hx: number, hy: number, nx: number, ny: number, isBumper: boolean, isShield: boolean): void {
    const p = this.player;
    p.bounces++;
    p.squash = 0.28;
    p.squashAngle = Math.atan2(ny, nx);

    const pinball = isBumper && this.has('PINBALL_COIL');
    if (pinball) {
      const spd = Math.hypot(p.vx, p.vy);
      const boosted = Math.min(MAX_SPEED, Math.max(spd * 1.16, 440));
      if (spd > 1e-3) {
        p.vx = (p.vx / spd) * boosted;
        p.vy = (p.vy / spd) * boosted;
      }
      this.emit({ type: 'shockwave', x: hx, y: hy, r: 58, color: '#E5A93B', label: 'COIL!' });
      this.emitMod('PINBALL_COIL', 'COIL!', hx, hy);
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (dist(hx, hy, e.x, e.y) <= e.r + 58) {
          this.damageEnemy(e, 1, 'PINBALL_COIL', 0, 0);
        }
      }
    }

    if (isBumper && this.has('BANK_PULSE') && p.bankPulseCharge < 3) {
      p.bankPulseCharge++;
      this.emitMod('BANK_PULSE', `PULSE +${p.bankPulseCharge}`, hx, hy);
    }

    this.emit({ type: 'bumper_hit', x: hx, y: hy, pinball, shield: isShield });
    this.trySplitterOrbs(p.x, p.y, nx, ny);
    this.tryRicochetEcho(hx, hy);
  }

  private trySplitterOrbs(x: number, y: number, _nx: number, _ny: number): void {
    if (!this.has('SPLITTER_ORBS') || this.player.splitDone) return;
    this.player.splitDone = true;
    const v = normalize(this.player.vx, this.player.vy);
    const perpAngles = [Math.atan2(v.x, -v.y), Math.atan2(-v.x, v.y)];
    let spawned = 0;
    for (const a of perpAngles) {
      if (this.turnOrbsSpawned >= MAX_SECONDARY_ORBS) break;
      this.orbs.push({
        id: this.nextId++,
        kind: 'mini',
        x: clamp(x + Math.cos(a) * 14, ARENA.x + 12, ARENA.right - 12),
        y: clamp(y + Math.sin(a) * 14, ARENA.y + 12, ARENA.bottom - 12),
        vx: Math.cos(a) * 410,
        vy: Math.sin(a) * 410,
        r: MINI_ORB_R,
        life: 2.2,
        bounces: 0,
        distSinceEmber: 0,
        wallBeams: 0,
      });
      this.turnOrbsSpawned++;
      spawned++;
    }
    if (spawned > 0) this.emitMod('SPLITTER_ORBS', 'SPLIT!', x, y);
  }

  private tryRicochetEcho(bx: number, by: number): void {
    if (!this.has('RICOCHET_ECHO')) return;
    if (this.player.bounces <= 0 || this.player.bounces % 3 !== 0) return;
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
      vx: dir.x * 410,
      vy: dir.y * 410,
      r: MINI_ORB_R,
      life: 2.2,
      bounces: 0,
      distSinceEmber: 0,
      wallBeams: 0,
    });
    this.turnOrbsSpawned++;
    this.emitMod('RICOCHET_ECHO', 'ECHO!', bx, by);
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
    const phaseSlice = this.has('PHASE_BANK') && p.wallBounces >= 1;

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
    const powerHit = pSpd >= 420;
    const dmg = powerHit ? 2 : 1;
    const mass = e.kind === 'boss' ? 0.25 : e.kind === 'block' ? 0.55 : 0.95;
    const kb = clamp(250 + pSpd * 0.52, 240, 520) * mass;

    if (this.has('LINK_ARC')) e.linked = true;

    this.applyEnemyKnock(e, nx * kb, ny * kb);
    this.damageEnemy(e, dmg, 'striker', 0, 0, powerHit, Math.atan2(ny, nx));

    if (phaseSlice) {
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

    // SPLITTER_ORBS also triggers on 1st enemy hit
    this.trySplitterOrbs(e.x, e.y, nx, ny);

    // SNAP_TETHER zaps nearest other foe
    if (this.has('SNAP_TETHER') && p.tetherCd <= 0) {
      p.tetherCd = 0.08;
      this.triggerSnapTether(e);
    }

    // BANK_PULSE discharge
    if (this.has('BANK_PULSE') && p.bankPulseCharge > 0) {
      const ch = p.bankPulseCharge;
      p.bankPulseCharge = 0;
      const rad = 66 + ch * 22;
      this.emit({ type: 'shockwave', x: e.x, y: e.y, r: rad, color: '#D95D39', label: `PULSE ×${ch}` });
      this.emitMod('BANK_PULSE', `PULSE ×${ch}`, e.x, e.y);
      for (const other of this.enemies) {
        if (!other.alive) continue;
        const od = dist(e.x, e.y, other.x, other.y);
        if (od <= rad + other.r) {
          const on = normalize(other.x - e.x, other.y - e.y);
          const m = other.kind === 'boss' ? 0.25 : other.kind === 'block' ? 0.55 : 1;
          this.applyEnemyKnock(other, on.x * (210 + ch * 65) * m, on.y * (210 + ch * 65) * m);
          this.damageEnemy(other, 1, 'BANK_PULSE', 0, 0);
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
      this.damageEnemy(best, 1, 'SNAP_TETHER', 0, 0);
    }
  }

  private stepMoonOrbit(): void {
    if (!this.has('MOON_ORBIT')) return;
    const sat = this.getOrbitSatellitePos();
    for (const e of this.enemies) {
      if (!e.alive || this.orbiterCds.has(e.id)) continue;
      if (dist(sat.x, sat.y, e.x, e.y) < sat.r + e.r) {
        this.orbiterCds.set(e.id, 0.26);
        const n = normalize(e.x - this.player.x, e.y - this.player.y);
        const m = e.kind === 'boss' ? 0.25 : e.kind === 'block' ? 0.55 : 1;
        this.applyEnemyKnock(e, n.x * 200 * m, n.y * 200 * m);
        this.emitMod('MOON_ORBIT', 'ORBIT!', sat.x, sat.y);
        this.damageEnemy(e, 1, 'MOON_ORBIT', 0, 0);
      }
    }
  }

  private stepOrbsPhysics(subDt: number, dampBase: number): void {
    for (const orb of this.orbs) {
      if (orb.life <= 0) continue;
      orb.life -= subDt;
      this.applyBoostLanes(orb, `orb:${orb.id}`, 850 * subDt, MAX_SPEED);
      orb.x += orb.vx * subDt;
      orb.y += orb.vy * subDt;

      this.checkChimes(orb, `orb:${orb.id}`, false);
      this.checkPedestals(orb);
      this.checkGems(orb);

      const drag = Math.pow(orb.kind === 'mini' || orb.kind === 'bead' ? 0.34 : dampBase, subDt);
      orb.vx *= drag;
      orb.vy *= drag;

      // Walls
      if (orb.x - orb.r < ARENA.x) {
        orb.x = ARENA.x + orb.r;
        orb.vx = Math.abs(orb.vx) * 0.94;
        orb.bounces++;
      } else if (orb.x + orb.r > ARENA.right) {
        orb.x = ARENA.right - orb.r;
        orb.vx = -Math.abs(orb.vx) * 0.94;
        orb.bounces++;
      }
      if (orb.y - orb.r < ARENA.y) {
        orb.y = ARENA.y + orb.r;
        orb.vy = Math.abs(orb.vy) * 0.94;
        orb.bounces++;
      } else if (orb.y + orb.r > ARENA.bottom) {
        orb.y = ARENA.bottom - orb.r;
        orb.vy = -Math.abs(orb.vy) * 0.94;
        orb.bounces++;
      }

      // Obstacles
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
            const rest = obs.kind === 'bumper' ? 1.06 : 0.92;
            orb.vx -= (1 + rest) * vn * nx;
            orb.vy -= (1 + rest) * vn * ny;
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
            if (this.has('LINK_ARC')) e.linked = true;
            const m = e.kind === 'boss' ? 0.25 : e.kind === 'block' ? 0.55 : 0.95;
            const kb = (orb.kind === 'echo' || orb.kind === 'ghost' ? 280 : 210) * m;
            this.applyEnemyKnock(e, nx * kb, ny * kb);
            this.damageEnemy(e, 1, orb.kind, 0, 0);
            const vn = orb.vx * nx + orb.vy * ny;
            if (vn > 0) {
              orb.vx -= 1.8 * vn * nx;
              orb.vy -= 1.8 * vn * ny;
            }
          }
        }
      }
    }
  }

  private stepEnemiesPhysics(subDt: number, _dampBase: number): void {
    const eDrag = Math.pow(this.shotTime > SOFT_DAMP_START ? 0.05 : 0.095, subDt);

    for (const e of this.enemies) {
      if (!e.alive) continue;
      const spd = Math.hypot(e.vx, e.vy);
      if (spd < 4) {
        e.vx = 0;
        e.vy = 0;
        continue;
      }

      this.applyBoostLanes(e, `e:${e.id}`, 820 * subDt, 560);
      e.x += e.vx * subDt;
      e.y += e.vy * subDt;
      e.vx *= eDrag;
      e.vy *= eDrag;

      // Void pocket KO check (instant KO non-boss & suppresses Splitter split!)
      let fellInPocket = false;
      for (const pkt of this.pockets) {
        if (dist(e.x, e.y, pkt.x, pkt.y) < pkt.r + 9) {
          if (e.kind === 'boss') {
            e.x = pkt.x + pkt.nx * (pkt.r + e.r + 6);
            e.y = pkt.y + pkt.ny * (pkt.r + e.r + 6);
            e.vx = pkt.nx * 240;
            e.vy = pkt.ny * 240;
            this.damageEnemy(e, 2, 'void', 0, 0);
          } else {
            this.damageEnemy(e, 999, 'void', 0, 0);
          }
          fellInPocket = true;
          break;
        }
      }
      if (fellInPocket || !e.alive) continue;

      // Outer walls (baseline slam dmg on fast knocked foes + SPIKE_WALLS bonus & stun!)
      let wallHit = false;
      if (e.x - e.r < ARENA.x) {
        e.x = ARENA.x + e.r;
        e.vx = Math.abs(e.vx) * 0.78;
        wallHit = true;
      } else if (e.x + e.r > ARENA.right) {
        e.x = ARENA.right - e.r;
        e.vx = -Math.abs(e.vx) * 0.78;
        wallHit = true;
      }
      if (e.y - e.r < ARENA.y) {
        e.y = ARENA.y + e.r;
        e.vy = Math.abs(e.vy) * 0.78;
        wallHit = true;
      } else if (e.y + e.r > ARENA.bottom) {
        e.y = ARENA.bottom - e.r;
        e.vy = -Math.abs(e.vy) * 0.78;
        wallHit = true;
      }

      if (wallHit && spd >= 170 && e.wallSlamCd <= 0) {
        e.wallSlamCd = 0.22;
        const spike = this.has('SPIKE_WALLS');
        this.damageEnemy(e, spike ? 2 : 1, spike ? 'SPIKE_WALLS' : 'wall_slam', 0, 0);
        if (spike && e.alive) {
          e.stunned = true;
          e.vx *= 1.25;
          e.vy *= 1.25;
          this.emitMod('SPIKE_WALLS', 'STUN!', e.x, e.y);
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
            const rest = obs.kind === 'bumper' ? 1.16 : 0.78;
            e.vx -= (1 + rest) * vn * nx;
            e.vy -= (1 + rest) * vn * ny;
            obs.pulse = 0.85;
            if (obs.kind === 'bumper' && spd >= 110 && e.wallSlamCd <= 0) {
              e.wallSlamCd = 0.18;
              this.damageEnemy(e, 1, 'bumper', 0, 0);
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
        if (rel >= 75) {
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
              a.vx -= p * 0.85 * nx;
              a.vy -= p * 0.85 * ny;
              b.vx += p * 0.85 * nx;
              b.vy += p * 0.85 * ny;
            }

            const dominoDmg = fuse ? 2 : 1;
            this.damageEnemy(a, dominoDmg, fuse ? 'DOMINO_FUSE' : 'domino', 0, 0);
            this.damageEnemy(b, dominoDmg, fuse ? 'DOMINO_FUSE' : 'domino', 0, 0);

            if (fuse) {
              this.emitMod('DOMINO_FUSE', 'DOMINO!', mx, my);
              this.emit({ type: 'shockwave', x: mx, y: my, r: 84, color: '#D95D39', label: 'FUSE!' });
              for (const c of this.enemies) {
                if (!c.alive || c.id === a.id || c.id === b.id) continue;
                if (dist(c.x, c.y, mx, my) <= 84 + c.r) {
                  this.damageEnemy(c, 1, 'DOMINO_FUSE', 0, 0);
                }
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
          const boost = Math.min(MAX_SPEED, spd * (isPlayer ? 1.12 : 1.08));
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
        for (const e of this.enemies) {
          if (!e.alive) continue;
          const d = dist(g.x, g.y, e.x, e.y);
          if (d <= e.r + 74) {
            const n = normalize(e.x - g.x, e.y - g.y);
            const m = e.kind === 'boss' ? 0.25 : e.kind === 'block' ? 0.55 : 1;
            this.applyEnemyKnock(e, n.x * 230 * m, n.y * 230 * m);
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
    if (this.has('LINK_ARC') && e.linked) {
      let triggered = false;
      for (const other of this.enemies) {
        if (!other.alive || other.id === e.id || !other.linked) continue;
        const n = normalize(e.x - other.x, e.y - other.y);
        if (n.d > 4) {
          const m = other.kind === 'boss' ? 0.25 : other.kind === 'block' ? 0.55 : 0.9;
          other.vx += n.x * 165 * m;
          other.vy += n.y * 165 * m;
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
    angle = 0
  ): void {
    if (!e.alive || e.hp <= 0 || dmg <= 0) return;
    e.hp = Math.max(0, e.hp - dmg);
    e.vx += knockX;
    e.vy += knockY;
    e.hitFlash = 1;
    e.squash = 0.3;
    e.squashAngle = angle;
    this.turnChain++;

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
        const perp = normalize(-this.player.vy || 1, this.player.vx || 0);
        for (const sign of [-1, 1]) {
          const mx = clamp(e.x + perp.x * 16 * sign, ARENA.x + 20, ARENA.right - 20);
          const my = clamp(e.y + perp.y * 16 * sign, ARENA.y + 20, ARENA.bottom - 20);
          this.pendingMinis.push({ x: mx, y: my, vx: perp.x * 130 * sign, vy: perp.y * 130 * sign });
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
            vx: Math.cos(a) * 410,
            vy: Math.sin(a) * 410,
            r: 6,
            life: 2.0,
            bounces: 0,
            distSinceEmber: 0,
            wallBeams: 0,
          });
          this.turnOrbsSpawned++;
          spawned++;
        }
        if (spawned > 0) this.emitMod('PINATA_SPLIT', 'BURST!', e.x, e.y);
      }

      // GRAVITY_SINK leaves a 1-turn gravity well pulling neighbors inward
      if (this.has('GRAVITY_SINK')) {
        this.gravityWells.push({ id: this.nextId++, x: e.x, y: e.y, r: 112, ttl: 1 });
        this.emitMod('GRAVITY_SINK', 'SINK!', e.x, e.y);
        for (const other of this.enemies) {
          if (!other.alive || other.id === e.id) continue;
          const n = normalize(e.x - other.x, e.y - other.y);
          if (n.d < 125 && n.d > 6) {
            const m = other.kind === 'boss' ? 0.25 : other.kind === 'block' ? 0.55 : 1;
            const pull = 225 * (1 - n.d / 135) * m;
            other.vx += n.x * pull;
            other.vy += n.y * pull;
            this.pushWakeLine(other.x, other.y, e.x, e.y, '#895B87', 0.3);
          }
        }
      }

      // SECOND_WIND refreshes striker speed once per turn
      if (this.has('SECOND_WIND') && !this.player.secondWindUsed && this.phase === 'shot') {
        const ps = Math.hypot(this.player.vx, this.player.vy);
        if (ps > 5) {
          const n = normalize(this.player.vx, this.player.vy);
          const spd = Math.max(ps, 480);
          this.player.vx = n.x * spd;
          this.player.vy = n.y * spd;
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
        combo: this.turnChain,
        angle,
      });
    }
  }

  private flushPendingMinis(): void {
    while (this.pendingMinis.length > 0) {
      const m = this.pendingMinis.shift()!;
      const mini = this.createEnemy('stepper', m.x, m.y, 1, true);
      mini.vx = m.vx;
      mini.vy = m.vy;
      mini.squash = 0.35;
      this.enemies.push(mini);
    }
  }

  private beginPostShot(): void {
    // CUSHION_GUARD: ending a shot after 2+ wall bounces grants 1 temp Guard (max 2/stage)
    if (this.has('CUSHION_GUARD') && this.player.wallBounces >= 2 && this.tempShields < 1 && this.stageCushionProcs < 2) {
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
    this.player.x = nx;
    this.player.y = ny;
    this.checkChimes(this.player, 'boom', true);
    this.checkPedestals(this.player);
    this.checkGems(this.player);

    for (const e of this.enemies) {
      if (!e.alive || this.boomSwept.has(e.id)) continue;
      if (dist(e.x, e.y, nx, ny) <= 58 + e.r) {
        this.boomSwept.add(e.id);
        const m = e.kind === 'boss' ? 0.25 : e.kind === 'block' ? 0.55 : 1;
        this.applyEnemyKnock(e, rn.x * 235 * m, rn.y * 235 * m);
        this.damageEnemy(e, 1, 'BOOMERANG_REST', 0, 0);
      }
    }

    if (t >= 1) {
      this.pushWakeLine(this.boomFrom.x, this.boomFrom.y, this.player.x, this.player.y, '#895B87', 0.35);
      this.triggerRestEffects();
    }
  }

  private triggerRestEffects(): void {
    const px = this.player.x;
    const py = this.player.y;
    let triggeredAny = false;

    if (this.has('MAGNETIC_REST')) {
      let pulled = 0;
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const n = normalize(px - e.x, py - e.y);
        if (n.d <= 160 && n.d > this.player.r + e.r + 4) {
          const m = e.kind === 'boss' ? 0.25 : e.kind === 'block' ? 0.55 : 1;
          const force = Math.min(315, 150 + (160 - n.d)) * m;
          this.applyEnemyKnock(e, n.x * force, n.y * force);
          this.pushWakeLine(e.x, e.y, px, py, '#D99B26', 0.3);
          pulled++;
        }
      }
      if (pulled > 0) {
        this.emitMod('MAGNETIC_REST', 'PULL!', px, py);
        this.emit({ type: 'shockwave', x: px, y: py, r: 160, color: '#D99B26' });
        triggeredAny = true;
      }
    }

    // REPULSOR_HALO fusion: 365 blast + point-blank 1 dmg pop (within 70px)
    if (this.has('REPULSOR_HALO')) {
      const nearby = this.enemies.filter((e) => e.alive && dist(e.x, e.y, px, py) <= 130 + e.r);
      if (nearby.length > 0) {
        this.emit({ type: 'shockwave', x: px, y: py, r: 130, color: '#D99B26', label: 'HALO!' });
        this.emitMod('REPULSOR_HALO', 'BLAST!', px, py);
        for (const e of nearby) {
          const n = normalize(e.x - px, e.y - py);
          const m = e.kind === 'boss' ? 0.25 : e.kind === 'block' ? 0.55 : 1;
          this.applyEnemyKnock(e, n.x * 365 * m, n.y * 365 * m);
          if (n.d <= 70 + e.r) {
            this.damageEnemy(e, 1, 'REPULSOR_HALO', 0, 0);
          }
        }
        triggeredAny = true;
      }
    }

    this.flushPendingMinis();

    if (triggeredAny || this.enemies.some((e) => e.alive && Math.hypot(e.vx, e.vy) >= 18)) {
      this.restTimer = 0;
      this.phase = 'rest_settle';
    } else {
      this.finishTurnBeforeEnemy();
    }
  }

  private stepRestSettle(dt: number): void {
    this.restTimer += dt;
    const subDt = dt / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s++) {
      this.tickCooldowns(subDt);
      this.stepEnemiesPhysics(subDt, 0.09);
      this.resolveEnemyVsEnemy();
      this.flushPendingMinis();

      // Keep knocked enemies from overlapping resting player
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const d = dist(e.x, e.y, this.player.x, this.player.y);
        if (d < e.r + this.player.r && d > 1e-4) {
          const nx = (e.x - this.player.x) / d;
          const ny = (e.y - this.player.y) / d;
          e.x = this.player.x + nx * (e.r + this.player.r + 1);
          e.y = this.player.y + ny * (e.r + this.player.r + 1);
          e.vx *= -0.3;
          e.vy *= -0.3;
        }
      }
    }

    const moving = this.enemies.some((e) => e.alive && Math.hypot(e.vx, e.vy) >= SETTLE_SPEED);
    if (!moving || this.restTimer >= 0.9) {
      for (const e of this.enemies) {
        e.vx = 0;
        e.vy = 0;
      }
      this.finishTurnBeforeEnemy();
    }
  }

  private finishTurnBeforeEnemy(): void {
    this.enemies = this.enemies.filter((e) => e.alive && e.hp > 0);
    this.embers = this.embers.filter((em) => em.alive);
    if (this.turnChain > this.stats.bestChain) {
      this.stats.bestChain = this.turnChain;
    }

    if (this.enemies.length === 0) {
      this.handleStageClear();
      return;
    }

    // Prepare enemy turn actions
    this.enemyTurnTimer = 0;
    this.enemyTurnHurtDone = false;
    this.enemyActions = this.enemies.map((e) => ({
      enemyId: e.id,
      startX: e.x,
      startY: e.y,
      targetX: e.intent?.targetX ?? e.x,
      targetY: e.intent?.targetY ?? e.y,
      intent: e.intent ?? { type: 'stunned', targetX: e.x, targetY: e.y, dirX: 0, dirY: 0 },
      fired: false,
      hitChecked: false,
    }));
    this.phase = 'enemy_turn';
  }

  private stepEnemyTurn(dt: number): void {
    this.enemyTurnTimer += dt;
    const t = clamp(this.enemyTurnTimer / this.enemyTurnDuration, 0, 1);
    const ease = 1 - Math.pow(1 - t, 3);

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
        // Check ember mines stepped on
        for (const em of this.embers) {
          if (!em.alive) continue;
          if (dist(e.x, e.y, em.x, em.y) < e.r + em.r + 5) {
            em.alive = false;
            this.emit({ type: 'ember_pop', x: em.x, y: em.y });
            this.emitMod('EMBER_TRAIL', 'POP!', em.x, em.y);
            this.damageEnemy(e, 1, 'EMBER_TRAIL', 0, 0);
          }
        }
        if (e.alive && !act.hitChecked && dist(e.x, e.y, this.player.x, this.player.y) <= e.r + this.player.r + 8) {
          act.hitChecked = true;
          this.damagePlayer();
          // Knock-away separation so overlapping enemies never camp the player
          const n = normalize(e.x - this.player.x, e.y - this.player.y);
          e.x = clamp(this.player.x + n.x * (e.r + this.player.r + 14), ARENA.x + e.r + 4, ARENA.right - e.r - 4);
          e.y = clamp(this.player.y + n.y * (e.r + this.player.r + 14), ARENA.y + e.r + 4, ARENA.bottom - e.r - 4);
          act.targetX = e.x;
          act.targetY = e.y;
        }
      } else if (intent.type === 'charge' || intent.type === 'boss_charge') {
        e.x = lerp(act.startX, act.targetX, ease);
        e.y = lerp(act.startY, act.targetY, ease);
        if (!act.hitChecked && dist(e.x, e.y, this.player.x, this.player.y) <= e.r + this.player.r + 4) {
          act.hitChecked = true;
          this.damagePlayer();
          const n = normalize(e.x - this.player.x, e.y - this.player.y);
          e.x = clamp(this.player.x + n.x * (e.r + this.player.r + 14), ARENA.x + e.r + 4, ARENA.right - e.r - 4);
          e.y = clamp(this.player.y + n.y * (e.r + this.player.r + 14), ARENA.y + e.r + 4, ARENA.bottom - e.r - 4);
        }
      } else if (intent.type === 'laser' && !act.fired && t >= 0.45) {
        act.fired = true;
        const ray = this.castLaserRay(e.x, e.y, intent.dirX, intent.dirY, 640, e.id);
        const hitP = rayCircleIntersect(e.x, e.y, intent.dirX, intent.dirY, this.player.x, this.player.y, this.player.r, ray.dist);
        this.emit({
          type: 'beam',
          x1: e.x,
          y1: e.y,
          x2: hitP !== null ? e.x + intent.dirX * hitP : ray.endX,
          y2: hitP !== null ? e.y + intent.dirY * hitP : ray.endY,
          color: '#D95D39',
          width: 7,
          isEnemy: true,
        });
        if (hitP !== null) {
          this.damagePlayer();
        } else if (ray.blocker.kind === 'enemy' && ray.blocker.id !== null) {
          // Friendly fire!
          const victim = this.enemies.find((x) => x.id === ray.blocker.id && x.alive);
          if (victim) {
            this.damageEnemy(victim, 1, 'friendly_fire', 0, 0);
          }
        }
        if (e.kind === 'boss' && intent.summon) {
          const sx = clamp(e.x + (this.stageTurn % 2 === 0 ? -68 : 68), ARENA.x + 42, ARENA.right - 42);
          const sy = clamp(e.y + 52, ARENA.y + 60, ARENA.bottom - 180);
          this.pendingMinis.push({ x: sx, y: sy, vx: 0, vy: 0 });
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
          if (hitP !== null) hitAny = true;
        }
        if (hitAny) this.damagePlayer();
      }
    }

    this.flushPendingMinis();

    if (t >= 1) {
      // Gentle overtime pulse past 13 turns
      if (this.stageTurn >= 14 && this.livingEnemies().length > 0) {
        this.emit({ type: 'overtime', x: this.player.x, y: this.player.y });
        if (!this.cozy) this.damagePlayer();
      }

      if (this.enemies.some((e) => e.alive && e.kind === 'boss')) {
        this.bossPhaseTick++;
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

  private damagePlayer(): void {
    // Fairness cap: max 1 shield lost per enemy turn
    if (this.enemyTurnHurtDone) return;
    this.enemyTurnHurtDone = true;

    let guardBlocked = false;
    let cozySaved = false;

    if (this.tempShields > 0) {
      this.tempShields--;
      guardBlocked = true;
    } else {
      this.hp--;
      if (this.cozy && this.hp < 1) {
        this.hp = 1;
        cozySaved = true;
      }
      this.stats.damageTaken++;
    }

    this.player.hitFlash = 1;
    this.emit({ type: 'player_hurt', x: this.player.x, y: this.player.y, guardBlocked, cozySaved });
  }

  private handleStageClear(): void {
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
    return false;
  }
}
