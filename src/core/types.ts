export const WORLD_W = 390;
export const WORLD_H = 560;

export type GameId = 'vector' | 'glide' | 'cascade' | 'loop';

export type AccentColor = 'sage' | 'terra' | 'cobalt' | 'ochre' | 'plum' | 'gold';

export interface UpgradeDef {
  id: string;
  name: string;
  tagline: string;
  icon: string;
  accent: AccentColor;
  tag: string;
  kind?: 'mod' | 'tile' | 'relic';
  synergies?: string[];
  description?: string;
}

export interface UpgradeOffer extends UpgradeDef {
  synergyNote?: string;
}

export interface RouteOption {
  id: string;
  title: string;
  tag: string;
  accent: AccentColor;
  icon: string;
  rewardLabel: string;
  description: string;
  previewSvg?: string;
}

export interface StatusAction {
  id: string;
  label: string;
  accent: AccentColor;
  enabled: boolean;
  active?: boolean;
}

export interface HudState {
  hp: number;
  maxHp: number;
  tempShields?: number;
  stage: number;
  totalStages: number;
  isEncore?: boolean;
  isBoss?: boolean;
  seedCode: string;
  cozy: boolean;
  remainingLabel: string;
  metricLabel?: string;
  statusText?: string;
  statusAction?: StatusAction | null;
  activeMods: UpgradeDef[];
  hint?: string;
}

export interface SummaryState {
  won: boolean;
  isEncore?: boolean;
  canEncore?: boolean;
  stage: number;
  totalStages: number;
  seedCode: string;
  turns: number;
  popped: number;
  bestChain: number;
  extraStat?: { label: string; value: string };
  activeMods: UpgradeDef[];
}

export interface LegendEntry {
  shape:
    | 'player'
    | 'circle'
    | 'square'
    | 'triangle'
    | 'diamond'
    | 'hexagon'
    | 'octagon'
    | 'star'
    | 'ring'
    | 'bar'
    | 'tile'
    | 'crystal'
    | 'pocket'
    | 'pillar';
  color: string;
  label: string;
  desc: string;
}

export interface GameMetadata {
  id: GameId;
  name: string;
  kicker: string;
  tagline: string;
  controlSummary: string;
  verbPill: string;
  accent: AccentColor;
  icon: string;
  upgradeCount: number;
  totalStages: number;
  legend: LegendEntry[];
}

export interface ShellCallbacks {
  onHudChange: (hud: HudState) => void;
  onOfferUpgrades: (choices: UpgradeOffer[], subtitle?: string) => void;
  onOfferRoutes?: (routes: RouteOption[], subtitle?: string) => void;
  onRunEnd: (summary: SummaryState) => void;
  onToast?: (msg: string) => void;
}

export interface GameDebugState {
  phase: string;
  stage: number;
  hp: number;
  enemies: number;
  upgrades: string[];
  seedCode: string;
  cozy: boolean;
  isEncore?: boolean;
  [key: string]: unknown;
}

export interface GamePrototype {
  readonly meta: GameMetadata;
  mount(canvas: HTMLCanvasElement, callbacks: ShellCallbacks): void;
  unmount(): void;
  startNewRun(seedCode?: string, cozy?: boolean): void;
  continueEncore?(): void;
  applyUpgrade(id: string): void;
  chooseRoute?(routeId: string): void;
  triggerStatusAction?(actionId: string): void;
  setCozy(cozy: boolean): void;
  setPaused(paused: boolean): void;
  getDebugState(): GameDebugState;
}
