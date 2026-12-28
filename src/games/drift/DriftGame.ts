import { sound } from '../../core/audio';
import { CanvasController } from '../../core/canvas';
import {
  ParticleSystem,
  ScreenShake,
  Hitstop,
  clamp,
  createRng,
  dist,
  easeOutBack,
  easeOutCubic,
  lerp,
  type Rng,
} from '../../core/juice';
import {
  PALETTE,
  drawArenaSurface,
  drawDiamond,
  drawHpDots,
  drawPolygon,
  drawRoundedRect,
  drawShadowCircle,
  drawStar,
  roundedRectPath,
} from '../../core/palette';
import {
  WORLD_H,
  WORLD_W,
  type GameCallbacks,
  type GameDebugState,
  type GamePrototype,
  type HudSnapshot,
  type LegendItem,
  type RunSummary,
  type UpgradeDef,
} from '../../core/types';
import {
  ARENA,
  ARENA_CX,
  ARENA_CY,
  ENEMY_STATS,
  SPAWN_WARN_TIME,
  TOTAL_ROOMS,
  generateDriftRoom,
  type BouncePillar,
  type CalmShrine,
  type EnemyKind,
  type RoomLayout,
  type SpawnEvent,
  type WindCurrent,
} from './rooms';
import { DRIFT_UPGRADES, DRIFT_UPGRADE_MAP } from './upgrades';

export type EnginePhase = 'playing' | 'upgrade' | 'won' | 'lost';

export interface PlayerState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hp: number;
  maxHp: number;
  invulnTimer: number;
  hitFlash: number;
  facingX: number;
  facingY: number;
  smoothDirX: number;
  smoothDirY: number;
  dashTimer: number;
  dashCooldown: number;
  dashDirX: number;
  dashDirY: number;
  fireTimer: number;
  comboCount: number;
  comboTimer: number;
  inShrine: boolean;
  hasMoved: boolean;
  squash: number;
}

export interface EnemyState {
  id: number;
  kind: EnemyKind;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  hp: number;
  maxHp: number;
  hitFlash: number;
  wobblePhase: number;
  shootTimer: number;
  telegraphTimer: number; // > 0 when telegraphing a shot/ring
  wakeCd: number;
  beamCd: number;
  orbCd: number;
  dashCd: number;
  // boss specific
  petalAngle: number;
  bossPhaseTimer: number;
  bossMiniTimer: number;
  bossTelegraphR: number;
  bossHalfPipDropped: boolean;
}

export interface SpawnWarning {
  kind: EnemyKind;
  x: number;
  y: number;
  timer: number;
  maxTimer: number;
}

export interface BoltState {
  id: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  maxLife: number;
  speed: number;
  damage: number;
  kind: 'bolt' | 'echo' | 'shard';
  boomerang: boolean;
  returning: boolean;
  returnTurned: boolean;
  bouncesLeft: number;
  hitIds: Set<number>;
  hitCrystalIds: Set<number>;
  trail: Array<{ x: number; y: number }>;
}

export interface EnemyOrbState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  life: number;
  color: string;
}

export interface ComboPipState {
  x: number;
  y: number;
  vx: number;
  vy: number;
  life: number;
  maxLife: number;
  bobPhase: number;
}

export interface PopCrystalState {
  id: number;
  x: number;
  y: number;
  r: number;
  hp: number;
  maxHp: number;
  hitFlash: number;
  pulsePhase: number;
  beamCd: number;
  wakeCd: number;
}

export interface WakeNode {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  r: number;
}

export interface PulseWaveState {
  x: number;
  y: number;
  r: number;
  maxR: number;
  life: number;
  maxLife: number;
  color: string;
  hitIds: Set<number>;
  hitCrystalIds: Set<number>;
}

export interface GravityAnchorState {
  x: number;
  y: number;
  life: number;
  maxLife: number;
  pullR: number;
  pulsePhase: number;
}

export interface TetherZapVisual {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  life: number;
  maxLife: number;
  seed: number;
}

export interface EngineEvent {
  type:
    | 'pop'
    | 'hit'
    | 'crystal'
    | 'hurt'
    | 'pip'
    | 'bounce'
    | 'dash'
    | 'pulse'
    | 'zap'
    | 'upgrade'
    | 'roomClear'
    | 'victory'
    | 'gameOver'
    | 'bossRing'
    | 'heal'
    | 'anchor';
  x: number;
  y: number;
  color?: string;
  value?: number;
  text?: string;
}

function segmentCircleDistSq(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number
): number {
  const abx = bx - ax;
  const aby = by - ay;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-6) {
    const dx = cx - ax;
    const dy = cy - ay;
    return dx * dx + dy * dy;
  }
  const t = clamp(((cx - ax) * abx + (cy - ay) * aby) / lenSq, 0, 1);
  const px = ax + abx * t;
  const py = ay + aby * t;
  const dx = cx - px;
  const dy = cy - py;
  return dx * dx + dy * dy;
}

function normalize(x: number, y: number): { x: number; y: number; len: number } {
  const len = Math.hypot(x, y);
  if (len < 1e-5) return { x: 0, y: 0, len: 0 };
  return { x: x / len, y: y / len, len };
}

export class DriftEngine {
  seed: number;
  rng: Rng;
  phase: EnginePhase = 'playing';
  roomIndex = 0;
  totalRooms = TOTAL_ROOMS;
  room!: RoomLayout;
  roomElapsed = 0;
  totalSeconds = 0;
  maxRoomSeconds = 0;
  defeatedCount = 0;
  roomsCleared = 0;
  bossSpawned = false;

  player!: PlayerState;
  enemies: EnemyState[] = [];
  spawnWarnings: SpawnWarning[] = [];
  pendingSpawns: SpawnEvent[] = [];
  bolts: BoltState[] = [];
  enemyOrbs: EnemyOrbState[] = [];
  pips: ComboPipState[] = [];
  crystals: PopCrystalState[] = [];
  pillars: BouncePillar[] = [];
  currents: WindCurrent[] = [];
  shrine!: CalmShrine;

  // Upgrade state & visuals
  upgrades = new Set<string>();
  upgradeOrder: string[] = [];
  offeredChoices: UpgradeDef[] = [];
  lastOfferSubtitle = '';
  wakeNodes: WakeNode[] = [];
  wakeEmitDist = 0;
  lastWakeX = 0;
  lastWakeY = 0;
  orbitAngle = 0;
  pulseTimer = 2.0;
  pulseWaves: PulseWaveState[] = [];
  tetherTimer = 0.4;
  tetherVisuals: TetherZapVisual[] = [];
  gravityTimer = 2.4;
  anchors: GravityAnchorState[] = [];
  sweepAngle = -Math.PI / 2;
  ghostHistory: Array<{ x: number; y: number }> = [];
  ghostX = ARENA_CX - 28;
  ghostY = ARENA_CY;

  // Input (-1..1)
  inputX = 0;
  inputY = 0;

  // Events for renderer / audio
  events: EngineEvent[] = [];

  private nextId = 1;
  private dashTrailTimer = 0;
  private ambientTime = 0;

  constructor(seed = 12345) {
    this.seed = seed >>> 0 || 12345;
    this.rng = createRng(this.seed);
    this.startNewRun(this.seed);
  }

  startNewRun(seed?: number): void {
    this.seed = (seed !== undefined ? seed : Math.floor(Math.random() * 999999) + 1) >>> 0 || 1;
    this.rng = createRng(this.seed);
    this.phase = 'playing';
    this.roomIndex = 0;
    this.totalSeconds = 0;
    this.maxRoomSeconds = 0;
    this.defeatedCount = 0;
    this.roomsCleared = 0;
    this.upgrades.clear();
    this.upgradeOrder = [];
    this.offeredChoices = [];
    this.lastOfferSubtitle = '';
    this.events = [];
    this.nextId = 1;
    this.player = {
      x: ARENA_CX,
      y: ARENA.y + ARENA.h * 0.7,
      vx: 0,
      vy: 0,
      r: 13,
      hp: 5,
      maxHp: 5,
      invulnTimer: 0,
      hitFlash: 0,
      facingX: 0,
      facingY: -1,
      smoothDirX: 0,
      smoothDirY: 0,
      dashTimer: 0,
      dashCooldown: 0,
      dashDirX: 0,
      dashDirY: -1,
      fireTimer: 0.35,
      comboCount: 0,
      comboTimer: 0,
      inShrine: false,
      hasMoved: false,
      squash: 1,
    };
    this.loadRoom(0);
  }

  loadRoom(index: number): void {
    this.roomIndex = clamp(index, 0, TOTAL_ROOMS - 1);
    const roomRng = createRng((this.seed ^ ((this.roomIndex + 1) * 0x9e3779b1)) >>> 0 || 1);
    this.room = generateDriftRoom(this.roomIndex, roomRng);
    this.roomElapsed = 0;
    this.bossSpawned = false;
    this.enemies = [];
    this.spawnWarnings = [];
    this.pendingSpawns = this.room.spawns.map((s) => ({ ...s }));
    this.bolts = [];
    this.enemyOrbs = [];
    this.pips = [];
    this.pillars = this.room.pillars.map((p) => ({ ...p }));
    this.currents = this.room.currents.map((c) => ({ ...c }));
    this.shrine = { ...this.room.shrine };
    this.crystals = this.room.crystals.map((c) => ({
      id: this.nextId++,
      x: c.x,
      y: c.y,
      r: 12,
      hp: 2,
      maxHp: 2,
      hitFlash: 0,
      pulsePhase: this.rng.range(0, Math.PI * 2),
      beamCd: 0,
      wakeCd: 0,
    }));

    this.player.x = this.room.playerStart.x;
    this.player.y = this.room.playerStart.y;
    this.player.vx = 0;
    this.player.vy = 0;
    this.player.invulnTimer = Math.max(this.player.invulnTimer, 0.85);
    this.player.fireTimer = 0.45;
    this.player.dashTimer = 0;
    this.player.dashCooldown = 0;
    this.player.comboCount = 0;
    this.player.comboTimer = 0;
    this.player.inShrine = false;

    this.wakeNodes = [];
    this.lastWakeX = this.player.x;
    this.lastWakeY = this.player.y;
    this.wakeEmitDist = 0;
    this.pulseWaves = [];
    this.pulseTimer = 2.0;
    this.tetherTimer = 0.35;
    this.tetherVisuals = [];
    this.anchors = [];
    this.gravityTimer = 2.4;
    this.ghostHistory = [];
    this.ghostX = this.player.x - 28;
    this.ghostY = this.player.y + 8;
    this.phase = 'playing';
  }

  hasUpgrade(id: string): boolean {
    return this.upgrades.has(id);
  }

  getActiveUpgrades(): UpgradeDef[] {
    const list: UpgradeDef[] = [];
    for (const id of this.upgradeOrder) {
      const def = DRIFT_UPGRADE_MAP.get(id);
      if (def) list.push(def);
    }
    return list;
  }

  setInput(x: number, y: number): void {
    const len = Math.hypot(x, y);
    if (len > 1) {
      this.inputX = x / len;
      this.inputY = y / len;
    } else if (Number.isFinite(x) && Number.isFinite(y)) {
      this.inputX = x;
      this.inputY = y;
    } else {
      this.inputX = 0;
      this.inputY = 0;
    }
  }

  applyUpgrade(id: string): void {
    if (!this.upgrades.has(id) && DRIFT_UPGRADE_MAP.has(id)) {
      this.upgrades.add(id);
      this.upgradeOrder.push(id);
      this.events.push({
        type: 'upgrade',
        x: this.player.x,
        y: this.player.y,
        color: DRIFT_UPGRADE_MAP.get(id)?.accent ?? PALETTE.player,
      });
    }
    if (this.phase === 'upgrade') {
      this.loadRoom(this.roomIndex + 1);
    }
  }

  drainEvents(): EngineEvent[] {
    if (this.events.length === 0) return [];
    const out = this.events;
    this.events = [];
    return out;
  }

  getAmbientTime(): number {
    return this.ambientTime;
  }

  getOrbitalPositions(): Array<{ x: number; y: number }> {
    const r = 46;
    return [
      {
        x: this.player.x + Math.cos(this.orbitAngle) * r,
        y: this.player.y + Math.sin(this.orbitAngle) * r,
      },
      {
        x: this.player.x + Math.cos(this.orbitAngle + Math.PI) * r,
        y: this.player.y + Math.sin(this.orbitAngle + Math.PI) * r,
      },
    ];
  }

  getBoss(): EnemyState | undefined {
    return this.enemies.find((e) => e.kind === 'boss');
  }

  getBossPetalPositions(boss: EnemyState): Array<{ x: number; y: number }> {
    const petals: Array<{ x: number; y: number }> = [];
    const orbitR = boss.r + 28;
    for (let i = 0; i < 4; i++) {
      const a = boss.petalAngle + (i * Math.PI) / 2;
      petals.push({
        x: boss.x + Math.cos(a) * orbitR,
        y: boss.y + Math.sin(a) * orbitR,
      });
    }
    return petals;
  }

  getHudSnapshot(): HudSnapshot {
    let remainingLabel = '';
    if (this.room.isBoss) {
      const boss = this.getBoss();
      if (boss) {
        remainingLabel = `Boss ${Math.max(0, Math.ceil(boss.hp))}/${boss.maxHp}`;
      } else {
        remainingLabel = 'Boss Incoming';
      }
    } else {
      const left = Math.max(0, Math.ceil(this.room.duration - this.roomElapsed));
      const foes = this.enemies.length + this.spawnWarnings.length;
      remainingLabel = `${left}s · ${foes}`;
    }

    let hintText = '';
    if (this.roomIndex === 0 && !this.player.hasMoved) {
      hintText = 'Drag anywhere to drift';
    } else if (this.room.isBoss) {
      hintText = 'Weave around petals & rings';
    } else if (this.player.inShrine) {
      hintText = 'Calm Shrine: faster fire';
    } else if (this.player.comboCount >= 3 && this.player.comboTimer > 0) {
      hintText = `Chime x${this.player.comboCount}`;
    } else if (this.crystals.length > 0 && this.roomIndex === 0) {
      hintText = 'Pop gold crystals for bursts';
    } else {
      hintText = this.room.name;
    }

    return {
      hp: this.player.hp,
      maxHp: this.player.maxHp,
      room: this.roomIndex + 1,
      totalRooms: this.totalRooms,
      remainingLabel,
      activeUpgrades: this.getActiveUpgrades(),
      hintText,
      seed: this.seed,
      isBossRoom: this.room.isBoss,
    };
  }

  getRunSummary(): RunSummary {
    return {
      won: this.phase === 'won',
      roomsCleared: this.roomsCleared,
      totalRooms: this.totalRooms,
      defeatedCount: this.defeatedCount,
      turnsOrSeconds: `${Math.round(this.totalSeconds)}s`,
      upgrades: this.getActiveUpgrades(),
      seed: this.seed,
    };
  }

  getDebugState(): GameDebugState {
    return {
      phase: this.phase,
      room: this.roomIndex + 1,
      hp: this.player.hp,
      enemies: this.enemies.length,
      upgrades: this.upgradeOrder.slice(),
      crystals: this.crystals.length,
      bolts: this.bolts.length,
      pips: this.pips.length,
      roomElapsed: Number(this.roomElapsed.toFixed(2)),
    };
  }

  step(dt: number): void {
    const safeDt = clamp(dt, 0, 0.05);
    this.ambientTime += safeDt;
    if (this.phase !== 'playing') return;

    this.roomElapsed += safeDt;
    this.totalSeconds += safeDt;
    if (this.roomElapsed > this.maxRoomSeconds) {
      this.maxRoomSeconds = this.roomElapsed;
    }

    this.updateSpawns(safeDt);
    this.updatePlayer(safeDt);
    this.updateUpgrades(safeDt);
    this.updateAutoFire(safeDt);
    this.updateBolts(safeDt);
    this.updateEnemies(safeDt);
    this.updateEnemyOrbs(safeDt);
    this.updateCrystals(safeDt);
    this.updatePips(safeDt);
    this.checkRoomOutcome();
  }

  private updateSpawns(dt: number): void {
    while (this.pendingSpawns.length > 0 && this.pendingSpawns[0].time <= this.roomElapsed) {
      const sp = this.pendingSpawns.shift()!;
      this.spawnWarnings.push({
        kind: sp.kind,
        x: sp.x,
        y: sp.y,
        timer: SPAWN_WARN_TIME,
        maxTimer: SPAWN_WARN_TIME,
      });
    }

    for (let i = this.spawnWarnings.length - 1; i >= 0; i--) {
      const w = this.spawnWarnings[i];
      w.timer -= dt;
      if (w.timer <= 0) {
        this.spawnEnemy(w.kind, w.x, w.y);
        this.spawnWarnings.splice(i, 1);
      }
    }
  }

  private spawnEnemy(kind: EnemyKind, x: number, y: number): void {
    const stats = ENEMY_STATS[kind];
    const e: EnemyState = {
      id: this.nextId++,
      kind,
      x,
      y,
      vx: 0,
      vy: 0,
      r: stats.r,
      hp: stats.hp,
      maxHp: stats.hp,
      hitFlash: 0,
      wobblePhase: this.rng.range(0, Math.PI * 2),
      shootTimer: kind === 'pulsar' ? this.rng.range(1.8, 3.0) : 99,
      telegraphTimer: 0,
      wakeCd: 0,
      beamCd: 0,
      orbCd: 0,
      dashCd: 0,
      petalAngle: 0,
      bossPhaseTimer: 4.0,
      bossMiniTimer: 8.5,
      bossTelegraphR: 0,
      bossHalfPipDropped: false,
    };
    if (kind === 'boss') {
      this.bossSpawned = true;
    }
    this.enemies.push(e);
  }

  private updatePlayer(dt: number): void {
    const p = this.player;
    p.invulnTimer = Math.max(0, p.invulnTimer - dt);
    p.hitFlash = Math.max(0, p.hitFlash - dt);
    p.dashCooldown = Math.max(0, p.dashCooldown - dt);
    p.squash = lerp(p.squash, 1, 1 - Math.exp(-12 * dt));

    if (p.comboTimer > 0) {
      p.comboTimer -= dt;
      if (p.comboTimer <= 0) {
        p.comboCount = 0;
      }
    }

    const inp = normalize(this.inputX, this.inputY);
    if (inp.len > 0.08) {
      p.hasMoved = true;
      p.facingX = inp.x;
      p.facingY = inp.y;
    }

    // Snap Dash detection: sharp turn burst!
    if (this.hasUpgrade('snap_dash') && p.dashTimer <= 0 && p.dashCooldown <= 0 && inp.len > 0.55) {
      const sLen = Math.hypot(p.smoothDirX, p.smoothDirY);
      if (sLen > 0.45) {
        const dot = (p.smoothDirX * inp.x + p.smoothDirY * inp.y) / sLen;
        if (dot < -0.25) {
          p.dashTimer = 0.2;
          p.dashCooldown = 1.35;
          p.dashDirX = inp.x;
          p.dashDirY = inp.y;
          p.squash = 1.28;
          this.dashTrailTimer = 0;
          this.events.push({ type: 'dash', x: p.x, y: p.y, color: PALETTE.gold });
        }
      }
    }

    // Smooth direction tracker for Snap Dash
    const trackRate = 1 - Math.exp(-6.5 * dt);
    if (inp.len > 0.2) {
      p.smoothDirX = lerp(p.smoothDirX, inp.x, trackRate);
      p.smoothDirY = lerp(p.smoothDirY, inp.y, trackRate);
    } else {
      p.smoothDirX = lerp(p.smoothDirX, 0, 1 - Math.exp(-3 * dt));
      p.smoothDirY = lerp(p.smoothDirY, 0, 1 - Math.exp(-3 * dt));
    }

    const moveSpeed = 164;
    if (p.dashTimer > 0) {
      p.dashTimer = Math.max(0, p.dashTimer - dt);
      const dashSpeed = 340;
      p.vx = p.dashDirX * dashSpeed;
      p.vy = p.dashDirY * dashSpeed;
      this.dashTrailTimer -= dt;
      if (this.dashTrailTimer <= 0) {
        this.dashTrailTimer = 0.045;
        this.events.push({ type: 'pulse', x: p.x, y: p.y, color: PALETTE.gold, value: 18 });
      }
      // Dash damages enemies & pops crystals straight through!
      for (const e of this.enemies) {
        if (e.dashCd <= 0 && dist(p.x, p.y, e.x, e.y) < p.r + e.r + 6) {
          e.dashCd = 0.35;
          this.damageEnemy(e, 1, p.dashDirX * 190, p.dashDirY * 190, PALETTE.gold);
        }
      }
      for (const c of this.crystals) {
        if (dist(p.x, p.y, c.x, c.y) < p.r + c.r + 6) {
          this.damageCrystal(c, 2);
        }
      }
    } else {
      const targetVx = inp.x * moveSpeed * Math.min(1, inp.len);
      const targetVy = inp.y * moveSpeed * Math.min(1, inp.len);
      const accel = 1 - Math.exp(-11 * dt);
      p.vx = lerp(p.vx, targetVx, accel);
      p.vy = lerp(p.vy, targetVy, accel);
    }

    // Wind currents gently nudge player
    for (const c of this.currents) {
      if (p.x >= c.x && p.x <= c.x + c.w && p.y >= c.y && p.y <= c.y + c.h) {
        p.vx += c.dx * c.strength * 2.2 * dt;
        p.vy += c.dy * c.strength * 2.2 * dt;
      }
    }

    p.x += p.vx * dt;
    p.y += p.vy * dt;

    // Wall clamp
    p.x = clamp(p.x, ARENA.x + p.r + 2, ARENA.x + ARENA.w - p.r - 2);
    p.y = clamp(p.y, ARENA.y + p.r + 2, ARENA.y + ARENA.h - p.r - 2);

    // Pillar push-out
    for (const pillar of this.pillars) {
      const dx = p.x - pillar.x;
      const dy = p.y - pillar.y;
      const d = Math.hypot(dx, dy);
      const minD = p.r + pillar.r;
      if (d < minD) {
        const nx = d > 1e-4 ? dx / d : 0;
        const ny = d > 1e-4 ? dy / d : -1;
        p.x = pillar.x + nx * minD;
        p.y = pillar.y + ny * minD;
      }
    }

    // Shrine check
    p.inShrine = dist(p.x, p.y, this.shrine.x, this.shrine.y) <= this.shrine.r;

    // Ghost history (always keep recent trail if mirror_ghost owned)
    this.ghostHistory.push({ x: p.x, y: p.y });
    const maxHistory = 34; // ~0.56s at 60Hz
    while (this.ghostHistory.length > maxHistory) {
      this.ghostHistory.shift();
    }
    if (this.ghostHistory.length >= 20) {
      this.ghostX = this.ghostHistory[0].x;
      this.ghostY = this.ghostHistory[0].y;
    } else {
      this.ghostX = p.x - p.facingX * 26;
      this.ghostY = p.y - p.facingY * 26;
    }
  }

  private updateUpgrades(dt: number): void {
    const p = this.player;

    // 1. Silk Wake ribbon trail
    if (this.hasUpgrade('wake')) {
      const moved = dist(p.x, p.y, this.lastWakeX, this.lastWakeY);
      this.wakeEmitDist += moved;
      if (this.wakeEmitDist >= 10) {
        this.wakeEmitDist = 0;
        this.wakeNodes.push({
          x: p.x,
          y: p.y,
          life: 0,
          maxLife: 1.55,
          r: 13,
        });
        if (this.wakeNodes.length > 26) {
          this.wakeNodes.shift();
        }
      }
      this.lastWakeX = p.x;
      this.lastWakeY = p.y;
    }
    for (let i = this.wakeNodes.length - 1; i >= 0; i--) {
      const n = this.wakeNodes[i];
      n.life += dt;
      if (n.life >= n.maxLife) {
        this.wakeNodes.splice(i, 1);
        continue;
      }
      const scale = 1 - n.life / n.maxLife;
      const rad = n.r * (0.55 + 0.45 * scale);
      for (const e of this.enemies) {
        if (e.wakeCd <= 0 && dist(n.x, n.y, e.x, e.y) < rad + e.r) {
          e.wakeCd = 0.42;
          const push = normalize(e.x - n.x, e.y - n.y);
          this.damageEnemy(e, 0.75, push.x * 55, push.y * 55, PALETTE.playerLight);
        }
      }
      for (const c of this.crystals) {
        if (c.wakeCd <= 0 && dist(n.x, n.y, c.x, c.y) < rad + c.r) {
          c.wakeCd = 0.45;
          this.damageCrystal(c, 1);
        }
      }
    }

    // 2. Orbitals
    if (this.hasUpgrade('orbitals')) {
      this.orbitAngle += 2.75 * dt;
      const orbs = this.getOrbitalPositions();
      const orbR = 9;
      for (const o of orbs) {
        for (const e of this.enemies) {
          if (e.orbCd <= 0 && dist(o.x, o.y, e.x, e.y) < orbR + e.r) {
            e.orbCd = 0.45;
            const dir = normalize(e.x - p.x, e.y - p.y);
            this.damageEnemy(e, 1, dir.x * 165, dir.y * 165, PALETTE.slate);
          }
        }
        for (const c of this.crystals) {
          if (dist(o.x, o.y, c.x, c.y) < orbR + c.r) {
            this.damageCrystal(c, 1);
          }
        }
        for (let i = this.enemyOrbs.length - 1; i >= 0; i--) {
          const eo = this.enemyOrbs[i];
          if (dist(o.x, o.y, eo.x, eo.y) < orbR + eo.r + 3) {
            this.events.push({ type: 'bounce', x: eo.x, y: eo.y, color: PALETTE.slate });
            this.enemyOrbs.splice(i, 1);
          }
        }
      }
    }

    // 3. Pulse Ring
    if (this.hasUpgrade('pulse_ring')) {
      this.pulseTimer -= dt;
      if (this.pulseTimer <= 0) {
        this.pulseTimer = 3.3;
        this.pulseWaves.push({
          x: p.x,
          y: p.y,
          r: 10,
          maxR: 132,
          life: 0,
          maxLife: 0.42,
          color: PALETTE.player,
          hitIds: new Set(),
          hitCrystalIds: new Set(),
        });
        this.events.push({ type: 'pulse', x: p.x, y: p.y, color: PALETTE.player });
      }
    }
    for (let i = this.pulseWaves.length - 1; i >= 0; i--) {
      const w = this.pulseWaves[i];
      w.life += dt;
      if (w.life >= w.maxLife) {
        this.pulseWaves.splice(i, 1);
        continue;
      }
      w.r = lerp(10, w.maxR, easeOutCubic(w.life / w.maxLife));
      for (const e of this.enemies) {
        if (!w.hitIds.has(e.id) && dist(w.x, w.y, e.x, e.y) <= w.r + e.r) {
          w.hitIds.add(e.id);
          const dir = normalize(e.x - w.x, e.y - w.y);
          this.damageEnemy(e, 1, dir.x * 175, dir.y * 175, PALETTE.playerLight);
        }
      }
      for (const c of this.crystals) {
        if (!w.hitCrystalIds.has(c.id) && dist(w.x, w.y, c.x, c.y) <= w.r + c.r) {
          w.hitCrystalIds.add(c.id);
          this.damageCrystal(c, 1);
        }
      }
      for (let j = this.enemyOrbs.length - 1; j >= 0; j--) {
        const eo = this.enemyOrbs[j];
        if (dist(w.x, w.y, eo.x, eo.y) <= w.r + eo.r) {
          this.enemyOrbs.splice(j, 1);
        }
      }
    }

    // 4. Tether Arc
    if (this.hasUpgrade('tether_arc')) {
      this.tetherTimer -= dt;
      if (this.tetherTimer <= 0) {
        const target = this.findNearestTarget(p.x, p.y, 128);
        if (target) {
          this.tetherTimer = 0.58;
          this.tetherVisuals.push({
            x1: p.x,
            y1: p.y,
            x2: target.x,
            y2: target.y,
            life: 0,
            maxLife: 0.2,
            seed: this.rng.int(1, 9999),
          });
          this.events.push({ type: 'zap', x: target.x, y: target.y, color: PALETTE.slate });
          if (target.enemy) {
            const dir = normalize(target.x - p.x, target.y - p.y);
            this.damageEnemy(target.enemy, 1, dir.x * 75, dir.y * 75, PALETTE.slate);
          } else if (target.crystal) {
            this.damageCrystal(target.crystal, 1);
          }
        } else {
          this.tetherTimer = 0.12;
        }
      }
    }
    for (let i = this.tetherVisuals.length - 1; i >= 0; i--) {
      this.tetherVisuals[i].life += dt;
      if (this.tetherVisuals[i].life >= this.tetherVisuals[i].maxLife) {
        this.tetherVisuals.splice(i, 1);
      }
    }

    // 5. Gravity Drop anchor orb
    if (this.hasUpgrade('gravity_drop')) {
      this.gravityTimer -= dt;
      if (this.gravityTimer <= 0) {
        this.gravityTimer = 4.6;
        const ax = clamp(p.x, ARENA.x + 36, ARENA.x + ARENA.w - 36);
        const ay = clamp(p.y, ARENA.y + 36, ARENA.y + ARENA.h - 36);
        this.anchors.push({
          x: ax,
          y: ay,
          life: 0,
          maxLife: 3.4,
          pullR: 132,
          pulsePhase: 0,
        });
        if (this.anchors.length > 2) this.anchors.shift();
        this.events.push({ type: 'anchor', x: ax, y: ay, color: PALETTE.plum });
      }
    }
    for (let i = this.anchors.length - 1; i >= 0; i--) {
      const a = this.anchors[i];
      a.life += dt;
      a.pulsePhase += dt * 4;
      if (a.life >= a.maxLife) {
        this.anchors.splice(i, 1);
        continue;
      }
      for (const e of this.enemies) {
        const d = dist(e.x, e.y, a.x, a.y);
        if (d > 10 && d < a.pullR) {
          const pullStrength = e.kind === 'boss' ? 40 : 120;
          const strength = (1 - d / a.pullR) * pullStrength;
          const dir = normalize(a.x - e.x, a.y - e.y);
          e.vx += dir.x * strength * dt * 3.5;
          e.vy += dir.y * strength * dt * 3.5;
        }
      }
    }

    // 6. Sweep Beam
    if (this.hasUpgrade('sweep_beam')) {
      this.sweepAngle += 1.55 * dt;
      const len = 118;
      const bx = p.x + Math.cos(this.sweepAngle) * len;
      const by = p.y + Math.sin(this.sweepAngle) * len;
      for (const e of this.enemies) {
        if (e.beamCd <= 0) {
          const dSq = segmentCircleDistSq(p.x, p.y, bx, by, e.x, e.y);
          const hitR = e.r + 5;
          if (dSq <= hitR * hitR) {
            e.beamCd = 0.45;
            const dir = normalize(e.x - p.x, e.y - p.y);
            this.damageEnemy(e, 1, dir.x * 65, dir.y * 65, PALETTE.gold);
          }
        }
      }
      for (const c of this.crystals) {
        if (c.beamCd <= 0) {
          const dSq = segmentCircleDistSq(p.x, p.y, bx, by, c.x, c.y);
          const hitR = c.r + 5;
          if (dSq <= hitR * hitR) {
            c.beamCd = 0.45;
            this.damageCrystal(c, 1);
          }
        }
      }
    }
  }

  private findNearestTarget(
    ox: number,
    oy: number,
    maxDist = Infinity
  ): { x: number; y: number; enemy?: EnemyState; crystal?: PopCrystalState } | null {
    let bestD = maxDist;
    let best: { x: number; y: number; enemy?: EnemyState; crystal?: PopCrystalState } | null = null;
    for (const e of this.enemies) {
      const d = dist(ox, oy, e.x, e.y);
      if (d < bestD) {
        bestD = d;
        best = { x: e.x, y: e.y, enemy: e };
      }
    }
    if (!best) {
      for (const c of this.crystals) {
        const d = dist(ox, oy, c.x, c.y);
        if (d < bestD) {
          bestD = d;
          best = { x: c.x, y: c.y, crystal: c };
        }
      }
    }
    return best;
  }

  private updateAutoFire(dt: number): void {
    const p = this.player;
    p.fireTimer -= dt;
    if (p.fireTimer > 0) return;

    const target = this.findNearestTarget(p.x, p.y, 440);
    if (!target) {
      p.fireTimer = 0.14;
      return;
    }

    // Gentle rhythmic cadence boosted by fresh combo chimes and Calm Shrine
    let interval = 0.62;
    if (p.comboTimer > 0 && p.comboCount > 0) {
      interval -= Math.min(0.26, p.comboCount * 0.025);
    }
    if (p.inShrine) {
      interval *= 0.74;
    }
    p.fireTimer = Math.max(0.24, interval);

    this.fireBolt(p.x, p.y, target.x, target.y, 'bolt');

    // Mirror Ghost synergy: repeats your auto-bolts WITH boomerang & ricochet!
    if (this.hasUpgrade('mirror_ghost')) {
      const echoTarget = this.findNearestTarget(this.ghostX, this.ghostY, 440) ?? target;
      this.fireBolt(this.ghostX, this.ghostY, echoTarget.x, echoTarget.y, 'echo');
    }
  }

  private fireBolt(
    ox: number,
    oy: number,
    tx: number,
    ty: number,
    kind: 'bolt' | 'echo'
  ): void {
    if (this.bolts.length >= 96) return;
    const dir = normalize(tx - ox, ty - oy);
    const dx = dir.len > 0 ? dir.x : 0;
    const dy = dir.len > 0 ? dir.y : -1;
    const speed = kind === 'echo' ? 290 : 310;
    const boomerang = this.hasUpgrade('boomerang');
    const ricochet = this.hasUpgrade('ricochet_seed');
    this.bolts.push({
      id: this.nextId++,
      x: ox + dx * 12,
      y: oy + dy * 12,
      vx: dx * speed,
      vy: dy * speed,
      r: kind === 'echo' ? 4.8 : 5.6,
      life: 0,
      maxLife: boomerang ? 3.2 : ricochet ? 2.6 : 1.7,
      speed,
      damage: 1,
      kind,
      boomerang,
      returning: false,
      returnTurned: false,
      bouncesLeft: ricochet ? 3 : 0,
      hitIds: new Set(),
      hitCrystalIds: new Set(),
      trail: [{ x: ox, y: oy }],
    });
  }

  private spawnDominoShards(ox: number, oy: number): void {
    const count = 5;
    const base = this.rng.range(0, Math.PI * 2);
    const ricochet = this.hasUpgrade('ricochet_seed');
    for (let i = 0; i < count; i++) {
      if (this.bolts.length >= 96) break;
      const a = base + (i * Math.PI * 2) / count;
      const speed = 220;
      this.bolts.push({
        id: this.nextId++,
        x: ox + Math.cos(a) * 6,
        y: oy + Math.sin(a) * 6,
        vx: Math.cos(a) * speed,
        vy: Math.sin(a) * speed,
        r: 4,
        life: 0,
        maxLife: 0.62,
        speed,
        damage: 1,
        kind: 'shard',
        boomerang: false,
        returning: false,
        returnTurned: false,
        bouncesLeft: ricochet ? 1 : 0,
        hitIds: new Set(),
        hitCrystalIds: new Set(),
        trail: [{ x: ox, y: oy }],
      });
    }
  }

  private updateBolts(dt: number): void {
    const p = this.player;
    for (let i = this.bolts.length - 1; i >= 0; i--) {
      const b = this.bolts[i];
      b.life += dt;
      if (b.life >= b.maxLife) {
        this.bolts.splice(i, 1);
        continue;
      }

      // Boomerang curve back!
      if (b.boomerang && !b.returning && b.life >= 0.44) {
        b.returning = true;
        if (!b.returnTurned) {
          b.returnTurned = true;
          b.hitIds.clear();
          b.hitCrystalIds.clear();
        }
      }
      if (b.boomerang && b.returning) {
        const toP = normalize(p.x - b.x, p.y - b.y);
        const turnRate = 1 - Math.exp(-8.5 * dt);
        b.vx = lerp(b.vx, toP.x * (b.speed * 1.08), turnRate);
        b.vy = lerp(b.vy, toP.y * (b.speed * 1.08), turnRate);
        if (b.life > 0.62 && toP.len < 19) {
          this.bolts.splice(i, 1);
          continue;
        }
      }

      b.x += b.vx * dt;
      b.y += b.vy * dt;

      b.trail.push({ x: b.x, y: b.y });
      if (b.trail.length > (b.kind === 'shard' ? 4 : 7)) {
        b.trail.shift();
      }

      // Pillar collisions
      let removed = false;
      for (const pillar of this.pillars) {
        const dx = b.x - pillar.x;
        const dy = b.y - pillar.y;
        const d = Math.hypot(dx, dy);
        const minD = b.r + pillar.r;
        if (d < minD) {
          const nx = d > 1e-4 ? dx / d : 0;
          const ny = d > 1e-4 ? dy / d : -1;
          b.x = pillar.x + nx * minD;
          b.y = pillar.y + ny * minD;
          if (b.bouncesLeft > 0 || b.boomerang) {
            const dot = b.vx * nx + b.vy * ny;
            b.vx -= 2 * dot * nx;
            b.vy -= 2 * dot * ny;
            if (b.bouncesLeft > 0) {
              b.bouncesLeft--;
              b.hitIds.clear();
              b.hitCrystalIds.clear();
            }
            this.events.push({ type: 'bounce', x: b.x, y: b.y, color: PALETTE.ochre });
          } else {
            this.events.push({ type: 'bounce', x: b.x, y: b.y, color: PALETTE.inkMuted });
            this.bolts.splice(i, 1);
            removed = true;
          }
          break;
        }
      }
      if (removed) continue;

      // Wall collisions
      const minX = ARENA.x + b.r;
      const maxX = ARENA.x + ARENA.w - b.r;
      const minY = ARENA.y + b.r;
      const maxY = ARENA.y + ARENA.h - b.r;
      let hitWall = false;
      if (b.x < minX) {
        b.x = minX;
        b.vx = Math.abs(b.vx);
        hitWall = true;
      } else if (b.x > maxX) {
        b.x = maxX;
        b.vx = -Math.abs(b.vx);
        hitWall = true;
      }
      if (b.y < minY) {
        b.y = minY;
        b.vy = Math.abs(b.vy);
        hitWall = true;
      } else if (b.y > maxY) {
        b.y = maxY;
        b.vy = -Math.abs(b.vy);
        hitWall = true;
      }

      if (hitWall) {
        if (b.bouncesLeft > 0) {
          b.bouncesLeft--;
          b.hitIds.clear();
          b.hitCrystalIds.clear();
          this.events.push({ type: 'bounce', x: b.x, y: b.y, color: PALETTE.ochre });
        } else if (b.boomerang) {
          b.returning = true;
          if (!b.returnTurned) {
            b.returnTurned = true;
            b.hitIds.clear();
            b.hitCrystalIds.clear();
          }
        } else {
          this.bolts.splice(i, 1);
          continue;
        }
      }

      // Enemy collisions
      let consumed = false;
      for (const e of this.enemies) {
        if (b.hitIds.has(e.id)) continue;
        if (dist(b.x, b.y, e.x, e.y) < b.r + e.r) {
          b.hitIds.add(e.id);
          const dir = normalize(b.vx, b.vy);
          this.damageEnemy(
            e,
            b.damage,
            dir.x * 75,
            dir.y * 75,
            b.kind === 'echo' ? PALETTE.plum : b.kind === 'shard' ? PALETTE.coral : PALETTE.playerLight
          );
          if (!b.boomerang && b.bouncesLeft <= 0) {
            consumed = true;
            break;
          }
          if (!b.boomerang && b.bouncesLeft > 0) {
            // Slight playful deflect on ricochet pierce!
            const norm = normalize(b.x - e.x, b.y - e.y);
            if (norm.len > 0) {
              const dot = b.vx * norm.x + b.vy * norm.y;
              if (dot < 0) {
                b.vx -= 2 * dot * norm.x;
                b.vy -= 2 * dot * norm.y;
              }
            }
            b.bouncesLeft--;
            this.events.push({ type: 'bounce', x: b.x, y: b.y, color: PALETTE.ochre });
          }
        }
      }
      if (consumed) {
        this.bolts.splice(i, 1);
        continue;
      }

      // Crystal collisions
      for (const c of this.crystals) {
        if (b.hitCrystalIds.has(c.id)) continue;
        if (dist(b.x, b.y, c.x, c.y) < b.r + c.r) {
          b.hitCrystalIds.add(c.id);
          this.damageCrystal(c, 1);
          if (!b.boomerang && b.bouncesLeft <= 0) {
            consumed = true;
            break;
          }
        }
      }
      if (consumed) {
        this.bolts.splice(i, 1);
      }
    }
  }

  private damageEnemy(
    e: EnemyState,
    amount: number,
    kbX: number,
    kbY: number,
    color: string
  ): void {
    if (e.hp <= 0) return;
    e.hp -= amount;
    e.hitFlash = 0.14;
    const kbScale = e.kind === 'boss' ? 0.18 : e.kind === 'pacer' ? 0.45 : 1;
    e.vx += kbX * kbScale;
    e.vy += kbY * kbScale;

    if (e.kind === 'boss' && !e.bossHalfPipDropped && e.hp <= e.maxHp * 0.5 && e.hp > 0) {
      e.bossHalfPipDropped = true;
      for (let i = 0; i < 4; i++) {
        this.spawnPip(e.x, e.y);
      }
      this.events.push({ type: 'pulse', x: e.x, y: e.y, color: PALETTE.gold });
    }

    if (e.hp <= 0) {
      this.defeatedCount++;
      const stats = ENEMY_STATS[e.kind];
      for (let i = 0; i < stats.pips; i++) {
        this.spawnPip(e.x, e.y);
      }
      this.events.push({
        type: 'pop',
        x: e.x,
        y: e.y,
        color: this.enemyColor(e.kind),
        value: e.kind === 'boss' ? 3 : 1,
      });
      if (this.hasUpgrade('domino_pop')) {
        this.spawnDominoShards(e.x, e.y);
      }
    } else {
      this.events.push({ type: 'hit', x: e.x, y: e.y, color });
    }
  }

  private damageCrystal(c: PopCrystalState, amount: number): void {
    if (c.hp <= 0) return;
    c.hp -= amount;
    c.hitFlash = 0.15;
    if (c.hp <= 0) {
      this.explodeCrystal(c);
    } else {
      this.events.push({ type: 'hit', x: c.x, y: c.y, color: PALETTE.gold });
    }
  }

  private explodeCrystal(c: PopCrystalState): void {
    this.events.push({ type: 'crystal', x: c.x, y: c.y, color: PALETTE.gold });
    this.pulseWaves.push({
      x: c.x,
      y: c.y,
      r: 8,
      maxR: 92,
      life: 0,
      maxLife: 0.34,
      color: PALETTE.gold,
      hitIds: new Set(),
      hitCrystalIds: new Set([c.id]),
    });
    // Bonus combo pips!
    this.spawnPip(c.x, c.y);
    this.spawnPip(c.x, c.y);

    // Direct splash damage to nearby enemies
    for (const e of this.enemies) {
      const d = dist(c.x, c.y, e.x, e.y);
      if (d <= 92 + e.r) {
        const dir = normalize(e.x - c.x, e.y - c.y);
        this.damageEnemy(e, 2, dir.x * 160, dir.y * 160, PALETTE.gold);
      }
    }
    // Domino shards on crystal pop too!
    if (this.hasUpgrade('domino_pop')) {
      this.spawnDominoShards(c.x, c.y);
    }
  }

  private spawnPip(x: number, y: number): void {
    if (this.pips.length >= 28) return;
    const a = this.rng.range(0, Math.PI * 2);
    const spd = this.rng.range(45, 95);
    this.pips.push({
      x,
      y,
      vx: Math.cos(a) * spd,
      vy: Math.sin(a) * spd,
      life: 0,
      maxLife: 8.5,
      bobPhase: this.rng.range(0, Math.PI * 2),
    });
  }

  private enemyColor(kind: EnemyKind): string {
    switch (kind) {
      case 'drifter':
        return PALETTE.coral;
      case 'pacer':
        return PALETTE.slate;
      case 'swarmlet':
        return PALETTE.ochre;
      case 'pulsar':
        return PALETTE.plum;
      case 'boss':
        return PALETTE.coral;
    }
  }

  private updateEnemies(dt: number): void {
    const p = this.player;

    // Remove dead enemies
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      if (this.enemies[i].hp <= 0) {
        this.enemies.splice(i, 1);
      }
    }

    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      e.hitFlash = Math.max(0, e.hitFlash - dt);
      e.wakeCd = Math.max(0, e.wakeCd - dt);
      e.beamCd = Math.max(0, e.beamCd - dt);
      e.orbCd = Math.max(0, e.orbCd - dt);
      e.dashCd = Math.max(0, e.dashCd - dt);
      e.wobblePhase += dt * (e.kind === 'swarmlet' ? 6 : 3.2);

      const stats = ENEMY_STATS[e.kind];

      if (e.kind === 'boss') {
        this.updateBoss(e, dt);
      } else {
        const toP = normalize(p.x - e.x, p.y - e.y);
        let speedMult = 1;

        if (e.kind === 'pulsar') {
          if (e.telegraphTimer > 0) {
            e.telegraphTimer -= dt;
            speedMult = 0.15;
            if (e.telegraphTimer <= 0) {
              // Fire slow telegraphed orb
              const orbDir = normalize(p.x - e.x, p.y - e.y);
              this.enemyOrbs.push({
                x: e.x + orbDir.x * (e.r + 4),
                y: e.y + orbDir.y * (e.r + 4),
                vx: orbDir.x * 86,
                vy: orbDir.y * 86,
                r: 6.5,
                life: 5.0,
                color: PALETTE.plum,
              });
              e.shootTimer = this.rng.range(3.2, 4.4);
            }
          } else {
            e.shootTimer -= dt;
            if (e.shootTimer <= 0 && toP.len < 340) {
              e.telegraphTimer = 0.78;
            }
          }
          // Pulsar prefers mid-range
          if (toP.len < 135) speedMult = -0.3;
        }

        const targetVx = toP.x * stats.speed * speedMult;
        const targetVy = toP.y * stats.speed * speedMult;
        const steer = 1 - Math.exp(-3.4 * dt);
        e.vx = lerp(e.vx, targetVx, steer);
        e.vy = lerp(e.vy, targetVy, steer);
      }

      // Soft separation between enemies
      for (let j = i + 1; j < this.enemies.length; j++) {
        const o = this.enemies[j];
        const dx = o.x - e.x;
        const dy = o.y - e.y;
        const d = Math.hypot(dx, dy);
        const minD = e.r + o.r + 4;
        if (d < minD && d > 1e-4) {
          const push = (minD - d) * 1.4 * dt;
          const nx = dx / d;
          const ny = dy / d;
          if (e.kind !== 'boss') {
            e.x -= nx * push;
            e.y -= ny * push;
          }
          if (o.kind !== 'boss') {
            o.x += nx * push;
            o.y += ny * push;
          }
        }
      }

      // Wind currents gently nudge non-boss enemies
      if (e.kind !== 'boss') {
        for (const c of this.currents) {
          if (e.x >= c.x && e.x <= c.x + c.w && e.y >= c.y && e.y <= c.y + c.h) {
            e.vx += c.dx * c.strength * 1.4 * dt;
            e.vy += c.dy * c.strength * 1.4 * dt;
          }
        }
      }

      e.x += e.vx * dt;
      e.y += e.vy * dt;

      // Arena bounds
      e.x = clamp(e.x, ARENA.x + e.r + 2, ARENA.x + ARENA.w - e.r - 2);
      e.y = clamp(e.y, ARENA.y + e.r + 2, ARENA.y + ARENA.h - e.r - 2);

      // Pillar push-out
      for (const pillar of this.pillars) {
        const dx = e.x - pillar.x;
        const dy = e.y - pillar.y;
        const d = Math.hypot(dx, dy);
        const minD = e.r + pillar.r;
        if (d < minD) {
          const nx = d > 1e-4 ? dx / d : 0;
          const ny = d > 1e-4 ? dy / d : -1;
          e.x = pillar.x + nx * minD;
          e.y = pillar.y + ny * minD;
        }
      }

      // Contact damage to player
      if (dist(p.x, p.y, e.x, e.y) < p.r + e.r - 2) {
        this.hurtPlayer(e.x, e.y);
      }

      // Boss spinning petal orbs hurt on contact too
      if (e.kind === 'boss') {
        const petals = this.getBossPetalPositions(e);
        for (const pet of petals) {
          if (dist(p.x, p.y, pet.x, pet.y) < p.r + 7) {
            this.hurtPlayer(pet.x, pet.y);
          }
        }
      }
    }
  }

  private updateBoss(boss: EnemyState, dt: number): void {
    boss.petalAngle += 0.92 * dt;

    // Gentle floating patrol in upper-mid arena
    const targetX = ARENA_CX + Math.sin(this.roomElapsed * 0.55) * 68;
    const targetY = ARENA.y + 158 + Math.sin(this.roomElapsed * 0.9) * 32;
    const steer = 1 - Math.exp(-2.2 * dt);
    boss.vx = lerp(boss.vx, (targetX - boss.x) * 1.4, steer);
    boss.vy = lerp(boss.vy, (targetY - boss.y) * 1.4, steer);

    // Periodic calm radial warning ring -> 8 slow radial orbs
    if (boss.telegraphTimer > 0) {
      boss.telegraphTimer -= dt;
      boss.bossTelegraphR = lerp(boss.bossTelegraphR, 118, 1 - Math.exp(-3 * dt));
      if (boss.telegraphTimer <= 0) {
        const count = 8;
        const offset = boss.petalAngle;
        for (let i = 0; i < count; i++) {
          const a = offset + (i * Math.PI * 2) / count;
          this.enemyOrbs.push({
            x: boss.x + Math.cos(a) * (boss.r + 6),
            y: boss.y + Math.sin(a) * (boss.r + 6),
            vx: Math.cos(a) * 74,
            vy: Math.sin(a) * 74,
            r: 6.5,
            life: 6.0,
            color: PALETTE.coral,
          });
        }
        this.events.push({ type: 'bossRing', x: boss.x, y: boss.y, color: PALETTE.coral });
        boss.bossPhaseTimer = 4.6;
        boss.bossTelegraphR = 0;
      }
    } else {
      boss.bossPhaseTimer -= dt;
      if (boss.bossPhaseTimer <= 0) {
        boss.telegraphTimer = 1.1;
        boss.bossTelegraphR = boss.r + 6;
      }
    }

    // Calm mini-spawns
    boss.bossMiniTimer -= dt;
    if (boss.bossMiniTimer <= 0) {
      boss.bossMiniTimer = 9.5;
      if (this.enemies.length < 5 && this.spawnWarnings.length < 2) {
        const side = this.rng.chance(0.5) ? -1 : 1;
        this.spawnWarnings.push({
          kind: 'swarmlet',
          x: clamp(ARENA_CX + side * 110, ARENA.x + 32, ARENA.x + ARENA.w - 32),
          y: ARENA.y + 84,
          timer: SPAWN_WARN_TIME,
          maxTimer: SPAWN_WARN_TIME,
        });
        this.spawnWarnings.push({
          kind: 'drifter',
          x: clamp(ARENA_CX - side * 110, ARENA.x + 32, ARENA.x + ARENA.w - 32),
          y: ARENA.y + 92,
          timer: SPAWN_WARN_TIME,
          maxTimer: SPAWN_WARN_TIME,
        });
      }
    }
  }

  private hurtPlayer(srcX: number, srcY: number): void {
    const p = this.player;
    if (p.invulnTimer > 0 || p.dashTimer > 0 || this.phase !== 'playing') return;
    p.hp = Math.max(0, p.hp - 1);
    p.invulnTimer = 1.1;
    p.hitFlash = 0.25;
    p.comboCount = 0;
    p.comboTimer = 0;
    p.squash = 0.78;
    const push = normalize(p.x - srcX, p.y - srcY);
    p.vx += push.x * 160;
    p.vy += push.y * 160;

    // Gentle clearing knockback ring so you never get corner-chained
    for (const e of this.enemies) {
      const d = dist(p.x, p.y, e.x, e.y);
      if (d < 105) {
        const dir = normalize(e.x - p.x, e.y - p.y);
        const kb = e.kind === 'boss' ? 40 : 210;
        e.vx = dir.x * kb;
        e.vy = dir.y * kb;
      }
    }
    for (let i = this.enemyOrbs.length - 1; i >= 0; i--) {
      if (dist(p.x, p.y, this.enemyOrbs[i].x, this.enemyOrbs[i].y) < 105) {
        this.enemyOrbs.splice(i, 1);
      }
    }

    this.events.push({ type: 'hurt', x: p.x, y: p.y, color: PALETTE.coral });

    if (p.hp <= 0) {
      this.phase = 'lost';
      this.events.push({ type: 'gameOver', x: p.x, y: p.y });
    }
  }

  private updateEnemyOrbs(dt: number): void {
    const p = this.player;
    for (let i = this.enemyOrbs.length - 1; i >= 0; i--) {
      const o = this.enemyOrbs[i];
      o.life -= dt;
      if (o.life <= 0) {
        this.enemyOrbs.splice(i, 1);
        continue;
      }
      o.x += o.vx * dt;
      o.y += o.vy * dt;

      if (
        o.x < ARENA.x - 10 ||
        o.x > ARENA.x + ARENA.w + 10 ||
        o.y < ARENA.y - 10 ||
        o.y > ARENA.y + ARENA.h + 10
      ) {
        this.enemyOrbs.splice(i, 1);
        continue;
      }

      let blocked = false;
      for (const pillar of this.pillars) {
        if (dist(o.x, o.y, pillar.x, pillar.y) < o.r + pillar.r) {
          this.events.push({ type: 'bounce', x: o.x, y: o.y, color: o.color });
          blocked = true;
          break;
        }
      }
      if (blocked) {
        this.enemyOrbs.splice(i, 1);
        continue;
      }

      if (dist(o.x, o.y, p.x, p.y) < p.r + o.r - 2) {
        this.hurtPlayer(o.x, o.y);
        this.enemyOrbs.splice(i, 1);
      }
    }
  }

  private updateCrystals(dt: number): void {
    for (let i = this.crystals.length - 1; i >= 0; i--) {
      const c = this.crystals[i];
      if (c.hp <= 0) {
        this.crystals.splice(i, 1);
        continue;
      }
      c.hitFlash = Math.max(0, c.hitFlash - dt);
      c.beamCd = Math.max(0, c.beamCd - dt);
      c.wakeCd = Math.max(0, c.wakeCd - dt);
      c.pulsePhase += dt * 2.5;
    }
  }

  private updatePips(dt: number): void {
    const p = this.player;
    const pullRadius = this.hasUpgrade('magnet_pull') ? 215 : 64;
    const pullSpeed = this.hasUpgrade('magnet_pull') ? 320 : 210;

    for (let i = this.pips.length - 1; i >= 0; i--) {
      const pip = this.pips[i];
      pip.life += dt;
      pip.bobPhase += dt * 5;
      if (pip.life >= pip.maxLife) {
        this.pips.splice(i, 1);
        continue;
      }

      const d = dist(pip.x, pip.y, p.x, p.y);
      if (d < pullRadius) {
        const dir = normalize(p.x - pip.x, p.y - pip.y);
        const factor = 1 - d / pullRadius;
        pip.vx = lerp(pip.vx, dir.x * pullSpeed * (0.65 + factor * 0.7), 1 - Math.exp(-10 * dt));
        pip.vy = lerp(pip.vy, dir.y * pullSpeed * (0.65 + factor * 0.7), 1 - Math.exp(-10 * dt));
      } else {
        pip.vx *= Math.pow(0.9, dt * 60);
        pip.vy *= Math.pow(0.9, dt * 60);
      }

      pip.x = clamp(pip.x + pip.vx * dt, ARENA.x + 12, ARENA.x + ARENA.w - 12);
      pip.y = clamp(pip.y + pip.vy * dt, ARENA.y + 12, ARENA.y + ARENA.h - 12);

      if (d < p.r + 11) {
        p.comboCount = Math.min(12, p.comboCount + 1);
        p.comboTimer = 3.2;
        this.events.push({
          type: 'pip',
          x: pip.x,
          y: pip.y,
          value: p.comboCount - 1,
          color: PALETTE.gold,
        });
        this.pips.splice(i, 1);
      }
    }
  }

  private checkRoomOutcome(): void {
    if (this.phase !== 'playing') return;

    if (this.room.isBoss) {
      const bossAlive =
        this.enemies.some((e) => e.kind === 'boss') ||
        this.spawnWarnings.some((w) => w.kind === 'boss');
      if (this.bossSpawned && !bossAlive) {
        this.roomsCleared = this.totalRooms;
        this.enemies = [];
        this.spawnWarnings = [];
        this.enemyOrbs = [];
        this.phase = 'won';
        this.events.push({ type: 'victory', x: this.player.x, y: this.player.y });
      }
      return;
    }

    // Normal rooms: clear early if all planned waves spawned & cleared, OR survive duration!
    const allSpawned = this.pendingSpawns.length === 0 && this.spawnWarnings.length === 0;
    const clearedEarly = allSpawned && this.enemies.length === 0;
    const survived = this.roomElapsed >= this.room.duration;

    if (clearedEarly || survived) {
      this.roomsCleared = this.roomIndex + 1;
      // Dissolve remaining enemies warmly
      for (const e of this.enemies) {
        this.events.push({ type: 'pop', x: e.x, y: e.y, color: this.enemyColor(e.kind), value: 0 });
      }
      this.enemies = [];
      this.spawnWarnings = [];
      this.enemyOrbs = [];
      this.events.push({ type: 'roomClear', x: ARENA_CX, y: ARENA_CY });

      // Heal +1 Heart after Room 2 and Room 4!
      let subtitle = `Room ${this.roomIndex + 1} Clear`;
      if ((this.roomIndex === 1 || this.roomIndex === 3) && this.player.hp < this.player.maxHp) {
        this.player.hp = Math.min(this.player.maxHp, this.player.hp + 1);
        subtitle += ' · +1 Heart';
        this.events.push({
          type: 'heal',
          x: this.player.x,
          y: this.player.y - 20,
          text: '+1 Heart',
          color: PALETTE.coral,
        });
      }

      const pool = DRIFT_UPGRADES.filter((u) => !this.upgrades.has(u.id));
      this.offeredChoices = this.rng.shuffle(pool).slice(0, 3);
      this.lastOfferSubtitle = subtitle;
      this.phase = 'upgrade';
    }
  }
}

export class DriftGame implements GamePrototype {
  readonly id = 'drift' as const;
  readonly name = 'DRIFT';
  readonly subtitle = 'One-Thumb Drift';
  readonly controlSummary = 'Drag anywhere to steer smoothly. Auto-bolt fires for you.';
  readonly chillFactor = 'Calm wave glide · 1s spawn rings';
  readonly legend: LegendItem[] = [
    { shape: 'player', color: PALETTE.player, label: 'You', desc: 'Auto-bolts nearest foe' },
    { shape: 'circle', color: PALETTE.coral, label: 'Drifter', desc: 'Steady glide toward you' },
    { shape: 'square', color: PALETTE.slate, label: 'Pacer', desc: 'Sturdy slow block' },
    { shape: 'triangle', color: PALETTE.ochre, label: 'Swarmlet', desc: 'Light trio glider' },
    { shape: 'diamond', color: PALETTE.plum, label: 'Pulsar', desc: 'Fires slow telegraphed orb' },
    { shape: 'octagon', color: PALETTE.coral, label: 'Boss', desc: 'Spinning petals & wave rings' },
    { shape: 'star', color: PALETTE.gold, label: 'Crystal', desc: 'Chain-bursts when popped' },
  ];

  private canvasCtrl: CanvasController | null = null;
  private callbacks: GameCallbacks | null = null;
  private engine = new DriftEngine();
  private particles = new ParticleSystem();
  private shake = new ScreenShake();
  private hitstop = new Hitstop();

  private rafId: number | null = null;
  private lastTime = 0;
  private paused = false;
  private hudTimer = 0;
  private offeredSent = false;
  private runEndSent = false;

  // Floating joystick state
  private pointerId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private joyKnobX = 0;
  private joyKnobY = 0;
  private joyActive = false;

  // Keyboard support
  private keys = new Set<string>();

  private onPointerDownBound = (e: PointerEvent) => this.handlePointerDown(e);
  private onPointerMoveBound = (e: PointerEvent) => this.handlePointerMove(e);
  private onPointerUpBound = (e: PointerEvent) => this.handlePointerUp(e);
  private onKeyDownBound = (e: KeyboardEvent) => this.handleKeyDown(e);
  private onKeyUpBound = (e: KeyboardEvent) => this.handleKeyUp(e);

  mount(canvas: HTMLCanvasElement, callbacks: GameCallbacks): void {
    this.unmount();
    this.callbacks = callbacks;
    this.canvasCtrl = new CanvasController(canvas);
    canvas.style.touchAction = 'none';

    canvas.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerUpBound);
    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);

    this.startNewRun();
    this.lastTime = performance.now();
    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }

  unmount(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.canvasCtrl) {
      const c = this.canvasCtrl.canvas;
      c.removeEventListener('pointerdown', this.onPointerDownBound);
      this.canvasCtrl.destroy();
      this.canvasCtrl = null;
    }
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('pointercancel', this.onPointerUpBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    this.keys.clear();
    this.pointerId = null;
    this.joyActive = false;
    this.callbacks = null;
  }

  startNewRun(seed?: number): void {
    this.engine.startNewRun(seed);
    this.particles.clear();
    this.hitstop.reset();
    this.offeredSent = false;
    this.runEndSent = false;
    this.hudTimer = 0;
    this.paused = false;
    this.emitHud();
  }

  applyUpgrade(id: string): void {
    sound.unlock();
    this.engine.applyUpgrade(id);
    this.offeredSent = false;
    this.particles.ring(
      this.engine.player.x,
      this.engine.player.y,
      10,
      78,
      DRIFT_UPGRADE_MAP.get(id)?.accent ?? PALETTE.player,
      0.42,
      4
    );
    sound.playUpgrade();
    this.emitHud();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.joyActive = false;
      this.pointerId = null;
      this.engine.setInput(0, 0);
    }
  }

  getDebugState(): GameDebugState {
    return this.engine.getDebugState();
  }

  private handlePointerDown(e: PointerEvent): void {
    if (!this.canvasCtrl) return;
    sound.unlock();
    if (this.pointerId !== null) return;
    this.pointerId = e.pointerId;
    const pt = this.canvasCtrl.toWorld(e.clientX, e.clientY);
    this.joyOriginX = pt.x;
    this.joyOriginY = pt.y;
    this.joyKnobX = pt.x;
    this.joyKnobY = pt.y;
    this.joyActive = true;
    try {
      this.canvasCtrl.canvas.setPointerCapture(e.pointerId);
    } catch {
      // ignore if capture unsupported
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.canvasCtrl || !this.joyActive || e.pointerId !== this.pointerId) return;
    const pt = this.canvasCtrl.toWorld(e.clientX, e.clientY);
    const dx = pt.x - this.joyOriginX;
    const dy = pt.y - this.joyOriginY;
    const maxR = 46;
    const d = Math.hypot(dx, dy);
    if (d > maxR) {
      this.joyKnobX = this.joyOriginX + (dx / d) * maxR;
      this.joyKnobY = this.joyOriginY + (dy / d) * maxR;
      // Gently follow thumb if dragged far for silky comfort
      const dragExcess = d - maxR;
      this.joyOriginX += (dx / d) * dragExcess * 0.35;
      this.joyOriginY += (dy / d) * dragExcess * 0.35;
    } else {
      this.joyKnobX = pt.x;
      this.joyKnobY = pt.y;
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (e.pointerId !== this.pointerId) return;
    this.pointerId = null;
    this.joyActive = false;
    this.syncInput();
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const k = e.key.toLowerCase();
    if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
      sound.unlock();
      this.keys.add(k);
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.key.toLowerCase());
  }

  private syncInput(): void {
    if (this.joyActive) {
      const dx = this.joyKnobX - this.joyOriginX;
      const dy = this.joyKnobY - this.joyOriginY;
      const maxR = 44;
      const d = Math.hypot(dx, dy);
      if (d < 5) {
        this.engine.setInput(0, 0);
      } else {
        this.engine.setInput(dx / maxR, dy / maxR);
      }
      return;
    }

    let kx = 0;
    let ky = 0;
    if (this.keys.has('a') || this.keys.has('arrowleft')) kx -= 1;
    if (this.keys.has('d') || this.keys.has('arrowright')) kx += 1;
    if (this.keys.has('w') || this.keys.has('arrowup')) ky -= 1;
    if (this.keys.has('s') || this.keys.has('arrowdown')) ky += 1;
    this.engine.setInput(kx, ky);
  }

  private loop(now: number): void {
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = clamp(rawDt, 0.001, 0.05);

    if (!this.paused) {
      this.syncInput();
      if (!this.hitstop.consume(dt)) {
        this.engine.step(dt);
      }
      this.processEngineEvents();
      this.particles.update(dt);
      this.shake.update(dt);

      this.hudTimer -= dt;
      if (this.hudTimer <= 0) {
        this.hudTimer = 0.08;
        this.emitHud();
      }

      if (this.engine.phase === 'upgrade' && !this.offeredSent) {
        this.offeredSent = true;
        this.emitHud();
        this.callbacks?.onOfferUpgrades(
          this.engine.offeredChoices,
          this.engine.lastOfferSubtitle
        );
      } else if (
        (this.engine.phase === 'won' || this.engine.phase === 'lost') &&
        !this.runEndSent
      ) {
        this.runEndSent = true;
        this.emitHud();
        this.callbacks?.onRunEnd(this.engine.getRunSummary());
      }
    }

    this.render();
    this.rafId = requestAnimationFrame((t) => this.loop(t));
  }

  private emitHud(): void {
    this.callbacks?.onHudChange(this.engine.getHudSnapshot());
  }

  private processEngineEvents(): void {
    const events = this.engine.drainEvents();
    for (const ev of events) {
      switch (ev.type) {
        case 'pop':
          this.particles.burst(ev.x, ev.y, ev.color ?? PALETTE.coral, 11, 145, 4, 0.42);
          this.particles.ring(ev.x, ev.y, 6, 26, ev.color ?? PALETTE.coral, 0.28, 2.5);
          if ((ev.value ?? 0) >= 3) {
            this.particles.confetti(ev.x, ev.y, [PALETTE.gold, PALETTE.coral, PALETTE.playerLight], 26);
            this.shake.trigger(4.2);
            this.hitstop.trigger(55);
            sound.playPop(7);
          } else if ((ev.value ?? 0) > 0) {
            this.shake.trigger(1.3);
            sound.playPop(Math.min(9, this.engine.player.comboCount));
          }
          break;
        case 'hit':
          this.particles.burst(ev.x, ev.y, ev.color ?? PALETTE.white, 4, 85, 2.6, 0.2);
          sound.playHit(0.5);
          break;
        case 'crystal':
          this.particles.burst(ev.x, ev.y, PALETTE.gold, 14, 175, 4, 0.45);
          this.particles.ring(ev.x, ev.y, 10, 92, PALETTE.gold, 0.36, 4);
          this.shake.trigger(2.6);
          sound.playPop(5);
          break;
        case 'hurt':
          this.particles.ring(ev.x, ev.y, 10, 96, PALETTE.coral, 0.38, 4.5);
          this.particles.burst(ev.x, ev.y, PALETTE.coral, 10, 140, 3.5, 0.35);
          this.shake.trigger(3.8);
          this.hitstop.trigger(40);
          sound.playHurt();
          break;
        case 'pip':
          this.particles.burst(ev.x, ev.y, PALETTE.gold, 5, 65, 2.4, 0.26);
          sound.playCombo(ev.value ?? 0);
          break;
        case 'bounce':
          this.particles.ring(ev.x, ev.y, 2, 11, ev.color ?? PALETTE.ochre, 0.16, 2);
          sound.playBounce();
          break;
        case 'dash':
          this.particles.ring(ev.x, ev.y, 8, 34, PALETTE.gold, 0.24, 3);
          this.particles.burst(ev.x, ev.y, PALETTE.gold, 7, 110, 3, 0.26);
          sound.playDash();
          break;
        case 'pulse':
          this.particles.ring(ev.x, ev.y, 6, ev.value ?? 26, ev.color ?? PALETTE.player, 0.24, 2.4);
          break;
        case 'zap':
          this.particles.burst(ev.x, ev.y, PALETTE.slate, 5, 95, 2.4, 0.2);
          sound.playBounce();
          break;
        case 'heal':
          this.particles.label(ev.x, ev.y, ev.text ?? '+1', PALETTE.coral, 15, 0.9);
          break;
        case 'anchor':
          this.particles.ring(ev.x, ev.y, 8, 42, PALETTE.plum, 0.32, 2.5);
          break;
        case 'bossRing':
          this.particles.ring(ev.x, ev.y, 24, 62, PALETTE.coral, 0.3, 3);
          sound.playHit(0.8);
          break;
        case 'roomClear':
          this.particles.confetti(ARENA_CX, ARENA_CY - 40, [PALETTE.player, PALETTE.gold, PALETTE.slate, PALETTE.coral], 22);
          sound.playRoomClear();
          break;
        case 'victory':
          this.particles.confetti(ARENA_CX, ARENA_CY - 30, [PALETTE.gold, PALETTE.playerLight, PALETTE.coral, PALETTE.slate], 34);
          sound.playVictory();
          break;
        case 'gameOver':
          sound.playGameOver();
          break;
        case 'upgrade':
          break;
      }
    }
  }

  private render(): void {
    if (!this.canvasCtrl) return;
    const ctx = this.canvasCtrl.ctx;
    const eng = this.engine;
    const t = eng.getAmbientTime();

    // Warm desk backdrop
    ctx.fillStyle = PALETTE.paper;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    ctx.save();
    ctx.translate(this.shake.x, this.shake.y);

    // Arena recessed paper card
    drawArenaSurface(ctx, ARENA.x, ARENA.y, ARENA.w, ARENA.h, 22);

    // Clip dynamic content inside arena bounds nicely
    ctx.save();
    roundedRectPath(ctx, ARENA.x + 1, ARENA.y + 1, ARENA.w - 2, ARENA.h - 2, 21);
    ctx.clip();

    // Subtle studio dot grid
    ctx.fillStyle = 'rgba(34, 37, 43, 0.055)';
    for (let gx = ARENA.x + 28; gx < ARENA.x + ARENA.w - 16; gx += 34) {
      for (let gy = ARENA.y + 28; gy < ARENA.y + ARENA.h - 16; gy += 34) {
        ctx.beginPath();
        ctx.arc(gx, gy, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Wind currents
    this.drawWindCurrents(ctx, t);

    // Calm Shrine ring
    this.drawShrine(ctx, t);

    // Gravity anchors
    this.drawAnchors(ctx, t);

    // Silk wake ribbon trail
    this.drawWake(ctx);

    // Expanding pulse waves
    for (const w of eng.pulseWaves) {
      const alpha = 1 - w.life / w.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha * 0.72;
      ctx.strokeStyle = w.color;
      ctx.lineWidth = Math.max(1.5, 6 * alpha);
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = w.color === PALETTE.gold ? PALETTE.goldSoft : PALETTE.playerSoft;
      ctx.globalAlpha = alpha * 0.25;
      ctx.fill();
      ctx.restore();
    }

    // Spawn warning rings (1.0s telegraph before materializing!)
    this.drawSpawnWarnings(ctx);

    // Sweep beam
    if (eng.hasUpgrade('sweep_beam')) {
      this.drawSweepBeam(ctx);
    }

    // Bounce Pillars
    for (const p of eng.pillars) {
      drawShadowCircle(ctx, p.x, p.y, p.r, PALETTE.wall, PALETTE.ink, 2.2, 4);
      ctx.beginPath();
      ctx.arc(p.x - p.r * 0.22, p.y - p.r * 0.22, p.r * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.wallHighlight;
      ctx.fill();
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r - 5, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(255,255,255,0.16)';
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Pop Crystals
    this.drawCrystals(ctx);

    // Combo Pips
    this.drawPips(ctx);

    // Tether Arcs
    this.drawTethers(ctx);

    // Mirror Ghost
    if (eng.hasUpgrade('mirror_ghost')) {
      ctx.save();
      ctx.globalAlpha = 0.52;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(eng.ghostX, eng.ghostY, 11, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.plumSoft;
      ctx.fill();
      ctx.strokeStyle = PALETTE.plum;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    // Bolts & shards
    this.drawBolts(ctx);

    // Enemies & boss
    this.drawEnemies(ctx, t);

    // Enemy orbs
    for (const o of eng.enemyOrbs) {
      drawShadowCircle(ctx, o.x, o.y, o.r, o.color, PALETTE.ink, 1.8, 2);
      ctx.beginPath();
      ctx.arc(o.x - 1.5, o.y - 1.5, o.r * 0.36, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.white;
      ctx.fill();
    }

    // Orbitals
    if (eng.hasUpgrade('orbitals')) {
      for (const op of eng.getOrbitalPositions()) {
        drawDiamond(ctx, op.x, op.y, 9.5, PALETTE.slate, PALETTE.ink, 1.8, 2, eng.orbitAngle * 1.4);
      }
    }

    // Player
    this.drawPlayer(ctx, t);

    // Particles
    this.particles.draw(ctx);

    // Calm room survival progress hairline along top inside arena
    if (!eng.room.isBoss) {
      const progress = clamp(eng.roomElapsed / eng.room.duration, 0, 1);
      const barW = ARENA.w - 48;
      const bx = ARENA.x + 24;
      const by = ARENA.y + 10;
      drawRoundedRect(ctx, bx, by, barW, 4, 2, 'rgba(34, 37, 43, 0.10)');
      if (progress > 0) {
        drawRoundedRect(ctx, bx, by, Math.max(4, barW * progress), 4, 2, PALETTE.playerLight);
      }
    } else {
      const boss = eng.getBoss();
      if (boss) {
        const barW = ARENA.w - 64;
        const bx = ARENA.x + 32;
        const by = ARENA.y + 14;
        drawRoundedRect(ctx, bx, by, barW, 10, 5, 'rgba(34, 37, 43, 0.16)', PALETTE.ink, 1.6);
        const ratio = clamp(boss.hp / boss.maxHp, 0, 1);
        if (ratio > 0) {
          drawRoundedRect(ctx, bx + 1.5, by + 1.5, Math.max(7, (barW - 3) * ratio), 7, 3.5, PALETTE.coral);
        }
      }
    }

    // Floating one-thumb joystick
    if (this.joyActive) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(this.joyOriginX, this.joyOriginY, 42, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(30, 138, 112, 0.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(34, 37, 43, 0.18)';
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(this.joyKnobX, this.joyKnobY, 17, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(30, 138, 112, 0.28)';
      ctx.fill();
      ctx.strokeStyle = PALETTE.player;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }

    ctx.restore(); // end arena clip
    ctx.restore(); // end shake
  }

  private drawWindCurrents(ctx: CanvasRenderingContext2D, t: number): void {
    for (const c of this.engine.currents) {
      ctx.save();
      roundedRectPath(ctx, c.x, c.y, c.w, c.h, 14);
      ctx.fillStyle = 'rgba(71, 118, 163, 0.09)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(71, 118, 163, 0.18)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([6, 6]);
      ctx.stroke();
      ctx.clip();
      ctx.setLineDash([]);

      // Animated subtle flow chevrons
      ctx.strokeStyle = 'rgba(71, 118, 163, 0.26)';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const horizontal = Math.abs(c.dx) >= Math.abs(c.dy);
      const spacing = 44;
      const offset = ((t * 48) % spacing);

      if (horizontal) {
        const dir = c.dx >= 0 ? 1 : -1;
        for (let row = c.y + 24; row < c.y + c.h - 10; row += 34) {
          for (let col = c.x - spacing; col < c.x + c.w + spacing; col += spacing) {
            const x = col + offset * dir;
            ctx.beginPath();
            ctx.moveTo(x - 6 * dir, row - 7);
            ctx.lineTo(x + 4 * dir, row);
            ctx.lineTo(x - 6 * dir, row + 7);
            ctx.stroke();
          }
        }
      } else {
        const dir = c.dy >= 0 ? 1 : -1;
        for (let col = c.x + 26; col < c.x + c.w - 10; col += 40) {
          for (let row = c.y - spacing; row < c.y + c.h + spacing; row += spacing) {
            const y = row + offset * dir;
            ctx.beginPath();
            ctx.moveTo(col - 7, y - 6 * dir);
            ctx.lineTo(col, y + 4 * dir);
            ctx.lineTo(col + 7, y - 6 * dir);
            ctx.stroke();
          }
        }
      }
      ctx.restore();
    }
  }

  private drawShrine(ctx: CanvasRenderingContext2D, t: number): void {
    const s = this.engine.shrine;
    const active = this.engine.player.inShrine;
    const pulse = Math.sin(t * 2.6) * 2.5;
    ctx.save();
    ctx.beginPath();
    ctx.arc(s.x, s.y, s.r + (active ? pulse : 0), 0, Math.PI * 2);
    ctx.fillStyle = active ? 'rgba(229, 169, 59, 0.22)' : 'rgba(229, 169, 59, 0.09)';
    ctx.fill();
    ctx.setLineDash([5, 5]);
    ctx.strokeStyle = active ? PALETTE.gold : 'rgba(217, 142, 43, 0.42)';
    ctx.lineWidth = active ? 2.4 : 1.5;
    ctx.stroke();
    ctx.setLineDash([]);

    // Small center lotus dot
    drawStar(ctx, s.x, s.y, 7, 3.2, 4, active ? PALETTE.gold : 'rgba(217, 142, 43, 0.45)', undefined, 0, t * 0.4);
    ctx.restore();
  }

  private drawAnchors(ctx: CanvasRenderingContext2D, t: number): void {
    for (const a of this.engine.anchors) {
      const fade = Math.min(1, (a.maxLife - a.life) * 2);
      ctx.save();
      ctx.globalAlpha = fade;
      const pullPulse = 0.85 + Math.sin(a.pulsePhase) * 0.1;
      ctx.beginPath();
      ctx.arc(a.x, a.y, a.pullR * 0.55 * pullPulse, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(137, 91, 135, 0.24)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 6]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(a.x, a.y, a.pullR, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(137, 91, 135, 0.07)';
      ctx.fill();

      drawShadowCircle(ctx, a.x, a.y, 11 + Math.sin(t * 6) * 1.5, PALETTE.plum, PALETTE.ink, 2, 2);
      ctx.beginPath();
      ctx.arc(a.x, a.y, 4, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.white;
      ctx.fill();
      ctx.restore();
    }
  }

  private drawWake(ctx: CanvasRenderingContext2D): void {
    const nodes = this.engine.wakeNodes;
    if (nodes.length < 2) return;
    ctx.save();
    for (let i = 0; i < nodes.length; i++) {
      const n = nodes[i];
      const alpha = (1 - n.life / n.maxLife) * 0.48;
      const r = n.r * (0.45 + 0.55 * (1 - n.life / n.maxLife));
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(n.x, n.y, r, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.playerLight;
      ctx.fill();
    }
    ctx.globalAlpha = 0.55;
    ctx.strokeStyle = PALETTE.player;
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.beginPath();
    ctx.moveTo(nodes[0].x, nodes[0].y);
    for (let i = 1; i < nodes.length; i++) {
      ctx.lineTo(nodes[i].x, nodes[i].y);
    }
    ctx.stroke();
    ctx.restore();
  }

  private drawSpawnWarnings(ctx: CanvasRenderingContext2D): void {
    for (const w of this.engine.spawnWarnings) {
      const t = 1 - w.timer / w.maxTimer;
      const stats = ENEMY_STATS[w.kind];
      const outerR = stats.r + (1 - t) * 18;
      ctx.save();
      ctx.globalAlpha = 0.35 + t * 0.55;
      ctx.beginPath();
      ctx.arc(w.x, w.y, outerR, 0, Math.PI * 2);
      ctx.strokeStyle = w.kind === 'boss' ? PALETTE.coral : w.kind === 'pulsar' ? PALETTE.plum : PALETTE.coral;
      ctx.lineWidth = w.kind === 'boss' ? 3 : 2;
      ctx.setLineDash([4, 4]);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.beginPath();
      ctx.arc(w.x, w.y, Math.max(2, stats.r * t), 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(222, 91, 70, 0.16)';
      ctx.fill();
      ctx.restore();
    }
  }

  private drawSweepBeam(ctx: CanvasRenderingContext2D): void {
    const p = this.engine.player;
    const len = 118;
    const bx = p.x + Math.cos(this.engine.sweepAngle) * len;
    const by = p.y + Math.sin(this.engine.sweepAngle) * len;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(bx, by);
    ctx.strokeStyle = 'rgba(229, 169, 59, 0.28)';
    ctx.lineWidth = 14;
    ctx.stroke();

    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(bx, by);
    ctx.strokeStyle = PALETTE.gold;
    ctx.lineWidth = 4;
    ctx.stroke();

    drawShadowCircle(ctx, bx, by, 4.5, PALETTE.gold, PALETTE.ink, 1.4, 0);
    ctx.restore();
  }

  private drawCrystals(ctx: CanvasRenderingContext2D): void {
    for (const c of this.engine.crystals) {
      const pulse = 1 + Math.sin(c.pulsePhase) * 0.06;
      const fill = c.hitFlash > 0 ? PALETTE.white : PALETTE.gold;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(pulse, pulse);
      drawStar(ctx, 0, 2, c.r + 2, c.r * 0.56, 6, PALETTE.shadow, undefined, 0, 0);
      drawStar(ctx, 0, 0, c.r + 2, c.r * 0.56, 6, fill, PALETTE.ink, 1.9, 0);
      ctx.beginPath();
      ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.white;
      ctx.fill();
      ctx.restore();
      if (c.hp < c.maxHp) {
        drawHpDots(ctx, c.x, c.y - c.r - 9, c.hp, c.maxHp, PALETTE.gold);
      }
    }
  }

  private drawPips(ctx: CanvasRenderingContext2D): void {
    for (const pip of this.engine.pips) {
      const bob = Math.sin(pip.bobPhase) * 2.2;
      const fade = pip.life > pip.maxLife - 1.5 ? (pip.maxLife - pip.life) / 1.5 : 1;
      ctx.save();
      ctx.globalAlpha = fade;
      ctx.beginPath();
      ctx.arc(pip.x, pip.y + bob, 9.5, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.goldSoft;
      ctx.fill();
      drawDiamond(ctx, pip.x, pip.y + bob, 5.5, PALETTE.gold, PALETTE.ink, 1.4, 1);
      ctx.restore();
    }
  }

  private drawTethers(ctx: CanvasRenderingContext2D): void {
    for (const z of this.engine.tetherVisuals) {
      const alpha = 1 - z.life / z.maxLife;
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.strokeStyle = PALETTE.slate;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(z.x1, z.y1);
      const segs = 4;
      for (let i = 1; i < segs; i++) {
        const f = i / segs;
        const jx = Math.sin(z.seed + i * 17) * 9;
        const jy = Math.cos(z.seed + i * 29) * 9;
        ctx.lineTo(lerp(z.x1, z.x2, f) + jx, lerp(z.y1, z.y2, f) + jy);
      }
      ctx.lineTo(z.x2, z.y2);
      ctx.stroke();

      ctx.strokeStyle = PALETTE.white;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawBolts(ctx: CanvasRenderingContext2D): void {
    for (const b of this.engine.bolts) {
      const fill =
        b.kind === 'echo'
          ? PALETTE.plum
          : b.kind === 'shard'
            ? PALETTE.coral
            : b.boomerang
              ? PALETTE.player
              : PALETTE.playerLight;

      if (b.trail.length > 1) {
        ctx.save();
        ctx.strokeStyle = fill;
        ctx.lineCap = 'round';
        ctx.globalAlpha = 0.34;
        ctx.lineWidth = b.r * 1.15;
        ctx.beginPath();
        ctx.moveTo(b.trail[0].x, b.trail[0].y);
        for (let i = 1; i < b.trail.length; i++) {
          ctx.lineTo(b.trail[i].x, b.trail[i].y);
        }
        ctx.stroke();
        ctx.restore();
      }

      if (b.boomerang) {
        const angle = Math.atan2(b.vy, b.vx);
        drawDiamond(ctx, b.x, b.y, b.r + 1.8, fill, PALETTE.ink, 1.5, 0, angle);
      } else {
        drawShadowCircle(ctx, b.x, b.y, b.r, fill, PALETTE.ink, 1.5, 0);
      }
    }
  }

  private drawEnemies(ctx: CanvasRenderingContext2D, t: number): void {
    for (const e of this.engine.enemies) {
      const flash = e.hitFlash > 0;
      const wob = 1 + Math.sin(e.wobblePhase) * 0.04;

      if (e.kind === 'boss') {
        // Radial warning ring telegraph
        if (e.telegraphTimer > 0) {
          ctx.save();
          ctx.beginPath();
          ctx.arc(e.x, e.y, e.bossTelegraphR, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(222, 91, 70, 0.52)';
          ctx.lineWidth = 2.6;
          ctx.setLineDash([8, 6]);
          ctx.stroke();
          ctx.fillStyle = 'rgba(222, 91, 70, 0.06)';
          ctx.fill();
          ctx.restore();
        }

        // Boss body (Octagon)
        ctx.save();
        ctx.translate(e.x, e.y);
        ctx.scale(wob, wob);
        drawPolygon(
          ctx,
          0,
          0,
          e.r,
          8,
          Math.PI / 8 + Math.sin(t * 0.8) * 0.08,
          flash ? PALETTE.white : PALETTE.coral,
          PALETTE.ink,
          2.6,
          4
        );
        drawPolygon(
          ctx,
          0,
          0,
          e.r * 0.48,
          8,
          -Math.PI / 8,
          PALETTE.white,
          PALETTE.ink,
          1.6,
          0
        );
        ctx.restore();

        // Spinning petal orbs
        const petals = this.engine.getBossPetalPositions(e);
        for (const pet of petals) {
          drawDiamond(ctx, pet.x, pet.y, 9, PALETTE.ochre, PALETTE.ink, 1.8, 2, e.petalAngle * 2);
        }
        continue;
      }

      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.scale(wob, wob);

      if (e.kind === 'drifter') {
        drawShadowCircle(ctx, 0, 0, e.r, flash ? PALETTE.white : PALETTE.coral, PALETTE.ink, 2, 3);
      } else if (e.kind === 'pacer') {
        drawRoundedRect(
          ctx,
          -e.r,
          -e.r,
          e.r * 2,
          e.r * 2,
          6,
          flash ? PALETTE.white : PALETTE.slate,
          PALETTE.ink,
          2.2,
          3
        );
      } else if (e.kind === 'swarmlet') {
        drawPolygon(
          ctx,
          0,
          0,
          e.r + 1.5,
          3,
          Math.atan2(e.vy, e.vx) || -Math.PI / 2,
          flash ? PALETTE.white : PALETTE.ochre,
          PALETTE.ink,
          1.8,
          2
        );
      } else if (e.kind === 'pulsar') {
        if (e.telegraphTimer > 0) {
          ctx.beginPath();
          ctx.arc(0, 0, e.r + 7 + Math.sin(t * 24) * 2, 0, Math.PI * 2);
          ctx.strokeStyle = PALETTE.plum;
          ctx.lineWidth = 2;
          ctx.stroke();
        }
        drawDiamond(ctx, 0, 0, e.r + 2, flash ? PALETTE.white : PALETTE.plum, PALETTE.ink, 2, 3);
      }
      ctx.restore();

      if (e.maxHp > 1) {
        drawHpDots(ctx, e.x, e.y - e.r - 8, e.hp, e.maxHp, PALETTE.white);
      }
    }
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, t: number): void {
    const p = this.engine.player;
    const blinking = p.invulnTimer > 0 && Math.floor(t * 14) % 2 === 0;
    const fill = p.hitFlash > 0 ? PALETTE.coral : PALETTE.player;

    ctx.save();
    ctx.translate(p.x, p.y);
    ctx.scale(p.squash, 2 - p.squash);
    if (blinking) ctx.globalAlpha = 0.55;

    // Soft halo when combo chimes are hot
    if (p.comboTimer > 0 && p.comboCount >= 2) {
      ctx.beginPath();
      ctx.arc(0, 0, p.r + 6 + Math.sin(t * 10) * 1.5, 0, Math.PI * 2);
      ctx.strokeStyle = PALETTE.goldSoft;
      ctx.lineWidth = 3;
      ctx.stroke();
    }

    drawShadowCircle(ctx, 0, 0, p.r, fill, PALETTE.ink, 2.3, 3);
    // Cute inner highlight dot pointing slightly toward facing direction
    const dotX = p.facingX * 3.5;
    const dotY = p.facingY * 3.5;
    ctx.beginPath();
    ctx.arc(dotX, dotY, 4.2, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.white;
    ctx.fill();
    ctx.restore();
  }
}
