import { sound } from '../../core/audio';
import { CanvasController } from '../../core/canvas';
import { Hitstop, ParticleSystem, ScreenShake, clamp } from '../../core/juice';
import {
  FONT_MONO,
  PALETTE,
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
  type SummaryState,
  type UpgradeOffer,
} from '../../core/types';
import {
  ARENA,
  MAX_DRAG_PX,
  MIN_DRAG_PX,
  TOTAL_STAGES,
  VectorSim,
  type VectorEnemy,
  type VectorEvent,
} from './engine';
import { VECTOR_UPGRADES } from './upgrades';

export const VECTOR_META: GameMetadata = {
  id: 'vector',
  name: 'VECTOR',
  kicker: 'Slingshot Billiards',
  tagline: 'Pull back anywhere to bank, domino-slam, and pocket foes.',
  controlSummary: 'Drag back anywhere to aim & launch. Release inside the puck ring to cancel.',
  verbPill: 'SLING',
  accent: 'sage',
  icon: 'game_vector',
  upgradeCount: VECTOR_UPGRADES.length,
  totalStages: TOTAL_STAGES,
  legend: [
    { shape: 'player', color: PALETTE.sage, label: 'Striker', desc: 'Your puck. Fast hits (420+ px/s) deal 2 dmg.' },
    { shape: 'pocket', color: PALETTE.voidWell, label: 'Void Pocket', desc: 'Knocks non-bosses out instantly; bosses take 2 dmg.' },
    { shape: 'circle', color: PALETTE.terra, label: 'Stepper', desc: 'Advances toward you each turn.' },
    { shape: 'square', color: PALETTE.stone, label: 'Block', desc: 'Heavy 3-HP living bumper that resists knockback.' },
    { shape: 'triangle', color: PALETTE.cobalt, label: 'Charger', desc: 'Dashes along its telegraphed lane.' },
    { shape: 'diamond', color: PALETTE.plum, label: 'Sniper', desc: 'Fires a beam with friendly fire & pillar cover.' },
    { shape: 'octagon', color: PALETTE.ochre, label: 'Splitter', desc: 'Splits into 2 mini-steppers unless void-KO’d.' },
    { shape: 'hexagon', color: PALETTE.boss, label: 'Hex Core', desc: 'Boss with 2 orbiting shields & 3-phase cycle.' },
    { shape: 'circle', color: PALETTE.rail, label: 'Bumper', desc: 'Elastic peg; slams hurt fast-moving foes.' },
    { shape: 'ring', color: PALETTE.sage, label: 'Chime Peg', desc: 'Pass-through bell that refreshes your speed.' },
    { shape: 'crystal', color: PALETTE.gold, label: 'Pop-Gem', desc: 'Bursts in a 74px shockwave & confetti pop.' },
    { shape: 'bar', color: PALETTE.sageLight, label: 'Boost Lane', desc: 'Accelerates pucks and foes along arrows.' },
    { shape: 'tile', color: PALETTE.cobalt, label: 'Guard Pedestal', desc: 'Grants +1 temporary Guard ring.' },
  ],
};

class VectorGame implements GamePrototype {
  readonly meta = VECTOR_META;

  private canvasCtrl: CanvasController | null = null;
  private callbacks: ShellCallbacks | null = null;
  private sim: VectorSim;
  private particles = new ParticleSystem();
  private shake = new ScreenShake();
  private hitstop = new Hitstop();

  private rafId: number | null = null;
  private lastTs = 0;
  private paused = false;
  private mounted = false;

  // Pointer drag state
  private dragging = false;
  private pointerId: number | null = null;
  private dragStart = { x: 0, y: 0 };
  private dragNow = { x: 0, y: 0 };

  private onPointerDownBound = (e: PointerEvent) => this.handlePointerDown(e);
  private onPointerMoveBound = (e: PointerEvent) => this.handlePointerMove(e);
  private onPointerUpBound = (e: PointerEvent) => this.handlePointerUp(e);
  private onPointerCancelBound = (e: PointerEvent) => this.handlePointerUp(e);

  private lastHudKey = '';
  private stageClearDelay = 0;
  private pendingUpgradeOffer: { choices: UpgradeOffer[]; subtitle?: string } | null = null;
  private pendingRouteOffer: { routes: RouteOption[]; subtitle?: string } | null = null;

  constructor() {
    this.sim = new VectorSim({
      onEvent: (ev) => this.handleSimEvent(ev),
      onOfferUpgrades: (choices, subtitle) => {
        this.stageClearDelay = 0.55;
        this.pendingUpgradeOffer = { choices, subtitle };
      },
      onOfferRoutes: (routes, subtitle) => {
        this.pendingRouteOffer = { routes, subtitle };
      },
      onRunEnd: (won) => {
        this.pushHud();
        this.callbacks?.onRunEnd(this.buildSummary(won));
      },
    });
  }

  mount(canvas: HTMLCanvasElement, callbacks: ShellCallbacks): void {
    this.unmount();
    this.callbacks = callbacks;
    this.canvasCtrl = new CanvasController(canvas);
    this.mounted = true;

    canvas.style.touchAction = 'none';
    canvas.addEventListener('pointerdown', this.onPointerDownBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerCancelBound);

    this.lastTs = performance.now();
    this.pushHud(true);
    this.loop(this.lastTs);
  }

  unmount(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    if (this.canvasCtrl) {
      const c = this.canvasCtrl.canvas;
      c.removeEventListener('pointerdown', this.onPointerDownBound);
      window.removeEventListener('pointermove', this.onPointerMoveBound);
      window.removeEventListener('pointerup', this.onPointerUpBound);
      window.removeEventListener('pointercancel', this.onPointerCancelBound);
      this.canvasCtrl.destroy();
      this.canvasCtrl = null;
    }
    this.callbacks = null;
    this.dragging = false;
    this.pointerId = null;
    this.mounted = false;
  }

  startNewRun(seedCode?: string, cozy?: boolean): void {
    this.particles.clear();
    this.hitstop.reset();
    this.dragging = false;
    this.pointerId = null;
    this.stageClearDelay = 0;
    this.pendingUpgradeOffer = null;
    this.pendingRouteOffer = null;
    this.paused = false;
    this.sim.startNewRun(seedCode, cozy ?? this.sim.cozy);
    this.pushHud(true);
  }

  continueEncore(): void {
    this.paused = false;
    this.sim.continueEncore();
    this.flushPendingOffers();
    this.pushHud(true);
  }

  applyUpgrade(id: string): void {
    this.sim.applyUpgrade(id);
    this.flushPendingOffers();
    this.pushHud(true);
  }

  chooseRoute(routeId: string): void {
    this.sim.chooseRoute(routeId);
    this.particles.clear();
    this.pushHud(true);
  }

  setCozy(cozy: boolean): void {
    this.sim.setCozy(cozy);
    this.pushHud(true);
  }

  setPaused(paused: boolean): void {
    this.paused = Boolean(paused);
    if (paused) {
      this.dragging = false;
      this.pointerId = null;
    }
  }

  getDebugState(): GameDebugState {
    return {
      phase: this.sim.phase,
      stage: this.sim.stage,
      hp: this.sim.hp,
      tempShields: this.sim.tempShields,
      enemies: this.sim.livingEnemies().length,
      upgrades: [...this.sim.upgrades],
      seedCode: this.sim.seedCode,
      cozy: this.sim.cozy,
      isEncore: this.sim.isEncore,
      turns: this.sim.turns,
      roomArchetype: this.sim.roomArchetype,
      maxShotSeconds: Number(this.sim.maxShotSeconds.toFixed(3)),
    };
  }

  private flushPendingOffers(): void {
    if (this.pendingUpgradeOffer) {
      const offer = this.pendingUpgradeOffer;
      this.pendingUpgradeOffer = null;
      this.callbacks?.onOfferUpgrades(offer.choices, offer.subtitle);
    } else if (this.pendingRouteOffer) {
      const offer = this.pendingRouteOffer;
      this.pendingRouteOffer = null;
      this.callbacks?.onOfferRoutes?.(offer.routes, offer.subtitle);
    }
  }

  private buildSummary(won: boolean): SummaryState {
    return {
      won,
      isEncore: this.sim.isEncore,
      canEncore: won && !this.sim.isEncore,
      stage: this.sim.stage,
      totalStages: TOTAL_STAGES,
      seedCode: this.sim.seedCode,
      turns: this.sim.turns,
      popped: this.sim.stats.kills,
      bestChain: this.sim.stats.bestChain,
      extraStat: { label: 'MOD TRIGGERS', value: String(this.sim.stats.modTriggers) },
      activeMods: this.sim.getActiveUpgradeDefs(),
    };
  }

  private pushHud(force = false): void {
    if (!this.callbacks) return;
    const alive = this.sim.livingEnemies().length;
    const statusText =
      this.sim.phase === 'aim'
        ? 'Your turn — drag back to sling'
        : this.sim.phase === 'enemy_turn'
          ? 'Enemies moving…'
          : this.sim.phase === 'shot' || this.sim.phase === 'boomerang' || this.sim.phase === 'rest_settle'
            ? 'Resolving shot…'
            : this.sim.phase === 'offer_upgrade'
              ? 'Draft a mod'
              : this.sim.phase === 'offer_route'
                ? 'Choose next arena'
                : this.sim.won
                  ? 'Victory!'
                  : 'Run ended';

    const key = [
      this.sim.hp,
      this.sim.maxHp,
      this.sim.tempShields,
      this.sim.stage,
      this.sim.isEncore ? 1 : 0,
      this.sim.seedCode,
      this.sim.cozy ? 1 : 0,
      alive,
      this.sim.turns,
      this.sim.phase,
      this.sim.upgrades.length,
    ].join('|');

    if (!force && key === this.lastHudKey) return;
    this.lastHudKey = key;

    this.callbacks.onHudChange({
      hp: this.sim.hp,
      maxHp: this.sim.maxHp,
      tempShields: this.sim.tempShields,
      stage: this.sim.stage,
      totalStages: TOTAL_STAGES,
      isEncore: this.sim.isEncore,
      isBoss: this.sim.isBossStage(),
      seedCode: this.sim.seedCode,
      cozy: this.sim.cozy,
      remainingLabel: `${alive} left`,
      metricLabel: `T${this.sim.turns}`,
      statusText,
      activeMods: this.sim.getActiveUpgradeDefs(),
      hint:
        this.sim.stage === 1 && this.sim.turns === 0 && this.sim.phase === 'aim'
          ? 'Drag back anywhere to launch'
          : undefined,
    });
  }

  private handlePointerDown(e: PointerEvent): void {
    if (!this.canvasCtrl || this.paused || this.sim.phase !== 'aim') return;
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    sound.unlock();
    const p = this.canvasCtrl.toWorld(e.clientX, e.clientY);
    this.dragging = true;
    this.pointerId = e.pointerId;
    this.dragStart = p;
    this.dragNow = p;
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.dragging || !this.canvasCtrl || e.pointerId !== this.pointerId) return;
    this.dragNow = this.canvasCtrl.toWorld(e.clientX, e.clientY);
  }

  private handlePointerUp(e: PointerEvent): void {
    if (!this.dragging || e.pointerId !== this.pointerId) return;
    this.dragging = false;
    this.pointerId = null;

    if (this.paused || this.sim.phase !== 'aim') return;
    const dx = this.dragStart.x - this.dragNow.x;
    const dy = this.dragStart.y - this.dragNow.y;
    const d = Math.hypot(dx, dy);
    if (d < MIN_DRAG_PX) {
      sound.tap();
      return;
    }
    const power01 = clamp(d / MAX_DRAG_PX, 0.12, 1);
    if (this.sim.launchShot(dx, dy, power01)) {
      sound.dash();
      this.pushHud();
    }
  }

  private handleSimEvent(ev: VectorEvent): void {
    switch (ev.type) {
      case 'launch':
        this.particles.ring(ev.x, ev.y, 10, 32, PALETTE.sage, 0.24, 2.5);
        this.particles.burst(ev.x, ev.y, PALETTE.sageLight, 6, 90, 2.8, 0.28);
        break;
      case 'wall_bounce':
        if (ev.warp) {
          sound.modTrigger();
          this.particles.ring(ev.x, ev.y, 6, 28, PALETTE.plum, 0.28, 2.8);
        } else {
          sound.bounce(Math.min(7, this.sim.player.wallBounces));
          this.particles.burst(ev.x, ev.y, PALETTE.rail, 5, 85, 2.4, 0.24);
        }
        break;
      case 'bumper_hit':
        sound.bounce(ev.pinball ? 6 : 2);
        this.particles.ring(ev.x, ev.y, 10, ev.pinball ? 54 : 32, ev.pinball ? PALETTE.gold : PALETTE.terra, 0.28, 3);
        this.shake.trigger(ev.pinball ? 2.8 : 1.5);
        break;
      case 'enemy_hit':
        sound.impact(ev.powerHit ? 1.5 : 0.9);
        this.hitstop.trigger(ev.powerHit ? 38 : 18);
        this.shake.trigger(ev.powerHit ? 2.8 : 1.6);
        this.particles.burst(ev.x, ev.y, ev.powerHit ? PALETTE.gold : PALETTE.terra, ev.powerHit ? 10 : 6, 130, 3, 0.34);
        if (ev.powerHit) {
          this.floatLabel(ev.x, ev.y - 18, `-${ev.dmg}!`, PALETTE.terra, 13, 0.62);
        } else {
          this.floatLabel(ev.x, ev.y - 16, `-${ev.dmg}`, PALETTE.ink, 11, 0.52);
        }
        break;
      case 'enemy_ko':
        sound.pop(ev.combo);
        this.hitstop.trigger(ev.isVoid ? 48 : 34);
        this.shake.trigger(ev.isVoid ? 3.5 : 2.6);
        this.particles.ring(ev.x, ev.y, 8, ev.isVoid ? 42 : 34, ev.isVoid ? PALETTE.sage : PALETTE.terra, 0.38, 3);
        this.particles.burst(ev.x, ev.y, ev.isVoid ? PALETTE.sage : PALETTE.ochre, 12, 165, 3.6, 0.44);
        if (ev.isVoid) {
          this.floatLabel(ev.x, ev.y - 18, 'VOID!', PALETTE.white, 11, 0.72, PALETTE.sage);
        } else if (ev.combo >= 3) {
          this.floatLabel(ev.x, ev.y - 20, `${ev.combo}×`, PALETTE.ink, 12, 0.68, PALETTE.gold);
        }
        break;
      case 'domino_hit':
        sound.chain(ev.fused ? 5 : 2);
        this.hitstop.trigger(ev.fused ? 36 : 20);
        this.shake.trigger(ev.fused ? 3.4 : 2.0);
        this.particles.burst(ev.x, ev.y, PALETTE.ochre, 8, 130, 3, 0.34);
        this.floatLabel(ev.x, ev.y - 16, ev.fused ? 'DOMINO!' : 'BUMP!', PALETTE.white, 10, 0.6, PALETTE.ochre);
        break;
      case 'gem_pop':
        sound.shatter();
        this.hitstop.trigger(32);
        this.shake.trigger(2.8);
        this.particles.confetti(ev.x, ev.y, [PALETTE.gold, PALETTE.terra, PALETTE.sageLight, PALETTE.cobalt], 18);
        break;
      case 'chime_ping':
        sound.chain(ev.noteIdx);
        this.particles.ring(ev.x, ev.y, 8, 32, PALETTE.sage, 0.35, 2.4);
        break;
      case 'pedestal_hit':
        sound.upgrade();
        this.particles.confetti(ev.x, ev.y, [PALETTE.cobalt, PALETTE.gold, PALETTE.white], 14);
        this.floatLabel(ev.x, ev.y - 16, '+GUARD', PALETTE.white, 10, 0.72, PALETTE.cobalt);
        break;
      case 'boost_pad':
        sound.dash();
        this.particles.ring(ev.x, ev.y, 6, 22, PALETTE.sageLight, 0.24, 2);
        break;
      case 'ember_pop':
        sound.pop(3);
        this.particles.burst(ev.x, ev.y, PALETTE.terra, 9, 120, 3.2, 0.32);
        this.particles.ring(ev.x, ev.y, 4, 26, PALETTE.terra, 0.25, 2.5);
        break;
      case 'shockwave':
        this.particles.ring(ev.x, ev.y, 10, ev.r, ev.color, 0.42, 3.2);
        if (ev.label) {
          this.floatLabel(ev.x, ev.y - 18, ev.label, PALETTE.white, 10, 0.62, ev.color);
        }
        break;
      case 'beam':
        if (!ev.isEnemy) sound.modTrigger();
        else sound.impact(1.2);
        this.particles.beam(ev.x1, ev.y1, ev.x2, ev.y2, ev.color, ev.width, 0.25);
        break;
      case 'tether':
        sound.modTrigger();
        this.particles.beam(ev.x1, ev.y1, ev.x2, ev.y2, ev.color, 4.5, 0.28);
        break;
      case 'mod_trigger':
        this.floatLabel(ev.x, ev.y - 20, ev.label, PALETTE.ink, 9.5, 0.62);
        break;
      case 'player_hurt':
        sound.hurt();
        this.shake.trigger(4.6);
        this.particles.ring(ev.x, ev.y, 10, 46, ev.guardBlocked ? PALETTE.cobalt : PALETTE.terra, 0.4, 3.4);
        if (ev.guardBlocked) {
          this.floatLabel(ev.x, ev.y - 22, 'GUARD!', PALETTE.white, 10, 0.7, PALETTE.cobalt);
        } else if (ev.cozySaved) {
          this.floatLabel(ev.x, ev.y - 22, 'COZY', PALETTE.white, 10, 0.7, PALETTE.sage);
        }
        break;
      case 'guard_gain':
        this.particles.ring(ev.x, ev.y, 8, 34, PALETTE.cobalt, 0.42, 2.6);
        break;
      case 'stage_clear':
        sound.stageClear();
        this.particles.confetti(ARENA.cx, ARENA.cy - 40, [PALETTE.sage, PALETTE.gold, PALETTE.terra, PALETTE.cobalt], 30);
        break;
      case 'run_end':
        if (ev.won) sound.victory();
        else sound.gameOver();
        break;
      case 'overtime':
        this.floatLabel(ev.x, ev.y - 26, 'OVERTIME', PALETTE.white, 10, 0.85, PALETTE.ochre);
        break;
    }
  }

  private floatLabel(x: number, y: number, text: string, color: string, size = 13, maxLife = 0.68, bg?: string): void {
    // src/core/juice.ts infers color literal '#1E242B' because PALETTE is `as const`
    this.particles.label(x, y, text, color as typeof PALETTE.ink, size, maxLife, bg);
  }

  private loop(ts: number): void {
    if (!this.mounted) return;
    const rawDt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;

    if (!this.paused) {
      this.shake.update(rawDt);
      this.particles.update(rawDt);

      if (this.stageClearDelay > 0) {
        this.stageClearDelay = Math.max(0, this.stageClearDelay - rawDt);
        if (this.stageClearDelay === 0) {
          this.flushPendingOffers();
        }
      } else if (!this.hitstop.consume(rawDt)) {
        this.sim.step(rawDt);
      }

      this.pushHud();
    }

    this.render();
    this.rafId = requestAnimationFrame((next) => this.loop(next));
  }

  private render(): void {
    if (!this.canvasCtrl) return;
    const ctx = this.canvasCtrl.ctx;
    ctx.save();
    ctx.clearRect(0, 0, WORLD_W, WORLD_H);
    ctx.fillStyle = PALETTE.desk;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    ctx.translate(this.shake.x, this.shake.y);

    // Unified Tactile Ceramic Ink tabletop arena
    drawArenaSurface(ctx, ARENA.x, ARENA.y, ARENA.w, ARENA.h, ARENA.r);

    ctx.save();
    roundedRectPath(ctx, ARENA.x, ARENA.y, ARENA.w, ARENA.h, ARENA.r);
    ctx.clip();

    // Drafting grid dots & subtle center marks
    ctx.fillStyle = 'rgba(30, 36, 43, 0.08)';
    for (let gx = ARENA.x + 27; gx < ARENA.right - 10; gx += 30) {
      for (let gy = ARENA.y + 26; gy < ARENA.bottom - 10; gy += 30) {
        ctx.beginPath();
        ctx.arc(gx, gy, 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.strokeStyle = 'rgba(30, 36, 43, 0.08)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(ARENA.x + 18, ARENA.cy);
    ctx.lineTo(ARENA.right - 18, ARENA.cy);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ARENA.cx, ARENA.cy, 44, 0, Math.PI * 2);
    ctx.stroke();

    // Spike Wall edge teeth
    if (this.sim.has('SPIKE_WALLS')) {
      ctx.fillStyle = 'rgba(217, 93, 57, 0.55)';
      const step = 18;
      for (let x = ARENA.x + 36; x < ARENA.right - 34; x += step) {
        ctx.beginPath();
        ctx.moveTo(x - 4.5, ARENA.y);
        ctx.lineTo(x + 4.5, ARENA.y);
        ctx.lineTo(x, ARENA.y + 7);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(x - 4.5, ARENA.bottom);
        ctx.lineTo(x + 4.5, ARENA.bottom);
        ctx.lineTo(x, ARENA.bottom - 7);
        ctx.closePath();
        ctx.fill();
      }
      for (let y = ARENA.y + 36; y < ARENA.bottom - 34; y += step) {
        ctx.beginPath();
        ctx.moveTo(ARENA.x, y - 4.5);
        ctx.lineTo(ARENA.x, y + 4.5);
        ctx.lineTo(ARENA.x + 7, y);
        ctx.closePath();
        ctx.fill();
        ctx.beginPath();
        ctx.moveTo(ARENA.right, y - 4.5);
        ctx.lineTo(ARENA.right, y + 4.5);
        ctx.lineTo(ARENA.right - 7, y);
        ctx.closePath();
        ctx.fill();
      }
    }

    // Warp Walls side strips
    if (this.sim.has('WARP_WALLS')) {
      ctx.save();
      ctx.strokeStyle = PALETTE.plum;
      ctx.lineWidth = 4;
      ctx.setLineDash([8, 6]);
      ctx.lineDashOffset = -this.sim.time * 36;
      ctx.beginPath();
      ctx.moveTo(ARENA.x + 2, ARENA.y + 28);
      ctx.lineTo(ARENA.x + 2, ARENA.bottom - 28);
      ctx.moveTo(ARENA.right - 2, ARENA.y + 28);
      ctx.lineTo(ARENA.right - 2, ARENA.bottom - 28);
      ctx.stroke();
      ctx.restore();
    }

    // Boost Lanes
    for (const lane of this.sim.boostLanes) {
      ctx.save();
      ctx.translate(lane.x, lane.y);
      ctx.rotate(lane.angle);
      drawRoundedRect(ctx, -lane.len / 2, -lane.w / 2, lane.len, lane.w, lane.w / 2, PALETTE.sageSoft, 'rgba(37, 122, 87, 0.35)', 1.2);
      ctx.strokeStyle = PALETTE.sage;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      const phase = (this.sim.time * 42) % 20;
      for (let x = -lane.len / 2 + 12 + phase * 0.6; x < lane.len / 2 - 8; x += 20) {
        ctx.beginPath();
        ctx.moveTo(x - 5, -5.5);
        ctx.lineTo(x + 2, 0);
        ctx.lineTo(x - 5, 5.5);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Gravity Sink Wells
    for (const w of this.sim.gravityWells) {
      const pulse = 0.5 + 0.5 * Math.sin(this.sim.time * 5);
      ctx.save();
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(137, 91, 135, 0.08)';
      ctx.fill();
      ctx.strokeStyle = `rgba(137, 91, 135, ${0.4 - pulse * 0.16})`;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 5]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(w.x, w.y, 14 + pulse * 6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(137, 91, 135, 0.25)';
      ctx.fill();
      ctx.restore();
    }

    // Void Pockets (corner + mid-wall in twin_pockets)
    for (const p of this.sim.pockets) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(30, 36, 43, 0.11)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.voidWell;
      ctx.fill();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 0.62, 0, Math.PI * 2);
      ctx.fillStyle = '#15191E';
      ctx.fill();
      ctx.restore();
    }

    // Chime Pegs
    for (const ch of this.sim.chimes) {
      const flash = ch.pingFlash;
      ctx.save();
      if (flash > 0) {
        ctx.beginPath();
        ctx.arc(ch.x, ch.y, ch.r + (1 - flash) * 14, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(37, 122, 87, ${flash * 0.7})`;
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
      ctx.beginPath();
      ctx.arc(ch.x, ch.y, ch.r, 0, Math.PI * 2);
      ctx.fillStyle = flash > 0.2 ? PALETTE.goldSoft : 'rgba(37, 122, 87, 0.12)';
      ctx.fill();
      ctx.strokeStyle = PALETTE.sage;
      ctx.lineWidth = 1.8;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(ch.x, ch.y, 4.2 + flash * 1.8, 0, Math.PI * 2);
      ctx.fillStyle = flash > 0.2 ? PALETTE.gold : PALETTE.sage;
      ctx.fill();
      ctx.restore();
    }

    // Bonus Guard Pedestals
    for (const ped of this.sim.pedestals) {
      if (ped.collected) continue;
      const bob = Math.sin(ped.phase) * 1.8;
      drawShadowCircle(ctx, ped.x, ped.y + bob, ped.r, PALETTE.white, PALETTE.ink, 1.8, 2);
      ctx.strokeStyle = PALETTE.cobalt;
      ctx.lineWidth = 2.4;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(ped.x, ped.y + bob - 5);
      ctx.lineTo(ped.x, ped.y + bob + 5);
      ctx.moveTo(ped.x - 5, ped.y + bob);
      ctx.lineTo(ped.x + 5, ped.y + bob);
      ctx.stroke();
    }

    // Pop-Gems
    for (const g of this.sim.gems) {
      if (!g.alive) continue;
      const bob = Math.sin(g.phase) * 2;
      ctx.save();
      ctx.translate(g.x, g.y + bob);
      drawDiamond(ctx, 0, 0, g.r + 1.5, PALETTE.gold, PALETTE.ink, 1.8, 2);
      drawDiamond(ctx, 0, -1, g.r * 0.45, PALETTE.white, undefined, 0, 0);
      ctx.restore();
    }

    // Persistent Ember Mines
    for (const em of this.sim.embers) {
      if (!em.alive) continue;
      const pulse = 0.85 + 0.15 * Math.sin(em.age * 7);
      drawShadowCircle(ctx, em.x, em.y, em.r * pulse, PALETTE.terra, PALETTE.ink, 1.6, 1.5);
      ctx.beginPath();
      ctx.arc(em.x, em.y, em.r * 0.38, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.gold;
      ctx.fill();
    }

    // Live Wake & Link Lines
    for (const wl of this.sim.wakeLines) {
      ctx.save();
      ctx.globalAlpha = clamp(wl.ttl / wl.maxTtl, 0, 1) * 0.78;
      ctx.strokeStyle = wl.color;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.moveTo(wl.x1, wl.y1);
      ctx.lineTo(wl.x2, wl.y2);
      ctx.stroke();
      ctx.restore();
    }

    // Obstacles (Bumpers & Pillars)
    for (const obs of this.sim.obstacles) {
      const s = 1 + obs.pulse * 0.16;
      const r = obs.r * s;
      if (obs.kind === 'pillar') {
        drawPolygon(ctx, obs.x, obs.y, r + 1, 8, Math.PI / 8, PALETTE.wall, PALETTE.ink, 2.2, 3);
        drawPolygon(ctx, obs.x, obs.y - 1.5, r * 0.56, 8, Math.PI / 8, PALETTE.wallHighlight, undefined, 0, 0);
      } else {
        const fill = obs.temp ? PALETTE.ochre : PALETTE.rail;
        drawShadowCircle(ctx, obs.x, obs.y, r, fill, PALETTE.ink, 2.1, 3);
        ctx.beginPath();
        ctx.arc(obs.x, obs.y, r * 0.58, 0, Math.PI * 2);
        ctx.fillStyle = obs.temp ? PALETTE.white : PALETTE.terra;
        ctx.fill();
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }
    }

    // Enemy Intent Telegraphs (drawn beneath tokens for clarity)
    if (this.sim.phase === 'aim') {
      this.drawEnemyIntents(ctx);
    }

    // Aim Preview (mod-aware!)
    if (this.dragging && this.sim.phase === 'aim') {
      this.drawAimPreview(ctx);
    }

    // Enemies
    for (const e of this.sim.enemies) {
      if (!e.alive) continue;
      this.drawEnemy(ctx, e);
    }

    // Secondary Orbs (Echo, Ghost Twin, Splitter, Ricochet Chime, Piñata Bead)
    for (const orb of this.sim.orbs) {
      const fill =
        orb.kind === 'echo'
          ? PALETTE.sageLight
          : orb.kind === 'ghost'
            ? PALETTE.cobalt
            : orb.kind === 'chime'
              ? PALETTE.gold
              : orb.kind === 'bead'
                ? PALETTE.ochre
                : PALETTE.sage;
      ctx.save();
      if (orb.kind === 'echo' || orb.kind === 'ghost') ctx.globalAlpha = 0.85;
      drawShadowCircle(ctx, orb.x, orb.y, orb.r, fill, PALETTE.ink, 1.8, 2);
      ctx.restore();
    }

    // MOON_ORBIT satellite
    if (this.sim.has('MOON_ORBIT')) {
      const sat = this.sim.getOrbitSatellitePos();
      ctx.save();
      ctx.strokeStyle = 'rgba(37, 122, 87, 0.25)';
      ctx.lineWidth = 1.3;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(this.sim.player.x, this.sim.player.y, this.sim.player.r + 22, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      drawShadowCircle(ctx, sat.x, sat.y, sat.r, PALETTE.gold, PALETTE.ink, 1.8, 2);
    }

    // Player Token
    const p = this.sim.player;
    const sx = 1 + p.squash;
    const sy = Math.max(0.7, 1 - p.squash * 0.72);
    drawPlayerToken(ctx, p.x, p.y, p.r, {
      showBeacon: this.sim.phase === 'aim' && !this.dragging,
      showYouPill: this.sim.stage === 1 && this.sim.turns === 0 && this.sim.phase === 'aim' && !this.dragging,
      time: this.sim.time,
      scaleX: sx,
      scaleY: sy,
      angle: p.squashAngle,
      hitFlash: p.hitFlash > 0.2,
      shielded: this.sim.tempShields > 0,
    });

    // Particles (beams, shockwaves, confetti, labels)
    this.particles.draw(ctx);

    // Room 1 Turn 1 floating drag hint on canvas
    if (this.sim.stage === 1 && this.sim.turns === 0 && this.sim.phase === 'aim' && !this.dragging) {
      const bob = Math.sin(this.sim.time * 4) * 3;
      drawFloatingPill(ctx, ARENA.cx, p.y + 34 + bob, 'Drag back to sling ↓', PALETTE.ink, PALETTE.white, 9.5);
    }

    ctx.restore();
    ctx.restore();
  }

  private drawEnemyIntents(ctx: CanvasRenderingContext2D): void {
    for (const e of this.sim.enemies) {
      if (!e.alive || !e.intent) continue;
      const intent = e.intent;
      if (intent.type === 'stunned') continue;

      ctx.save();
      if (intent.type === 'laser') {
        ctx.strokeStyle = 'rgba(217, 93, 57, 0.55)';
        ctx.lineWidth = 2;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(intent.targetX, intent.targetY);
        ctx.stroke();
      } else if (intent.type === 'radial' && intent.rays) {
        ctx.strokeStyle = 'rgba(122, 36, 24, 0.45)';
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 5]);
        for (const ray of intent.rays) {
          ctx.beginPath();
          ctx.moveTo(e.x, e.y);
          ctx.lineTo(ray.endX, ray.endY);
          ctx.stroke();
        }
      } else if (intent.type === 'charge' || intent.type === 'boss_charge') {
        ctx.strokeStyle = 'rgba(54, 104, 153, 0.45)';
        ctx.lineWidth = 2.4;
        ctx.setLineDash([6, 4]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(intent.targetX, intent.targetY);
        ctx.stroke();
        ctx.setLineDash([]);
        drawArrow(ctx, e.x + intent.dirX * 16, e.y + intent.dirY * 16, intent.targetX, intent.targetY, 'rgba(54, 104, 153, 0.55)', 2, 7);
      } else if (intent.type === 'step') {
        const d = Math.hypot(intent.targetX - e.x, intent.targetY - e.y);
        if (d > 10) {
          drawArrow(ctx, e.x, e.y, intent.targetX, intent.targetY, 'rgba(217, 93, 57, 0.28)', 1.8, 6);
        }
      }
      ctx.restore();
    }
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, e: VectorEnemy): void {
    const flash = e.hitFlash > 0.22;

    // Boss orbiting Shield Bumpers + dashed orbit ring
    if (e.kind === 'boss') {
      ctx.save();
      ctx.strokeStyle = 'rgba(122, 36, 24, 0.26)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.shieldOrbitR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      for (const sh of this.sim.getBossShieldPositions(e)) {
        drawShadowCircle(ctx, sh.x, sh.y, sh.r, PALETTE.gold, PALETTE.ink, 2, 2.5);
        ctx.beginPath();
        ctx.arc(sh.x, sh.y, sh.r * 0.44, 0, Math.PI * 2);
        ctx.fillStyle = PALETTE.white;
        ctx.fill();
      }
    }

    ctx.save();
    ctx.translate(e.x, e.y);

    // Linked ring indicator (LINK_ARC)
    if (e.linked) {
      ctx.beginPath();
      ctx.arc(0, 0, e.r + 5, 0, Math.PI * 2);
      ctx.strokeStyle = PALETTE.cobalt;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.rotate(e.squashAngle);
    ctx.scale(1 + e.squash, Math.max(0.7, 1 - e.squash * 0.72));
    ctx.rotate(-e.squashAngle);

    if (e.kind === 'stepper') {
      drawShadowCircle(ctx, 0, 0, e.r, flash ? PALETTE.white : e.isMini ? PALETTE.ochre : PALETTE.terra, PALETTE.ink, 2.1, 3);
      if (!e.isMini) {
        ctx.beginPath();
        ctx.arc(0, -e.r * 0.22, e.r * 0.42, Math.PI * 1.15, Math.PI * 1.85);
        ctx.strokeStyle = 'rgba(255,255,255,0.45)';
        ctx.lineWidth = 1.6;
        ctx.stroke();
      }
    } else if (e.kind === 'block') {
      const s = e.r * 1.75;
      drawRoundedRect(ctx, -s / 2, -s / 2, s, s, 6, flash ? PALETTE.white : PALETTE.stone, PALETTE.ink, 2.2, 3);
      ctx.fillStyle = 'rgba(255,255,255,0.22)';
      ctx.fillRect(-s / 2 + 4, -s / 2 + 4, s - 8, 5);
    } else if (e.kind === 'charger') {
      const a = e.intent ? Math.atan2(e.intent.dirY, e.intent.dirX) : Math.PI / 2;
      drawPolygon(ctx, 0, 0, e.r + 2, 3, a, flash ? PALETTE.white : PALETTE.cobalt, PALETTE.ink, 2.1, 3);
    } else if (e.kind === 'sniper') {
      drawDiamond(ctx, 0, 0, e.r + 2, flash ? PALETTE.white : PALETTE.plum, PALETTE.ink, 2.1, 3);
      ctx.beginPath();
      ctx.arc(0, 0, 3.2, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.white;
      ctx.fill();
    } else if (e.kind === 'splitter') {
      drawPolygon(ctx, 0, 0, e.r + 1, 8, Math.PI / 8, flash ? PALETTE.white : PALETTE.ochre, PALETTE.ink, 2.1, 3);
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-e.r * 0.52, -e.r * 0.52);
      ctx.lineTo(e.r * 0.52, e.r * 0.52);
      ctx.stroke();
    } else if (e.kind === 'boss') {
      drawPolygon(ctx, 0, 0, e.r, 6, 0, flash ? PALETTE.white : PALETTE.boss, PALETTE.ink, 2.6, 4);
      // Player-tracking ceramic eyes
      const ex = Math.cos(e.eyeAngle) * 3.4;
      const ey = Math.sin(e.eyeAngle) * 3.4;
      for (const side of [-1, 1]) {
        const ox = side * 8.5;
        ctx.beginPath();
        ctx.arc(ox, -2, 4.8, 0, Math.PI * 2);
        ctx.fillStyle = PALETTE.white;
        ctx.fill();
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 1.4;
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(ox + ex * 0.55, -2 + ey * 0.55, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = PALETTE.ink;
        ctx.fill();
      }
    }

    ctx.restore();

    // Stunned star badge
    if (e.stunned) {
      drawStar(ctx, e.x + e.r * 0.65, e.y - e.r * 0.72, 6.5, 3, 4, PALETTE.gold, PALETTE.ink, 1.3);
    }

    // HP dots / boss bar
    drawHpDots(ctx, e.x, e.y + e.r + (e.kind === 'boss' ? 10 : 7), e.hp, e.maxHp, e.kind === 'boss' ? PALETTE.boss : PALETTE.terra);
  }

  private drawAimPreview(ctx: CanvasRenderingContext2D): void {
    const p = this.sim.player;
    const dx = this.dragStart.x - this.dragNow.x;
    const dy = this.dragStart.y - this.dragNow.y;
    const dragLen = Math.hypot(dx, dy);

    // Cancel halo inside puck when drag < MIN_DRAG_PX
    if (dragLen < MIN_DRAG_PX) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 12, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(217, 93, 57, 0.7)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.restore();
      drawFloatingPill(ctx, p.x, p.y - p.r - 18, 'CANCEL', PALETTE.terra, PALETTE.white, 8.5);
      return;
    }

    const preview = this.sim.previewShot(dx, dy);

    // GHOST_TWIN mirror path
    if (preview.mirrorPoints && preview.mirrorPoints.length > 1) {
      ctx.save();
      ctx.strokeStyle = 'rgba(54, 104, 153, 0.42)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      preview.mirrorPoints.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      ctx.restore();
    }

    // Rest ring halos (MAGNETIC_REST / REPULSOR_HALO)
    for (const rr of preview.restRings) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(rr.x, rr.y, rr.r, 0, Math.PI * 2);
      ctx.strokeStyle = rr.kind === 'magnet' ? 'rgba(217, 155, 38, 0.35)' : 'rgba(217, 93, 57, 0.35)';
      ctx.fillStyle = rr.kind === 'magnet' ? 'rgba(217, 155, 38, 0.06)' : 'rgba(217, 93, 57, 0.06)';
      ctx.fill();
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 5]);
      ctx.stroke();
      ctx.restore();
    }

    // Main trajectory curve with WARP_WALLS break handling
    ctx.save();
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.4;
    ctx.lineCap = 'round';
    ctx.setLineDash([5, 5]);
    ctx.beginPath();
    preview.points.forEach((pt, i) => {
      if (i === 0 || pt.warpResume) ctx.moveTo(pt.x, pt.y);
      else if (!pt.warpBreak) ctx.lineTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();
    ctx.restore();

    // Bounce markers
    for (const bp of preview.bouncePoints) {
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = bp.kind === 'warp' ? PALETTE.plum : bp.kind === 'bumper' ? PALETTE.gold : PALETTE.white;
      ctx.fill();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // BUMPER_WAKE ghost bumper preview
    if (preview.ghostBumper) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(preview.ghostBumper.x, preview.ghostBumper.y, preview.ghostBumper.r, 0, Math.PI * 2);
      ctx.strokeStyle = PALETTE.ochre;
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.restore();
    }

    // BANK_PULSE charge markers
    for (const bm of preview.bankPulseMarks) {
      ctx.beginPath();
      ctx.arc(bm.x, bm.y, 8 + bm.charge * 3, 0, Math.PI * 2);
      ctx.strokeStyle = 'rgba(217, 93, 57, 0.55)';
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // Predicted enemy hit highlight & color-coded knockback vector
    if (preview.hitTarget && preview.knockback) {
      const ht = preview.hitTarget;
      const kb = preview.knockback;
      ctx.beginPath();
      ctx.arc(ht.x, ht.y, ht.r + 5, 0, Math.PI * 2);
      ctx.strokeStyle = PALETTE.terra;
      ctx.lineWidth = 2;
      ctx.stroke();

      const kbColor =
        kb.outcome === 'void'
          ? PALETTE.sage
          : kb.outcome === 'domino'
            ? PALETTE.ochre
            : kb.outcome === 'slam'
              ? PALETTE.terra
              : PALETTE.inkSoft;
      drawArrow(ctx, kb.x, kb.y, kb.x + kb.dx * kb.len, kb.y + kb.dy * kb.len, kbColor, 2.8, 9);
      if (kb.outcome !== 'open') {
        drawFloatingPill(ctx, kb.x + kb.dx * (kb.len + 12), kb.y + kb.dy * (kb.len + 12), kb.outcome.toUpperCase(), kbColor, PALETTE.white, 8);
      }
    }

    // Rubber-band pullback handle + Power % pill
    const pct = Math.round(preview.power01 * 100);
    const pullCap = Math.min(dragLen, MAX_DRAG_PX);
    const hx = p.x - (dx / dragLen) * pullCap * 0.52;
    const hy = p.y - (dy / dragLen) * pullCap * 0.52;
    ctx.save();
    ctx.strokeStyle = 'rgba(30, 36, 43, 0.32)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(p.x, p.y);
    ctx.lineTo(hx, hy);
    ctx.stroke();
    ctx.restore();
    drawShadowCircle(ctx, hx, hy, 5, PALETTE.sage, PALETTE.ink, 1.5, 1);

    ctx.save();
    ctx.font = `800 10px ${FONT_MONO}`;
    drawFloatingPill(ctx, p.x, p.y - p.r - 18, `${pct}%`, pct >= 60 ? PALETTE.terra : PALETTE.ink, PALETTE.white, 9);
    ctx.restore();
  }
}

export function createVectorGame(): GamePrototype {
  return new VectorGame();
}

export { VectorGame };
