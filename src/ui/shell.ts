import { sound } from '../core/audio';
import { randomSeedCode } from '../core/prng';
import type {
  GameId,
  GamePrototype,
  HudState,
  RouteOption,
  SummaryState,
  UpgradeDef,
  UpgradeOffer,
} from '../core/types';
import { getLegendShapeSvg, getUiIconSvg, getUpgradeIconSvg } from './icons';

interface SavedStats {
  wins: number;
  bestStage: number;
  runs: number;
}

const STATS_KEY = 'roguelike-lab-stats-v2';
const COZY_KEY = 'rl-lab-cozy';

function loadStats(): Record<string, SavedStats> {
  try {
    const raw = window.localStorage.getItem(STATS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveStats(stats: Record<string, SavedStats>): void {
  try {
    window.localStorage.setItem(STATS_KEY, JSON.stringify(stats));
  } catch {
    // ignore storage errors
  }
}

function loadCozy(): boolean {
  try {
    return window.localStorage.getItem(COZY_KEY) === '1';
  } catch {
    return false;
  }
}

function saveCozy(cozy: boolean): void {
  try {
    window.localStorage.setItem(COZY_KEY, cozy ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

function escapeHtml(s: string): string {
  return s
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export class LabShell {
  private games: Map<GameId, GamePrototype>;
  private gameList: GamePrototype[];
  private activeGame: GamePrototype | null = null;
  private stats: Record<string, SavedStats>;
  private cozy: boolean;
  private currentSeed = 'LAB001';
  private toastTimer: number | null = null;
  private helpOpen = false;
  private inspectorOpen = false;
  private modalOpen = false;
  private statusActionId: string | null = null;

  // DOM refs
  private hubView: HTMLElement;
  private hubCards: HTMLElement;
  private gameView: HTMLElement;
  private canvas: HTMLCanvasElement;
  private btnHome: HTMLButtonElement;
  private btnHubMute: HTMLButtonElement;
  private btnMute: HTMLButtonElement;
  private btnRestart: HTMLButtonElement;
  private btnHelp: HTMLButtonElement;
  private btnCloseHelp: HTMLButtonElement;
  private btnCozy: HTMLButtonElement;
  private gameTitle: HTMLElement;
  private seedBadge: HTMLElement;
  private hudHearts: HTMLElement;
  private hudRooms: HTMLElement;
  private hudMetric: HTMLElement;
  private statusText: HTMLElement;
  private statusActionBtn: HTMLButtonElement;
  private hintPill: HTMLElement;
  private toastEl: HTMLElement;
  private modsBar: HTMLElement;

  private upgradeModal: HTMLElement;
  private upgradeSub: HTMLElement;
  private upgradeCards: HTMLElement;
  private routeModal: HTMLElement;
  private routeSub: HTMLElement;
  private routeCards: HTMLElement;
  private inspectorModal: HTMLElement;
  private inspectorIcon: HTMLElement;
  private inspectorTag: HTMLElement;
  private inspectorTitle: HTMLElement;
  private inspectorDesc: HTMLElement;
  private inspectorSynergies: HTMLElement;
  private btnCloseInspector: HTMLButtonElement;

  private summaryModal: HTMLElement;
  private summaryBadge: HTMLElement;
  private summaryTitle: HTMLElement;
  private summarySub: HTMLElement;
  private summaryStats: HTMLElement;
  private summaryMods: HTMLElement;
  private btnEncore: HTMLButtonElement;
  private btnPlayAgain: HTMLButtonElement;
  private btnReplaySeed: HTMLButtonElement;
  private btnCopySeed: HTMLButtonElement;
  private btnSummaryHub: HTMLButtonElement;
  private summarySwitchBtns: HTMLElement;

  private helpDrawer: HTMLElement;
  private helpTitle: HTMLElement;
  private helpSub: HTMLElement;
  private helpControls: HTMLElement;
  private helpLegend: HTMLElement;
  private helpBestText: HTMLElement;
  private btnHelpCopySeed: HTMLButtonElement;

  constructor(prototypes: GamePrototype[]) {
    this.gameList = prototypes;
    this.games = new Map(prototypes.map((g) => [g.meta.id, g]));
    this.stats = loadStats();
    this.cozy = loadCozy();

    this.hubView = document.getElementById('hub-view') as HTMLElement;
    this.hubCards = document.getElementById('hub-cards') as HTMLElement;
    this.gameView = document.getElementById('game-view') as HTMLElement;
    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.btnHome = document.getElementById('btn-home') as HTMLButtonElement;
    this.btnHubMute = document.getElementById('btn-hub-mute') as HTMLButtonElement;
    this.btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
    this.btnRestart = document.getElementById('btn-restart') as HTMLButtonElement;
    this.btnHelp = document.getElementById('btn-help') as HTMLButtonElement;
    this.btnCloseHelp = document.getElementById('btn-close-help') as HTMLButtonElement;
    this.btnCozy = document.getElementById('btn-cozy') as HTMLButtonElement;
    this.gameTitle = document.getElementById('game-title') as HTMLElement;
    this.seedBadge = document.getElementById('seed-badge') as HTMLElement;
    this.hudHearts = document.getElementById('hud-hearts') as HTMLElement;
    this.hudRooms = document.getElementById('hud-rooms') as HTMLElement;
    this.hudMetric = document.getElementById('hud-metric') as HTMLElement;
    this.statusText = document.getElementById('status-text') as HTMLElement;
    this.statusActionBtn = document.getElementById('status-action-btn') as HTMLButtonElement;
    this.hintPill = document.getElementById('hint-pill') as HTMLElement;
    this.toastEl = document.getElementById('toast') as HTMLElement;
    this.modsBar = document.getElementById('mods-bar') as HTMLElement;

    this.upgradeModal = document.getElementById('upgrade-modal') as HTMLElement;
    this.upgradeSub = document.getElementById('upgrade-subtitle') as HTMLElement;
    this.upgradeCards = document.getElementById('upgrade-cards') as HTMLElement;
    this.routeModal = document.getElementById('route-modal') as HTMLElement;
    this.routeSub = document.getElementById('route-subtitle') as HTMLElement;
    this.routeCards = document.getElementById('route-cards') as HTMLElement;
    this.inspectorModal = document.getElementById('inspector-modal') as HTMLElement;
    this.inspectorIcon = document.getElementById('inspector-icon') as HTMLElement;
    this.inspectorTag = document.getElementById('inspector-tag') as HTMLElement;
    this.inspectorTitle = document.getElementById('inspector-title') as HTMLElement;
    this.inspectorDesc = document.getElementById('inspector-desc') as HTMLElement;
    this.inspectorSynergies = document.getElementById('inspector-synergies') as HTMLElement;
    this.btnCloseInspector = document.getElementById('btn-close-inspector') as HTMLButtonElement;

    this.summaryModal = document.getElementById('summary-modal') as HTMLElement;
    this.summaryBadge = document.getElementById('summary-badge') as HTMLElement;
    this.summaryTitle = document.getElementById('summary-title') as HTMLElement;
    this.summarySub = document.getElementById('summary-sub') as HTMLElement;
    this.summaryStats = document.getElementById('summary-stats') as HTMLElement;
    this.summaryMods = document.getElementById('summary-mods') as HTMLElement;
    this.btnEncore = document.getElementById('btn-encore') as HTMLButtonElement;
    this.btnPlayAgain = document.getElementById('btn-play-again') as HTMLButtonElement;
    this.btnReplaySeed = document.getElementById('btn-replay-seed') as HTMLButtonElement;
    this.btnCopySeed = document.getElementById('btn-copy-seed') as HTMLButtonElement;
    this.btnSummaryHub = document.getElementById('btn-summary-hub') as HTMLButtonElement;
    this.summarySwitchBtns = document.getElementById('summary-switch-btns') as HTMLElement;

    this.helpDrawer = document.getElementById('help-drawer') as HTMLElement;
    this.helpTitle = document.getElementById('help-title') as HTMLElement;
    this.helpSub = document.getElementById('help-sub') as HTMLElement;
    this.helpControls = document.getElementById('help-controls') as HTMLElement;
    this.helpLegend = document.getElementById('help-legend') as HTMLElement;
    this.helpBestText = document.getElementById('help-best-text') as HTMLElement;
    this.btnHelpCopySeed = document.getElementById('btn-help-copy-seed') as HTMLButtonElement;

    this.btnHome.innerHTML = getUiIconSvg('home');
    this.btnRestart.innerHTML = getUiIconSvg('restart');
    this.btnHelp.innerHTML = getUiIconSvg('help');
    this.syncMuteButtons();
    this.syncCozyButton();
    this.renderHubCards();
    this.bindEvents();
  }

  private bindEvents(): void {
    const unlock = () => sound.unlock();
    window.addEventListener('pointerdown', unlock, { passive: true });
    window.addEventListener('keydown', unlock, { passive: true });

    this.btnHome.addEventListener('click', () => {
      sound.tap();
      this.openHub();
    });
    this.btnSummaryHub.addEventListener('click', () => {
      sound.tap();
      this.openHub();
    });
    this.btnHubMute.addEventListener('click', () => this.toggleMute());
    this.btnMute.addEventListener('click', () => this.toggleMute());
    this.btnRestart.addEventListener('click', () => {
      sound.bounce(0);
      this.restartRun();
    });
    this.btnHelp.addEventListener('click', () => {
      sound.tap();
      this.setHelpOpen(!this.helpOpen);
    });
    this.btnCloseHelp.addEventListener('click', () => this.setHelpOpen(false));
    this.helpDrawer.addEventListener('click', (e) => {
      if (e.target === this.helpDrawer) this.setHelpOpen(false);
    });
    this.btnCloseInspector.addEventListener('click', () => this.setInspectorOpen(false));
    this.inspectorModal.addEventListener('click', (e) => {
      if (e.target === this.inspectorModal) this.setInspectorOpen(false);
    });
    this.btnCozy.addEventListener('click', () => {
      this.setCozy(!this.cozy);
      sound.tap();
    });
    this.statusActionBtn.addEventListener('click', () => {
      if (this.statusActionId && this.activeGame?.triggerStatusAction) {
        sound.tap();
        this.activeGame.triggerStatusAction(this.statusActionId);
      }
    });
    this.btnEncore.addEventListener('click', () => {
      if (!this.activeGame?.continueEncore) return;
      sound.upgrade();
      this.closeOverlays();
      this.activeGame.setPaused(false);
      this.activeGame.continueEncore();
    });
    this.btnPlayAgain.addEventListener('click', () => {
      sound.bounce(0);
      this.restartRun();
    });
    this.btnReplaySeed.addEventListener('click', () => {
      sound.bounce(1);
      this.restartRun(this.currentSeed);
    });
    this.btnCopySeed.addEventListener('click', () => this.copySeed());
    this.btnHelpCopySeed.addEventListener('click', () => this.copySeed());

    window.addEventListener('keydown', (e) => {
      if (e.key === 'm' || e.key === 'M') {
        this.toggleMute();
      } else if ((e.key === 'r' || e.key === 'R') && this.activeGame) {
        this.restartRun();
      } else if (e.key === '?' && this.activeGame) {
        this.setHelpOpen(!this.helpOpen);
      } else if (e.key === 'Escape') {
        if (this.inspectorOpen) this.setInspectorOpen(false);
        else if (this.helpOpen) this.setHelpOpen(false);
      }
    });
  }

  private renderHubCards(): void {
    this.hubCards.innerHTML = '';
    const playSvg = getUiIconSvg('play');
    for (const game of this.gameList) {
      const m = game.meta;
      const st = this.stats[m.id];
      const bestText = st
        ? st.wins > 0
          ? `${st.wins}W · BEST ${st.bestStage}`
          : `BEST ${st.bestStage}/${m.totalStages}`
        : `${m.upgradeCount} MODS`;

      const card = document.createElement('button');
      card.type = 'button';
      card.className = `hub-card accent-${m.accent}`;
      card.dataset.game = m.id;
      card.innerHTML = `
        <div class="hub-card-top">
          <div class="hub-emblem">${getUpgradeIconSvg(m.icon)}</div>
          <div class="hub-card-head">
            <div class="hub-card-kicker">${escapeHtml(m.kicker)}</div>
            <div class="hub-card-title">${escapeHtml(m.name)}</div>
          </div>
          <span class="hub-play-pill">${playSvg}PLAY</span>
        </div>
        <p class="hub-card-desc">${escapeHtml(m.tagline)}</p>
        <div class="hub-card-meta">
          <div class="hub-tags">
            <span class="meta-pill">${escapeHtml(m.verbPill)}</span>
            <span class="meta-pill neutral">${m.totalStages} Stages</span>
            <span class="meta-pill neutral">${m.upgradeCount} Mods</span>
          </div>
          <span class="hub-best">${escapeHtml(bestText)}</span>
        </div>
      `;
      card.addEventListener('click', () => {
        sound.tap();
        this.switchGame(m.id);
      });
      this.hubCards.appendChild(card);
    }
  }

  private toggleMute(): void {
    sound.toggleMute();
    this.syncMuteButtons();
    if (this.activeGame) {
      this.showToast(sound.isMuted() ? 'Sound off' : 'Sound on');
    }
  }

  private syncMuteButtons(): void {
    const muted = sound.isMuted();
    const svg = getUiIconSvg(muted ? 'soundOff' : 'soundOn');
    for (const btn of [this.btnMute, this.btnHubMute]) {
      btn.innerHTML = svg;
      btn.classList.toggle('muted', muted);
      btn.setAttribute('aria-pressed', String(muted));
    }
  }

  setCozy(cozy: boolean): void {
    this.cozy = Boolean(cozy);
    saveCozy(this.cozy);
    this.syncCozyButton();
    if (this.activeGame) {
      this.activeGame.setCozy(this.cozy);
      this.showToast(this.cozy ? 'Cozy Mode ON · no fail' : 'Cozy Mode OFF');
    }
  }

  private syncCozyButton(): void {
    this.btnCozy.classList.toggle('active', this.cozy);
    this.btnCozy.setAttribute('aria-pressed', String(this.cozy));
    this.btnCozy.textContent = this.cozy ? 'COZY ON' : 'COZY';
  }

  private closeOverlays(): void {
    this.helpOpen = false;
    this.inspectorOpen = false;
    this.modalOpen = false;
    this.upgradeModal.classList.add('hidden');
    this.routeModal.classList.add('hidden');
    this.inspectorModal.classList.add('hidden');
    this.summaryModal.classList.add('hidden');
    this.helpDrawer.classList.add('hidden');
  }

  private syncPaused(): void {
    this.activeGame?.setPaused(this.helpOpen || this.inspectorOpen || this.modalOpen);
  }

  private setHelpOpen(open: boolean): void {
    this.helpOpen = open;
    this.helpDrawer.classList.toggle('hidden', !open);
    if (open && this.activeGame) {
      this.renderHelp(this.activeGame);
    }
    this.syncPaused();
  }

  private setInspectorOpen(open: boolean): void {
    this.inspectorOpen = open;
    this.inspectorModal.classList.toggle('hidden', !open);
    this.syncPaused();
  }

  openHub(): void {
    if (this.activeGame) {
      this.activeGame.unmount();
      this.activeGame = null;
    }
    this.closeOverlays();
    this.gameView.classList.add('hidden');
    this.hubView.classList.remove('hidden');
    this.renderHubCards();
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete('game');
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore iframe restrictions
    }
  }

  switchGame(id: GameId, seedCode?: string): void {
    const next = this.games.get(id);
    if (!next) return;
    if (this.activeGame) {
      this.activeGame.unmount();
    }
    this.activeGame = next;
    this.closeOverlays();
    this.hubView.classList.add('hidden');
    this.gameView.classList.remove('hidden');
    this.gameTitle.textContent = next.meta.name;

    try {
      const url = new URL(window.location.href);
      url.searchParams.set('game', id);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // ignore iframe restrictions
    }

    const useSeed = seedCode || randomSeedCode(6);
    this.currentSeed = useSeed;
    this.seedBadge.textContent = `#${useSeed}`;

    next.mount(this.canvas, {
      onHudChange: (hud) => this.renderHud(hud),
      onOfferUpgrades: (choices, subtitle) => this.showUpgradeDraft(choices, subtitle),
      onOfferRoutes: (routes, subtitle) => this.showRouteChoice(routes, subtitle),
      onRunEnd: (summary) => this.showRunSummary(summary),
      onToast: (msg) => this.showToast(msg),
    });
    next.setCozy(this.cozy);
    next.startNewRun(useSeed, this.cozy);
  }

  restartRun(seedCode?: string): void {
    if (!this.activeGame) return;
    this.closeOverlays();
    const useSeed = seedCode || randomSeedCode(6);
    this.currentSeed = useSeed;
    this.seedBadge.textContent = `#${useSeed}`;
    this.activeGame.setPaused(false);
    this.activeGame.setCozy(this.cozy);
    this.activeGame.startNewRun(useSeed, this.cozy);
  }

  getActiveGame(): GamePrototype | null {
    return this.activeGame;
  }

  private copySeed(): void {
    const id = this.activeGame?.meta.id ?? '';
    const text = this.currentSeed;
    try {
      const url = new URL(window.location.href);
      if (id) url.searchParams.set('game', id);
      url.searchParams.set('seed', text);
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(url.toString()).catch(() => {});
      }
    } catch {
      if (navigator.clipboard?.writeText) {
        navigator.clipboard.writeText(text).catch(() => {});
      }
    }
    this.showToast(`Copied seed #${text}`);
  }

  private showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('visible');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('visible');
      this.toastTimer = null;
    }, 1750);
  }

  private renderHud(hud: HudState): void {
    this.currentSeed = hud.seedCode;
    this.seedBadge.textContent = `#${hud.seedCode}`;

    // HP hearts + Temp Guard shields
    const heartSvg = getUiIconSvg('heart');
    const shieldSvg = getUiIconSvg('shield');
    let hpHtml = '';
    for (let i = 0; i < hud.maxHp; i++) {
      hpHtml += `<span class="hp-pip ${i < hud.hp ? '' : 'empty'}">${heartSvg}</span>`;
    }
    const temp = Math.max(0, hud.tempShields ?? 0);
    for (let i = 0; i < temp; i++) {
      hpHtml += `<span class="hp-pip">${shieldSvg}</span>`;
    }
    this.hudHearts.innerHTML = hpHtml;

    // Room progress beads
    if (hud.isEncore) {
      this.hudRooms.innerHTML = `<span class="encore-pill">ENCORE ${hud.stage}</span>`;
    } else {
      const starSvg = getUiIconSvg('star');
      let roomsHtml = '';
      for (let i = 1; i <= hud.totalStages; i++) {
        const isBoss = i === hud.totalStages;
        const cls = i < hud.stage ? 'done' : i === hud.stage ? 'current' : '';
        if (isBoss) {
          roomsHtml += `<span class="room-bead boss ${cls}">${starSvg}</span>`;
        } else {
          roomsHtml += `<span class="room-bead ${cls}"></span>`;
        }
      }
      this.hudRooms.innerHTML = roomsHtml;
    }

    this.hudMetric.textContent = hud.metricLabel || hud.remainingLabel;
    this.statusText.textContent = hud.statusText || hud.remainingLabel;

    if (hud.statusAction) {
      this.statusActionId = hud.statusAction.id;
      this.statusActionBtn.className = `status-action-btn accent-${hud.statusAction.accent}`;
      this.statusActionBtn.textContent = hud.statusAction.label;
      this.statusActionBtn.disabled = !hud.statusAction.enabled;
    } else {
      this.statusActionId = null;
      this.statusActionBtn.className = 'status-action-btn hidden';
    }

    this.hintPill.textContent = hud.hint ?? '';

    // Active mods bar
    if (hud.activeMods.length === 0) {
      this.modsBar.innerHTML = '<span class="mods-empty">Clear a stage to draft a mod</span>';
    } else {
      this.modsBar.innerHTML = '';
      for (const mod of hud.activeMods) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = `mod-chip accent-${mod.accent}`;
        chip.title = `${mod.name}: ${mod.tagline}`;
        chip.innerHTML = `
          <span class="mod-chip-icon">${getUpgradeIconSvg(mod.icon)}</span>
          <span>${escapeHtml(mod.name)}</span>
        `;
        chip.addEventListener('click', () => {
          sound.tap();
          this.showModInspector(mod, hud.activeMods);
        });
        this.modsBar.appendChild(chip);
      }
    }
  }

  private showUpgradeDraft(choices: UpgradeOffer[], subtitle?: string): void {
    this.modalOpen = true;
    this.routeModal.classList.add('hidden');
    this.summaryModal.classList.add('hidden');
    this.upgradeSub.textContent = subtitle || 'Pick 1 rule-changing mod';
    this.upgradeCards.innerHTML = '';

    for (const c of choices) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `draft-card accent-${c.accent}${c.synergyNote ? ' synergy' : ''}`;
      card.innerHTML = `
        <div class="draft-icon">${getUpgradeIconSvg(c.icon)}</div>
        <div class="draft-body">
          <div class="draft-top">
            <span class="draft-name">${escapeHtml(c.name)}</span>
            <span class="draft-tag">${escapeHtml(c.tag)}</span>
          </div>
          <div class="draft-desc">${escapeHtml(c.tagline)}</div>
          ${c.synergyNote ? `<div class="draft-synergy">★ ${escapeHtml(c.synergyNote)}</div>` : ''}
        </div>
      `;
      card.addEventListener('click', () => {
        sound.upgrade();
        this.upgradeModal.classList.add('hidden');
        this.modalOpen = false;
        this.syncPaused();
        this.activeGame?.applyUpgrade(c.id);
      });
      this.upgradeCards.appendChild(card);
    }

    this.upgradeModal.classList.remove('hidden');
    this.syncPaused();
  }

  private showRouteChoice(routes: RouteOption[], subtitle?: string): void {
    this.modalOpen = true;
    this.upgradeModal.classList.add('hidden');
    this.summaryModal.classList.add('hidden');
    this.routeSub.textContent = subtitle || 'Pick your next room layout & bonus';
    this.routeCards.innerHTML = '';

    for (const r of routes) {
      const card = document.createElement('button');
      card.type = 'button';
      card.className = `route-card accent-${r.accent}`;
      card.innerHTML = `
        <div class="route-head">
          <div class="route-icon">${getUpgradeIconSvg(r.icon)}</div>
          <div class="route-title">${escapeHtml(r.title)}</div>
        </div>
        ${r.previewSvg ? `<div class="route-preview" aria-hidden="true">${r.previewSvg}</div>` : ''}
        <div class="route-desc">${escapeHtml(r.description)}</div>
        <span class="route-reward">${escapeHtml(r.rewardLabel)}</span>
      `;
      card.addEventListener('click', () => {
        sound.tap();
        this.routeModal.classList.add('hidden');
        this.modalOpen = false;
        this.syncPaused();
        this.activeGame?.chooseRoute?.(r.id);
      });
      this.routeCards.appendChild(card);
    }

    this.routeModal.classList.remove('hidden');
    this.syncPaused();
  }

  private showModInspector(mod: UpgradeDef, owned: UpgradeDef[]): void {
    this.inspectorIcon.className = `inspector-icon accent-${mod.accent}`;
    this.inspectorIcon.innerHTML = getUpgradeIconSvg(mod.icon);
    this.inspectorTag.className = `draft-tag accent-${mod.accent}`;
    this.inspectorTag.textContent = mod.tag;
    this.inspectorTitle.textContent = mod.name;
    this.inspectorDesc.textContent = mod.description || mod.tagline;

    this.inspectorSynergies.innerHTML = '';
    if (mod.synergies && mod.synergies.length > 0) {
      const ownedIds = new Set(owned.map((m) => m.id));
      for (const sid of mod.synergies.slice(0, 4)) {
        const match = ownedIds.has(sid);
        const pill = document.createElement('span');
        pill.className = `meta-pill ${match ? 'accent-sage' : 'neutral'}`;
        pill.textContent = `${match ? '★ ' : ''}${sid.replace(/_/g, ' ')}`;
        this.inspectorSynergies.appendChild(pill);
      }
    }
    this.setInspectorOpen(true);
  }

  private showRunSummary(summary: SummaryState): void {
    this.modalOpen = true;
    this.currentSeed = summary.seedCode;
    this.upgradeModal.classList.add('hidden');
    this.routeModal.classList.add('hidden');

    if (this.activeGame) {
      const id = this.activeGame.meta.id;
      const prev = this.stats[id] || { wins: 0, bestStage: 0, runs: 0 };
      prev.runs += 1;
      if (summary.won) prev.wins += 1;
      prev.bestStage = Math.max(prev.bestStage, summary.stage);
      this.stats[id] = prev;
      saveStats(this.stats);
    }

    this.summaryBadge.className = `summary-badge ${summary.won ? 'won' : 'lost'}`;
    this.summaryBadge.innerHTML = getUiIconSvg(summary.won ? 'trophy' : 'skull');
    this.summaryTitle.textContent = summary.won
      ? summary.isEncore
        ? 'Encore Cleared!'
        : 'Run Complete!'
      : 'Run Ended';
    this.summarySub.textContent = `${this.activeGame?.meta.name ?? ''} · Seed #${summary.seedCode}${this.cozy ? ' · Cozy' : ''}`;

    const thirdStat = summary.extraStat || {
      label: 'Best Chain',
      value: `×${Math.max(1, summary.bestChain)}`,
    };
    this.summaryStats.innerHTML = `
      <div class="stat-box"><div class="stat-val">${summary.stage}/${summary.isEncore ? '∞' : summary.totalStages}</div><div class="stat-lbl">Stage</div></div>
      <div class="stat-box"><div class="stat-val">${summary.popped}</div><div class="stat-lbl">Cleared</div></div>
      <div class="stat-box"><div class="stat-val">${escapeHtml(thirdStat.value)}</div><div class="stat-lbl">${escapeHtml(thirdStat.label)}</div></div>
    `;

    this.summaryMods.innerHTML = '';
    for (const m of summary.activeMods) {
      const pill = document.createElement('span');
      pill.className = `summary-mod-pill accent-${m.accent}`;
      pill.innerHTML = `<span class="summary-mod-dot"></span>${escapeHtml(m.name)}`;
      this.summaryMods.appendChild(pill);
    }

    const showEncore = Boolean(summary.won && summary.canEncore && this.activeGame?.continueEncore);
    this.btnEncore.classList.toggle('hidden', !showEncore);

    this.summarySwitchBtns.innerHTML = '';
    for (const g of this.gameList) {
      if (g.meta.id === this.activeGame?.meta.id) continue;
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'switch-pill';
      b.textContent = g.meta.name;
      b.addEventListener('click', () => {
        sound.tap();
        this.switchGame(g.meta.id);
      });
      this.summarySwitchBtns.appendChild(b);
    }

    this.summaryModal.classList.remove('hidden');
    this.syncPaused();
  }

  private renderHelp(game: GamePrototype): void {
    const m = game.meta;
    this.helpTitle.textContent = m.name;
    this.helpSub.textContent = m.kicker;
    this.helpControls.textContent = m.controlSummary;
    this.helpLegend.innerHTML = m.legend
      .map(
        (entry) => `
          <div class="legend-item">
            <span class="legend-swatch">${getLegendShapeSvg(entry.shape, entry.color)}</span>
            <div>
              <div class="legend-label">${escapeHtml(entry.label)}</div>
              <div class="legend-desc">${escapeHtml(entry.desc)}</div>
            </div>
          </div>
        `
      )
      .join('');
    const st = this.stats[m.id];
    this.helpBestText.textContent = st
      ? `Seed #${this.currentSeed} · ${st.wins}W / ${st.runs}R · Best ${st.bestStage}`
      : `Seed #${this.currentSeed} · No runs yet`;
  }
}
