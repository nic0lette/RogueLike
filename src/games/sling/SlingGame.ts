import { sound } from '../../core/audio';
import { CanvasController } from '../../core/canvas';
import {
  Hitstop,
  ParticleSystem,
  ScreenShake,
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
  type LegendItem,
  type UpgradeDef,
} from '../../core/types';
import {
  ARENA,
  MINI_PUCK_R,
  PLAYER_R,
  TOTAL_ROOMS,
  generateSlingRoom,
  type Bumper,
  type PopGem,
  type SlingEnemy,
} from './rooms';
import { SLING_UPGRADES, getSlingUpgrade } from './upgrades';

export const MAX_SHOT_SPEED = 760;
export const MIN_SHOT_SPEED = 240;
export const MIN_DRAG_PX = 14;
export const MAX_DRAG_PX = 115;
export const MAX_SHOT_SECONDS = 5.0;
const SOFT_DAMP_START = 3.5;
const SETTLE_SPEED = 20;
const SUBSTEPS = 4;

export type SlingPhase = 'aim' | 'shot' | 'enemy_turn' | 'room_clear' | 'offer' | 'ended';

export interface Puck {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  kind: 'player' | 'echo' | 'mini';
  active: boolean;
  bounces: number;
  wallBeams: number;
  splitDone: boolean;
  squash: number;
  squashAngle: number;
  tetherCooldown: number;
  distSinceEmber: number;
}

export interface EmberDot {
  id: number;
  x: number;
  y: number;
  r: number;
  life: number;
  maxLife: number;
  alive: boolean;
}

export interface VisualBeam {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
  life: number;
  maxLife: number;
  width: number;
}

export interface VisualTether {
  points: { x: number; y: number }[];
  color: string;
  life: number;
  maxLife: number;
}

export interface VisualRing {
  x: number;
  y: number;
  startR: number;
  endR: number;
  color: string;
  life: number;
  maxLife: number;
  lineWidth: number;
}

export interface TrajectoryPoint {
  x: number;
  y: number;
  warp?: boolean;
}

export interface SlingSimEvents {
  onWallBounce?: (x: number, y: number, speed: number, warp: boolean) => void;
  onBumperHit?: (x: number, y: number, pinball: boolean) => void;
  onEnemyHit?: (x: number, y: number, enemy: SlingEnemy, combo: number) => void;
  onEnemyPop?: (x: number, y: number, enemy: SlingEnemy, combo: number) => void;
  onGemPop?: (x: number, y: number, combo: number) => void;
  onShockwave?: (x: number, y: number, r: number) => void;
  onZap?: (x1: number, y1: number, x2: number, y2: number) => void;
  onBeam?: (x1: number, y1: number, x2: number, y2: number) => void;
  onEmberPop?: (x: number, y: number) => void;
  onSplit?: (x: number, y: number) => void;
  onPlayerHurt?: (x: number, y: number) => void;
  onHeal?: (x: number, y: number) => void;
  onBossWave?: (x: number, y: number, r: number) => void;
  onRoomClear?: (roomIndex: number) => void;
  onOfferUpgrades?: (choices: UpgradeDef[], subtitle?: string) => void;
  onRunEnd?: (won: boolean) => void;
}

interface EnemyTurnStep {
  enemyId: number;
  startX: number;
  startY: number;
  targetX: number;
  targetY: number;
  action: 'move' | 'charge' | 'wave' | 'summon';
  waveFired: boolean;
  hitPlayerChecked: boolean;
}

export class SlingSim {
  seed = 104729;
  rng: Rng = createRng(104729);
  phase: SlingPhase = 'aim';
  roomIndex = 0;
  hp = 5;
  maxHp = 5;
  upgrades: string[] = [];
  upgradeSet = new Set<string>();

  turns = 0;
  defeatedCount = 0;
  combo = 0;
  shotTime = 0;
  maxShotSeconds = 0;
  roomClearTimer = 0;
  enemyTurnTimer = 0;
  enemyTurnDuration = 0.42;
  enemyTurnHurtDone = false;
  enemySteps: EnemyTurnStep[] = [];
  gravityPullTimer = 0;

  player: Puck = this.createPlayer(195, 452);
  echoPuck: Puck | null = null;
  echoSpawnDelay = -1;
  echoOrigin = { x: 195, y: 452, vx: 0, vy: 0 };
  miniPucks: Puck[] = [];

  bumpers: Bumper[] = [];
  gems: PopGem[] = [];
  enemies: SlingEnemy[] = [];
  embers: EmberDot[] = [];
  beams: VisualBeam[] = [];
  tethers: VisualTether[] = [];
  rings: VisualRing[] = [];

  orbiterAngle = 0;
  orbiterCooldowns = new Map<number, number>();
  chainCooldowns = new Map<string, number>();

  playerHitFlash = 0;
  time = 0;
  nextEntityId = 1000;

  private events: SlingSimEvents;
  private pendingSpawnQueue: { kind: 'orb'; x: number; y: number; vx: number; vy: number; isMini: boolean }[] = [];

  constructor(events: SlingSimEvents = {}) {
    this.events = events;
    this.startNewRun(104729);
  }

  private createPlayer(x: number, y: number): Puck {
    return {
      x,
      y,
      vx: 0,
      vy: 0,
      r: PLAYER_R,
      kind: 'player',
      active: true,
      bounces: 0,
      wallBeams: 0,
      splitDone: false,
      squash: 0,
      squashAngle: 0,
      tetherCooldown: 0,
      distSinceEmber: 0,
    };
  }

  has(id: string): boolean {
    return this.upgradeSet.has(id);
  }

  startNewRun(seed?: number): void {
    this.seed = seed !== undefined ? seed >>> 0 : ((Date.now() ^ 0x5f3759df) >>> 0);
    this.rng = createRng(this.seed || 1);
    this.roomIndex = 0;
    this.hp = 5;
    this.maxHp = 5;
    this.upgrades = [];
    this.upgradeSet.clear();
    this.turns = 0;
    this.defeatedCount = 0;
    this.combo = 0;
    this.shotTime = 0;
    this.maxShotSeconds = 0;
    this.playerHitFlash = 0;
    this.loadRoom(0);
  }

  applyUpgrade(id: string): void {
    if (!getSlingUpgrade(id)) return;
    if (!this.upgradeSet.has(id)) {
      this.upgradeSet.add(id);
      this.upgrades.push(id);
    }
    if (this.phase === 'offer') {
      const nextIdx = this.roomIndex + 1;
      if (nextIdx >= TOTAL_ROOMS) {
        this.phase = 'ended';
        this.events.onRunEnd?.(true);
      } else {
        this.roomIndex = nextIdx;
        this.loadRoom(this.roomIndex);
      }
    }
  }

  forceAddUpgrade(id: string): void {
    if (!getSlingUpgrade(id)) return;
    if (!this.upgradeSet.has(id)) {
      this.upgradeSet.add(id);
      this.upgrades.push(id);
    }
  }

  loadRoom(index: number): void {
    const roomRng = createRng((this.seed ^ Math.imul(index + 1, 0x9e3779b1)) >>> 0);
    const data = generateSlingRoom(index, roomRng);
    this.roomIndex = index;
    this.bumpers = data.bumpers;
    this.gems = data.gems;
    this.enemies = data.enemies;
    this.embers = [];
    this.beams = [];
    this.tethers = [];
    this.rings = [];
    this.miniPucks = [];
    this.echoPuck = null;
    this.echoSpawnDelay = -1;
    this.pendingSpawnQueue = [];
    this.orbiterCooldowns.clear();
    this.chainCooldowns.clear();
    this.enemySteps = [];
    this.enemyTurnTimer = 0;
    this.roomClearTimer = 0;
    this.gravityPullTimer = 0;
    this.combo = 0;
    this.shotTime = 0;

    this.player = this.createPlayer(data.playerStart.x, data.playerStart.y);
    this.phase = 'aim';
    this.updateTelegraphs();
  }

  livingEnemies(): SlingEnemy[] {
    return this.enemies.filter((e) => e.alive);
  }

  getActiveUpgradeDefs(): UpgradeDef[] {
    return this.upgrades.map((id) => getSlingUpgrade(id)).filter((u): u is UpgradeDef => !!u);
  }

  launchShot(dirX: number, dirY: number, power01: number): boolean {
    if (this.phase !== 'aim') return false;
    const len = Math.hypot(dirX, dirY);
    if (len < 1e-4) return false;
    const nx = dirX / len;
    const ny = dirY / len;
    const p = clamp(power01, 0.08, 1);
    const speed = lerp(MIN_SHOT_SPEED, MAX_SHOT_SPEED, p);

    this.turns++;
    this.combo = 0;
    this.shotTime = 0;
    this.phase = 'shot';

    this.player.vx = nx * speed;
    this.player.vy = ny * speed;
    this.player.bounces = 0;
    this.player.wallBeams = 0;
    this.player.splitDone = false;
    this.player.distSinceEmber = 0;
    this.player.tetherCooldown = 0;
    this.player.squash = 0.28;
    this.player.squashAngle = Math.atan2(ny, nx);

    this.miniPucks = [];
    this.echoPuck = null;
    this.chainCooldowns.clear();

    if (this.has('echo')) {
      this.echoOrigin = { x: this.player.x, y: this.player.y, vx: this.player.vx, vy: this.player.vy };
      this.echoSpawnDelay = 0.19;
    } else {
      this.echoSpawnDelay = -1;
    }
    return true;
  }

  getPredictedPath(dirX: number, dirY: number, power01: number): TrajectoryPoint[] {
    const len = Math.hypot(dirX, dirY);
    if (len < 1e-4) return [];
    let nx = dirX / len;
    let ny = dirY / len;
    let px = this.player.x;
    let py = this.player.y;
    const r = this.player.r;
    const maxLen = lerp(110, 290, clamp(power01, 0.08, 1));
    const stepSize = 8;
    const pts: TrajectoryPoint[] = [{ x: px, y: py }];
    let bounced = false;
    const warp = this.has('warp_walls');
    const minX = ARENA.x + r;
    const maxX = ARENA.x + ARENA.w - r;
    const minY = ARENA.y + r;
    const maxY = ARENA.y + ARENA.h - r;
    const maxSteps = Math.floor(maxLen / stepSize);

    for (let i = 0; i < maxSteps; i++) {
      let nextX = px + nx * stepSize;
      let nextY = py + ny * stepSize;
      let hit = false;
      let didWarp = false;

      if (warp) {
        if (nextX < ARENA.x) {
          nextX = ARENA.x + ARENA.w - 2;
          didWarp = true;
        } else if (nextX > ARENA.x + ARENA.w) {
          nextX = ARENA.x + 2;
          didWarp = true;
        }
      } else {
        if (nextX < minX) {
          nextX = minX;
          nx = Math.abs(nx);
          hit = true;
        } else if (nextX > maxX) {
          nextX = maxX;
          nx = -Math.abs(nx);
          hit = true;
        }
      }

      if (nextY < minY) {
        nextY = minY;
        ny = Math.abs(ny);
        hit = true;
      } else if (nextY > maxY) {
        nextY = maxY;
        ny = -Math.abs(ny);
        hit = true;
      }

      // Check bumpers
      if (!didWarp) {
        for (const b of this.bumpers) {
          const cx = clamp(nextX, b.x, b.x + b.w);
          const cy = clamp(nextY, b.y, b.y + b.h);
          const dx = nextX - cx;
          const dy = nextY - cy;
          const d = Math.hypot(dx, dy);
          if (d < r) {
            const bx = d > 1e-4 ? dx / d : 0;
            const by = d > 1e-4 ? dy / d : -1;
            const dot = nx * bx + ny * by;
            if (dot < 0) {
              nx = nx - 2 * dot * bx;
              ny = ny - 2 * dot * by;
              const nl = Math.hypot(nx, ny) || 1;
              nx /= nl;
              ny /= nl;
            }
            nextX = cx + bx * (r + 0.5);
            nextY = cy + by * (r + 0.5);
            hit = true;
            break;
          }
        }
      }

      // Check enemies as preview stop point (show bounce slightly or terminate cleanly)
      if (!didWarp && !bounced) {
        for (const e of this.enemies) {
          if (!e.alive) continue;
          if (dist(nextX, nextY, e.x, e.y) < r + e.r) {
            pts.push({ x: nextX, y: nextY });
            return pts;
          }
        }
      }

      px = nextX;
      py = nextY;
      pts.push({ x: px, y: py, warp: didWarp });
      if (hit) {
        if (bounced) break;
        bounced = true;
      }
    }
    return pts;
  }

  getBossShieldPositions(boss: SlingEnemy): { x: number; y: number; r: number }[] {
    if (boss.kind !== 'boss' || !boss.alive) return [];
    const out: { x: number; y: number; r: number }[] = [];
    for (let i = 0; i < 2; i++) {
      const a = boss.shieldAngle + i * Math.PI;
      out.push({
        x: boss.x + Math.cos(a) * boss.shieldOrbitR,
        y: boss.y + Math.sin(a) * boss.shieldOrbitR,
        r: boss.shieldR,
      });
    }
    return out;
  }

  getOrbiterPosition(): { x: number; y: number; r: number } {
    return {
      x: this.player.x + Math.cos(this.orbiterAngle) * 34,
      y: this.player.y + Math.sin(this.orbiterAngle) * 34,
      r: 7,
    };
  }

  private nextCombo(): number {
    this.combo = Math.min(20, this.combo + 1);
    return this.combo;
  }

  private addRing(x: number, y: number, startR: number, endR: number, color: string, maxLife = 0.34, lineWidth = 3): void {
    this.rings.push({ x, y, startR, endR, color, life: 0, maxLife, lineWidth });
  }

  private addBeam(x1: number, y1: number, x2: number, y2: number, color: string = PALETTE.gold, width = 8): void {
    this.beams.push({ x1, y1, x2, y2, color, life: 0, maxLife: 0.24, width });
  }

  private addTether(x1: number, y1: number, x2: number, y2: number, color: string = PALETTE.ochre): void {
    const pts: { x: number; y: number }[] = [{ x: x1, y: y1 }];
    const dx = x2 - x1;
    const dy = y2 - y1;
    const d = Math.hypot(dx, dy) || 1;
    const px = -dy / d;
    const py = dx / d;
    for (let i = 1; i <= 3; i++) {
      const t = i / 4;
      const j = (i % 2 === 0 ? 1 : -1) * 7;
      pts.push({ x: x1 + dx * t + px * j, y: y1 + dy * t + py * j });
    }
    pts.push({ x: x2, y: y2 });
    this.tethers.push({ points: pts, color, life: 0, maxLife: 0.22 });
  }

  step(dtRaw: number): void {
    const dt = clamp(dtRaw, 0, 0.05);
    this.time += dt;

    // Decay visual timers
    this.playerHitFlash = Math.max(0, this.playerHitFlash - dt * 2.5);
    this.player.squash = Math.max(0, this.player.squash - dt * 2.8);
    if (this.echoPuck) this.echoPuck.squash = Math.max(0, this.echoPuck.squash - dt * 2.8);
    for (const m of this.miniPucks) m.squash = Math.max(0, m.squash - dt * 2.8);
    for (const b of this.bumpers) b.pulse = Math.max(0, b.pulse - dt * 3.8);
    for (const e of this.enemies) {
      e.hitFlash = Math.max(0, e.hitFlash - dt * 3.2);
      e.squash = Math.max(0, e.squash - dt * 3.0);
      if (e.kind === 'boss' && e.alive) {
        e.shieldAngle += dt * 0.92;
      } else if (e.kind === 'splitter' && e.alive) {
        e.angle += dt * 0.65;
      }
    }
    for (const g of this.gems) g.phase += dt * 2.4;

    // Cooldowns
    for (const [id, cd] of this.orbiterCooldowns) {
      if (cd - dt <= 0) this.orbiterCooldowns.delete(id);
      else this.orbiterCooldowns.set(id, cd - dt);
    }
    for (const [k, cd] of this.chainCooldowns) {
      if (cd - dt <= 0) this.chainCooldowns.delete(k);
      else this.chainCooldowns.set(k, cd - dt);
    }

    // Visual effects arrays
    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life += dt;
      if (this.beams[i].life >= this.beams[i].maxLife) this.beams.splice(i, 1);
    }
    for (let i = this.tethers.length - 1; i >= 0; i--) {
      this.tethers[i].life += dt;
      if (this.tethers[i].life >= this.tethers[i].maxLife) this.tethers.splice(i, 1);
    }
    for (let i = this.rings.length - 1; i >= 0; i--) {
      this.rings[i].life += dt;
      if (this.rings[i].life >= this.rings[i].maxLife) this.rings.splice(i, 1);
    }
    for (let i = this.embers.length - 1; i >= 0; i--) {
      const em = this.embers[i];
      if (!em.alive) {
        this.embers.splice(i, 1);
        continue;
      }
      em.life += dt;
    }

    // Orbiter upgrade spins continuously
    if (this.has('orbiter') && (this.phase === 'aim' || this.phase === 'shot')) {
      this.orbiterAngle += dt * (this.phase === 'shot' ? 5.2 : 2.6);
      if (this.phase === 'shot') {
        const sat = this.getOrbiterPosition();
        for (const e of this.enemies) {
          if (!e.alive) continue;
          if (this.orbiterCooldowns.has(e.id)) continue;
          if (dist(sat.x, sat.y, e.x, e.y) < sat.r + e.r) {
            this.orbiterCooldowns.set(e.id, 0.42);
            const dx = e.x - sat.x;
            const dy = e.y - sat.y;
            const d = Math.hypot(dx, dy) || 1;
            this.damageEnemy(e, 1, (dx / d) * 145, (dy / d) * 145, 'orbiter');
          }
        }
      }
    }

    if (this.phase === 'shot') {
      this.stepShot(dt);
    } else if (this.phase === 'enemy_turn') {
      this.stepEnemyTurn(dt);
    } else if (this.phase === 'room_clear') {
      this.roomClearTimer += dt;
      if (this.roomClearTimer >= 0.55) {
        this.finishRoomClear();
      }
    }
  }

  private stepShot(dt: number): void {
    this.shotTime += dt;
    this.maxShotSeconds = Math.max(this.maxShotSeconds, this.shotTime);

    // Delayed echo puck spawn
    if (this.echoSpawnDelay >= 0) {
      this.echoSpawnDelay -= dt;
      if (this.echoSpawnDelay <= 0) {
        this.echoSpawnDelay = -1;
        this.echoPuck = {
          x: this.echoOrigin.x,
          y: this.echoOrigin.y,
          vx: this.echoOrigin.vx,
          vy: this.echoOrigin.vy,
          r: PLAYER_R * 0.92,
          kind: 'echo',
          active: true,
          bounces: 0,
          wallBeams: 0,
          splitDone: true, // echo doesn't double-split
          squash: 0.2,
          squashAngle: Math.atan2(this.echoOrigin.vy, this.echoOrigin.vx),
          tetherCooldown: 0,
          distSinceEmber: 0,
        };
        this.addRing(this.echoPuck.x, this.echoPuck.y, 6, 26, PALETTE.playerLight, 0.28, 2.5);
      }
    }

    const subDt = dt / SUBSTEPS;
    for (let s = 0; s < SUBSTEPS; s++) {
      this.substepPhysics(subDt);
    }

    this.flushSpawnQueue();

    // Check if all enemies defeated mid-shot
    if (this.livingEnemies().length === 0) {
      this.player.vx = 0;
      this.player.vy = 0;
      if (this.echoPuck) this.echoPuck.active = false;
      this.miniPucks = [];
      this.phase = 'room_clear';
      this.roomClearTimer = 0;
      this.events.onRoomClear?.(this.roomIndex);
      return;
    }

    // Check settle condition
    const pSpd = Math.hypot(this.player.vx, this.player.vy);
    const eSpd = this.echoPuck && this.echoPuck.active ? Math.hypot(this.echoPuck.vx, this.echoPuck.vy) : 0;
    let mSpd = 0;
    for (const m of this.miniPucks) {
      if (m.active) mSpd = Math.max(mSpd, Math.hypot(m.vx, m.vy));
    }
    let enSpd = 0;
    for (const e of this.enemies) {
      if (e.alive) enSpd = Math.max(enSpd, Math.hypot(e.vx, e.vy));
    }

    const allSlow =
      this.echoSpawnDelay < 0 &&
      pSpd < SETTLE_SPEED &&
      eSpd < SETTLE_SPEED &&
      mSpd < SETTLE_SPEED &&
      enSpd < SETTLE_SPEED;

    if (allSlow || this.shotTime >= MAX_SHOT_SECONDS) {
      this.settleShot();
    }
  }

  private substepPhysics(subDt: number): void {
    const pucks: Puck[] = [this.player];
    if (this.echoPuck && this.echoPuck.active) pucks.push(this.echoPuck);
    for (const m of this.miniPucks) {
      if (m.active) pucks.push(m);
    }

    const dampBase = this.shotTime > SOFT_DAMP_START ? 0.08 : 0.3;

    // Pull Magnet upgrade: nearby foes curve gently toward rolling player/echo puck
    if (this.has('magnet')) {
      for (const p of pucks) {
        if (p.kind === 'mini') continue;
        const pSpd = Math.hypot(p.vx, p.vy);
        if (pSpd < 45) continue;
        for (const e of this.enemies) {
          if (!e.alive) continue;
          const dx = p.x - e.x;
          const dy = p.y - e.y;
          const d = Math.hypot(dx, dy);
          if (d > p.r + e.r + 4 && d < 140) {
            const pull = (1 - d / 140) * (e.kind === 'boss' ? 80 : e.kind === 'block' ? 160 : 280);
            e.vx += (dx / d) * pull * subDt;
            e.vy += (dy / d) * pull * subDt;
          }
        }
      }
    }

    // Move pucks
    for (const p of pucks) {
      p.tetherCooldown = Math.max(0, p.tetherCooldown - subDt);
      const oldX = p.x;
      const oldY = p.y;
      p.x += p.vx * subDt;
      p.y += p.vy * subDt;

      // Ember Trail upgrade
      if (this.has('trail') && p.kind !== 'mini') {
        const moved = dist(oldX, oldY, p.x, p.y);
        p.distSinceEmber += moved;
        if (p.distSinceEmber >= 36 && Math.hypot(p.vx, p.vy) > 65) {
          p.distSinceEmber = 0;
          if (this.embers.length >= 18) this.embers.shift();
          this.embers.push({
            id: this.nextEntityId++,
            x: p.x,
            y: p.y,
            r: 5.5,
            life: 0,
            maxLife: 10,
            alive: true,
          });
        }
      }

      // Damping
      const drag = p.kind === 'mini' ? Math.pow(0.24, subDt) : Math.pow(dampBase, subDt);
      p.vx *= drag;
      p.vy *= drag;
      if (Math.hypot(p.vx, p.vy) < 8) {
        p.vx = 0;
        p.vy = 0;
      }

      // Walls (with Warp Walls upgrade support)
      this.resolvePuckWalls(p);

      // Bumpers
      for (const b of this.bumpers) {
        this.resolvePuckBumper(p, b);
      }

      // Boss rotating shields
      for (const e of this.enemies) {
        if (e.kind === 'boss' && e.alive) {
          for (const sh of this.getBossShieldPositions(e)) {
            const dx = p.x - sh.x;
            const dy = p.y - sh.y;
            const d = Math.hypot(dx, dy);
            const minD = p.r + sh.r;
            if (d < minD) {
              const nx = d > 1e-4 ? dx / d : 0;
              const ny = d > 1e-4 ? dy / d : 1;
              p.x = sh.x + nx * (minD + 0.5);
              p.y = sh.y + ny * (minD + 0.5);
              const vn = p.vx * nx + p.vy * ny;
              if (vn < 0) {
                p.vx -= 2.02 * vn * nx;
                p.vy -= 2.02 * vn * ny;
                this.onBumperStyleBounce(p, sh.x, sh.y, nx, ny);
              }
            }
          }
        }
      }

      // Pop Gems
      for (const g of this.gems) {
        if (!g.alive) continue;
        if (dist(p.x, p.y, g.x, g.y) < p.r + g.r) {
          this.popGem(g);
        }
      }

      // Enemies
      for (const e of this.enemies) {
        if (!e.alive) continue;
        this.resolvePuckEnemy(p, e);
      }
    }

    // Move sliding enemies & chain bump
    for (let i = 0; i < this.enemies.length; i++) {
      const e = this.enemies[i];
      if (!e.alive) continue;
      e.x += e.vx * subDt;
      e.y += e.vy * subDt;
      const eDrag = Math.pow(this.shotTime > SOFT_DAMP_START ? 0.05 : 0.09, subDt);
      e.vx *= eDrag;
      e.vy *= eDrag;
      if (Math.hypot(e.vx, e.vy) < 8) {
        e.vx = 0;
        e.vy = 0;
      }

      // Enemy vs walls
      const minX = ARENA.x + e.r;
      const maxX = ARENA.x + ARENA.w - e.r;
      const minY = ARENA.y + e.r;
      const maxY = ARENA.y + ARENA.h - e.r;
      if (e.x < minX) {
        e.x = minX;
        e.vx = Math.abs(e.vx) * 0.72;
      } else if (e.x > maxX) {
        e.x = maxX;
        e.vx = -Math.abs(e.vx) * 0.72;
      }
      if (e.y < minY) {
        e.y = minY;
        e.vy = Math.abs(e.vy) * 0.72;
      } else if (e.y > maxY) {
        e.y = maxY;
        e.vy = -Math.abs(e.vy) * 0.72;
      }

      // Enemy vs bumpers
      for (const b of this.bumpers) {
        this.resolveCircleRectSimple(e, b, 0.7);
      }

      // Enemy vs Ember dots
      for (const em of this.embers) {
        if (!em.alive) continue;
        if (dist(e.x, e.y, em.x, em.y) < e.r + em.r + 5) {
          em.alive = false;
          this.events.onEmberPop?.(em.x, em.y);
          this.addRing(em.x, em.y, 4, 24, PALETTE.coral, 0.24, 2.5);
          this.damageEnemy(e, 1, 0, 0, 'ember');
        }
      }
    }

    // Enemy vs Enemy collisions (+ Domino Bump upgrade!)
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
        if (d < minD) {
          const nx = d > 1e-4 ? dx / d : 1;
          const ny = d > 1e-4 ? dy / d : 0;
          const overlap = minD - d;
          a.x -= nx * overlap * 0.5;
          a.y -= ny * overlap * 0.5;
          b.x += nx * overlap * 0.5;
          b.y += ny * overlap * 0.5;

          const rvx = b.vx - a.vx;
          const rvy = b.vy - a.vy;
          const vn = rvx * nx + rvy * ny;
          if (vn < 0) {
            const imp = -0.86 * vn;
            a.vx -= imp * nx;
            a.vy -= imp * ny;
            b.vx += imp * nx;
            b.vy += imp * ny;

            if (this.has('chain_bump')) {
              const spdA = Math.hypot(a.vx, a.vy);
              const spdB = Math.hypot(b.vx, b.vy);
              const key = `${a.id}:${b.id}`;
              if ((spdA > 70 || spdB > 70) && !this.chainCooldowns.has(key)) {
                this.chainCooldowns.set(key, 0.22);
                const victim = spdA >= spdB ? b : a;
                this.damageEnemy(victim, 1, 0, 0, 'chain');
              }
            }
          }
        }
      }
    }
  }

  private resolvePuckWalls(p: Puck): void {
    const warp = this.has('warp_walls');
    const minX = ARENA.x + p.r;
    const maxX = ARENA.x + ARENA.w - p.r;
    const minY = ARENA.y + p.r;
    const maxY = ARENA.y + ARENA.h - p.r;

    if (warp) {
      if (p.x < ARENA.x - 1) {
        this.addRing(ARENA.x + 2, p.y, 6, 26, PALETTE.plum, 0.28, 2.5);
        p.x = ARENA.x + ARENA.w - 3;
        this.addRing(p.x, p.y, 6, 26, PALETTE.plum, 0.28, 2.5);
        this.events.onWallBounce?.(p.x, p.y, Math.hypot(p.vx, p.vy), true);
        this.triggerFirstBounceSplit(p, -1, 0);
      } else if (p.x > ARENA.x + ARENA.w + 1) {
        this.addRing(ARENA.x + ARENA.w - 2, p.y, 6, 26, PALETTE.plum, 0.28, 2.5);
        p.x = ARENA.x + 3;
        this.addRing(p.x, p.y, 6, 26, PALETTE.plum, 0.28, 2.5);
        this.events.onWallBounce?.(p.x, p.y, Math.hypot(p.vx, p.vy), true);
        this.triggerFirstBounceSplit(p, 1, 0);
      }
    } else {
      if (p.x < minX) {
        p.x = minX;
        p.vx = Math.abs(p.vx) * 0.91;
        this.onWallHit(p, ARENA.x, p.y, 1, 0);
      } else if (p.x > maxX) {
        p.x = maxX;
        p.vx = -Math.abs(p.vx) * 0.91;
        this.onWallHit(p, ARENA.x + ARENA.w, p.y, -1, 0);
      }
    }

    if (p.y < minY) {
      p.y = minY;
      p.vy = Math.abs(p.vy) * 0.91;
      this.onWallHit(p, p.x, ARENA.y, 0, 1);
    } else if (p.y > maxY) {
      p.y = maxY;
      p.vy = -Math.abs(p.vy) * 0.91;
      this.onWallHit(p, p.x, ARENA.y + ARENA.h, 0, -1);
    }
  }

  private onWallHit(p: Puck, hx: number, hy: number, nx: number, ny: number): void {
    p.bounces++;
    p.squash = 0.26;
    p.squashAngle = Math.atan2(ny, nx);
    const spd = Math.hypot(p.vx, p.vy);
    this.events.onWallBounce?.(hx, hy, spd, false);

    this.triggerFirstBounceSplit(p, nx, ny);

    // Wall Beam upgrade
    if (this.has('bounce_beam') && p.kind !== 'mini' && p.wallBeams < 4 && spd > 90) {
      p.wallBeams++;
      const endX = nx !== 0 ? (nx > 0 ? ARENA.x + ARENA.w : ARENA.x) : hx;
      const endY = ny !== 0 ? (ny > 0 ? ARENA.y + ARENA.h : ARENA.y) : hy;
      this.fireBeam(hx, hy, endX, endY);
    }
  }

  private fireBeam(x1: number, y1: number, x2: number, y2: number): void {
    this.addBeam(x1, y1, x2, y2, PALETTE.ochre, 9);
    this.events.onBeam?.(x1, y1, x2, y2);
    const dx = x2 - x1;
    const dy = y2 - y1;
    const len2 = dx * dx + dy * dy;
    if (len2 < 1) return;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const t = clamp(((e.x - x1) * dx + (e.y - y1) * dy) / len2, 0, 1);
      const cx = x1 + dx * t;
      const cy = y1 + dy * t;
      if (dist(e.x, e.y, cx, cy) <= e.r + 10) {
        this.damageEnemy(e, 1, 0, 0, 'beam');
      }
    }
  }

  private triggerFirstBounceSplit(p: Puck, nx: number, ny: number): void {
    if (!this.has('split_pop') || p.kind !== 'player' || p.splitDone) return;
    p.splitDone = true;
    const baseAngle = Math.atan2(p.vy, p.vx);
    const baseSpd = clamp(Math.hypot(p.vx, p.vy) * 0.92, 260, MAX_SHOT_SPEED * 0.85);
    const offsets = [-0.55, 0.55];
    for (const off of offsets) {
      const a = baseAngle + off;
      this.miniPucks.push({
        x: p.x + nx * 3,
        y: p.y + ny * 3,
        vx: Math.cos(a) * baseSpd,
        vy: Math.sin(a) * baseSpd,
        r: MINI_PUCK_R,
        kind: 'mini',
        active: true,
        bounces: 0,
        wallBeams: 0,
        splitDone: true,
        squash: 0.25,
        squashAngle: a,
        tetherCooldown: 0,
        distSinceEmber: 0,
      });
    }
    this.events.onSplit?.(p.x, p.y);
  }

  private resolvePuckBumper(p: Puck, b: Bumper): void {
    const closestX = clamp(p.x, b.x, b.x + b.w);
    const closestY = clamp(p.y, b.y, b.y + b.h);
    let dx = p.x - closestX;
    let dy = p.y - closestY;
    let d = Math.hypot(dx, dy);
    if (d >= p.r) return;

    let nx = 0;
    let ny = -1;
    if (d < 1e-4) {
      // Center inside bumper fallback: push out shallowest side
      const left = p.x - b.x;
      const right = b.x + b.w - p.x;
      const top = p.y - b.y;
      const bottom = b.y + b.h - p.y;
      const m = Math.min(left, right, top, bottom);
      if (m === left) {
        nx = -1;
        ny = 0;
        p.x = b.x - p.r - 0.5;
      } else if (m === right) {
        nx = 1;
        ny = 0;
        p.x = b.x + b.w + p.r + 0.5;
      } else if (m === top) {
        nx = 0;
        ny = -1;
        p.y = b.y - p.r - 0.5;
      } else {
        nx = 0;
        ny = 1;
        p.y = b.y + b.h + p.r + 0.5;
      }
    } else {
      nx = dx / d;
      ny = dy / d;
      p.x = closestX + nx * (p.r + 0.5);
      p.y = closestY + ny * (p.r + 0.5);
    }

    const vn = p.vx * nx + p.vy * ny;
    if (vn < 0) {
      const rest = this.has('pinball') ? 1.18 : 1.04;
      p.vx -= (1 + rest) * vn * nx;
      p.vy -= (1 + rest) * vn * ny;
      b.pulse = 1;
      this.onBumperStyleBounce(p, closestX, closestY, nx, ny);
    }
  }

  private onBumperStyleBounce(p: Puck, hx: number, hy: number, nx: number, ny: number): void {
    p.bounces++;
    p.squash = 0.3;
    p.squashAngle = Math.atan2(ny, nx);
    const isPinball = this.has('pinball');
    if (isPinball) {
      const spd = Math.hypot(p.vx, p.vy);
      const boosted = Math.min(MAX_SHOT_SPEED * 1.18, Math.max(spd * 1.14, 420));
      if (spd > 1e-3) {
        p.vx = (p.vx / spd) * boosted;
        p.vy = (p.vy / spd) * boosted;
      }
      this.addRing(hx, hy, 8, 56, PALETTE.gold, 0.28, 3);
      for (const e of this.enemies) {
        if (!e.alive) continue;
        if (dist(hx, hy, e.x, e.y) <= e.r + 56) {
          this.damageEnemy(e, 1, 0, 0, 'pinball');
        }
      }
    }
    this.events.onBumperHit?.(hx, hy, isPinball);
    this.triggerFirstBounceSplit(p, nx, ny);
  }

  private resolveCircleRectSimple(e: { x: number; y: number; vx: number; vy: number; r: number }, b: Bumper, rest = 0.7): void {
    const cx = clamp(e.x, b.x, b.x + b.w);
    const cy = clamp(e.y, b.y, b.y + b.h);
    const dx = e.x - cx;
    const dy = e.y - cy;
    const d = Math.hypot(dx, dy);
    if (d >= e.r || d < 1e-4) return;
    const nx = dx / d;
    const ny = dy / d;
    e.x = cx + nx * (e.r + 0.5);
    e.y = cy + ny * (e.r + 0.5);
    const vn = e.vx * nx + e.vy * ny;
    if (vn < 0) {
      e.vx -= (1 + rest) * vn * nx;
      e.vy -= (1 + rest) * vn * ny;
    }
  }

  private resolvePuckEnemy(p: Puck, e: SlingEnemy): void {
    const dx = e.x - p.x;
    const dy = e.y - p.y;
    const d = Math.hypot(dx, dy);
    const minD = p.r + e.r;
    if (d >= minD) return;

    const nx = d > 1e-4 ? dx / d : 0;
    const ny = d > 1e-4 ? dy / d : -1;
    const overlap = minD - d;
    p.x -= nx * overlap * 0.65;
    p.y -= ny * overlap * 0.65;
    e.x += nx * overlap * 0.35;
    e.y += ny * overlap * 0.35;

    const rvx = p.vx - e.vx;
    const rvy = p.vy - e.vy;
    const vn = rvx * nx + rvy * ny;
    if (vn > 0) {
      const heavy = e.kind === 'boss' ? 0.25 : e.kind === 'block' ? 0.55 : 0.95;
      const bounceRest = e.kind === 'block' ? 1.04 : 0.88;
      p.vx -= (1 + bounceRest * 0.72) * vn * nx;
      p.vy -= (1 + bounceRest * 0.72) * vn * ny;
      p.squash = 0.28;
      p.squashAngle = Math.atan2(ny, nx);

      const knock = clamp(vn * 0.92, 130, 420) * heavy;
      this.damageEnemy(e, 1, nx * knock, ny * knock, p.kind);

      // Snap Tether upgrade
      if (this.has('tether') && p.tetherCooldown <= 0) {
        p.tetherCooldown = 0.08;
        this.triggerTetherZap(e);
      }
    }
  }

  private triggerTetherZap(source: SlingEnemy): void {
    let best: SlingEnemy | null = null;
    let bestD = 165;
    for (const other of this.enemies) {
      if (!other.alive || other.id === source.id) continue;
      const d = dist(source.x, source.y, other.x, other.y);
      if (d < bestD) {
        bestD = d;
        best = other;
      }
    }
    if (best) {
      this.addTether(source.x, source.y, best.x, best.y, PALETTE.ochre);
      this.events.onZap?.(source.x, source.y, best.x, best.y);
      this.damageEnemy(best, 1, 0, 0, 'tether');
    }
  }

  private popGem(g: PopGem): void {
    g.alive = false;
    const combo = this.nextCombo();
    this.addRing(g.x, g.y, 8, 74, PALETTE.gold, 0.36, 3.5);
    this.events.onGemPop?.(g.x, g.y, combo);
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const d = dist(g.x, g.y, e.x, e.y);
      if (d <= e.r + 74) {
        const dx = e.x - g.x;
        const dy = e.y - g.y;
        const len = Math.hypot(dx, dy) || 1;
        this.damageEnemy(e, 1, (dx / len) * 180, (dy / len) * 180, 'gem');
      }
    }
  }

  private damageEnemy(e: SlingEnemy, dmg: number, knockX: number, knockY: number, _source: string): void {
    if (!e.alive) return;
    e.hp = Math.max(0, e.hp - dmg);
    e.vx += knockX;
    e.vy += knockY;
    e.hitFlash = 1;
    e.squash = 0.3;
    const combo = this.nextCombo();

    if (e.hp <= 0) {
      e.alive = false;
      this.defeatedCount++;
      this.events.onEnemyPop?.(e.x, e.y, e, combo);

      if (e.kind === 'splitter' && !e.isMini) {
        const baseA = this.rng.range(0, Math.PI);
        for (const sign of [-1, 1]) {
          const a = baseA + (sign > 0 ? 0 : Math.PI);
          const sx = clamp(e.x + Math.cos(a) * 18, ARENA.x + 22, ARENA.x + ARENA.w - 22);
          const sy = clamp(e.y + Math.sin(a) * 18, ARENA.y + 22, ARENA.y + ARENA.h - 22);
          this.pendingSpawnQueue.push({
            kind: 'orb',
            x: sx,
            y: sy,
            vx: Math.cos(a) * 110,
            vy: Math.sin(a) * 110,
            isMini: true,
          });
        }
      }
    } else {
      this.events.onEnemyHit?.(e.x, e.y, e, combo);
    }
  }

  private flushSpawnQueue(): void {
    while (this.pendingSpawnQueue.length > 0) {
      const s = this.pendingSpawnQueue.shift()!;
      this.enemies.push({
        id: this.nextEntityId++,
        kind: s.kind,
        x: s.x,
        y: s.y,
        vx: s.vx,
        vy: s.vy,
        r: s.isMini ? 11.5 : 15.5,
        hp: s.isMini ? 1 : 2,
        maxHp: s.isMini ? 1 : 2,
        isMini: s.isMini,
        hitFlash: 0.4,
        squash: 0.35,
        angle: 0,
        telegraph: 'none',
        aimX: 0,
        aimY: 1,
        bossStep: 0,
        shieldAngle: 0,
        shieldOrbitR: 0,
        shieldR: 0,
        alive: true,
      });
    }
  }

  private settleShot(): void {
    this.player.vx = 0;
    this.player.vy = 0;
    this.miniPucks = [];
    const echoPos = this.echoPuck && this.echoPuck.active ? { x: this.echoPuck.x, y: this.echoPuck.y } : null;
    this.echoPuck = null;
    this.echoSpawnDelay = -1;
    for (const e of this.enemies) {
      e.vx = 0;
      e.vy = 0;
    }

    // Rest Wave upgrade: stopping unleashes a push-and-pop ring!
    if (this.has('shockwave')) {
      this.triggerShockwave(this.player.x, this.player.y, 88);
      if (echoPos) {
        this.triggerShockwave(echoPos.x, echoPos.y, 72);
      }
    }

    this.flushSpawnQueue();

    if (this.livingEnemies().length === 0) {
      this.phase = 'room_clear';
      this.roomClearTimer = 0;
      this.events.onRoomClear?.(this.roomIndex);
      return;
    }

    // Prepare enemy turn
    this.prepareEnemyTurn();
  }

  private triggerShockwave(x: number, y: number, radius: number): void {
    this.addRing(x, y, 10, radius, PALETTE.coral, 0.38, 4);
    this.events.onShockwave?.(x, y, radius);
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = e.x - x;
      const dy = e.y - y;
      const d = Math.hypot(dx, dy);
      if (d <= e.r + radius) {
        const nx = d > 1e-4 ? dx / d : 0;
        const ny = d > 1e-4 ? dy / d : -1;
        e.x = clamp(e.x + nx * 24, ARENA.x + e.r, ARENA.x + ARENA.w - e.r);
        e.y = clamp(e.y + ny * 24, ARENA.y + e.r, ARENA.y + ARENA.h - e.r);
        this.damageEnemy(e, 1, 0, 0, 'shockwave');
      }
    }
  }

  private prepareEnemyTurn(): void {
    this.phase = 'enemy_turn';
    this.enemyTurnTimer = 0;
    this.enemyTurnDuration = 0.42;
    this.enemyTurnHurtDone = false;
    this.enemySteps = [];
    this.gravityPullTimer = this.has('gravity_well') ? 0.18 : 0;

    if (this.has('gravity_well')) {
      this.addRing(this.player.x, this.player.y, 130, 26, PALETTE.plum, 0.34, 2.5);
      for (const e of this.enemies) {
        if (!e.alive) continue;
        const dx = this.player.x - e.x;
        const dy = this.player.y - e.y;
        const d = Math.hypot(dx, dy);
        const minSafe = PLAYER_R + e.r + 22;
        if (d > minSafe && d < 165) {
          const pull = Math.min(d - minSafe, e.kind === 'boss' ? 18 : 42);
          e.x += (dx / d) * pull;
          e.y += (dy / d) * pull;
        }
      }
    }

    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = this.player.x - e.x;
      const dy = this.player.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      const nx = dx / d;
      const ny = dy / d;

      if (e.kind === 'boss') {
        const mode = e.bossStep % 3;
        e.bossStep++;
        if (mode === 0) {
          this.enemySteps.push({
            enemyId: e.id,
            startX: e.x,
            startY: e.y,
            targetX: e.x,
            targetY: e.y,
            action: 'wave',
            waveFired: false,
            hitPlayerChecked: false,
          });
        } else if (mode === 1) {
          const step = Math.min(28, Math.max(0, d - (PLAYER_R + e.r + 36)));
          this.enemySteps.push({
            enemyId: e.id,
            startX: e.x,
            startY: e.y,
            targetX: clamp(e.x + nx * step, ARENA.x + e.r + 24, ARENA.x + ARENA.w - e.r - 24),
            targetY: clamp(e.y + ny * step, ARENA.y + e.r + 24, ARENA.y + ARENA.h - e.r - 24),
            action: 'summon',
            waveFired: false,
            hitPlayerChecked: false,
          });
        } else {
          const chargeDist = Math.min(92, Math.max(0, d - 16));
          this.enemySteps.push({
            enemyId: e.id,
            startX: e.x,
            startY: e.y,
            targetX: clamp(e.x + e.aimX * chargeDist, ARENA.x + e.r + 12, ARENA.x + ARENA.w - e.r - 12),
            targetY: clamp(e.y + e.aimY * chargeDist, ARENA.y + e.r + 12, ARENA.y + ARENA.h - e.r - 12),
            action: 'charge',
            waveFired: false,
            hitPlayerChecked: false,
          });
        }
      } else if (e.kind === 'dart' && e.telegraph === 'charge') {
        const tx = clamp(e.x + e.aimX * 150, ARENA.x + e.r + 4, ARENA.x + ARENA.w - e.r - 4);
        const ty = clamp(e.y + e.aimY * 150, ARENA.y + e.r + 4, ARENA.y + ARENA.h - e.r - 4);
        this.enemySteps.push({
          enemyId: e.id,
          startX: e.x,
          startY: e.y,
          targetX: tx,
          targetY: ty,
          action: 'charge',
          waveFired: false,
          hitPlayerChecked: false,
        });
      } else {
        const moveDist = e.kind === 'block' ? 18 : e.kind === 'splitter' ? 30 : e.isMini ? 38 : 42;
        const tx = clamp(e.x + nx * moveDist, ARENA.x + e.r + 4, ARENA.x + ARENA.w - e.r - 4);
        const ty = clamp(e.y + ny * moveDist, ARENA.y + e.r + 4, ARENA.y + ARENA.h - e.r - 4);
        this.enemySteps.push({
          enemyId: e.id,
          startX: e.x,
          startY: e.y,
          targetX: tx,
          targetY: ty,
          action: 'move',
          waveFired: false,
          hitPlayerChecked: false,
        });
      }
    }
  }

  private stepEnemyTurn(dt: number): void {
    this.enemyTurnTimer += dt;
    const t = clamp(this.enemyTurnTimer / this.enemyTurnDuration, 0, 1);
    const ease = easeOutCubic(t);

    for (const s of this.enemySteps) {
      const e = this.enemies.find((en) => en.id === s.enemyId && en.alive);
      if (!e) continue;

      if (s.action === 'wave' && t >= 0.45 && !s.waveFired) {
        s.waveFired = true;
        const waveR = 128;
        this.addRing(e.x, e.y, 26, waveR, PALETTE.coral, 0.42, 4.5);
        this.events.onBossWave?.(e.x, e.y, waveR);
        const d = dist(e.x, e.y, this.player.x, this.player.y);
        if (d <= waveR) {
          this.hurtPlayer(e.x, e.y);
        }
      } else if (s.action === 'summon' && t >= 0.65 && !s.waveFired) {
        s.waveFired = true;
        if (this.livingEnemies().length < 4) {
          const a = this.rng.range(0, Math.PI * 2);
          const sx = clamp(e.x + Math.cos(a) * 68, ARENA.x + 28, ARENA.x + ARENA.w - 28);
          const sy = clamp(e.y + Math.sin(a) * 68, ARENA.y + 28, ARENA.y + ARENA.h - 28);
          this.pendingSpawnQueue.push({ kind: 'orb', x: sx, y: sy, vx: 0, vy: 0, isMini: true });
          this.addRing(sx, sy, 4, 22, PALETTE.coral, 0.28, 2.5);
        }
      }

      const oldX = e.x;
      const oldY = e.y;
      e.x = lerp(s.startX, s.targetX, ease);
      e.y = lerp(s.startY, s.targetY, ease);

      // Push enemy away from bumpers gently during movement
      for (const b of this.bumpers) {
        const cx = clamp(e.x, b.x, b.x + b.w);
        const cy = clamp(e.y, b.y, b.y + b.h);
        const dx = e.x - cx;
        const dy = e.y - cy;
        const d = Math.hypot(dx, dy);
        if (d < e.r && d > 1e-4) {
          e.x = cx + (dx / d) * (e.r + 0.5);
          e.y = cy + (dy / d) * (e.r + 0.5);
        }
      }

      // Check ember stepping during enemy turn
      for (const em of this.embers) {
        if (!em.alive) continue;
        if (dist(e.x, e.y, em.x, em.y) < e.r + em.r + 4) {
          em.alive = false;
          this.events.onEmberPop?.(em.x, em.y);
          this.addRing(em.x, em.y, 4, 24, PALETTE.coral, 0.24, 2.5);
          this.damageEnemy(e, 1, 0, 0, 'ember');
        }
      }

      // Enemy contacts player
      if (e.alive && dist(e.x, e.y, this.player.x, this.player.y) < e.r + this.player.r + 2) {
        this.hurtPlayer(e.x, e.y);
        // Nudge enemy back slightly so it doesn't stay glued on player
        const dx = oldX - this.player.x;
        const dy = oldY - this.player.y;
        const d = Math.hypot(dx, dy) || 1;
        e.x = clamp(this.player.x + (dx / d) * (e.r + this.player.r + 14), ARENA.x + e.r, ARENA.x + ARENA.w - e.r);
        e.y = clamp(this.player.y + (dy / d) * (e.r + this.player.r + 14), ARENA.y + e.r, ARENA.y + ARENA.h - e.r);
      }
    }

    this.flushSpawnQueue();

    if (t >= 1) {
      if (this.hp <= 0) {
        this.phase = 'ended';
        this.events.onRunEnd?.(false);
        return;
      }
      if (this.livingEnemies().length === 0) {
        this.phase = 'room_clear';
        this.roomClearTimer = 0;
        this.events.onRoomClear?.(this.roomIndex);
        return;
      }
      this.updateTelegraphs();
      this.phase = 'aim';
    }
  }

  private hurtPlayer(fromX: number, fromY: number): void {
    if (this.enemyTurnHurtDone || this.hp <= 0) return;
    this.enemyTurnHurtDone = true;
    this.hp = Math.max(0, this.hp - 1);
    this.playerHitFlash = 1;
    const dx = this.player.x - fromX;
    const dy = this.player.y - fromY;
    const d = Math.hypot(dx, dy) || 1;
    this.player.x = clamp(this.player.x + (dx / d) * 24, ARENA.x + PLAYER_R, ARENA.x + ARENA.w - PLAYER_R);
    this.player.y = clamp(this.player.y + (dy / d) * 24, ARENA.y + PLAYER_R, ARENA.y + ARENA.h - PLAYER_R);
    this.events.onPlayerHurt?.(this.player.x, this.player.y);
  }

  private updateTelegraphs(): void {
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = this.player.x - e.x;
      const dy = this.player.y - e.y;
      const d = Math.hypot(dx, dy) || 1;
      e.aimX = dx / d;
      e.aimY = dy / d;
      if (e.kind === 'dart') {
        e.telegraph = 'charge';
        e.angle = Math.atan2(dy, dx);
      } else if (e.kind === 'boss') {
        const nextMode = e.bossStep % 3;
        e.telegraph = nextMode === 0 ? 'wave' : nextMode === 1 ? 'summon' : 'charge';
      } else {
        e.telegraph = 'none';
      }
    }
  }

  private finishRoomClear(): void {
    // Victory on Room 6 (index 5)
    if (this.roomIndex >= TOTAL_ROOMS - 1) {
      this.phase = 'ended';
      this.events.onRunEnd?.(true);
      return;
    }

    // Mid-run cozy heal after Room 3 (index 2)
    let subtitle: string | undefined;
    if (this.roomIndex === 2 && this.hp < this.maxHp) {
      this.hp = Math.min(this.maxHp, this.hp + 1);
      subtitle = '+1 Heart restored · Pick a new twist';
      this.events.onHeal?.(this.player.x, this.player.y);
    }

    const pool = SLING_UPGRADES.filter((u) => !this.upgradeSet.has(u.id));
    const choices = this.rng.shuffle(pool).slice(0, 3);
    if (choices.length === 0) {
      this.roomIndex++;
      this.loadRoom(this.roomIndex);
      return;
    }

    this.phase = 'offer';
    this.events.onOfferUpgrades?.(choices, subtitle);
  }

  hasNaN(): boolean {
    const bad = (n: number) => !Number.isFinite(n);
    if (bad(this.player.x) || bad(this.player.y) || bad(this.player.vx) || bad(this.player.vy)) return true;
    if (this.echoPuck && (bad(this.echoPuck.x) || bad(this.echoPuck.y) || bad(this.echoPuck.vx) || bad(this.echoPuck.vy))) {
      return true;
    }
    for (const m of this.miniPucks) {
      if (bad(m.x) || bad(m.y) || bad(m.vx) || bad(m.vy)) return true;
    }
    for (const e of this.enemies) {
      if (bad(e.x) || bad(e.y) || bad(e.vx) || bad(e.vy)) return true;
    }
    return false;
  }
}

const SLING_LEGEND: LegendItem[] = [
  { shape: 'player', color: PALETTE.player, label: 'Puck', desc: 'Pull back & release to sling.' },
  { shape: 'circle', color: PALETTE.coral, label: 'Orb', desc: '2 HP · Nudges toward you.' },
  { shape: 'square', color: PALETTE.slate, label: 'Block', desc: '3 HP · Sturdy slow bumper.' },
  { shape: 'triangle', color: PALETTE.ochre, label: 'Dart', desc: '2 HP · Telegraphs then dashes.' },
  { shape: 'diamond', color: PALETTE.plum, label: 'Splitter', desc: '2 HP · Splits into 2 mini-orbs.' },
  { shape: 'hexagon', color: PALETTE.plum, label: 'Boss', desc: '14 HP · Rotating shields & waves.' },
  { shape: 'star', color: PALETTE.gold, label: 'Pop Gem', desc: 'Confetti burst + ring damage.' },
];

export class SlingGame implements GamePrototype {
  readonly id = 'sling' as const;
  readonly name = 'SLING';
  readonly subtitle = 'Slingshot Billiards';
  readonly controlSummary = 'Drag anywhere on the board to pull back & aim. Release to launch.';
  readonly chillFactor = 'Turn-based & unhurried — line up cozy bank shots at your own pace.';
  readonly legend = SLING_LEGEND;

  private canvasCtrl: CanvasController | null = null;
  private callbacks: GameCallbacks | null = null;
  private sim: SlingSim;
  private particles = new ParticleSystem();
  private shake = new ScreenShake();
  private hitstop = new Hitstop();

  private rafId = 0;
  private lastTs = 0;
  private paused = false;
  private mounted = false;

  // Pointer drag aiming
  private dragging = false;
  private dragPointerId: number | null = null;
  private dragStart = { x: 0, y: 0 };
  private dragCurr = { x: 0, y: 0 };

  private onPointerDownBound = (e: PointerEvent) => this.handlePointerDown(e);
  private onPointerMoveBound = (e: PointerEvent) => this.handlePointerMove(e);
  private onPointerUpBound = (e: PointerEvent) => this.handlePointerUp(e);

  constructor() {
    this.sim = new SlingSim({
      onWallBounce: (x, y, speed, warp) => {
        if (warp) {
          this.particles.burst(x, y, PALETTE.plum, 8, 95, 3, 0.35);
          sound.playDash();
        } else if (speed > 80) {
          this.particles.burst(x, y, PALETTE.wallHighlight, 5, 70, 2.5, 0.25);
          sound.playBounce();
        }
      },
      onBumperHit: (x, y, pinball) => {
        if (pinball) {
          this.particles.burst(x, y, PALETTE.gold, 12, 160, 3.5, 0.38);
          this.shake.trigger(2.2);
          sound.playCombo(4);
        } else {
          this.particles.burst(x, y, PALETTE.slate, 6, 90, 2.5, 0.28);
          sound.playBounce();
        }
      },
      onEnemyHit: (x, y, enemy, combo) => {
        this.particles.burst(x, y, this.enemyColor(enemy), 7, 110, 3, 0.32);
        this.shake.trigger(1.8);
        this.hitstop.trigger(24);
        sound.playHit(Math.min(1, 0.45 + combo * 0.08));
      },
      onEnemyPop: (x, y, enemy, combo) => {
        this.particles.burst(x, y, this.enemyColor(enemy), 15, 165, 4, 0.48);
        this.particles.ring(x, y, enemy.r * 0.6, enemy.r + 22, this.enemyColor(enemy), 0.3, 3);
        if (combo >= 2) {
          this.particles.label(x, y - 10, `${combo}x`, PALETTE.ink, 14, 0.55);
        }
        this.shake.trigger(3.2);
        this.hitstop.trigger(38);
        sound.playPop(combo - 1);
        this.emitHud();
      },
      onGemPop: (x, y, combo) => {
        this.particles.confetti(x, y, [PALETTE.gold, PALETTE.coral, PALETTE.playerLight, PALETTE.plum], 18);
        this.particles.label(x, y - 14, 'POP!', PALETTE.gold, 15, 0.65);
        this.shake.trigger(2.8);
        this.hitstop.trigger(34);
        sound.playCombo(combo + 1);
      },
      onShockwave: (x, y) => {
        this.particles.burst(x, y, PALETTE.coral, 10, 140, 3, 0.35);
        this.shake.trigger(2.6);
        sound.playDash();
      },
      onZap: (x1, y1, x2, y2) => {
        this.particles.burst(x2, y2, PALETTE.ochre, 6, 95, 2.5, 0.25);
        sound.playCombo(6);
      },
      onBeam: () => {
        sound.playDash();
      },
      onEmberPop: (x, y) => {
        this.particles.burst(x, y, PALETTE.coral, 8, 105, 3, 0.3);
        sound.playPop(2);
      },
      onSplit: (x, y) => {
        this.particles.burst(x, y, PALETTE.playerLight, 10, 120, 3, 0.32);
        sound.playCombo(3);
      },
      onPlayerHurt: (x, y) => {
        this.particles.burst(x, y, PALETTE.coral, 12, 130, 3.5, 0.42);
        this.shake.trigger(4.2);
        this.hitstop.trigger(55);
        sound.playHurt();
        this.emitHud();
      },
      onHeal: (x, y) => {
        this.particles.confetti(x, y, [PALETTE.coral, PALETTE.playerLight, PALETTE.gold], 16);
        this.particles.label(x, y - 20, '+1 HEART', PALETTE.coral, 14, 0.85);
        this.emitHud();
      },
      onBossWave: (x, y) => {
        this.particles.burst(x, y, PALETTE.coral, 12, 150, 3.5, 0.4);
        this.shake.trigger(3.0);
      },
      onRoomClear: () => {
        this.particles.confetti(WORLD_W / 2, WORLD_H / 2 - 40, [PALETTE.playerLight, PALETTE.gold, PALETTE.coral, PALETTE.slate], 26);
        sound.playRoomClear();
        this.emitHud();
      },
      onOfferUpgrades: (choices, subtitle) => {
        this.emitHud();
        this.callbacks?.onOfferUpgrades(choices, subtitle);
      },
      onRunEnd: (won) => {
        if (won) sound.playVictory();
        else sound.playGameOver();
        this.emitHud();
        this.callbacks?.onRunEnd({
          won,
          roomsCleared: won ? TOTAL_ROOMS : this.sim.roomIndex,
          totalRooms: TOTAL_ROOMS,
          defeatedCount: this.sim.defeatedCount,
          turnsOrSeconds: `${this.sim.turns} shots`,
          upgrades: this.sim.getActiveUpgradeDefs(),
          seed: this.sim.seed,
        });
      },
    });
  }

  private enemyColor(e: SlingEnemy): string {
    if (e.kind === 'block') return PALETTE.slate;
    if (e.kind === 'dart') return PALETTE.ochre;
    if (e.kind === 'splitter' || e.kind === 'boss') return PALETTE.plum;
    return PALETTE.coral;
  }

  mount(canvas: HTMLCanvasElement, callbacks: GameCallbacks): void {
    this.unmount();
    this.callbacks = callbacks;
    this.canvasCtrl = new CanvasController(canvas);
    this.mounted = true;
    this.paused = false;

    canvas.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerUpBound);

    this.lastTs = performance.now();
    this.emitHud();
    this.loop(this.lastTs);
  }

  unmount(): void {
    this.mounted = false;
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.canvasCtrl) {
      this.canvasCtrl.canvas.removeEventListener('pointerdown', this.onPointerDownBound);
      this.canvasCtrl.destroy();
      this.canvasCtrl = null;
    }
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('pointercancel', this.onPointerUpBound);
    this.dragging = false;
    this.dragPointerId = null;
  }

  startNewRun(seed?: number): void {
    this.particles.clear();
    this.hitstop.reset();
    this.dragging = false;
    this.sim.startNewRun(seed);
    this.emitHud();
  }

  applyUpgrade(id: string): void {
    sound.playUpgrade();
    this.sim.applyUpgrade(id);
    this.particles.clear();
    this.emitHud();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.dragging = false;
      this.dragPointerId = null;
    }
  }

  getDebugState(): GameDebugState {
    return {
      phase: this.sim.phase,
      room: this.sim.roomIndex + 1,
      hp: this.sim.hp,
      enemies: this.sim.livingEnemies().length,
      upgrades: this.sim.upgrades.slice(),
      turns: this.sim.turns,
      seed: this.sim.seed,
      playerX: Math.round(this.sim.player.x),
      playerY: Math.round(this.sim.player.y),
    };
  }

  private emitHud(): void {
    if (!this.callbacks) return;
    const isBoss = this.sim.roomIndex >= TOTAL_ROOMS - 1;
    const alive = this.sim.livingEnemies();
    const boss = alive.find((e) => e.kind === 'boss');
    const remainingLabel = boss ? `Boss ${boss.hp} HP` : `${alive.length} left`;
    const hintText =
      this.sim.phase === 'aim'
        ? this.sim.roomIndex === 0 && this.sim.turns === 0
          ? 'Pull back anywhere to sling'
          : 'Drag to aim bank shots'
        : this.sim.phase === 'shot'
          ? 'Rolling...'
          : this.sim.phase === 'enemy_turn'
            ? 'Board shift'
            : '';

    this.callbacks.onHudChange({
      hp: this.sim.hp,
      maxHp: this.sim.maxHp,
      room: this.sim.roomIndex + 1,
      totalRooms: TOTAL_ROOMS,
      remainingLabel,
      activeUpgrades: this.sim.getActiveUpgradeDefs(),
      hintText,
      seed: this.sim.seed,
      isBossRoom: isBoss,
    });
  }

  private handlePointerDown(e: PointerEvent): void {
    if (!this.canvasCtrl || this.paused) return;
    sound.unlock();
    if (this.sim.phase !== 'aim') return;
    const pt = this.canvasCtrl.toWorld(e.clientX, e.clientY);
    this.dragging = true;
    this.dragPointerId = e.pointerId;
    this.dragStart = pt;
    this.dragCurr = pt;
    try {
      this.canvasCtrl.canvas.setPointerCapture(e.pointerId);
    } catch {
      // Ignore synthetic pointer events
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.dragging || !this.canvasCtrl || e.pointerId !== this.dragPointerId) return;
    this.dragCurr = this.canvasCtrl.toWorld(e.clientX, e.clientY);
  }

  private handlePointerUp(e: PointerEvent): void {
    if (!this.dragging || e.pointerId !== this.dragPointerId) return;
    this.dragging = false;
    this.dragPointerId = null;
    if (this.sim.phase !== 'aim' || this.paused) return;

    const dx = this.dragStart.x - this.dragCurr.x;
    const dy = this.dragStart.y - this.dragCurr.y;
    const pull = Math.hypot(dx, dy);
    if (pull < MIN_DRAG_PX) return;

    const power = clamp((pull - MIN_DRAG_PX) / (MAX_DRAG_PX - MIN_DRAG_PX), 0.12, 1);
    const ok = this.sim.launchShot(dx, dy, power);
    if (ok) {
      sound.playDash();
      this.emitHud();
    }
  }

  private loop(ts: number): void {
    if (!this.mounted) return;
    const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;

    if (!this.paused) {
      this.particles.update(dt);
      this.shake.update(dt);
      if (!this.hitstop.consume(dt)) {
        const prevPhase = this.sim.phase;
        this.sim.step(dt);
        if (prevPhase !== this.sim.phase) {
          this.emitHud();
        }
      }
    }

    this.render();
    this.rafId = requestAnimationFrame((next) => this.loop(next));
  }

  private render(): void {
    if (!this.canvasCtrl) return;
    const ctx = this.canvasCtrl.ctx;
    ctx.save();

    // Outer warm studio paper
    ctx.fillStyle = PALETTE.paper;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle screen shake
    ctx.translate(this.shake.x, this.shake.y);

    // Arena recessed board surface
    drawArenaSurface(ctx, ARENA.x, ARENA.y, ARENA.w, ARENA.h, ARENA.r);

    // Subtle architectural dot grid & center court motif
    ctx.save();
    roundedRectPath(ctx, ARENA.x, ARENA.y, ARENA.w, ARENA.h, ARENA.r);
    ctx.clip();

    ctx.fillStyle = 'rgba(34, 37, 43, 0.06)';
    for (let y = ARENA.y + 34; y < ARENA.y + ARENA.h - 20; y += 36) {
      for (let x = ARENA.x + 28; x < ARENA.x + ARENA.w - 20; x += 36) {
        ctx.beginPath();
        ctx.arc(x, y, 1.3, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Center court hairline circle
    ctx.strokeStyle = 'rgba(34, 37, 43, 0.06)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.arc(ARENA.x + ARENA.w / 2, ARENA.y + ARENA.h / 2, 52, 0, Math.PI * 2);
    ctx.stroke();

    // Warp walls portal rails
    if (this.sim.has('warp_walls')) {
      ctx.save();
      ctx.strokeStyle = PALETTE.plum;
      ctx.lineWidth = 4;
      ctx.setLineDash([10, 8]);
      ctx.lineDashOffset = -this.sim.time * 28;
      ctx.beginPath();
      ctx.moveTo(ARENA.x + 2, ARENA.y + 24);
      ctx.lineTo(ARENA.x + 2, ARENA.y + ARENA.h - 24);
      ctx.moveTo(ARENA.x + ARENA.w - 2, ARENA.y + 24);
      ctx.lineTo(ARENA.x + ARENA.w - 2, ARENA.y + ARENA.h - 24);
      ctx.stroke();
      ctx.restore();
    }

    // Gravity well passive rings when resting
    if (this.sim.has('gravity_well') && this.sim.phase === 'aim') {
      ctx.save();
      ctx.strokeStyle = 'rgba(137, 91, 135, 0.22)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([6, 6]);
      ctx.lineDashOffset = this.sim.time * 18;
      ctx.beginPath();
      ctx.arc(this.sim.player.x, this.sim.player.y, 130, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(this.sim.player.x, this.sim.player.y, 78, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Enemy telegraphs (drawn behind entities)
    this.drawTelegraphs(ctx);

    // Visual rings from simulation
    for (const r of this.sim.rings) {
      const t = r.life / r.maxLife;
      const rad = lerp(r.startR, r.endR, easeOutCubic(t));
      ctx.save();
      ctx.globalAlpha = Math.max(0, 1 - t);
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(1, r.lineWidth * (1 - t * 0.6));
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Ember trail dots
    for (const em of this.sim.embers) {
      const pulse = 1 + Math.sin(this.sim.time * 8 + em.id) * 0.14;
      drawShadowCircle(ctx, em.x, em.y, em.r * pulse, PALETTE.coral, PALETTE.gold, 1.5, 1.5);
    }

    // Magnet visual pull lines when player is rolling
    if (this.sim.has('magnet') && this.sim.phase === 'shot') {
      const pSpd = Math.hypot(this.sim.player.vx, this.sim.player.vy);
      if (pSpd > 45) {
        ctx.save();
        ctx.strokeStyle = 'rgba(71, 118, 163, 0.35)';
        ctx.lineWidth = 1.6;
        ctx.setLineDash([4, 5]);
        for (const e of this.sim.enemies) {
          if (!e.alive) continue;
          if (dist(this.sim.player.x, this.sim.player.y, e.x, e.y) < 140) {
            ctx.beginPath();
            ctx.moveTo(this.sim.player.x, this.sim.player.y);
            ctx.lineTo(e.x, e.y);
            ctx.stroke();
          }
        }
        ctx.restore();
      }
    }

    // Bumpers
    for (const b of this.sim.bumpers) {
      const grow = b.pulse * 3;
      const fill = this.sim.has('pinball') ? '#444956' : PALETTE.wall;
      drawRoundedRect(
        ctx,
        b.x - grow / 2,
        b.y - grow / 2,
        b.w + grow,
        b.h + grow,
        b.r,
        fill,
        PALETTE.ink,
        2,
        3
      );
      // Subtle top highlight stripe
      drawRoundedRect(
        ctx,
        b.x + 5 - grow / 2,
        b.y + 4 - grow / 2,
        Math.max(4, b.w - 10 + grow),
        5,
        2.5,
        this.sim.has('pinball') ? 'rgba(229, 169, 59, 0.72)' : 'rgba(255, 255, 255, 0.16)'
      );
      if (this.sim.has('pinball')) {
        ctx.fillStyle = PALETTE.gold;
        ctx.beginPath();
        ctx.arc(b.x + 7, b.y + b.h / 2, 2.2, 0, Math.PI * 2);
        ctx.arc(b.x + b.w - 7, b.y + b.h / 2, 2.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Bonus pop-gems
    for (const g of this.sim.gems) {
      if (!g.alive) continue;
      const bob = Math.sin(g.phase) * 1.5;
      ctx.save();
      ctx.translate(g.x, g.y + bob);
      ctx.rotate(g.phase * 0.45);
      drawStar(ctx, 0, 0, g.r + 1.5, g.r * 0.52, 4, PALETTE.gold, PALETTE.ink, 1.7, -Math.PI / 2);
      ctx.fillStyle = PALETTE.white;
      ctx.beginPath();
      ctx.arc(-1.8, -1.8, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Enemies
    for (const e of this.sim.enemies) {
      if (!e.alive) continue;
      this.drawEnemy(ctx, e);
    }

    // Beams
    for (const bm of this.sim.beams) {
      const a = 1 - bm.life / bm.maxLife;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = bm.color;
      ctx.lineWidth = bm.width * a + 2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(bm.x1, bm.y1);
      ctx.lineTo(bm.x2, bm.y2);
      ctx.stroke();
      ctx.strokeStyle = PALETTE.white;
      ctx.lineWidth = Math.max(1, (bm.width * a) * 0.45);
      ctx.stroke();
      ctx.restore();
    }

    // Tethers
    for (const th of this.sim.tethers) {
      const a = 1 - th.life / th.maxLife;
      ctx.save();
      ctx.globalAlpha = a;
      ctx.strokeStyle = th.color;
      ctx.lineWidth = 3.2;
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.beginPath();
      th.points.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      ctx.restore();
    }

    // Aim trajectory preview
    if (this.dragging && this.sim.phase === 'aim') {
      this.drawAimPreview(ctx);
    }

    // Mini-pucks
    for (const m of this.sim.miniPucks) {
      if (!m.active) continue;
      this.drawPuck(ctx, m, PALETTE.playerLight, 0.96);
    }

    // Echo puck
    if (this.sim.echoPuck && this.sim.echoPuck.active) {
      this.drawPuck(ctx, this.sim.echoPuck, PALETTE.playerLight, 0.52);
    }

    // Player puck
    const playerFill = this.sim.playerHitFlash > 0.2 ? PALETTE.coral : PALETTE.player;
    this.drawPuck(ctx, this.sim.player, playerFill, 1);

    // Orbiting satellite
    if (this.sim.has('orbiter')) {
      const sat = this.sim.getOrbiterPosition();
      ctx.save();
      ctx.strokeStyle = 'rgba(30, 138, 112, 0.22)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 5]);
      ctx.beginPath();
      ctx.arc(this.sim.player.x, this.sim.player.y, 34, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      drawShadowCircle(ctx, sat.x, sat.y, sat.r, PALETTE.gold, PALETTE.ink, 1.8, 2);
    }

    // Particles & labels
    this.particles.draw(ctx);

    // Room 1 turn 1 subtle aim pill hint
    if (this.sim.phase === 'aim' && this.sim.roomIndex === 0 && this.sim.turns === 0 && !this.dragging) {
      const bob = Math.sin(this.sim.time * 3.2) * 3;
      const hx = this.sim.player.x;
      const hy = this.sim.player.y - 44 + bob;
      ctx.save();
      drawRoundedRect(ctx, hx - 70, hy - 14, 140, 26, 13, 'rgba(252, 251, 248, 0.94)', 'rgba(34, 37, 43, 0.16)', 1.5, 2);
      ctx.font = '700 11.5px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.fillStyle = PALETTE.ink;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('Drag back to sling ↓', hx, hy - 0.5);
      ctx.restore();
    }

    ctx.restore(); // end arena clip
    ctx.restore(); // end shake
  }

  private drawTelegraphs(ctx: CanvasRenderingContext2D): void {
    for (const e of this.sim.enemies) {
      if (!e.alive) continue;
      if (e.telegraph === 'charge') {
        const len = e.kind === 'boss' ? 92 : 148;
        ctx.save();
        ctx.strokeStyle = e.kind === 'boss' ? 'rgba(137, 91, 135, 0.55)' : 'rgba(217, 142, 43, 0.65)';
        ctx.lineWidth = 2.6;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(e.x + e.aimX * len, e.y + e.aimY * len);
        ctx.stroke();
        ctx.restore();
      } else if (e.telegraph === 'wave') {
        const pulse = 0.5 + 0.5 * Math.sin(this.sim.time * 4.5);
        ctx.save();
        ctx.strokeStyle = `rgba(222, 91, 70, ${0.24 + pulse * 0.22})`;
        ctx.fillStyle = `rgba(222, 91, 70, ${0.04 + pulse * 0.04})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([8, 6]);
        ctx.beginPath();
        ctx.arc(e.x, e.y, 128, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, e: SlingEnemy): void {
    const fill = e.hitFlash > 0.25 ? PALETTE.white : this.enemyColor(e);
    const sx = 1 + e.squash * 0.28;
    const sy = 1 - e.squash * 0.22;

    if (e.kind === 'boss') {
      // Draw rotating shield bumpers first
      for (const sh of this.sim.getBossShieldPositions(e)) {
        drawShadowCircle(ctx, sh.x, sh.y, sh.r, PALETTE.wall, PALETTE.ink, 2, 2.5);
        ctx.fillStyle = PALETTE.gold;
        ctx.beginPath();
        ctx.arc(sh.x, sh.y, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.scale(sx, sy);
      drawPolygon(ctx, 0, 0, e.r, 6, -Math.PI / 2, fill, PALETTE.ink, 2.5, 4);
      // Inner emblem
      drawPolygon(ctx, 0, 0, e.r * 0.5, 6, -Math.PI / 2, 'rgba(252,251,248,0.22)', undefined, 0, 0);
      // Cute determined eyes
      ctx.fillStyle = PALETTE.white;
      ctx.beginPath();
      ctx.arc(-8, -3, 3.5, 0, Math.PI * 2);
      ctx.arc(8, -3, 3.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.ink;
      ctx.beginPath();
      ctx.arc(-8 + e.aimX * 1.2, -3 + e.aimY * 1.2, 1.8, 0, Math.PI * 2);
      ctx.arc(8 + e.aimX * 1.2, -3 + e.aimY * 1.2, 1.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      drawHpDots(ctx, e.x, e.y + e.r + 12, e.hp, e.maxHp, PALETTE.coral, 'rgba(34,37,43,0.25)');
      return;
    }

    ctx.save();
    ctx.translate(e.x, e.y);
    ctx.scale(sx, sy);

    if (e.kind === 'block') {
      drawRoundedRect(ctx, -e.r, -e.r, e.r * 2, e.r * 2, 7, fill, PALETTE.ink, 2.2, 3);
      drawHpDots(ctx, 0, 2, e.hp, e.maxHp, PALETTE.white, 'rgba(34,37,43,0.28)', 2.4, 7.5);
    } else if (e.kind === 'dart') {
      ctx.rotate(e.angle);
      drawPolygon(ctx, 0, 0, e.r + 2, 3, 0, fill, PALETTE.ink, 2.2, 3);
      ctx.restore();
      drawHpDots(ctx, e.x, e.y + e.r + 8, e.hp, e.maxHp, PALETTE.ink, 'rgba(34,37,43,0.22)', 2.2, 6.5);
      return;
    } else if (e.kind === 'splitter') {
      drawDiamond(ctx, 0, 0, e.r + 2, fill, PALETTE.ink, 2.2, 3, e.angle);
      drawHpDots(ctx, 0, 0, e.hp, e.maxHp, PALETTE.white, 'rgba(34,37,43,0.28)', 2.2, 6.5);
    } else {
      drawShadowCircle(ctx, 0, 0, e.r, fill, PALETTE.ink, 2.2, 3);
      if (e.maxHp > 1) {
        drawHpDots(ctx, 0, 0, e.hp, e.maxHp, PALETTE.white, 'rgba(34,37,43,0.28)', 2.3, 6.8);
      } else {
        ctx.fillStyle = 'rgba(255,255,255,0.45)';
        ctx.beginPath();
        ctx.arc(-3.5, -3.5, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawPuck(ctx: CanvasRenderingContext2D, p: Puck, fill: string, alpha: number): void {
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.translate(p.x, p.y);
    if (p.squash > 0.01) {
      ctx.rotate(p.squashAngle);
      ctx.scale(1 - p.squash * 0.28, 1 + p.squash * 0.25);
      ctx.rotate(-p.squashAngle);
    }
    drawShadowCircle(ctx, 0, 0, p.r, fill, PALETTE.ink, p.kind === 'mini' ? 1.8 : 2.4, p.kind === 'echo' ? 1 : 3.5);
    // Crisp paper center core
    ctx.fillStyle = PALETTE.white;
    ctx.beginPath();
    ctx.arc(0, 0, p.r * 0.36, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawAimPreview(ctx: CanvasRenderingContext2D): void {
    const dx = this.dragStart.x - this.dragCurr.x;
    const dy = this.dragStart.y - this.dragCurr.y;
    const pull = Math.hypot(dx, dy);
    if (pull < MIN_DRAG_PX) return;

    const power = clamp((pull - MIN_DRAG_PX) / (MAX_DRAG_PX - MIN_DRAG_PX), 0.12, 1);
    const pts = this.sim.getPredictedPath(dx, dy, power);

    // Elastic pull tether behind puck
    const clampedPull = Math.min(MAX_DRAG_PX, pull);
    const nx = dx / pull;
    const ny = dy / pull;
    const handleX = this.sim.player.x - nx * clampedPull * 0.62;
    const handleY = this.sim.player.y - ny * clampedPull * 0.62;

    ctx.save();
    // Power ring around player
    ctx.strokeStyle = 'rgba(30, 138, 112, 0.26)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(this.sim.player.x, this.sim.player.y, this.sim.player.r + 7 + power * 10, 0, Math.PI * 2);
    ctx.stroke();

    // Band line
    ctx.strokeStyle = 'rgba(34, 37, 43, 0.38)';
    ctx.lineWidth = 3;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(this.sim.player.x, this.sim.player.y);
    ctx.lineTo(handleX, handleY);
    ctx.stroke();
    drawShadowCircle(ctx, handleX, handleY, 5.5, PALETTE.white, PALETTE.ink, 1.8, 1);

    // Dotted predicted trajectory with 1st-bounce reflection
    for (let i = 1; i < pts.length; i += 2) {
      const pt = pts[i];
      if (pt.warp) continue;
      const t = i / pts.length;
      const dotR = lerp(3.4, 1.6, t);
      ctx.globalAlpha = lerp(0.88, 0.28, t);
      ctx.fillStyle = PALETTE.player;
      ctx.beginPath();
      ctx.arc(pt.x, pt.y, dotR, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();
  }
}

// Re-export helpers for sim.ts convenience
export { easeOutBack };
