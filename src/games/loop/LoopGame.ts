import { sound } from '../../core/audio';
import { CanvasController } from '../../core/canvas';
import {
  clamp,
  easeOutBack,
  easeOutCubic,
  Hitstop,
  lerp,
  makeSquash,
  ParticleSystem,
  ScreenShake,
  triggerSquash,
  updateSquash,
} from '../../core/juice';
import {
  drawArenaSurface,
  drawArrow,
  drawDiamond,
  drawFloatingPill,
  drawHpDots,
  drawPlayerToken,
  drawPolygon,
  drawRoundedRect,
  drawShadowCircle,
  drawStar,
  FONT_MONO,
  PALETTE,
  roundedRectPath,
} from '../../core/palette';
import {
  WORLD_H,
  WORLD_W,
  type GameDebugState,
  type GameMetadata,
  type GamePrototype,
  type RouteOption,
  type ShellCallbacks,
  type UpgradeDef,
  type UpgradeOffer,
} from '../../core/types';
import {
  ARENA,
  CANCEL_START_DIST,
  LoopSim,
  PLAYER_R,
  RIM_MARGIN,
  RUBBER_BAND_MIN_LEN,
  TOTAL_STAGES,
  polylineLength,
  polyCentroid,
  type LoopEnemy,
  type LoopEvent,
  type StrokePreview,
  type Vec2,
} from './engine';
import { LOOP_ROUTE_MAP, LOOP_UPGRADE_MAP, LOOP_UPGRADES } from './upgrades';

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
  squash: ReturnType<typeof makeSquash>;
}

const ENEMY_TURN_BEAT = 0.22; // Crisp 220ms staged choreography beat

export class LoopGame implements GamePrototype {
  readonly meta: GameMetadata = {
    id: 'loop',
    name: 'LOOP',
    kicker: 'INK LASSO',
    tagline: 'Freehand ink loops to snare foes, or circle empty space to hop',
    controlSummary: 'Draw a loop around foes to pop · Loop empty space to hop',
    verbPill: 'LOOP & HOP',
    accent: 'sage',
    icon: 'game_loop',
    upgradeCount: LOOP_UPGRADES.length,
    totalStages: TOTAL_STAGES,
    legend: [
      { shape: 'player', color: PALETTE.sage, label: 'Core', desc: 'Loop empty space to hop safely' },
      { shape: 'circle', color: PALETTE.terra, label: 'Orb', desc: 'Steps toward you each turn' },
      { shape: 'square', color: PALETTE.cobalt, label: 'Block', desc: 'Tougher; moves every 2nd turn' },
      { shape: 'triangle', color: PALETTE.ochre, label: 'Dart', desc: 'Aims a lane, then charges' },
      { shape: 'diamond', color: PALETTE.plum, label: 'Splitter', desc: 'Splits into 2 mini-orbs on pop' },
      { shape: 'hexagon', color: PALETTE.plum, label: 'Boss', desc: 'Wide slam lane or spawns orbs' },
      { shape: 'star', color: PALETTE.gold, label: 'Gold Pip', desc: 'Graze for ink · Loop to splash' },
      { shape: 'pillar', color: PALETTE.stone, label: 'Pillar', desc: 'Blocks Dart charges & slams' },
      { shape: 'ring', color: PALETTE.gold, label: 'Chime Peg', desc: 'Graze to refund +80px ink' },
    ],
  };

  private controller: CanvasController | null = null;
  private callbacks: ShellCallbacks | null = null;
  private rafId: number | null = null;
  private lastTs = 0;
  private paused = false;
  private time = 0;

  private sim = new LoopSim();
  private particles = new ParticleSystem();
  private shake = new ScreenShake();
  private hitstop = new Hitstop();

  private activePointerId: number | null = null;
  private rawStroke: Vec2[] = [];
  private isDrawing = false;
  private strokeExhaustedSoundPlayed = false;
  private strokeGrazedPips = new Set<number>();
  private strokeGrazedPegs = new Set<number>();
  private strokeRimSoundPlayed = false;

  private snapAnims: LoopSnapAnim[] = [];
  private arcAnims: ArcAnim[] = [];
  private rubberAnims: RubberAnim[] = [];
  private hopAnim: HopAnim | null = null;
  private enemyVisuals = new Map<number, EnemyVisual>();
  private playerDisplay: Vec2 = { x: ARENA.x + ARENA.w / 2, y: ARENA.y + ARENA.h - 112 };
  private playerSquash = makeSquash();
  private playerHurtFlash = 0;
  private comboStep = 0;
  private endEmitted = false;
  private enemyTurnDelay = 0;
  private pendingOffer: UpgradeOffer[] | null = null;
  private offerDelay = 0;
  private pendingRoutes: RouteOption[] | null = null;
  private routeDelay = 0;
  private endDelay = 0;
  private roomBannerAge = 99;
  private roomBannerText = '';

  private onPointerDownBound = (e: PointerEvent) => this.handlePointerDown(e);
  private onPointerMoveBound = (e: PointerEvent) => this.handlePointerMove(e);
  private onPointerUpBound = (e: PointerEvent) => this.handlePointerUp(e);
  private onPointerCancelBound = (e: PointerEvent) => this.handlePointerUp(e);

  mount(canvas: HTMLCanvasElement, callbacks: ShellCallbacks): void {
    this.unmount();
    this.controller = new CanvasController(canvas);
    this.callbacks = callbacks;
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerCancelBound);

    this.startNewRun(undefined, false);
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
      this.controller.canvas.removeEventListener('pointerdown', this.onPointerDownBound);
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

  startNewRun(seedCode?: string, cozy = false): void {
    this.sim.startNewRun(seedCode, cozy);
    this.resetVisualState();
    this.syncVisualsImmediate();
    this.showBanner(`STAGE 1 / ${TOTAL_STAGES}`);
    this.emitHud();
  }

  continueEncore(): void {
    if (this.sim.phase !== 'won') return;
    this.sim.continueEncore();
    this.resetVisualState();
    this.syncVisualsImmediate();
    this.showBanner(`ENCORE · STAGE ${this.sim.stageIndex + 1}`);
    this.emitHud();
  }

  applyUpgrade(id: string): void {
    // Do NOT call sound.upgrade() here — LabShell already plays it once on card click.
    if (this.sim.phase !== 'offer') return;
    this.pendingOffer = null;
    this.offerDelay = 0;
    this.sim.applyUpgrade(id);

    if (this.sim.routeOptions.length > 0) {
      this.pendingRoutes = this.sim.routeOptions;
      this.routeDelay = 0.08;
      this.emitHud();
      return;
    }

    this.afterRoomLoaded();
  }

  chooseRoute(routeId: string): void {
    if (this.sim.phase !== 'route') return;
    this.pendingRoutes = null;
    this.routeDelay = 0;
    this.sim.chooseRoute(routeId);
    this.afterRoomLoaded();
  }

  setCozy(cozy: boolean): void {
    this.sim.setCozy(cozy);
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
      phase: this.sim.phase,
      stage: this.sim.stageIndex + 1,
      hp: this.sim.hp,
      enemies: this.sim.livingEnemies().length,
      upgrades: this.sim.upgrades.slice(),
      seedCode: this.sim.seedCode,
      cozy: this.sim.cozy,
      isEncore: this.sim.isEncore,
      route: this.sim.currentRoute,
      turns: this.sim.turns,
      shield: this.sim.playerShield,
      defeated: this.sim.defeatedCount,
      bestChain: this.sim.bestChain,
      enemyTurnPending: this.sim.enemyTurnPending,
    };
  }

  private resetVisualState(): void {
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
    this.playerSquash = makeSquash();
    this.comboStep = 0;
    this.endEmitted = false;
    this.enemyTurnDelay = 0;
    this.pendingOffer = null;
    this.offerDelay = 0;
    this.pendingRoutes = null;
    this.routeDelay = 0;
    this.endDelay = 0;
  }

  private afterRoomLoaded(): void {
    this.snapAnims = [];
    this.arcAnims = [];
    this.rubberAnims = [];
    this.hopAnim = null;
    this.syncVisualsImmediate();
    const stageNum = this.sim.stageIndex + 1;
    const label = this.sim.isBossStage()
      ? this.sim.isEncore
        ? `ENCORE BOSS · ${stageNum}`
        : 'FINAL STAGE · BOSS'
      : this.sim.isEncore
        ? `ENCORE · STAGE ${stageNum}`
        : `STAGE ${stageNum} / ${TOTAL_STAGES}`;
    this.showBanner(label);
    this.emitHud();
  }

  private showBanner(text: string): void {
    this.roomBannerText = text;
    this.roomBannerAge = 0;
  }

  private syncVisualsImmediate(): void {
    this.playerDisplay = { x: this.sim.player.x, y: this.sim.player.y };
    this.enemyVisuals.clear();
    for (const e of this.sim.enemies) {
      if (!e.alive) continue;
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
        squash: makeSquash(),
      });
    }
  }

  private emitHud(): void {
    if (!this.callbacks) return;
    const activeMods = this.sim.upgrades
      .map((id) => LOOP_UPGRADE_MAP[id])
      .filter((u): u is UpgradeDef => Boolean(u));
    const count = this.sim.livingEnemies().length;
    const isBoss = this.sim.isBossStage();
    const hint =
      this.sim.stageIndex === 0 && this.sim.turns === 0
        ? 'Loop foes to pop · Loop empty space to hop'
        : this.sim.pendingEcho
          ? 'Ghost echo snaps after your next stroke'
          : this.sim.playerShield
            ? '1-hit ceramic barrier ready'
            : isBoss
              ? 'Use pillars to break the slam lane'
              : this.sim.blots.length > 0
                ? 'Ink Blot slows steps & stops Darts'
                : undefined;

    this.callbacks.onHudChange({
      hp: this.sim.hp,
      maxHp: this.sim.maxHp,
      tempShields: this.sim.playerShield ? 1 : 0,
      stage: this.sim.stageIndex + 1,
      totalStages: TOTAL_STAGES,
      isEncore: this.sim.isEncore,
      isBoss,
      seedCode: this.sim.seedCode,
      cozy: this.sim.cozy,
      remainingLabel: isBoss ? `Boss + ${Math.max(0, count - 1)}` : `${count} left`,
      metricLabel: this.sim.bestChain >= 2 ? `Best ×${this.sim.bestChain}` : `Turn ${this.sim.turns}`,
      statusText: LOOP_ROUTE_MAP[this.sim.currentRoute]?.title,
      activeMods,
      hint,
    });
  }

  private flushPendingEnemyTurn(): void {
    if (this.sim.enemyTurnPending && this.enemyTurnDelay > 0) {
      this.enemyTurnDelay = 0;
      const enemyEvents = this.sim.resolvePendingEnemyTurn();
      this.processEvents(enemyEvents);
      this.emitHud();
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    if (!this.controller || this.paused) return;
    if (this.sim.phase !== 'play' || this.pendingOffer || this.pendingRoutes) return;
    if (this.activePointerId !== null) return;
    sound.unlock();
    const p = this.controller.toWorld(e.clientX, e.clientY);
    if (p.x < 0 || p.x > WORLD_W || p.y < 0 || p.y > WORLD_H) return;

    // Eager tap fast-forwards the 220ms enemy beat so fast play feels crisp
    this.flushPendingEnemyTurn();
    if (this.sim.phase !== 'play' || this.pendingOffer || this.pendingRoutes) return;

    this.activePointerId = e.pointerId;
    this.isDrawing = true;
    this.strokeExhaustedSoundPlayed = false;
    this.strokeGrazedPips.clear();
    this.strokeGrazedPegs.clear();
    this.strokeRimSoundPlayed = false;
    this.rawStroke = [this.clampDrawPoint(p)];
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.controller || !this.isDrawing || e.pointerId !== this.activePointerId) return;
    const p = this.clampDrawPoint(this.controller.toWorld(e.clientX, e.clientY));
    const prev = this.rawStroke[this.rawStroke.length - 1];
    if (!prev || Math.hypot(p.x - prev.x, p.y - prev.y) >= 4.5) {
      this.rawStroke.push(p);

      // Subtle live ink cues during draw
      const preview = this.sim.previewStroke(this.rawStroke);
      for (const pid of preview.grazedPips) {
        if (!this.strokeGrazedPips.has(pid)) {
          this.strokeGrazedPips.add(pid);
          const pip = this.sim.pips.find((x) => x.id === pid);
          if (pip) {
            this.particles.ring(pip.x, pip.y, pip.r, pip.r + 22, PALETTE.gold, 0.35, 3.2);
            this.particles.label(pip.x, pip.y - 16, this.sim.has('LONG_RIBBON') ? '+180 INK' : '+120 INK', '#A47318' as typeof PALETTE.ink, 11, 0.55);
          }
          sound.chain(6);
        }
      }
      for (const gid of preview.grazedPegs) {
        if (!this.strokeGrazedPegs.has(gid)) {
          this.strokeGrazedPegs.add(gid);
          const peg = this.sim.pegs.find((x) => x.id === gid);
          if (peg) {
            this.particles.ring(peg.x, peg.y, peg.r, peg.r + 24, PALETTE.gold, 0.35, 3);
            this.particles.label(peg.x, peg.y - 16, '+80 INK', '#A47318' as typeof PALETTE.ink, 11, 0.5);
          }
          sound.chain(4 + (this.strokeGrazedPegs.size % 4));
        }
      }
      if (this.sim.has('PINBALL_RIM') && preview.touchedRim && !this.strokeRimSoundPlayed) {
        this.strokeRimSoundPlayed = true;
        sound.bounce(5);
      }
      if (preview.exhausted && !this.strokeExhaustedSoundPlayed) {
        this.strokeExhaustedSoundPlayed = true;
        sound.step();
      }
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (!this.isDrawing || e.pointerId !== this.activePointerId) return;
    this.isDrawing = false;
    this.activePointerId = null;
    const stroke = this.rawStroke;
    this.rawStroke = [];
    if (stroke.length < 2) return;

    const result = this.sim.beginPlayerStroke(stroke);
    if (!result.consumedTurn) {
      sound.bounce(0);
      return;
    }

    this.comboStep = 0;
    this.processEvents(result.events);
    if (result.enemyTurnPending) {
      this.enemyTurnDelay = ENEMY_TURN_BEAT;
    }
    this.emitHud();
  }

  private clampDrawPoint(p: Vec2): Vec2 {
    return {
      x: clamp(p.x, ARENA.x + 4, ARENA.x + ARENA.w - 4),
      y: clamp(p.y, ARENA.y + 4, ARENA.y + ARENA.h - 4),
    };
  }

  private processEvents(events: LoopEvent[]): void {
    const currentAliveIds = new Set<number>();
    for (const e of this.sim.enemies) {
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
          squash: makeSquash(),
        });
      }
    }

    for (const ev of events) {
      switch (ev.type) {
        case 'loop_snap': {
          const polys = ev.lobes.length > 0 ? ev.lobes : [ev.poly];
          for (const poly of polys) {
            this.snapAnims.push({
              poly,
              centroid: polyCentroid(poly),
              color: ev.isFigureEight
                ? PALETTE.plum
                : ev.caughtCount > 0
                  ? PALETTE.terra
                  : PALETTE.sage,
              fillColor: ev.isFigureEight
                ? PALETTE.plumSoft
                : ev.caughtCount > 0
                  ? PALETTE.terraSoft
                  : PALETTE.sageSoft,
              age: 0,
              duration: ev.caughtCount > 0 ? 0.34 : 0.26,
            });
          }
          if (ev.isMulti || ev.isFigureEight) {
            this.hitstop.trigger(44);
            this.shake.trigger(3.8);
            sound.chain(4);
          } else if (ev.caughtCount > 0) {
            this.hitstop.trigger(24);
            this.shake.trigger(2.0);
            sound.pop(1);
          }
          break;
        }
        case 'echo_snap': {
          this.snapAnims.push({
            poly: ev.poly,
            centroid: ev.centroid,
            color: PALETTE.sage,
            fillColor: PALETTE.sageSoft,
            age: 0,
            duration: 0.36,
            isEcho: true,
          });
          this.particles.ring(ev.centroid.x, ev.centroid.y, 12, 62, PALETTE.sage, 0.34, 2.5);
          sound.chain(2);
          break;
        }
        case 'rubber_snap': {
          this.rubberAnims.push({ from: ev.from, to: ev.to, age: 0, duration: 0.28 });
          this.shake.trigger(2.4);
          sound.impact(0.95);
          break;
        }
        case 'cut_slice':
        case 'slipstream_hit': {
          this.particles.burst(ev.x, ev.y, ev.type === 'cut_slice' ? PALETTE.terra : PALETTE.sageLight, 8, 120, 3, 0.32);
          sound.impact(0.75);
          break;
        }
        case 'enemy_hit': {
          const vis = this.enemyVisuals.get(ev.enemyId);
          if (vis) {
            vis.hitFlash = 1;
            triggerSquash(vis.squash, 0.28);
          }
          if (ev.popped) {
            this.particles.burst(ev.x, ev.y, PALETTE.terra, 14, 155, 4, 0.45);
            this.particles.ring(ev.x, ev.y, 8, 34, PALETTE.terra, 0.26, 2.5);
            sound.pop(this.comboStep++);
            this.enemyVisuals.delete(ev.enemyId);
          } else {
            this.particles.burst(ev.x, ev.y, PALETTE.inkMuted, 6, 85, 2.8, 0.28);
            sound.impact(0.65);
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
                : ev.color === 'cobalt'
                  ? PALETTE.cobalt
                  : PALETTE.terra;
          this.particles.ring(ev.x, ev.y, 14, ev.r, c, 0.4, 3.8);
          this.shake.trigger(2.4);
          break;
        }
        case 'arc': {
          const c = ev.color === 'gold' ? PALETTE.gold : ev.color === 'cobalt' ? PALETTE.cobalt : PALETTE.ochre;
          this.arcAnims.push({
            points: this.makeLightningPoints(ev.from, ev.to),
            color: c,
            age: 0,
            duration: 0.3,
          });
          sound.chain(5);
          break;
        }
        case 'fence_zap': {
          this.particles.burst(ev.x, ev.y, PALETTE.ochre, 9, 120, 3, 0.35);
          sound.impact(0.8);
          break;
        }
        case 'pillar_block': {
          this.particles.burst(ev.x, ev.y, PALETTE.stone, 7, 90, 2.8, 0.28);
          sound.bounce(1);
          break;
        }
        case 'chime_hit': {
          this.particles.ring(ev.x, ev.y, 10, 32, PALETTE.gold, 0.35, 2.8);
          break;
        }
        case 'pip_collect': {
          this.particles.burst(ev.x, ev.y, PALETTE.gold, 14, 150, 3.8, 0.5);
          sound.chain(6);
          break;
        }
        case 'pip_spawn': {
          this.particles.ring(ev.x, ev.y, 4, 34, PALETTE.gold, 0.4, 3);
          this.particles.burst(ev.x, ev.y, PALETTE.gold, 10, 95, 3, 0.4);
          sound.chain(7);
          break;
        }
        case 'blot_spawn': {
          this.particles.ring(ev.x, ev.y, 8, ev.r, PALETTE.inkSoft, 0.32, 2.4);
          break;
        }
        case 'player_hop': {
          this.hopAnim = { from: ev.from, to: ev.to, age: 0, duration: 0.24 };
          triggerSquash(this.playerSquash, 0.24);
          this.particles.ring(ev.to.x, ev.to.y, 6, 28, PALETTE.sage, 0.28, 2.2);
          sound.dash();
          break;
        }
        case 'player_hurt': {
          this.playerHurtFlash = 1;
          triggerSquash(this.playerSquash, 0.34);
          this.shake.trigger(4.2);
          this.hitstop.trigger(50);
          this.particles.burst(ev.x, ev.y, PALETTE.terra, 14, 145, 3.8, 0.45);
          sound.hurt();
          break;
        }
        case 'player_heal': {
          this.particles.burst(ev.x, ev.y, PALETTE.sageLight, 12, 110, 3.5, 0.5);
          sound.chain(5);
          break;
        }
        case 'shield_gain': {
          this.particles.ring(ev.x, ev.y, 12, 32, PALETTE.sageLight, 0.35, 3);
          sound.chain(4);
          break;
        }
        case 'shield_block': {
          this.particles.ring(ev.x, ev.y, 14, 42, PALETTE.cobalt, 0.32, 3.5);
          this.particles.burst(ev.x, ev.y, PALETTE.cobalt, 12, 120, 3.2, 0.4);
          this.shake.trigger(2.2);
          sound.bounce(2);
          break;
        }
        case 'label': {
          const isBig = ev.text === 'MULTI!' || ev.text === 'FIGURE 8!' || ev.text === 'GOLD RUSH!';
          this.particles.label(
            ev.x,
            ev.y,
            ev.text,
            (isBig ? PALETTE.white : ev.color) as typeof PALETTE.ink,
            isBig ? 12 : 12,
            0.72,
            isBig ? ev.color : undefined
          );
          break;
        }
        case 'room_clear': {
          this.particles.confetti(
            ARENA.x + ARENA.w / 2,
            ARENA.y + ARENA.h * 0.42,
            [PALETTE.sage, PALETTE.terra, PALETTE.gold, PALETTE.cobalt, PALETTE.plum],
            26
          );
          sound.stageClear();
          break;
        }
        case 'offer_upgrades': {
          this.pendingOffer = ev.choices;
          this.offerDelay = 0.52;
          break;
        }
        case 'offer_routes': {
          this.pendingRoutes = ev.routes;
          this.routeDelay = 0.1;
          break;
        }
        case 'run_end': {
          this.endDelay = 0.56;
          if (ev.won) sound.victory();
          else sound.gameOver();
          break;
        }
      }
    }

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
    updateSquash(this.playerSquash, dt);
    this.playerHurtFlash = Math.max(0, this.playerHurtFlash - dt * 3.5);

    // Staged 220ms beat between player loop resolution and enemy movement
    if (this.sim.enemyTurnPending && this.enemyTurnDelay > 0) {
      this.enemyTurnDelay -= dt;
      if (this.enemyTurnDelay <= 0) {
        this.enemyTurnDelay = 0;
        const enemyEvents = this.sim.resolvePendingEnemyTurn();
        this.processEvents(enemyEvents);
        this.emitHud();
      }
    }

    if (this.hopAnim) {
      this.hopAnim.age += dt;
      const t = easeOutCubic(this.hopAnim.age / this.hopAnim.duration);
      this.playerDisplay.x = lerp(this.hopAnim.from.x, this.hopAnim.to.x, t);
      this.playerDisplay.y = lerp(this.hopAnim.from.y, this.hopAnim.to.y, t);
      if (this.hopAnim.age >= this.hopAnim.duration) {
        this.playerDisplay.x = this.sim.player.x;
        this.playerDisplay.y = this.sim.player.y;
        this.hopAnim = null;
      }
    } else {
      this.playerDisplay.x = lerp(this.playerDisplay.x, this.sim.player.x, Math.min(1, dt * 16));
      this.playerDisplay.y = lerp(this.playerDisplay.y, this.sim.player.y, Math.min(1, dt * 16));
    }

    for (const vis of this.enemyVisuals.values()) {
      vis.spawnAge += dt;
      vis.hitFlash = Math.max(0, vis.hitFlash - dt * 4.5);
      updateSquash(vis.squash, dt);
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
        const stageNum = this.sim.stageIndex + 1;
        this.callbacks?.onOfferUpgrades(
          choices,
          stageNum % TOTAL_STAGES === 3
            ? `Stage ${stageNum} cleared · +1 HP restored`
            : `Stage ${stageNum} cleared`
        );
      }
    }

    if (this.pendingRoutes) {
      this.routeDelay -= dt;
      if (this.routeDelay <= 0) {
        const routes = this.pendingRoutes;
        this.pendingRoutes = null;
        this.callbacks?.onOfferRoutes?.(routes, `Choose Stage ${this.sim.stageIndex + 2} room`);
      }
    }

    if ((this.sim.phase === 'won' || this.sim.phase === 'lost') && !this.endEmitted) {
      this.endDelay -= dt;
      if (this.endDelay <= 0) {
        this.endEmitted = true;
        this.callbacks?.onRunEnd({
          won: this.sim.phase === 'won',
          isEncore: this.sim.isEncore,
          canEncore: this.sim.phase === 'won' && !this.sim.isEncore,
          stage: this.sim.phase === 'won' ? this.sim.stageIndex + 1 : this.sim.stageIndex + 1,
          totalStages: TOTAL_STAGES,
          seedCode: this.sim.seedCode,
          turns: this.sim.turns,
          popped: this.sim.defeatedCount,
          bestChain: Math.max(1, this.sim.bestChain),
          extraStat: { label: 'Turns', value: String(this.sim.turns) },
          activeMods: this.sim.upgrades
            .map((id) => LOOP_UPGRADE_MAP[id])
            .filter((u): u is UpgradeDef => Boolean(u)),
        });
      }
    }
  }

  private render(): void {
    if (!this.controller) return;
    const ctx = this.controller.ctx;
    ctx.save();
    ctx.clearRect(0, 0, WORLD_W, WORLD_H);

    // Warm ceramic desk backdrop
    ctx.fillStyle = PALETTE.paper;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    ctx.translate(this.shake.x, this.shake.y);

    // Main recessed ceramic board arena
    drawArenaSurface(ctx, ARENA.x, ARENA.y, ARENA.w, ARENA.h, 22);
    this.drawPaperGrid(ctx);

    const preview = this.isDrawing && this.rawStroke.length >= 2 ? this.sim.previewStroke(this.rawStroke) : null;

    // PINBALL_RIM wall glow when active
    if (preview?.touchedRim && this.sim.has('PINBALL_RIM')) {
      ctx.save();
      roundedRectPath(ctx, ARENA.x + 2, ARENA.y + 2, ARENA.w - 4, ARENA.h - 4, 20);
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 4;
      ctx.stroke();
      ctx.restore();
    }

    // Ink Blots (ground puddles)
    this.drawInkBlots(ctx);

    // Vortex core wells
    this.drawWells(ctx);

    // Lingering ink fences
    this.drawFences(ctx);

    // Pending ghost echo ring
    if (this.sim.pendingEcho) {
      this.drawGhostEcho(ctx, this.sim.pendingEcho);
    }

    // Live stroke candidate fill preview underneath entities
    if (preview) {
      this.drawCandidateLoopFill(ctx, preview);
    }

    // Tether Knot links
    this.drawTethers(ctx);

    // Enemy telegraphs underneath entities (+ amber fence warning markers!)
    this.drawEnemyIntents(ctx, new Set(preview?.fenceWarnings ?? []));

    // Chime pegs & stone pillars
    this.drawChimePegs(ctx, new Set(preview?.grazedPegs ?? []));
    this.drawPillars(ctx);

    // Gold pips (+ bright golden pulse when grazed!)
    this.drawGoldPips(ctx, new Set(preview?.grazedPips ?? []));

    // Entities
    const caughtIds = new Set<number>(preview?.caughtIds ?? []);
    const sliceIds = new Set<number>(preview?.slicedIds ?? []);
    const koIds = new Set<number>(preview?.predictedKoIds ?? []);
    this.drawEnemies(ctx, caughtIds, sliceIds, koIds);
    this.drawPlayer(ctx, Boolean(preview?.isShield));

    // Snap / arc / rubber animations
    this.drawSnapAnims(ctx);
    this.drawRubberAnims(ctx);
    this.drawArcAnims(ctx);

    // Active ink ribbon stroke + ink arc near tip
    if (preview) {
      this.drawActiveRibbon(ctx, preview);
    }

    // Particles & labels
    this.particles.draw(ctx);

    // Stage banner pill
    if (this.roomBannerAge < 1.35) {
      this.drawRoomBanner(ctx);
    }

    ctx.restore();
  }

  private drawPaperGrid(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    roundedRectPath(ctx, ARENA.x + 2, ARENA.y + 2, ARENA.w - 4, ARENA.h - 4, 20);
    ctx.clip();
    ctx.fillStyle = 'rgba(30, 36, 43, 0.08)';
    const step = 28;
    for (let x = ARENA.x + step; x < ARENA.x + ARENA.w; x += step) {
      for (let y = ARENA.y + step; y < ARENA.y + ARENA.h; y += step) {
        ctx.beginPath();
        ctx.arc(x, y, 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    if (this.sim.has('PINBALL_RIM')) {
      roundedRectPath(
        ctx,
        ARENA.x + RIM_MARGIN,
        ARENA.y + RIM_MARGIN,
        ARENA.w - RIM_MARGIN * 2,
        ARENA.h - RIM_MARGIN * 2,
        12
      );
      ctx.strokeStyle = 'rgba(229, 169, 59, 0.28)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 6]);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawInkBlots(ctx: CanvasRenderingContext2D): void {
    for (const blot of this.sim.blots) {
      ctx.save();
      const pulse = 1 + Math.sin(this.time * 2.5 + blot.id) * 0.03;
      ctx.fillStyle = 'rgba(30, 36, 43, 0.12)';
      ctx.beginPath();
      ctx.arc(blot.x, blot.y, blot.r * pulse, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(217, 155, 38, 0.48)';
      ctx.lineWidth = 2;
      ctx.setLineDash([5, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(30, 36, 43, 0.08)';
      ctx.beginPath();
      ctx.arc(blot.x - 10, blot.y + 8, blot.r * 0.45, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawWells(ctx: CanvasRenderingContext2D): void {
    for (const well of this.sim.wells) {
      ctx.save();
      ctx.translate(well.x, well.y);
      ctx.rotate(this.time * 1.4);
      ctx.strokeStyle = 'rgba(137, 91, 135, 0.36)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 7]);
      ctx.beginPath();
      ctx.arc(0, 0, well.r * 0.48, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(137, 91, 135, 0.2)';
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
    for (const fence of this.sim.fences) {
      if (fence.poly.length < 3) continue;
      ctx.save();
      ctx.beginPath();
      ctx.moveTo(fence.poly[0].x, fence.poly[0].y);
      for (let i = 1; i < fence.poly.length; i++) ctx.lineTo(fence.poly[i].x, fence.poly[i].y);
      ctx.closePath();
      ctx.fillStyle = 'rgba(217, 155, 38, 0.08)';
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

  private drawTethers(ctx: CanvasRenderingContext2D): void {
    for (const link of this.sim.tethers) {
      const a = this.sim.enemies.find((e) => e.id === link.aId && e.alive);
      const b = this.sim.enemies.find((e) => e.id === link.bId && e.alive);
      if (!a || !b) continue;
      const va = this.enemyVisuals.get(a.id);
      const vb = this.enemyVisuals.get(b.id);
      ctx.save();
      ctx.strokeStyle = PALETTE.cobalt;
      ctx.lineWidth = 2.6;
      ctx.setLineDash([5, 4]);
      ctx.lineDashOffset = -this.time * 16;
      ctx.beginPath();
      ctx.moveTo(va ? va.x : a.x, va ? va.y : a.y);
      ctx.lineTo(vb ? vb.x : b.x, vb ? vb.y : b.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawGhostEcho(ctx: CanvasRenderingContext2D, poly: Vec2[]): void {
    if (poly.length < 3) return;
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(poly[0].x, poly[0].y);
    for (let i = 1; i < poly.length; i++) ctx.lineTo(poly[i].x, poly[i].y);
    ctx.closePath();
    ctx.fillStyle = 'rgba(37, 122, 87, 0.08)';
    ctx.fill();
    ctx.strokeStyle = 'rgba(37, 122, 87, 0.56)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 6]);
    ctx.lineDashOffset = this.time * 16;
    ctx.stroke();
    ctx.restore();
  }

  private drawPillars(ctx: CanvasRenderingContext2D): void {
    for (const p of this.sim.pillars) {
      drawPolygon(ctx, p.x, p.y, p.r, 8, Math.PI / 8, PALETTE.stone, PALETTE.ink, 2.2, 4);
      drawPolygon(ctx, p.x, p.y - 1.5, p.r * 0.62, 8, Math.PI / 8, 'rgba(252,251,248,0.22)', undefined, 0, 0);
    }
  }

  private drawChimePegs(ctx: CanvasRenderingContext2D, grazedPegs: Set<number>): void {
    for (const peg of this.sim.pegs) {
      const grazed = grazedPegs.has(peg.id);
      const pulse = grazed ? 1.25 : 1 + Math.sin(this.time * 3.5 + peg.id) * 0.08;
      ctx.save();
      ctx.fillStyle = grazed ? 'rgba(229, 169, 59, 0.34)' : 'rgba(229, 169, 59, 0.14)';
      ctx.beginPath();
      ctx.arc(peg.x, peg.y, (peg.r + 7) * pulse, 0, Math.PI * 2);
      ctx.fill();
      drawShadowCircle(ctx, peg.x, peg.y, peg.r, grazed ? PALETTE.gold : PALETTE.card, PALETTE.ink, 2, 2);
      ctx.fillStyle = grazed ? PALETTE.white : PALETTE.gold;
      ctx.beginPath();
      ctx.arc(peg.x, peg.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawEnemyIntents(ctx: CanvasRenderingContext2D, fenceWarnings: Set<number>): void {
    for (const e of this.sim.enemies) {
      if (!e.alive) continue;
      const vis = this.enemyVisuals.get(e.id);
      const ex = vis ? vis.x : e.x;
      const ey = vis ? vis.y : e.y;
      const intent = e.intent;
      const hasFenceWarn = fenceWarnings.has(e.id);

      if (intent.kind === 'step') {
        const d = Math.hypot(intent.tx - ex, intent.ty - ey);
        if (d < 8) continue;
        const c = hasFenceWarn
          ? PALETTE.ochre
          : e.kind === 'block'
            ? 'rgba(54, 104, 153, 0.52)'
            : e.kind === 'splitter'
              ? 'rgba(137, 91, 135, 0.52)'
              : 'rgba(217, 93, 57, 0.48)';
        drawArrow(ctx, ex, ey, intent.tx, intent.ty, c, hasFenceWarn ? 3 : 2.2, 7);
        if (hasFenceWarn) {
          drawFloatingPill(
            ctx,
            lerp(ex, intent.tx, 0.55),
            lerp(ey, intent.ty, 0.55) - 10,
            'TRAP',
            PALETTE.ochre,
            PALETTE.ink,
            7.5
          );
        }
      } else if (intent.kind === 'rest') {
        ctx.save();
        ctx.fillStyle = intent.slowedByBlot ? PALETTE.ochre : 'rgba(54, 104, 153, 0.55)';
        ctx.beginPath();
        ctx.arc(ex, ey + e.r + 7, 3, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      } else if (intent.kind === 'charge_aim') {
        ctx.save();
        ctx.strokeStyle = 'rgba(217, 155, 38, 0.34)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 6]);
        ctx.beginPath();
        ctx.moveTo(ex, ey);
        ctx.lineTo(intent.tx, intent.ty);
        ctx.stroke();
        ctx.restore();
      } else if (intent.kind === 'charge') {
        ctx.save();
        ctx.strokeStyle = hasFenceWarn ? PALETTE.gold : 'rgba(217, 155, 38, 0.78)';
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
        const endX = intent.tx;
        const endY = intent.ty;
        const len = Math.max(24, Math.hypot(endX - ex, endY - ey));
        ctx.save();
        ctx.translate(ex, ey);
        ctx.rotate(intent.angle);
        const w = intent.width;
        roundedRectPath(ctx, 0, -w / 2, len, w, 12);
        ctx.fillStyle = 'rgba(137, 91, 135, 0.14)';
        ctx.fill();
        ctx.strokeStyle = 'rgba(137, 91, 135, 0.56)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        ctx.stroke();
        ctx.restore();
        drawArrow(
          ctx,
          lerp(ex, endX, 0.62),
          lerp(ey, endY, 0.62),
          lerp(ex, endX, 0.92),
          lerp(ey, endY, 0.92),
          'rgba(137, 91, 135, 0.7)',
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

  private drawGoldPips(ctx: CanvasRenderingContext2D, grazedPips: Set<number>): void {
    for (const pip of this.sim.pips) {
      if (!pip.alive) continue;
      const grazed = grazedPips.has(pip.id);
      const bob = Math.sin(this.time * 3.2 + pip.id) * 2;
      ctx.save();
      if (grazed) {
        const ringR = pip.r + 10 + Math.sin(this.time * 14) * 3;
        ctx.strokeStyle = PALETTE.gold;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(pip.x, pip.y + bob, ringR, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.fillStyle = grazed ? 'rgba(229, 169, 59, 0.42)' : PALETTE.goldSoft;
      ctx.beginPath();
      ctx.arc(pip.x, pip.y + bob, pip.r + (grazed ? 9 : 6), 0, Math.PI * 2);
      ctx.fill();
      drawStar(
        ctx,
        pip.x,
        pip.y + bob,
        grazed ? pip.r * 1.15 : pip.r,
        pip.r * 0.48,
        5,
        PALETTE.gold,
        PALETTE.ink,
        1.8,
        -Math.PI / 2 + this.time * (grazed ? 2.4 : 0.45)
      );
      ctx.restore();
    }
  }

  private drawEnemies(
    ctx: CanvasRenderingContext2D,
    caughtIds: Set<number>,
    sliceIds: Set<number>,
    koIds: Set<number>
  ): void {
    for (const e of this.sim.enemies) {
      if (!e.alive) continue;
      const vis = this.enemyVisuals.get(e.id);
      const x = vis ? vis.x : e.x;
      const y = vis ? vis.y : e.y;
      const spawnScale = vis && vis.spawnAge < 0.25 ? easeOutBack(vis.spawnAge / 0.25) : 1;
      const sq = vis ? vis.squash : { sx: 1, sy: 1 };
      const flash = vis ? vis.hitFlash : 0;
      const isTargeted = caughtIds.has(e.id) || sliceIds.has(e.id);
      const isKo = koIds.has(e.id);

      ctx.save();
      ctx.translate(x, y);
      ctx.scale(spawnScale * sq.sx, spawnScale * sq.sy);

      if (isTargeted) {
        const pulse = 1 + Math.sin(this.time * 12) * 0.08;
        ctx.strokeStyle = isKo ? PALETTE.gold : PALETTE.terra;
        ctx.lineWidth = 2.8;
        ctx.beginPath();
        ctx.arc(0, 0, (e.r + 6) * pulse, 0, Math.PI * 2);
        ctx.stroke();
      }

      const color = this.enemyColor(e);
      const fill = flash > 0.25 ? PALETTE.white : color;

      if (e.kind === 'orb' || e.kind === 'mini_orb') {
        drawShadowCircle(ctx, 0, 0, e.r, fill, PALETTE.ink, 2.2, 3);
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

      drawHpDots(
        ctx,
        0,
        e.kind === 'boss' ? -e.r - 11 : e.r + 8,
        e.hp,
        e.maxHp,
        e.kind === 'boss' ? PALETTE.plum : PALETTE.white,
        'rgba(30,36,43,0.25)',
        2.4,
        7
      );
      ctx.restore();

      if (isKo) {
        drawFloatingPill(ctx, x, y - e.r - 12, 'KO', PALETTE.terra, PALETTE.white, 8, PALETTE.ink);
      }
    }
  }

  private enemyColor(e: LoopEnemy): string {
    switch (e.kind) {
      case 'orb':
      case 'mini_orb':
        return PALETTE.terra;
      case 'block':
        return PALETTE.cobalt;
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
    let sx = this.playerSquash.sx;
    let sy = this.playerSquash.sy;
    if (this.hopAnim) {
      const p = clamp(this.hopAnim.age / this.hopAnim.duration, 0, 1);
      hopArc = Math.sin(p * Math.PI) * 18;
      sx *= 1 - Math.sin(p * Math.PI) * 0.14;
      sy *= 1 + Math.sin(p * Math.PI) * 0.18;
    }

    drawPlayerToken(ctx, x, y - hopArc, PLAYER_R, {
      showBeacon: this.sim.stageIndex === 0 && this.sim.turns === 0,
      showYouPill: this.sim.stageIndex === 0 && this.sim.turns === 0,
      time: this.time,
      scaleX: sx,
      scaleY: sy,
      hitFlash: this.playerHurtFlash > 0.2,
      shielded: this.sim.playerShield || shieldPreview,
    });
  }

  private drawCandidateLoopFill(ctx: CanvasRenderingContext2D, preview: StrokePreview): void {
    if (preview.poly && preview.lobes.length > 0) {
      const fill = preview.isFigureEight
        ? PALETTE.plumSoft
        : preview.caughtIds.length > 0
          ? PALETTE.terraSoft
          : preview.isShield || preview.hasPipInside
            ? PALETTE.goldSoft
            : PALETTE.sageSoft;

      ctx.save();
      for (const lp of preview.lobes) {
        if (lp.length < 3) continue;
        ctx.beginPath();
        ctx.moveTo(lp[0].x, lp[0].y);
        for (let i = 1; i < lp.length; i++) ctx.lineTo(lp[i].x, lp[i].y);
        ctx.closePath();
        ctx.fillStyle = fill;
        ctx.fill();
      }

      // Dotted bridge closing start-to-end when auto-closing
      const first = preview.points[0];
      const last = preview.points[preview.points.length - 1];
      if (!preview.isFigureEight && Math.hypot(first.x - last.x, first.y - last.y) > 8) {
        ctx.strokeStyle =
          preview.caughtIds.length > 0 ? 'rgba(217, 93, 57, 0.52)' : 'rgba(37, 122, 87, 0.52)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        ctx.beginPath();
        ctx.moveTo(last.x, last.y);
        ctx.lineTo(first.x, first.y);
        ctx.stroke();
      }
      ctx.restore();

      // Double Knot radius preview ring
      if (preview.doubleKnotRadius && preview.doubleKnotCenter) {
        ctx.save();
        ctx.strokeStyle = 'rgba(217, 93, 57, 0.42)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        ctx.arc(preview.doubleKnotCenter.x, preview.doubleKnotCenter.y, preview.doubleKnotRadius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }

      const centroid = polyCentroid(preview.poly);
      if (preview.isFigureEight && preview.caughtIds.length > 0) {
        drawFloatingPill(ctx, centroid.x, centroid.y - 16, 'FIG 8!', PALETTE.plum, PALETTE.white, 9.5, PALETTE.white);
      } else if (preview.caughtIds.length >= 2) {
        drawFloatingPill(ctx, centroid.x, centroid.y, 'MULTI!', PALETTE.terra, PALETTE.white, 10, PALETTE.white);
      } else if ((preview.isHop || preview.isSnapBack) && preview.hopTo) {
        ctx.save();
        ctx.strokeStyle = 'rgba(37, 122, 87, 0.5)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(this.playerDisplay.x, this.playerDisplay.y);
        ctx.lineTo(preview.hopTo.x, preview.hopTo.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = PALETTE.sage;
        ctx.beginPath();
        ctx.arc(preview.hopTo.x, preview.hopTo.y, 4.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
        if (preview.isSnapBack) {
          drawFloatingPill(ctx, preview.hopTo.x, preview.hopTo.y - 16, 'SNAP BACK', PALETTE.sage, PALETTE.white, 8);
        }
      }
    } else if (
      !preview.canceledCut &&
      this.sim.has('RUBBER_BAND') &&
      polylineLength(preview.points) >= RUBBER_BAND_MIN_LEN
    ) {
      const a = preview.points[0];
      const b = preview.points[preview.points.length - 1];
      const hits = preview.slicedIds.length > 0;
      ctx.save();
      ctx.strokeStyle = hits ? 'rgba(217, 93, 57, 0.68)' : 'rgba(124, 130, 135, 0.38)';
      ctx.lineWidth = hits ? 3.2 : 2.2;
      ctx.setLineDash([6, 5]);
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawActiveRibbon(ctx: CanvasRenderingContext2D, preview: StrokePreview): void {
    const pts = preview.points;
    if (pts.length < 2) return;

    const remain = clamp(1 - preview.used / Math.max(1, preview.budget), 0, 1);

    ctx.save();
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.strokeStyle = preview.canceledCut
      ? PALETTE.inkMuted
      : preview.isFigureEight
        ? PALETTE.plum
        : preview.poly && (preview.isShield || preview.hasPipInside)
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

    // Start anchor dot (shows subtle cancel ring when returning to start without looping!)
    if (preview.canceledCut) {
      ctx.strokeStyle = PALETTE.inkMuted;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(pts[0].x, pts[0].y, CANCEL_START_DIST, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }
    ctx.fillStyle = PALETTE.ink;
    ctx.beginPath();
    ctx.arc(pts[0].x, pts[0].y, 3.8, 0, Math.PI * 2);
    ctx.fill();

    // Tip dot + low-ink remaining arc (< 25% ink, shifts coral!)
    const tip = pts[n - 1];
    ctx.fillStyle = remain < 0.25 ? PALETTE.terra : preview.caughtIds.length > 0 ? PALETTE.terra : PALETTE.sage;
    ctx.beginPath();
    ctx.arc(tip.x, tip.y, 4.4, 0, Math.PI * 2);
    ctx.fill();

    if (remain < 0.25) {
      ctx.strokeStyle = 'rgba(217, 93, 57, 0.25)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, 13, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = PALETTE.terra;
      ctx.lineWidth = 3;
      ctx.beginPath();
      ctx.arc(tip.x, tip.y, 13, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * Math.max(0.02, remain / 0.25));
      ctx.stroke();
    }
    ctx.restore();

    if (preview.canceledCut) {
      drawFloatingPill(ctx, pts[0].x, pts[0].y - 24, 'CANCEL', PALETTE.inkSoft, PALETTE.white, 8);
    }

    // Subtle top-center ceramic ink meter bar
    const barW = 112;
    const barH = 6;
    const bx = ARENA.x + (ARENA.w - barW) / 2;
    const by = ARENA.y + 10;
    drawRoundedRect(ctx, bx, by, barW, barH, 3, 'rgba(30, 36, 43, 0.14)');
    if (remain > 0.01) {
      drawRoundedRect(
        ctx,
        bx,
        by,
        Math.max(barH, barW * remain),
        barH,
        3,
        remain < 0.25 ? PALETTE.terra : preview.touchedRim ? PALETTE.gold : PALETTE.ink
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
      ctx.strokeStyle = PALETTE.terra;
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
      for (let i = 1; i < a.points.length; i++) ctx.lineTo(a.points[i].x, a.points[i].y);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawRoomBanner(ctx: CanvasRenderingContext2D): void {
    const t = this.roomBannerAge;
    const alpha = t < 0.18 ? t / 0.18 : t > 0.95 ? Math.max(0, 1 - (t - 0.95) / 0.4) : 1;
    ctx.save();
    ctx.globalAlpha = alpha;
    const w = Math.max(128, this.roomBannerText.length * 8 + 26);
    const h = 28;
    const x = ARENA.x + (ARENA.w - w) / 2;
    const y = ARENA.y + ARENA.h / 2 - 14 - Math.min(10, t * 14);
    drawRoundedRect(ctx, x, y, w, h, 14, PALETTE.ink, PALETTE.white, 1.5, 2);
    ctx.font = `800 11.5px ${FONT_MONO}`;
    ctx.fillStyle = PALETTE.white;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(this.roomBannerText, x + w / 2, y + h / 2 + 0.5);
    ctx.restore();
  }
}

export function createLoopGame(): GamePrototype {
  return new LoopGame();
}
