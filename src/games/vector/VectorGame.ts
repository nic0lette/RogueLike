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
  OVERTIME_ESCALATE_TURN,
  TOTAL_STAGES,
  VectorSim,
  type ShotPreview,
  type VectorEnemy,
  type VectorEvent,
} from './engine';
import { VECTOR_ROUTE_MAP, VECTOR_UPGRADES, VECTOR_UPGRADE_MAP } from './upgrades';

const CANCEL_ANCHOR_R = 24;
const CANCEL_ZONE = { x: ARENA.cx, y: ARENA.y + 22, w: 108, h: 32 } as const;

export const VECTOR_META: GameMetadata = {
  id: 'vector',
  name: 'VECTOR',
  kicker: 'Slingshot Billiards',
  tagline: 'Pull back anywhere to bank, domino-slam, and pocket foes.',
  controlSummary: 'Drag back anywhere to aim & launch. Slide back to ✕, drag to CANCEL, or tap with a 2nd finger to cancel. Hold during a shot for 2× speed.',
  verbPill: 'SLING',
  accent: 'sage',
  icon: 'game_vector',
  upgradeCount: VECTOR_UPGRADES.length,
  totalStages: TOTAL_STAGES,
  legend: [
    { shape: 'player', color: PALETTE.sage, label: 'Striker', desc: 'Fast hits (470+ px/s) & banks deal 2 dmg; Overdrive (880+ px/s) deals 3 dmg.' },
    { shape: 'pocket', color: PALETTE.voidWell, label: 'Void Pocket', desc: 'Instant KO on non-bosses; defuses Fuse Bombs; bosses take 3 dmg + crack 1 shield.' },
    { shape: 'circle', color: PALETTE.terra, label: 'Stepper', desc: 'Advances toward you each turn. Minis appear in warm coral.' },
    { shape: 'square', color: PALETTE.stone, label: 'Block', desc: 'Armored front shield (Stage 3+) — bank to flank for bonus dmg.' },
    { shape: 'triangle', color: PALETTE.cobalt, label: 'Charger', desc: '1-bounce ricochet dash; friendly fire (2 dmg) on crash.' },
    { shape: 'diamond', color: PALETTE.plum, label: 'Sniper', desc: 'Hit anywhere to disrupt its lock-on beam & deflect it.' },
    { shape: 'octagon', color: PALETTE.ochre, label: 'Splitter', desc: 'Splits into 2 mini-steppers unless void-KO’d.' },
    { shape: 'star', color: PALETTE.clay, label: 'Bomber', desc: 'Tosses countdown Fuse Bombs onto the board.' },
    { shape: 'hexagon', color: PALETTE.boss, label: 'Hex Core', desc: 'Rules The Hex Vault: Charge Relays, Scorched Rails, Fuse Bombs & Pillar Crash.' },
    { shape: 'circle', color: PALETTE.terraDark, label: 'Fuse Bomb', desc: 'Pocket to defuse, or bank into foes for 4 dmg (+2 splash).' },
    { shape: 'diamond', color: PALETTE.gold, label: 'Charge Relay', desc: 'Charges 1 turn, then deals 1 dmg per relay left (break all for 4 dmg + Boss stun).' },
    { shape: 'circle', color: PALETTE.rail, label: 'Bumper', desc: 'Pop-bumper that kicks your speed higher; slams hurt knocked foes.' },
    { shape: 'ring', color: PALETTE.sage, label: 'Chime Peg', desc: 'Pass-through bell that surges your speed & power.' },
    { shape: 'crystal', color: PALETTE.gold, label: 'Pop-Gem', desc: 'Bursts in a 74px shockwave & cracks nearby boss shields.' },
    { shape: 'bar', color: PALETTE.sageLight, label: 'Boost Lane', desc: 'Accelerates pucks and foes along arrows.' },
    { shape: 'tile', color: PALETTE.cobalt, label: 'Guard Pedestal', desc: 'Grants +1 temporary Guard ring (stacks to 2).' },
  ],
};

interface TrailPt {
  x: number;
  y: number;
}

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

  // Pointer drag, input buffering & 2× speed state
  private dragging = false;
  private pointerId: number | null = null;
  private dragStart = { x: 0, y: 0 };
  private dragNow = { x: 0, y: 0 };
  private fastForward = false;
  private ffPointerId: number | null = null;
  private bufferedDrag: { pointerId: number; pos: { x: number; y: number } } | null = null;

  // Motion trails & UI juice state
  private trails = new Map<string, TrailPt[]>();
  private lastModSoundMs = 0;
  private comboPulse = 0;
  private lastComboSeen = 0;
  private stageBannerText = '';
  private stageBannerTimer = 0;

  private onPointerDownBound = (e: PointerEvent) => this.handlePointerDown(e);
  private onPointerMoveBound = (e: PointerEvent) => this.handlePointerMove(e);
  private onPointerUpBound = (e: PointerEvent) => this.handlePointerUp(e);
  private onPointerCancelBound = (e: PointerEvent) => this.handlePointerCancel(e);
  private onContextMenuBound = (e: MouseEvent) => this.handleContextMenu(e);
  private onKeyDownBound = (e: KeyboardEvent) => this.handleKeyDown(e);

  private lastHudKey = '';
  private simAccum = 0;
  private cachedPreviewKey = '';
  private cachedPreview: ShotPreview | null = null;
  private stageClearDelay = 0;
  private applyingUpgrade = false;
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
        // Fix Encore Stage 25 softlock: when all 24 mods are owned, openRouteOffer() is called
        // directly (not from applyUpgrade), so schedule stageClearDelay to flush it!
        if (!this.applyingUpgrade) {
          this.stageClearDelay = 0.55;
        }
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
    canvas.addEventListener('contextmenu', this.onContextMenuBound);
    window.addEventListener('pointermove', this.onPointerMoveBound);
    window.addEventListener('pointerup', this.onPointerUpBound);
    window.addEventListener('pointercancel', this.onPointerCancelBound);
    window.addEventListener('keydown', this.onKeyDownBound);

    this.lastTs = performance.now();
    this.announceStageStart(true);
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
      c.removeEventListener('contextmenu', this.onContextMenuBound);
      window.removeEventListener('pointermove', this.onPointerMoveBound);
      window.removeEventListener('pointerup', this.onPointerUpBound);
      window.removeEventListener('pointercancel', this.onPointerCancelBound);
      window.removeEventListener('keydown', this.onKeyDownBound);
      this.canvasCtrl.destroy();
      this.canvasCtrl = null;
    }
    this.callbacks = null;
    this.dragging = false;
    this.pointerId = null;
    this.fastForward = false;
    this.ffPointerId = null;
    this.bufferedDrag = null;
    this.simAccum = 0;
    this.cachedPreviewKey = '';
    this.cachedPreview = null;
    this.mounted = false;
  }

  startNewRun(seedCode?: string, cozy?: boolean): void {
    this.particles.clear();
    this.trails.clear();
    this.hitstop.reset();
    this.dragging = false;
    this.pointerId = null;
    this.fastForward = false;
    this.ffPointerId = null;
    this.bufferedDrag = null;
    this.simAccum = 0;
    this.cachedPreviewKey = '';
    this.cachedPreview = null;
    this.stageClearDelay = 0;
    this.pendingUpgradeOffer = null;
    this.pendingRouteOffer = null;
    this.lastComboSeen = 0;
    this.comboPulse = 0;
    this.paused = false;
    this.sim.startNewRun(seedCode, cozy ?? this.sim.cozy);
    this.announceStageStart(true);
    this.pushHud(true);
  }

  continueEncore(): void {
    this.paused = false;
    this.sim.continueEncore();
    this.flushPendingOffers();
    this.pushHud(true);
  }

  applyUpgrade(id: string): void {
    this.applyingUpgrade = true;
    try {
      this.sim.applyUpgrade(id);
    } finally {
      this.applyingUpgrade = false;
    }
    this.flushPendingOffers();
    this.pushHud(true);
  }

  chooseRoute(routeId: string): void {
    this.sim.chooseRoute(routeId);
    this.particles.clear();
    this.trails.clear();
    this.simAccum = 0;
    this.cachedPreviewKey = '';
    this.cachedPreview = null;
    this.announceStageStart(false);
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
      this.fastForward = false;
      this.ffPointerId = null;
      this.bufferedDrag = null;
      this.simAccum = 0;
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
      stageTurn: this.sim.stageTurn,
      roomArchetype: this.sim.roomArchetype,
      starterModId: this.sim.starterModId,
      maxShotSeconds: Number(this.sim.maxShotSeconds.toFixed(3)),
    };
  }

  private announceStageStart(isNewRun: boolean): void {
    if (isNewRun && this.sim.starterModId) {
      const def = VECTOR_UPGRADE_MAP[this.sim.starterModId];
      if (def) {
        this.callbacks?.onToast?.(`Starter mod: ${def.name}`);
        this.stageBannerText = `STAGE 1 • ${def.name.toUpperCase()}`;
        this.stageBannerTimer = 1.65;
        return;
      }
    }
    if (this.sim.isBossStage()) {
      this.stageBannerText = `STAGE ${this.sim.stage} • THE HEX VAULT`;
      this.stageBannerTimer = 1.65;
    } else {
      const route = VECTOR_ROUTE_MAP[this.sim.roomArchetype];
      const title = route ? route.title.toUpperCase() : 'CLASSIC TABLE';
      this.stageBannerText = `STAGE ${this.sim.stage} • ${title}`;
      this.stageBannerTimer = 1.35;
    }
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
    const route = VECTOR_ROUTE_MAP[this.sim.roomArchetype];
    const arenaLabel = this.sim.isBossStage() ? 'Boss Arena' : route?.title ?? 'Classic Table';
    const statusText =
      this.sim.phase === 'aim'
        ? `${arenaLabel} — drag back to sling`
        : this.sim.phase === 'enemy_turn'
          ? 'Enemies moving…'
          : this.sim.phase === 'shot' || this.sim.phase === 'boomerang' || this.sim.phase === 'rest_settle'
            ? this.fastForward
              ? 'Resolving shot (2×)…'
              : 'Resolving shot — hold for 2×'
            : this.sim.phase === 'offer_upgrade'
              ? 'Draft a mod'
              : this.sim.phase === 'offer_route'
                ? 'Choose next arena'
                : this.sim.won
                  ? 'Victory!'
                  : 'Run ended';

    const metricLabel =
      this.sim.stats.bestChain >= 2
        ? `T${this.sim.turns} • ×${this.sim.stats.bestChain}`
        : `T${this.sim.turns}`;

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
      this.sim.stageTurn,
      this.sim.stats.bestChain,
      this.sim.phase,
      this.sim.upgrades.length,
      this.fastForward ? 1 : 0,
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
      metricLabel,
      statusText,
      activeMods: this.sim.getActiveUpgradeDefs(),
      hint:
        this.sim.stage === 1 && this.sim.turns === 0 && this.sim.phase === 'aim'
          ? 'Drag back anywhere to launch'
          : undefined,
    });
  }

  private isInCancelZone(p: { x: number; y: number }): boolean {
    return (
      Math.abs(p.x - CANCEL_ZONE.x) <= CANCEL_ZONE.w * 0.5 &&
      Math.abs(p.y - CANCEL_ZONE.y) <= CANCEL_ZONE.h * 0.5
    );
  }

  private cancelActiveDrag(): void {
    if (!this.dragging) return;
    this.dragging = false;
    this.pointerId = null;
    this.cachedPreviewKey = '';
    this.cachedPreview = null;
    sound.tap();
  }

  private handleContextMenu(e: MouseEvent): void {
    if (this.dragging) {
      e.preventDefault();
      this.cancelActiveDrag();
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (e.key === 'Escape' && this.dragging) {
      this.cancelActiveDrag();
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    if (!this.canvasCtrl || this.paused) return;
    if (e.button === 2 && this.dragging) {
      this.cancelActiveDrag();
      return;
    }
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    // 2nd-finger tap while dragging cancels the shot cleanly (handy when thumb starts near bottom edge)
    if (this.dragging && e.pointerId !== this.pointerId) {
      this.cancelActiveDrag();
      return;
    }
    sound.unlock();
    const p = this.canvasCtrl.toWorld(e.clientX, e.clientY);

    if (this.sim.phase === 'aim') {
      this.dragging = true;
      this.pointerId = e.pointerId;
      this.dragStart = p;
      this.dragNow = p;
      return;
    }

    if (this.sim.phase === 'shot' || this.sim.phase === 'boomerang' || this.sim.phase === 'rest_settle') {
      this.fastForward = true;
      this.ffPointerId = e.pointerId;
      this.pushHud();
      return;
    }

    // Input buffering during the final 0.20s of enemy_turn
    if (this.sim.phase === 'enemy_turn' && this.sim.enemyTurnDuration - this.sim.enemyTurnTimer <= 0.2) {
      this.bufferedDrag = { pointerId: e.pointerId, pos: p };
    }
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.canvasCtrl) return;
    if (this.dragging && e.pointerId === this.pointerId) {
      this.dragNow = this.canvasCtrl.toWorld(e.clientX, e.clientY);
    } else if (this.bufferedDrag && e.pointerId === this.bufferedDrag.pointerId) {
      this.bufferedDrag.pos = this.canvasCtrl.toWorld(e.clientX, e.clientY);
    }
  }

  private handlePointerCancel(e: PointerEvent): void {
    if (this.ffPointerId !== null && e.pointerId === this.ffPointerId) {
      this.fastForward = false;
      this.ffPointerId = null;
      this.pushHud();
    }
    if (this.bufferedDrag && e.pointerId === this.bufferedDrag.pointerId) {
      this.bufferedDrag = null;
    }
    if (this.dragging && e.pointerId === this.pointerId) {
      this.cancelActiveDrag();
    }
  }

  private handlePointerUp(e: PointerEvent): void {
    if (this.ffPointerId !== null && e.pointerId === this.ffPointerId) {
      this.fastForward = false;
      this.ffPointerId = null;
      this.pushHud();
    }
    if (this.bufferedDrag && e.pointerId === this.bufferedDrag.pointerId) {
      this.bufferedDrag = null;
    }
    if (!this.dragging || e.pointerId !== this.pointerId) return;
    this.dragging = false;
    this.pointerId = null;
    this.cachedPreviewKey = '';
    this.cachedPreview = null;

    if (this.paused || this.sim.phase !== 'aim') return;
    const dx = this.dragStart.x - this.dragNow.x;
    const dy = this.dragStart.y - this.dragNow.y;
    const d = Math.hypot(dx, dy);
    if (d < CANCEL_ANCHOR_R || this.isInCancelZone(this.dragNow)) {
      sound.tap();
      return;
    }
    const power01 = clamp(d / MAX_DRAG_PX, 0.12, 1);
    if (this.sim.launchShot(dx, dy, power01)) {
      this.trails.clear();
      this.lastComboSeen = 0;
      sound.dash();
      this.pushHud();
    }
  }

  private playModSound(): void {
    const now = performance.now();
    if (now - this.lastModSoundMs >= 75) {
      this.lastModSoundMs = now;
      sound.modTrigger();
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
          this.playModSound();
          this.particles.ring(ev.x, ev.y, 6, 28, PALETTE.plum, 0.28, 2.8);
        } else {
          sound.bounce(Math.min(7, this.sim.player.wallBounces));
          this.particles.burst(ev.x, ev.y, PALETTE.rail, 5, 85, 2.4, 0.24);
        }
        break;
      case 'bumper_hit':
        sound.bounce(ev.pinball ? 6 : !ev.pillar && !ev.shield ? 4 : 2);
        this.particles.ring(
          ev.x,
          ev.y,
          10,
          ev.pinball ? 54 : !ev.pillar && !ev.shield ? 40 : 32,
          ev.pinball ? PALETTE.gold : PALETTE.terra,
          0.28,
          ev.pinball || (!ev.pillar && !ev.shield) ? 3.2 : 2.6
        );
        if (ev.pinball) this.hitstop.trigger(18);
        this.shake.trigger(ev.pinball ? 2.8 : !ev.pillar && !ev.shield ? 2.1 : 1.5);
        break;
      case 'enemy_hit':
        sound.impact((ev.overdrive ? 1.75 : ev.powerHit ? 1.45 : 0.9) + Math.min(0.45, ev.combo * 0.05));
        this.hitstop.trigger(ev.overdrive ? 44 : ev.powerHit ? 34 : 18);
        this.shake.trigger(ev.overdrive ? 3.8 : ev.powerHit ? 2.8 : 1.6);
        this.particles.burst(
          ev.x,
          ev.y,
          ev.overdrive || ev.powerHit ? PALETTE.gold : PALETTE.terra,
          ev.overdrive ? 14 : ev.powerHit ? 10 : 6,
          ev.overdrive ? 165 : 130,
          ev.overdrive ? 3.4 : 3,
          0.36
        );
        if (ev.overdrive) {
          this.particles.ring(ev.x, ev.y, 10, 44, PALETTE.gold, 0.3, 3.2);
          this.floatLabel(ev.x, ev.y - 22, `OVERDRIVE -${ev.dmg}!`, PALETTE.white, 11.5, 0.74, PALETTE.terra);
        } else if (ev.bankShot) {
          this.floatLabel(ev.x, ev.y - 20, `BANK -${ev.dmg}!`, PALETTE.white, 11, 0.68, PALETTE.gold);
        } else if (ev.powerHit) {
          this.floatLabel(ev.x, ev.y - 18, `-${ev.dmg}!`, PALETTE.terra, 13, 0.62);
        } else {
          this.floatLabel(ev.x, ev.y - 16, `-${ev.dmg}`, PALETTE.ink, 11, 0.52);
        }
        break;
      case 'enemy_ko':
        sound.pop(ev.combo);
        this.hitstop.trigger(ev.isVoid ? 48 : 34);
        this.shake.trigger(ev.isVoid ? 3.5 : 2.6);
        this.particles.ring(ev.x, ev.y, 8, ev.isVoid ? 44 : 34, ev.isVoid ? PALETTE.sage : PALETTE.terra, 0.38, 3);
        this.particles.burst(ev.x, ev.y, ev.isVoid ? PALETTE.sage : PALETTE.ochre, 12, 165, 3.6, 0.44);
        if (ev.isVoid) {
          const text = ev.kind === 'splitter' ? 'CLEAN VOID!' : 'VOID!';
          this.floatLabel(ev.x, ev.y - 18, text, PALETTE.white, 11, 0.74, PALETTE.sage);
        } else if (ev.combo >= 3) {
          this.floatLabel(ev.x, ev.y - 20, `${ev.combo}×`, PALETTE.ink, 12, 0.68, PALETTE.gold);
        }
        break;
      case 'domino_hit':
        sound.chain(ev.fused ? 5 : 2);
        this.hitstop.trigger(ev.fused ? 36 : 20);
        this.shake.trigger(ev.fused ? 3.4 : 2.0);
        this.particles.burst(ev.x, ev.y, PALETTE.ochre, 8, 130, 3, 0.34);
        if (!ev.fused) {
          this.floatLabel(ev.x, ev.y - 16, 'DOMINO!', PALETTE.white, 10, 0.6, PALETTE.ochre);
        }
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
      case 'shield_crack':
        sound.shatter();
        this.hitstop.trigger(36);
        this.shake.trigger(3.4);
        this.particles.confetti(ev.x, ev.y, [PALETTE.gold, PALETTE.white, PALETTE.boss], 16);
        this.floatLabel(ev.x, ev.y - 18, 'CRACK!', PALETTE.white, 11, 0.72, PALETTE.gold);
        break;
      case 'friendly_fire':
        sound.chain(4);
        this.floatLabel(ev.x, ev.y - 20, 'FRIENDLY FIRE!', PALETTE.white, 9.5, 0.72, PALETTE.plum);
        break;
      case 'shockwave':
        this.particles.ring(ev.x, ev.y, 10, ev.r, ev.color, 0.42, 3.2);
        if (ev.label) {
          this.floatLabel(ev.x, ev.y - 18, ev.label, PALETTE.white, 10, 0.62, ev.color);
        }
        break;
      case 'beam':
        if (!ev.isEnemy) this.playModSound();
        else sound.impact(1.2);
        this.particles.beam(ev.x1, ev.y1, ev.x2, ev.y2, ev.color, ev.width, 0.25);
        break;
      case 'tether':
        this.playModSound();
        this.particles.beam(ev.x1, ev.y1, ev.x2, ev.y2, ev.color, 4.5, 0.28);
        break;
      case 'mod_trigger':
        this.playModSound();
        if (ev.modId === 'SPIKE_WALLS') this.hitstop.trigger(22);
        this.floatLabel(ev.x, ev.y - 20, ev.label, PALETTE.ink, 9.5, 0.62);
        break;
      case 'player_hurt':
        if (ev.guardBlocked) {
          sound.bounce(6);
        } else {
          sound.hurt();
        }
        this.shake.trigger(ev.guardBlocked ? 2.8 : 4.6);
        this.particles.ring(ev.x, ev.y, 10, 46, ev.guardBlocked ? PALETTE.cobalt : PALETTE.terra, 0.4, 3.4);
        if (ev.guardBlocked) {
          this.floatLabel(ev.x, ev.y - 22, 'GUARD!', PALETTE.white, 10, 0.7, PALETTE.cobalt);
        } else if (ev.cozySaved) {
          this.floatLabel(ev.x, ev.y - 22, 'COZY', PALETTE.white, 10, 0.7, PALETTE.sage);
        }
        break;
      case 'guard_gain':
        sound.chain(5);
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
      case 'bomb_hit':
        sound.bounce(4);
        this.particles.burst(ev.x, ev.y, PALETTE.gold, 6, 110, 2.8, 0.28);
        break;
      case 'bomb_defuse':
        sound.pop(4);
        this.particles.confetti(ev.x, ev.y, [PALETTE.sage, PALETTE.sageLight, PALETTE.white], 14);
        this.floatLabel(ev.x, ev.y - 18, 'DEFUSED!', PALETTE.white, 10.5, 0.72, PALETTE.sage);
        break;
      case 'bomb_explode':
        sound.shatter();
        this.hitstop.trigger(36);
        this.shake.trigger(3.8);
        this.particles.confetti(
          ev.x,
          ev.y,
          ev.hitPlayer ? [PALETTE.boss, PALETTE.terra, PALETTE.gold] : [PALETTE.gold, PALETTE.terra, PALETTE.ochre],
          18
        );
        break;
      case 'relay_break':
        sound.chain(Math.max(1, 6 - ev.remaining));
        this.hitstop.trigger(24);
        this.particles.burst(ev.x, ev.y, PALETTE.gold, 12, 155, 3.2, 0.36);
        this.floatLabel(ev.x, ev.y - 18, 'RELAY!', PALETTE.ink, 10.5, 0.68, PALETTE.gold);
        break;
      case 'overload_broken':
        sound.shatter();
        this.hitstop.trigger(48);
        this.shake.trigger(4.2);
        this.particles.confetti(ev.x, ev.y, [PALETTE.gold, PALETTE.sage, PALETTE.white], 24);
        break;
      case 'scorch_burn':
        sound.impact(1.3);
        this.particles.burst(ev.x, ev.y, PALETTE.boss, 10, 140, 3.2, 0.34);
        this.floatLabel(ev.x, ev.y - 18, 'SCORCH!', PALETTE.white, 10, 0.68, PALETTE.boss);
        break;
      case 'armor_block':
        sound.bounce(1);
        this.particles.burst(ev.x, ev.y, PALETTE.stone, 7, 105, 2.6, 0.24);
        this.floatLabel(ev.x, ev.y - 16, 'ARMOR!', PALETTE.white, 9.5, 0.58, PALETTE.stone);
        break;
      case 'flank_hit':
        sound.chain(5);
        this.floatLabel(ev.x, ev.y - 22, 'FLANK +1!', PALETTE.ink, 10, 0.68, PALETTE.gold);
        break;
      case 'sniper_disrupt':
        sound.tap();
        this.floatLabel(ev.x, ev.y - 20, 'DISRUPTED!', PALETTE.white, 9.5, 0.66, PALETTE.sage);
        break;
    }
  }

  private floatLabel(x: number, y: number, text: string, color: string, size = 13, maxLife = 0.68, bg?: string): void {
    this.particles.label(x, y, text, color as typeof PALETTE.ink, size, maxLife, bg);
  }

  private pushTrail(key: string, x: number, y: number, maxLen = 10): void {
    let arr = this.trails.get(key);
    if (!arr) {
      arr = [];
      this.trails.set(key, arr);
    }
    const last = arr[arr.length - 1];
    if (!last || Math.hypot(x - last.x, y - last.y) >= 3.5) {
      arr.push({ x, y });
      if (arr.length > maxLen) arr.shift();
    }
  }

  private updateTrails(): void {
    const activeShot = this.sim.phase === 'shot' || this.sim.phase === 'boomerang' || this.sim.phase === 'rest_settle';
    if (!activeShot) {
      this.trails.clear();
      return;
    }
    const aliveKeys = new Set<string>();
    const p = this.sim.player;
    if (Math.hypot(p.vx, p.vy) >= 40 || this.sim.phase === 'boomerang') {
      aliveKeys.add('p');
      this.pushTrail('p', p.x, p.y, 11);
    }
    for (const o of this.sim.orbs) {
      const k = `o:${o.id}`;
      aliveKeys.add(k);
      this.pushTrail(k, o.x, o.y, 8);
    }
    for (const e of this.sim.enemies) {
      if (e.alive && Math.hypot(e.vx, e.vy) >= 50) {
        const k = `e:${e.id}`;
        aliveKeys.add(k);
        this.pushTrail(k, e.x, e.y, 7);
      }
    }
    for (const b of this.sim.bombs) {
      if (b.alive && Math.hypot(b.vx, b.vy) >= 50) {
        const k = `b:${b.id}`;
        aliveKeys.add(k);
        this.pushTrail(k, b.x, b.y, 8);
      }
    }
    for (const k of this.trails.keys()) {
      if (!aliveKeys.has(k)) {
        const arr = this.trails.get(k);
        if (arr && arr.length > 1) arr.shift();
        else this.trails.delete(k);
      }
    }
  }

  private drawTrails(ctx: CanvasRenderingContext2D): void {
    for (const [k, pts] of this.trails) {
      if (pts.length < 2) continue;
      const isPlayer = k === 'p';
      const isOrb = k.startsWith('o:');
      const isBomb = k.startsWith('b:');
      const color = isPlayer ? PALETTE.sageLight : isOrb ? PALETTE.cobalt : isBomb ? PALETTE.gold : PALETTE.terra;
      const baseW = isPlayer ? 12 : isOrb ? 6.5 : isBomb ? 9 : 10;
      ctx.save();
      ctx.lineCap = 'round';
      for (let i = 1; i < pts.length; i++) {
        const a = i / pts.length;
        ctx.globalAlpha = a * 0.34;
        ctx.strokeStyle = color;
        ctx.lineWidth = Math.max(1.5, baseW * a);
        ctx.beginPath();
        ctx.moveTo(pts[i - 1].x, pts[i - 1].y);
        ctx.lineTo(pts[i].x, pts[i].y);
        ctx.stroke();
      }
      ctx.restore();
    }
  }

  private loop(ts: number): void {
    if (!this.mounted) return;
    const rawDt = Math.min(0.05, Math.max(0.001, (ts - this.lastTs) / 1000));
    this.lastTs = ts;

    if (!this.paused) {
      this.shake.update(rawDt);
      this.particles.update(rawDt);
      if (this.stageBannerTimer > 0) this.stageBannerTimer = Math.max(0, this.stageBannerTimer - rawDt);
      if (this.comboPulse > 0) this.comboPulse = Math.max(0, this.comboPulse - rawDt * 4.2);

      if (this.stageClearDelay > 0) {
        this.stageClearDelay = Math.max(0, this.stageClearDelay - rawDt);
        if (this.stageClearDelay === 0) {
          this.flushPendingOffers();
        }
      } else if (!this.hitstop.consume(rawDt)) {
        const FIXED_DT = 1 / 60;
        const wasActiveShot =
          this.sim.phase === 'shot' || this.sim.phase === 'boomerang' || this.sim.phase === 'rest_settle';
        this.simAccum = Math.min(this.simAccum + rawDt * (this.fastForward && wasActiveShot ? 2 : 1), FIXED_DT * 10);
        while (this.simAccum >= FIXED_DT) {
          this.simAccum -= FIXED_DT;
          const freezeOrbits = this.sim.phase === 'aim' && this.dragging;
          this.sim.step(FIXED_DT, freezeOrbits);
          if (this.stageClearDelay > 0) {
            this.simAccum = 0;
            break;
          }
          if (this.hitstop.consume(0)) {
            this.simAccum = Math.min(this.simAccum, FIXED_DT);
            break;
          }
          const stillActiveShot =
            this.sim.phase === 'shot' || this.sim.phase === 'boomerang' || this.sim.phase === 'rest_settle';
          if (wasActiveShot && !stillActiveShot) {
            this.fastForward = false;
            break;
          }
        }
        if (this.sim.phase !== 'shot' && this.sim.phase !== 'boomerang' && this.sim.phase !== 'rest_settle') {
          this.fastForward = false;
        }
      }

      if (this.sim.turnChain > this.lastComboSeen) {
        this.lastComboSeen = this.sim.turnChain;
        if (this.sim.turnChain >= 2) this.comboPulse = 1;
      }

      // Consume buffered drag seamlessly when enemy turn finishes
      if (this.bufferedDrag && this.sim.phase === 'aim') {
        this.dragging = true;
        this.pointerId = this.bufferedDrag.pointerId;
        this.dragStart = this.bufferedDrag.pos;
        this.dragNow = this.bufferedDrag.pos;
        this.bufferedDrag = null;
      }

      this.updateTrails();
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
    ctx.fillStyle = PALETTE.paper;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    ctx.translate(this.shake.x, this.shake.y);

    // Unified Tactile Ceramic Ink tabletop arena
    drawArenaSurface(ctx, ARENA.x, ARENA.y, ARENA.w, ARENA.h, ARENA.r);

    ctx.save();
    roundedRectPath(ctx, ARENA.x, ARENA.y, ARENA.w, ARENA.h, ARENA.r);
    ctx.clip();

    // Drafting grid dots & unique board tabletop markings
    ctx.fillStyle = 'rgba(30, 36, 43, 0.08)';
    for (let gx = ARENA.x + 27; gx < ARENA.right - 10; gx += 30) {
      for (let gy = ARENA.y + 26; gy < ARENA.bottom - 10; gy += 30) {
        ctx.beginPath();
        ctx.arc(gx, gy, 1.15, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    this.drawBoardMarkings(ctx);

    // Spike Wall edge teeth
    if (this.sim.has('SPIKE_WALLS')) {
      ctx.fillStyle = 'rgba(217, 93, 57, 0.58)';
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

    // Scorched Rails (active hot walls: 1 burn to player if fast, +2 burn to enemies!)
    if (this.sim.scorchedWalls.length > 0) {
      const spulse = 0.5 + 0.5 * Math.sin(this.sim.time * 9);
      ctx.save();
      for (const side of this.sim.scorchedWalls) {
        const glowAlpha = 0.35 + spulse * 0.25;
        ctx.fillStyle = `rgba(122, 36, 24, ${glowAlpha})`;
        if (side === 'top') {
          ctx.fillRect(ARENA.x + 24, ARENA.y, ARENA.w - 48, 12);
          ctx.fillStyle = PALETTE.boss;
          for (let x = ARENA.x + 30; x < ARENA.right - 28; x += 16) {
            ctx.beginPath();
            ctx.moveTo(x - 6, ARENA.y);
            ctx.lineTo(x + 6, ARENA.y);
            ctx.lineTo(x, ARENA.y + 9 + spulse * 2);
            ctx.closePath();
            ctx.fill();
          }
          ctx.fillStyle = PALETTE.gold;
          ctx.fillRect(ARENA.x + 24, ARENA.y, ARENA.w - 48, 3);
        } else if (side === 'bottom') {
          ctx.fillRect(ARENA.x + 24, ARENA.bottom - 12, ARENA.w - 48, 12);
          ctx.fillStyle = PALETTE.boss;
          for (let x = ARENA.x + 30; x < ARENA.right - 28; x += 16) {
            ctx.beginPath();
            ctx.moveTo(x - 6, ARENA.bottom);
            ctx.lineTo(x + 6, ARENA.bottom);
            ctx.lineTo(x, ARENA.bottom - 9 - spulse * 2);
            ctx.closePath();
            ctx.fill();
          }
          ctx.fillStyle = PALETTE.gold;
          ctx.fillRect(ARENA.x + 24, ARENA.bottom - 3, ARENA.w - 48, 3);
        } else if (side === 'left') {
          ctx.fillRect(ARENA.x, ARENA.y + 24, 12, ARENA.h - 48);
          ctx.fillStyle = PALETTE.boss;
          for (let y = ARENA.y + 30; y < ARENA.bottom - 28; y += 16) {
            ctx.beginPath();
            ctx.moveTo(ARENA.x, y - 6);
            ctx.lineTo(ARENA.x, y + 6);
            ctx.lineTo(ARENA.x + 9 + spulse * 2, y);
            ctx.closePath();
            ctx.fill();
          }
          ctx.fillStyle = PALETTE.gold;
          ctx.fillRect(ARENA.x, ARENA.y + 24, 3, ARENA.h - 48);
        } else if (side === 'right') {
          ctx.fillRect(ARENA.right - 12, ARENA.y + 24, 12, ARENA.h - 48);
          ctx.fillStyle = PALETTE.boss;
          for (let y = ARENA.y + 30; y < ARENA.bottom - 28; y += 16) {
            ctx.beginPath();
            ctx.moveTo(ARENA.right, y - 6);
            ctx.lineTo(ARENA.right, y + 6);
            ctx.lineTo(ARENA.right - 9 - spulse * 2, y);
            ctx.closePath();
            ctx.fill();
          }
          ctx.fillStyle = PALETTE.gold;
          ctx.fillRect(ARENA.right - 3, ARENA.y + 24, 3, ARENA.h - 48);
        }
      }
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
      ctx.strokeStyle = `rgba(137, 91, 135, ${0.42 - pulse * 0.16})`;
      ctx.lineWidth = 1.6;
      ctx.setLineDash([5, 5]);
      ctx.lineDashOffset = -this.sim.time * 18;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(w.x, w.y, 14 + pulse * 6, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(137, 91, 135, 0.28)';
      ctx.fill();
      ctx.restore();
    }

    // Void Pockets (corner, mid-wall in six_pockets/boss pit, giant center pit in center_pit)
    for (const p of this.sim.pockets) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 7, 0, Math.PI * 2);
      ctx.fillStyle = p.isInterior ? 'rgba(217, 93, 57, 0.14)' : 'rgba(30, 36, 43, 0.12)';
      ctx.fill();
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.voidWell;
      ctx.fill();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = p.isInterior ? 2.6 : 2;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r * 0.62, 0, Math.PI * 2);
      ctx.fillStyle = '#15191E';
      ctx.fill();
      if (p.isInterior) {
        ctx.strokeStyle = 'rgba(217, 93, 57, 0.58)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 4]);
        ctx.stroke();
      }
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

    // Charge Relays (interruptible Overload prisms — 2 = charging, 1 = exploding this turn!)
    for (const rel of this.sim.relays) {
      if (!rel.alive) continue;
      const rp = 0.5 + 0.5 * Math.sin(rel.phase);
      ctx.save();
      ctx.translate(rel.x, rel.y);
      ctx.beginPath();
      ctx.arc(0, 0, rel.r + 5 + rp * (rel.armed ? 4 : 2.5), 0, Math.PI * 2);
      ctx.strokeStyle = rel.armed
        ? `rgba(122, 36, 24, ${0.45 + rp * 0.35})`
        : `rgba(217, 155, 38, ${0.42 + rp * 0.22})`;
      ctx.lineWidth = rel.armed ? 2.2 : 1.8;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
      drawDiamond(ctx, 0, 0, rel.r + 2, PALETTE.gold, PALETTE.ink, 2.2, 2.5);
      drawDiamond(
        ctx,
        0,
        0,
        rel.r * 0.62,
        rel.armed ? PALETTE.boss : PALETTE.white,
        rel.armed ? PALETTE.white : PALETTE.ochre,
        1.1,
        0
      );
      ctx.font = `900 10px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = rel.armed ? PALETTE.white : PALETTE.ink;
      ctx.fillText(rel.armed ? '1' : '2', 0, 0.5);
      ctx.restore();
    }

    // Fuse Bombs (billiard countdown bombs!)
    for (const b of this.sim.bombs) {
      if (!b.alive) continue;
      const bp = 0.5 + 0.5 * Math.sin(b.phase);
      const urgent = b.fuse <= 1;
      ctx.save();
      ctx.translate(b.x, b.y);
      if (urgent) {
        ctx.beginPath();
        ctx.arc(0, 0, b.r + 5 + bp * 5, 0, Math.PI * 2);
        ctx.strokeStyle = `rgba(217, 93, 57, ${0.55 + bp * 0.35})`;
        ctx.lineWidth = 2.4;
        ctx.stroke();
      }
      // Wick + spark
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -b.r + 1);
      ctx.quadraticCurveTo(5, -b.r - 5, 7, -b.r - 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(7, -b.r - 2, 2.6 + bp * 1.4, 0, Math.PI * 2);
      ctx.fillStyle = urgent ? PALETTE.terra : PALETTE.gold;
      ctx.fill();

      const bodyFill = b.hitFlash > 0.2 ? PALETTE.white : urgent ? PALETTE.terraDark : PALETTE.voidWell;
      drawShadowCircle(ctx, 0, 0, b.r, bodyFill, PALETTE.ink, 2.2, 2.5);
      ctx.font = `900 11px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = b.hitFlash > 0.2 ? PALETTE.ink : PALETTE.white;
      ctx.fillText(String(b.fuse), 0, 0.5);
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

    // Obstacles (Bumpers & Pillars, with TTL pips on temp BUMPER_WAKE bumpers)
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
        if (obs.temp && obs.ttl > 0 && obs.ttl <= 3) {
          const pipCount = Math.min(2, obs.ttl);
          for (let i = 0; i < pipCount; i++) {
            const px = obs.x + (pipCount === 1 ? 0 : i === 0 ? -3.5 : 3.5);
            ctx.beginPath();
            ctx.arc(px, obs.y, 2, 0, Math.PI * 2);
            ctx.fillStyle = PALETTE.ink;
            ctx.fill();
          }
        }
      }
    }

    // Enemy Intent Telegraphs (animated & beneath tokens)
    if (this.sim.phase === 'aim') {
      this.drawEnemyIntents(ctx);
    }

    // Aim Preview (true-physics & mod-aware!)
    if (this.dragging && this.sim.phase === 'aim') {
      this.drawAimPreview(ctx);
    }

    // Ceramic ink motion trails
    this.drawTrails(ctx);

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

    // Player Token + mid-shot mod cues
    const p = this.sim.player;
    const activeShot = this.sim.phase === 'shot' || this.sim.phase === 'boomerang' || this.sim.phase === 'rest_settle';
    if (this.sim.tempShields >= 2) {
      ctx.save();
      ctx.strokeStyle = 'rgba(54, 104, 153, 0.55)';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 10.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (activeShot && p.bounces >= 1) {
      ctx.save();
      ctx.strokeStyle = this.sim.has('PHASE_BANK') ? PALETTE.terra : PALETTE.gold;
      ctx.lineWidth = 2.2;
      ctx.setLineDash([5, 4]);
      ctx.lineDashOffset = -this.sim.time * 40;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.r + 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
    if (activeShot && p.bankPulseCharge > 0) {
      for (let i = 0; i < p.bankPulseCharge; i++) {
        const a = this.sim.time * 5 + (i * Math.PI * 2) / p.bankPulseCharge;
        const bx = p.x + Math.cos(a) * (p.r + 9);
        const by = p.y + Math.sin(a) * (p.r + 9);
        ctx.beginPath();
        ctx.arc(bx, by, 3.1, 0, Math.PI * 2);
        ctx.fillStyle = PALETTE.terra;
        ctx.fill();
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 1;
        ctx.stroke();
      }
    }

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

    // Live combo badge & 2× speed indicator during shots
    if (activeShot && this.sim.turnChain >= 2) {
      const sc = 1 + this.comboPulse * 0.22;
      ctx.save();
      ctx.translate(ARENA.right - 34, ARENA.y + 20);
      ctx.scale(sc, sc);
      drawFloatingPill(ctx, 0, 0, `×${this.sim.turnChain}`, PALETTE.ink, PALETTE.gold, 11);
      ctx.restore();
    }
    if (this.fastForward && activeShot) {
      drawFloatingPill(ctx, ARENA.x + 26, ARENA.y + 20, '2×', PALETTE.ink, PALETTE.white, 9.5);
    }

    // Overtime warning pill (Stage Turn >= 10)
    if (this.sim.stageTurn >= OVERTIME_ESCALATE_TURN && this.sim.livingEnemies().length > 0 && this.sim.phase === 'aim') {
      const left = this.sim.getOvertimeTurnsLeft();
      const label = left > 0 ? `OVERTIME IN ${left}` : 'OVERTIME!';
      drawFloatingPill(ctx, ARENA.cx, ARENA.y + 18, label, left > 0 ? PALETTE.ochre : PALETTE.terra, PALETTE.white, 9);
    }

    // Brief stage / starter-mod banner (below top hint space)
    if (this.stageBannerTimer > 0 && this.stageBannerText && !this.dragging) {
      ctx.save();
      ctx.globalAlpha = clamp(this.stageBannerTimer / 0.4, 0, 1);
      drawFloatingPill(ctx, ARENA.cx, ARENA.y + 42, this.stageBannerText, PALETTE.ink, PALETTE.white, 9.5);
      ctx.restore();
    }

    // Room 1 Turn 1 floating drag hint on canvas
    if (this.sim.stage === 1 && this.sim.turns === 0 && this.sim.phase === 'aim' && !this.dragging) {
      const bob = Math.sin(this.sim.time * 4) * 3;
      drawFloatingPill(ctx, ARENA.cx, p.y + 34 + bob, 'Drag back to sling ↓', PALETTE.ink, PALETTE.white, 9.5);
    }

    ctx.restore();
    ctx.restore();
  }

  private drawBoardMarkings(ctx: CanvasRenderingContext2D): void {
    const arch = this.sim.roomArchetype;
    const ox = ARENA.x;
    const oy = ARENA.y;
    const aw = ARENA.w;

    ctx.save();
    if (arch === 'center_pit') {
      const cy = ARENA.cy - 14;
      ctx.strokeStyle = 'rgba(217, 93, 57, 0.28)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([6, 6]);
      ctx.beginPath();
      ctx.arc(ARENA.cx, cy, 62, 0, Math.PI * 2);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(30, 36, 43, 0.08)';
      ctx.lineWidth = 1.2;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.arc(ARENA.cx, cy, 88, 0, Math.PI * 2);
      ctx.moveTo(ox + 26, cy);
      ctx.lineTo(ARENA.right - 26, cy);
      ctx.moveTo(ARENA.cx, oy + 46);
      ctx.lineTo(ARENA.cx, ARENA.bottom - 46);
      ctx.stroke();
    } else if (arch === 'speed_track') {
      ctx.strokeStyle = 'rgba(37, 122, 87, 0.22)';
      ctx.lineWidth = 2;
      ctx.setLineDash([10, 6]);
      roundedRectPath(ctx, ox + 34, oy + 46, aw - 68, ARENA.bottom - 144 - (oy + 46), 44);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(30, 36, 43, 0.07)';
      ctx.lineWidth = 1.2;
      roundedRectPath(ctx, ox + 64, oy + 76, aw - 128, ARENA.bottom - 174 - (oy + 76), 28);
      ctx.stroke();
    } else if (arch === 'pinball') {
      ctx.strokeStyle = 'rgba(217, 93, 57, 0.22)';
      ctx.lineWidth = 2;
      ctx.setLineDash([7, 5]);
      ctx.beginPath();
      ctx.moveTo(ox + 34, ARENA.bottom - 70);
      ctx.lineTo(ox + 34, oy + 165);
      ctx.arc(ARENA.cx, oy + 165, aw / 2 - 34, Math.PI, 0, false);
      ctx.lineTo(ARENA.right - 34, ARENA.bottom - 70);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(30, 36, 43, 0.08)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(ox + 44, ARENA.bottom - 108);
      ctx.lineTo(ARENA.cx - 48, ARENA.bottom - 42);
      ctx.moveTo(ARENA.right - 44, ARENA.bottom - 108);
      ctx.lineTo(ARENA.cx + 48, ARENA.bottom - 42);
      ctx.stroke();
    } else if (arch === 'alley') {
      ctx.strokeStyle = 'rgba(54, 104, 153, 0.22)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([8, 6]);
      ctx.beginPath();
      ctx.moveTo(ARENA.cx - 28, oy + 24);
      ctx.lineTo(ARENA.cx - 28, ARENA.bottom - 24);
      ctx.moveTo(ARENA.cx + 28, oy + 24);
      ctx.lineTo(ARENA.cx + 28, ARENA.bottom - 24);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(30, 36, 43, 0.08)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(ox + 22, oy + 270);
      ctx.lineTo(ARENA.cx - 32, oy + 270);
      ctx.moveTo(ARENA.cx + 32, oy + 210);
      ctx.lineTo(ARENA.right - 22, oy + 210);
      ctx.stroke();
    } else if (arch === 'six_pockets') {
      const baulkY = ARENA.bottom - 122;
      ctx.strokeStyle = 'rgba(30, 36, 43, 0.16)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(ox + 16, baulkY);
      ctx.lineTo(ARENA.right - 16, baulkY);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ARENA.cx, baulkY, 54, 0, Math.PI, false);
      ctx.stroke();
      ctx.fillStyle = 'rgba(30, 36, 43, 0.18)';
      for (const sy of [oy + 126, ARENA.cy, baulkY]) {
        ctx.beginPath();
        ctx.arc(ARENA.cx, sy, 3.2, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.strokeStyle = 'rgba(30, 36, 43, 0.06)';
      ctx.lineWidth = 1;
      ctx.beginPath();
      ctx.moveTo(ox + 16, ARENA.cy);
      ctx.lineTo(ARENA.right - 16, ARENA.cy);
      ctx.stroke();
    } else if (arch === 'orbital') {
      const cy = this.sim.isBossStage() ? oy + 266 : oy + 246;
      const ringR = this.sim.isBossStage() ? 84 : 88;
      ctx.strokeStyle = 'rgba(217, 155, 38, 0.42)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([7, 5]);
      ctx.lineDashOffset = -this.sim.time * 16;
      ctx.beginPath();
      ctx.arc(ARENA.cx, cy, ringR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(30, 36, 43, 0.12)';
      ctx.lineWidth = 1.2;
      for (let i = 0; i < 12; i++) {
        const a = (i * Math.PI * 2) / 12;
        ctx.beginPath();
        ctx.moveTo(ARENA.cx + Math.cos(a) * (ringR - 6), cy + Math.sin(a) * (ringR - 6));
        ctx.lineTo(ARENA.cx + Math.cos(a) * (ringR + 6), cy + Math.sin(a) * (ringR + 6));
        ctx.stroke();
      }
    } else if (arch === 'boss_vault') {
      // Hexagonal Vault seal under top Boss dais + subtle pillar sanctuary brackets
      ctx.strokeStyle = 'rgba(122, 36, 24, 0.22)';
      ctx.lineWidth = 2;
      roundedRectPath(ctx, ox + 14, oy + 14, aw - 28, ARENA.h - 28, 16);
      ctx.stroke();
      ctx.strokeStyle = 'rgba(122, 36, 24, 0.16)';
      ctx.lineWidth = 1.6;
      drawPolygon(ctx, ARENA.cx, oy + 116, 62, 6, 0, undefined, 'rgba(122, 36, 24, 0.18)', 1.6, 0);
      drawPolygon(ctx, ARENA.cx, oy + 116, 44, 6, Math.PI / 6, 'rgba(122, 36, 24, 0.04)', 'rgba(122, 36, 24, 0.14)', 1.2, 0);
      ctx.strokeStyle = 'rgba(37, 122, 87, 0.18)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 4]);
      for (const o of this.sim.obstacles) {
        if (o.kind !== 'pillar') continue;
        ctx.beginPath();
        ctx.arc(o.x, o.y, o.r + 8, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.setLineDash([]);
    } else {
      ctx.strokeStyle = 'rgba(30, 36, 43, 0.08)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(ARENA.x + 18, ARENA.cy);
      ctx.lineTo(ARENA.right - 18, ARENA.cy);
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(ARENA.cx, ARENA.cy, 44, 0, Math.PI * 2);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawEnemyIntents(ctx: CanvasRenderingContext2D): void {
    const px = this.sim.player.x;
    const py = this.sim.player.y;
    const pr = this.sim.player.r;
    const dashOffset = -this.sim.time * 26;
    const pulse = 0.5 + 0.5 * Math.sin(this.sim.time * 5.2);

    // Draw Charge Relay links + BREAK RELAYS! banner when Boss is charging Hex Overload
    const overloadBoss = this.sim.enemies.find((e) => e.alive && e.intent?.type === 'overload_charge');
    if (overloadBoss) {
      const aliveRelays = this.sim.relays.filter((r) => r.alive && r.bossId === overloadBoss.id);
      if (aliveRelays.length > 0) {
        const dmg = Math.min(3, aliveRelays.length);
        ctx.save();
        ctx.strokeStyle = `rgba(122, 36, 24, ${0.48 + pulse * 0.28})`;
        ctx.lineWidth = 2.6;
        ctx.setLineDash([7, 5]);
        ctx.lineDashOffset = dashOffset;
        for (const rel of aliveRelays) {
          ctx.beginPath();
          ctx.moveTo(rel.x, rel.y);
          ctx.lineTo(overloadBoss.x, overloadBoss.y);
          ctx.stroke();
        }
        ctx.setLineDash([]);
        ctx.strokeStyle = `rgba(229, 169, 59, ${0.4 + pulse * 0.35})`;
        ctx.lineWidth = 2.2;
        ctx.beginPath();
        ctx.arc(overloadBoss.x, overloadBoss.y, overloadBoss.r + 12 + pulse * 5, 0, Math.PI * 2);
        ctx.stroke();
        drawFloatingPill(
          ctx,
          overloadBoss.x,
          overloadBoss.y - overloadBoss.r - 16,
          `BREAK RELAYS (${aliveRelays.length}) • -${dmg} HP!`,
          PALETTE.boss,
          PALETTE.white,
          8.5
        );
        ctx.restore();
      }
    }

    // Subtle golden dashed tethers for newly dropped charging relays during Phase 2 scorch_barrage
    const scorchBoss = this.sim.enemies.find((e) => e.alive && e.intent?.type === 'scorch_barrage');
    if (scorchBoss) {
      const chargingRelays = this.sim.relays.filter((r) => r.alive && !r.armed && r.bossId === scorchBoss.id);
      if (chargingRelays.length > 0) {
        ctx.save();
        ctx.strokeStyle = 'rgba(217, 155, 38, 0.36)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 5]);
        ctx.lineDashOffset = dashOffset;
        for (const rel of chargingRelays) {
          ctx.beginPath();
          ctx.moveTo(rel.x, rel.y);
          ctx.lineTo(scorchBoss.x, scorchBoss.y);
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    for (const e of this.sim.enemies) {
      if (!e.alive || !e.intent) continue;
      const intent = e.intent;
      if (intent.type === 'stunned' || intent.type === 'overload_charge') continue;

      ctx.save();
      if (intent.type === 'laser' || intent.type === 'scorch_barrage') {
        const isBoss = e.kind === 'boss';
        const isDisrupted = e.disrupted;
        ctx.strokeStyle = isDisrupted
          ? 'rgba(37, 122, 87, 0.45)'
          : isBoss
            ? 'rgba(122, 36, 24, 0.72)'
            : 'rgba(217, 93, 57, 0.64)';
        ctx.lineWidth = isBoss ? 2.8 : 2.2;
        ctx.setLineDash([7, 5]);
        ctx.lineDashOffset = dashOffset;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(intent.targetX, intent.targetY);
        ctx.stroke();
        ctx.setLineDash([]);

        if (isDisrupted) {
          drawFloatingPill(ctx, e.x, e.y - e.r - 12, 'DISRUPTED', PALETTE.sage, PALETTE.white, 7.5);
        }

        // Boss summon telegraph ring
        if (isBoss && intent.summon && intent.summonPos) {
          const sp = intent.summonPos;
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = `rgba(217, 93, 57, ${0.45 + pulse * 0.35})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(sp.x, sp.y, 12 + pulse * 3, 0, Math.PI * 2);
          ctx.stroke();
          drawFloatingPill(ctx, sp.x, sp.y - 18, intent.summonKind === 'sniper' ? '+SNIPER' : '+MINI', PALETTE.terra, PALETTE.white, 7.5);
        }
      } else if (intent.type === 'radial' && intent.rays) {
        ctx.strokeStyle = 'rgba(122, 36, 24, 0.52)';
        ctx.lineWidth = 2.2;
        ctx.setLineDash([6, 5]);
        ctx.lineDashOffset = dashOffset;
        for (const ray of intent.rays) {
          ctx.beginPath();
          ctx.moveTo(e.x, e.y);
          ctx.lineTo(ray.endX, ray.endY);
          ctx.stroke();
        }
      } else if (intent.type === 'toss_bomb' && intent.bombTarget) {
        const bt = intent.bombTarget;
        ctx.strokeStyle = 'rgba(217, 93, 57, 0.55)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([4, 4]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(bt.x, bt.y);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(bt.x, bt.y, 12, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        drawFloatingPill(ctx, bt.x, bt.y - 16, 'BOMB', PALETTE.terra, PALETTE.white, 7.5);
      } else if (intent.type === 'charge' || intent.type === 'boss_charge') {
        const isBoss = intent.type === 'boss_charge';
        const laneFill = isBoss ? 'rgba(122, 36, 24, 0.14)' : 'rgba(54, 104, 153, 0.14)';
        const lineStroke = isBoss ? 'rgba(122, 36, 24, 0.62)' : 'rgba(54, 104, 153, 0.58)';
        const arrowColor = isBoss ? 'rgba(122, 36, 24, 0.72)' : 'rgba(54, 104, 153, 0.68)';

        ctx.strokeStyle = laneFill;
        ctx.lineWidth = e.r * 1.75;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        if (intent.bouncePoint) {
          ctx.lineTo(intent.bouncePoint.x, intent.bouncePoint.y);
        }
        ctx.lineTo(intent.targetX, intent.targetY);
        ctx.stroke();

        ctx.strokeStyle = lineStroke;
        ctx.lineWidth = 2.4;
        ctx.setLineDash([7, 4]);
        ctx.lineDashOffset = dashOffset;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        if (intent.bouncePoint) {
          ctx.lineTo(intent.bouncePoint.x, intent.bouncePoint.y);
        }
        ctx.lineTo(intent.targetX, intent.targetY);
        ctx.stroke();
        ctx.setLineDash([]);

        if (intent.bouncePoint) {
          ctx.beginPath();
          ctx.arc(intent.bouncePoint.x, intent.bouncePoint.y, 5.5, 0, Math.PI * 2);
          ctx.fillStyle = PALETTE.gold;
          ctx.fill();
          ctx.strokeStyle = PALETTE.ink;
          ctx.lineWidth = 1.5;
          ctx.stroke();
          drawArrow(ctx, intent.bouncePoint.x, intent.bouncePoint.y, intent.targetX, intent.targetY, arrowColor, 2, 7);
        } else {
          drawArrow(ctx, e.x + intent.dirX * 16, e.y + intent.dirY * 16, intent.targetX, intent.targetY, arrowColor, 2, 7);
        }

        if (isBoss && intent.bombTarget) {
          const bt = intent.bombTarget;
          ctx.setLineDash([3, 3]);
          ctx.strokeStyle = 'rgba(217, 93, 57, 0.55)';
          ctx.lineWidth = 1.8;
          ctx.beginPath();
          ctx.arc(bt.x, bt.y, 12, 0, Math.PI * 2);
          ctx.stroke();
          ctx.setLineDash([]);
          drawFloatingPill(ctx, bt.x, bt.y - 16, '+BOMB', PALETTE.terra, PALETTE.white, 7.5);
        }
      } else if (intent.type === 'step') {
        const d = Math.hypot(intent.targetX - e.x, intent.targetY - e.y);
        const threatening = Math.hypot(intent.targetX - px, intent.targetY - py) <= e.r + pr + 10;
        if (d > 10) {
          drawArrow(
            ctx,
            e.x,
            e.y,
            intent.targetX,
            intent.targetY,
            threatening ? 'rgba(217, 93, 57, 0.68)' : 'rgba(217, 93, 57, 0.28)',
            threatening ? 2.4 : 1.8,
            threatening ? 7.5 : 6
          );
        }
      }
      ctx.restore();
    }
  }

  private drawEnemy(ctx: CanvasRenderingContext2D, e: VectorEnemy): void {
    const flash = e.hitFlash > 0.22;

    // Boss orbiting Shield Bumpers (intact vs cracked dashed outline)
    if (e.kind === 'boss') {
      ctx.save();
      ctx.strokeStyle = 'rgba(122, 36, 24, 0.26)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([5, 5]);
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.shieldOrbitR, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();

      for (const sh of this.sim.getAllBossShields(e)) {
        if (sh.broken) {
          ctx.save();
          ctx.strokeStyle = 'rgba(229, 169, 59, 0.45)';
          ctx.lineWidth = 1.8;
          ctx.setLineDash([3, 3]);
          ctx.beginPath();
          ctx.arc(sh.x, sh.y, sh.r, 0, Math.PI * 2);
          ctx.stroke();
          ctx.restore();
        } else {
          drawShadowCircle(ctx, sh.x, sh.y, sh.r, PALETTE.gold, PALETTE.ink, 2, 2.5);
          ctx.beginPath();
          ctx.arc(sh.x, sh.y, sh.r * 0.44, 0, Math.PI * 2);
          ctx.fillStyle = PALETTE.white;
          ctx.fill();
        }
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

    // Armored Block directional front shield arc
    if (e.hasFrontArmor) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(0, 0, e.r + 5, e.armorAngle - 1.0, e.armorAngle + 1.0);
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 7.5;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.strokeStyle = PALETTE.boss;
      ctx.lineWidth = 3.6;
      ctx.stroke();
      ctx.restore();
    }

    ctx.rotate(e.squashAngle);
    ctx.scale(1 + e.squash, Math.max(0.7, 1 - e.squash * 0.72));
    ctx.rotate(-e.squashAngle);

    if (e.kind === 'stepper') {
      const fill = flash ? PALETTE.white : e.isMini ? '#E58A65' : PALETTE.terra;
      drawShadowCircle(ctx, 0, 0, e.r, fill, PALETTE.ink, 2.1, 3);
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
      ctx.fillStyle = e.disrupted ? PALETTE.sageLight : PALETTE.white;
      ctx.fill();
    } else if (e.kind === 'splitter') {
      drawPolygon(ctx, 0, 0, e.r + 1, 8, Math.PI / 8, flash ? PALETTE.white : PALETTE.ochre, PALETTE.ink, 2.1, 3);
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(-e.r * 0.52, -e.r * 0.52);
      ctx.lineTo(e.r * 0.52, e.r * 0.52);
      ctx.stroke();
    } else if (e.kind === 'bomber') {
      drawPolygon(ctx, 0, 0, e.r + 2, 5, -Math.PI / 2, flash ? PALETTE.white : PALETTE.clay, PALETTE.ink, 2.1, 3);
      ctx.beginPath();
      ctx.arc(0, 0, 4.4, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.gold;
      ctx.fill();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.2;
      ctx.stroke();
    } else if (e.kind === 'boss') {
      drawPolygon(ctx, 0, 0, e.r, 6, 0, flash ? PALETTE.white : PALETTE.boss, PALETTE.ink, 2.6, 4);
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
    const inAnchorCancel = dragLen < CANCEL_ANCHOR_R;
    const inTopCancel = this.isInCancelZone(this.dragNow);

    const drawAnchorX = (x: number, y: number, r: number, stroke: string, alpha = 1) => {
      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.strokeStyle = stroke;
      ctx.lineWidth = r >= CANCEL_ANCHOR_R ? 2.2 : 1.6;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.setLineDash([]);
      const arm = 5;
      ctx.beginPath();
      ctx.moveTo(x - arm, y - arm);
      ctx.lineTo(x + arm, y + arm);
      ctx.moveTo(x + arm, y - arm);
      ctx.lineTo(x - arm, y + arm);
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.stroke();
      ctx.restore();
    };

    const drawCancelPill = (active: boolean) => {
      ctx.save();
      const label = active ? '✕ RELEASE TO CANCEL' : '✕ CANCEL';
      const w = active ? 138 : 88;
      const h = 26;
      const cx = CANCEL_ZONE.x;
      const cy = CANCEL_ZONE.y;
      ctx.font = `800 9.5px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      roundedRectPath(ctx, cx - w / 2, cy - h / 2, w, h, h / 2);
      ctx.fillStyle = active ? PALETTE.terra : 'rgba(255, 255, 255, 0.88)';
      ctx.fill();
      ctx.strokeStyle = active ? PALETTE.ink : 'rgba(30, 36, 43, 0.35)';
      ctx.lineWidth = active ? 2 : 1.4;
      ctx.stroke();
      ctx.fillStyle = active ? PALETTE.white : PALETTE.ink;
      ctx.fillText(label, cx, cy + 0.5);
      ctx.restore();
    };

    // Honest cancel reticle at dragStart (forgiving 24px deadzone)
    if (inAnchorCancel) {
      drawAnchorX(this.dragStart.x, this.dragStart.y, CANCEL_ANCHOR_R, PALETTE.terra, 0.88);
      const pillX = clamp(this.dragStart.x, ARENA.x + 42, ARENA.right - 42);
      const pillY = clamp(this.dragStart.y - CANCEL_ANCHOR_R - 14, ARENA.y + 18, ARENA.bottom - 18);
      drawFloatingPill(ctx, pillX, pillY, 'CANCEL', PALETTE.terra, PALETTE.white, 8.5);
      return;
    }

    // Highlighted top CANCEL drop zone
    if (inTopCancel) {
      drawAnchorX(this.dragStart.x, this.dragStart.y, 20, PALETTE.terra, 0.45);
      drawCancelPill(true);
      return;
    }

    const previewKey = `${this.sim.stage}:${this.sim.turns}:${Math.round(dx * 2)}:${Math.round(dy * 2)}:${p.x.toFixed(1)}:${p.y.toFixed(1)}`;
    let preview: ShotPreview;
    if (this.cachedPreview && this.cachedPreviewKey === previewKey) {
      preview = this.cachedPreview;
    } else {
      preview = this.sim.previewShot(dx, dy);
      this.cachedPreviewKey = previewKey;
      this.cachedPreview = preview;
    }

    // Subtle anchor cancel ring with ✕ + top CANCEL pill while dragging
    drawAnchorX(this.dragStart.x, this.dragStart.y, 22, 'rgba(30, 36, 43, 0.3)', 1);
    drawCancelPill(false);

    // GHOST_TWIN mirror path
    if (preview.mirrorPoints && preview.mirrorPoints.length > 1) {
      ctx.save();
      ctx.strokeStyle = 'rgba(54, 104, 153, 0.45)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 6]);
      ctx.beginPath();
      preview.mirrorPoints.forEach((pt, idx) => {
        if (idx === 0 || pt.warpResume) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      ctx.restore();
    }

    // Pop-Gem predicted blast rings
    for (const gh of preview.gemHits) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(gh.x, gh.y, gh.r, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(229, 169, 59, 0.08)';
      ctx.fill();
      ctx.strokeStyle = 'rgba(229, 169, 59, 0.65)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([5, 4]);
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
      else ctx.lineTo(pt.x, pt.y);
    });
    ctx.stroke();
    ctx.restore();

    // Short faded post-hit deflection stub
    if (preview.postHitPoints.length > 1) {
      ctx.save();
      ctx.strokeStyle = 'rgba(30, 36, 43, 0.30)';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.setLineDash([3, 5]);
      ctx.beginPath();
      preview.postHitPoints.forEach((pt, i) => {
        if (i === 0 || pt.warpResume) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      ctx.restore();
    }

    // BOOMERANG_REST predicted reel-back arc
    if (preview.boomArc && preview.boomArc.length > 1) {
      ctx.save();
      ctx.strokeStyle = 'rgba(137, 91, 135, 0.72)';
      ctx.lineWidth = 2.2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      preview.boomArc.forEach((pt, i) => {
        if (i === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      ctx.restore();
    }

    // Relay break highlights
    for (const rh of preview.relayHits) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(rh.x, rh.y, rh.r + 5, 0, Math.PI * 2);
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 2.6;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      ctx.restore();
      drawFloatingPill(ctx, rh.x, rh.y - rh.r - 12, 'BREAK!', PALETTE.gold, PALETTE.ink, 8);
    }

    // Fuse Bomb billiard path preview
    if (preview.bombHit && preview.bombHit.path.length > 1) {
      const bh = preview.bombHit;
      const bColor = bh.outcome === 'defuse' ? PALETTE.sage : bh.outcome === 'enemy' ? PALETTE.terra : PALETTE.inkSoft;
      ctx.save();
      ctx.beginPath();
      ctx.arc(bh.x, bh.y, 16, 0, Math.PI * 2);
      ctx.strokeStyle = bColor;
      ctx.lineWidth = 2.4;
      ctx.stroke();
      ctx.strokeStyle = bColor;
      ctx.lineWidth = 2.6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      bh.path.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      const prevPt = bh.path[bh.path.length - 2];
      const endPt = bh.path[bh.path.length - 1];
      drawArrow(ctx, prevPt.x, prevPt.y, endPt.x, endPt.y, bColor, 2.4, 8.5);
      if (bh.outcome !== 'open') {
        drawFloatingPill(ctx, endPt.x, endPt.y - 12, bh.outcome === 'defuse' ? 'DEFUSE!' : 'BOOM!', bColor, PALETTE.white, 8);
      }
      ctx.restore();
    }

    // Predicted resting spot + locked-lane danger warning (hide uncertain dot on chaotic hits!)
    if (preview.restInDanger) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(preview.endX, preview.endY, p.r + 3, 0, Math.PI * 2);
      ctx.strokeStyle = PALETTE.terra;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([4, 3]);
      ctx.stroke();
      drawFloatingPill(ctx, preview.endX, preview.endY + p.r + 14, 'DANGER', PALETTE.terra, PALETTE.white, 7.5);
      ctx.restore();
    } else if (preview.restCertain) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(preview.endX, preview.endY, 4.5, 0, Math.PI * 2);
      ctx.fillStyle = 'rgba(30, 36, 43, 0.16)';
      ctx.fill();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.restore();
    }

    // Bounce markers (including scorched HOT RAIL warning!)
    let drewHotLabel = false;
    for (const bp of preview.bouncePoints) {
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, bp.kind === 'scorch' ? 5.5 : 4.5, 0, Math.PI * 2);
      ctx.fillStyle =
        bp.kind === 'scorch'
          ? PALETTE.boss
          : bp.kind === 'warp'
            ? PALETTE.plum
            : bp.kind === 'bumper' || bp.kind === 'shield'
              ? PALETTE.gold
              : PALETTE.white;
      ctx.fill();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      if (bp.kind === 'scorch' && !drewHotLabel) {
        drewHotLabel = true;
        drawFloatingPill(ctx, clamp(bp.x, ARENA.x + 34, ARENA.right - 34), clamp(bp.y - 12, ARENA.y + 14, ARENA.bottom - 14), 'HOT RAIL!', PALETTE.boss, PALETTE.white, 7.5);
      }
    }

    // Moving bumper/shield ghost outlines at predicted future impact spot
    for (const mg of preview.movingBounceGhosts) {
      ctx.save();
      ctx.beginPath();
      ctx.arc(mg.x, mg.y, mg.r, 0, Math.PI * 2);
      ctx.fillStyle = mg.kind === 'shield' ? 'rgba(122, 36, 24, 0.14)' : 'rgba(217, 155, 38, 0.16)';
      ctx.fill();
      ctx.strokeStyle = mg.kind === 'shield' ? 'rgba(122, 36, 24, 0.38)' : 'rgba(217, 155, 38, 0.48)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3, 3]);
      ctx.stroke();
      ctx.restore();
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

    // Predicted enemy hit highlight, KO/DMG/ARMOR pill & simulated knockback path
    if (preview.hitTarget && preview.knockback) {
      const ht = preview.hitTarget;
      const kb = preview.knockback;
      ctx.beginPath();
      ctx.arc(ht.x, ht.y, ht.r + 5, 0, Math.PI * 2);
      ctx.strokeStyle = preview.armorBlocked ? PALETTE.stone : ht.isLethal ? PALETTE.gold : ht.phaseThrough ? PALETTE.sage : PALETTE.terra;
      ctx.lineWidth = ht.isLethal || preview.armorBlocked ? 2.8 : 2;
      ctx.stroke();

      const kbColor =
        kb.outcome === 'void'
          ? PALETTE.sage
          : kb.outcome === 'gem'
            ? PALETTE.gold
            : kb.outcome === 'domino'
              ? PALETTE.ochre
              : kb.outcome === 'slam'
                ? PALETTE.terra
                : PALETTE.inkSoft;

      if (kb.path.length > 1) {
        ctx.save();
        ctx.strokeStyle = kbColor;
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        kb.path.forEach((pt, idx) => {
          if (idx === 0) ctx.moveTo(pt.x, pt.y);
          else ctx.lineTo(pt.x, pt.y);
        });
        ctx.stroke();
        const prevPt = kb.path[kb.path.length - 2];
        const endPt = kb.path[kb.path.length - 1];
        drawArrow(ctx, prevPt.x, prevPt.y, endPt.x, endPt.y, kbColor, 2.4, 8.5);
        if (kb.outcome !== 'open') {
          drawFloatingPill(ctx, endPt.x, endPt.y - 12, kb.outcome.toUpperCase(), kbColor, PALETTE.white, 8);
        }
        ctx.restore();
      }

      if (preview.armorBlocked) {
        drawFloatingPill(ctx, ht.x, ht.y - ht.r - 14, 'ARMOR!', PALETTE.stone, PALETTE.white, 8.5);
      } else if (ht.isLethal) {
        drawFloatingPill(ctx, ht.x, ht.y - ht.r - 14, 'KO!', PALETTE.gold, PALETTE.ink, 8.5);
      } else if (ht.isBankShot) {
        drawFloatingPill(ctx, ht.x, ht.y - ht.r - 14, `BANK -${ht.predictedDmg}!`, PALETTE.terra, PALETTE.white, 8);
      } else if (ht.predictedDmg >= 2) {
        drawFloatingPill(ctx, ht.x, ht.y - ht.r - 14, `-${ht.predictedDmg}!`, PALETTE.terra, PALETTE.white, 8.5);
      }
    } else if (preview.hitTarget && preview.armorBlocked) {
      const ht = preview.hitTarget;
      drawFloatingPill(ctx, ht.x, ht.y - ht.r - 14, 'ARMOR!', PALETTE.stone, PALETTE.white, 8.5);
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

    const isHotPower = (preview.hitTarget?.predictedDmg ?? 0) >= 2 || preview.power01 >= 0.7;
    ctx.save();
    ctx.font = `800 10px ${FONT_MONO}`;
    drawFloatingPill(ctx, p.x, p.y - p.r - 18, `${pct}%`, isHotPower ? PALETTE.terra : PALETTE.ink, PALETTE.white, 9);
    ctx.restore();
  }
}

export function createVectorGame(): GamePrototype {
  return new VectorGame();
}

export { VectorGame };
