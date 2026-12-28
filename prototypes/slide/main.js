// Browser controller for SLIDE — wires engine, ceramic renderer, one-thumb controls, shared UI & audio.

import {
  createRun,
  cloneState,
  getLegalActions,
  applyAction,
  getDraftOptions,
  pickUpgrade,
  getRouteOptions,
  pickRoute,
  getRunSummary,
  hasMod,
  STAGE_OVERTIME_TURN,
} from './engine.js';
import { UPGRADE_MAP } from './upgrades.js';
import { SlideRenderer } from './renderer.js';
import { sharedAudio } from '../../shared/audio.js';
import {
  renderHud,
  renderModStrip,
  spawnFloatBadge,
  clearModal,
  showModDraft,
  showRouteChoice,
  showModInspector,
  showRunSummary,
  setMicroHint,
  createIconSvg,
} from '../../shared/ui.js';

const TURN_1_HINT = 'Tap a tile or swipe — shove foes into pits & walls';
const WAIT_MOD_IDS = ['SHOCKWAVE_WAIT', 'GRAPPLE_WAIT', 'CROSS_SWAP', 'SPRING_FORGE'];
const SWIPE_MIN_PX = 22;

const appEl = document.getElementById('app');
const hudEl = document.getElementById('hud');
const statusRoomEl = document.getElementById('status-room');
const statusTurnEl = document.getElementById('status-turn');
const playfieldEl = document.getElementById('playfield');
const calloutLayerEl = document.getElementById('callout-layer');
const modStripEl = document.getElementById('mod-strip');
const waitBtnEl = document.getElementById('btn-wait');
const canvasEl = document.getElementById('board-canvas');

sharedAudio.loadMutePreference();

const renderer = new SlideRenderer(canvasEl);

let state = null;
let legalActions = [];
let busy = false;
let pendingSummary = null;
let pointerStart = null;
let hintDismissed = false;

// Give the Wait button a subtle icon once
waitBtnEl.prepend(createIconSvg('wait'));

function generateRandomSeed() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = 'SL';
  for (let i = 0; i < 4; i++) {
    out += chars[Math.floor(Math.random() * chars.length)];
  }
  return out;
}

function getInitialSeed() {
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get('seed');
  if (fromUrl && fromUrl.trim()) {
    return fromUrl.trim().toUpperCase().slice(0, 12);
  }
  return generateRandomSeed();
}

function playSound(name, arg) {
  switch (name) {
    case 'tap':
      sharedAudio.tap();
      break;
    case 'step':
      sharedAudio.step();
      break;
    case 'bounce':
      sharedAudio.bounce(arg ?? 0);
      break;
    case 'impact':
      sharedAudio.impact(arg ?? 1);
      break;
    case 'chain':
      sharedAudio.chain(arg ?? 0);
      break;
    case 'modTrigger':
      sharedAudio.modTrigger();
      break;
    case 'shatter':
      sharedAudio.shatter();
      break;
    case 'hurt':
      sharedAudio.hurt();
      break;
    case 'stageClear':
      sharedAudio.stageClear();
      break;
    case 'victory':
      sharedAudio.victory();
      break;
    case 'gameOver':
      sharedAudio.gameOver();
      break;
    default:
      break;
  }
}

function updateUI() {
  if (!state) return;

  renderHud(hudEl, {
    gameName: 'SLIDE',
    seed: state.seed,
    stage: state.stage,
    totalStages: state.totalStages,
    shields: state.player.shields,
    maxShields: state.player.maxShields,
    tempShields: state.player.tempShields,
    muted: sharedAudio.isMuted(),
    metricText: state.enemies.length ? `${state.enemies.length} FOE${state.enemies.length === 1 ? '' : 'S'}` : 'CLEAR',
    onHome: () => {
      sharedAudio.unlock();
      window.location.href = '../../index.html';
    },
    onRestart: () => {
      sharedAudio.unlock();
      sharedAudio.tap();
      startRun(generateRandomSeed());
    },
    onToggleMute: () => {
      sharedAudio.toggleMute();
      if (!sharedAudio.isMuted()) {
        sharedAudio.unlock();
        sharedAudio.tap();
      }
      updateUI();
    },
  });

  statusRoomEl.textContent = `Stage ${Math.min(state.stage, state.totalStages)} · ${state.routeLabel || 'Grid'}`;
  const isOvertime = (state.stageTurn ?? 1) >= STAGE_OVERTIME_TURN;
  statusTurnEl.textContent = `Turn ${state.turn}${state.stats.bestChain > 1 ? ` · Chain ×${state.stats.bestChain}` : ''}${isOvertime ? ' · Overtime' : ''}`;

  const activeMods = state.ownedMods.map((id) => UPGRADE_MAP[id]).filter(Boolean);
  renderModStrip(
    modStripEl,
    activeMods,
    (mod) => {
      sharedAudio.unlock();
      sharedAudio.tap();
      showModInspector(appEl, mod);
    },
    'NO MODS YET',
  );

  const hasWaitMod = WAIT_MOD_IDS.some((id) => hasMod(state, id));
  waitBtnEl.classList.toggle('has-pulse', hasWaitMod);
  waitBtnEl.disabled = state.phase !== 'playing';
  const labelNode = waitBtnEl.lastChild;
  if (labelNode && labelNode.nodeType === Node.TEXT_NODE) {
    labelNode.textContent = hasWaitMod ? ' Pulse' : ' Wait / Pulse';
  }

  if (state.phase === 'playing' && state.stage === 1 && state.turn === 1 && !hintDismissed) {
    setMicroHint(playfieldEl, TURN_1_HINT);
  } else {
    setMicroHint(playfieldEl, '');
  }
}

function syncPhaseModals() {
  if (!state) return;

  if (state.phase === 'draft') {
    const options = getDraftOptions(state);
    showModDraft(
      appEl,
      options,
      (mod) => {
        sharedAudio.unlock();
        sharedAudio.chain(4);
        pickUpgrade(state, mod.id);
        updateUI();
        syncPhaseModals();
      },
      {
        kicker: `STAGE ${state.stage} CLEAR`,
        title: 'Pick 1 Kinetic Mod',
        subtitle: 'Every upgrade reshapes how tiles & foes slide.',
        ownedCount: state.ownedMods.length,
      },
    );
  } else if (state.phase === 'route') {
    const routes = getRouteOptions(state);
    showRouteChoice(
      appEl,
      routes,
      (route) => {
        sharedAudio.unlock();
        sharedAudio.tap();
        pickRoute(state, route.id);
        legalActions = getLegalActions(state);
        renderer.setState(state, legalActions);
        updateUI();
      },
      {
        kicker: `ENTERING STAGE ${state.stage + 1}`,
        title: 'Choose Next Room',
      },
    );
  } else if (state.phase === 'victory' || state.phase === 'gameover') {
    const summary = getRunSummary(state);
    pendingSummary = summary;
    showRunSummary(appEl, summary, {
      onNewRun: () => {
        sharedAudio.unlock();
        sharedAudio.tap();
        startRun(generateRandomSeed());
      },
      onReplaySeed: (seed) => {
        sharedAudio.unlock();
        sharedAudio.tap();
        startRun(seed);
      },
      onBackToLab: () => {
        window.location.href = '../../index.html';
      },
    });
  }
}

function startRun(seed) {
  clearModal(appEl);
  pendingSummary = null;
  busy = false;
  hintDismissed = false;
  state = createRun(seed);
  legalActions = getLegalActions(state);
  renderer.cancelPlayback(state, legalActions);
  renderer.resize();
  updateUI();

  // Gently update URL seed without reloading
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('seed', state.seed);
    window.history.replaceState({}, '', url);
  } catch {
    // ignore history errors on file://
  }
}

async function performAction(action) {
  if (!state || state.phase !== 'playing' || !action) return;
  if (busy) {
    // Allow fast players to snap straight through the current animation
    renderer.cancelPlayback(state, legalActions);
    busy = false;
  }

  sharedAudio.unlock();
  hintDismissed = true;
  setMicroHint(playfieldEl, '');

  const prevState = cloneState(state);
  const result = applyAction(state, action);
  const events = result.events || [];
  legalActions = getLegalActions(state);

  busy = true;
  updateUI();

  await renderer.playEvents(prevState, state, events, {
    onSound: playSound,
    onFloatBadge: (xPct, yPct, text, color) => {
      spawnFloatBadge(calloutLayerEl, xPct, yPct, text, color);
    },
  });

  busy = false;
  renderer.setState(state, legalActions);
  updateUI();
  syncPhaseModals();
}

function findActionForTile(gx, gy) {
  if (!legalActions.length) return null;
  // Prioritize direct actions on tapped tile (shove/vault/swap/step/wait)
  return legalActions.find((a) => a.x === gx && a.y === gy) || null;
}

function findActionForDirection(dx, dy) {
  if (!legalActions.length) return null;
  // Prefer shove or step in the swiped direction
  return (
    legalActions.find((a) => a.type === 'shove' && a.dx === dx && a.dy === dy) ||
    legalActions.find((a) => a.type === 'step' && a.dx === dx && a.dy === dy) ||
    legalActions.find((a) => a.type === 'vault' && a.dx === dx && a.dy === dy) ||
    null
  );
}

// --- One-thumb pointer input (tap tile OR swipe orthogonally) ---

canvasEl.addEventListener('pointerdown', (e) => {
  if (!state || state.phase !== 'playing') return;
  sharedAudio.unlock();
  pointerStart = {
    x: e.clientX,
    y: e.clientY,
    tile: renderer.hitTestTile(e.clientX, e.clientY),
    id: e.pointerId,
  };
  canvasEl.setPointerCapture?.(e.pointerId);
});

canvasEl.addEventListener('pointermove', (e) => {
  if (!state || state.phase !== 'playing') {
    renderer.setHover(null);
    return;
  }
  const tile = renderer.hitTestTile(e.clientX, e.clientY);
  renderer.setHover(tile);
});

canvasEl.addEventListener('pointerleave', () => {
  renderer.setHover(null);
});

canvasEl.addEventListener('pointerup', (e) => {
  if (!pointerStart || pointerStart.id !== e.pointerId) return;
  const dxPx = e.clientX - pointerStart.x;
  const dyPx = e.clientY - pointerStart.y;
  const dist = Math.hypot(dxPx, dyPx);
  const startTile = pointerStart.tile;
  pointerStart = null;

  if (!state || state.phase !== 'playing') return;

  if (dist >= SWIPE_MIN_PX) {
    // Orthogonal swipe
    const dir =
      Math.abs(dxPx) >= Math.abs(dyPx)
        ? { dx: Math.sign(dxPx), dy: 0 }
        : { dx: 0, dy: Math.sign(dyPx) };
    const act = findActionForDirection(dir.dx, dir.dy);
    if (act) performAction(act);
    return;
  }

  // Tap highlighted tile (or own tile to Wait)
  const hit = renderer.hitTestTile(e.clientX, e.clientY) || startTile;
  if (!hit) return;
  const act = findActionForTile(hit.x, hit.y);
  if (act) {
    performAction(act);
  }
});

canvasEl.addEventListener('pointercancel', () => {
  pointerStart = null;
  renderer.setHover(null);
});

waitBtnEl.addEventListener('click', () => {
  if (!state || state.phase !== 'playing') return;
  const waitAct = legalActions.find((a) => a.type === 'wait');
  if (waitAct) performAction(waitAct);
});

// Desktop convenience keys (Arrows / WASD / Space to Wait)
window.addEventListener('keydown', (e) => {
  if (pendingSummary) return;
  if (!state || state.phase !== 'playing') return;
  if (appEl.querySelector('.modal-backdrop')) return;

  let act = null;
  if (e.key === 'ArrowUp' || e.key === 'w' || e.key === 'W') act = findActionForDirection(0, -1);
  else if (e.key === 'ArrowDown' || e.key === 's' || e.key === 'S') act = findActionForDirection(0, 1);
  else if (e.key === 'ArrowLeft' || e.key === 'a' || e.key === 'A') act = findActionForDirection(-1, 0);
  else if (e.key === 'ArrowRight' || e.key === 'd' || e.key === 'D') act = findActionForDirection(1, 0);
  else if (e.key === ' ' || e.key === '.') act = legalActions.find((a) => a.type === 'wait');

  if (act) {
    e.preventDefault();
    performAction(act);
  }
});

// Boot
startRun(getInitialSeed());
