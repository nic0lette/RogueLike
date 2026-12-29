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
  drawFloatingPill,
  drawRoundedRect,
  FONT_DISPLAY,
  FONT_MONO,
  PALETTE,
  roundedRectPath,
} from '../../core/palette';
import {
  WORLD_H,
  WORLD_W,
  type GameMetadata,
  type GamePrototype,
  type HudState,
  type ShellCallbacks,
  type StatusAction,
} from '../../core/types';
import {
  CascadeSim,
  cloneState,
  findBestMoveByHand,
  getCell,
  hasRelic,
  livingThreats,
  MAX_SHIELDS,
  TOTAL_STAGES,
  type CascadeCell,
  type CascadeEvent,
  type CascadeState,
  type PlacementPreview,
  type ShiftDir,
  type ShiftPreview,
} from './engine';
import {
  CASCADE_UPGRADES,
  TILE_MAP,
  type TileId,
} from './upgrades';

interface BoardMetrics {
  trayX: number;
  trayY: number;
  trayW: number;
  trayH: number;
  cellSize: number;
  gap: number;
  pad: number;
}

interface CardRect {
  index: number;
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ShiftBtnRect {
  dir: ShiftDir | 'cancel' | 'confirm';
  x: number;
  y: number;
  w: number;
  h: number;
}

interface ActivePulseAnim {
  fromCol: number;
  fromRow: number;
  toCol: number;
  toRow: number;
  color: string;
  born: number;
  dur: number;
  wrapped: boolean;
  amped: boolean;
  isEot: boolean;
  superburst: boolean;
  isLink: boolean;
}

interface TileLerpAnim {
  uid: number;
  tileId: TileId;
  fromCol: number;
  fromRow: number;
  toCol: number;
  toRow: number;
  born: number;
  dur: number;
}

interface CellShakeAnim {
  born: number;
  dur: number;
  amp: number;
}

interface CellFlashAnim {
  color: string;
  born: number;
  dur: number;
}

const HAND_Y = 434;
const HAND_H = 120;
const BOARD_TOP = 36;
const BOARD_BOTTOM = 428;

function chainColor(chain: number, amped = false): string {
  if (amped) return PALETTE.ochre;
  if (chain >= 4) return PALETTE.terra;
  if (chain >= 2) return PALETTE.ochre;
  return PALETTE.cobalt;
}

export const CASCADE_META: GameMetadata = {
  id: 'cascade',
  name: 'CASCADE',
  kicker: 'Domino Circuit',
  tagline: 'Place geometric relay tiles on a ceramic tray to spark chain reactions and shatter ticking Seals.',
  controlSummary: 'Tap card (1/2/3) • Tap/hover cell to preview • Tap again / Space to fire',
  verbPill: 'RELAY',
  accent: 'cobalt',
  icon: 'game_cascade',
  upgradeCount: CASCADE_UPGRADES.length,
  totalStages: TOTAL_STAGES,
  legend: [
    { shape: 'tile', color: PALETTE.cobalt, label: 'Relay Tile', desc: 'Fires pulses & chains friendly tiles hit. Durability pips tick down each turn.' },
    { shape: 'hexagon', color: PALETTE.terra, label: 'Seal', desc: 'Counts down each turn. Hits 0 → damages your Shield.' },
    { shape: 'diamond', color: PALETTE.cobalt, label: 'Reflector Seal', desc: 'Bounces incoming directional pulses 90° clockwise into neighbors.' },
    { shape: 'circle', color: PALETTE.plum, label: 'Linked Seal', desc: 'Paired by a plum tether. Damaging one deals 1 resonance dmg to its partner.' },
    { shape: 'octagon', color: PALETTE.boss, label: 'Boss Seal', desc: 'High-HP Stage 7 & Encore anchor seal.' },
    { shape: 'square', color: PALETTE.ochre, label: '×2 Amp Socket', desc: 'Pulses starting or passing through deal double damage.' },
    { shape: 'pillar', color: PALETTE.stone, label: 'Stone Blocker', desc: 'Stops normal pulses (leaped by Arc Leap relic).' },
  ],
};

class CascadeGameController implements GamePrototype {
  readonly meta = CASCADE_META;

  private canvasCtrl: CanvasController | null = null;
  private callbacks: ShellCallbacks | null = null;
  private sim = new CascadeSim('LAB001', false);

  private rafId: number | null = null;
  private lastTime = 0;
  private elapsed = 0;
  private paused = false;

  // Input & selection state
  private selectedHandIndex = 0;
  private selectedCell: { col: number; row: number } | null = null;
  private hoverCell: { col: number; row: number } | null = null;
  private currentPreview: PlacementPreview | null = null;
  private bestHints: ReturnType<typeof findBestMoveByHand> = { byHand: {}, bestHandIndex: -1 };
  private hasPlacedOnce = false;

  // Gravity Shift directional overlay
  private shiftMenuOpen = false;
  private selectedShiftDir: ShiftDir | null = null;
  private shiftPreview: ShiftPreview | null = null;
  private shiftBtnRects: ShiftBtnRect[] = [];

  // Snapshot-based choreography state
  private animating = false;
  private animBoard: CascadeState | null = null;
  private scheduledTimers: number[] = [];
  private activePulses: ActivePulseAnim[] = [];
  private tileLerps: TileLerpAnim[] = [];
  private cellShakes = new Map<string, CellShakeAnim>();
  private cellFlashes = new Map<string, CellFlashAnim>();
  private particles = new ParticleSystem();
  private screenShake = new ScreenShake();
  private hitstop = new Hitstop();

  // Cached hitboxes
  private boardMetrics: BoardMetrics = {
    trayX: 20,
    trayY: 50,
    trayW: 350,
    trayH: 350,
    cellSize: 74,
    gap: 8,
    pad: 12,
  };
  private cardRects: CardRect[] = [];

  // Bound event listeners
  private onPointerDownBound = (e: PointerEvent) => this.handlePointerDown(e);
  private onPointerMoveBound = (e: PointerEvent) => this.handlePointerMove(e);
  private onPointerLeaveBound = () => {
    this.hoverCell = null;
  };
  private onKeyDownBound = (e: KeyboardEvent) => this.handleKeyDown(e);

  mount(canvas: HTMLCanvasElement, callbacks: ShellCallbacks): void {
    this.unmount();
    this.callbacks = callbacks;
    this.canvasCtrl = new CanvasController(canvas);

    canvas.addEventListener('pointerdown', this.onPointerDownBound);
    canvas.addEventListener('pointermove', this.onPointerMoveBound);
    canvas.addEventListener('pointerleave', this.onPointerLeaveBound);
    window.addEventListener('keydown', this.onKeyDownBound);

    this.lastTime = performance.now();
    const loop = (now: number) => {
      const rawDt = (now - this.lastTime) / 1000;
      this.lastTime = now;
      const dt = Math.min(0.05, Math.max(0.001, rawDt));
      if (!this.paused) {
        this.update(dt);
      }
      this.render();
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  unmount(): void {
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this.clearTimers();
    if (this.canvasCtrl) {
      const c = this.canvasCtrl.canvas;
      c.removeEventListener('pointerdown', this.onPointerDownBound);
      c.removeEventListener('pointermove', this.onPointerMoveBound);
      c.removeEventListener('pointerleave', this.onPointerLeaveBound);
      this.canvasCtrl.destroy();
      this.canvasCtrl = null;
    }
    window.removeEventListener('keydown', this.onKeyDownBound);
    this.callbacks = null;
  }

  startNewRun(seedCode?: string, cozy = false): void {
    this.clearTimers();
    this.animating = false;
    this.animBoard = null;
    this.activePulses = [];
    this.tileLerps = [];
    this.cellShakes.clear();
    this.cellFlashes.clear();
    this.particles.clear();
    this.hitstop.reset();
    this.shiftMenuOpen = false;
    this.selectedShiftDir = null;
    this.shiftPreview = null;
    this.hasPlacedOnce = false;

    this.sim.reset(seedCode, cozy);
    this.selectedHandIndex = this.sim.state.hand.length > 0 ? 0 : -1;
    this.selectedCell = null;
    this.hoverCell = null;
    this.currentPreview = null;

    this.computeMetrics();
    this.recomputeBestHints();
    this.emitHud();
  }

  continueEncore(): void {
    if (this.sim.state.phase !== 'won') return;
    this.sim.continueEncore();
    this.shiftMenuOpen = false;
    this.selectedShiftDir = null;
    this.shiftPreview = null;
    this.selectedCell = null;
    this.currentPreview = null;
    this.emitHud();
    this.checkModalPhase();
  }

  applyUpgrade(id: string): void {
    const res = this.sim.pickUpgrade(id, false);
    if (!res.ok) return;
    sound.upgrade();
    this.emitHud();
    this.checkModalPhase();
  }

  chooseRoute(routeId: string): void {
    const res = this.sim.chooseRoute(routeId);
    if (!res.ok) return;
    sound.tap();
    this.selectedHandIndex = this.sim.state.hand.length > 0 ? 0 : -1;
    this.selectedCell = null;
    this.currentPreview = null;
    this.shiftMenuOpen = false;
    this.selectedShiftDir = null;
    this.shiftPreview = null;
    this.computeMetrics();
    this.recomputeBestHints();
    this.emitHud();
    if (routeId === 'trim_tune') {
      const trimmed = this.sim.state.lastEvents.find((e) => e.type === 'bagTrim');
      if (trimmed && trimmed.type === 'bagTrim') {
        const name = TILE_MAP[trimmed.removedTileId]?.name ?? trimmed.removedTileId;
        this.callbacks?.onToast?.(`Trimmed 1 ${name} from bag`);
      }
    }
  }

  triggerStatusAction(actionId: string): void {
    if (actionId !== 'shift') return;
    if (this.animating || this.sim.state.phase !== 'play') return;
    if (!hasRelic(this.sim.state, 'GRAVITY_SHIFT') || this.sim.state.shiftUsedThisStage) return;

    this.shiftMenuOpen = !this.shiftMenuOpen;
    if (this.shiftMenuOpen) {
      this.selectedCell = null;
      this.currentPreview = null;
      this.selectedShiftDir = null;
      this.shiftPreview = null;
    } else {
      this.selectedShiftDir = null;
      this.shiftPreview = null;
    }
    this.emitHud();
  }

  setCozy(cozy: boolean): void {
    this.sim.setCozy(cozy);
    this.emitHud();
  }

  setPaused(paused: boolean): void {
    this.paused = paused;
  }

  getDebugState() {
    const st = this.sim.state;
    return {
      phase: st.phase,
      stage: st.stage,
      hp: st.shields,
      enemies: livingThreats(st).length,
      upgrades: st.ownedModIds.slice(),
      seedCode: st.seed,
      cozy: st.cozy,
      isEncore: st.isEncore,
      turn: st.stats.totalTurns,
      wave: st.wave,
      bagSize: st.bag.length,
      hand: st.hand.slice(),
      bestChain: st.stats.bestChain,
      shiftOpen: this.shiftMenuOpen,
    };
  }

  // ── Internal helpers ──────────────────────────────────────────────────────────

  private clearTimers(): void {
    for (const id of this.scheduledTimers) window.clearTimeout(id);
    this.scheduledTimers = [];
  }

  private getDisplayState(): CascadeState {
    return this.animBoard ?? this.sim.state;
  }

  private computeMetrics(): void {
    const st = this.getDisplayState();
    const cols = st.cols;
    const rows = st.rows;
    const maxW = WORLD_W - 28;
    const maxH = BOARD_BOTTOM - BOARD_TOP;
    const gap = rows >= 5 ? 7 : 8;
    const pad = rows >= 5 ? 11 : 12;

    const maxCellW = (maxW - pad * 2 - gap * (cols - 1)) / cols;
    const maxCellH = (maxH - pad * 2 - gap * (rows - 1)) / rows;
    const cellSize = Math.floor(clamp(Math.min(maxCellW, maxCellH), 48, 82));

    const trayW = cols * cellSize + (cols - 1) * gap + pad * 2;
    const trayH = rows * cellSize + (rows - 1) * gap + pad * 2;
    const trayX = Math.round((WORLD_W - trayW) / 2);
    const trayY = Math.round(BOARD_TOP + (maxH - trayH) / 2);

    this.boardMetrics = { trayX, trayY, trayW, trayH, cellSize, gap, pad };

    // Hand tray 3-card rects inside y: 434..554
    const hand = st.hand;
    const cardCount = Math.max(1, hand.length);
    const cardGap = 8;
    const trayInnerX = 14;
    const trayInnerW = WORLD_W - trayInnerX * 2;
    const cardW = Math.floor((trayInnerW - cardGap * 2) / 3);
    const cardH = 100;
    const totalCardsW = cardCount * cardW + (cardCount - 1) * cardGap;
    const startX = Math.round((WORLD_W - totalCardsW) / 2);
    const cardY = HAND_Y + Math.round((HAND_H - cardH) / 2);

    this.cardRects = [];
    for (let i = 0; i < hand.length; i++) {
      this.cardRects.push({
        index: i,
        x: startX + i * (cardW + cardGap),
        y: cardY,
        w: cardW,
        h: cardH,
      });
    }

    // Shift picker overlay button rects
    const cx = WORLD_W / 2;
    const cy = trayY + trayH / 2;
    const bw = 62;
    const bh = 42;
    const off = 56;
    this.shiftBtnRects = [
      { dir: 'up', x: cx - bw / 2, y: cy - off - bh / 2, w: bw, h: bh },
      { dir: 'down', x: cx - bw / 2, y: cy + off - bh / 2, w: bw, h: bh },
      { dir: 'left', x: cx - off - bw / 2 - 12, y: cy - bh / 2, w: bw, h: bh },
      { dir: 'right', x: cx + off - bw / 2 + 12, y: cy - bh / 2, w: bw, h: bh },
      { dir: 'cancel', x: cx - 34, y: cy + 16, w: 68, h: 24 },
      { dir: 'confirm', x: cx - 34, y: cy - 22, w: 68, h: 32 },
    ];
  }

  private cellRect(col: number, row: number) {
    const m = this.boardMetrics;
    return {
      x: m.trayX + m.pad + col * (m.cellSize + m.gap),
      y: m.trayY + m.pad + row * (m.cellSize + m.gap),
      w: m.cellSize,
      h: m.cellSize,
    };
  }

  private cellCenter(col: number, row: number) {
    const r = this.cellRect(col, row);
    return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  }

  private cellAtWorld(wx: number, wy: number): { col: number; row: number } | null {
    const st = this.getDisplayState();
    const m = this.boardMetrics;
    for (let r = 0; r < st.rows; r++) {
      for (let c = 0; c < st.cols; c++) {
        const cr = this.cellRect(c, r);
        if (
          wx >= cr.x - m.gap / 2 &&
          wx <= cr.x + cr.w + m.gap / 2 &&
          wy >= cr.y - m.gap / 2 &&
          wy <= cr.y + cr.h + m.gap / 2
        ) {
          return { col: c, row: r };
        }
      }
    }
    return null;
  }

  private recomputeBestHints(): void {
    if (this.sim.state.phase === 'play' && !this.animating) {
      this.bestHints = findBestMoveByHand(this.sim.state);
    } else {
      this.bestHints = { byHand: {}, bestHandIndex: -1 };
    }
  }

  private updatePreviewForCell(col: number, row: number): boolean {
    if (this.selectedHandIndex < 0 || this.selectedHandIndex >= this.sim.state.hand.length) {
      this.selectedCell = null;
      this.currentPreview = null;
      return false;
    }
    const cell = getCell(this.sim.state, col, row);
    if (!cell || cell.kind === 'stone' || cell.kind === 'threat') return false;
    const pv = this.sim.previewPlacement(this.selectedHandIndex, col, row);
    if (!pv.valid) return false;
    this.selectedCell = { col, row };
    this.currentPreview = pv;
    return true;
  }

  private emitHud(): void {
    if (!this.callbacks) return;
    const st = this.sim.state;
    const seals = livingThreats(st).length;
    const waveStr = st.totalWaves > 1 ? `W${st.wave}/${st.totalWaves} • ` : '';
    const bossTag = !st.isEncore && st.stage === TOTAL_STAGES ? 'BOSS ' : '';
    const shiftOwned = hasRelic(st, 'GRAVITY_SHIFT');
    const statusAction: StatusAction | null = shiftOwned
      ? {
          id: 'shift',
          label: this.shiftMenuOpen ? 'Close Shift' : st.shiftUsedThisStage ? 'Shift Used' : 'Shift',
          accent: this.shiftMenuOpen ? 'ochre' : 'sage',
          enabled: st.phase === 'play' && !this.animating && !st.shiftUsedThisStage,
          active: this.shiftMenuOpen,
        }
      : null;

    let hint = '';
    if (this.shiftMenuOpen) {
      hint = this.selectedShiftDir
        ? `Shift ${this.selectedShiftDir.toUpperCase()}: tap GO to slide & refire`
        : 'Pick a direction to preview Gravity Shift';
    } else if (this.currentPreview && this.currentPreview.valid) {
      hint = this.currentPreview.isOvercharge
        ? 'Tap again to Overcharge & replace'
        : 'Tap again or press Space to fire';
    } else if (st.stats.totalTurns === 0 && !this.hasPlacedOnce) {
      hint = 'Tap a tile below, then tap a socket';
    } else if (st.bonusActionReady) {
      hint = 'Bonus action ready — Seals paused!';
    } else {
      hint = `Bag ${st.bag.length} • Draw ${st.drawPile.length}`;
    }

    const hud: HudState = {
      hp: st.shields,
      maxHp: st.maxShields,
      stage: st.stage,
      totalStages: TOTAL_STAGES,
      isEncore: st.isEncore,
      isBoss: !st.isEncore && st.stage === TOTAL_STAGES,
      seedCode: st.seed,
      cozy: st.cozy,
      remainingLabel: `${seals} ${seals === 1 ? 'Seal' : 'Seals'}`,
      metricLabel: st.stats.bestChain >= 2 ? `BEST ×${st.stats.bestChain}` : `${seals} Seals`,
      statusText: `${bossTag}${waveStr}${seals} ${seals === 1 ? 'Seal' : 'Seals'} • T${st.stats.totalTurns}`,
      statusAction,
      activeMods: this.sim.getOwnedMods(),
      hint,
    };
    this.callbacks.onHudChange(hud);
  }

  private checkModalPhase(): void {
    const st = this.sim.state;
    if (st.phase === 'draft') {
      const notes: string[] = [];
      if (st.lastEvents.some((e) => e.type === 'shieldRepair')) notes.push('+1 Shield repaired.');
      if (st.stage === 3) notes.push('Board expands to 4×5!');
      if (st.stage === 4) notes.push('Reflector Seals ahead!');
      if (st.stage === 5) notes.push('Linked Seals ahead!');
      if (st.stage === 6) notes.push('Boss Seal next!');
      notes.push('Draft 1 Tile or Relic.');
      this.callbacks?.onOfferUpgrades(st.draftOptions, notes.join(' '));
    } else if (st.phase === 'route') {
      if (this.callbacks?.onOfferRoutes && st.routeOptions.length > 0) {
        this.callbacks.onOfferRoutes(st.routeOptions, `Choose your Stage ${st.stage + 1} tray layout.`);
      } else if (st.routeOptions.length > 0) {
        this.chooseRoute(st.routeOptions[0].id);
      }
    } else if (st.phase === 'won' || st.phase === 'lost') {
      if (st.phase === 'won') sound.victory();
      else sound.gameOver();
      this.callbacks?.onRunEnd({
        won: st.phase === 'won',
        isEncore: st.isEncore,
        canEncore: st.phase === 'won',
        stage: st.phase === 'won' && !st.isEncore ? TOTAL_STAGES : st.stage,
        totalStages: TOTAL_STAGES,
        seedCode: st.seed,
        turns: st.stats.totalTurns,
        popped: st.stats.threatsCleared,
        bestChain: st.stats.bestChain,
        extraStat: { label: 'SHATTERED', value: String(st.stats.threatsCleared) },
        activeMods: this.sim.getOwnedMods(),
      });
    }
  }

  // ── Input handling ────────────────────────────────────────────────────────────

  private floatLabel(
    x: number,
    y: number,
    text: string,
    color: string,
    size = 13,
    maxLife = 0.68,
    bg?: string
  ): void {
    this.particles.label(x, y, text, color as typeof PALETTE.ink, size, maxLife, bg);
  }

  private handlePointerMove(e: PointerEvent): void {
    if (!this.canvasCtrl || this.animating || this.sim.state.phase !== 'play') return;
    const p = this.canvasCtrl.toWorld(e.clientX, e.clientY);

    if (this.shiftMenuOpen) {
      for (const br of this.shiftBtnRects) {
        if (br.dir !== 'cancel' && br.dir !== 'confirm' && this.hitRect(p.x, p.y, br)) {
          if (this.selectedShiftDir !== br.dir) {
            this.selectedShiftDir = br.dir;
            this.shiftPreview = this.sim.previewGravityShift(br.dir);
          }
          return;
        }
      }
      return;
    }

    const cell = this.cellAtWorld(p.x, p.y);
    this.hoverCell = cell;
    if (e.pointerType === 'mouse' && cell) {
      const c = getCell(this.sim.state, cell.col, cell.row);
      if (c && (c.kind === 'empty' || c.kind === 'tile')) {
        if (!this.selectedCell || this.selectedCell.col !== cell.col || this.selectedCell.row !== cell.row) {
          this.updatePreviewForCell(cell.col, cell.row);
          this.emitHud();
        }
      }
    }
  }

  private handlePointerDown(e: PointerEvent): void {
    if (!this.canvasCtrl || this.animating || this.sim.state.phase !== 'play') return;
    sound.unlock();
    const p = this.canvasCtrl.toWorld(e.clientX, e.clientY);

    // 1. Shift direction picker overlay hits
    if (this.shiftMenuOpen) {
      for (const br of this.shiftBtnRects) {
        if (!this.hitRect(p.x, p.y, br)) continue;
        if (br.dir === 'cancel') {
          sound.tap();
          this.shiftMenuOpen = false;
          this.selectedShiftDir = null;
          this.shiftPreview = null;
          this.emitHud();
          return;
        }
        if (br.dir === 'confirm') {
          if (this.selectedShiftDir) {
            this.commitShift(this.selectedShiftDir);
          }
          return;
        }
        // Direction arrow: tap once to preview, tap same direction again to execute!
        if (this.selectedShiftDir === br.dir) {
          this.commitShift(br.dir);
        } else {
          sound.tap();
          this.selectedShiftDir = br.dir;
          this.shiftPreview = this.sim.previewGravityShift(br.dir);
          this.emitHud();
        }
        return;
      }
      return;
    }

    // 2. Hand tray card hits
    for (const cr of this.cardRects) {
      if (this.hitRect(p.x, p.y, cr)) {
        sound.tap();
        this.selectedHandIndex = cr.index;
        if (this.selectedCell) {
          this.updatePreviewForCell(this.selectedCell.col, this.selectedCell.row);
        }
        this.emitHud();
        return;
      }
    }

    // 3. Board socket hits
    const hit = this.cellAtWorld(p.x, p.y);
    if (!hit) return;

    const cell = getCell(this.sim.state, hit.col, hit.row);
    if (!cell || cell.kind === 'stone' || cell.kind === 'threat') {
      if (cell?.kind === 'threat') {
        const pt = this.cellCenter(hit.col, hit.row);
        this.floatLabel(pt.x, pt.y - 18, 'SEAL', PALETTE.terra, 11, 0.55, PALETTE.white);
      }
      return;
    }

    if (this.selectedHandIndex < 0 && this.sim.state.hand.length > 0) {
      this.selectedHandIndex = 0;
    }

    // Tap same selected cell again to fire!
    if (
      this.selectedCell &&
      this.selectedCell.col === hit.col &&
      this.selectedCell.row === hit.row &&
      this.currentPreview?.valid
    ) {
      this.commitPlacement();
      return;
    }

    if (this.updatePreviewForCell(hit.col, hit.row)) {
      sound.tap();
      this.emitHud();
    }
  }

  private handleKeyDown(e: KeyboardEvent): void {
    if (this.animating || this.sim.state.phase !== 'play') return;
    if (e.key === '1' || e.key === '2' || e.key === '3') {
      const idx = Number(e.key) - 1;
      if (idx < this.sim.state.hand.length) {
        sound.unlock();
        sound.tap();
        this.shiftMenuOpen = false;
        this.selectedHandIndex = idx;
        if (this.selectedCell) {
          this.updatePreviewForCell(this.selectedCell.col, this.selectedCell.row);
        }
        this.emitHud();
      }
    } else if (e.key === 'Escape' && this.shiftMenuOpen) {
      this.shiftMenuOpen = false;
      this.selectedShiftDir = null;
      this.shiftPreview = null;
      this.emitHud();
    } else if ((e.key === ' ' || e.key === 'Enter') && !this.paused) {
      if (this.shiftMenuOpen && this.selectedShiftDir) {
        e.preventDefault();
        sound.unlock();
        this.commitShift(this.selectedShiftDir);
      } else if (this.selectedCell && this.currentPreview?.valid) {
        e.preventDefault();
        sound.unlock();
        this.commitPlacement();
      }
    } else if (this.shiftMenuOpen) {
      const map: Record<string, ShiftDir> = {
        ArrowUp: 'up',
        ArrowDown: 'down',
        ArrowLeft: 'left',
        ArrowRight: 'right',
        w: 'up',
        s: 'down',
        a: 'left',
        d: 'right',
      };
      const dir = map[e.key];
      if (dir) {
        e.preventDefault();
        this.selectedShiftDir = dir;
        this.shiftPreview = this.sim.previewGravityShift(dir);
        sound.tap();
        this.emitHud();
      }
    }
  }

  private hitRect(x: number, y: number, r: { x: number; y: number; w: number; h: number }): boolean {
    return x >= r.x && x <= r.x + r.w && y >= r.y && y <= r.y + r.h;
  }

  // ── Action commits & Snapshot-based Event Choreography ────────────────────────

  private commitPlacement(): void {
    if (this.animating || !this.selectedCell || this.selectedHandIndex < 0) return;
    const { col, row } = this.selectedCell;
    const res = this.sim.placeTile(this.selectedHandIndex, col, row);
    if (!res.ok) return;

    this.hasPlacedOnce = true;
    this.selectedCell = null;
    this.currentPreview = null;
    this.bestHints = { byHand: {}, bestHandIndex: -1 };
    this.playChoreography(res.snapshotBefore, res.events, res.chain, Boolean(res.bonusAction));
  }

  private commitShift(dir: ShiftDir): void {
    if (this.animating) return;
    const res = this.sim.applyGravityShift(dir);
    if (!res.ok) return;

    this.shiftMenuOpen = false;
    this.selectedShiftDir = null;
    this.shiftPreview = null;
    this.selectedCell = null;
    this.currentPreview = null;
    this.bestHints = { byHand: {}, bestHandIndex: -1 };
    this.playChoreography(res.snapshotBefore, res.events, res.chain, false);
  }

  private playChoreography(
    snapshotBefore: CascadeState,
    events: CascadeEvent[],
    maxChain: number,
    bonusAction: boolean
  ): void {
    this.clearTimers();
    this.animating = true;
    // CRITICAL AUDIT FIX: render from pre-action snapshot so nothing snaps before its beat!
    this.animBoard = cloneState(snapshotBefore);
    this.emitHud();

    if (maxChain >= 3) {
      this.floatLabel(
        WORLD_W / 2,
        this.boardMetrics.trayY - 12,
        `CHAIN ×${maxChain}`,
        PALETTE.white,
        12,
        0.95,
        maxChain >= 5 ? PALETTE.terra : PALETTE.ochre
      );
    }
    if (bonusAction) {
      this.floatLabel(
        WORLD_W / 2,
        this.boardMetrics.trayY + 8,
        'BONUS ACTION!',
        PALETTE.white,
        11,
        1.0,
        PALETTE.cobalt
      );
    }

    if (!events.length) {
      this.finishChoreography();
      return;
    }

    // Group events into crisp dynamic-paced waves (NO 1200ms hard cut!)
    const maxChainWave = events.reduce((m, e) => {
      if ('chain' in e && typeof e.chain === 'number') return Math.max(m, e.chain);
      return m;
    }, 1);

    const hasEot = events.some((e) => ('isEot' in e && e.isEot) || e.type === 'tileDecay');
    const hasTicks = events.some((e) => e.type === 'threatTick' || e.type === 'shieldHit');
    const hasSpawnOrClear = events.some((e) => e.type === 'waveSpawn' || e.type === 'stageClear');

    const totalWaves = maxChainWave + (hasEot ? 1 : 0) + (hasTicks ? 1 : 0) + (hasSpawnOrClear ? 1 : 0);
    // Dynamic pacing: readable on short chains, brisk & complete on giant chains!
    const stepMs =
      totalWaves <= 3 ? 135 : totalWaves <= 6 ? 105 : Math.max(46, Math.round(740 / totalWaves));

    // Suppress -dmg float when threat shatters in the same chain step
    const shatterStepKeys = new Set<string>();
    for (const ev of events) {
      if (ev.type === 'threatShatter') {
        shatterStepKeys.add(`${ev.col},${ev.row},${ev.chain},${Boolean(ev.isEot)}`);
      }
    }

    let maxDelay = 180;
    for (const ev of events) {
      let delay = 0;
      if (ev.type === 'place' || ev.type === 'tileMove') {
        delay = 0;
      } else if (ev.type === 'tileDecay') {
        delay = maxChainWave * stepMs + 50;
      } else if (ev.type === 'threatTick' || ev.type === 'shieldHit') {
        delay = (maxChainWave + (hasEot ? 1 : 0)) * stepMs + (ev.type === 'shieldHit' ? 90 : 40);
      } else if (ev.type === 'waveSpawn' || ev.type === 'stageClear') {
        delay = (maxChainWave + (hasEot ? 1 : 0) + (hasTicks ? 1 : 0)) * stepMs + 100;
      } else if (ev.type === 'shieldRepair') {
        delay = (maxChainWave + (hasEot ? 1 : 0) + (hasTicks ? 1 : 0)) * stepMs + 120;
      } else {
        const isEot = 'isEot' in ev && Boolean(ev.isEot);
        const c = 'chain' in ev && typeof ev.chain === 'number' ? Math.max(1, ev.chain) : 1;
        const base = isEot ? maxChainWave * stepMs : (c - 1) * stepMs;
        if (ev.type === 'pulse' || ev.type === 'linkPulse') delay = base + 12;
        else if (ev.type === 'relay' || ev.type === 'reflect') delay = base + 30;
        else if (ev.type === 'threatHit') delay = base + 42;
        else if (ev.type === 'threatShatter') delay = base + 62;
        else delay = base + 22;
      }

      if (delay > maxDelay) maxDelay = delay;
      const tid = window.setTimeout(() => {
        this.applyEventBeat(ev, shatterStepKeys);
      }, delay);
      this.scheduledTimers.push(tid);
    }

    const doneTid = window.setTimeout(() => {
      this.finishChoreography();
    }, maxDelay + 240);
    this.scheduledTimers.push(doneTid);
  }

  private applyEventBeat(ev: CascadeEvent, shatterStepKeys: Set<string>): void {
    const board = this.animBoard;
    const now = performance.now();
    if (!board) return;

    switch (ev.type) {
      case 'place': {
        sound.step();
        const cell = getCell(board, ev.col, ev.row);
        const def = TILE_MAP[ev.tileId];
        if (cell && def) {
          cell.kind = 'tile';
          cell.tile = {
            uid: -1,
            id: ev.tileId,
            durability: def.durability,
            maxDurability: def.durability,
          };
        }
        const pt = this.cellCenter(ev.col, ev.row);
        this.particles.ring(pt.x, pt.y, 10, this.boardMetrics.cellSize * 0.65, PALETTE.cobalt, 0.3, 2.8);
        this.cellFlashes.set(`${ev.col},${ev.row}`, { color: 'rgba(253,251,247,0.85)', born: now, dur: 220 });
        break;
      }
      case 'tileMove': {
        const src = getCell(board, ev.fromCol, ev.fromRow);
        const dst = getCell(board, ev.toCol, ev.toRow);
        if (src && src.kind === 'tile' && src.tile) {
          const moving = src.tile;
          src.kind = 'empty';
          src.tile = null;
          if (dst) {
            dst.kind = 'tile';
            dst.tile = moving;
          }
          this.tileLerps.push({
            uid: ev.uid,
            tileId: ev.tileId,
            fromCol: ev.fromCol,
            fromRow: ev.fromRow,
            toCol: ev.toCol,
            toRow: ev.toRow,
            born: now,
            dur: 175,
          });
        }
        break;
      }
      case 'pulse': {
        this.activePulses.push({
          fromCol: ev.fromCol,
          fromRow: ev.fromRow,
          toCol: ev.toCol,
          toRow: ev.toRow,
          color: ev.superburst ? PALETTE.terra : ev.isEot ? PALETTE.sage : chainColor(ev.chain, ev.amped),
          born: now,
          dur: 280,
          wrapped: ev.wrapped,
          amped: ev.amped,
          isEot: Boolean(ev.isEot),
          superburst: Boolean(ev.superburst),
          isLink: false,
        });
        break;
      }
      case 'linkPulse': {
        this.activePulses.push({
          fromCol: ev.fromCol,
          fromRow: ev.fromRow,
          toCol: ev.toCol,
          toRow: ev.toRow,
          color: PALETTE.plum,
          born: now,
          dur: 320,
          wrapped: false,
          amped: false,
          isEot: false,
          superburst: false,
          isLink: true,
        });
        break;
      }
      case 'relay': {
        sound.chain(Math.min(9, ev.chain - 1));
        const cell = getCell(board, ev.col, ev.row);
        if (cell?.tile && ev.mirrorFlip !== undefined) {
          cell.tile.mirrorFlip = ev.mirrorFlip;
        }
        const pt = this.cellCenter(ev.col, ev.row);
        const col = chainColor(ev.chain, false);
        this.particles.ring(pt.x, pt.y, 8, this.boardMetrics.cellSize * 0.68, col, 0.34, 3);
        this.floatLabel(pt.x, pt.y - 10, `×${ev.chain}`, PALETTE.white, 10, 0.56, col);
        break;
      }
      case 'reflect': {
        sound.bounce(Math.min(9, ev.chain - 1));
        const pt = this.cellCenter(ev.col, ev.row);
        this.particles.ring(pt.x, pt.y, 10, this.boardMetrics.cellSize * 0.72, PALETTE.cobalt, 0.36, 3.2);
        this.floatLabel(pt.x, pt.y - 16, 'BOUNCE!', PALETTE.white, 9.5, 0.62, PALETTE.cobalt);
        break;
      }
      case 'threatHit': {
        sound.impact(0.7 + Math.min(1.2, ev.dmg * 0.25));
        const cell = getCell(board, ev.col, ev.row);
        if (cell?.threat) {
          cell.threat.hp = Math.max(0, ev.remainingHp);
          if (ev.delayed) cell.threat.countdown = Math.min(7, cell.threat.countdown + 1);
        }
        this.cellShakes.set(`${ev.col},${ev.row}`, { born: now, dur: 220, amp: ev.killed ? 6.5 : 4 });
        this.cellFlashes.set(`${ev.col},${ev.row}`, { color: 'rgba(255,255,255,0.72)', born: now, dur: 160 });
        const pt = this.cellCenter(ev.col, ev.row);
        const stepKey = `${ev.col},${ev.row},${ev.chain},${Boolean(ev.isEot)}`;
        if (!ev.killed && !shatterStepKeys.has(stepKey)) {
          this.floatLabel(
            pt.x,
            pt.y - 12,
            ev.delayed ? `-${ev.dmg} +1CD` : `-${ev.dmg}`,
            PALETTE.terraDark,
            11,
            0.62,
            PALETTE.white
          );
        }
        this.particles.burst(pt.x, pt.y, ev.source === 'link' ? PALETTE.plum : PALETTE.terra, ev.killed ? 12 : 6, 125, 3, 0.38);
        break;
      }
      case 'threatShatter': {
        sound.shatter();
        this.hitstop.trigger(32);
        this.screenShake.trigger(3.4);
        const cell = getCell(board, ev.col, ev.row);
        if (cell && cell.kind === 'threat') {
          cell.kind = 'empty';
          cell.threat = null;
        }
        const pt = this.cellCenter(ev.col, ev.row);
        this.particles.ring(pt.x, pt.y, 12, this.boardMetrics.cellSize * 0.92, PALETTE.ochre, 0.42, 3.6);
        this.particles.burst(pt.x, pt.y, PALETTE.gold, 14, 155, 3.6, 0.48);
        this.floatLabel(pt.x, pt.y - 12, 'SHATTER!', PALETTE.white, 10.5, 0.72, PALETTE.terra);
        break;
      }
      case 'modTrigger': {
        sound.modTrigger();
        const pt = this.cellCenter(ev.col, ev.row);
        this.particles.ring(pt.x, pt.y, 8, this.boardMetrics.cellSize * 0.62, PALETTE.ochre, 0.32, 2.4);
        this.floatLabel(pt.x, pt.y - 18, ev.label, PALETTE.white, 9.5, 0.66, PALETTE.sage);
        break;
      }
      case 'tileDecay': {
        const cell = getCell(board, ev.col, ev.row);
        if (cell?.tile) {
          if (ev.expired) {
            const pt = this.cellCenter(ev.col, ev.row);
            this.particles.burst(pt.x, pt.y, PALETTE.inkMuted, 8, 85, 2.6, 0.35);
            cell.kind = 'empty';
            cell.tile = null;
          } else {
            cell.tile.durability = ev.newDurability;
          }
        }
        break;
      }
      case 'threatTick': {
        const cell = getCell(board, ev.col, ev.row);
        if (cell?.threat) {
          cell.threat.countdown = ev.newCountdown;
        }
        break;
      }
      case 'shieldHit': {
        sound.hurt();
        this.screenShake.trigger(5.2);
        const pt = this.cellCenter(ev.col, ev.row);
        this.particles.ring(pt.x, pt.y, 12, this.boardMetrics.cellSize * 1.15, PALETTE.terra, 0.42, 3.5);
        if (ev.cozySaved) {
          this.floatLabel(pt.x, pt.y - 14, 'COZY GUARD', PALETTE.white, 9.5, 0.75, PALETTE.sage);
        }
        break;
      }
      case 'waveSpawn': {
        for (const t of ev.threats) {
          const cell = getCell(board, t.col, t.row);
          if (cell) {
            cell.kind = 'threat';
            cell.tile = null;
            cell.threat = {
              id: t.id,
              hp: t.hp,
              maxHp: t.maxHp,
              countdown: t.countdown,
              resetCd: t.resetCd,
              fast: t.fast,
              isBoss: t.isBoss,
              variant: t.variant,
              linkGroup: t.linkGroup,
            };
          }
          const pt = this.cellCenter(t.col, t.row);
          this.particles.ring(pt.x, pt.y, 4, this.boardMetrics.cellSize * 0.65, PALETTE.terra, 0.34, 2.6);
        }
        break;
      }
      case 'stageClear': {
        sound.stageClear();
        this.particles.confetti(WORLD_W / 2, this.boardMetrics.trayY + this.boardMetrics.trayH * 0.4, [
          PALETTE.gold,
          PALETTE.sage,
          PALETTE.cobalt,
          PALETTE.terra,
          PALETTE.plum,
        ], 30);
        break;
      }
      default:
        break;
    }
  }

  private finishChoreography(): void {
    this.animating = false;
    this.animBoard = null;
    this.tileLerps = [];

    const st = this.sim.state;
    if (st.hand.length > 0) {
      this.selectedHandIndex = clamp(this.selectedHandIndex, 0, st.hand.length - 1);
    } else {
      this.selectedHandIndex = -1;
    }

    this.computeMetrics();
    this.recomputeBestHints();
    this.emitHud();
    this.checkModalPhase();
  }

  // ── Loop & Rendering ──────────────────────────────────────────────────────────

  private update(dt: number): void {
    if (this.hitstop.consume(dt)) {
      return;
    }
    this.elapsed += dt;
    this.particles.update(dt);
    this.screenShake.update(dt);
  }

  private render(): void {
    const ctrl = this.canvasCtrl;
    if (!ctrl) return;
    const ctx = ctrl.ctx;
    const now = performance.now();

    this.computeMetrics();

    // Clear with warm paper canvas backdrop
    ctx.fillStyle = PALETTE.paper;
    ctx.fillRect(0, 0, WORLD_W, WORLD_H);

    // Subtle top ceramic strip (y: 0..34)
    this.drawTopStrip(ctx);

    ctx.save();
    ctx.translate(this.screenShake.x, this.screenShake.y);

    const st = this.getDisplayState();
    const m = this.boardMetrics;

    // Recessed ceramic board frame
    drawArenaSurface(ctx, m.trayX, m.trayY, m.trayW, m.trayH, 18);

    // Recessed sockets & golden ×2 amps
    for (const cell of st.cells) {
      this.drawSocket(ctx, cell, now);
    }

    // Linked Seal tethers (drawn beneath pieces for crisp readability)
    this.drawLinkTethers(ctx, st, now);

    // Track UIDs currently mid-lerp so we don't double-draw them at dest
    const lerpingUids = new Set<number>();
    for (let i = this.tileLerps.length - 1; i >= 0; i--) {
      if (now - this.tileLerps[i].born >= this.tileLerps[i].dur) {
        this.tileLerps.splice(i, 1);
      } else {
        lerpingUids.add(this.tileLerps[i].uid);
      }
    }

    // Pieces
    for (const cell of st.cells) {
      if (cell.kind === 'stone') {
        this.drawStone(ctx, cell);
      } else if (cell.kind === 'tile' && cell.tile) {
        if (!lerpingUids.has(cell.tile.uid)) {
          const isTarget =
            !this.animating &&
            !this.shiftMenuOpen &&
            this.selectedCell?.col === cell.col &&
            this.selectedCell?.row === cell.row;
          this.drawTileAt(ctx, cell.col, cell.row, cell.tile.id, cell.tile.durability, cell.amp, Boolean(cell.tile.mirrorFlip), now, isTarget);
        }
      } else if (cell.kind === 'threat' && cell.threat) {
        this.drawThreat(ctx, cell, now);
      }
    }

    // Mid-lerp sliding tiles (MAGNET / GRAVITY_SHIFT)
    for (const lr of this.tileLerps) {
      const t = easeOutCubic((now - lr.born) / lr.dur);
      const col = lerp(lr.fromCol, lr.toCol, t);
      const row = lerp(lr.fromRow, lr.toRow, t);
      this.drawTileAt(ctx, col, row, lr.tileId, -1, false, false, now, false);
    }

    // Live preview web (placement OR shift preview)
    if (!this.animating && this.shiftMenuOpen && this.shiftPreview?.valid) {
      this.drawPulseWeb(ctx, this.shiftPreview.segments, this.shiftPreview.linkEdges, now);
      this.drawShiftGhostArrows(ctx, this.shiftPreview);
    } else if (!this.animating && !this.shiftMenuOpen && this.currentPreview?.valid) {
      this.drawPlacementPreview(ctx, this.currentPreview, now);
    }

    // Flash overlays
    for (const [key, fl] of this.cellFlashes.entries()) {
      const age = now - fl.born;
      if (age >= fl.dur) {
        this.cellFlashes.delete(key);
        continue;
      }
      const [c, r] = key.split(',').map(Number);
      const cr = this.cellRect(c, r);
      ctx.save();
      ctx.globalAlpha = 1 - age / fl.dur;
      ctx.fillStyle = fl.color;
      roundedRectPath(ctx, cr.x, cr.y, cr.w, cr.h, 11);
      ctx.fill();
      ctx.restore();
    }

    // Active traveling pulses
    this.drawActivePulses(ctx, now);

    // Particles (rings, sparks, confetti, floating labels)
    this.particles.draw(ctx);

    // 4-Way Gravity Shift directional picker overlay inside board
    if (this.shiftMenuOpen && !this.animating) {
      this.drawShiftOverlay(ctx);
    }

    ctx.restore();

    // 3-Tile Hand Tray inside lower 120px (y: 434..554)
    this.drawHandTray(ctx, st, now);
  }

  private drawTopStrip(ctx: CanvasRenderingContext2D): void {
    const st = this.sim.state;
    const seals = livingThreats(st).length;
    const leftText = st.totalWaves > 1 ? `WAVE ${st.wave}/${st.totalWaves}` : st.cols === 4 && st.rows === 5 ? '4×5 TRAY' : '4×4 TRAY';
    drawFloatingPill(ctx, 56, 17, leftText, PALETTE.tray, PALETTE.inkSoft, 9, PALETTE.lineStrong);

    if (st.bonusActionReady) {
      drawFloatingPill(ctx, WORLD_W / 2, 17, 'BONUS ACT!', PALETTE.cobalt, PALETTE.white, 9.5);
    } else if (st.stats.bestChain >= 2) {
      drawFloatingPill(ctx, WORLD_W / 2, 17, `BEST ×${st.stats.bestChain}`, PALETTE.ochreSoft, '#8C610B', 9, PALETTE.ochre);
    } else {
      drawFloatingPill(ctx, WORLD_W / 2, 17, `${seals} ${seals === 1 ? 'SEAL' : 'SEALS'}`, PALETTE.terraSoft, PALETTE.terraDark, 9);
    }

    drawFloatingPill(ctx, WORLD_W - 56, 17, `BAG ${st.bag.length} (${st.drawPile.length})`, PALETTE.tray, PALETTE.inkSoft, 9, PALETTE.lineStrong);
  }

  private drawSocket(ctx: CanvasRenderingContext2D, cell: CascadeCell, now: number): void {
    const r = this.cellRect(cell.col, cell.row);
    const rad = Math.max(9, Math.round(r.w * 0.18));

    ctx.save();
    ctx.fillStyle = cell.amp ? 'rgba(217, 155, 38, 0.22)' : '#DDD4C3';
    roundedRectPath(ctx, r.x, r.y, r.w, r.h, rad);
    ctx.fill();
    ctx.strokeStyle = cell.amp ? 'rgba(140, 97, 11, 0.42)' : 'rgba(30, 36, 43, 0.1)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    if (cell.amp) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.004 + cell.col + cell.row);
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = `rgba(217, 155, 38, ${0.5 + pulse * 0.35})`;
      ctx.lineWidth = 1.5;
      roundedRectPath(ctx, r.x + 3.5, r.y + 3.5, r.w - 7, r.h - 7, Math.max(6, rad - 3));
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = '#8C610B';
      ctx.font = `800 ${Math.max(10, Math.round(r.w * 0.2))}px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('×2', r.x + r.w / 2, r.y + r.h / 2 + (cell.kind === 'tile' ? -r.h * 0.28 : 0));
    }

    if (
      !this.animating &&
      !this.shiftMenuOpen &&
      this.selectedHandIndex >= 0 &&
      (cell.kind === 'empty' || cell.kind === 'tile')
    ) {
      const isSelected = this.selectedCell?.col === cell.col && this.selectedCell?.row === cell.row;
      const hintForHand = this.bestHints.byHand[this.selectedHandIndex];
      const isBest =
        hintForHand &&
        hintForHand.move.col === cell.col &&
        hintForHand.move.row === cell.row &&
        !isSelected;

      if (isSelected) {
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 2.6;
        roundedRectPath(ctx, r.x + 1, r.y + 1, r.w - 2, r.h - 2, rad);
        ctx.stroke();
      } else if (isBest) {
        const glow = 0.5 + 0.5 * Math.sin(now * 0.004);
        ctx.save();
        ctx.fillStyle = `rgba(229, 169, 59, ${0.12 + glow * 0.14})`;
        roundedRectPath(ctx, r.x + 1, r.y + 1, r.w - 2, r.h - 2, rad);
        ctx.fill();
        ctx.strokeStyle = `rgba(217, 155, 38, ${0.55 + glow * 0.35})`;
        ctx.lineWidth = 2;
        ctx.setLineDash([5, 3]);
        roundedRectPath(ctx, r.x + 2, r.y + 2, r.w - 4, r.h - 4, rad - 1);
        ctx.stroke();
        ctx.restore();
      }
    }
    ctx.restore();
  }

  private drawLinkTethers(ctx: CanvasRenderingContext2D, st: CascadeState, now: number): void {
    const groups = new Map<number, CascadeCell[]>();
    for (const c of st.cells) {
      if (c.kind === 'threat' && c.threat?.linkGroup !== undefined) {
        const arr = groups.get(c.threat.linkGroup) ?? [];
        arr.push(c);
        groups.set(c.threat.linkGroup, arr);
      }
    }
    const dashOffset = -(now * 0.03) % 16;
    for (const pair of groups.values()) {
      if (pair.length < 2) continue;
      const a = this.cellCenter(pair[0].col, pair[0].row);
      const b = this.cellCenter(pair[1].col, pair[1].row);
      ctx.save();
      ctx.strokeStyle = 'rgba(137, 91, 135, 0.28)';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      ctx.strokeStyle = PALETTE.plum;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([5, 5]);
      ctx.lineDashOffset = dashOffset;
      ctx.beginPath();
      ctx.moveTo(a.x, a.y);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
      ctx.restore();
    }
  }

  private drawStone(ctx: CanvasRenderingContext2D, cell: CascadeCell): void {
    const r = this.cellRect(cell.col, cell.row);
    const pad = 2.5;
    const x = r.x + pad;
    const y = r.y + pad;
    const w = r.w - pad * 2;
    const h = r.h - pad * 2;
    const rad = Math.max(8, Math.round(r.w * 0.16));

    drawRoundedRect(ctx, x, y + 3, w, h - 2, rad, '#4F4A42', PALETTE.ink, 1.4, 0);
    drawRoundedRect(ctx, x, y, w, h - 3, rad, '#7B766C', PALETTE.ink, 1.8, 0);
    ctx.save();
    ctx.strokeStyle = 'rgba(255,255,255,0.22)';
    ctx.lineWidth = 1.4;
    roundedRectPath(ctx, x + 5, y + 5, w - 10, h - 13, Math.max(4, rad - 4));
    ctx.stroke();
    ctx.strokeStyle = 'rgba(30,36,43,0.22)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.3, y + h * 0.6);
    ctx.lineTo(x + w * 0.46, y + h * 0.34);
    ctx.moveTo(x + w * 0.56, y + h * 0.56);
    ctx.lineTo(x + w * 0.68, y + h * 0.36);
    ctx.stroke();
    ctx.restore();
  }

  private drawTileAt(
    ctx: CanvasRenderingContext2D,
    col: number,
    row: number,
    tileId: TileId,
    durability: number,
    amp: boolean,
    mirrorFlip: boolean,
    now: number,
    isSelectedReplace: boolean
  ): void {
    const def = TILE_MAP[tileId];
    const color = def?.color ?? PALETTE.ink;
    const r = this.cellRect(col, row);
    const pad = 2;
    const x = r.x + pad;
    const y = r.y + pad;
    const w = r.w - pad * 2;
    const h = r.h - pad * 2;
    const rad = Math.max(9, Math.round(r.w * 0.17));

    ctx.save();
    // Base bevel shadow
    ctx.fillStyle = PALETTE.shadowStrong;
    roundedRectPath(ctx, x, y + 3, w, h - 2, rad);
    ctx.fill();

    // Ivory ceramic domino body with crisp #1E242B ink outline
    const stroke = isSelectedReplace || amp ? PALETTE.ochre : PALETTE.ink;
    drawRoundedRect(ctx, x, y, w, h - 3, rad, PALETTE.card, stroke, isSelectedReplace || amp ? 2.4 : 2.0, 0);

    // Subtle colored wash behind glyph
    ctx.save();
    ctx.globalAlpha = 0.1;
    ctx.fillStyle = color;
    roundedRectPath(ctx, x + 4, y + 4, w - 8, h - 11, Math.max(5, rad - 4));
    ctx.fill();
    ctx.restore();

    // Crisp geometric pattern glyph (flips MIRROR visibly when mirrorFlip is true!)
    this.drawTileGlyph(ctx, tileId, x + w / 2, y + (h - 3) / 2, Math.min(w, h) * 0.27, color, mirrorFlip);

    if (amp) {
      drawRoundedRect(ctx, x + 3.5, y + 3.5, 19, 13, 4, PALETTE.ochre);
      ctx.fillStyle = PALETTE.white;
      ctx.font = `800 8.5px ${FONT_MONO}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('×2', x + 13, y + 10);
    }

    // Durability pips (bottom-right)
    if (durability > 0) {
      const maxDots = Math.min(6, durability);
      const dotR = maxDots >= 6 ? 2.1 : 2.5;
      const dotGap = dotR * 2.35;
      const dotY = y + h - 8.5;
      const startX = x + w - 7 - (maxDots - 1) * dotGap;
      for (let i = 0; i < maxDots; i++) {
        ctx.beginPath();
        ctx.arc(startX + i * dotGap, dotY, dotR, 0, Math.PI * 2);
        ctx.fillStyle = durability <= 1 ? PALETTE.terra : PALETTE.inkSoft;
        ctx.fill();
      }
    }

    // Preview relay badge when highlighted
    if (!this.animating && !this.shiftMenuOpen && this.currentPreview?.valid) {
      const hit = this.currentPreview.relayNodes.find((n) => n.col === col && n.row === row);
      if (hit) {
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);
        const badgeCol = chainColor(hit.chain, amp);
        ctx.strokeStyle = badgeCol;
        ctx.lineWidth = 2.8;
        ctx.globalAlpha = 0.72 + pulse * 0.28;
        roundedRectPath(ctx, x - 1, y - 1, w + 2, h - 1, rad + 1);
        ctx.stroke();
        ctx.globalAlpha = 1;

        const bx = x + w - 9;
        const by = y + 9;
        ctx.fillStyle = PALETTE.white;
        ctx.beginPath();
        ctx.arc(bx, by, 10.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = badgeCol;
        ctx.beginPath();
        ctx.arc(bx, by, 8.8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = PALETTE.white;
        ctx.font = `800 8.5px ${FONT_MONO}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`×${hit.chain}`, bx, by + 0.5);
      }
    }

    ctx.restore();
  }

  private drawTileGlyph(
    ctx: CanvasRenderingContext2D,
    tileId: TileId,
    cx: number,
    cy: number,
    radius: number,
    color: string,
    mirrorFlip = false
  ): void {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const r = radius;
    const lw = Math.max(2.1, r * 0.2);
    ctx.lineWidth = lw;

    switch (tileId) {
      case 'CROSS':
        ctx.beginPath();
        ctx.moveTo(0, -r);
        ctx.lineTo(0, r);
        ctx.moveTo(-r, 0);
        ctx.lineTo(r, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'DIAG':
        ctx.beginPath();
        ctx.moveTo(-r * 0.8, -r * 0.8);
        ctx.lineTo(r * 0.8, r * 0.8);
        ctx.moveTo(r * 0.8, -r * 0.8);
        ctx.lineTo(-r * 0.8, r * 0.8);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.23, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'ROW':
      case 'BEAM_H':
        ctx.beginPath();
        ctx.moveTo(-r * 1.0, 0);
        ctx.lineTo(r * 1.0, 0);
        ctx.stroke();
        if (tileId === 'BEAM_H') {
          ctx.lineWidth = Math.max(1.7, lw * 0.72);
          ctx.beginPath();
          ctx.moveTo(-r * 0.68, -r * 0.34);
          ctx.lineTo(-r * 1.02, 0);
          ctx.lineTo(-r * 0.68, r * 0.34);
          ctx.moveTo(r * 0.68, -r * 0.34);
          ctx.lineTo(r * 1.02, 0);
          ctx.lineTo(r * 0.68, r * 0.34);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(-r * 0.88, 0, r * 0.16, 0, Math.PI * 2);
          ctx.arc(r * 0.88, 0, r * 0.16, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      case 'COL':
      case 'BEAM_V':
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.0);
        ctx.lineTo(0, r * 1.0);
        ctx.stroke();
        if (tileId === 'BEAM_V') {
          ctx.lineWidth = Math.max(1.7, lw * 0.72);
          ctx.beginPath();
          ctx.moveTo(-r * 0.34, -r * 0.68);
          ctx.lineTo(0, -r * 1.02);
          ctx.lineTo(r * 0.34, -r * 0.68);
          ctx.moveTo(-r * 0.34, r * 0.68);
          ctx.lineTo(0, r * 1.02);
          ctx.lineTo(r * 0.34, r * 0.68);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(0, -r * 0.88, r * 0.16, 0, Math.PI * 2);
          ctx.arc(0, r * 0.88, r * 0.16, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      case 'PRISM':
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.9);
        ctx.lineTo(r * 0.9, r * 0.75);
        ctx.lineTo(-r * 0.9, r * 0.75);
        ctx.closePath();
        ctx.stroke();
        ctx.globalAlpha = 0.25;
        ctx.fill();
        ctx.globalAlpha = 1;
        break;
      case 'MIRROR':
        if (mirrorFlip) ctx.scale(-1, 1);
        ctx.lineWidth = lw * 1.3;
        ctx.beginPath();
        ctx.moveTo(-r * 0.82, r * 0.82);
        ctx.lineTo(r * 0.82, -r * 0.82);
        ctx.stroke();
        ctx.lineWidth = Math.max(1.4, lw * 0.6);
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.moveTo(-r * 0.5, -r * 0.5);
        ctx.lineTo(r * 0.05, -r * 0.5);
        ctx.moveTo(r * 0.5, r * 0.5);
        ctx.lineTo(r * 0.5, -r * 0.05);
        ctx.stroke();
        break;
      case 'MAGNET':
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = Math.max(1.7, lw * 0.78);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.84, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.84, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
        break;
      case 'ECHO_SEED':
        ctx.beginPath();
        ctx.arc(-r * 0.36, 0, r * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(r * 0.38, 0, r * 0.42, 0, Math.PI * 2);
        ctx.stroke();
        break;
      case 'FREEZE_RING':
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.94);
        ctx.lineTo(r * 0.88, 0);
        ctx.lineTo(0, r * 0.94);
        ctx.lineTo(-r * 0.88, 0);
        ctx.closePath();
        ctx.stroke();
        ctx.globalAlpha = 0.25;
        ctx.fill();
        ctx.globalAlpha = 1;
        break;
      case 'SPLITTER':
        ctx.beginPath();
        ctx.moveTo(-r * 0.76, -r * 0.76);
        ctx.lineTo(r * 0.76, r * 0.76);
        ctx.moveTo(r * 0.76, -r * 0.76);
        ctx.lineTo(-r * 0.76, r * 0.76);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.4, 0, Math.PI * 2);
        ctx.fillStyle = PALETTE.card;
        ctx.fill();
        ctx.stroke();
        break;
      case 'NOVA_RING':
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI * i) / 4;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r * 0.38, Math.sin(a) * r * 0.38);
          ctx.lineTo(Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'CONDUIT':
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.0);
        ctx.lineTo(0, -r * 0.42);
        ctx.moveTo(0, r * 0.42);
        ctx.lineTo(0, r * 1.0);
        ctx.moveTo(-r * 1.0, 0);
        ctx.lineTo(-r * 0.42, 0);
        ctx.moveTo(r * 0.42, 0);
        ctx.lineTo(r * 1.0, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.4, 0, Math.PI * 2);
        ctx.stroke();
        break;
    }
    ctx.restore();
  }

  private drawThreat(ctx: CanvasRenderingContext2D, cell: CascadeCell, now: number): void {
    const t = cell.threat;
    if (!t) return;
    const r = this.cellRect(cell.col, cell.row);
    let sx = 0;
    let sy = 0;
    const sh = this.cellShakes.get(`${cell.col},${cell.row}`);
    if (sh) {
      const age = now - sh.born;
      if (age < sh.dur) {
        const k = 1 - age / sh.dur;
        sx = Math.sin(now * 0.14) * sh.amp * k;
        sy = Math.cos(now * 0.17) * sh.amp * k * 0.6;
      } else {
        this.cellShakes.delete(`${cell.col},${cell.row}`);
      }
    }

    const cx = r.x + r.w / 2 + sx;
    const cy = r.y + r.h / 2 - 2 + sy;
    const baseR = r.w * (t.isBoss ? 0.42 : 0.37);
    const urgent = t.countdown <= 1;
    const breath = urgent ? 0.5 + 0.5 * Math.sin(now * 0.0045) : 0;

    ctx.save();
    ctx.translate(cx, cy);
    if (urgent) {
      ctx.scale(1 + breath * 0.03, 1 + breath * 0.03);
      ctx.beginPath();
      ctx.arc(0, 0, baseR + 5 + breath * 2.5, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(217, 155, 38, ${0.32 + breath * 0.25})`;
      ctx.lineWidth = 4;
      ctx.stroke();
    }

    const isReflector = t.variant === 'reflector';
    const isLinked = t.variant === 'linked';
    const bodyFill = t.isBoss
      ? PALETTE.boss
      : isReflector
      ? PALETTE.cobalt
      : isLinked
      ? PALETTE.plum
      : PALETTE.terra;
    const shadowFill = t.isBoss
      ? '#4A150E'
      : isReflector
      ? '#1E3C5C'
      : isLinked
      ? '#563655'
      : PALETTE.terraDark;

    // Shadow
    ctx.fillStyle = shadowFill;
    this.traceThreatShape(ctx, baseR, t.variant, 3);
    ctx.fill();

    // Body + Crisp Ink Outline
    ctx.fillStyle = bodyFill;
    this.traceThreatShape(ctx, baseR, t.variant, 0);
    ctx.fill();
    ctx.strokeStyle = PALETTE.ink;
    ctx.lineWidth = 2.0;
    ctx.lineJoin = 'round';
    ctx.stroke();

    // Distinct rim accents per Seal variant
    if (t.isBoss) {
      ctx.strokeStyle = PALETTE.gold;
      ctx.lineWidth = 2;
      this.traceThreatShape(ctx, baseR * 0.78, t.variant, 0);
      ctx.stroke();
    } else if (isReflector) {
      ctx.strokeStyle = PALETTE.white;
      ctx.lineWidth = 1.6;
      this.traceThreatShape(ctx, baseR * 0.76, t.variant, 0);
      ctx.stroke();
    } else if (isLinked) {
      ctx.strokeStyle = 'rgba(255,255,255,0.55)';
      ctx.lineWidth = 1.5;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 0.72, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Countdown numeral
    ctx.fillStyle = PALETTE.white;
    ctx.font = `800 ${Math.round(baseR * 1.05)}px ${FONT_DISPLAY}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(t.countdown), 0, 0);
    ctx.restore();

    // HP Pips or bar
    const pipY = r.y + r.h - 7.5;
    if (t.maxHp <= 7) {
      const pipR = Math.max(2.4, Math.min(3.3, r.w * 0.046));
      const gap = pipR * 2.35;
      const startX = r.x + r.w / 2 - ((t.maxHp - 1) * gap) / 2;
      for (let i = 0; i < t.maxHp; i++) {
        ctx.beginPath();
        ctx.arc(startX + i * gap, pipY, pipR, 0, Math.PI * 2);
        if (i < t.hp) {
          ctx.fillStyle = PALETTE.white;
          ctx.fill();
          ctx.strokeStyle = PALETTE.ink;
          ctx.lineWidth = 0.9;
          ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(30, 36, 43, 0.28)';
          ctx.fill();
        }
      }
    } else {
      const bw = r.w * 0.74;
      const bh = 5.5;
      const bx = r.x + (r.w - bw) / 2;
      drawRoundedRect(ctx, bx, pipY - bh / 2, bw, bh, 2.75, 'rgba(30,36,43,0.45)', PALETTE.ink, 1);
      const frac = clamp(t.hp / t.maxHp, 0, 1);
      if (frac > 0) {
        drawRoundedRect(ctx, bx + 0.5, pipY - bh / 2 + 0.5, Math.max(4, (bw - 1) * frac), bh - 1, 2.2, PALETTE.white);
      }
    }

    // Preview damage / SHATTER! ring directly on Seal
    const activePv = this.shiftMenuOpen ? this.shiftPreview : this.currentPreview;
    if (!this.animating && activePv?.valid) {
      const tp = activePv.threatPreview.find((p) => p.threatId === t.id);
      if (tp) {
        ctx.save();
        if (tp.killed) {
          const pulse2 = 0.5 + 0.5 * Math.sin(now * 0.008);
          ctx.strokeStyle = PALETTE.ochre;
          ctx.lineWidth = 3;
          ctx.setLineDash([5, 3]);
          roundedRectPath(ctx, r.x + 1, r.y + 1, r.w - 2, r.h - 2, 12);
          ctx.stroke();
          ctx.setLineDash([]);
          ctx.strokeStyle = `rgba(255,255,255,${0.65 + pulse2 * 0.35})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          ctx.arc(cx, cy, baseR + 2.5, 0, Math.PI * 2);
          ctx.stroke();
        }
        const label = tp.killed ? 'SHATTER!' : `-${tp.totalDmg}${tp.delayed ? ' +1' : ''}${tp.isEot ? '*' : ''}`;
        drawFloatingPill(
          ctx,
          r.x + r.w / 2,
          r.y + 4,
          label,
          tp.killed ? '#8C610B' : PALETTE.ink,
          PALETTE.white,
          9,
          PALETTE.white
        );
        ctx.restore();
      }
    }
  }

  private traceThreatShape(
    ctx: CanvasRenderingContext2D,
    r: number,
    variant: string,
    yOffset: number
  ): void {
    ctx.beginPath();
    if (variant === 'boss') {
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI * 2 * i) / 8 + Math.PI / 8;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r + yOffset;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    } else if (variant === 'fast' || variant === 'reflector') {
      ctx.moveTo(0, -r * 1.04 + yOffset);
      ctx.lineTo(r * 1.02, yOffset);
      ctx.lineTo(0, r * 1.04 + yOffset);
      ctx.lineTo(-r * 1.02, yOffset);
    } else {
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6 - Math.PI / 6;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r + yOffset;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
    }
    ctx.closePath();
  }

  private drawPlacementPreview(ctx: CanvasRenderingContext2D, pv: PlacementPreview, now: number): void {
    const cr = this.cellRect(pv.col, pv.row);
    const def = pv.tileId ? TILE_MAP[pv.tileId] : undefined;
    if (def && pv.tileId) {
      ctx.save();
      ctx.globalAlpha = 0.78;
      drawRoundedRect(ctx, cr.x + 3, cr.y + 3, cr.w - 6, cr.h - 6, 10, PALETTE.card, def.color, 2.2, 0);
      this.drawTileGlyph(ctx, pv.tileId, cr.x + cr.w / 2, cr.y + cr.h / 2, cr.w * 0.25, def.color, false);
      ctx.restore();
    }

    this.drawPulseWeb(ctx, pv.segments, pv.linkEdges, now);

    // Summary pill above preview cell (×N • K KO)
    if (pv.chainCount >= 2 || pv.totalDamage > 0 || pv.triggersBonus) {
      const parts: string[] = [];
      if (pv.chainCount >= 2) parts.push(`×${pv.chainCount}`);
      if (pv.totalKills > 0) parts.push(`${pv.totalKills} KO`);
      else if (pv.totalDamage > 0) parts.push(`${pv.totalDamage} DMG`);
      if (pv.triggersBonus) parts.push('+1 ACT');
      const bg = pv.chainCount >= 4 || pv.totalKills > 0 ? PALETTE.terra : pv.chainCount >= 2 ? '#8C610B' : PALETTE.cobalt;
      drawFloatingPill(
        ctx,
        cr.x + cr.w / 2,
        Math.max(this.boardMetrics.trayY + 8, cr.y - 12),
        parts.join(' • '),
        bg,
        PALETTE.white,
        10,
        PALETTE.white
      );
    }
  }

  private drawPulseWeb(
    ctx: CanvasRenderingContext2D,
    segments: PlacementPreview['segments'],
    linkEdges: PlacementPreview['linkEdges'],
    now: number
  ): void {
    ctx.save();
    ctx.lineCap = 'round';
    const dashOffset = -(now * 0.048) % 20;

    for (const seg of segments) {
      if (seg.wrapped) {
        const a = this.cellCenter(seg.toCol, seg.toRow);
        ctx.fillStyle = PALETTE.white;
        ctx.beginPath();
        ctx.arc(a.x, a.y, 7.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = PALETTE.cobalt;
        ctx.beginPath();
        ctx.arc(a.x, a.y, 5, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      const p1 = this.cellCenter(seg.fromCol, seg.fromRow);
      const p2 = this.cellCenter(seg.toCol, seg.toRow);
      const col = seg.superburst ? PALETTE.terra : seg.isEot ? PALETTE.sage : chainColor(seg.chain, seg.amped);

      ctx.strokeStyle = 'rgba(253, 251, 247, 0.85)';
      ctx.lineWidth = seg.amped || seg.superburst ? 8.8 : 7.4;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      ctx.strokeStyle = col;
      ctx.lineWidth = seg.amped || seg.superburst ? 4.4 : 3.4;
      ctx.setLineDash(seg.isEot ? [4, 4] : [7, 5]);
      ctx.lineDashOffset = dashOffset;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      ctx.setLineDash([]);
      ctx.fillStyle = PALETTE.white;
      ctx.beginPath();
      ctx.arc(p2.x, p2.y, 4.6, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(p2.x, p2.y, 3.1, 0, Math.PI * 2);
      ctx.fill();
    }

    for (const le of linkEdges) {
      const p1 = this.cellCenter(le.fromCol, le.fromRow);
      const p2 = this.cellCenter(le.toCol, le.toRow);
      ctx.strokeStyle = PALETTE.plum;
      ctx.lineWidth = 3.2;
      ctx.setLineDash([4, 4]);
      ctx.lineDashOffset = dashOffset;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }

    ctx.restore();
  }

  private drawShiftGhostArrows(ctx: CanvasRenderingContext2D, pv: ShiftPreview): void {
    ctx.save();
    for (const mv of pv.moves) {
      const p1 = this.cellCenter(mv.fromCol, mv.fromRow);
      const p2 = this.cellCenter(mv.toCol, mv.toRow);
      ctx.strokeStyle = PALETTE.sage;
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawShiftOverlay(ctx: CanvasRenderingContext2D): void {
    const m = this.boardMetrics;
    const cx = WORLD_W / 2;
    const cy = m.trayY + m.trayH / 2;

    // Soft translucent vignette backing
    ctx.save();
    roundedRectPath(ctx, m.trayX + 4, m.trayY + 4, m.trayW - 8, m.trayH - 8, 16);
    ctx.fillStyle = 'rgba(246, 242, 234, 0.42)';
    ctx.fill();
    ctx.restore();

    drawFloatingPill(ctx, cx, m.trayY + 18, 'GRAVITY SHIFT — PICK DIRECTION', PALETTE.ink, PALETTE.white, 9.5);

    const arrowLabel: Record<ShiftDir, string> = {
      up: '▲ UP',
      down: '▼ DN',
      left: '◀ L',
      right: 'R ▶',
    };

    for (const br of this.shiftBtnRects) {
      if (br.dir === 'cancel') {
        drawRoundedRect(ctx, br.x, br.y, br.w, br.h, 8, PALETTE.tray, PALETTE.ink, 1.5, 2);
        ctx.fillStyle = PALETTE.inkSoft;
        ctx.font = `700 9.5px ${FONT_MONO}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('CANCEL', br.x + br.w / 2, br.y + br.h / 2 + 0.5);
      } else if (br.dir === 'confirm') {
        const enabled = Boolean(this.selectedShiftDir);
        drawRoundedRect(
          ctx,
          br.x,
          br.y,
          br.w,
          br.h,
          10,
          enabled ? PALETTE.sage : PALETTE.rail,
          PALETTE.ink,
          1.8,
          enabled ? 2.5 : 0
        );
        ctx.fillStyle = enabled ? PALETTE.white : PALETTE.inkMuted;
        ctx.font = `800 11px ${FONT_MONO}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('GO!', br.x + br.w / 2, br.y + br.h / 2 + 0.5);
      } else {
        const active = this.selectedShiftDir === br.dir;
        drawRoundedRect(
          ctx,
          br.x,
          br.y,
          br.w,
          br.h,
          12,
          active ? PALETTE.sage : PALETTE.card,
          active ? PALETTE.ink : PALETTE.inkSoft,
          active ? 2.4 : 1.6,
          3
        );
        ctx.fillStyle = active ? PALETTE.white : PALETTE.ink;
        ctx.font = `800 11.5px ${FONT_MONO}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(arrowLabel[br.dir], br.x + br.w / 2, br.y + br.h / 2 + 0.5);
      }
    }
  }

  private drawActivePulses(ctx: CanvasRenderingContext2D, now: number): void {
    for (let i = this.activePulses.length - 1; i >= 0; i--) {
      const p = this.activePulses[i];
      const age = now - p.born;
      if (age >= p.dur) {
        this.activePulses.splice(i, 1);
        continue;
      }
      if (p.wrapped) continue;
      const t = age / p.dur;
      const p1 = this.cellCenter(p.fromCol, p.fromRow);
      const p2 = this.cellCenter(p.toCol, p.toRow);

      ctx.save();
      ctx.globalAlpha = 1 - t * t;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = (p.superburst ? 9 : p.amped ? 7.5 : p.isLink ? 4.5 : 5.6) * (1 - t * 0.45);
      ctx.lineCap = 'round';
      if (p.isLink || p.isEot) ctx.setLineDash([6, 4]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      ctx.setLineDash([]);
      const hx = lerp(p1.x, p2.x, Math.min(1, t * 1.45));
      const hy = lerp(p1.y, p2.y, Math.min(1, t * 1.45));
      ctx.fillStyle = PALETTE.white;
      ctx.beginPath();
      ctx.arc(hx, hy, (p.superburst ? 6 : 4.6) * (1 - t * 0.4), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private drawHandTray(ctx: CanvasRenderingContext2D, st: CascadeState, now: number): void {
    // Tray recessed bed
    drawRoundedRect(ctx, 10, HAND_Y, WORLD_W - 20, HAND_H, 16, PALETTE.tray, PALETTE.lineStrong, 1.4, 0);

    for (const cr of this.cardRects) {
      const tileId = st.hand[cr.index];
      const def = tileId ? TILE_MAP[tileId] : undefined;
      if (!def || !tileId) continue;

      const isSel = !this.animating && cr.index === this.selectedHandIndex;
      const hintEntry = this.bestHints.byHand[cr.index];
      const isBestCard = !this.animating && cr.index === this.bestHints.bestHandIndex && Boolean(hintEntry);
      const lift = isSel ? -4 : 0;
      const y = cr.y + lift;

      // Drop shadow
      if (isSel) {
        ctx.save();
        roundedRectPath(ctx, cr.x, cr.y + 4, cr.w, cr.h, 13);
        ctx.fillStyle = PALETTE.shadowStrong;
        ctx.fill();
        ctx.restore();
      }

      const borderCol = isSel ? def.color : isBestCard ? PALETTE.ochre : PALETTE.ink;
      const borderW = isSel ? 2.6 : 1.6;
      drawRoundedRect(ctx, cr.x, y, cr.w, cr.h, 13, PALETTE.card, borderCol, borderW, isSel ? 0 : 2.5);

      // Subtle top accent bar inside card
      ctx.save();
      ctx.globalAlpha = isSel ? 0.2 : 0.1;
      drawRoundedRect(ctx, cr.x + 3, y + 3, cr.w - 6, 46, 9, def.color);
      ctx.restore();

      // Tile glyph
      this.drawTileGlyph(ctx, tileId, cr.x + cr.w / 2, y + 27, 16, def.color, false);

      // Key badge bottom-left (1/2/3)
      ctx.fillStyle = PALETTE.inkMuted;
      ctx.font = `700 8.5px ${FONT_MONO}`;
      ctx.textAlign = 'left';
      ctx.textBaseline = 'bottom';
      ctx.fillText(String(cr.index + 1), cr.x + 7, y + cr.h - 6);

      // Compact C{n} chain hint badge top-right (or ★ if lethal)
      if (hintEntry && (hintEntry.preview.totalKills > 0 || hintEntry.preview.chainCount >= 2)) {
        const badgeText =
          hintEntry.preview.chainCount >= 2 ? `C${hintEntry.preview.chainCount}` : '★';
        const badgeBg =
          hintEntry.preview.chainCount >= 3 || hintEntry.preview.totalKills > 0 ? PALETTE.terra : PALETTE.ochre;
        drawRoundedRect(ctx, cr.x + cr.w - 28, y + 5, 23, 15, 7.5, badgeBg);
        ctx.fillStyle = PALETTE.white;
        ctx.font = `800 8.5px ${FONT_MONO}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(badgeText, cr.x + cr.w - 16.5, y + 12.8);
      }

      // Tile Name
      ctx.fillStyle = PALETTE.ink;
      ctx.font = `800 11px ${FONT_DISPLAY}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(def.name, cr.x + cr.w / 2, y + 60);

      // Short Rule
      ctx.fillStyle = PALETTE.inkSoft;
      ctx.font = `700 8.8px ${FONT_MONO}`;
      ctx.fillText(def.shortRule, cr.x + cr.w / 2, y + 74);

      // Durability pips bottom-right
      const maxPips = Math.min(6, def.durability);
      const pipR = 2.3;
      const pipGap = 6.2;
      const pipY = y + cr.h - 9.5;
      const startX = cr.x + cr.w - 9 - (maxPips - 1) * pipGap;
      for (let d = 0; d < maxPips; d++) {
        ctx.beginPath();
        ctx.arc(startX + d * pipGap, pipY, pipR, 0, Math.PI * 2);
        ctx.fillStyle = isSel ? def.color : PALETTE.inkSoft;
        ctx.fill();
      }
    }
  }
}

export function createCascadeGame(): GamePrototype {
  return new CascadeGameController();
}
