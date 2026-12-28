import { sound } from '../core/audio';
import type { GameId, GamePrototype, HudSnapshot, RunSummary, UpgradeDef } from '../core/types';
import { getLegendShapeSvg, getUiIconSvg, getUpgradeIconSvg } from './icons';

interface SavedStats {
  wins: number;
  bestRoom: number;
  runs: number;
}

const STORAGE_KEY = 'roguelike-lab-stats-v1';

function loadStats(): Record<string, SavedStats> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveStats(stats: Record<string, SavedStats>): void {
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota/privacy failures
  }
}

export class LabShell {
  private games: Map<GameId, GamePrototype>;
  private activeGame: GamePrototype | null = null;
  private canvas: HTMLCanvasElement;
  private stats: Record<string, SavedStats>;
  private toastTimer: number | null = null;
  private helpOpen = false;
  private modalOpen = false;
  private lastSeed: number | null = null;

  // Cached DOM nodes
  private tabButtons: NodeListOf<HTMLButtonElement>;
  private btnMute: HTMLButtonElement;
  private btnRestart: HTMLButtonElement;
  private btnHelp: HTMLButtonElement;
  private btnCloseHelp: HTMLButtonElement;
  private btnPlayAgain: HTMLButtonElement;
  private hudHearts: HTMLElement;
  private hudRooms: HTMLElement;
  private hudRemaining: HTMLElement;
  private hintPill: HTMLElement;
  private toastEl: HTMLElement;
  private modsBar: HTMLElement;
  private upgradeModal: HTMLElement;
  private upgradeSub: HTMLElement;
  private upgradeCards: HTMLElement;
  private summaryModal: HTMLElement;
  private summaryBadge: HTMLElement;
  private summaryTitle: HTMLElement;
  private summarySub: HTMLElement;
  private summaryStats: HTMLElement;
  private summaryMods: HTMLElement;
  private summarySwitchBtns: HTMLElement;
  private helpDrawer: HTMLElement;
  private helpTitle: HTMLElement;
  private helpSub: HTMLElement;
  private helpControls: HTMLElement;
  private helpLegend: HTMLElement;
  private helpBest: HTMLElement;

  constructor(prototypes: GamePrototype[]) {
    this.games = new Map(prototypes.map((g) => [g.id, g]));
    this.stats = loadStats();

    this.canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
    this.tabButtons = document.querySelectorAll('.mode-tab');
    this.btnMute = document.getElementById('btn-mute') as HTMLButtonElement;
    this.btnRestart = document.getElementById('btn-restart') as HTMLButtonElement;
    this.btnHelp = document.getElementById('btn-help') as HTMLButtonElement;
    this.btnCloseHelp = document.getElementById('btn-close-help') as HTMLButtonElement;
    this.btnPlayAgain = document.getElementById('btn-play-again') as HTMLButtonElement;
    this.hudHearts = document.getElementById('hud-hearts') as HTMLElement;
    this.hudRooms = document.getElementById('hud-rooms') as HTMLElement;
    this.hudRemaining = document.getElementById('hud-remaining') as HTMLElement;
    this.hintPill = document.getElementById('hint-pill') as HTMLElement;
    this.toastEl = document.getElementById('toast') as HTMLElement;
    this.modsBar = document.getElementById('mods-bar') as HTMLElement;
    this.upgradeModal = document.getElementById('upgrade-modal') as HTMLElement;
    this.upgradeSub = document.getElementById('upgrade-subtitle') as HTMLElement;
    this.upgradeCards = document.getElementById('upgrade-cards') as HTMLElement;
    this.summaryModal = document.getElementById('summary-modal') as HTMLElement;
    this.summaryBadge = document.getElementById('summary-badge') as HTMLElement;
    this.summaryTitle = document.getElementById('summary-title') as HTMLElement;
    this.summarySub = document.getElementById('summary-sub') as HTMLElement;
    this.summaryStats = document.getElementById('summary-stats') as HTMLElement;
    this.summaryMods = document.getElementById('summary-mods') as HTMLElement;
    this.summarySwitchBtns = document.getElementById('summary-switch-btns') as HTMLElement;
    this.helpDrawer = document.getElementById('help-drawer') as HTMLElement;
    this.helpTitle = document.getElementById('help-title') as HTMLElement;
    this.helpSub = document.getElementById('help-sub') as HTMLElement;
    this.helpControls = document.getElementById('help-controls') as HTMLElement;
    this.helpLegend = document.getElementById('help-legend') as HTMLElement;
    this.helpBest = document.getElementById('help-best') as HTMLElement;

    this.btnRestart.innerHTML = getUiIconSvg('restart');
    this.syncMuteButton();
    this.bindEvents();
  }

  private bindEvents(): void {
    const unlockAudio = () => sound.unlock();
    window.addEventListener('pointerdown', unlockAudio, { passive: true });
    window.addEventListener('keydown', unlockAudio, { passive: true });

    this.tabButtons.forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.game as GameId;
        if (id && this.games.has(id)) {
          this.switchGame(id);
        }
      });
    });

    this.btnMute.addEventListener('click', () => this.toggleMute());
    this.btnRestart.addEventListener('click', () => {
      sound.playBounce();
      this.restartRun();
    });
    this.btnHelp.addEventListener('click', () => this.setHelpOpen(!this.helpOpen));
    this.btnCloseHelp.addEventListener('click', () => this.setHelpOpen(false));
    this.helpDrawer.addEventListener('click', (e) => {
      if (e.target === this.helpDrawer) this.setHelpOpen(false);
    });
    this.btnPlayAgain.addEventListener('click', () => {
      sound.playBounce();
      this.restartRun();
    });

    window.addEventListener('keydown', (e) => {
      if (e.key === 'm' || e.key === 'M') {
        this.toggleMute();
      } else if (e.key === 'r' || e.key === 'R') {
        this.restartRun();
      } else if (e.key === 'Escape' && this.helpOpen) {
        this.setHelpOpen(false);
      }
    });
  }

  private toggleMute(): void {
    sound.setMuted(!sound.isMuted());
    this.syncMuteButton();
    this.showToast(sound.isMuted() ? 'Sound off' : 'Sound on');
  }

  private syncMuteButton(): void {
    const muted = sound.isMuted();
    this.btnMute.innerHTML = getUiIconSvg(muted ? 'soundOff' : 'soundOn');
    this.btnMute.classList.toggle('muted', muted);
    this.btnMute.setAttribute('aria-pressed', String(muted));
  }

  private setHelpOpen(open: boolean): void {
    this.helpOpen = open;
    this.helpDrawer.classList.toggle('hidden', !open);
    if (open && this.activeGame) {
      this.renderHelp(this.activeGame);
    }
    this.syncPaused();
  }

  private syncPaused(): void {
    this.activeGame?.setPaused(this.helpOpen || this.modalOpen);
  }

  switchGame(id: GameId, seed?: number): void {
    const next = this.games.get(id);
    if (!next) return;

    if (this.activeGame) {
      this.activeGame.unmount();
    }
    this.activeGame = next;
    this.helpOpen = false;
    this.modalOpen = false;
    this.helpDrawer.classList.add('hidden');
    this.upgradeModal.classList.add('hidden');
    this.summaryModal.classList.add('hidden');

    this.tabButtons.forEach((btn) => {
      const isActive = btn.dataset.game === id;
      btn.classList.toggle('active', isActive);
      btn.setAttribute('aria-selected', String(isActive));
    });

    try {
      const url = new URL(window.location.href);
      url.searchParams.set('game', id);
      window.history.replaceState({}, '', url.toString());
    } catch {
      // Ignore history API restrictions in sandboxed iframes
    }

    next.mount(this.canvas, {
      onHudChange: (hud) => this.renderHud(hud),
      onOfferUpgrades: (choices, subtitle) => this.showUpgradeDraft(choices, subtitle),
      onRunEnd: (summary) => this.showRunSummary(summary),
    });
    next.startNewRun(seed);
  }

  restartRun(seed?: number): void {
    if (!this.activeGame) return;
    this.helpOpen = false;
    this.modalOpen = false;
    this.helpDrawer.classList.add('hidden');
    this.upgradeModal.classList.add('hidden');
    this.summaryModal.classList.add('hidden');
    this.activeGame.setPaused(false);
    this.activeGame.startNewRun(seed);
  }

  getActiveGame(): GamePrototype | null {
    return this.activeGame;
  }

  private showToast(msg: string): void {
    this.toastEl.textContent = msg;
    this.toastEl.classList.add('visible');
    if (this.toastTimer !== null) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => {
      this.toastEl.classList.remove('visible');
      this.toastTimer = null;
    }, 1700);
  }

  private renderHud(hud: HudSnapshot): void {
    this.lastSeed = hud.seed;
    // Hearts
    const heartSvg = getUiIconSvg('heart');
    let heartsHtml = '';
    for (let i = 0; i < hud.maxHp; i++) {
      heartsHtml += `<span class="heart-pip ${i < hud.hp ? '' : 'empty'}">${heartSvg}</span>`;
    }
    this.hudHearts.innerHTML = heartsHtml;

    // Room progress beads
    const starSvg = getUiIconSvg('star');
    let roomsHtml = '';
    for (let r = 1; r <= hud.totalRooms; r++) {
      const isBoss = r === hud.totalRooms;
      const cls = r < hud.room ? 'done' : r === hud.room ? 'current' : '';
      if (isBoss) {
        roomsHtml += `<span class="room-bead boss ${cls}" title="Boss room">${starSvg}</span>`;
      } else {
        roomsHtml += `<span class="room-bead ${cls}" title="Room ${r}"></span>`;
      }
    }
    this.hudRooms.innerHTML = roomsHtml;

    // Remaining pill
    this.hudRemaining.textContent = hud.remainingLabel;

    // Hint pill
    if (hud.hintText) {
      this.hintPill.textContent = hud.hintText;
      this.hintPill.classList.remove('empty');
    } else {
      this.hintPill.classList.add('empty');
    }

    // Active mods bar
    if (hud.activeUpgrades.length === 0) {
      this.modsBar.innerHTML = '<span class="mods-empty">Clear a room to add a mod</span>';
    } else {
      this.modsBar.innerHTML = '';
      for (const u of hud.activeUpgrades) {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.className = 'mod-chip';
        chip.style.background = u.accent;
        chip.title = `${u.name}: ${u.tagline}`;
        chip.setAttribute('aria-label', `${u.name}: ${u.tagline}`);
        chip.innerHTML = getUpgradeIconSvg(u.icon);
        chip.addEventListener('click', () => this.showToast(`${u.name} — ${u.tagline}`));
        this.modsBar.appendChild(chip);
      }
    }
  }

  private showUpgradeDraft(choices: UpgradeDef[], subtitle?: string): void {
    this.modalOpen = true;
    this.syncPaused();
    this.upgradeSub.textContent = subtitle || 'Pick one twist for your run';
    this.upgradeCards.innerHTML = '';

    choices.forEach((u, idx) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.id = `upgrade-choice-${idx}`;
      btn.className = 'upgrade-card';
      btn.dataset.upgradeId = u.id;
      btn.innerHTML = `
        <div class="upgrade-icon-box" style="background:${u.accent}">
          ${getUpgradeIconSvg(u.icon)}
        </div>
        <div class="upgrade-meta">
          <div class="upgrade-top-line">
            <span class="upgrade-name">${u.name}</span>
            <span class="upgrade-tag">${u.tag}</span>
          </div>
          <div class="upgrade-desc">${u.tagline}</div>
        </div>
      `;
      btn.addEventListener('click', () => {
        sound.playUpgrade();
        this.upgradeModal.classList.add('hidden');
        this.modalOpen = false;
        this.activeGame?.applyUpgrade(u.id);
        this.syncPaused();
        this.showToast(`Added ${u.name}`);
      });
      this.upgradeCards.appendChild(btn);
    });

    this.upgradeModal.classList.remove('hidden');
  }

  private showRunSummary(summary: RunSummary): void {
    this.modalOpen = true;
    this.syncPaused();

    if (this.activeGame) {
      const prev = this.stats[this.activeGame.id] || { wins: 0, bestRoom: 0, runs: 0 };
      prev.runs += 1;
      if (summary.won) prev.wins += 1;
      prev.bestRoom = Math.max(prev.bestRoom, summary.roomsCleared);
      this.stats[this.activeGame.id] = prev;
      saveStats(this.stats);
    }

    this.summaryBadge.classList.toggle('loss', !summary.won);
    this.summaryBadge.innerHTML = getUiIconSvg(summary.won ? 'trophy' : 'skull');
    this.summaryTitle.textContent = summary.won ? 'Cleared!' : 'Run Over';
    this.summarySub.textContent = summary.won
      ? `${this.activeGame?.name ?? ''} completed · Seed #${summary.seed % 10000}`
      : `Reached room ${Math.min(summary.totalRooms, summary.roomsCleared + 1)} of ${summary.totalRooms} · Seed #${summary.seed % 10000}`;

    this.summaryStats.innerHTML = `
      <div class="stat-box">
        <div class="stat-val">${summary.roomsCleared}/${summary.totalRooms}</div>
        <div class="stat-lbl">Rooms</div>
      </div>
      <div class="stat-box">
        <div class="stat-val">${summary.defeatedCount}</div>
        <div class="stat-lbl">Popped</div>
      </div>
      <div class="stat-box">
        <div class="stat-val">${summary.turnsOrSeconds}</div>
        <div class="stat-lbl">Pace</div>
      </div>
    `;

    this.summaryMods.innerHTML = summary.upgrades
      .map(
        (u) =>
          `<span class="summary-mod-pill"><span class="summary-mod-dot" style="background:${u.accent}"></span>${u.name}</span>`
      )
      .join('');

    this.summarySwitchBtns.innerHTML = '';
    for (const [id, game] of this.games.entries()) {
      if (this.activeGame && id === this.activeGame.id) continue;
      const pill = document.createElement('button');
      pill.type = 'button';
      pill.className = 'secondary-pill';
      pill.textContent = game.name;
      pill.addEventListener('click', () => this.switchGame(id));
      this.summarySwitchBtns.appendChild(pill);
    }

    this.summaryModal.classList.remove('hidden');
  }

  private renderHelp(game: GamePrototype): void {
    this.helpTitle.textContent = `${game.name} — ${game.subtitle}`;
    this.helpSub.textContent = game.chillFactor;
    this.helpControls.textContent = game.controlSummary;
    this.helpLegend.innerHTML = game.legend
      .map(
        (item) => `
      <div class="legend-row">
        <div class="legend-swatch">${getLegendShapeSvg(item.shape, item.color)}</div>
        <div class="legend-text"><strong>${item.label}</strong> — ${item.desc}</div>
      </div>`
      )
      .join('');

    const st = this.stats[game.id];
    const seedPart = this.lastSeed !== null ? ` · Seed #${Math.abs(this.lastSeed) % 10000}` : '';
    if (st && st.runs > 0) {
      this.helpBest.textContent = `${st.runs} runs · ${st.wins} wins · best room ${st.bestRoom}${seedPart}`;
    } else {
      this.helpBest.textContent = `No runs yet on this prototype${seedPart}`;
    }
  }
}
