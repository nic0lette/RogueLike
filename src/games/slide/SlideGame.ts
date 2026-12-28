import { sound } from '../../core/audio';
import { CanvasController } from '../../core/canvas';
import {
  clamp,
  createRng,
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
  PALETTE,
} from '../../core/palette';
import type {
  GameCallbacks,
  GameDebugState,
  GamePrototype,
  LegendItem,
  RunSummary,
  UpgradeDef,
} from '../../core/types';
import { WORLD_H, WORLD_W } from '../../core/types';
import {
  BOARD_H,
  BOARD_W,
  BOARD_X,
  BOARD_Y,
  DIR_VEC,
  GRID_SIZE,
  PLAYER_MAX_HP,
  SlideEngine,
  TILE_SIZE,
  tileCenter,
  TOTAL_ROOMS,
  type Dir,
  type EnemyEntity,
  type Pos,
  type SlideEvent,
  type SlideTurnResult,
} from './rooms';
import { SLIDE_UPGRADES } from './upgrades';

const SLIDE_DURATION = 0.13;
const SWIPE_THRESHOLD = 22;

interface VisualEffect {
  kind:
    | 'beam'
    | 'line'
    | 'tile_flash'
    | 'echo_path'
    | 'slide_trail'
    | 'swap_arc'
    | 'wake_arc';
  points?: Array<{ x: number; y: number }>;
  tiles?: Pos[];
  from?: { x: number; y: number };
  to?: { x: number; y: number };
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
  duration: number;
  hitFlash: number;
  squash: number;
}

export class SlideGame implements GamePrototype {
  readonly id = 'glide' as const;
  readonly name = 'GLIDE';
  readonly subtitle = '6×6 Momentum Grid';
  readonly controlSummary = 'Swipe to slide · Tap self, center dot, or Space to wait';
  readonly chillFactor = 'Turn-based · Zero timer · Full intent preview';
  readonly legend: LegendItem[] = [
    { shape: 'player', color: PALETTE.player, label: 'You', desc: 'Slide straight · 3+ tiles = 2 dmg Slam!' },
    { shape: 'ring', color: PALETTE.player, label: 'Stop Pad', desc: 'Halts your slide mid-board' },
    { shape: 'circle', color: PALETTE.coral, label: 'Pawn', desc: '1 HP · Steps 1 tile toward you' },
    { shape: 'square', color: PALETTE.slate, label: 'Guard', desc: '2 HP · Moves every 2nd turn' },
    { shape: 'triangle', color: PALETTE.ochre, label: 'Hopper', desc: '1 HP · Leaps 2 tiles cardinally' },
    { shape: 'diamond', color: PALETTE.plum, label: 'Laser', desc: '1 HP · Aims lane, then fires next turn' },
    { shape: 'monolith', color: PALETTE.wall, label: 'Monolith', desc: '10 HP · 2×2 Boss alternating lane slams' },
  ];

  private canvasCtrl: CanvasController | null = null;
  private callbacks: GameCallbacks | null = null;
  private engine: SlideEngine = new SlideEngine(createRng(1));
  private seed = 1;
  private rafId = 0;
  private lastTime = 0;
  private time = 0;
  private paused = false;

  private particles = new ParticleSystem();
  private shake = new ScreenShake();
  private hitstop = new Hitstop();

  // Player animation state (in world coords)
  private playerDrawX = 0;
  private playerDrawY = 0;
  private playerAnimPath: Array<{ x: number; y: number }> = [];
  private playerAnimT = 1;
  private playerAnimDur = SLIDE_DURATION;
  private playerSquashX = 1;
  private playerSquashY = 1;
  private playerHurtFlash = 0;
  private bumpNudge = { x: 0, y: 0, life: 0 };

  // Enemy animation state
  private enemyVisuals = new Map<number, EnemyVisual>();
  private fxList: VisualEffect[] = [];

  // Deferred transitions for juicy beats
  private pendingOfferUpgrades = false;
  private pendingRunEnd = false;
  private transitionTimer = 0;
  private lastComboStep = 0;
  private hintText = 'Swipe to slide · Tap center • to wait';
  private pendingInputAction: Dir | 'wait' | null = null;

  // Input state
  private pointerDown = false;
  private pointerStartX = 0;
  private pointerStartY = 0;
  private pointerCurrentX = 0;
  private pointerCurrentY = 0;
  private dragDir: Dir | null = null;
  private pointerSwiped = false;

  // Bound event listeners
  private onPointerDownBound = (e: PointerEvent) => this.handlePointerDown(e);
  private onPointerMoveBound = (e: PointerEvent) => this.handlePointerMove(e);
  private onPointerUpBound = (e: PointerEvent) => this.handlePointerUp(e);
  private onPointerCancelBound = () => this.resetPointer();
  private onKeyDownBound = (e: KeyboardEvent) => this.handleKeyDown(e);

  mount(canvas: HTMLCanvasElement, callbacks: GameCallbacks): void {
    this.unmount();
    this.callbacks = callbacks;
    this.canvasCtrl = new CanvasController(canvas);

    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerCancelBound);
    window.addEventListener('keydown', this.onKeyDownBound);

    this.startNewRun(this.randomSeed());
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  unmount(): void {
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
    window.removeEventListener('pointercancel', this.onPointerCancelBound);
    window.removeEventListener('keydown', this.onKeyDownBound);
    this.callbacks = null;
    this.particles.clear();
    this.fxList = [];
    this.enemyVisuals.clear();
    this.resetPointer();
  }

  private randomSeed(): number {
    return Math.floor(Math.random() * 999999) + 1;
  }

  startNewRun(seed?: number): void {
    this.seed = seed && Number.isFinite(seed) ? Math.floor(seed) : this.randomSeed();
    this.engine = new SlideEngine(createRng(this.seed));
    this.engine.startRun();
    this.particles.clear();
    this.fxList = [];
    this.hitstop.reset();
    this.pendingOfferUpgrades = false;
    this.pendingRunEnd = false;
    this.transitionTimer = 0;
    this.pendingInputAction = null;
    this.lastComboStep = 0;
    this.hintText = 'Swipe to slide · Tap center • to wait';
    this.syncAllVisualsInstant();
    this.emitHud();
  }

  applyUpgrade(id: string): void {
    if (this.engine.phase !== 'upgrade') return;
    sound.unlock();
    sound.playUpgrade();
    this.pendingOfferUpgrades = false;
    this.transitionTimer = 0;
    const nextRoom = this.engine.advanceAfterUpgrade(id);
    if (!nextRoom) {
      this.emitRunEnd();
      return;
    }
    this.particles.clear();
    this.fxList = [];
    this.pendingInputAction = null;
    this.lastComboStep = 0;
    this.hintText = nextRoom.isBossRoom
      ? 'Monolith Boss · Dodge shaded slam lanes!'
      : this.roomHintText(nextRoom.roomIndex);
    this.syncAllVisualsInstant();
    this.emitHud();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
    if (!paused) {
      this.lastTime = performance.now();
    }
  }

  getDebugState(): GameDebugState {
    return {
      phase: this.engine.phase,
      room: this.engine.roomIndex + 1,
      hp: this.engine.hp,
      maxHp: this.engine.maxHp,
      enemies: this.engine.enemies.length,
      upgrades: Array.from(this.engine.upgrades),
      turns: this.engine.turns,
      defeated: this.engine.defeatedCount,
      player: { ...this.engine.player },
      seed: this.seed,
      bombs: this.engine.bombs.length,
    };
  }

  private roomHintText(roomIndex: number): string {
    if (roomIndex === 0) return 'Swipe to slide · Tap center • to wait';
    if (roomIndex === 1) return 'Bumpers deflect 90° · Guards rest every turn';
    if (roomIndex === 2) return 'Crack tiles deal +1 dmg · +1 Heart on clear!';
    if (roomIndex === 3) return 'Lasers aim first, then fire next turn';
    if (roomIndex === 4) return 'Final chamber before the Monolith!';
    return 'Monolith Boss · Dodge shaded slam lanes!';
  }

  private syncAllVisualsInstant(): void {
    const pc = tileCenter(this.engine.player.x, this.engine.player.y);
    this.playerDrawX = pc.x;
    this.playerDrawY = pc.y;
    this.playerAnimPath = [pc];
    this.playerAnimT = 1;
    this.playerSquashX = 1;
    this.playerSquashY = 1;
    this.playerHurtFlash = 0;
    this.bumpNudge.life = 0;

    this.enemyVisuals.clear();
    for (const e of this.engine.enemies) {
      const pos = this.enemyWorldPos(e);
      this.enemyVisuals.set(e.id, {
        x: pos.x,
        y: pos.y,
        fromX: pos.x,
        fromY: pos.y,
        toX: pos.x,
        toY: pos.y,
        t: 1,
        duration: 0.12,
        hitFlash: 0,
        squash: 1,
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

  private emitHud(): void {
    if (!this.callbacks) return;
    const rem = this.engine.enemies.length;
    const boss = this.engine.enemies.find((e) => e.kind === 'boss');
    const remainingLabel = boss
      ? `Boss ${boss.hp}/${boss.maxHp}`
      : `${rem} foe${rem === 1 ? '' : 's'}`;
    this.callbacks.onHudChange({
      hp: this.engine.hp,
      maxHp: this.engine.maxHp,
      room: this.engine.roomIndex + 1,
      totalRooms: TOTAL_ROOMS,
      remainingLabel,
      activeUpgrades: this.engine.ownedUpgradeDefs.slice(),
      hintText: this.hintText,
      seed: this.seed,
      isBossRoom: this.engine.isBossRoom,
    });
  }

  private emitOfferUpgrades(): void {
    if (!this.callbacks) return;
    const choices: UpgradeDef[] = this.engine.getUpgradeChoices(3);
    const healedNote = this.engine.roomIndex === 2 ? ' · +1 Heart restored!' : '';
    this.callbacks.onOfferUpgrades(
      choices,
      `Room ${this.engine.roomIndex + 1} cleared${healedNote}`
    );
  }

  private emitRunEnd(): void {
    if (!this.callbacks) return;
    const summary: RunSummary = {
      won: this.engine.phase === 'won',
      roomsCleared: this.engine.roomsCleared,
      totalRooms: TOTAL_ROOMS,
      defeatedCount: this.engine.defeatedCount,
      turnsOrSeconds: `${this.engine.turns} turns`,
      upgrades: this.engine.ownedUpgradeDefs.slice(),
      seed: this.seed,
    };
    this.callbacks.onRunEnd(summary);
  }

  // Input Handling
  private handlePointerDown(e: PointerEvent): void {
    if (!this.canvasCtrl || this.paused) return;
    sound.unlock();
    const pt = this.canvasCtrl.toWorld(e.clientX, e.clientY);
    this.pointerDown = true;
    this.pointerStartX = pt.x;
    this.pointerStartY = pt.y;
    this.pointerCurrentX = pt.x;
    this.pointerCurrentY = pt.y;
    this.dragDir = null;
    this.pointerSwiped = false;
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.pointerDown || !this.canvasCtrl || this.paused) return;
    const pt = this.canvasCtrl.toWorld(e.clientX, e.clientY);
    this.pointerCurrentX = pt.x;
    this.pointerCurrentY = pt.y;
    const dx = pt.x - this.pointerStartX;
    const dy = pt.y - this.pointerStartY;
    const mag = Math.hypot(dx, dy);
    if (mag >= SWIPE_THRESHOLD) {
      this.dragDir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
      if (!this.pointerSwiped) {
        this.pointerSwiped = true;
        this.requestSlide(this.dragDir);
      }
    } else {
      this.dragDir = null;
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (!this.pointerDown || !this.canvasCtrl) return;
    const pt = this.canvasCtrl.toWorld(e.clientX, e.clientY);
    if (!this.pointerSwiped && !this.paused && this.engine.phase === 'playing') {
      // Check bottom D-pad buttons first (includes center Wait dot)
      const dpadAction = this.hitTestDpad(pt.x, pt.y);
      if (dpadAction === 'wait') {
        this.requestWait();
      } else if (dpadAction) {
        this.requestSlide(dpadAction);
      } else {
        // Otherwise tap directly on player to wait, or relative to player to slide
        const pc = tileCenter(this.engine.player.x, this.engine.player.y);
        const dx = pt.x - pc.x;
        const dy = pt.y - pc.y;
        const dist = Math.hypot(dx, dy);
        if (dist < TILE_SIZE * 0.45) {
          this.requestWait();
        } else {
          const dir: Dir = Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 'right' : 'left') : dy > 0 ? 'down' : 'up';
          this.requestSlide(dir);
        }
      }
    }
    this.resetPointer();
  }

  private resetPointer(): void {
    this.pointerDown = false;
    this.dragDir = null;
    this.pointerSwiped = false;
  }

  private hitTestDpad(wx: number, wy: number): Dir | 'wait' | null {
    const cx = WORLD_W / 2;
    const cy = 506;
    if (Math.hypot(wx - cx, wy - cy) <= 18) return 'wait';
    const btns: Array<{ dir: Dir; x: number; y: number; r: number }> = [
      { dir: 'up', x: cx, y: cy - 28, r: 20 },
      { dir: 'down', x: cx, y: cy + 28, r: 20 },
      { dir: 'left', x: cx - 54, y: cy, r: 20 },
      { dir: 'right', x: cx + 54, y: cy, r: 20 },
    ];
    for (const b of btns) {
      if (Math.hypot(wx - b.x, wy - b.y) <= b.r) return b.dir;
    }
    return null;
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.paused || this.engine.phase !== 'playing') return;
    if (e.key === ' ' || e.key === '.') {
      e.preventDefault();
      sound.unlock();
      this.requestWait();
      return;
    }
    let dir: Dir | null = null;
    switch (e.key) {
      case 'ArrowUp':
      case 'w':
      case 'W':
        dir = 'up';
        break;
      case 'ArrowDown':
      case 's':
      case 'S':
        dir = 'down';
        break;
      case 'ArrowLeft':
      case 'a':
      case 'A':
        dir = 'left';
        break;
      case 'ArrowRight':
      case 'd':
      case 'D':
        dir = 'right';
        break;
    }
    if (dir) {
      e.preventDefault();
      sound.unlock();
      this.requestSlide(dir);
    }
  }

  private requestSlide(dir: Dir): void {
    if (this.engine.phase !== 'playing' || this.pendingOfferUpgrades || this.pendingRunEnd) return;
    if (this.playerAnimT < 0.72) {
      this.pendingInputAction = dir;
      return;
    }
    this.executeSlide(dir);
  }

  private requestWait(): void {
    if (this.engine.phase !== 'playing' || this.pendingOfferUpgrades || this.pendingRunEnd) return;
    if (this.playerAnimT < 0.72) {
      this.pendingInputAction = 'wait';
      return;
    }
    this.executeWait();
  }

  private executeWait(): void {
    const result = this.engine.performWait();
    if (!result.moved) return;
    this.hintText = '';
    this.lastComboStep = 0;
    this.processEvents(result.events);
    this.finishPlayerTurn(result);
  }

  private executeSlide(dir: Dir): void {
    const result = this.engine.performSlide(dir);
    if (!result.moved) {
      // Gentle blocked bump feedback
      const v = DIR_VEC[dir];
      this.bumpNudge = { x: v.x * 7, y: v.y * 7, life: 0.14 };
      sound.playBounce();
      const pc = tileCenter(this.engine.player.x, this.engine.player.y);
      this.particles.burst(pc.x + v.x * 18, pc.y + v.y * 18, PALETTE.inkMuted, 4, 48, 2.2, 0.22);
      return;
    }

    this.hintText = '';
    // Build smooth world-space player slide path
    const worldPts = result.playerPath.map((p) => tileCenter(p.x, p.y));
    const v = DIR_VEC[dir];
    if (worldPts.length >= 2) {
      this.playerAnimPath = worldPts;
      this.playerAnimT = 0;
      this.playerAnimDur = SLIDE_DURATION;
    } else {
      // Adjacent bump against surviving Guard/Boss: keep input unlocked with punchy nudge
      this.playerAnimPath = worldPts;
      this.playerAnimT = 1;
      this.bumpNudge = { x: v.x * 11, y: v.y * 11, life: 0.14 };
    }
    if (Math.abs(v.x) > 0) {
      this.playerSquashX = 1.24;
      this.playerSquashY = 0.8;
    } else {
      this.playerSquashX = 0.8;
      this.playerSquashY = 1.24;
    }

    sound.playDash();

    // Sweeping slide ribbon trail
    if (worldPts.length >= 2) {
      this.fxList.push({
        kind: 'slide_trail',
        points: worldPts,
        color: result.hitSlam ? PALETTE.gold : PALETTE.playerLight,
        width: result.hitSlam ? 18 : 11,
        life: 0,
        maxLife: result.hitSlam ? 0.34 : 0.22,
      });
    }

    this.lastComboStep = 0;
    this.processEvents(result.events);
    this.finishPlayerTurn(result);
  }

  private finishPlayerTurn(result: SlideTurnResult): void {
    // Sync any enemies whose visual targets didn't explicitly move
    const liveIds = new Set(this.engine.enemies.map((e) => e.id));
    for (const id of Array.from(this.enemyVisuals.keys())) {
      if (!liveIds.has(id)) {
        this.enemyVisuals.delete(id);
      }
    }
    for (const e of this.engine.enemies) {
      if (!this.enemyVisuals.has(e.id)) {
        const pos = this.enemyWorldPos(e);
        this.enemyVisuals.set(e.id, {
          x: pos.x,
          y: pos.y,
          fromX: pos.x,
          fromY: pos.y,
          toX: pos.x,
          toY: pos.y,
          t: 1,
          duration: 0.12,
          hitFlash: 0,
          squash: 1,
        });
      }
    }

    this.emitHud();

    if (result.phase === 'upgrade') {
      sound.playRoomClear();
      this.pendingOfferUpgrades = true;
      this.transitionTimer = 0.44;
      const pc = tileCenter(this.engine.player.x, this.engine.player.y);
      this.particles.confetti(pc.x, pc.y, [PALETTE.player, PALETTE.gold, PALETTE.coral, PALETTE.slate], 22);
    } else if (result.phase === 'won') {
      sound.playVictory();
      this.pendingRunEnd = true;
      this.transitionTimer = 0.55;
      this.particles.confetti(WORLD_W / 2, WORLD_H / 2 - 40, [PALETTE.gold, PALETTE.player, PALETTE.coral, PALETTE.plum], 36);
    } else if (result.phase === 'lost') {
      sound.playGameOver();
      this.pendingRunEnd = true;
      this.transitionTimer = 0.5;
    }
  }

  private processEvents(events: SlideEvent[]): void {
    for (const ev of events) {
      switch (ev.type) {
        case 'wrap': {
          if (ev.from) {
            const c = tileCenter(ev.from.x, ev.from.y);
            this.particles.ring(c.x, c.y, 6, 26, PALETTE.gold, 0.28, 3);
          }
          if (ev.to) {
            const c = tileCenter(ev.to.x, ev.to.y);
            this.particles.ring(c.x, c.y, 6, 26, PALETTE.playerLight, 0.28, 3);
          }
          break;
        }
        case 'deflect': {
          if (ev.to) {
            const c = tileCenter(ev.to.x, ev.to.y);
            sound.playBounce();
            this.particles.ring(c.x, c.y, 8, 28, PALETTE.gold, 0.22, 2.5);
            this.particles.burst(c.x, c.y, PALETTE.gold, 6, 95, 2.8, 0.28);
          }
          break;
        }
        case 'bump_wall': {
          if (ev.to) {
            const c = tileCenter(ev.to.x, ev.to.y);
            const dv = ev.dir ? DIR_VEC[ev.dir] : { x: 0, y: 0 };
            this.particles.burst(c.x + dv.x * 20, c.y + dv.y * 20, PALETTE.wallHighlight, 5, 70, 2.4, 0.22);
            this.shake.trigger(1.2);
          }
          break;
        }
        case 'wait_pulse': {
          if (ev.to) {
            const c = tileCenter(ev.to.x, ev.to.y);
            this.particles.ring(c.x, c.y, 10, 34, PALETTE.player, 0.34, 2.6);
            this.particles.label(c.x, c.y - 20, 'WAIT', PALETTE.player, 11, 0.55);
            this.playerSquashX = 1.12;
            this.playerSquashY = 0.88;
            sound.playCombo(0);
          }
          break;
        }
        case 'slam_label': {
          if (ev.to) {
            const c = tileCenter(ev.to.x, ev.to.y);
            this.particles.label(c.x, c.y - 22, ev.text || 'SLAM!', PALETTE.gold, 16, 0.7);
            this.hitstop.trigger(36);
            this.shake.trigger(2.8);
          }
          break;
        }
        case 'hit_enemy': {
          if (ev.to) {
            const c = tileCenter(ev.to.x, ev.to.y);
            sound.playHit(0.75);
            this.particles.burst(c.x, c.y, PALETTE.white, 7, 110, 3, 0.3);
            this.particles.ring(c.x, c.y, 8, 28, PALETTE.coral, 0.25, 2.5);
            if (ev.amount && ev.amount > 1) {
              this.particles.label(c.x, c.y - 10, `-${ev.amount}`, PALETTE.coral, 14, 0.55);
            }
          }
          if (ev.enemyId !== undefined) {
            const vis = this.enemyVisuals.get(ev.enemyId);
            if (vis) {
              vis.hitFlash = 0.16;
              vis.squash = 1.28;
            }
          }
          break;
        }
        case 'pop_enemy': {
          if (ev.to) {
            const c = tileCenter(ev.to.x, ev.to.y);
            const col = this.enemyColor(ev.enemyKind);
            sound.playPop(this.lastComboStep++);
            this.particles.burst(c.x, c.y, col, 14, 155, 3.8, 0.45);
            this.particles.ring(c.x, c.y, 8, 36, col, 0.34, 3);
            this.shake.trigger(ev.enemyKind === 'boss' ? 4.8 : 1.9);
            if (ev.enemyKind === 'boss') {
              this.particles.label(c.x, c.y - 12, 'MONOLITH DOWN!', PALETTE.gold, 17, 1.0);
              this.particles.confetti(c.x, c.y, [PALETTE.gold, PALETTE.coral, PALETTE.player], 28);
            }
          }
          break;
        }
        case 'swap': {
          if (ev.from && ev.to) {
            const a = tileCenter(ev.from.x, ev.from.y);
            const b = tileCenter(ev.to.x, ev.to.y);
            this.fxList.push({
              kind: 'swap_arc',
              from: a,
              to: b,
              color: PALETTE.plum,
              width: 3,
              life: 0,
              maxLife: 0.32,
            });
            this.particles.label((a.x + b.x) / 2, (a.y + b.y) / 2 - 18, 'SWAP!', PALETTE.plum, 12, 0.52);
          }
          if (ev.enemyId !== undefined && ev.from) {
            const vis = this.enemyVisuals.get(ev.enemyId);
            const dest = tileCenter(ev.from.x, ev.from.y);
            if (vis) {
              vis.fromX = vis.x;
              vis.fromY = vis.y;
              vis.toX = dest.x;
              vis.toY = dest.y;
              vis.t = 0;
              vis.duration = 0.14;
            }
          }
          break;
        }
        case 'shove': {
          if (ev.enemyId !== undefined && ev.to) {
            const vis = this.enemyVisuals.get(ev.enemyId);
            const dest = tileCenter(ev.to.x, ev.to.y);
            if (vis) {
              vis.fromX = vis.x;
              vis.fromY = vis.y;
              vis.toX = dest.x;
              vis.toY = dest.y;
              vis.t = 0;
              vis.duration = 0.12;
            }
          }
          if (ev.from && ev.to) {
            this.fxList.push({
              kind: 'line',
              from: tileCenter(ev.from.x, ev.from.y),
              to: tileCenter(ev.to.x, ev.to.y),
              color: PALETTE.coralSoft,
              width: 14,
              life: 0,
              maxLife: 0.25,
            });
          }
          break;
        }
        case 'bulldoze_crush': {
          if (ev.to) {
            const c = tileCenter(ev.to.x, ev.to.y);
            this.particles.label(c.x, c.y - 20, ev.text || 'CRUSH!', PALETTE.coral, 14, 0.65);
            this.particles.ring(c.x, c.y, 10, 32, PALETTE.coral, 0.28, 3);
            this.shake.trigger(2.6);
          }
          break;
        }
        case 'crack_break': {
          if (ev.to) {
            const c = tileCenter(ev.to.x, ev.to.y);
            this.particles.burst(c.x, c.y, PALETTE.wall, 10, 110, 3, 0.35);
            this.particles.label(c.x, c.y - 16, 'CRACK!', PALETTE.ink, 12, 0.55);
          }
          break;
        }
        case 'wake_sweep': {
          if (ev.tiles) {
            this.fxList.push({
              kind: 'tile_flash',
              tiles: ev.tiles,
              color: 'rgba(71, 118, 163, 0.30)',
              width: 2,
              life: 0,
              maxLife: 0.22,
            });
          }
          break;
        }
        case 'corner_spark': {
          if (ev.from && ev.to) {
            const a = tileCenter(ev.from.x, ev.from.y);
            const b = tileCenter(ev.to.x, ev.to.y);
            this.fxList.push({
              kind: 'beam',
              from: a,
              to: b,
              color: PALETTE.gold,
              width: 4,
              life: 0,
              maxLife: 0.28,
            });
            this.particles.burst(b.x, b.y, PALETTE.gold, 8, 120, 2.8, 0.3);
          }
          break;
        }
        case 'double_bounce': {
          if (ev.to) {
            const c = tileCenter(ev.to.x, ev.to.y);
            this.particles.ring(c.x, c.y, 6, 26, PALETTE.ochre, 0.25, 2.5);
            sound.playBounce();
          }
          break;
        }
        case 'cross_pulse': {
          if (ev.tiles) {
            this.fxList.push({
              kind: 'tile_flash',
              tiles: ev.tiles,
              color: 'rgba(137, 91, 135, 0.32)',
              width: 2,
              life: 0,
              maxLife: 0.3,
            });
            if (ev.from) {
              const c = tileCenter(ev.from.x, ev.from.y);
              this.particles.ring(c.x, c.y, 8, 42, PALETTE.plum, 0.3, 3);
            }
          }
          break;
        }
        case 'magnet_pull': {
          if (ev.from && ev.to) {
            const a = tileCenter(ev.from.x, ev.from.y);
            const b = tileCenter(ev.to.x, ev.to.y);
            this.fxList.push({
              kind: 'line',
              from: a,
              to: b,
              color: PALETTE.slate,
              width: 3,
              life: 0,
              maxLife: 0.26,
            });
          }
          if (ev.enemyId !== undefined && ev.to) {
            const vis = this.enemyVisuals.get(ev.enemyId);
            const dest = tileCenter(ev.to.x, ev.to.y);
            if (vis) {
              vis.fromX = vis.x;
              vis.fromY = vis.y;
              vis.toX = dest.x;
              vis.toY = dest.y;
              vis.t = 0;
              vis.duration = 0.14;
            }
          }
          break;
        }
        case 'echo_slide': {
          if (ev.path && ev.path.length > 1) {
            this.fxList.push({
              kind: 'echo_path',
              points: ev.path.map((p) => tileCenter(p.x, p.y)),
              color: PALETTE.playerLight,
              width: 6,
              life: 0,
              maxLife: 0.42,
            });
          }
          break;
        }
        case 'bomb_drop': {
          if (ev.to) {
            const c = tileCenter(ev.to.x, ev.to.y);
            this.particles.ring(c.x, c.y, 4, 16, PALETTE.coral, 0.2, 2);
          }
          break;
        }
        case 'bomb_explode': {
          if (ev.tiles) {
            this.fxList.push({
              kind: 'tile_flash',
              tiles: ev.tiles,
              color: 'rgba(222, 91, 70, 0.42)',
              width: 2,
              life: 0,
              maxLife: 0.3,
            });
          }
          if (ev.to) {
            const c = tileCenter(ev.to.x, ev.to.y);
            this.particles.burst(c.x, c.y, PALETTE.coral, 14, 140, 3.6, 0.4);
            this.particles.ring(c.x, c.y, 8, 44, PALETTE.gold, 0.32, 3);
            sound.playHit(0.95);
            this.shake.trigger(2.4);
          }
          break;
        }
        case 'chain_pop': {
          if (ev.tiles) {
            this.fxList.push({
              kind: 'tile_flash',
              tiles: ev.tiles,
              color: 'rgba(217, 142, 43, 0.38)',
              width: 2,
              life: 0,
              maxLife: 0.28,
            });
          }
          if (ev.from) {
            const c = tileCenter(ev.from.x, ev.from.y);
            this.particles.ring(c.x, c.y, 8, 38, PALETTE.ochre, 0.3, 3);
          }
          break;
        }
        case 'enemy_move': {
          if (ev.enemyId !== undefined && ev.to) {
            const e = this.engine.enemies.find((en) => en.id === ev.enemyId);
            const vis = this.enemyVisuals.get(ev.enemyId);
            if (e && vis) {
              const dest = this.enemyWorldPos({ ...e, x: ev.to.x, y: ev.to.y });
              vis.fromX = vis.x;
              vis.fromY = vis.y;
              vis.toX = dest.x;
              vis.toY = dest.y;
              vis.t = 0;
              vis.duration = 0.14;
            }
          }
          break;
        }
        case 'enemy_laser': {
          if (ev.tiles && ev.tiles.length > 0 && ev.from) {
            const start = tileCenter(ev.from.x, ev.from.y);
            const end = tileCenter(
              ev.tiles[ev.tiles.length - 1].x,
              ev.tiles[ev.tiles.length - 1].y
            );
            this.fxList.push({
              kind: 'beam',
              from: start,
              to: end,
              color: PALETTE.plum,
              width: 12,
              life: 0,
              maxLife: 0.34,
            });
            this.fxList.push({
              kind: 'tile_flash',
              tiles: ev.tiles,
              color: 'rgba(137, 91, 135, 0.34)',
              width: 2,
              life: 0,
              maxLife: 0.3,
            });
            sound.playHit(0.6);
          }
          break;
        }
        case 'boss_slam': {
          if (ev.tiles && ev.tiles.length > 0) {
            this.fxList.push({
              kind: 'tile_flash',
              tiles: ev.tiles,
              color: 'rgba(222, 91, 70, 0.44)',
              width: 2,
              life: 0,
              maxLife: 0.38,
            });
            this.shake.trigger(3.6);
            sound.playHit(1.0);
          }
          break;
        }
        case 'player_hurt': {
          const pc = tileCenter(this.engine.player.x, this.engine.player.y);
          this.playerHurtFlash = 0.32;
          this.shake.trigger(4.2);
          sound.playHurt();
          this.particles.burst(pc.x, pc.y, PALETTE.coral, 14, 150, 3.5, 0.42);
          this.particles.label(pc.x, pc.y - 22, '-1 HP', PALETTE.coral, 15, 0.72);
          break;
        }
        case 'player_heal': {
          const pc = tileCenter(this.engine.player.x, this.engine.player.y);
          this.particles.label(pc.x, pc.y - 26, '+1 ♥', PALETTE.player, 16, 0.9);
          break;
        }
        case 'room_clear':
        case 'run_won':
        case 'run_lost':
          break;
      }
    }
  }

  private enemyColor(kind?: EnemyEntity['kind']): string {
    switch (kind) {
      case 'guard':
        return PALETTE.slate;
      case 'hopper':
        return PALETTE.ochre;
      case 'laser':
        return PALETTE.plum;
      case 'boss':
        return PALETTE.wall;
      case 'pawn':
      default:
        return PALETTE.coral;
    }
  }

  private loop = (now: number): void => {
    this.rafId = requestAnimationFrame(this.loop);
    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(0.05, Math.max(0.001, rawDt));

    if (!this.paused) {
      this.update(dt);
    }
    this.render();
  };

  private update(dt: number): void {
    this.time += dt;
    this.shake.update(dt);
    this.particles.update(dt);

    if (this.hitstop.consume(dt)) {
      return;
    }

    // Handle deferred room clear / run end transitions
    if (this.pendingOfferUpgrades || this.pendingRunEnd) {
      this.transitionTimer -= dt;
      if (this.transitionTimer <= 0) {
        if (this.pendingOfferUpgrades) {
          this.pendingOfferUpgrades = false;
          this.emitOfferUpgrades();
        } else if (this.pendingRunEnd) {
          this.pendingRunEnd = false;
          this.emitRunEnd();
        }
      }
    }

    // Player slide path tween
    if (this.playerAnimT < 1 && this.playerAnimPath.length < 2) {
      this.playerAnimT = 1;
    }
    if (this.playerAnimT < 1 && this.playerAnimPath.length >= 2) {
      this.playerAnimT = Math.min(1, this.playerAnimT + dt / this.playerAnimDur);
      const eased = easeOutCubic(this.playerAnimT);
      const segs = this.playerAnimPath.length - 1;
      const scaled = eased * segs;
      const idx = Math.min(segs - 1, Math.floor(scaled));
      const localT = scaled - idx;
      const a = this.playerAnimPath[idx];
      const b = this.playerAnimPath[idx + 1];
      // Avoid streaking straight across the board on wrap jumps
      if (Math.hypot(b.x - a.x, b.y - a.y) > TILE_SIZE * 2.5) {
        this.playerDrawX = localT < 0.5 ? a.x : b.x;
        this.playerDrawY = localT < 0.5 ? a.y : b.y;
      } else {
        this.playerDrawX = lerp(a.x, b.x, localT);
        this.playerDrawY = lerp(a.y, b.y, localT);
      }
      if (this.playerAnimT >= 1) {
        const end = this.playerAnimPath[segs];
        this.playerDrawX = end.x;
        this.playerDrawY = end.y;
        this.playerSquashX = 1.14;
        this.playerSquashY = 0.88;
        if (this.pendingInputAction && this.engine.phase === 'playing' && !this.pendingOfferUpgrades && !this.pendingRunEnd) {
          const next = this.pendingInputAction;
          this.pendingInputAction = null;
          if (next === 'wait') {
            this.executeWait();
          } else {
            this.executeSlide(next);
          }
        }
      }
    } else {
      const pc = tileCenter(this.engine.player.x, this.engine.player.y);
      this.playerDrawX = lerp(this.playerDrawX, pc.x, Math.min(1, dt * 18));
      this.playerDrawY = lerp(this.playerDrawY, pc.y, Math.min(1, dt * 18));
    }

    // Spring squash back to 1
    this.playerSquashX = lerp(this.playerSquashX, 1, Math.min(1, dt * 14));
    this.playerSquashY = lerp(this.playerSquashY, 1, Math.min(1, dt * 14));
    if (this.playerHurtFlash > 0) this.playerHurtFlash = Math.max(0, this.playerHurtFlash - dt);
    if (this.bumpNudge.life > 0) this.bumpNudge.life = Math.max(0, this.bumpNudge.life - dt);

    // Enemy visuals
    for (const vis of this.enemyVisuals.values()) {
      if (vis.t < 1) {
        vis.t = Math.min(1, vis.t + dt / vis.duration);
        const e = easeOutCubic(vis.t);
        vis.x = lerp(vis.fromX, vis.toX, e);
        vis.y = lerp(vis.fromY, vis.toY, e);
      }
      if (vis.hitFlash > 0) vis.hitFlash = Math.max(0, vis.hitFlash - dt);
      vis.squash = lerp(vis.squash, 1, Math.min(1, dt * 12));
    }

    // Transient FX
    for (let i = this.fxList.length - 1; i >= 0; i--) {
      const fx = this.fxList[i];
      fx.life += dt;
      if (fx.life >= fx.maxLife) {
        this.fxList.splice(i, 1);
      }
    }
  }

  private render(): void {
    if (!this.canvasCtrl) return;
    const ctx = this.canvasCtrl.ctx;

    ctx.save();
    // Paper background
    ctx.fillStyle = PALETTE.paper;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle desk dot grid
    ctx.fillStyle = 'rgba(34, 37, 43, 0.045)';
    for (let y = 20; y < WORLD_H; y += 22) {
      for (let x = 18; x < WORLD_W; x += 22) {
        ctx.beginPath();
        ctx.arc(x, y, 1.2, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Screen shake offset on board & actors
    ctx.translate(this.shake.x, this.shake.y);

    // Top compact title strip above board
    this.drawBoardHeader(ctx);

    // Board frame bezel
    drawArenaSurface(ctx, BOARD_X - 10, BOARD_Y - 10, BOARD_W + 20, BOARD_H + 20, 22);

    // Alternating 6x6 checkerboard floor tiles
    this.drawFloorTiles(ctx);

    // Wrap board portal indicator ticks
    if (this.engine.hasUpgrade('wrap_board')) {
      this.drawWrapPortals(ctx);
    }

    // Floor intent telegraphs (100% transparent before swipe!)
    this.drawIntentTelegraphs(ctx);

    // Special tiles (cracks, bumpers, walls)
    this.drawSpecialTiles(ctx);

    // Timer bombs
    this.drawBombs(ctx);

    // Active FX below/over actors
    this.drawEffects(ctx);

    // Enemies
    this.drawEnemies(ctx);

    // Player
    this.drawPlayer(ctx);

    // Particles & floating labels
    this.particles.draw(ctx);

    ctx.restore();

    // Subtle bottom D-pad / swipe indicator (unshaken)
    this.drawControlsFooter(ctx);
  }

  private drawBoardHeader(ctx: CanvasRenderingContext2D): void {
    const boss = this.engine.enemies.find((e) => e.kind === 'boss');
    ctx.save();
    ctx.font = '800 13px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
    ctx.textBaseline = 'middle';

    // Left: Room chip
    drawRoundedRect(ctx, BOARD_X - 6, 68, 92, 26, 13, PALETTE.boardAlt, 'rgba(34,37,43,0.1)', 1.5);
    ctx.fillStyle = PALETTE.ink;
    ctx.textAlign = 'center';
    ctx.fillText(
      this.engine.isBossRoom ? 'BOSS · 6/6' : `ROOM ${this.engine.roomIndex + 1}/${TOTAL_ROOMS}`,
      BOARD_X - 6 + 46,
      81.5
    );

    // Right: Turn / Momentum hint chip
    const rightText = boss ? `MONOLITH ${boss.hp}/${boss.maxHp}` : `TURN ${this.engine.turns}`;
    const rw = boss ? 116 : 84;
    drawRoundedRect(
      ctx,
      BOARD_X + BOARD_W + 6 - rw,
      68,
      rw,
      26,
      13,
      boss ? PALETTE.coralSoft : PALETTE.playerSoft,
      boss ? 'rgba(222,91,70,0.28)' : 'rgba(30,138,112,0.22)',
      1.5
    );
    ctx.fillStyle = boss ? PALETTE.coral : PALETTE.player;
    ctx.fillText(rightText, BOARD_X + BOARD_W + 6 - rw / 2, 81.5);

    ctx.restore();
  }

  private drawFloorTiles(ctx: CanvasRenderingContext2D): void {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const tx = BOARD_X + x * TILE_SIZE;
        const ty = BOARD_Y + y * TILE_SIZE;
        const isAlt = (x + y) % 2 === 1;
        ctx.fillStyle = isAlt ? PALETTE.boardAlt : PALETTE.board;
        ctx.beginPath();
        ctx.roundRect(tx + 1.5, ty + 1.5, TILE_SIZE - 3, TILE_SIZE - 3, 9);
        ctx.fill();
      }
    }
  }

  private drawWrapPortals(ctx: CanvasRenderingContext2D): void {
    const pulse = 0.55 + Math.sin(this.time * 4) * 0.25;
    ctx.save();
    ctx.strokeStyle = PALETTE.gold;
    ctx.globalAlpha = pulse;
    ctx.lineWidth = 3;
    ctx.setLineDash([7, 7]);
    ctx.lineDashOffset = -this.time * 14;
    ctx.beginPath();
    ctx.roundRect(BOARD_X - 4, BOARD_Y - 4, BOARD_W + 8, BOARD_H + 8, 16);
    ctx.stroke();
    ctx.restore();
  }

  private drawSpecialTiles(ctx: CanvasRenderingContext2D): void {
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        const t = this.engine.tiles[y][x];
        const tx = BOARD_X + x * TILE_SIZE;
        const ty = BOARD_Y + y * TILE_SIZE;
        const cx = tx + TILE_SIZE / 2;
        const cy = ty + TILE_SIZE / 2;

        if (t === 'wall') {
          drawRoundedRect(ctx, tx + 4, ty + 4, TILE_SIZE - 8, TILE_SIZE - 8, 11, PALETTE.wall, PALETTE.ink, 1.5, 3);
          // Crisp top bevel highlight
          drawRoundedRect(ctx, tx + 9, ty + 8, TILE_SIZE - 18, 8, 4, PALETTE.wallHighlight);
        } else if (t === 'bumper_slash' || t === 'bumper_backslash') {
          drawRoundedRect(ctx, tx + 6, ty + 6, TILE_SIZE - 12, TILE_SIZE - 12, 10, PALETTE.goldSoft, 'rgba(229,169,59,0.55)', 1.5);
          ctx.save();
          ctx.strokeStyle = PALETTE.wall;
          ctx.lineWidth = 7;
          ctx.lineCap = 'round';
          ctx.beginPath();
          if (t === 'bumper_slash') {
            ctx.moveTo(tx + 14, ty + TILE_SIZE - 14);
            ctx.lineTo(tx + TILE_SIZE - 14, ty + 14);
          } else {
            ctx.moveTo(tx + 14, ty + 14);
            ctx.lineTo(tx + TILE_SIZE - 14, ty + TILE_SIZE - 14);
          }
          ctx.stroke();
          ctx.strokeStyle = PALETTE.gold;
          ctx.lineWidth = 3.2;
          ctx.stroke();
          ctx.restore();
        } else if (t === 'crack') {
          ctx.save();
          ctx.strokeStyle = 'rgba(53, 57, 66, 0.42)';
          ctx.lineWidth = 1.6;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.roundRect(tx + 8, ty + 8, TILE_SIZE - 16, TILE_SIZE - 16, 7);
          ctx.stroke();
          ctx.setLineDash([]);
          // Tiny fracture cross inside
          ctx.beginPath();
          ctx.moveTo(cx - 8, cy - 6);
          ctx.lineTo(cx, cy + 1);
          ctx.lineTo(cx + 9, cy - 4);
          ctx.moveTo(cx, cy + 1);
          ctx.lineTo(cx - 3, cy + 9);
          ctx.stroke();
          ctx.restore();
        } else if (t === 'anchor') {
          drawRoundedRect(ctx, tx + 7, ty + 7, TILE_SIZE - 14, TILE_SIZE - 14, 9, 'rgba(30, 138, 112, 0.08)');
          ctx.save();
          ctx.strokeStyle = 'rgba(30, 138, 112, 0.42)';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([4, 3]);
          ctx.beginPath();
          ctx.arc(cx, cy, 14, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.fillStyle = PALETTE.playerLight;
          ctx.beginPath();
          ctx.arc(cx, cy, 3.8, 0, Math.PI * 2);
          ctx.fill();
          ctx.restore();
        }
      }
    }
  }

  private drawIntentTelegraphs(ctx: CanvasRenderingContext2D): void {
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 5);

    for (const e of this.engine.enemies) {
      if (e.hp <= 0) continue;
      const intent = e.intent;
      if (intent.kind === 'none' || intent.kind === 'rest') continue;

      if (intent.kind === 'boss_slam') {
        ctx.save();
        for (const t of intent.tiles) {
          const tx = BOARD_X + t.x * TILE_SIZE;
          const ty = BOARD_Y + t.y * TILE_SIZE;
          ctx.fillStyle = `rgba(222, 91, 70, ${0.15 + pulse * 0.14})`;
          ctx.beginPath();
          ctx.roundRect(tx + 3, ty + 3, TILE_SIZE - 6, TILE_SIZE - 6, 8);
          ctx.fill();
          ctx.strokeStyle = `rgba(222, 91, 70, ${0.42 + pulse * 0.3})`;
          ctx.lineWidth = 1.6;
          ctx.setLineDash([5, 4]);
          ctx.stroke();
        }
        ctx.restore();
        continue;
      }

      if (intent.kind === 'aim_laser') {
        ctx.save();
        ctx.strokeStyle = PALETTE.plum;
        ctx.globalAlpha = 0.45 + pulse * 0.25;
        ctx.lineWidth = 2.4;
        ctx.setLineDash([5, 6]);
        ctx.lineDashOffset = -this.time * 18;
        if (intent.tiles.length > 0) {
          const a = tileCenter(e.x, e.y);
          const last = intent.tiles[intent.tiles.length - 1];
          const b = tileCenter(last.x, last.y);
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        ctx.restore();
        continue;
      }

      if (intent.kind === 'fire_laser') {
        ctx.save();
        for (const t of intent.tiles) {
          const tx = BOARD_X + t.x * TILE_SIZE;
          const ty = BOARD_Y + t.y * TILE_SIZE;
          ctx.fillStyle = `rgba(137, 91, 135, ${0.18 + pulse * 0.16})`;
          ctx.beginPath();
          ctx.roundRect(tx + 5, ty + 5, TILE_SIZE - 10, TILE_SIZE - 10, 8);
          ctx.fill();
        }
        if (intent.tiles.length > 0) {
          const a = tileCenter(e.x, e.y);
          const last = intent.tiles[intent.tiles.length - 1];
          const b = tileCenter(last.x, last.y);
          ctx.strokeStyle = PALETTE.plum;
          ctx.globalAlpha = 0.65 + pulse * 0.3;
          ctx.lineWidth = 5;
          ctx.lineCap = 'round';
          ctx.beginPath();
          ctx.moveTo(a.x, a.y);
          ctx.lineTo(b.x, b.y);
          ctx.stroke();
        }
        ctx.restore();
        continue;
      }

      if (intent.kind === 'step' || intent.kind === 'leap') {
        const from = tileCenter(e.x, e.y);
        const to = tileCenter(intent.to.x, intent.to.y);
        const col = intent.attacksPlayer
          ? PALETTE.coral
          : e.kind === 'hopper'
            ? PALETTE.ochre
            : e.kind === 'guard'
              ? PALETTE.slate
              : PALETTE.coral;

        ctx.save();
        // Target tile ring
        ctx.strokeStyle = col;
        ctx.globalAlpha = intent.attacksPlayer ? 0.6 + pulse * 0.3 : 0.38;
        ctx.lineWidth = intent.attacksPlayer ? 2.6 : 1.8;
        ctx.beginPath();
        ctx.arc(to.x, to.y, intent.attacksPlayer ? 21 : 13, 0, Math.PI * 2);
        ctx.stroke();

        // Short arrow or dashed leap arc
        const dx = to.x - from.x;
        const dy = to.y - from.y;
        const d = Math.hypot(dx, dy);
        if (d > 10) {
          const ux = dx / d;
          const uy = dy / d;
          const sx = from.x + ux * 16;
          const sy = from.y + uy * 16;
          const ex = to.x - ux * 15;
          const ey = to.y - uy * 15;
          if (intent.kind === 'leap') {
            ctx.setLineDash([4, 4]);
            ctx.globalAlpha = 0.65;
            ctx.beginPath();
            ctx.moveTo(sx, sy);
            ctx.lineTo(ex, ey);
            ctx.stroke();
            ctx.setLineDash([]);
            drawArrow(ctx, lerp(sx, ex, 0.72), lerp(sy, ey, 0.72), ex, ey, col, 2.2, 7);
          } else {
            ctx.globalAlpha = 0.65;
            drawArrow(ctx, sx, sy, ex, ey, col, 2.2, 6.5);
          }
        }
        ctx.restore();
      }
    }
  }

  private drawBombs(ctx: CanvasRenderingContext2D): void {
    const pulse = 0.5 + 0.5 * Math.sin(this.time * 8);
    for (const b of this.engine.bombs) {
      const c = tileCenter(b.x, b.y);
      const urgent = b.fuse === 1;
      const r = 11 + (urgent ? pulse * 1.8 : 0);
      drawShadowCircle(ctx, c.x, c.y, r, urgent ? PALETTE.coral : PALETTE.wall, PALETTE.ink, 1.8, 2);
      // Fuse spark
      ctx.save();
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(c.x + 2, c.y - r + 1);
      ctx.quadraticCurveTo(c.x + 6, c.y - r - 6, c.x + 9, c.y - r - 3);
      ctx.stroke();
      ctx.fillStyle = PALETTE.white;
      ctx.font = '800 11px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(String(b.fuse), c.x, c.y + 0.5);
      ctx.restore();
    }
  }

  private drawEffects(ctx: CanvasRenderingContext2D): void {
    for (const fx of this.fxList) {
      const t = fx.life / fx.maxLife;
      const alpha = 1 - t;
      ctx.save();
      ctx.globalAlpha = alpha;

      if (fx.kind === 'tile_flash' && fx.tiles) {
        ctx.fillStyle = fx.color;
        for (const tile of fx.tiles) {
          const tx = BOARD_X + tile.x * TILE_SIZE;
          const ty = BOARD_Y + tile.y * TILE_SIZE;
          ctx.beginPath();
          ctx.roundRect(tx + 4, ty + 4, TILE_SIZE - 8, TILE_SIZE - 8, 8);
          ctx.fill();
        }
      } else if (fx.kind === 'slide_trail' && fx.points && fx.points.length >= 2) {
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = fx.width * (1 - t * 0.65);
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.globalAlpha = alpha * 0.42;
        ctx.beginPath();
        for (let i = 0; i < fx.points.length; i++) {
          const p = fx.points[i];
          if (i === 0) ctx.moveTo(p.x, p.y);
          else {
            const prev = fx.points[i - 1];
            if (Math.hypot(p.x - prev.x, p.y - prev.y) > TILE_SIZE * 2.5) {
              ctx.moveTo(p.x, p.y);
            } else {
              ctx.lineTo(p.x, p.y);
            }
          }
        }
        ctx.stroke();
      } else if (fx.kind === 'echo_path' && fx.points && fx.points.length >= 2) {
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = fx.width;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.setLineDash([6, 6]);
        ctx.beginPath();
        for (let i = 0; i < fx.points.length; i++) {
          const p = fx.points[i];
          if (i === 0) ctx.moveTo(p.x, p.y);
          else ctx.lineTo(p.x, p.y);
        }
        ctx.stroke();
        // Translucent shadow silhouette at tip
        const tip = fx.points[fx.points.length - 1];
        ctx.setLineDash([4, 3]);
        ctx.fillStyle = PALETTE.playerSoft;
        ctx.beginPath();
        ctx.arc(tip.x, tip.y, 16, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if ((fx.kind === 'beam' || fx.kind === 'line') && fx.from && fx.to) {
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = fx.width * (1 - t * 0.55);
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(fx.from.x, fx.from.y);
        ctx.lineTo(fx.to.x, fx.to.y);
        ctx.stroke();
      } else if (fx.kind === 'swap_arc' && fx.from && fx.to) {
        const mx = (fx.from.x + fx.to.x) / 2;
        const my = (fx.from.y + fx.to.y) / 2;
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = fx.width;
        ctx.beginPath();
        ctx.arc(mx, my, 18, t * Math.PI, t * Math.PI + Math.PI * 1.3);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private drawEnemies(ctx: CanvasRenderingContext2D): void {
    for (const e of this.engine.enemies) {
      if (e.hp <= 0) continue;
      const vis = this.enemyVisuals.get(e.id);
      const pos = vis ? { x: vis.x, y: vis.y } : this.enemyWorldPos(e);
      const flash = vis ? vis.hitFlash > 0 : false;
      const sc = vis ? vis.squash : 1;

      ctx.save();
      ctx.translate(pos.x, pos.y);
      ctx.scale(sc, sc);

      if (e.kind === 'boss') {
        const w = TILE_SIZE * 2 - 14;
        const h = TILE_SIZE * 2 - 14;
        drawRoundedRect(
          ctx,
          -w / 2,
          -h / 2,
          w,
          h,
          18,
          flash ? PALETTE.white : PALETTE.wall,
          PALETTE.ink,
          2.6,
          5
        );
        // Inner monolithic crest
        drawRoundedRect(
          ctx,
          -w / 2 + 12,
          -h / 2 + 22,
          w - 24,
          h - 36,
          11,
          flash ? PALETTE.coralSoft : PALETTE.wallHighlight
        );
        // Glowing visor eye slit
        const eyePulse = 0.7 + 0.3 * Math.sin(this.time * 5);
        ctx.fillStyle = PALETTE.coral;
        ctx.globalAlpha = eyePulse;
        drawRoundedRect(ctx, -20, -4, 40, 10, 5, PALETTE.coral);
        ctx.globalAlpha = 1;
        // HP pip bar at top of monolith
        {
          const barW = Math.min(48, e.maxHp * 4 + 6);
          const barH = 5;
          const bx = -barW / 2;
          const by = -h / 2 + 12 - barH / 2;
          drawRoundedRect(ctx, bx, by, barW, barH, 2.5, 'rgba(255,255,255,0.22)');
          const ratio = Math.max(0, Math.min(1, e.hp / e.maxHp));
          if (ratio > 0) {
            drawRoundedRect(ctx, bx, by, Math.max(barH, barW * ratio), barH, 2.5, PALETTE.coral);
          }
        }
      } else if (e.kind === 'pawn') {
        drawShadowCircle(
          ctx,
          0,
          0,
          18,
          flash ? PALETTE.white : PALETTE.coral,
          PALETTE.ink,
          2.2,
          3
        );
        // Inner eye dot
        ctx.fillStyle = PALETTE.white;
        ctx.beginPath();
        ctx.arc(0, 0, 5, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.kind === 'guard') {
        const resting = e.restTurns > 0;
        const fill = flash ? PALETTE.white : resting ? '#6B8CAA' : PALETTE.slate;
        drawRoundedRect(ctx, -18, -18, 36, 36, 9, fill, PALETTE.ink, 2.2, 3);
        // Resting badge
        if (resting) {
          ctx.fillStyle = PALETTE.white;
          ctx.font = '800 10px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('zZ', 0, -2);
        } else {
          ctx.fillStyle = PALETTE.white;
          ctx.fillRect(-7, -5, 14, 4);
        }
        drawHpDots(ctx, 0, 9, e.hp, e.maxHp, PALETTE.white, 'rgba(34,37,43,0.32)', 2.4, 7.5);
      } else if (e.kind === 'hopper') {
        let angle = -Math.PI / 2;
        if (e.intent.kind === 'leap' || e.intent.kind === 'step') {
          angle = Math.atan2(e.intent.to.y - e.y, e.intent.to.x - e.x);
        }
        const traceTri = (cy: number) => {
          ctx.beginPath();
          for (let i = 0; i < 3; i++) {
            const a = angle + (i * Math.PI * 2) / 3;
            const px = Math.cos(a) * 20;
            const py = cy + Math.sin(a) * 20;
            if (i === 0) ctx.moveTo(px, py);
            else ctx.lineTo(px, py);
          }
          ctx.closePath();
        };
        traceTri(3);
        ctx.fillStyle = PALETTE.shadow;
        ctx.fill();
        traceTri(0);
        ctx.fillStyle = flash ? PALETTE.white : PALETTE.ochre;
        ctx.fill();
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 2.2;
        ctx.lineJoin = 'round';
        ctx.stroke();
        ctx.fillStyle = PALETTE.white;
        ctx.beginPath();
        ctx.arc(0, 0, 4, 0, Math.PI * 2);
        ctx.fill();
      } else if (e.kind === 'laser') {
        const firing = e.intent.kind === 'fire_laser';
        drawDiamond(
          ctx,
          0,
          0,
          20,
          flash ? PALETTE.white : PALETTE.plum,
          firing ? PALETTE.gold : PALETTE.ink,
          firing ? 3 : 2.2,
          3
        );
        ctx.fillStyle = firing ? PALETTE.gold : PALETTE.white;
        ctx.beginPath();
        ctx.arc(0, 0, firing ? 6.5 : 4.5, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  private drawPlayer(ctx: CanvasRenderingContext2D): void {
    const breath = 1 + Math.sin(this.time * 3.5) * 0.025;
    let ox = 0;
    let oy = 0;
    if (this.bumpNudge.life > 0) {
      const k = this.bumpNudge.life / 0.14;
      ox = this.bumpNudge.x * Math.sin(k * Math.PI);
      oy = this.bumpNudge.y * Math.sin(k * Math.PI);
    }

    ctx.save();
    ctx.translate(this.playerDrawX + ox, this.playerDrawY + oy);
    ctx.scale(this.playerSquashX * breath, this.playerSquashY * breath);

    // Subtle soft aura
    ctx.fillStyle = PALETTE.playerSoft;
    ctx.beginPath();
    ctx.arc(0, 0, 23, 0, Math.PI * 2);
    ctx.fill();

    // Main player disc
    drawShadowCircle(
      ctx,
      0,
      0,
      19,
      this.playerHurtFlash > 0 ? PALETTE.coral : PALETTE.player,
      PALETTE.ink,
      2.4,
      3.5
    );

    // Highlight crescent & crisp inner dot
    ctx.fillStyle = PALETTE.playerLight;
    ctx.beginPath();
    ctx.arc(-4, -5, 7, 0, Math.PI * 2);
    ctx.fill();

    ctx.fillStyle = PALETTE.white;
    ctx.beginPath();
    ctx.arc(0, 0, 6.2, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  private drawControlsFooter(ctx: CanvasRenderingContext2D): void {
    const cx = WORLD_W / 2;
    const cy = 506;

    ctx.save();
    const btns: Array<{ dir: Dir; x: number; y: number; ax: number; ay: number }> = [
      { dir: 'up', x: cx, y: cy - 28, ax: 0, ay: -1 },
      { dir: 'down', x: cx, y: cy + 28, ax: 0, ay: 1 },
      { dir: 'left', x: cx - 54, y: cy, ax: -1, ay: 0 },
      { dir: 'right', x: cx + 54, y: cy, ax: 1, ay: 0 },
    ];

    for (const b of btns) {
      const can = this.engine.phase === 'playing' && this.engine.canSlideDir(b.dir);
      const active = this.dragDir === b.dir;
      const r = active ? 16.5 : 15.5;
      drawShadowCircle(
        ctx,
        b.x,
        b.y,
        r,
        active ? PALETTE.player : can ? PALETTE.boardAlt : PALETTE.paper,
        can ? 'rgba(34,37,43,0.16)' : 'rgba(34,37,43,0.07)',
        1.5,
        active ? 1 : 2
      );
      ctx.strokeStyle = active ? PALETTE.white : can ? PALETTE.ink : 'rgba(34,37,43,0.22)';
      ctx.lineWidth = 2.2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      const perpX = -b.ay;
      const perpY = b.ax;
      ctx.moveTo(b.x - b.ax * 2.5 + perpX * 4.5, b.y - b.ay * 2.5 + perpY * 4.5);
      ctx.lineTo(b.x + b.ax * 3.5, b.y + b.ay * 3.5);
      ctx.lineTo(b.x - b.ax * 2.5 - perpX * 4.5, b.y - b.ay * 2.5 - perpY * 4.5);
      ctx.stroke();
    }

    // Center Wait dot button
    const canWait = this.engine.phase === 'playing';
    drawShadowCircle(
      ctx,
      cx,
      cy,
      13.5,
      canWait ? PALETTE.board : PALETTE.paper,
      canWait ? 'rgba(30,138,112,0.34)' : 'rgba(34,37,43,0.07)',
      1.5,
      1.8
    );
    ctx.fillStyle = canWait ? PALETTE.player : 'rgba(34,37,43,0.22)';
    ctx.beginPath();
    ctx.arc(cx, cy, 3.8, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }
}

export { SLIDE_UPGRADES };
