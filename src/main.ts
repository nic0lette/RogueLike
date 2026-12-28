import './styles.css';
import type { GameId, GamePrototype } from './core/types';
import { LoopGame } from './games/loop/LoopGame';
import { SlideGame } from './games/slide/SlideGame';
import { SlingGame } from './games/sling/SlingGame';
import { LabShell } from './ui/shell';

const prototypes: GamePrototype[] = [
  new SlingGame(),
  new LoopGame(),
  new SlideGame(),
];

const shell = new LabShell(prototypes);

const params = new URLSearchParams(window.location.search);
const requested = params.get('game');
const initialGame: GameId =
  requested === 'sling' || requested === 'loop' || requested === 'glide'
    ? requested
    : requested === 'slide'
      ? 'glide'
      : 'sling';

shell.switchGame(initialGame);

declare global {
  interface Window {
    __ROGUE_LAB__?: {
      shell: LabShell;
      switchGame: (id: GameId, seed?: number) => void;
      restart: (seed?: number) => void;
      getState: () => unknown;
    };
  }
}

window.__ROGUE_LAB__ = {
  shell,
  switchGame: (id: GameId, seed?: number) => shell.switchGame(id, seed),
  restart: (seed?: number) => shell.restartRun(seed),
  getState: () => shell.getActiveGame()?.getDebugState() ?? null,
};
