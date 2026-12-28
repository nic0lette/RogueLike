import { sound } from '../../core/audio';
import { CanvasController } from '../../core/canvas';
import {
  clamp,
  easeOutBack,
  easeOutCubic,
  Hitstop,
  lerp,
  ParticleSystem,
  ScreenShake,
} from '../../core/juice';
import {
  drawArenaSurface,
  drawArrow,
  drawDiamond,
  drawHpDots,
  drawPolygon,
  drawRoundedRect,
  drawShadowCircle,
  drawStar,
  PALETTE,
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
  computeRibbonBudget,
  extractClosedLoop,
  LoopEngine,
  PLAYER_R,
  pointInPoly,
  pointToSegmentDist,
  polyCentroid,
  polylineLength,
  RUBBER_BAND_MIN_LEN,
  TOTAL_ROOMS,
  type LoopEnemy,
  type LoopEvent,
  type Vec2,
} from './rooms';
import { LOOP_UPGRADE_MAP } from './upgrades';

interface LoopSnapAnim {
  poly: Vec2[];
  centroid: Vec2;
  color: string;
  fillColor: string;
  age: number;
  duration: number;
  isEcho?: boolean;
}

interface ArcAnim {
  points: Vec2[];
  color: string;
  age: number;
  duration: number;
}

interface RubberAnim {
  from: Vec2;
  to: Vec2;
  age: number;
  duration: number;
}

interface HopAnim {
  from: Vec2;
  to: Vec2;
  age: number;
  duration: number;
}

interface EnemyVisual {
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  moveAge: number;
  moveDur: number;
  hitFlash: number;
  spawnAge: number;
}

export class LoopGame implements GamePrototype {
  readonly id = 'loop' as const;
  readonly name = 'LOOP';
  readonly subtitle = 'Ink Lasso';
  readonly controlSummary = 'Draw a loop around foes to squish, or empty space to hop';
  readonly chillFactor = 'Turn-based · Zero rush';
  readonly legend: LegendItem[] = [
    { shape: 'player', color: PALETTE.player, label: 'Core', desc: 'Loop empty space to hop' },
    { shape: 'circle', color: PALETTE.coral, label: 'Orb', desc: 'Steps toward you each turn' },
    { shape: 'square', color: PALETTE.slate, label: 'Block', desc: 'Tougher, moves every 2nd turn' },
    { shape: 'triangle', color: PALETTE.ochre, label: 'Dart', desc: 'Aims a lane, then charges' },
    { shape: 'diamond', color: PALETTE.plum, label: 'Splitter', desc: 'Splits into 2 mini-orbs on pop' },
    { shape: 'hexagon', color: PALETTE.plum, label: 'Boss', desc: 'Wide slam lane or spawns orbs' },
    { shape: 'star', color: PALETTE.gold, label: 'Gold Pip', desc: 'Loop to splash nearby shapes' },
  ];

  private controller: CanvasController | null = null;
  private callbacks: GameCallbacks | null = null;
  private rafId: number | null = null;
  private lastTs = 0;
  private paused = false;
  private time = 0;

  private engine = new LoopEngine();
  private particles = new ParticleSystem();
  private shake = new ScreenShake();
  private hitstop = new Hitstop();

  private activePointerId: number | null = null;
  private rawStroke: Vec2[] = [];
  private isDrawing = false;

  private snapAnims: LoopSnapAnim[] = [];
  private arcAnims: ArcAnim[] = [];
  private rubberAnims: RubberAnim[] = [];
  private hopAnim: HopAnim | null = null;
  private enemyVisuals = new Map<number, EnemyVisual>();
  private playerDisplay: Vec2 = { x: ARENA.x + ARENA.w / 2, y: ARENA.y + ARENA.h - 90 };
  private playerHurtFlash = 0;
  private comboStep = 0;
  private endEmitted = false;
  private pendingOffer: UpgradeDef[] | null = null;
  private offerDelay = 0;
  private endDelay = 0;
  private roomBannerAge = 99;
  private roomBannerText = '';

  private onPointerDownBound = (e: PointerEvent) => this.handlePointerDown(e);
  private onPointerMoveBound = (e: PointerEvent) => this.handlePointerMove(e);
  private onPointerUpBound = (e: PointerEvent) => this.handlePointerUp(e);
  private onPointerCancelBound = (e: PointerEvent) => this.handlePointerUp(e);

  mount(canvas: HTMLCanvasElement, callbacks: GameCallbacks): void {
    this.unmount();
    this.controller = new CanvasController(canvas);
    this.callbacks = callbacks;
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerCancelBound);

    this.startNewRun(Date.now() & 0xfffffff);
    this.lastTs = performance.now();
    const tick = (ts: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
      this.lastTs = ts;
      if (!this.paused) {
        this.update(dt);
      }
      this.render();
      this.rafId = requestAnimationFrame(tick);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  unmount(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.controller) {
      const canvas = this.controller.canvas;
      canvas.removeEventListener('pointerdown', this.onPointerDownBound);
      this.controller.destroy();
      this.controller = null;
    }
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('pointercancel', this.onPointerCancelBound);
    this.callbacks = null;
    this.isDrawing = false;
    this.activePointerId = null;
    this.rawStroke = [];
  }

  startNewRun(seed?: number): void {
    const useSeed = seed !== undefined ? seed : Math.floor(Math.random() * 999999) + 1;
    this.engine.startNewRun(useSeed);
    this.particles.clear();
    this.hitstop.reset();
    this.snapAnims = [];
    this.arcAnims = [];
    this.rubberAnims = [];
    this.hopAnim = null;
    this.rawStroke = [];
    this.isDrawing = false;
    this.activePointerId = null;
    this.playerHurtFlash = 0;
    this.comboStep = 0;
    this.endEmitted = false;
    this.pendingOffer = null;
    this.offerDelay = 0;
    this.endDelay = 0;
    this.syncVisualsImmediate();
    this.showBanner(`ROOM 1 / ${TOTAL_ROOMS}`);
    this.emitHud();
  }

  applyUpgrade(id: string): void {
    if (this.engine.phase !== 'offer') return;
    sound.playUpgrade();
    this.pendingOffer = null;
    this.offerDelay = 0;
    this.engine.applyUpgrade(id);
    this.snapAnims = [];
    this.arcAnims = [];
    this.rubberAnims = [];
    this.hopAnim = null;
    this.syncVisualsImmediate();
    const label =
      this.engine.roomIndex + 1 === TOTAL_ROOMS
        ? 'FINAL ROOM · BOSS'
        : `ROOM ${this.engine.roomIndex + 1} / ${TOTAL_ROOMS}`;
    this.showBanner(label);
    this.emitHud();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.isDrawing = false;
      this.activePointerId = null;
      this.rawStroke = [];
    }
  }

  getDebugState(): GameDebugState {
    return {
      phase: this.engine.phase,
      room: this.engine.roomIndex + 1,
      hp: this.engine.hp,
      enemies: this.engine.livingEnemies().length,
      upgrades: this.engine.upgrades.slice(),
      turns: this.engine.turns,
      shield: this.engine.playerShield,
      defeated: this.engine.defeatedCount,
    };
  }

  private showBanner(text: string): void {
    this.roomBannerText = text;
    this.roomBannerAge = 0;
  }

  private syncVisualsImmediate(): void {
    this.playerDisplay = { x: this.engine.player.x, y: this.engine.player.y };
    this.enemyVisuals.clear();
    for (const e of this.engine.enemies) {
      if (!e.alive) continue;
      this.enemyVisuals.set(e.id, {
        x: e.x,
        y: e.y,
        fromX: e.x,
        fromY: e.y,
        toX: e.x,
        toY: e.y,
        moveAge: 1,
        moveDur: 0.22,
        hitFlash: 0,
        spawnAge: 0,
      });
    }
  }

  private emitHud(): void {
    if (!this.callbacks) return;
    const activeUpgrades = this.engine.upgrades
      .map((id) => LOOP_UPGRADE_MAP[id])
      .filter((u): u is UpgradeDef => Boolean(u));
    const count = this.engine.livingEnemies().length;
    const isBossRoom = this.engine.roomIndex + 1 === TOTAL_ROOMS;
    const hintText =
      this.engine.roomIndex === 0 && this.engine.turns === 0
        ? 'Circle foes to pop · Circle space to hop'
        : this.engine.pendingEcho
          ? 'Ghost echo snaps after your next stroke'
          : this.engine.playerShield
            ? '1-hit barrier ready'
            : isBossRoom
              ? 'Dodge the wide slam lane'
              : '';
    this.callbacks.onHudChange({
      hp: this.engine.hp,
      maxHp: this.engine.maxHp,
      room: this.engine.roomIndex + 1,
      totalRooms: TOTAL_ROOMS,
      remainingLabel: isBossRoom ? `Boss + ${Math.max(0, count - 1)}` : `${count} left`,
      activeUpgrades,
      hintText,
      seed: this.engine.seed,
      isBossRoom,
    });
  }

  private handlePointerDown(e: PointerEvent): void {
    if (!this.controller || this.paused) return;
    if (this.engine.phase !== 'play' || this.pendingOffer) return;
    if (this.activePointerId !== null) return;
    sound.unlock();
    const p = this.controller.toWorld(e.clientX, e.clientY);
    if (p.x < 0 || p.x > WORLD_W || p.y < 0 || p.y > WORLD_H) return;

    this.activePointerId = e.pointerId;
    this.isDrawing = true;
    this.rawStroke = [this.clampDrawPoint(p)];
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.controller || !this.isDrawing || e.pointerId !== this.activePointerId) return;
    const p = this.clampDrawPoint(this.controller.toWorld(e.clientX, e.clientY));
    const prev = this.rawStroke[this.rawStroke.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) >= 4.5) {
      this.rawStroke.push(p);
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (!this.isDrawing || e.pointerId !== this.activePointerId) return;
    this.isDrawing = false;
    this.activePointerId = null;
    const stroke = this.rawStroke;
    this.rawStroke = [];
    if (stroke.length < 2) return;

    const result = this.engine.submitStroke(stroke);
    if (!result.consumedTurn) {
      sound.playBounce();
      return;
    }

    this.comboStep = 0;
    this.processEvents(result.events);
    this.emitHud();
  }

  private clampDrawPoint(p: Vec2): Vec2 {
    return {
      x: clamp(p.x, ARENA.x + 4, ARENA.x + ARENA.w - 4),
      y: clamp(p.y, ARENA.y + 4, ARENA.y + ARENA.h - 4),
    };
  }

  private processEvents(events: LoopEvent[]): void {
    // Sync enemy visual target coordinates after engine update
    const currentAliveIds = new Set<number>();
    for (const e of this.engine.enemies) {
      if (!e.alive) continue;
      currentAliveIds.add(e.id);
      const vis = this.enemyVisuals.get(e.id);
      if (vis) {
        if (Math.hypot(vis.toX - e.x, vis.toY - e.y) > 0.5) {
          vis.fromX = vis.x;
          vis.fromY = vis.y;
          vis.toX = e.x;
          vis.toY = e.y;
          vis.moveAge = 0;
          vis.moveDur = 0.2;
        }
      } else {
        this.enemyVisuals.set(e.id, {
          x: e.x,
          y: e.y,
          fromX: e.x,
          fromY: e.y,
          toX: e.x,
          toY: e.y,
          moveAge: 1,
          moveDur: 0.2,
          hitFlash: 0,
          spawnAge: 0,
        });
      }
    }

    for (const ev of events) {
      switch (ev.type) {
        case 'loop_snap': {
          this.snapAnims.push({
            poly: ev.poly,
            centroid: ev.centroid,
            color: ev.caughtCount > 0 ? PALETTE.coral : PALETTE.player,
            fillColor: ev.caughtCount > 0 ? PALETTE.coralSoft : PALETTE.playerSoft,
            age: 0,
            duration: ev.caughtCount > 0 ? 0.34 : 0.28,
          });
          if (ev.isMulti) {
            this.hitstop.trigger(42);
            this.shake.trigger(3.6);
            sound.playCombo(4);
          } else if (ev.caughtCount > 0) {
            this.hitstop.trigger(24);
            this.shake.trigger(2.0);
            sound.playPop(1);
          }
          break;
        }
        case 'echo_snap': {
          this.snapAnims.push({
            poly: ev.poly,
            centroid: ev.centroid,
            color: PALETTE.player,
            fillColor: PALETTE.playerSoft,
            age: 0,
            duration: 0.36,
            isEcho: true,
          });
          this.particles.ring(ev.centroid.x, ev.centroid.y, 12, 62, PALETTE.player, 0.34, 2.5);
          sound.playCombo(2);
          break;
        }
        case 'rubber_snap': {
          this.rubberAnims.push({ from: ev.from, to: ev.to, age: 0, duration: 0.28 });
          if (ev.hitCount > 0) {
            this.shake.trigger(2.4);
            sound.playHit(0.75);
          } else {
            sound.playBounce();
          }
          break;
        }
        case 'cut_slice': {
          this.particles.burst(ev.x, ev.y, PALETTE.coral, 7, 110, 3, 0.32);
          sound.playHit(0.6);
          break;
        }
        case 'enemy_hit': {
          const vis = this.enemyVisuals.get(ev.enemyId);
          if (vis) vis.hitFlash = 1;
          if (ev.popped) {
            this.particles.burst(ev.x, ev.y, PALETTE.coral, 14, 155, 4, 0.45);
            this.particles.ring(ev.x, ev.y, 8, 34, PALETTE.coral, 0.26, 2.5);
            sound.playPop(this.comboStep++);
            this.enemyVisuals.delete(ev.enemyId);
          } else {
            this.particles.burst(ev.x, ev.y, PALETTE.inkMuted, 6, 85, 2.8, 0.28);
            sound.playHit(0.5);
          }
          break;
        }
        case 'enemy_spawn': {
          this.particles.ring(ev.x, ev.y, 4, 26, PALETTE.plum, 0.28, 2);
          break;
        }
        case 'shockwave': {
          const c =
            ev.color === 'gold'
              ? PALETTE.gold
              : ev.color === 'plum'
                ? PALETTE.plum
                : PALETTE.coral;
          this.particles.ring(ev.x, ev.y, 14, ev.r, c, 0.4, 3.8);
          this.shake.trigger(2.5);
          break;
        }
        case 'arc': {
          const pts = this.makeLightningPoints(ev.from, ev.to);
          this.arcAnims.push({
            points: pts,
            color: ev.color === 'gold' ? PALETTE.gold : PALETTE.ochre,
            age: 0,
            duration: 0.28,
          });
          sound.playCombo(5);
          break;
        }
        case 'fence_zap': {
          this.particles.burst(ev.x, ev.y, PALETTE.ochre, 9, 120, 3, 0.35);
          sound.playHit(0.7);
          break;
        }
        case 'pip_collect': {
          this.particles.burst(ev.x, ev.y, PALETTE.gold, 14, 150, 3.8, 0.5);
          sound.playCombo(6);
          break;
        }
        case 'player_hop': {
          this.hopAnim = { from: ev.from, to: ev.to, age: 0, duration: 0.24 };
          this.particles.ring(ev.to.x, ev.to.y, 6, 28, PALETTE.player, 0.28, 2.2);
          sound.playDash();
          break;
        }
        case 'player_hurt': {
          this.playerHurtFlash = 1;
          this.shake.trigger(4.2);
          this.hitstop.trigger(50);
          this.particles.burst(ev.x, ev.y, PALETTE.coral, 14, 145, 3.8, 0.45);
          sound.playHurt();
          break;
        }
        case 'player_heal': {
          this.particles.burst(ev.x, ev.y, PALETTE.playerLight, 12, 110, 3.5, 0.5);
          sound.playUpgrade();
          break;
        }
        case 'shield_gain': {
          this.particles.ring(ev.x, ev.y, 12, 32, PALETTE.playerLight, 0.35, 3);
          sound.playCombo(4);
          break;
        }
        case 'shield_block': {
          this.particles.ring(ev.x, ev.y, 14, 42, PALETTE.player, 0.32, 3.5);
          this.particles.burst(ev.x, ev.y, PALETTE.playerLight, 12, 120, 3.2, 0.4);
          this.shake.trigger(2.2);
          sound.playBounce();
          break;
        }
        case 'label': {
          this.particles.label(ev.x, ev.y, ev.text, ev.color, ev.text === 'MULTI!' ? 16 : 13, 0.7);
          break;
        }
        case 'room_clear': {
          this.particles.confetti(
            ARENA.x + ARENA.w / 2,
            ARENA.y + ARENA.h * 0.42,
            [PALETTE.player, PALETTE.coral, PALETTE.gold, PALETTE.slate],
            22
          );
          sound.playRoomClear();
          break;
        }
        case 'offer_upgrades': {
          this.pendingOffer = ev.choices;
          this.offerDelay = 0.52;
          break;
        }
        case 'run_end': {
          this.endDelay = 0.55;
          if (ev.won) sound.playVictory();
          else sound.playGameOver();
          break;
        }
      }
    }

    // Remove stale visuals
    for (const id of Array.from(this.enemyVisuals.keys())) {
      if (!currentAliveIds.has(id)) {
        this.enemyVisuals.delete(id);
      }
    }
  }

  private makeLightningPoints(from: Vec2, to: Vec2): Vec2[] {
    const pts: Vec2[] = [from];
    const segs = 5;
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const len = Math.hypot(dx, dy) || 1;
    const nx = -dy / len;
    const ny = dx / len;
    for (let i = 1; i < segs; i++) {
      const t = i / segs;
      const jitter = (Math.random() - 0.5) * 18;
      pts.push({
        x: from.x + dx * t + nx * jitter,
        y: from.y + dy * t + ny * jitter,
      });
    }
    pts.push(to);
    return pts;
  }

  private update(dt: number): void {
    this.time += dt;
    this.roomBannerAge += dt;

    if (this.hitstop.consume(dt)) {
      this.shake.update(dt * 0.4);
      return;
    }

    this.particles.update(dt);
    this.shake.update(dt);
    this.playerHurtFlash = Math.max(0, this.playerHurtFlash - dt * 3.5);

    if (this.hopAnim) {
      this.hopAnim.age += dt;
      const t = easeOutCubic(this.hopAnim.age / this.hopAnim.duration);
      this.playerDisplay.x = lerp(this.hopAnim.from.x, this.hopAnim.to.x, t);
      this.playerDisplay.y = lerp(this.hopAnim.from.y, this.hopAnim.to.y, t);
      if (this.hopAnim.age >= this.hopAnim.duration) {
        this.playerDisplay.x = this.engine.player.x;
        this.playerDisplay.y = this.engine.player.y;
        this.hopAnim = null;
      }
    } else {
      this.playerDisplay.x = lerp(this.playerDisplay.x, this.engine.player.x, Math.min(1, dt * 16));
      this.playerDisplay.y = lerp(this.playerDisplay.y, this.engine.player.y, Math.min(1, dt * 16));
    }

    for (const vis of this.enemyVisuals.values()) {
      vis.spawnAge += dt;
      vis.hitFlash = Math.max(0, vis.hitFlash - dt * 4.5);
      if (vis.moveAge < vis.moveDur) {
        vis.moveAge += dt;
        const t = easeOutCubic(vis.moveAge / vis.moveDur);
        vis.x = lerp(vis.fromX, vis.toX, t);
        vis.y = lerp(vis.fromY, vis.toY, t);
      }
    }

    for (let i = this.snapAnims.length - 1; i >= 0; i--) {
      this.snapAnims[i].age += dt;
      if (this.snapAnims[i].age >= this.snapAnims[i].duration) this.snapAnims.splice(i, 1);
    }
    for (let i = this.arcAnims.length - 1; i >= 0; i--) {
      this.arcAnims[i].age += dt;
      if (this.arcAnims[i].age >= this.arcAnims[i].duration) this.arcAnims.splice(i, 1);
    }
    for (let i = this.rubberAnims.length - 1; i >= 0; i--) {
      this.rubberAnims[i].age += dt;
      if (this.rubberAnims[i].age >= this.rubberAnims[i].duration) this.rubberAnims.splice(i, 1);
    }

    if (this.pendingOffer) {
      this.offerDelay -= dt;
      if (this.offerDelay <= 0) {
        const choices = this.pendingOffer;
        this.pendingOffer = null;
        this.callbacks?.onOfferUpgrades(
          choices,
          this.engine.roomIndex === 2 ? 'Room 3 cleared · +1 HP restored' : `Room ${this.engine.roomIndex + 1} cleared`
        );
      }
    }

    if ((this.engine.phase === 'won' || this.engine.phase === 'lost') && !this.endEmitted) {
      this.endDelay -= dt;
      if (this.endDelay <= 0) {
        this.endEmitted = true;
        this.callbacks?.onRunEnd({
          won: this.engine.phase === 'won',
          roomsCleared: this.engine.phase === 'won' ? TOTAL_ROOMS : this.engine.roomIndex,
          totalRooms: TOTAL_ROOMS,
          defeatedCount: this.engine.defeatedCount,
          turnsOrSeconds: `${this.engine.turns} turns`,
          upgrades: this.engine.upgrades
            .map((id) => LOOP_UPGRADE_MAP[id])
            .filter((u): u is UpgradeDef => Boolean(u)),
          seed: this.engine.seed,
        });
      }
    }
  }

  private render(): void {
    if (!this.controller) return;
    const ctx = this.controller.ctx;
    ctx.save();
    ctx.clearRect(0, 0, WORLD_W, WORLD_H);

    // Warm paper backdrop
    ctx.fillStyle = PALETTE.paper;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    ctx.translate(this.shake.x, this.shake.y);

    // Main paper board arena
    drawArenaSurface(ctx, ARENA.x, ARENA.y, ARENA.w, ARENA.h, 22);
    this.drawPaperGrid(ctx);

    // Vortex core wells
    this.drawWells(ctx);

    // Lingering ink fences
    this.drawFences(ctx);

    // Pending ghost echo ring
    if (this.engine.pendingEcho) {
      this.drawGhostEcho(ctx, this.engine.pendingEcho);
    }

    // Enemy telegraphs underneath entities
    this.drawEnemyIntents(ctx);

    // Live stroke candidate fill preview underneath entities
    const ribbonPreview = this.computeLivePreview();
    if (ribbonPreview) {
      this.drawCandidateLoopFill(ctx, ribbonPreview);
    }

    // Gold pips
    this.drawGoldPips(ctx);

    // Entities
    const caughtIds = new Set<number>(ribbonPreview?.caughtIds ?? []);
    const sliceIds = new Set<number>(ribbonPreview?.sliceIds ?? []);
    this.drawEnemies(ctx, caughtIds, sliceIds);
    this.drawPlayer(ctx, Boolean(ribbonPreview?.shieldPreview));

    // Snap / arc / rubber animations
    this.drawSnapAnims(ctx);
    this.drawRubberAnims(ctx);
    this.drawArcAnims(ctx);

    // Active ink ribbon stroke on top
    if (ribbonPreview) {
      this.drawActiveRibbon(ctx, ribbonPreview);
    }

    // Particles & labels
    this.particles.draw(ctx);

    // Room banner pill (subtle brief fade-in/out)
    if (this.roomBannerAge < 1.35) {
      this.drawRoomBanner(ctx);
    }

    ctx.restore();
  }

  private drawPaperGrid(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    roundedRectPath(ctx, ARENA.x + 2, ARENA.y + 2, ARENA.w - 4, ARENA.h - 4, 20);
    ctx.clip();
    ctx.fillStyle = 'rgba(34, 37, 43, 0.08)';
    const step = 28;
    for (let x = ARENA.x + step; x < ARENA.x + ARENA.w; x += step) {
      for (let y = ARENA.y + step; y < ARENA.y + ARENA.h; y += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.restore();
  }

  private drawWells(ctx: CanvasRenderingContext2D): void {
    for (const well of this.engine.wells) {
      ctx.save();
      ctx.translate(well.x, well.y);
      ctx.rotate(this.time * 1.4);
      ctx.strokeStyle = 'rgba(137, 91, 135, 0.35)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, well.r * 0.48, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = 'rgba(137, 91, 135, 0.22)';
      ctx.beginPath();
      ctx.arc(0, 0, well.r * 0.85, 0, Math.PI * 2);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = PALETTE.plumSoft;
      ctx.beginPath();
      ctx.arc(0, 0, 12 + Math.sin(this.time * 4) * 2, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawFences(ctx: CanvasRenderingContext2D): void {
    for (const fence of this.engine.fences) {
      if (fence.poly.length < 3) continue;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(fence.poly[0].x, fence.poly[0].y);
      for (let i = 1; i < fence.poly.length; i++) {
        ctx.lineTo(fence.poly[i].x, fence.poly[i].y);
      }
      ctx.closePath();
      ctx.fillStyle = 'rgba(217, 142, 43, 0.08)';
      ctx.fill();
      ctx.strokeStyle = PALETTE.ochre;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -this.time * 18;
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawGhostEcho(ctx: CanvasRenderingContext2D, poly: Vec2[]): void {
    if (poly.length < 3) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) {
      ctx.lineTo(poly[i].x, poly[i].y);
    }
    ctx.closePath();
    ctx.fillStyle = 'rgba(30, 138, 112, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(30, 138, 112, 0.52)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 6]);
    ctx.lineDashOffset = this.time * 16;
    ctx.stroke();
    ctx.restore();
  }

  private drawEnemyIntents(ctx: CanvasRenderingContext2D): void {
    for (const e of this.engine.enemies) {
      if (!e.alive) continue;
      const vis = this.enemyVisuals.get(e.id);
      const ex = vis ? vis.x : e.x;
      const ey = vis ? vis.y : e.y;
      const intent = e.intent;

      if (intent.kind === 'step') {
        const d = Math.hypot(intent.tx - ex, intent.ty - ey);
        if (d < 8) continue;
        const c =
          e.kind === 'block'
            ? 'rgba(71, 118, 163, 0.5)'
            : e.kind === 'splitter'
              ? 'rgba(137, 91, 135, 0.5)'
              : 'rgba(222, 91, 70, 0.45)';
        drawArrow(ctx, ex, ey, intent.tx, intent.ty, c, 2.2, 7);
      } else if (intent.kind === 'rest') {
        ctx.save();
        ctx.fillStyle = 'rgba(71, 118, 163, 0.55)';
        ctx.beginPath();
        ctx.arc(ex, ey + e.r + 7, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (intent.kind === 'charge_aim') {
        ctx.save();
        ctx.strokeStyle = 'rgba(217, 142, 43, 0.28)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(intent.tx, intent.ty);
        ctx.stroke();
        ctx.restore();
      } else if (intent.kind === 'charge') {
        ctx.save();
        ctx.strokeStyle = 'rgba(217, 142, 43, 0.72)';
        ctx.lineWidth = 4;
        ctx.lineCap = 'round';
        ctx.setLineDash([6, 6]);
        ctx.lineDashOffset = -this.time * 24;
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(intent.tx, intent.ty);
        ctx.stroke();
        ctx.setLineDash([]);
        drawArrow(
          ctx,
          lerp(ex, intent.tx, 0.65),
          lerp(ey, intent.ty, 0.65),
          intent.tx,
          intent.ty,
          PALETTE.ochre,
          3,
          10
        );
        ctx.restore();
      } else if (intent.kind === 'slam') {
        const endX = ex + Math.cos(intent.angle) * intent.len;
        const endY = ey + Math.sin(intent.angle) * intent.len;
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(intent.angle);
        const w = intent.width;
        roundedRectPath(ctx, 0, -w / 2, intent.len, w, 12);
        ctx.fillStyle = 'rgba(137, 91, 135, 0.14)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(137, 91, 135, 0.55)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        ctx.stroke();
        ctx.restore();
        drawArrow(
          ctx,
          lerp(ex, endX, 0.65),
          lerp(ey, endY, 0.65),
          lerp(ex, endX, 0.92),
          lerp(ey, endY, 0.92),
          'rgba(137, 91, 135, 0.68)',
          3,
          10
        );
      } else if (intent.kind === 'spawn') {
        ctx.save();
        ctx.strokeStyle = 'rgba(137, 91, 135, 0.48)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.arc(ex, ey, e.r + 14 + Math.sin(this.time * 5) * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  private drawGoldPips(ctx: CanvasRenderingContext2D): void {
    for (const pip of this.engine.pips) {
      if (!pip.alive) continue;
      const bob = Math.sin(this.time * 3.2 + pip.id) * 2;
      ctx.save();
      ctx.fillStyle = PALETTE.goldSoft;
      ctx.beginPath();
      ctx.arc(pip.x, pip.y + bob, pip.r + 6, 0, Math.PI * 2);
      ctx.fill();
      drawStar(ctx, pip.x, pip.y + bob, pip.r, pip.r * 0.48, 5, PALETTE.gold, PALETTE.ink, 1.8, -Math.PI / 2 + this.time * 0.4);
      ctx.restore();
    }
  }

  private drawEnemies(ctx: CanvasRenderingContext2D, caughtIds: Set<number>, sliceIds: Set<number>): void {
    for (const e of this.engine.enemies) {
      if (!e.alive) continue;
      const vis = this.enemyVisuals.get(e.id);
      const x = vis ? vis.x : e.x;
      const y = vis ? vis.y : e.y;
      const scale = vis && vis.spawnAge < 0.25 ? easeOutBack(vis.spawnAge / 0.25) : 1;
      const flash = vis ? vis.hitFlash : 0;
      const isTargeted = caughtIds.has(e.id) || sliceIds.has(e.id);

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(scale, scale);

      if (isTargeted) {
        const pulse = 1 + Math.sin(this.time * 12) * 0.08;
        ctx.strokeStyle = PALETTE.coral;
        ctx.lineWidth = 2.6;
        ctx.beginPath();
        ctx.arc(0, 0, (e.r + 6) * pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      const color = this.enemyColor(e);
      const fill = flash > 0.25 ? PALETTE.white : color;

      if (e.kind === 'orb' || e.kind === 'mini_orb') {
        drawShadowCircle(ctx, 0, 0, e.r, fill, PALETTE.ink, 2, 3);
      } else if (e.kind === 'block') {
        drawRoundedRect(ctx, -e.r, -e.r, e.r * 2, e.r * 2, 7, fill, PALETTE.ink, 2.2, 3);
      } else if (e.kind === 'dart') {
        drawPolygon(ctx, 0, 0, e.r + 2, 3, e.intent.angle, fill, PALETTE.ink, 2.2, 3);
      } else if (e.kind === 'splitter') {
        drawDiamond(ctx, 0, 0, e.r + 2, fill, PALETTE.ink, 2.2, 3, 0);
      } else if (e.kind === 'boss') {
        drawPolygon(ctx, 0, 0, e.r, 6, Math.PI / 6, fill, PALETTE.ink, 2.6, 4);
        drawPolygon(ctx, 0, 0, e.r * 0.56, 6, Math.PI / 6, 'rgba(252,251,248,0.22)', undefined, 0, 0);
      }

      drawHpDots(ctx, 0, e.kind === 'boss' ? -e.r - 11 : e.r + 8, e.hp, e.maxHp, e.kind === 'boss' ? PALETTE.plum : PALETTE.ink, 'rgba(34,37,43,0.2)', 2.4, 7);
      ctx.restore();
    }
  }

  private enemyColor(e: LoopEnemy): string {
    switch (e.kind) {
      case 'orb':
      case 'mini_orb':
        return PALETTE.coral;
      case 'block':
        return PALETTE.slate;
      case 'dart':
        return PALETTE.ochre;
      case 'splitter':
      case 'boss':
        return PALETTE.plum;
    }
  }

  private drawPlayer(ctx: CanvasRenderingContext2D, shieldPreview: boolean): void {
    const x = this.playerDisplay.x;
    const y = this.playerDisplay.y;
    let hopArc = 0;
    let sx = 1;
    let sy = 1;
    if (this.hopAnim) {
      const p = clamp(this.hopAnim.age / this.hopAnim.duration, 0, 1);
      hopArc = Math.sin(p * Math.PI) * 18;
      sx = 1 - Math.sin(p * Math.PI) * 0.14;
      sy = 1 + Math.sin(p * Math.PI) * 0.18;
    }

    ctx.save();
    ctx.translate(x, y);

    // Shadow stays grounded while player hops
    ctx.fillStyle = PALETTE.shadowStrong;
    ctx.beginPath();
    ctx.ellipse(0, 4, PLAYER_R * (1 - hopArc * 0.015), PLAYER_R * 0.65, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, -hopArc);
    ctx.scale(sx, sy);

    if (this.engine.playerShield || shieldPreview) {
      ctx.save();
      ctx.strokeStyle = shieldPreview ? PALETTE.gold : PALETTE.playerLight;
      ctx.fillStyle = shieldPreview ? 'rgba(229, 169, 59, 0.16)' : 'rgba(73, 184, 157, 0.18)';
      ctx.lineWidth = 2.6;
      ctx.beginPath();
      ctx.arc(0, 0, PLAYER_R + 7 + Math.sin(this.time * 4) * 1.4, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.restore();
    }

    const coreFill = this.playerHurtFlash > 0.2 ? PALETTE.coral : PALETTE.player;
    drawShadowCircle(ctx, 0, 0, PLAYER_R, coreFill, PALETTE.ink, 2.4, 0);
    ctx.fillStyle = PALETTE.white;
    ctx.beginPath();
    ctx.arc(0, 0, 4.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private computeLivePreview() {
    if (!this.isDrawing || this.rawStroke.length < 2) return null;
    const ribbon = computeRibbonBudget(
      this.rawStroke,
      this.engine.has('long_ribbon'),
      this.engine.pips
    );
    const poly = extractClosedLoop(ribbon.points);
    const caughtIds: number[] = [];
    const sliceIds: number[] = [];
    let hasPipInside = false;
    let shieldPreview = false;

    if (poly) {
      for (const e of this.engine.enemies) {
        if (e.alive && pointInPoly(e.x, e.y, poly)) caughtIds.push(e.id);
      }
      for (const p of this.engine.pips) {
        if (p.alive && pointInPoly(p.x, p.y, poly)) {
          hasPipInside = true;
          break;
        }
      }
      if (this.engine.has('bubble_shield') && pointInPoly(this.engine.player.x, this.engine.player.y, poly)) {
        shieldPreview = true;
      }
    } else if (this.engine.has('rubber_band') && polylineLength(ribbon.points) >= RUBBER_BAND_MIN_LEN) {
      const a = ribbon.points[0];
      const b = ribbon.points[ribbon.points.length - 1];
      for (const e of this.engine.enemies) {
        if (e.alive && pointToSegmentDist(e.x, e.y, a.x, a.y, b.x, b.y) <= e.r + 10) {
          sliceIds.push(e.id);
        }
      }
    }

    if (this.engine.has('cut_through')) {
      for (const e of this.engine.enemies) {
        if (!e.alive || sliceIds.includes(e.id)) continue;
        for (let i = 1; i < ribbon.points.length; i++) {
          if (
            pointToSegmentDist(
              e.x,
              e.y,
              ribbon.points[i - 1].x,
              ribbon.points[i - 1].y,
              ribbon.points[i].x,
              ribbon.points[i].y
            ) <=
            e.r + 6
          ) {
            sliceIds.push(e.id);
            break;
          }
        }
      }
    }

    return {
      points: ribbon.points,
      used: ribbon.used,
      budget: ribbon.budget,
      poly,
      caughtIds,
      sliceIds,
      hasPipInside,
      shieldPreview,
    };
  }

  private drawCandidateLoopFill(
    ctx: CanvasRenderingContext2D,
    preview: NonNullable<ReturnType<LoopGame['computeLivePreview']>>
  ): void {
    const poly = preview.poly;
    if (poly && poly.length >= 3) {
      const fill =
        preview.caughtIds.length > 0
          ? PALETTE.coralSoft
          : preview.shieldPreview || preview.hasPipInside
            ? PALETTE.goldSoft
            : PALETTE.playerSoft;

      ctx.save();
      ctx.beginPath();
      ctx.moveTo(poly[0].x, poly[0].y);
      for (let i = 1; i < poly.length; i++) {
        ctx.lineTo(poly[i].x, poly[i].y);
      }
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();

      // Dotted bridge closing start-to-end when auto-closing
      const first = preview.points[0];
      const last = preview.points[preview.points.length - 1];
      if (Math.hypot(first.x - last.x, first.y - last.y) > 8) {
        ctx.strokeStyle =
          preview.caughtIds.length > 0 ? 'rgba(222, 91, 70, 0.5)' : 'rgba(30, 138, 112, 0.5)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(first.x, first.y);
        ctx.stroke();
      }
      ctx.restore();

      const centroid = polyCentroid(poly);
      if (preview.caughtIds.length >= 2) {
        ctx.save();
        ctx.font = '800 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        drawRoundedRect(ctx, centroid.x - 24, centroid.y - 11, 48, 22, 11, PALETTE.coral, PALETTE.white, 1.5);
        ctx.fillStyle = PALETTE.white;
        ctx.fillText('MULTI', centroid.x, centroid.y + 0.5);
        ctx.restore();
      } else if (preview.caughtIds.length === 0) {
        // Subtle hop landing preview
        ctx.save();
        ctx.strokeStyle = 'rgba(30, 138, 112, 0.45)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(this.playerDisplay.x, this.playerDisplay.y);
        ctx.lineTo(centroid.x, centroid.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = PALETTE.player;
        ctx.beginPath();
        ctx.arc(centroid.x, centroid.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }
    } else if (this.engine.has('rubber_band') && polylineLength(preview.points) >= RUBBER_BAND_MIN_LEN) {
      const a = preview.points[0];
      const b = preview.points[preview.points.length - 1];
      ctx.save();
      ctx.strokeStyle = 'rgba(222, 91, 70, 0.55)';
      ctx.lineWidth = 3;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawActiveRibbon(
    ctx: CanvasRenderingContext2D,
    preview: NonNullable<ReturnType<LoopGame['computeLivePreview']>>
  ): void {
    const pts = preview.points;
    if (pts.length < 2) return;

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle =
      preview.poly && preview.caughtIds.length > 0
        ? PALETTE.ink
        : preview.poly && (preview.shieldPreview || preview.hasPipInside)
          ? '#8B6215'
          : PALETTE.ink;

    // Tapered hand-inked stroke feel
    const n = pts.length;
    for (let i = 1; i < n; i++) {
      const frac = i / n;
      const taper = Math.sin(frac * Math.PI);
      ctx.lineWidth = 2.4 + taper * 3.0;
      ctx.beginPath();
      ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
      ctx.lineTo(pts[i].x, pts[i].y);
      ctx.stroke();
    }

    // Start anchor dot & tip dot
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, 3.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = preview.caughtIds.length > 0 ? PALETTE.coral : PALETTE.player;
    ctx.beginPath();
    ctx.arc(pts[n - 1].x, pts[n - 1].y, 4.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();

    // Subtle top-center ink meter bar
    const remain = clamp(1 - preview.used / Math.max(1, preview.budget), 0, 1);
    const barW = 112;
    const barH = 6;
    const bx = ARENA.x + (ARENA.w - barW) / 2;
    const by = ARENA.y + 12;
    drawRoundedRect(ctx, bx, by, barW, barH, 3, 'rgba(34, 37, 43, 0.14)');
    if (remain > 0.01) {
      drawRoundedRect(
        ctx,
        bx,
        by,
        Math.max(barH, barW * remain),
        barH,
        3,
        remain < 0.2 ? PALETTE.coral : PALETTE.ink
      );
    }
  }

  private drawSnapAnims(ctx: CanvasRenderingContext2D): void {
    for (const anim of this.snapAnims) {
      const t = clamp(anim.age / anim.duration, 0, 1);
      const shrink = lerp(1, 0.18, easeOutCubic(t));
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.beginPath();
      for (let i = 0; i < anim.poly.length; i++) {
        const px = anim.centroid.x + (anim.poly[i].x - anim.centroid.x) * shrink;
        const py = anim.centroid.y + (anim.poly[i].y - anim.centroid.y) * shrink;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fillStyle = anim.fillColor;
      ctx.fill();
      ctx.strokeStyle = anim.color;
      ctx.lineWidth = anim.isEcho ? 3 : 4.2 * (1 - t * 0.4);
      if (anim.isEcho) ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawRubberAnims(ctx: CanvasRenderingContext2D): void {
    for (const r of this.rubberAnims) {
      const t = clamp(r.age / r.duration, 0, 1);
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = PALETTE.coral;
      ctx.lineWidth = 4.5 * (1 - t * 0.5);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(r.from.x, r.from.y);
      ctx.lineTo(r.to.x, r.to.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawArcAnims(ctx: CanvasRenderingContext2D): void {
    for (const a of this.arcAnims) {
      if (a.points.length < 2) continue;
      const t = clamp(a.age / a.duration, 0, 1);
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = a.color;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(a.points[0].x, a.points[0].y);
      for (let i = 1; i < a.points.length; i++) {
        ctx.lineTo(a.points[i].x, a.points[i].y);
      }
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawRoomBanner(ctx: CanvasRenderingContext2D): void {
    const t = this.roomBannerAge;
    const alpha = t < 0.18 ? t / 0.18 : t > 0.95 ? Math.max(0, 1 - (t - 0.95) / 0.4) : 1;
    ctx.save();
    ctx.globalAlpha = alpha;
    const w = Math.max(118, this.roomBannerText.length * 8 + 26);
    const h = 28;
    const x = ARENA.x + (ARENA.w - w) / 2;
    const y = ARENA.y + ARENA.h / 2 - 14 - Math.min(10, t * 14);
    drawRoundedRect(ctx, x, y, w, h, 14, PALETTE.ink, PALETTE.white, 1.5, 2);
    ctx.font = '800 12px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = PALETTE.white;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.roomBannerText, x + w / 2, y + h / 2 + 0.5);
    ctx.restore();
  }
}
