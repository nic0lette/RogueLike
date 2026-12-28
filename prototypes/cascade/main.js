// Main entry point for CASCADE — wires headless engine, Canvas 2D renderer, shared UI, and Web Audio.

import { randomSeed } from '../../shared/prng.js';
import { sharedAudio } from '../../shared/audio.js';
import {
  createIconSvg,
  renderHud,
  renderModStrip,
  spawnFloatBadge,
  clearModal,
  showModDraft,
  showModInspector,
  showRunSummary,
  setMicroHint,
} from '../../shared/ui.js';
import { TILE_MAP } from './upgrades.js';
import {
  createRun,
  getCell,
  getBagCounts,
  getValidPlacements,
  hasRelic,
  previewPlacement,
  placeTile,
  useShiftAbility,
  getDraftOptions,
  pickUpgrade,
  getOwnedMods,
  getRunSummary,
} from './engine.js';
import { CascadeRenderer } from './renderer.js';

const appShell = document.getElementById('app-shell');
const hudBar = document.getElementById('hud-bar');
const statusLeft = document.getElementById('status-left');
const bonusBanner = document.getElementById('bonus-banner');
const bagBtn = document.getElementById('btn-bag');
const playfieldWrap = document.getElementById('playfield-wrap');
const calloutLayer = document.getElementById('callout-layer');
const canvas = document.getElementById('cascade-canvas');
const handRow = document.getElementById('hand-row');
const previewSummary = document.getElementById('preview-summary');
const shiftBtn = document.getElementById('btn-shift');
const placeBtn = document.getElementById('btn-place');
const modStrip = document.getElementById('mod-strip');

sharedAudio.loadMutePreference();

const renderer = new CascadeRenderer(canvas);
renderer.start();

// Build shift button icon once
shiftBtn.innerHTML = '';
shiftBtn.appendChild(createIconSvg('shift', '#FDFBF7'));
shiftBtn.appendChild(document.createTextNode('Shift'));

let state = null;
let selectedHandIndex = 0;
let previewCell = null; // { col, row }
let currentPreview = null;
let bestHints = { byHand: {}, bestHandIndex: -1 };
let inputLocked = false;
let hasPlacedOnce = false;

function getUrlSeed() {
  try {
    const p = new URLSearchParams(window.location.search);
    const s = p.get('seed');
    if (s && s.trim()) return s.trim().toUpperCase().slice(0, 12);
  } catch {
    // ignore
  }
  return null;
}

function recomputeBestHints() {
  const byHand = {};
  let bestHandIndex = -1;
  let globalBestScore = -1;

  if (state && state.phase === 'play') {
    const moves = getValidPlacements(state);
    for (const mv of moves) {
      const pv = previewPlacement(state, mv.handIndex, mv.col, mv.row);
      if (!pv.valid) continue;
      let score =
        pv.totalKills * 120 +
        pv.totalDamage * 18 +
        pv.chainCount * 10 +
        pv.relayNodes.length * 5 +
        (pv.triggersBonus ? 60 : 0);
      const cell = getCell(state, mv.col, mv.row);
      if (cell && cell.amp) score += 12;
      if (mv.isReplace && cell && cell.tile && pv.totalKills === 0 && pv.chainCount < 3) {
        score -= cell.tile.durability * 8;
      }

      const prevBest = byHand[mv.handIndex];
      if (!prevBest || score > prevBest.score) {
        byHand[mv.handIndex] = {
          col: mv.col,
          row: mv.row,
          score,
          chainCount: pv.chainCount,
          totalKills: pv.totalKills,
          totalDamage: pv.totalDamage,
        };
      }
      if (score > globalBestScore) {
        globalBestScore = score;
        bestHandIndex = mv.handIndex;
      }
    }

    // Only highlight genuinely rewarding moves (avoid distracting noise on dead boards)
    for (const key of Object.keys(byHand)) {
      const entry = byHand[key];
      if (entry.score < 22) delete byHand[key];
    }
    if (globalBestScore < 22 || !byHand[bestHandIndex]) {
      bestHandIndex = -1;
    }
  }

  bestHints = { byHand, bestHandIndex };
  syncBestHintToRenderer();
}

function syncBestHintToRenderer() {
  if (!state || state.phase !== 'play' || selectedHandIndex < 0) {
    renderer.setBestHint(null);
    return;
  }
  renderer.setBestHint(bestHints.byHand[selectedHandIndex] || null);
}

function startRun(seed = null) {
  clearModal(appShell);
  const runSeed = seed || randomSeed(6);
  state = createRun(runSeed);
  selectedHandIndex = state.hand.length > 0 ? 0 : -1;
  previewCell = null;
  currentPreview = null;
  inputLocked = false;
  hasPlacedOnce = false;

  renderer.setState(state);
  renderer.setPreview(null, selectedHandIndex, null);
  recomputeBestHints();
  syncAllUI();
}

function syncAllUI() {
  if (!state) return;

  renderHud(hudBar, {
    gameName: 'CASCADE',
    seed: state.seed,
    stage: state.stage,
    totalStages: state.totalStages,
    shields: state.shields,
    maxShields: state.maxShields,
    muted: sharedAudio.isMuted(),
    metricText: state.stats.bestChain >= 2 ? `BEST ×${state.stats.bestChain}` : '',
    onHome: () => {
      window.location.href = '../../index.html';
    },
    onRestart: () => {
      sharedAudio.tap();
      startRun(randomSeed(6));
    },
    onToggleMute: () => {
      sharedAudio.unlock();
      sharedAudio.toggleMute();
      syncAllUI();
    },
  });

  const waveLabel =
    state.totalWaves > 1 ? ` • W${state.wave}/${state.totalWaves}` : '';
  const bossTag = state.stage === state.totalStages ? ' • BOSS SEAL' : '';
  statusLeft.textContent = `STAGE ${state.stage}${waveLabel}${bossTag} • T${state.stats.totalTurns}`;
  bonusBanner.hidden = !state.bonusActionReady;
  bagBtn.textContent = `BAG ${state.bag.length} (${state.drawPile.length})`;

  renderHand();
  renderActionBar();
  renderModStrip(
    modStrip,
    getOwnedMods(state),
    (mod) => {
      sharedAudio.tap();
      showModInspector(appShell, mod);
    },
    'NO MODS YET'
  );

  // Subtle Turn 1 micro-hint
  if (state.phase === 'play' && state.stats.totalTurns === 0 && !hasPlacedOnce) {
    setMicroHint(playfieldWrap, 'Pick a tile, tap a cell, tap again to ripple');
  } else {
    setMicroHint(playfieldWrap, '');
  }
}

function renderHand() {
  handRow.innerHTML = '';
  state.hand.forEach((tileId, idx) => {
    const def = TILE_MAP[tileId];
    if (!def) return;

    const cardHint = bestHints.byHand[idx];
    const isBestCard = idx === bestHints.bestHandIndex && Boolean(cardHint);

    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'tile-card';
    if (idx === selectedHandIndex) btn.classList.add('selected');
    if (isBestCard) btn.classList.add('has-best');
    btn.disabled = inputLocked || state.phase !== 'play';
    btn.dataset.handIndex = String(idx);
    btn.setAttribute('aria-pressed', idx === selectedHandIndex ? 'true' : 'false');

    // Subtle juicy badge when a tile can shatter or spark a chain
    if (cardHint && (cardHint.totalKills > 0 || cardHint.chainCount >= 2)) {
      const badge = document.createElement('span');
      badge.className = 'tile-card-juicy';
      badge.textContent =
        cardHint.chainCount >= 2 ? `C${cardHint.chainCount}` : '★';
      badge.title =
        cardHint.chainCount >= 2
          ? `Chain ${cardHint.chainCount} hint`
          : 'Shatter hint';
      btn.appendChild(badge);
    }

    // Durability dots in corner
    const durWrap = document.createElement('span');
    durWrap.className = 'tile-card-dur';
    durWrap.title = `${def.durability} turn durability`;
    for (let d = 0; d < def.durability; d++) {
      const dot = document.createElement('span');
      dot.className = 'tile-card-dur-dot';
      durWrap.appendChild(dot);
    }
    btn.appendChild(durWrap);

    const glyph = document.createElement('div');
    glyph.className = 'tile-card-glyph';
    glyph.appendChild(createIconSvg(def.glyph, def.color));
    btn.appendChild(glyph);

    const name = document.createElement('span');
    name.className = 'tile-card-name';
    name.textContent = def.name;
    btn.appendChild(name);

    const hint = document.createElement('span');
    hint.className = 'tile-card-hint';
    hint.textContent = def.shortRule || def.tag;
    btn.appendChild(hint);

    btn.addEventListener('click', () => {
      if (inputLocked || state.phase !== 'play') return;
      sharedAudio.unlock();
      sharedAudio.tap();
      selectedHandIndex = idx;
      syncBestHintToRenderer();
      if (previewCell) {
        updatePreview(previewCell.col, previewCell.row);
      } else {
        renderer.setPreview(null, selectedHandIndex, null);
      }
      renderHand();
      renderActionBar();
    });

    handRow.appendChild(btn);
  });
}

function renderActionBar() {
  const ownsShift = hasRelic(state, 'GRAVITY_SHIFT');
  shiftBtn.hidden = !ownsShift;
  shiftBtn.disabled = inputLocked || state.phase !== 'play' || state.shiftUsedThisStage;

  if (currentPreview && currentPreview.valid && state.phase === 'play') {
    placeBtn.disabled = inputLocked;
    placeBtn.textContent = currentPreview.isOvercharge ? 'Overcharge' : 'Place';
    const parts = [];
    if (currentPreview.chainCount >= 2) parts.push(`×${currentPreview.chainCount}`);
    if (currentPreview.totalDamage > 0) parts.push(`${currentPreview.totalDamage} dmg`);
    if (currentPreview.totalKills > 0) parts.push(`${currentPreview.totalKills} shatter`);
    if (currentPreview.triggersBonus) parts.push('+1 act');
    previewSummary.innerHTML = parts.length
      ? `<strong>${parts.join(' • ')}</strong>`
      : currentPreview.isOvercharge
      ? 'Replace & fire tile'
      : 'Tap cell again or Place';
  } else {
    placeBtn.disabled = true;
    placeBtn.textContent = 'Place';
    const activeTile = state.hand[selectedHandIndex]
      ? TILE_MAP[state.hand[selectedHandIndex]]
      : null;
    previewSummary.textContent = activeTile
      ? `${activeTile.name}: tap a socket`
      : 'Select a tile & tap a cell';
  }
}

function updatePreview(col, row) {
  if (selectedHandIndex < 0 || selectedHandIndex >= state.hand.length) {
    previewCell = null;
    currentPreview = null;
    renderer.setPreview(null, selectedHandIndex, null);
    return false;
  }
  const cell = getCell(state, col, row);
  if (!cell || cell.kind === 'stone' || cell.kind === 'threat') {
    return false;
  }
  const pv = previewPlacement(state, selectedHandIndex, col, row);
  if (!pv.valid) return false;
  previewCell = { col, row };
  currentPreview = pv;
  renderer.setPreview(pv, selectedHandIndex, previewCell);
  return true;
}

function playEventAudio(ev) {
  switch (ev.type) {
    case 'place':
      sharedAudio.step();
      break;
    case 'relay':
      sharedAudio.chain(Math.min(9, (ev.chain || 2) - 1));
      break;
    case 'threatHit':
      sharedAudio.impact(0.75 + Math.min(1.2, (ev.dmg || 1) * 0.25));
      break;
    case 'threatShatter':
      sharedAudio.shatter();
      break;
    case 'modTrigger':
      sharedAudio.modTrigger();
      break;
    case 'shieldHit':
      sharedAudio.hurt();
      break;
    case 'stageClear':
      sharedAudio.stageClear();
      break;
    default:
      break;
  }
}

function handlePostActionState() {
  renderer.setState(state);
  selectedHandIndex = state.hand.length > 0 ? Math.min(selectedHandIndex, state.hand.length - 1) : -1;
  if (selectedHandIndex < 0 && state.hand.length > 0) selectedHandIndex = 0;
  previewCell = null;
  currentPreview = null;
  renderer.setPreview(null, selectedHandIndex, null);
  recomputeBestHints();
  inputLocked = false;
  syncAllUI();

  if (state.phase === 'draft') {
    const opts = getDraftOptions(state);
    const repaired = (state.lastEvents || []).some((e) => e.type === 'shieldRepair');
    const subtitleParts = [];
    if (repaired) subtitleParts.push('+1 Shield repaired.');
    if (state.stage === 3) subtitleParts.push('Board expands to 4×5!');
    if (state.stage === 6) subtitleParts.push('Boss Seal ahead!');
    subtitleParts.push(
      repaired || state.stage === 3 || state.stage === 6
        ? 'Pick a Tile or Relic.'
        : 'Pick a new Bag Tile or Rule Relic.'
    );
    showModDraft(
      appShell,
      opts,
      (picked) => {
        sharedAudio.unlock();
        sharedAudio.modTrigger();
        const res = pickUpgrade(state, picked.id);
        if (res.ok) {
          state = res.state;
          selectedHandIndex = state.hand.length > 0 ? 0 : -1;
          previewCell = null;
          currentPreview = null;
          renderer.setState(state);
          renderer.setPreview(null, selectedHandIndex, null);
          recomputeBestHints();
          syncAllUI();
        }
      },
      {
        kicker: `STAGE ${state.stage} CLEAR`,
        title: state.stage === 3 ? 'Tray Expands 4×5!' : 'Draft 1 Upgrade',
        subtitle: subtitleParts.join(' '),
        ownedCount: state.ownedModIds.length,
      }
    );
  } else if (state.phase === 'won' || state.phase === 'lost') {
    if (state.phase === 'won') sharedAudio.victory();
    else sharedAudio.gameOver();
    showRunSummary(appShell, getRunSummary(state), {
      onNewRun: () => startRun(randomSeed(6)),
      onReplaySeed: (s) => startRun(s),
      onBackToLab: () => {
        window.location.href = '../../index.html';
      },
    });
  }
}

function commitPlacement() {
  if (inputLocked || !state || state.phase !== 'play') return;
  if (!previewCell || selectedHandIndex < 0) return;

  sharedAudio.unlock();
  inputLocked = true;
  hasPlacedOnce = true;
  const { col, row } = previewCell;

  const res = placeTile(state, selectedHandIndex, col, row);
  if (!res.ok) {
    inputLocked = false;
    return;
  }

  // Clear preview & hint immediately and animate cascade over committed state
  previewCell = null;
  currentPreview = null;
  bestHints = { byHand: {}, bestHandIndex: -1 };
  renderer.setPreview(null, -1, null);
  renderer.setBestHint(null);
  state = res.state;
  renderer.setState(state);
  syncAllUI();

  if (res.chain >= 3) {
    spawnFloatBadge(
      calloutLayer,
      50,
      20,
      `CHAIN ×${res.chain}`,
      res.chain >= 5 ? '#D95D39' : '#D99B26'
    );
  }
  if (res.bonusAction) {
    spawnFloatBadge(calloutLayer, 50, 32, 'BONUS ACTION!', '#366899');
  }

  renderer.playEvents(res.events, {
    onEvent: playEventAudio,
    onComplete: handlePostActionState,
  });
}

function showBagInspector() {
  if (!state) return;
  sharedAudio.unlock();
  sharedAudio.tap();
  clearModal(appShell);

  const backdrop = document.createElement('div');
  backdrop.className = 'modal-backdrop';
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');

  const sheet = document.createElement('div');
  sheet.className = 'modal-sheet';

  const kicker = document.createElement('div');
  kicker.className = 'modal-kicker';
  kicker.textContent = `DRAW ${state.drawPile.length} • DISCARD ${state.discardPile.length} • HAND ${state.hand.length}`;
  sheet.appendChild(kicker);

  const title = document.createElement('h2');
  title.className = 'modal-title';
  title.textContent = `Tile Bag (${state.bag.length})`;
  sheet.appendChild(title);

  const list = document.createElement('div');
  list.className = 'draft-list';
  const counts = getBagCounts(state.bag);
  for (const [id, count] of Object.entries(counts)) {
    const def = TILE_MAP[id];
    if (!def) continue;
    const row = document.createElement('div');
    row.className = 'draft-card';
    row.style.cursor = 'default';

    const g = document.createElement('div');
    g.className = 'draft-glyph';
    g.appendChild(createIconSvg(def.glyph, def.color));

    const body = document.createElement('div');
    body.className = 'draft-body';
    const top = document.createElement('div');
    top.className = 'draft-top';
    const name = document.createElement('span');
    name.className = 'draft-name';
    name.textContent = `${def.name}`;
    const tag = document.createElement('span');
    tag.className = 'draft-tag tag-sage';
    tag.textContent = `×${count}`;
    top.appendChild(name);
    top.appendChild(tag);
    body.appendChild(top);
    const rule = document.createElement('div');
    rule.className = 'draft-rule';
    rule.textContent = def.rule;
    body.appendChild(rule);

    row.appendChild(g);
    row.appendChild(body);
    list.appendChild(row);
  }
  sheet.appendChild(list);

  const close = document.createElement('button');
  close.type = 'button';
  close.className = 'btn btn-primary';
  close.textContent = 'Close';
  close.addEventListener('click', () => clearModal(appShell));
  sheet.appendChild(close);

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) clearModal(appShell);
  });
  backdrop.appendChild(sheet);
  appShell.appendChild(backdrop);
}

// Canvas pointer input: tap once to preview, tap same cell again to Fire!
canvas.addEventListener('pointerdown', (e) => {
  if (inputLocked || !state || state.phase !== 'play') return;
  sharedAudio.unlock();
  const hit = renderer.cellAtPoint(e.clientX, e.clientY);
  if (!hit) return;

  const cell = getCell(state, hit.col, hit.row);
  if (!cell || cell.kind === 'stone' || cell.kind === 'threat') {
    if (cell && cell.kind === 'threat') {
      spawnFloatBadge(calloutLayer, 50, 14, 'BLOCKED BY SEAL', '#D95D39');
    }
    return;
  }

  if (selectedHandIndex < 0 && state.hand.length > 0) {
    selectedHandIndex = 0;
  }

  // Tapping same cell already previewed fires immediately
  if (previewCell && previewCell.col === hit.col && previewCell.row === hit.row && currentPreview?.valid) {
    commitPlacement();
    return;
  }

  if (updatePreview(hit.col, hit.row)) {
    sharedAudio.tap();
    renderActionBar();
  }
});

placeBtn.addEventListener('click', () => {
  commitPlacement();
});

shiftBtn.addEventListener('click', () => {
  if (inputLocked || !state || state.phase !== 'play') return;
  sharedAudio.unlock();
  inputLocked = true;
  const res = useShiftAbility(state);
  if (!res.ok) {
    inputLocked = false;
    return;
  }
  state = res.state;
  previewCell = null;
  currentPreview = null;
  bestHints = { byHand: {}, bestHandIndex: -1 };
  renderer.setState(state);
  renderer.setPreview(null, -1, null);
  renderer.setBestHint(null);
  syncAllUI();
  spawnFloatBadge(calloutLayer, 50, 22, 'GRAVITY SHIFT!', '#3D8361');
  renderer.playEvents(res.events, {
    onEvent: playEventAudio,
    onComplete: handlePostActionState,
  });
});

bagBtn.addEventListener('click', showBagInspector);

window.addEventListener('resize', () => {
  renderer.resize();
});

// Boot!
startRun(getUrlSeed());
