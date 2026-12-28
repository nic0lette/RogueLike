export const WORLD_W = 390;
export const WORLD_H = 560;

export type GameId = 'sling' | 'loop' | 'glide' | 'drift';

export interface UpgradeDef {
  id: string;
  name: string;
  tagline: string;
  icon: string;
  accent: string;
  tag: string;
}

export interface HudSnapshot {
  hp: number;
  maxHp: number;
  room: number;
  totalRooms: number;
  remainingLabel: string;
  activeUpgrades: UpgradeDef[];
  hintText: string;
  seed: number;
  isBossRoom?: boolean;
}

export interface RunSummary {
  won: boolean;
  roomsCleared: number;
  totalRooms: number;
  defeatedCount: number;
  turnsOrSeconds: string;
  upgrades: UpgradeDef[];
  seed: number;
}

export interface LegendItem {
  shape: 'circle' | 'square' | 'triangle' | 'diamond' | 'hexagon' | 'octagon' | 'monolith' | 'star' | 'player' | 'ring';
  color: string;
  label: string;
  desc: string;
}

export interface GameCallbacks {
  onHudChange: (hud: HudSnapshot) => void;
  onOfferUpgrades: (choices: UpgradeDef[], subtitle?: string) => void;
  onRunEnd: (summary: RunSummary) => void;
}

export interface GameDebugState {
  phase: string;
  room: number;
  hp: number;
  enemies: number;
  upgrades: string[];
  [key: string]: unknown;
}

export interface GamePrototype {
  id: GameId;
  name: string;
  subtitle: string;
  controlSummary: string;
  chillFactor: string;
  legend: LegendItem[];
  mount(canvas: HTMLCanvasElement, callbacks: GameCallbacks): void;
  unmount(): void;
  startNewRun(seed?: number): void;
  applyUpgrade(id: string): void;
  setPaused(paused: boolean): void;
  getDebugState(): GameDebugState;
}
