// VECTOR v2 ("Zen Toy-Box") — Main browser controller integrating engine, renderer, shared UI & audio.

import { randomSeed } from '../../shared/prng.js';
import { sharedAudio } from '../../shared/audio.js';
import {
  renderHud,
  renderModStrip,
  spawnFloatBadge,
  showModDraft,
  showRouteChoice,
  showModInspector,
  showRunSummary,
  clearModal,
  setMicroHint,
} from '../../shared/ui.js';
import {
  createRun,
  setCozyMode,
  previewShot,
  fireShot,
  pickUpgrade,
  pickRoute,
  enterEncore,
  getDraftOptions,
  getRouteOptions,
  getRunSummary,
  ARENA,
} from './engine.js';
import { UPGRADE_MAP } from './upgrades.js';
import { VectorRenderer } from './renderer.js';

const CANCEL_DRAG_PX = 16;
const MAX_DRAG_PX = 115;
const COZY_STORAGE_KEY = 'vector-cozy-mode';

const appShell = document.getElementById('app-shell');
const hudBar = document.getElementById('hud-bar');
const statusBadge = document.getElementById('status-badge');
const cozyPill = document.getElementById('cozy-pill');
const powerPill = document.getElementById('power-pill');
const playfieldWrap = document.getElementById('playfield-wrap');
const canvas = document.getElementById('arena-canvas');
const calloutLayer = document.getElementById('callout-layer');
const modStrip = document.getElementById('mod-strip');

const renderer = new VectorRenderer(canvas);
sharedAudio.loadMutePreference();

function loadCozyPreference() {
  try {
    return window.localStorage?.getItem(COZY_STORAGE_KEY) === '1';
  } catch {
    return false;
  }
}

function saveCozyPreference(enabled) {
  try {
    window.localStorage?.setItem(COZY_STORAGE_KEY, enabled ? '1' : '0');
  } catch {
    // ignore storage errors
  }
}

function initialSeed() {
  const params = new URLSearchParams(window.location.search);
  const fromUrl = params.get('seed');
  return fromUrl ? fromUrl.trim().toUpperCase().slice(0, 10) : randomSeed(6);
}

let cozyEnabled = loadCozyPreference();
let state = createRun(initialSeed(), { cozyMode: cozyEnabled });
let animQueue = null; // { frames, events, frameIdx, eventCursor, accum }
let lastTs = 0;

// Slingshot input state (drag anywhere on canvas!)
const drag = {
  active: false,
  pointerId: null,
  startX: 0,
  startY: 0,
  currX: 0,
  currY: 0,
  angle: -Math.PI / 2,
  power: 0,
  preview: null,
};

function isAnimating() {
  return animQueue !== null;
}

function updateCozyButton() {
  if (!cozyPill) return;
  cozyPill.classList.toggle('active', cozyEnabled);
  cozyPill.setAttribute('aria-pressed', cozyEnabled ? 'true' : 'false');
}

function updateHud() {
  const alive = state.enemies.filter((e) => e.hp > 0).length;
  renderHud(hudBar, {
    gameName: 'VECTOR',
    seed: state.seed,
    stage: Math.min(state.stage, state.totalStages),
    totalStages: state.totalStages,
    shields: state.shields,
    maxShields: state.maxShields,
    tempShields: state.tempShields,
    muted: sharedAudio.isMuted(),
    metricText: state.encore ? `E${state.stage} • T${state.turn}` : `T${state.turn}`,
    onHome: () => {
      sharedAudio.tap();
      window.location.href = '../../index.html';
    },
    onRestart: () => {
      sharedAudio.tap();
      startNewRun(randomSeed(6));
    },
    onToggleMute: () => {
      sharedAudio.toggleMute();
      sharedAudio.tap();
      updateHud();
    },
  });

  updateCozyButton();

  if (state.phase === 'aim') {
    const isBoss = state.stage === state.totalStages || (state.stage > 7 && state.stage % 5 === 2);
    const bossLabel = isBoss ? 'BOSS • ' : state.encore ? 'ENCORE • ' : '';
    const otLabel = !state.cozyMode && state.stageTurn >= 12 ? ' • OVERTIME' : '';
    statusBadge.textContent = `${bossLabel}STAGE ${state.stage} • ${alive} LEFT${otLabel}`;
  } else if (state.phase === 'draft') {
    statusBadge.textContent = `STAGE ${state.stage} CLEARED`;
  } else if (state.phase === 'route') {
    statusBadge.textContent = 'CHOOSE NEXT ROOM';
  } else if (state.phase === 'victory') {
    statusBadge.textContent = 'RUN COMPLETE';
  } else {
    statusBadge.textContent = 'OUT OF SHIELDS';
  }

  const ownedMods = state.ownedMods.map((id) => UPGRADE_MAP[id]).filter(Boolean);
  renderModStrip(
    modStrip,
    ownedMods,
    (mod) => {
      sharedAudio.tap();
      showModInspector(appShell, mod);
    },
    'NO MODS YET'
  );

  // Subtle Turn 1 micro-hint that disappears after the first shot
  if (state.phase === 'aim' && state.turn === 0 && !isAnimating()) {
    setMicroHint(playfieldWrap, 'Pull anywhere to aim & bounce');
  } else {
    setMicroHint(playfieldWrap, '');
  }
}

function startNewRun(seed) {
  clearModal(appShell);
  animQueue = null;
  drag.active = false;
  drag.power = 0;
  drag.preview = null;
  canvas.classList.remove('dragging');
  powerPill.textContent = 'READY';
  powerPill.classList.remove('hot');
  state = createRun(seed, { cozyMode: cozyEnabled });
  updateHud();
}

function showRouteIfReady() {
  if (state.phase !== 'route') return;
  const routes = getRouteOptions(state);
  if (routes.length === 0) return;
  showRouteChoice(
    appShell,
    routes,
    (route) => {
      sharedAudio.tap();
      pickRoute(state, route.id);
      updateHud();
    },
    {
      kicker: `STAGE ${state.stage + 1}${state.encore ? ' • ENCORE' : ''}`,
      title: 'Next Room',
    }
  );
}

function showDraftIfReady() {
  if (state.phase === 'route') {
    showRouteIfReady();
    return;
  }
  if (state.phase !== 'draft') return;
  const options = getDraftOptions(state);
  sharedAudio.stageClear();
  showModDraft(
    appShell,
    options,
    (mod) => {
      sharedAudio.modTrigger();
      pickUpgrade(state, mod.id);
      updateHud();
      if (state.phase === 'route') {
        showRouteIfReady();
      }
    },
    {
      kicker: `STAGE ${state.stage} CLEAR`,
      title: 'Pick 1 Mod',
      subtitle: 'Pure rule-bending upgrades. Build ricochet chains.',
      ownedCount: state.ownedMods.length,
    }
  );
}

async function copySeedText(seed, btn) {
  let ok = false;
  try {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === 'function') {
      await navigator.clipboard.writeText(seed);
      ok = true;
    }
  } catch {
    ok = false;
  }
  if (!ok) {
    try {
      const ta = document.createElement('textarea');
      ta.value = seed;
      ta.setAttribute('readonly', 'true');
      ta.style.position = 'fixed';
      ta.style.left = '-9999px';
      document.body.appendChild(ta);
      ta.select();
      ok = document.execCommand('copy');
      ta.remove();
    } catch {
      ok = false;
    }
  }
  if (btn) {
    btn.textContent = ok ? 'Copied!' : `#${seed}`;
    btn.classList.toggle('copied', ok);
    setTimeout(() => {
      if (btn.isConnected) {
        btn.textContent = 'Copy Seed';
        btn.classList.remove('copied');
      }
    }, 1500);
  }
}

function showSummaryIfDone() {
  if (state.phase !== 'victory' && state.phase !== 'game_over') return;
  const summary = getRunSummary(state);
  if (summary.won) sharedAudio.victory();
  else sharedAudio.gameOver();

  const backdrop = showRunSummary(appShell, summary, {
    onNewRun: () => startNewRun(randomSeed(6)),
    onReplaySeed: (seed) => startNewRun(seed),
    onBackToLab: () => {
      window.location.href = '../../index.html';
    },
  });

  // Inject Encore → (on Victory) and one-tap Copy Seed without touching shared/ui.js
  const actions = backdrop?.querySelector('.summary-actions');
  if (actions) {
    const newRunBtn = actions.querySelector('#btn-new-run');
    const replayBtn = actions.querySelector('#btn-replay-seed');
    const labBtn = actions.querySelector('#btn-summary-lab');

    if (summary.won) {
      const encoreBtn = document.createElement('button');
      encoreBtn.type = 'button';
      encoreBtn.id = 'btn-encore';
      encoreBtn.className = 'btn btn-sage full';
      encoreBtn.textContent = 'Encore →';
      encoreBtn.addEventListener('click', () => {
        sharedAudio.modTrigger();
        clearModal(appShell);
        enterEncore(state);
        updateHud();
        showDraftIfReady();
      });
      actions.insertBefore(encoreBtn, actions.firstChild);
      if (newRunBtn) {
        newRunBtn.classList.remove('full', 'btn-sage');
        newRunBtn.classList.add('btn-secondary');
      }
    }

    const copyBtn = document.createElement('button');
    copyBtn.type = 'button';
    copyBtn.id = 'btn-copy-seed';
    copyBtn.className = 'btn btn-secondary';
    copyBtn.textContent = 'Copy Seed';
    copyBtn.addEventListener('click', () => {
      sharedAudio.tap();
      copySeedText(summary.seed, copyBtn);
    });

    if (replayBtn && labBtn) {
      actions.insertBefore(copyBtn, labBtn);
    } else {
      actions.appendChild(copyBtn);
    }
    if (!summary.won && labBtn) {
      labBtn.classList.add('full');
    }
  }
}

let shotChainIdx = 0;
let shotBumperIdx = 0;

function triggerEventFeedback(ev) {
  renderer.addEventEffects(ev);
  if (ev.type === 'wall_bounce') {
    sharedAudio.bounce((ev.count || 1) - 1);
  } else if (ev.type === 'bumper_hit') {
    sharedAudio.bounce(Math.min(9, 2 + shotBumperIdx));
    shotBumperIdx += 1;
  } else if (ev.type === 'chime_ping') {
    sharedAudio.chain(Math.min(9, ev.noteIdx ?? shotChainIdx));
    shotChainIdx += 1;
  } else if (ev.type === 'chime_orb') {
    sharedAudio.bounce(Math.min(9, 5 + shotChainIdx));
  } else if (ev.type === 'pedestal_hit') {
    sharedAudio.stageClear();
  } else if (ev.type === 'boost_pad') {
    sharedAudio.tap();
  } else if (ev.type === 'impact') {
    sharedAudio.impact(ev.amount >= 2 ? 1.35 : 0.85);
    sharedAudio.chain(Math.min(9, shotChainIdx));
    shotChainIdx += 1;
  } else if (ev.type === 'enemy_collision') {
    sharedAudio.chain(Math.min(9, 2 + shotChainIdx));
    shotChainIdx += 1;
  } else if (ev.type === 'enemy_clear') {
    sharedAudio.shatter();
    sharedAudio.chain(Math.min(9, shotChainIdx));
    shotChainIdx += 1;
  } else if (ev.type === 'void_fall') {
    sharedAudio.chain(Math.min(9, 4 + shotChainIdx));
    shotChainIdx += 1;
  } else if (ev.type === 'player_hurt') {
    sharedAudio.hurt();
    const pos = renderer.arenaToPercent(ev.x, ev.y);
    spawnFloatBadge(calloutLayer, pos.xPct, pos.yPct, ev.cozy ? 'COZY' : '-1 SHIELD', ev.cozy ? '#3D8361' : '#D95D39');
  } else if (ev.type === 'mod_trigger') {
    sharedAudio.modTrigger();
  }
}

function launchShot(angle, power) {
  if (state.phase !== 'aim' || isAnimating()) return;
  shotChainIdx = 0;
  shotBumperIdx = 0;
  const result = fireShot(state, angle, power);
  setMicroHint(playfieldWrap, '');

  const frames = result.frames || [];
  const events = result.events || [];
  const notableEvents = [];
  const modCounts = new Map();
  let bumpCount = 0;
  for (const ev of events) {
    if (ev.type === 'mod_trigger') {
      const c = (modCounts.get(ev.modId) || 0) + 1;
      modCounts.set(ev.modId, c);
      if (c > 2) continue;
    } else if (ev.type === 'bumper_hit') {
      bumpCount += 1;
      if (bumpCount > 3) continue;
    }
    notableEvents.push(ev);
  }

  animQueue = {
    frames: frames.length > 0 ? frames : [null],
    events: notableEvents,
    frameIdx: 0,
    eventCursor: 0,
    accum: 0,
    stepDur: Math.min(0.036, Math.max(0.016, 1.1 / Math.max(18, frames.length))),
    chainTotal: result.turnStats?.chain || 0,
  };

  sharedAudio.tap();
}

function onPointerDown(e) {
  sharedAudio.unlock();
  if (state.phase !== 'aim' || isAnimating()) return;
  if (e.button !== undefined && e.button !== 0) return;

  drag.active = true;
  drag.pointerId = e.pointerId;
  drag.startX = e.clientX;
  drag.startY = e.clientY;
  drag.currX = e.clientX;
  drag.currY = e.clientY;
  drag.power = 0;
  drag.preview = null;
  canvas.setPointerCapture?.(e.pointerId);
  canvas.classList.add('dragging');
}

function onPointerMove(e) {
  if (!drag.active || e.pointerId !== drag.pointerId) return;
  drag.currX = e.clientX;
  drag.currY = e.clientY;

  const pullDx = drag.startX - drag.currX;
  const pullDy = drag.startY - drag.currY;
  const dist = Math.hypot(pullDx, pullDy);

  if (dist < CANCEL_DRAG_PX) {
    drag.power = 0;
    drag.preview = null;
    powerPill.textContent = 'CANCEL';
    powerPill.classList.remove('hot');
    return;
  }

  const power = Math.min(1, ((dist - CANCEL_DRAG_PX) / (MAX_DRAG_PX - CANCEL_DRAG_PX)) * 0.85 + 0.15);
  const angle = Math.atan2(pullDy, pullDx);
  drag.angle = angle;
  drag.power = power;
  drag.preview = previewShot(state, angle, power);

  const pct = Math.round(power * 100);
  powerPill.textContent = `${pct}%`;
  powerPill.classList.toggle('hot', power >= 0.78);
}

function onPointerUp(e) {
  if (!drag.active || e.pointerId !== drag.pointerId) return;
  const shouldFire = drag.power > 0.1;
  const shotAngle = drag.angle;
  const shotPower = drag.power;

  drag.active = false;
  drag.pointerId = null;
  drag.power = 0;
  drag.preview = null;
  canvas.classList.remove('dragging');
  powerPill.textContent = 'READY';
  powerPill.classList.remove('hot');

  if (shouldFire) {
    launchShot(shotAngle, shotPower);
  }
}

function onPointerCancel(e) {
  if (!drag.active || e.pointerId !== drag.pointerId) return;
  drag.active = false;
  drag.pointerId = null;
  drag.power = 0;
  drag.preview = null;
  canvas.classList.remove('dragging');
  powerPill.textContent = 'READY';
  powerPill.classList.remove('hot');
}

if (cozyPill) {
  cozyPill.addEventListener('click', () => {
    sharedAudio.unlock();
    sharedAudio.tap();
    cozyEnabled = !cozyEnabled;
    saveCozyPreference(cozyEnabled);
    setCozyMode(state, cozyEnabled);
    updateHud();
  });
}

playfieldWrap.addEventListener('pointerdown', onPointerDown);
window.addEventListener('pointermove', onPointerMove);
window.addEventListener('pointerup', onPointerUp);
window.addEventListener('pointercancel', onPointerCancel);
window.addEventListener('resize', () => renderer.resize());

// Main animation loop
function tick(ts) {
  const dt = lastTs ? Math.min(0.05, (ts - lastTs) / 1000) : 0.016;
  lastTs = ts;

  renderer.stepEffects(dt);

  let currentFrame = null;
  if (animQueue) {
    animQueue.accum += dt;
    while (animQueue && animQueue.accum >= animQueue.stepDur) {
      animQueue.accum -= animQueue.stepDur;
      animQueue.frameIdx += 1;

      const ratio = animQueue.frameIdx / Math.max(1, animQueue.frames.length - 1);
      while (animQueue.eventCursor < animQueue.events.length) {
        const nextEv = animQueue.events[animQueue.eventCursor];
        const dueFrame =
          typeof nextEv.frameIdx === 'number'
            ? nextEv.frameIdx
            : Math.floor((animQueue.eventCursor / Math.max(1, animQueue.events.length)) * Math.max(1, animQueue.frames.length - 1));
        if (dueFrame <= animQueue.frameIdx || (typeof nextEv.frameIdx !== 'number' && ratio >= 1)) {
          triggerEventFeedback(nextEv);
          animQueue.eventCursor += 1;
        } else {
          break;
        }
      }

      if (animQueue.frameIdx >= animQueue.frames.length) {
        const chainTotal = animQueue.chainTotal || 0;
        while (animQueue.eventCursor < animQueue.events.length) {
          triggerEventFeedback(animQueue.events[animQueue.eventCursor]);
          animQueue.eventCursor += 1;
        }
        if (chainTotal >= 4) {
          const pPos = renderer.arenaToPercent(state.player.x, Math.max(48, state.player.y - 28));
          spawnFloatBadge(calloutLayer, pPos.xPct, pPos.yPct, `${chainTotal}x CHAIN!`, '#D99B26');
        }
        animQueue = null;
        updateHud();
        if (state.phase === 'draft' || state.phase === 'route') showDraftIfReady();
        else if (state.phase === 'victory' || state.phase === 'game_over') showSummaryIfDone();
        break;
      }
    }
    if (animQueue) {
      currentFrame = animQueue.frames[Math.min(animQueue.frameIdx, animQueue.frames.length - 1)];
    }
  }

  const aimPayload =
    drag.active
      ? (drag.power > 0.1
          ? { angle: drag.angle, power: drag.power, preview: drag.preview, canceling: false }
          : { angle: drag.angle, power: 0, preview: null, canceling: true })
      : null;

  renderer.render(state, {
    frame: currentFrame,
    aim: aimPayload,
    showIntents: state.phase === 'aim' && !isAnimating(),
  });

  requestAnimationFrame(tick);
}

// Read-only debug/inspection hook for automated tests (no state mutation)
Object.defineProperty(window, '__VECTOR_TEST__', {
  configurable: true,
  get() {
    return {
      arena: { ...ARENA },
      seed: state.seed,
      stage: state.stage,
      totalStages: state.totalStages,
      encore: Boolean(state.encore),
      cozyMode: Boolean(state.cozyMode),
      roomArchetype: state.roomArchetype,
      turn: state.turn,
      phase: state.phase,
      shields: state.shields,
      maxShields: state.maxShields,
      tempShields: state.tempShields,
      ownedMods: state.ownedMods.slice(),
      draftOptions: state.draftOptions.slice(),
      routeOptions: (state.routeOptions || []).slice(),
      chimesCount: (state.chimes || []).length,
      boostLanesCount: (state.boostLanes || []).length,
      pedestalsCount: (state.pedestals || []).filter((p) => !p.collected).length,
      enemiesAlive: state.enemies.filter((e) => e.hp > 0).length,
      player: { x: state.player.x, y: state.player.y },
      animating: isAnimating(),
      stats: { ...state.stats },
    };
  },
});

updateHud();
requestAnimationFrame(tick);
