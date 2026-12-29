import './styles.css';
import { createCascadeGame } from './games/cascade/CascadeGame';
import { createGlideGame } from './games/glide/GlideGame';
import { createLoopGame } from './games/loop/LoopGame';
import { createVectorGame } from './games/vector/VectorGame';
import type { GameId, GamePrototype } from './core/types';
import { LabShell } from './ui/shell';

const prototypes: GamePrototype[] = [
  createVectorGame(),
  createGlideGame(),
  createCascadeGame(),
  createLoopGame(),
];

const shell = new LabShell(prototypes);

const params = new URLSearchParams(window.location.search);
const requestedGame = params.get('game')?.toLowerCase();
const requestedSeed = params.get('seed') || undefined;

const GAME_IDS = new Set<GameId>(['vector', 'glide', 'cascade', 'loop']);
const ALIAS_MAP: Record<string, GameId> = {
  sling: 'vector',
  slide: 'glide',
};

const resolvedGame: GameId | null = requestedGame
  ? GAME_IDS.has(requestedGame as GameId)
    ? (requestedGame as GameId)
    : ALIAS_MAP[requestedGame] ?? null
  : null;

if (resolvedGame) {
  shell.switchGame(resolvedGame, requestedSeed);
} else {
  shell.openHub();
}

declare global {
  interface Window {
    __ROGUE_LAB__?: {
      openHub: () => void;
      switchGame: (id: GameId, seedCode?: string) => void;
      restart: (seedCode?: string) => void;
      setCozy: (cozy: boolean) => void;
      getState: () => Record<string, unknown>;
    };
  }
}

window.__ROGUE_LAB__ = {
  openHub: () => shell.openHub(),
  switchGame: (id, seedCode) => shell.switchGame(id, seedCode),
  restart: (seedCode) => shell.restartRun(seedCode),
  setCozy: (cozy) => shell.setCozy(cozy),
  getState: () => {
    const active = shell.getActiveGame();
    return active
      ? { view: 'game', game: active.meta.id, ...active.getDebugState() }
      : { view: 'hub', game: null };
  },
};
