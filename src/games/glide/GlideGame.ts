import { sound } from '../../core/audio';
import { CanvasController } from '../../core/canvas';
import {
  clamp,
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
  drawDiamond,
  drawFloatingPill,
  drawHazardStripes,
  drawHpDots,
  drawPlayerToken,
  drawPolygon,
  drawRoundedRect,
  drawShadowCircle,
  FONT_MONO,
  PALETTE,
  roundedRectPath,
} from '../../core/palette';
import { createRNG } from '../../core/prng';
import type {
  GameDebugState,
  GameMetadata,
  GamePrototype,
  ShellCallbacks,
  SummaryState,
} from '../../core/types';
import { WORLD_H, WORLD_W } from '../../core/types';
import {
  ALL_DIRS,
  BOARD_H,
  BOARD_W,
  BOARD_X,
  BOARD_Y,
  DIR_VEC,
  GlideSim,
  GRID_SIZE,
  isOuterRing,
  OVERTIME_TURN,
  TILE_SIZE,
  tileCenter,
  tileKey,
  TOTAL_STAGES,
  type Dir,
  type EnemyEntity,
  type GlideEvent,
  type GlideTurnResult,
  type Pos,
  type SlidePreview,
} from './engine';
import { GLIDE_ROUTES, GLIDE_UPGRADES } from './upgrades';

const SLIDE_ANIM_DURATION = 0.14;
const DRAG_PREVIEW_THRESHOLD = 18;
const DRAG_CANCEL_THRESHOLD = 14;

// Compact tactile thumb D-pad geometry inside y:418..542 (124px tall)
const DPAD = {
  cx: 195,
  cy: 480,
  centerR: 25,
  up: { x: 195, y: 438, w: 58, h: 32 },
  down: { x: 195, y: 522, w: 58, h: 32 },
  left: { x: 132, y: 480, w: 54, h: 46 },
  right: { x: 258, y: 480, w: 54, h: 46 },
} as const;

interface TrailFx {
  kind: 'ribbon' | 'echo' | 'beam' | 'flash' | 'arc';
  segments?: Pos[][];
  from?: { x: number; y: number };
  to?: { x: number; y: number };
  tiles?: Pos[];
  color: string;
  width: number;
  life: number;
  maxLife: number;
}

interface EnemyVisual {
  x: number;
  y: number;
  fromX: number;
  fromY: number;
  toX: number;
  toY: number;
  t: number;
  dur: number;
  hitFlash: number;
  scale: number;
}

const ROUTE_LABEL: Record<string, string> = Object.fromEntries(
  GLIDE_ROUTES.map((r) => [r.id, r.title.toUpperCase()])
);

export class GlideGame implements GamePrototype {
  readonly meta: GameMetadata = {
    id: 'glide',
    name: 'GLIDE',
    kicker: '6×6 MOMENTUM',
    tagline: 'Frictionless slides · 3+ tiles = SLAM! + shove into walls or Void Pits.',
    controlSummary: 'Drag to preview, release to slide · D-pad / WASD · Space for Wait/Pulse',
    verbPill: 'SLIDE',
    accent: 'sage',
    icon: 'game_glide',
    upgradeCount: GLIDE_UPGRADES.length,
    totalStages: TOTAL_STAGES,
    legend: [
      { shape: 'player', color: PALETTE.sage, label: 'You', desc: '1–2 bump (1 dmg) · 3+ SLAM! (2 dmg + shove)' },
      { shape: 'ring', color: PALETTE.sage, label: 'Stop Pad', desc: 'Interior anchor halts your slide cleanly' },
      { shape: 'pocket', color: PALETTE.voidWell, label: 'Void Pit', desc: 'Safe rim for you · Instant KO to shoved foes' },
      { shape: 'crystal', color: PALETTE.plum, label: 'Pop Crystal', desc: 'Cross-blast 1 dmg + knockback when hit' },
      { shape: 'pillar', color: PALETTE.wall, label: 'Wall / Obelisk', desc: '+1 CRUSH! dmg on slam · Blocks lasers' },
      { shape: 'circle', color: PALETTE.terra, label: 'Pawn', desc: '1 HP · Steps 1 tile toward you' },
      { shape: 'square', color: PALETTE.cobalt, label: 'Guard', desc: '2 HP · Moves every 2nd turn' },
      { shape: 'triangle', color: PALETTE.ochre, label: 'Hopper', desc: '1 HP · Leaps 2 tiles (friendly fire!)' },
      { shape: 'diamond', color: PALETTE.plum, label: 'Laser', desc: '1 HP · Aims lane, fires next turn (friendly fire!)' },
      { shape: 'hexagon', color: PALETTE.gold, label: 'Splitter', desc: '2 HP · Splits on KO (unless Void KO!)' },
      { shape: 'octagon', color: PALETTE.boss, label: 'Monolith Boss', desc: '12 HP · 2×2 friendly-fire lane slams' },
    ],
  };

  private canvasCtrl: CanvasController | null = null;
  private callbacks: ShellCallbacks | null = null;
  private sim: GlideSim = new GlideSim(createRNG('GLD001'));
  private rafId = 0;
  private lastTime = 0;
  private time = 0;
  private paused = false;

  private particles = new ParticleSystem();
  private shake = new ScreenShake();
  private hitstop = new Hitstop();

  // Player visuals
  private playerDrawX = 0;
  private playerDrawY = 0;
  private playerAnimSegs: Array<Array<{ x: number; y: number }>> = [];
  private playerAnimT = 1;
  private playerAnimDur = SLIDE_ANIM_DURATION;
  private playerSquash = makeSquash();
  private playerHitFlash = 0;
  private bumpNudge = { x: 0, y: 0, life: 0 };

  // Enemy & FX visuals
  private enemyVisuals = new Map<number, EnemyVisual>();
  private fx: TrailFx[] = [];
  private lastChainLabel = 0;

  // Deferred modal transitions for juicy finish
  private pendingUpgradeOffer = false;
  private pendingRunEnd = false;
  private transitionTimer = 0;
  private statusNote = '';

  // Input / preview state
  private pointerDown = false;
  private pointerDownOnDpad = false;
  private pointerStartX = 0;
  private pointerStartY = 0;
  private dragDir: Dir | null = null;
  private hoverDir: Dir | null = null;
  private hoverCenter = false;
  private cachedPreview: SlidePreview | null = null;
  private cachedPreviewKey = '';

  private onPointerDownBound = (e: PointerEvent) => this.handlePointerDown(e);
  private onPointerMoveBound = (e: PointerEvent) => this.handlePointerMove(e);
  private onPointerUpBound = (e: PointerEvent) => this.handlePointerUp(e);
  private onPointerCancelBound = () => this.resetPointer();
  private onPointerLeaveBound = () => {
    if (!this.pointerDown) {
      this.hoverDir = null;
      this.hoverCenter = false;
    }
  };
  private onKeyDownBound = (e: KeyboardEvent) => this.handleKeyDown(e);

  mount(canvas: HTMLCanvasElement, callbacks: ShellCallbacks): void {
    this.unmount();
    this.callbacks = callbacks;
    this.canvasCtrl = new CanvasController(canvas);
    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', this.onPointerDownBound);
    canvas.addEventListener('pointermove', this.onPointerMoveBound);
    canvas.addEventListener('pointerleave', this.onPointerLeaveBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerCancelBound);
    window.addEventListener('keydown', this.onKeyDownBound);

    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  unmount(): void {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = 0;
    }
    if (this.canvasCtrl) {
      const c = this.canvasCtrl.canvas;
      c.removeEventListener('pointerdown', this.onPointerDownBound);
      c.removeEventListener('pointermove', this.onPointerMoveBound);
      c.removeEventListener('pointerleave', this.onPointerLeaveBound);
      this.canvasCtrl.destroy();
      this.canvasCtrl = null;
    }
    window.removeEventListener('pointermove', this.onPointerMoveBound);
    window.removeEventListener('pointerup', this.onPointerUpBound);
    window.removeEventListener('pointercancel', this.onPointerCancelBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    this.callbacks = null;
    this.particles.clear();
    this.fx = [];
    this.enemyVisuals.clear();
    this.resetPointer();
  }

  startNewRun(seedCode?: string, cozy = false): void {
    this.sim = new GlideSim(createRNG(seedCode));
    this.sim.startNewRun(this.sim.seedCode, cozy);
    this.particles.clear();
    this.fx = [];
    this.hitstop.reset();
    this.pendingUpgradeOffer = false;
    this.pendingRunEnd = false;
    this.transitionTimer = 0;
    this.lastChainLabel = 0;
    this.cachedPreview = null;
    this.cachedPreviewKey = '';
    this.statusNote = this.sim.starterModName ? `Starter: ${this.sim.starterModName}` : '';
    this.syncAllVisualsInstant();
    this.emitHud();
    if (this.sim.starterModName) {
      this.callbacks?.onToast?.(`Starter mod: ${this.sim.starterModName}`);
    }
  }

  continueEncore(): void {
    this.sim.continueEncore();
    this.particles.clear();
    this.fx = [];
    this.pendingUpgradeOffer = false;
    this.pendingRunEnd = false;
    this.transitionTimer = 0;
    this.cachedPreview = null;
    this.cachedPreviewKey = '';
    this.statusNote = `Encore Wave ${this.sim.encoreWave}`;
    this.syncAllVisualsInstant();
    this.emitHud();
  }

  applyUpgrade(id: string): void {
    if (this.sim.phase !== 'upgrade') return;
    sound.unlock();
    sound.upgrade();
    this.pendingUpgradeOffer = false;
    this.transitionTimer = 0;
    this.cachedPreview = null;
    this.cachedPreviewKey = '';
    const { nextPhase } = this.sim.applyUpgradeChoice(id);
    if (nextPhase === 'won') {
      this.emitRunEnd();
      return;
    }
    if (nextPhase === 'route') {
      const routes = this.sim.getRouteOptions();
      if (this.callbacks?.onOfferRoutes) {
        this.callbacks.onOfferRoutes(routes, `Stage ${this.sim.stageIndex + 1} cleared · Pick next layout`);
      } else {
        this.chooseRoute(routes[0]?.id ?? 'bumper_lab');
      }
      this.emitHud();
    }
  }

  chooseRoute(routeId: string): void {
    if (this.sim.phase !== 'route' && this.sim.phase !== 'upgrade') return;
    sound.tap();
    this.sim.chooseRoute(routeId);
    this.particles.clear();
    this.fx = [];
    this.cachedPreview = null;
    this.cachedPreviewKey = '';
    this.statusNote = ROUTE_LABEL[routeId] ?? '';
    this.syncAllVisualsInstant();
    this.emitHud();
  }

  setCozy(cozy: boolean): void {
    this.sim.setCozy(cozy);
    this.emitHud();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) this.lastTime = performance.now();
  }

  getDebugState(): GameDebugState {
    return {
      phase: this.sim.phase,
      stage: this.sim.stageIndex + 1,
      hp: this.sim.hp,
      maxHp: this.sim.maxHp,
      tempShields: this.sim.tempShields,
      enemies: this.sim.enemies.length,
      upgrades: Array.from(this.sim.upgrades),
      seedCode: this.sim.seedCode,
      cozy: this.sim.cozy,
      isEncore: this.sim.isEncore,
      turns: this.sim.turns,
      stageTurns: this.sim.stageTurns,
      defeated: this.sim.defeatedCount,
      routeId: this.sim.routeId,
      player: { ...this.sim.player },
      crystals: this.sim.crystals.length,
      obelisks: this.sim.obelisks.length,
      springs: this.sim.springs.length,
      electrified: this.sim.electrified.size,
      overtime: this.sim.isOvertimeActive(),
    };
  }

  // ── HUD & Shell callbacks ────────────────────────────────────
  private emitHud(): void {
    if (!this.callbacks) return;
    const boss = this.sim.enemies.find((e) => e.kind === 'boss');
    const rem = this.sim.enemies.length;
    const remainingLabel = boss
      ? `Boss ${boss.hp}/${boss.maxHp}`
      : `${rem} foe${rem === 1 ? '' : 's'}`;
    const pulseOwned = this.sim.hasPulseMod();
    const hint = this.sim.isBossRoom
      ? 'Monolith Boss · Dodge shaded slam lanes!'
      : this.sim.isOvertimeActive()
        ? 'Overtime Ring active · Move off outer edges!'
        : pulseOwned
          ? 'Drag to preview slide · Tap ochre PULSE'
          : 'Drag to preview · 3+ tiles = SLAM! + shove';

    this.callbacks.onHudChange({
      hp: this.sim.hp,
      maxHp: this.sim.maxHp,
      tempShields: this.sim.tempShields,
      stage: this.sim.isEncore ? this.sim.encoreWave : this.sim.stageIndex + 1,
      totalStages: TOTAL_STAGES,
      isEncore: this.sim.isEncore,
      isBoss: this.sim.isBossRoom,
      seedCode: this.sim.seedCode,
      cozy: this.sim.cozy,
      remainingLabel,
      metricLabel: `T${this.sim.turns} · ${rem} left`,
      statusText: this.statusNote || remainingLabel,
      activeMods: this.sim.ownedUpgradeDefs.slice(),
      hint,
    });
  }

  private emitOfferUpgrades(): void {
    if (!this.callbacks) return;
    const choices = this.sim.getDraftOffers(3);
    const healed = !this.sim.isEncore && this.sim.stageIndex === 2 ? ' · +1 Heart!' : '';
    this.callbacks.onOfferUpgrades(choices, `Stage ${this.sim.stageIndex + 1} cleared${healed}`);
  }

  private emitRunEnd(): void {
    if (!this.callbacks) return;
    const summary: SummaryState = {
      won: this.sim.phase === 'won',
      isEncore: this.sim.isEncore,
      canEncore: this.sim.phase === 'won' && !this.sim.isEncore,
      stage: this.sim.isEncore ? this.sim.encoreWave : this.sim.stagesCleared,
      totalStages: TOTAL_STAGES,
      seedCode: this.sim.seedCode,
      turns: this.sim.turns,
      popped: this.sim.defeatedCount,
      bestChain: this.sim.bestChain,
      extraStat: { label: 'Mod Triggers', value: String(this.sim.modTriggersTotal) },
      activeMods: this.sim.ownedUpgradeDefs.slice(),
    };
    this.callbacks.onRunEnd(summary);
  }

  // ── Input handling ───────────────────────────────────────────
  private hitTestDpad(wx: number, wy: number): Dir | 'center' | null {
    if (Math.hypot(wx - DPAD.cx, wy - DPAD.cy) <= DPAD.centerR + 4) return 'center';
    for (const d of ALL_DIRS) {
      const b = DPAD[d];
      if (Math.abs(wx - b.x) <= b.w / 2 + 5 && Math.abs(wy - b.y) <= b.h / 2 + 5) {
        return d;
      }
    }
    return null;
  }

  private boardHoverDir(wx: number, wy: number): Dir | null {
    if (wx < BOARD_X || wx > BOARD_X + BOARD_W || wy < BOARD_Y || wy > BOARD_Y + BOARD_H) {
      return null;
    }
    const col = Math.floor((wx - BOARD_X) / TILE_SIZE);
    const row = Math.floor((wy - BOARD_Y) / TILE_SIZE);
    const dx = col - this.sim.player.x;
    const dy = row - this.sim.player.y;
    if (dx === 0 && dy === 0) return null;
    if (dx === 0) return dy > 0 ? 'down' : 'up';
    if (dy === 0) return dx > 0 ? 'right' : 'left';
    return null;
  }

  private handlePointerDown(e: PointerEvent): void {
    if (!this.canvasCtrl || this.paused) return;
    sound.unlock();
    const pt = this.canvasCtrl.toWorld(e.clientX, e.clientY);
    this.pointerDown = true;
    this.pointerStartX = pt.x;
    this.pointerStartY = pt.y;
    this.dragDir = null;

    const dpadHit = this.hitTestDpad(pt.x, pt.y);
    this.pointerDownOnDpad = dpadHit !== null;
    if (dpadHit === 'center') {
      this.hoverCenter = true;
      this.hoverDir = null;
    } else if (dpadHit) {
      this.hoverDir = dpadHit;
      this.hoverCenter = false;
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.canvasCtrl || this.paused) return;
    const pt = this.canvasCtrl.toWorld(e.clientX, e.clientY);

    if (this.pointerDown) {
      if (this.pointerDownOnDpad) {
        const hit = this.hitTestDpad(pt.x, pt.y);
        this.hoverCenter = hit === 'center';
        this.hoverDir = hit && hit !== 'center' ? hit : null;
        return;
      }
      const dx = pt.x - this.pointerStartX;
      const dy = pt.y - this.pointerStartY;
      const mag = Math.hypot(dx, dy);
      if (mag >= DRAG_PREVIEW_THRESHOLD) {
        this.dragDir =
          Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
      } else if (mag < DRAG_CANCEL_THRESHOLD) {
        // Dragging back to start cancels cleanly!
        this.dragDir = null;
      }
      return;
    }

    // Desktop hover preview on D-pad arrows or orthogonally aligned board cells
    const hit = this.hitTestDpad(pt.x, pt.y);
    if (hit === 'center') {
      this.hoverCenter = true;
      this.hoverDir = null;
    } else if (hit) {
      this.hoverCenter = false;
      this.hoverDir = hit;
    } else {
      this.hoverCenter = false;
      this.hoverDir = this.boardHoverDir(pt.x, pt.y);
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (!this.pointerDown || !this.canvasCtrl) return;
    const pt = this.canvasCtrl.toWorld(e.clientX, e.clientY);
    if (!this.paused && this.sim.phase === 'playing' && !this.pendingUpgradeOffer && !this.pendingRunEnd) {
      if (this.pointerDownOnDpad) {
        const hit = this.hitTestDpad(pt.x, pt.y);
        if (hit === 'center') this.triggerWait();
        else if (hit) this.triggerSlide(hit);
      } else if (this.dragDir) {
        this.triggerSlide(this.dragDir);
      } else {
        // Quick tap on player waits/pulses; tap on adjacent axis slides
        const pc = tileCenter(this.sim.player.x, this.sim.player.y);
        const dist = Math.hypot(pt.x - pc.x, pt.y - pc.y);
        if (dist < TILE_SIZE * 0.44 && pt.y < BOARD_Y + BOARD_H) {
          this.triggerWait();
        }
      }
    }
    this.resetPointer();
  }

  private resetPointer(): void {
    this.pointerDown = false;
    this.pointerDownOnDpad = false;
    this.dragDir = null;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.paused || this.sim.phase !== 'playing' || this.pendingUpgradeOffer || this.pendingRunEnd) return;
    let dir: Dir | null = null;
    if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') dir = 'up';
    else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') dir = 'down';
    else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') dir = 'left';
    else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') dir = 'right';
    else if (e.key === ' ' || e.key === '.') {
      e.preventDefault();
      sound.unlock();
      this.triggerWait();
      return;
    }
    if (dir) {
      e.preventDefault();
      sound.unlock();
      this.triggerSlide(dir);
    }
  }

  // ── Actions & Event Playback ─────────────────────────────────
  private triggerSlide(dir: Dir): void {
    if (this.sim.phase !== 'playing' || this.pendingUpgradeOffer || this.pendingRunEnd) return;
    const result = this.sim.applySlide(dir);
    this.cachedPreview = null;
    this.cachedPreviewKey = '';
    if (!result.moved) {
      sound.bounce(0);
      const v = DIR_VEC[dir];
      this.bumpNudge = { x: v.x * 7, y: v.y * 7, life: 0.14 };
      triggerSquash(this.playerSquash, 0.22, v.x !== 0 ? 0 : Math.PI / 2);
      return;
    }
    sound.dash();
    this.applyTurnResultVisuals(result, dir);
  }

  private popLabel(
    x: number,
    y: number,
    text: string,
    color: string,
    size = 12,
    maxLife = 0.72,
    bg?: string
  ): void {
    this.particles.label(x, y, text, color as typeof PALETTE.ink, size, maxLife, bg);
  }

  private triggerWait(): void {
    if (this.sim.phase !== 'playing' || this.pendingUpgradeOffer || this.pendingRunEnd) return;
    const result = this.sim.performWait();
    this.cachedPreview = null;
    this.cachedPreviewKey = '';
    if (!result.moved) return;
    if (this.sim.hasPulseMod()) {
      sound.modTrigger();
      const pc = tileCenter(this.sim.player.x, this.sim.player.y);
      this.particles.ring(pc.x, pc.y, 12, 68, PALETTE.ochre, 0.34, 4);
      this.popLabel(pc.x, pc.y - 26, 'PULSE!', PALETTE.ochre, 12, 0.65);
    } else {
      sound.step();
    }
    this.applyTurnResultVisuals(result, null);
  }

  private syncAllVisualsInstant(): void {
    const pc = tileCenter(this.sim.player.x, this.sim.player.y);
    this.playerDrawX = pc.x;
    this.playerDrawY = pc.y;
    this.playerAnimSegs = [[pc]];
    this.playerAnimT = 1;
    this.playerSquash = makeSquash();
    this.playerHitFlash = 0;
    this.bumpNudge.life = 0;
    this.enemyVisuals.clear();
    for (const e of this.sim.enemies) {
      const wp = this.enemyWorldPos(e);
      this.enemyVisuals.set(e.id, {
        x: wp.x,
        y: wp.y,
        fromX: wp.x,
        fromY: wp.y,
        toX: wp.x,
        toY: wp.y,
        t: 1,
        dur: 0.12,
        hitFlash: 0,
        scale: 1,
      });
    }
  }

  private enemyWorldPos(e: EnemyEntity): { x: number; y: number } {
    if (e.size === 2) {
      const a = tileCenter(e.x, e.y);
      const b = tileCenter(e.x + 1, e.y + 1);
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    }
    return tileCenter(e.x, e.y);
  }

  private applyTurnResultVisuals(res: GlideTurnResult, dir: Dir | null): void {
    // Player path tweening (split cleanly across wraps!)
    if (res.pathSegments.length > 0 && res.playerPath.length > 1) {
      this.playerAnimSegs = res.pathSegments.map((seg) => seg.map((p) => tileCenter(p.x, p.y)));
      this.playerAnimT = 0;
      this.playerAnimDur = clamp(0.08 + res.playerPath.length * 0.022, 0.11, 0.22);
      if (dir) {
        triggerSquash(this.playerSquash, res.hitSlam ? 0.34 : 0.2, dir === 'left' || dir === 'right' ? 0 : Math.PI / 2);
      }
      this.fx.push({
        kind: 'ribbon',
        segments: res.pathSegments,
        color: res.hitSlam ? PALETTE.gold : PALETTE.sageLight,
        width: res.hitSlam ? 11 : 6,
        life: 0,
        maxLife: res.hitSlam ? 0.42 : 0.25,
      });
    } else {
      const pc = tileCenter(this.sim.player.x, this.sim.player.y);
      this.playerDrawX = pc.x;
      this.playerDrawY = pc.y;
      this.playerAnimT = 1;
    }

    // Play events
    let pops = 0;
    for (const ev of res.events) {
      this.processVisualEvent(ev, pops);
      if (ev.type === 'pop_enemy' || ev.type === 'void_ko') pops++;
    }

    // Sync enemy visuals for survivors & newly split minis
    const aliveIds = new Set<number>();
    for (const e of this.sim.enemies) {
      aliveIds.add(e.id);
      const target = this.enemyWorldPos(e);
      const cur = this.enemyVisuals.get(e.id);
      if (!cur) {
        this.enemyVisuals.set(e.id, {
          x: target.x,
          y: target.y,
          fromX: target.x,
          fromY: target.y,
          toX: target.x,
          toY: target.y,
          t: 1,
          dur: 0.12,
          hitFlash: 0.12,
          scale: 0.4,
        });
      } else if (Math.hypot(target.x - cur.toX, target.y - cur.toY) > 2) {
        cur.fromX = cur.x;
        cur.fromY = cur.y;
        cur.toX = target.x;
        cur.toY = target.y;
        cur.t = 0;
        cur.dur = 0.13;
      }
    }
    for (const id of Array.from(this.enemyVisuals.keys())) {
      if (!aliveIds.has(id)) this.enemyVisuals.delete(id);
    }

    if (res.chainCount >= 3) {
      this.lastChainLabel = res.chainCount;
      const pc = tileCenter(this.sim.player.x, this.sim.player.y);
      this.popLabel(pc.x, pc.y - 40, `×${res.chainCount} CHAIN!`, PALETTE.gold, 12, 0.85, PALETTE.ink);
    } else {
      this.lastChainLabel = 0;
    }

    if (res.phase === 'upgrade') {
      this.pendingUpgradeOffer = true;
      this.transitionTimer = 0.46;
      sound.stageClear();
      this.particles.confetti(WORLD_W / 2, BOARD_Y + BOARD_H / 2, [PALETTE.sage, PALETTE.gold, PALETTE.terra, PALETTE.cobalt], 26);
    } else if (res.phase === 'won' || res.phase === 'lost') {
      this.pendingRunEnd = true;
      this.transitionTimer = 0.52;
      if (res.phase === 'won') {
        sound.victory();
        this.particles.confetti(WORLD_W / 2, 180, [PALETTE.sage, PALETTE.gold, PALETTE.terra, PALETTE.cobalt, PALETTE.plum], 36);
      } else {
        sound.gameOver();
      }
    }

    this.emitHud();
  }

  private processVisualEvent(ev: GlideEvent, popsSoFar: number): void {
    const pt = ev.to ? tileCenter(ev.to.x, ev.to.y) : null;
    switch (ev.type) {
      case 'slam_label':
        if (pt) {
          this.shake.trigger(4.2);
          this.hitstop.trigger(38);
          sound.impact(1.6);
          this.particles.ring(pt.x, pt.y, 10, 44, PALETTE.gold, 0.28, 3.5);
          this.popLabel(pt.x, pt.y - 22, 'SLAM!', PALETTE.ink, 12, 0.72, PALETTE.gold);
        }
        break;
      case 'crush':
        if (pt) {
          this.shake.trigger(3.6);
          this.hitstop.trigger(30);
          sound.impact(1.3);
          this.particles.burst(pt.x, pt.y, PALETTE.terra, 10, 140, 3.5);
          this.popLabel(pt.x, pt.y - 20, 'CRUSH!', PALETTE.white, 11, 0.72, PALETTE.terra);
        }
        break;
      case 'pinball_rebound':
        if (pt) {
          sound.bounce(3);
          this.particles.ring(pt.x, pt.y, 8, 30, PALETTE.terra, 0.22, 3);
          this.popLabel(pt.x, pt.y - 16, 'BOUNCE!', PALETTE.terra, 10, 0.58);
        }
        break;
      case 'void_ko':
        if (pt) {
          this.shake.trigger(4.0);
          this.hitstop.trigger(42);
          sound.pop(Math.min(9, popsSoFar + 3));
          this.particles.ring(pt.x, pt.y, 26, 4, PALETTE.plum, 0.34, 4);
          this.popLabel(pt.x, pt.y - 18, 'VOID KO!', PALETTE.white, 11, 0.85, PALETTE.voidWell);
        }
        break;
      case 'pop_enemy':
        if (pt) {
          sound.pop(Math.min(9, popsSoFar));
          this.shake.trigger(2.6);
          this.hitstop.trigger(24);
          this.particles.burst(pt.x, pt.y, PALETTE.terra, 12, 160, 4);
        }
        break;
      case 'hit_enemy':
        if (pt) {
          sound.impact(0.9);
          this.particles.burst(pt.x, pt.y, PALETTE.gold, 6, 100, 3);
          if (ev.enemyId !== undefined) {
            const vis = this.enemyVisuals.get(ev.enemyId);
            if (vis) vis.hitFlash = 0.16;
          }
        }
        break;
      case 'crystal_pop':
        if (pt) {
          sound.shatter();
          this.shake.trigger(4.4);
          this.hitstop.trigger(40);
          this.particles.confetti(pt.x, pt.y, [PALETTE.plum, PALETTE.gold, PALETTE.white], 16);
          this.particles.ring(pt.x, pt.y, 8, 62, PALETTE.plum, 0.32, 3.5);
          this.popLabel(pt.x, pt.y - 22, 'CRYSTAL!', PALETTE.white, 11, 0.78, PALETTE.plum);
        }
        break;
      case 'chain_pop':
        if (ev.tiles) {
          this.fx.push({ kind: 'flash', tiles: ev.tiles, color: PALETTE.ochre, width: 1, life: 0, maxLife: 0.24 });
        }
        break;
      case 'wake_sweep':
        if (ev.tiles) {
          this.fx.push({ kind: 'flash', tiles: ev.tiles, color: PALETTE.cobalt, width: 1, life: 0, maxLife: 0.2 });
        }
        break;
      case 'echo_slide':
        if (ev.segments) {
          this.fx.push({ kind: 'echo', segments: ev.segments, color: PALETTE.sageLight, width: 5, life: 0, maxLife: 0.35 });
        }
        break;
      case 'enemy_laser':
        if (ev.from && ev.tiles && ev.tiles.length > 0) {
          const end = ev.tiles[ev.tiles.length - 1];
          sound.impact(1.1);
          this.fx.push({
            kind: 'beam',
            from: tileCenter(ev.from.x, ev.from.y),
            to: tileCenter(end.x, end.y),
            color: PALETTE.terra,
            width: 12,
            life: 0,
            maxLife: 0.28,
          });
        }
        break;
      case 'boss_slam':
        if (ev.tiles) {
          this.shake.trigger(4.8);
          sound.impact(1.8);
          this.fx.push({ kind: 'flash', tiles: ev.tiles, color: PALETTE.boss, width: 1, life: 0, maxLife: 0.32 });
        }
        break;
      case 'friendly_fire':
        if (pt) {
          this.popLabel(pt.x, pt.y - 24, 'FRIENDLY!', PALETTE.white, 9.5, 0.7, PALETTE.cobalt);
        }
        break;
      case 'electric_zap':
        if (pt) {
          sound.modTrigger();
          this.particles.ring(pt.x, pt.y, 6, 30, PALETTE.gold, 0.22, 3);
          this.popLabel(pt.x, pt.y - 18, 'ZAP!', PALETTE.ink, 10, 0.6, PALETTE.gold);
        }
        break;
      case 'spring_launch':
        if (pt) {
          sound.bounce(4);
          this.particles.ring(pt.x, pt.y, 6, 32, PALETTE.sage, 0.24, 3);
          this.popLabel(pt.x, pt.y - 18, 'BOING!', PALETTE.white, 9.5, 0.55, PALETTE.sage);
        }
        break;
      case 'split_spawn':
        if (pt) {
          this.particles.burst(pt.x, pt.y, PALETTE.gold, 6, 80, 2.8);
          this.popLabel(pt.x, pt.y - 16, 'SPLIT!', PALETTE.ink, 9.5, 0.55);
        }
        break;
      case 'bomb_explode':
        if (ev.tiles && pt) {
          sound.impact(1.4);
          this.shake.trigger(3.4);
          this.particles.ring(pt.x, pt.y, 8, 52, PALETTE.terra, 0.26, 3.5);
          this.fx.push({ kind: 'flash', tiles: ev.tiles, color: PALETTE.terra, width: 1, life: 0, maxLife: 0.26 });
        }
        break;
      case 'deflect':
        if (pt) {
          sound.bounce(2);
          this.particles.ring(pt.x, pt.y, 6, 24, PALETTE.cobalt, 0.2, 2.5);
        }
        break;
      case 'crack_break':
        if (pt) {
          this.particles.burst(pt.x, pt.y, PALETTE.ochre, 6, 90, 2.8);
        }
        break;
      case 'overtime_ring':
        this.popLabel(WORLD_W / 2, BOARD_Y + 14, 'OVERTIME RING!', PALETTE.white, 11, 0.85, PALETTE.terra);
        break;
      case 'player_shield_block':
        if (pt) {
          sound.bounce(5);
          this.particles.ring(pt.x, pt.y, 12, 36, PALETTE.cobalt, 0.28, 3.5);
          this.popLabel(pt.x, pt.y - 26, 'BLOCKED!', PALETTE.white, 10, 0.72, PALETTE.cobalt);
        }
        break;
      case 'player_hurt':
        if (pt) {
          sound.hurt();
          this.shake.trigger(4.8);
          this.playerHitFlash = 0.26;
          this.particles.burst(pt.x, pt.y, PALETTE.terra, 10, 120, 3.5);
          this.popLabel(pt.x, pt.y - 26, '-1 ♥', PALETTE.white, 11, 0.75, PALETTE.terra);
        }
        break;
      default:
        break;
    }
  }

  // ── Frame loop ───────────────────────────────────────────────
  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
    this.lastTime = now;
    if (this.paused) return;

    this.time += rawDt;
    if (!this.hitstop.consume(rawDt)) {
      this.update(rawDt);
    }
    this.render();
  };

  private update(dt: number): void {
    this.shake.update(dt);
    this.particles.update(dt);
    updateSquash(this.playerSquash, dt);

    if (this.playerHitFlash > 0) this.playerHitFlash = Math.max(0, this.playerHitFlash - dt);
    if (this.bumpNudge.life > 0) this.bumpNudge.life = Math.max(0, this.bumpNudge.life - dt);

    // Player slide tween along path segments
    if (this.playerAnimT < 1 && this.playerAnimSegs.length > 0) {
      this.playerAnimT = Math.min(1, this.playerAnimT + dt / this.playerAnimDur);
      const eased = easeOutCubic(this.playerAnimT);
      const flat: Array<{ x: number; y: number }> = [];
      for (const seg of this.playerAnimSegs) {
        for (const p of seg) flat.push(p);
      }
      if (flat.length === 1) {
        this.playerDrawX = flat[0].x;
        this.playerDrawY = flat[0].y;
      } else {
        const idxF = eased * (flat.length - 1);
        const i = Math.min(flat.length - 2, Math.floor(idxF));
        const localT = idxF - i;
        const a = flat[i];
        const b = flat[i + 1];
        // Snap cleanly across wrap teleports
        if (Math.hypot(b.x - a.x, b.y - a.y) > TILE_SIZE * 2.2) {
          this.playerDrawX = localT < 0.5 ? a.x : b.x;
          this.playerDrawY = localT < 0.5 ? a.y : b.y;
        } else {
          this.playerDrawX = lerp(a.x, b.x, localT);
          this.playerDrawY = lerp(a.y, b.y, localT);
        }
      }
    } else {
      const pc = tileCenter(this.sim.player.x, this.sim.player.y);
      this.playerDrawX = pc.x;
      this.playerDrawY = pc.y;
    }

    // Enemy visuals
    for (const vis of this.enemyVisuals.values()) {
      if (vis.t < 1) {
        vis.t = Math.min(1, vis.t + dt / vis.dur);
        const e = easeOutCubic(vis.t);
        vis.x = lerp(vis.fromX, vis.toX, e);
        vis.y = lerp(vis.fromY, vis.toY, e);
      }
      if (vis.hitFlash > 0) vis.hitFlash = Math.max(0, vis.hitFlash - dt);
      if (vis.scale < 1) vis.scale = Math.min(1, vis.scale + dt * 4.5);
    }

    // FX expiry
    for (let i = this.fx.length - 1; i >= 0; i--) {
      this.fx[i].life += dt;
      if (this.fx[i].life >= this.fx[i].maxLife) this.fx.splice(i, 1);
    }

    // Deferred modal opens
    if (this.pendingUpgradeOffer) {
      this.transitionTimer -= dt;
      if (this.transitionTimer <= 0) {
        this.pendingUpgradeOffer = false;
        this.emitOfferUpgrades();
      }
    } else if (this.pendingRunEnd) {
      this.transitionTimer -= dt;
      if (this.transitionTimer <= 0) {
        this.pendingRunEnd = false;
        this.emitRunEnd();
      }
    }
  }

  private getActivePreview(): SlidePreview | null {
    if (this.sim.phase !== 'playing' || this.pendingUpgradeOffer || this.pendingRunEnd) return null;
    const dir = this.dragDir ?? this.hoverDir;
    if (!dir) return null;
    const key = `${dir}|${this.sim.turns}|${this.sim.player.x},${this.sim.player.y}`;
    if (this.cachedPreview && this.cachedPreviewKey === key) return this.cachedPreview;
    this.cachedPreview = this.sim.previewSlide(dir);
    this.cachedPreviewKey = key;
    return this.cachedPreview;
  }

  // ── Rendering ────────────────────────────────────────────────
  private render(): void {
    if (!this.canvasCtrl) return;
    const ctx = this.canvasCtrl.ctx;
    ctx.save();
    ctx.fillStyle = PALETTE.paper;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle paper grain dots
    ctx.fillStyle = 'rgba(30, 36, 43, 0.03)';
    for (let y = 14; y < WORLD_H; y += 26) {
      for (let x = 14; x < WORLD_W; x += 26) {
        ctx.fillRect(x, y, 2, 2);
      }
    }

    ctx.translate(this.shake.x, this.shake.y);

    this.drawTopBanner(ctx);
    drawArenaSurface(ctx, BOARD_X, BOARD_Y, BOARD_W, BOARD_H, 16);
    this.drawBoardTiles(ctx);
    this.drawEnemyTelegraphs(ctx);
    this.drawOverlays(ctx);
    this.drawFx(ctx);

    const preview = this.getActivePreview();
    if (preview) {
      this.drawPreview(ctx, preview);
    }

    this.drawEntities(ctx);
    this.drawPlayer(ctx);
    if (preview) {
      this.drawPreviewPills(ctx, preview);
    }
    this.particles.draw(ctx);

    ctx.restore();

    // Crisp un-shaken bottom thumb D-pad
    this.drawDpad(ctx);
  }

  private drawTopBanner(ctx: CanvasRenderingContext2D): void {
    const routeTitle = ROUTE_LABEL[this.sim.routeId] ?? 'MOMENTUM ARENA';
    const stageStr = this.sim.isEncore
      ? `ENCORE ${this.sim.encoreWave}`
      : `STAGE ${this.sim.stageIndex + 1}/${TOTAL_STAGES}`;
    const overtime = this.sim.isOvertimeActive();

    drawRoundedRect(ctx, 27, 14, BOARD_W, 30, 12, PALETTE.card, PALETTE.lineStrong, 1.4, 2);
    ctx.save();
    ctx.font = `800 10.5px ${FONT_MONO}`;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.fillStyle = PALETTE.ink;
    ctx.fillText(`${stageStr} · ${routeTitle}`, 39, 29.5);

    ctx.textAlign = 'right';
    if (overtime) {
      ctx.fillStyle = PALETTE.terra;
      ctx.fillText('OVERTIME RING', BOARD_X + BOARD_W - 12, 29.5);
    } else if (this.sim.cozy) {
      ctx.fillStyle = PALETTE.sage;
      ctx.fillText('COZY · NO FAIL', BOARD_X + BOARD_W - 12, 29.5);
    } else {
      const rem = Math.max(0, OVERTIME_TURN - this.sim.stageTurns);
      ctx.fillStyle = rem <= 8 ? PALETTE.ochre : PALETTE.inkMuted;
      ctx.fillText(`T${this.sim.stageTurns} · RING ${rem}`, BOARD_X + BOARD_W - 12, 29.5);
    }
    ctx.restore();
  }

  private drawBoardTiles(ctx: CanvasRenderingContext2D): void {
    const overtime = this.sim.isOvertimeActive();
    const otPulse = 0.5 + 0.5 * Math.sin(this.time * 5);

    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const px = BOARD_X + x * TILE_SIZE;
        const py = BOARD_Y + y * TILE_SIZE;
        const tile = this.sim.tiles[y][x];
        const isAlt = (x + y) % 2 === 1;

        // Base floor cell
        drawRoundedRect(
          ctx,
          px + 2,
          py + 2,
          TILE_SIZE - 4,
          TILE_SIZE - 4,
          8,
          isAlt ? PALETTE.boardAlt : PALETTE.board,
          'rgba(30,36,43,0.06)',
          1
        );

        // Overtime outer ring warning
        if (overtime && isOuterRing(x, y) && tile !== 'wall' && tile !== 'void') {
          drawHazardStripes(
            ctx,
            px + 3,
            py + 3,
            TILE_SIZE - 6,
            TILE_SIZE - 6,
            7,
            `rgba(217, 93, 57, ${0.18 + otPulse * 0.16})`,
            10,
            2
          );
        }

        if (tile === 'wall') {
          drawRoundedRect(ctx, px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6, 9, PALETTE.wall, PALETTE.ink, 2, 2.5);
          drawRoundedRect(ctx, px + 8, py + 7, TILE_SIZE - 16, 10, 4, PALETTE.wallHighlight);
        } else if (tile === 'void') {
          drawRoundedRect(ctx, px + 3, py + 3, TILE_SIZE - 6, TILE_SIZE - 6, 10, PALETTE.voidWell, PALETTE.ink, 2);
          drawHazardStripes(ctx, px + 4, py + 4, TILE_SIZE - 8, TILE_SIZE - 8, 9, 'rgba(137, 91, 135, 0.28)', 9, 2);
          const c = tileCenter(x, y);
          ctx.save();
          ctx.beginPath();
          ctx.arc(c.x, c.y, 13, 0, Math.PI * 2);
          ctx.strokeStyle = 'rgba(255,255,255,0.16)';
          ctx.lineWidth = 1.5;
          ctx.stroke();
          ctx.beginPath();
          ctx.arc(c.x, c.y, 6, 0, Math.PI * 2);
          ctx.fillStyle = '#0E1116';
          ctx.fill();
          ctx.restore();
        } else if (tile === 'anchor') {
          const c = tileCenter(x, y);
          ctx.save();
          ctx.beginPath();
          ctx.arc(c.x, c.y, 16, 0, Math.PI * 2);
          ctx.fillStyle = 'rgba(37, 122, 87, 0.1)';
          ctx.fill();
          ctx.setLineDash([4, 3]);
          ctx.strokeStyle = PALETTE.sage;
          ctx.lineWidth = 2.2;
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.beginPath();
          ctx.arc(c.x, c.y, 4.5, 0, Math.PI * 2);
          ctx.fillStyle = PALETTE.sage;
          ctx.fill();
          ctx.restore();
        } else if (tile === 'crack') {
          const c = tileCenter(x, y);
          ctx.save();
          ctx.strokeStyle = PALETTE.ochre;
          ctx.lineWidth = 2.2;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(c.x - 14, c.y - 10);
          ctx.lineTo(c.x - 3, c.y - 2);
          ctx.lineTo(c.x + 5, c.y - 9);
          ctx.moveTo(c.x - 3, c.y - 2);
          ctx.lineTo(c.x + 11, c.y + 8);
          ctx.moveTo(c.x + 1, c.y + 2);
          ctx.lineTo(c.x - 8, c.y + 13);
          ctx.stroke();
          ctx.restore();
        } else if (tile === 'bumper_slash' || tile === 'bumper_backslash') {
          drawRoundedRect(ctx, px + 6, py + 6, TILE_SIZE - 12, TILE_SIZE - 12, 10, PALETTE.cobaltSoft, PALETTE.cobalt, 1.5);
          ctx.save();
          ctx.strokeStyle = PALETTE.ink;
          ctx.lineWidth = 9;
          ctx.lineCap = 'round';
          ctx.beginPath();
          if (tile === 'bumper_slash') {
            ctx.moveTo(px + 14, py + TILE_SIZE - 14);
            ctx.lineTo(px + TILE_SIZE - 14, py + 14);
          } else {
            ctx.moveTo(px + 14, py + 14);
            ctx.lineTo(px + TILE_SIZE - 14, py + TILE_SIZE - 14);
          }
          ctx.stroke();
          ctx.strokeStyle = PALETTE.cobalt;
          ctx.lineWidth = 5;
          ctx.stroke();
          ctx.strokeStyle = 'rgba(255,255,255,0.6)';
          ctx.lineWidth = 1.6;
          ctx.stroke();
          ctx.restore();
        }
      }
    }

    // Wrap-board subtle gold portal ticks on outer edge
    if (this.sim.hasUpgrade('WRAP_BOARD')) {
      ctx.save();
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 2.6;
      ctx.setLineDash([7, 7]);
      roundedRectPath(ctx, BOARD_X - 1, BOARD_Y - 1, BOARD_W + 2, BOARD_H + 2, 16);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }
  }

  private drawOverlays(ctx: CanvasRenderingContext2D): void {
    // Electrified tiles
    const sparkPulse = 0.5 + 0.5 * Math.sin(this.time * 10);
    for (const k of this.sim.electrified) {
      const [xs, ys] = k.split(',');
      const x = Number(xs);
      const y = Number(ys);
      const px = BOARD_X + x * TILE_SIZE;
      const py = BOARD_Y + y * TILE_SIZE;
      ctx.save();
      roundedRectPath(ctx, px + 4, py + 4, TILE_SIZE - 8, TILE_SIZE - 8, 7);
      ctx.strokeStyle = `rgba(229, 169, 59, ${0.55 + sparkPulse * 0.4})`;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Spring pads
    for (const sp of this.sim.springs) {
      const c = tileCenter(sp.x, sp.y);
      ctx.save();
      ctx.fillStyle = PALETTE.sageSoft;
      ctx.strokeStyle = PALETTE.sage;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(c.x, c.y, 17, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(c.x - 8, c.y + 4);
      ctx.lineTo(c.x, c.y - 4);
      ctx.lineTo(c.x + 8, c.y + 4);
      ctx.moveTo(c.x - 6, c.y - 2);
      ctx.lineTo(c.x, c.y - 8);
      ctx.lineTo(c.x + 6, c.y - 2);
      ctx.stroke();
      ctx.restore();
    }

    // Temporary Obelisks
    for (const ob of this.sim.obelisks) {
      const c = tileCenter(ob.x, ob.y);
      drawPolygon(ctx, c.x, c.y, 19, 8, -Math.PI / 8, PALETTE.stone, PALETTE.ink, 2, 2.5);
      drawHpDots(ctx, c.x, c.y + 1, ob.ttl, 2, PALETTE.white, 'rgba(30,36,43,0.35)', 2.4, 7);
    }

    // Timer Bombs
    for (const b of this.sim.bombs) {
      const c = tileCenter(b.x, b.y);
      const urgent = b.fuse === 1;
      const pulse = urgent ? 1 + 0.1 * Math.sin(this.time * 12) : 1;
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(pulse, pulse);
      drawShadowCircle(ctx, 0, 0, 12, urgent ? PALETTE.terra : PALETTE.ink, PALETTE.ink, 2, 2);
      ctx.fillStyle = PALETTE.white;
      ctx.font = `800 11px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(b.fuse), 0, 0.5);
      ctx.restore();
    }

    // Volatile Pop Crystals
    for (const cr of this.sim.crystals) {
      const c = tileCenter(cr.x, cr.y);
      const bob = Math.sin(this.time * 4 + cr.id) * 1.8;
      ctx.save();
      ctx.translate(c.x, c.y + bob);
      drawDiamond(ctx, 0, 0, 15, PALETTE.plum, PALETTE.ink, 2, 2.5);
      drawDiamond(ctx, -2, -2, 6.5, 'rgba(255,255,255,0.45)', undefined, 0, 0);
      ctx.restore();
    }
  }

  private drawEnemyTelegraphs(ctx: CanvasRenderingContext2D): void {
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 6);
    for (const e of this.sim.enemies) {
      const it = e.intent;
      if (it.kind === 'aim_laser' || it.kind === 'fire_laser') {
        if (it.tiles.length === 0) continue;
        const start = tileCenter(e.x, e.y);
        const last = it.tiles[it.tiles.length - 1];
        const end = tileCenter(last.x, last.y);
        const firing = it.kind === 'fire_laser';
        ctx.save();
        ctx.strokeStyle = firing
          ? `rgba(217, 93, 57, ${0.55 + pulse * 0.35})`
          : `rgba(217, 155, 38, ${0.42 + pulse * 0.25})`;
        ctx.lineWidth = firing ? 7 : 3;
        ctx.setLineDash(firing ? [8, 4] : [5, 5]);
        ctx.beginPath();
        ctx.moveTo(start.x, start.y);
        ctx.lineTo(end.x, end.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      } else if (it.kind === 'boss_slam') {
        for (const t of it.tiles) {
          const px = BOARD_X + t.x * TILE_SIZE;
          const py = BOARD_Y + t.y * TILE_SIZE;
          drawHazardStripes(
            ctx,
            px + 3,
            py + 3,
            TILE_SIZE - 6,
            TILE_SIZE - 6,
            7,
            `rgba(122, 36, 24, ${0.22 + pulse * 0.2})`,
            8,
            2.4
          );
        }
      } else if (it.kind === 'leap') {
        const dest = tileCenter(it.to.x, it.to.y);
        ctx.save();
        ctx.beginPath();
        ctx.arc(dest.x, dest.y, 13, 0, Math.PI * 2);
        ctx.strokeStyle = it.friendlyFire ? PALETTE.cobalt : PALETTE.ochre;
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }
  }

  private drawFx(ctx: CanvasRenderingContext2D): void {
    for (const fx of this.fx) {
      const t = fx.life / fx.maxLife;
      ctx.save();
      ctx.globalAlpha = 1 - t;
      if ((fx.kind === 'ribbon' || fx.kind === 'echo') && fx.segments) {
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = fx.width * (1 - t * 0.45);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        if (fx.kind === 'echo') ctx.setLineDash([6, 6]);
        for (const seg of fx.segments) {
          if (seg.length < 2) continue;
          ctx.beginPath();
          seg.forEach((p, idx) => {
            const wp = tileCenter(p.x, p.y);
            if (idx === 0) ctx.moveTo(wp.x, wp.y);
            else ctx.lineTo(wp.x, wp.y);
          });
          ctx.stroke();
        }
        ctx.setLineDash([]);
      } else if (fx.kind === 'beam' && fx.from && fx.to) {
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = fx.width * (1 - t * 0.5);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(fx.from.x, fx.from.y);
        ctx.lineTo(fx.to.x, fx.to.y);
        ctx.stroke();
        ctx.strokeStyle = PALETTE.white;
        ctx.lineWidth = fx.width * 0.36 * (1 - t * 0.6);
        ctx.stroke();
      } else if (fx.kind === 'flash' && fx.tiles) {
        ctx.fillStyle = fx.color;
        ctx.globalAlpha = (1 - t) * 0.45;
        for (const p of fx.tiles) {
          roundedRectPath(ctx, BOARD_X + p.x * TILE_SIZE + 4, BOARD_Y + p.y * TILE_SIZE + 4, TILE_SIZE - 8, TILE_SIZE - 8, 8);
          ctx.fill();
        }
      }
      ctx.restore();
    }
  }

  private drawPreview(ctx: CanvasRenderingContext2D, pv: SlidePreview): void {
    if (!pv.moved) return;

    // Wake flank highlight ticks
    if (pv.wakeTiles.length > 0) {
      ctx.save();
      ctx.fillStyle = 'rgba(54, 104, 153, 0.16)';
      for (const wt of pv.wakeTiles) {
        roundedRectPath(ctx, BOARD_X + wt.x * TILE_SIZE + 6, BOARD_Y + wt.y * TILE_SIZE + 6, TILE_SIZE - 12, TILE_SIZE - 12, 8);
        ctx.fill();
      }
      ctx.restore();
    }

    // Shadow echo preview path
    if (pv.echoSegments.length > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(73, 184, 157, 0.72)';
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.setLineDash([5, 6]);
      for (const seg of pv.echoSegments) {
        if (seg.length < 2) continue;
        ctx.beginPath();
        seg.forEach((p, idx) => {
          const wp = tileCenter(p.x, p.y);
          if (idx === 0) ctx.moveTo(wp.x, wp.y);
          else ctx.lineTo(wp.x, wp.y);
        });
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Primary slide polyline across non-wrapping segments
    ctx.save();
    ctx.strokeStyle = pv.isSlam ? PALETTE.gold : PALETTE.sage;
    ctx.lineWidth = pv.isSlam ? 5.5 : 4;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.setLineDash(pv.isSlam ? [] : [7, 5]);
    for (const seg of pv.segments) {
      if (seg.length < 2) continue;
      ctx.beginPath();
      seg.forEach((p, idx) => {
        const wp = tileCenter(p.x, p.y);
        if (idx === 0) ctx.moveTo(wp.x, wp.y);
        else ctx.lineTo(wp.x, wp.y);
      });
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Deflector bounce dots
    for (const df of pv.deflects) {
      const wp = tileCenter(df.x, df.y);
      drawShadowCircle(ctx, wp.x, wp.y, 5, PALETTE.cobalt, PALETTE.white, 1.5, 0);
    }

    // Landing ring
    const endWp = tileCenter(pv.stopPos.x, pv.stopPos.y);
    ctx.beginPath();
    ctx.arc(endWp.x, endWp.y, pv.stopPadHit ? 19 : 15, 0, Math.PI * 2);
    ctx.strokeStyle = pv.isSlam ? PALETTE.gold : PALETTE.sage;
    ctx.lineWidth = 3;
    ctx.stroke();
    ctx.fillStyle = pv.isSlam ? 'rgba(229, 169, 59, 0.16)' : 'rgba(37, 122, 87, 0.12)';
    ctx.fill();
    ctx.restore();
  }

  private drawPreviewPills(ctx: CanvasRenderingContext2D, pv: SlidePreview): void {
    const shown = new Set<string>();
    for (const p of pv.pills) {
      const k = `${p.x},${p.y}`;
      if (shown.has(k) && p.kind === 'dmg') continue;
      shown.add(k);
      const wp = tileCenter(p.x, p.y);
      const bg =
        p.kind === 'slam'
          ? PALETTE.gold
          : p.kind === 'void'
            ? PALETTE.voidWell
            : p.kind === 'crystal'
              ? PALETTE.plum
              : p.kind === 'crush'
                ? PALETTE.terra
                : p.kind === 'zap'
                  ? PALETTE.gold
                  : p.kind === 'swap'
                    ? PALETTE.cobalt
                    : PALETTE.ink;
      const fg = p.kind === 'slam' || p.kind === 'zap' ? PALETTE.ink : PALETTE.white;
      drawFloatingPill(ctx, wp.x, wp.y - 24, p.text, bg, fg, 8.8, PALETTE.ink);
    }
  }

  private drawEntities(ctx: CanvasRenderingContext2D): void {
    for (const e of this.sim.enemies) {
      const vis = this.enemyVisuals.get(e.id);
      const wp = vis ? { x: vis.x, y: vis.y } : this.enemyWorldPos(e);
      const scale = vis?.scale ?? 1;
      const flash = (vis?.hitFlash ?? 0) > 0;
      const resting = e.kind === 'guard' && e.intent.kind === 'rest';

      ctx.save();
      ctx.translate(wp.x, wp.y);
      ctx.scale(scale, scale);

      if (e.kind === 'boss') {
        const bw = TILE_SIZE * 2 - 14;
        const bh = TILE_SIZE * 2 - 14;
        drawRoundedRect(ctx, -bw / 2, -bh / 2, bw, bh, 18, flash ? PALETTE.gold : PALETTE.boss, PALETTE.ink, 2.5, 4);
        drawPolygon(ctx, 0, -6, 22, 8, -Math.PI / 8, 'rgba(255,255,255,0.14)', undefined, 0, 0);
        drawHpDots(ctx, 0, 22, e.hp, e.maxHp, PALETTE.gold, 'rgba(0,0,0,0.35)', 2.4, 7);
        ctx.fillStyle = PALETTE.white;
        ctx.font = `800 11px ${FONT_MONO}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`${e.hp}`, 0, -6);
      } else if (e.kind === 'pawn') {
        const r = e.isMini ? 12 : 16;
        drawShadowCircle(ctx, 0, 0, r, flash ? PALETTE.gold : PALETTE.terra, PALETTE.ink, 2.2, 2.5);
        if (!e.isMini) drawShadowCircle(ctx, 0, -3, 4.5, 'rgba(255,255,255,0.32)', undefined, 0, 0);
      } else if (e.kind === 'guard') {
        const s = 32;
        drawRoundedRect(ctx, -s / 2, -s / 2, s, s, 9, flash ? PALETTE.gold : PALETTE.cobalt, PALETTE.ink, 2.2, 2.5);
        drawHpDots(ctx, 0, 2, e.hp, e.maxHp, PALETTE.white, 'rgba(0,0,0,0.3)', 2.6, 8);
        if (resting) {
          ctx.fillStyle = PALETTE.white;
          ctx.font = `800 8.5px ${FONT_MONO}`;
          ctx.textAlign = 'center';
          ctx.fillText('Zz', 0, -9);
        }
      } else if (e.kind === 'hopper') {
        drawPolygon(ctx, 0, 2, 18, 3, -Math.PI / 2, flash ? PALETTE.white : PALETTE.ochre, PALETTE.ink, 2.2, 2.5);
      } else if (e.kind === 'laser') {
        drawDiamond(ctx, 0, 0, 18, flash ? PALETTE.gold : PALETTE.plum, PALETTE.ink, 2.2, 2.5);
        drawShadowCircle(ctx, 0, 0, 5.5, e.intent.kind === 'fire_laser' ? PALETTE.terra : PALETTE.white, PALETTE.ink, 1.5, 0);
      } else if (e.kind === 'splitter') {
        drawPolygon(ctx, 0, 0, 17, 6, 0, flash ? PALETTE.white : PALETTE.gold, PALETTE.ink, 2.2, 2.5);
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 1.8;
        ctx.beginPath();
        ctx.moveTo(-7, -10);
        ctx.lineTo(7, 10);
        ctx.stroke();
        drawHpDots(ctx, 0, 1, e.hp, e.maxHp, PALETTE.ink, 'rgba(255,255,255,0.45)', 2.4, 7.5);
      }

      ctx.restore();
    }
  }

  private drawPlayer(ctx: CanvasRenderingContext2D): void {
    const x = this.playerDrawX + this.bumpNudge.x * (this.bumpNudge.life / 0.14);
    const y = this.playerDrawY + this.bumpNudge.y * (this.bumpNudge.life / 0.14);
    drawPlayerToken(ctx, x, y, 18, {
      showBeacon: this.sim.turns === 0 && !this.dragDir && !this.hoverDir,
      time: this.time,
      scaleX: this.playerSquash.sx,
      scaleY: this.playerSquash.sy,
      angle: this.playerSquash.angle,
      hitFlash: this.playerHitFlash > 0,
      shielded: this.sim.tempShields > 0,
    });
  }

  private drawDpad(ctx: CanvasRenderingContext2D): void {
    // Tactile tray backing
    drawRoundedRect(ctx, 76, 412, 238, 134, 24, PALETTE.tray, PALETTE.lineStrong, 1.4, 3);

    const pulseOwned = this.sim.hasPulseMod();
    const activePreviewDir = this.dragDir ?? this.hoverDir;

    // 4 directional buttons
    for (const d of ALL_DIRS) {
      const b = DPAD[d];
      const can = this.sim.canSlideDir(d);
      const active = activePreviewDir === d;
      const fill = active ? PALETTE.sage : can ? PALETTE.card : PALETTE.recess;
      const fg = active ? PALETTE.white : can ? PALETTE.ink : PALETTE.inkMuted;
      drawRoundedRect(
        ctx,
        b.x - b.w / 2,
        b.y - b.h / 2,
        b.w,
        b.h,
        12,
        fill,
        active ? PALETTE.ink : can ? PALETTE.ink : PALETTE.lineStrong,
        active ? 2.2 : 1.6,
        active ? 1 : 2.5
      );

      // Crisp arrow chevron
      ctx.save();
      ctx.translate(b.x, b.y);
      const rot = d === 'right' ? 0 : d === 'down' ? Math.PI / 2 : d === 'left' ? Math.PI : -Math.PI / 2;
      ctx.rotate(rot);
      ctx.strokeStyle = fg;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(-4, -7);
      ctx.lineTo(5, 0);
      ctx.lineTo(-4, 7);
      ctx.stroke();
      ctx.restore();
    }

    // Center WAIT / PULSE button (turns ochre when a Wait-Pulse mod is owned!)
    const cFill = pulseOwned
      ? this.hoverCenter
        ? PALETTE.gold
        : PALETTE.ochre
      : this.hoverCenter
        ? PALETTE.boardAlt
        : PALETTE.card;
    const cFg = pulseOwned ? PALETTE.ink : PALETTE.inkSoft;
    if (pulseOwned) {
      const pulse = 0.5 + 0.5 * Math.sin(this.time * 4.2);
      ctx.save();
      ctx.beginPath();
      ctx.arc(DPAD.cx, DPAD.cy, DPAD.centerR + 4 + pulse * 3, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(217, 155, 38, ${0.42 - pulse * 0.25})`;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.restore();
    }
    drawShadowCircle(ctx, DPAD.cx, DPAD.cy, DPAD.centerR, cFill, PALETTE.ink, 2.2, 2.5);
    ctx.save();
    ctx.fillStyle = cFg;
    ctx.font = `800 ${pulseOwned ? 9.5 : 9}px ${FONT_MONO}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(pulseOwned ? 'PULSE' : 'WAIT', DPAD.cx, DPAD.cy + 0.5);
    ctx.restore();
  }
}

export function createGlideGame(): GamePrototype {
  return new GlideGame();
}
