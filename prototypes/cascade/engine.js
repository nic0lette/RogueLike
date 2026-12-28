// Pure headless deterministic game engine for CASCADE (Spatial Domino-Circuit Roguelike).
// ZERO window/document/DOM references — runs identically in Node (sim.mjs) and browser.

import { hashSeed } from '../../shared/prng.js';
import {
  STARTER_BAG_TILES,
  SHOP_TILES,
  RELICS,
  TILE_MAP,
  UPGRADE_MAP,
  getSynergyNote,
} from './upgrades.js';

export const TOTAL_STAGES = 7;
export const MAX_SHIELDS = 5;
export const HAND_SIZE = 3;
export const GLOBAL_PULSE_CAP = 60;

const DIRS_ORTHO = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
const DIRS_DIAG = [
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
];
const DIRS_ROW = [
  [-1, 0],
  [1, 0],
];
const DIRS_COL = [
  [0, -1],
  [0, 1],
];
const DIRS_SLASH = [
  [1, -1],
  [-1, 1],
];
const DIRS_ALL8 = [...DIRS_ORTHO, ...DIRS_DIAG];

function getDirsForPattern(dirsKey) {
  switch (dirsKey) {
    case 'ortho':
      return DIRS_ORTHO;
    case 'diag':
      return DIRS_DIAG;
    case 'row':
      return DIRS_ROW;
    case 'col':
      return DIRS_COL;
    case 'slash':
      return DIRS_SLASH;
    case 'all8':
      return DIRS_ALL8;
    default:
      return DIRS_ORTHO;
  }
}

// Deterministic Mulberry32 step operating directly on state.rngState
function nextFloat(state) {
  let s = (state.rngState + 0x6d2b79f5) >>> 0;
  state.rngState = s;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function randInt(state, min, max) {
  if (min >= max) return min;
  return min + Math.floor(nextFloat(state) * (max - min + 1));
}

function shuffleArray(state, arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(nextFloat(state) * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function cellIndex(state, col, row) {
  return row * state.cols + col;
}

export function getCell(state, col, row) {
  if (col < 0 || row < 0 || col >= state.cols || row >= state.rows) return null;
  return state.cells[cellIndex(state, col, row)];
}

export function inBounds(state, col, row) {
  return col >= 0 && row >= 0 && col < state.cols && row < state.rows;
}

function isCorner(state, col, row) {
  return (col === 0 || col === state.cols - 1) && (row === 0 || row === state.rows - 1);
}

export function hasRelic(state, relicId) {
  return state.relics.includes(relicId);
}

export function getBagCounts(bag) {
  const counts = {};
  for (const id of bag || []) {
    counts[id] = (counts[id] || 0) + 1;
  }
  return counts;
}

export function cloneState(state) {
  return {
    seed: state.seed,
    rngState: state.rngState,
    stage: state.stage,
    totalStages: state.totalStages,
    wave: state.wave,
    totalWaves: state.totalWaves,
    cols: state.cols,
    rows: state.rows,
    phase: state.phase,
    shields: state.shields,
    maxShields: state.maxShields,
    turn: state.turn,
    stageTurns: state.stageTurns,
    nextId: state.nextId,
    cells: state.cells.map((c) => ({
      col: c.col,
      row: c.row,
      kind: c.kind,
      amp: c.amp,
      tile: c.tile ? { ...c.tile } : null,
      threat: c.threat ? { ...c.threat } : null,
    })),
    bag: state.bag.slice(),
    drawPile: state.drawPile.slice(),
    discardPile: state.discardPile.slice(),
    hand: state.hand.slice(),
    relics: state.relics.slice(),
    ownedModIds: state.ownedModIds.slice(),
    draftOptions: state.draftOptions.map((d) => ({ ...d })),
    shiftUsedThisStage: state.shiftUsedThisStage,
    bonusActionReady: state.bonusActionReady,
    bonusActionUsedThisTurn: state.bonusActionUsedThisTurn,
    stats: {
      ...state.stats,
      relicTriggers: { ...state.stats.relicTriggers },
    },
    lastEvents: [],
    lastChain: state.lastChain,
  };
}

function chainBaseDamage(chain) {
  if (chain <= 1) return 1;
  if (chain <= 3) return 2;
  if (chain <= 5) return 3;
  return 4;
}

function getStageConfig(stage) {
  switch (stage) {
    case 1:
      return {
        cols: 4,
        rows: 4,
        stones: 1,
        amps: 2,
        waves: [
          [
            { hp: 2, cd: 5, resetCd: 6 },
            { hp: 2, cd: 6, resetCd: 6 },
          ],
        ],
      };
    case 2:
      return {
        cols: 4,
        rows: 4,
        stones: 2,
        amps: 2,
        waves: [
          [
            { hp: 2, cd: 5, resetCd: 6 },
            { hp: 3, cd: 6, resetCd: 6 },
            { hp: 3, cd: 7, resetCd: 6 },
          ],
        ],
      };
    case 3:
      return {
        cols: 4,
        rows: 4,
        stones: 2,
        amps: 2,
        waves: [
          [
            { hp: 4, cd: 4, resetCd: 5 },
            { hp: 5, cd: 5, resetCd: 5 },
          ],
          [
            { hp: 4, cd: 4, resetCd: 5 },
            { hp: 5, cd: 6, resetCd: 5 },
          ],
        ],
      };
    case 4:
      return {
        cols: 4,
        rows: 5,
        stones: 3,
        amps: 2,
        waves: [
          [
            { hp: 5, cd: 4, resetCd: 4 },
            { hp: 5, cd: 5, resetCd: 4 },
            { hp: 5, cd: 6, resetCd: 4 },
          ],
        ],
      };
    case 5:
      return {
        cols: 4,
        rows: 5,
        stones: 3,
        amps: 2,
        waves: [
          [
            { hp: 5, cd: 4, resetCd: 4 },
            { hp: 6, cd: 5, resetCd: 4 },
            { hp: 4, cd: 3, resetCd: 3, fast: true },
          ],
          [
            { hp: 6, cd: 4, resetCd: 4 },
            { hp: 7, cd: 5, resetCd: 4 },
          ],
        ],
      };
    case 6:
      return {
        cols: 4,
        rows: 5,
        stones: 3,
        amps: 2,
        waves: [
          [
            { hp: 6, cd: 4, resetCd: 4 },
            { hp: 6, cd: 5, resetCd: 4 },
            { hp: 5, cd: 3, resetCd: 3, fast: true },
          ],
          [
            { hp: 6, cd: 4, resetCd: 4 },
            { hp: 7, cd: 5, resetCd: 4 },
            { hp: 5, cd: 3, resetCd: 3, fast: true },
          ],
        ],
      };
    case 7:
    default:
      return {
        cols: 4,
        rows: 5,
        stones: 2,
        amps: 3,
        waves: [
          [
            { hp: 16, cd: 4, resetCd: 4, isBoss: true },
            { hp: 4, cd: 3, resetCd: 3, fast: true },
            { hp: 5, cd: 5, resetCd: 4 },
          ],
          [
            { hp: 20, cd: 4, resetCd: 3, isBoss: true },
            { hp: 6, cd: 4, resetCd: 4 },
            { hp: 6, cd: 5, resetCd: 4 },
          ],
        ],
      };
  }
}

function makeStarterBag() {
  const bag = [];
  for (const tile of STARTER_BAG_TILES) {
    bag.push(tile.id, tile.id);
  }
  return bag;
}

function drawFromBag(state, count) {
  for (let i = 0; i < count; i++) {
    if (state.hand.length >= HAND_SIZE) break;
    if (state.drawPile.length === 0) {
      if (state.discardPile.length === 0) {
        state.drawPile = shuffleArray(state, state.bag);
      } else {
        state.drawPile = shuffleArray(state, state.discardPile);
        state.discardPile = [];
      }
    }
    const next = state.drawPile.pop();
    if (next) state.hand.push(next);
  }
}

function resetDeckForStage(state) {
  state.drawPile = shuffleArray(state, state.bag);
  state.discardPile = [];
  state.hand = [];
  drawFromBag(state, HAND_SIZE);
}

function spawnStarterSpark(state, events) {
  if (!hasRelic(state, 'STARTER_SPARK')) return;
  const empties = state.cells.filter((c) => c.kind === 'empty');
  if (!empties.length) return;
  const cell = empties[randInt(state, 0, empties.length - 1)];
  const def = TILE_MAP.CONDUIT;
  cell.kind = 'tile';
  cell.tile = {
    uid: state.nextId++,
    id: 'CONDUIT',
    durability: def.durability,
    maxDurability: def.durability,
  };
  recordModTrigger(state, events, 'STARTER_SPARK', 'SPARK', cell.col, cell.row, 1);
}

function spawnWaveThreats(state, waveSpecs, events, isInitial = false) {
  const spawned = [];
  for (const spec of waveSpecs) {
    let candidates = state.cells.filter((c) => c.kind === 'empty' && !c.amp);
    if (!candidates.length) {
      candidates = state.cells.filter((c) => c.kind === 'empty');
    }
    if (!candidates.length) {
      // Fallback: overwrite lowest-durability friendly tile so we never softlock
      candidates = state.cells
        .filter((c) => c.kind === 'tile')
        .sort((a, b) => (a.tile?.durability || 0) - (b.tile?.durability || 0));
    }
    if (!candidates.length) continue;

    let cell;
    if (spec.isBoss && isInitial) {
      // Place boss near upper-center so rays and cascades have great geometry
      const centerPref = candidates.filter(
        (c) => (c.col === 1 || c.col === 2) && (c.row === 0 || c.row === 1)
      );
      cell = centerPref.length
        ? centerPref[randInt(state, 0, centerPref.length - 1)]
        : candidates[randInt(state, 0, candidates.length - 1)];
    } else if (spec.isBoss) {
      const centerPref = candidates.filter((c) => c.col === 1 || c.col === 2);
      cell = centerPref.length
        ? centerPref[randInt(state, 0, centerPref.length - 1)]
        : candidates[randInt(state, 0, candidates.length - 1)];
    } else {
      cell = candidates[randInt(state, 0, candidates.length - 1)];
    }

    cell.kind = 'threat';
    cell.tile = null;
    cell.threat = {
      id: state.nextId++,
      hp: spec.hp,
      maxHp: spec.hp,
      countdown: spec.cd,
      resetCd: spec.resetCd || 3,
      fast: Boolean(spec.fast),
      isBoss: Boolean(spec.isBoss),
    };
    spawned.push({ col: cell.col, row: cell.row, ...cell.threat });
  }
  if (events && spawned.length) {
    events.push({ type: 'waveSpawn', wave: state.wave, threats: spawned });
  }
}

function setupStage(state, stage) {
  const cfg = getStageConfig(stage);
  state.stage = stage;
  state.cols = cfg.cols;
  state.rows = cfg.rows;
  state.wave = 1;
  state.totalWaves = cfg.waves.length;
  state.stageTurns = 0;
  state.shiftUsedThisStage = false;
  state.bonusActionReady = false;
  state.bonusActionUsedThisTurn = false;
  state.phase = 'play';
  state.draftOptions = [];

  // Initialize empty ceramic tray
  const cells = [];
  for (let r = 0; r < cfg.rows; r++) {
    for (let c = 0; c < cfg.cols; c++) {
      cells.push({
        col: c,
        row: r,
        kind: 'empty',
        amp: false,
        tile: null,
        threat: null,
      });
    }
  }
  state.cells = cells;

  // Place Stone blockers (avoid all 4 corners to keep CORNER_ECHO fun, and avoid stuffing center)
  const stoneCount = cfg.stones;
  const stoneCandidates = cells.filter((c) => !isCorner(state, c.col, c.row));
  const shuffledStones = shuffleArray(state, stoneCandidates);
  let placedStones = 0;
  for (const cell of shuffledStones) {
    if (placedStones >= stoneCount) break;
    // Keep at least 1 neighbor apart from existing stones so no walls trap threats
    const adjStone = DIRS_ORTHO.some(([dc, dr]) => {
      const n = getCell(state, cell.col + dc, cell.row + dr);
      return n && n.kind === 'stone';
    });
    if (adjStone) continue;
    cell.kind = 'stone';
    placedStones++;
  }

  // Place golden ×2 Amplifier cells (+1 extra if AMPLIFIER_SEED relic owned)
  const ampTotal = cfg.amps + (hasRelic(state, 'AMPLIFIER_SEED') ? 1 : 0);
  const ampCandidates = shuffleArray(
    state,
    cells.filter((c) => c.kind === 'empty')
  );
  for (let i = 0; i < Math.min(ampTotal, ampCandidates.length); i++) {
    ampCandidates[i].amp = true;
  }

  // Spawn Wave 1 threats
  const events = [];
  spawnWaveThreats(state, cfg.waves[0], events, true);

  // Starter Spark free Conduit
  spawnStarterSpark(state, events);

  // Fresh shuffled hand
  resetDeckForStage(state);
  state.lastEvents = events;
}

export function createRun(seed = 'LAB001') {
  const seedStr = String(seed ?? 'LAB001').trim().toUpperCase() || 'LAB001';
  const state = {
    seed: seedStr,
    rngState: hashSeed(seedStr),
    stage: 1,
    totalStages: TOTAL_STAGES,
    wave: 1,
    totalWaves: 1,
    cols: 4,
    rows: 4,
    phase: 'play',
    shields: MAX_SHIELDS,
    maxShields: MAX_SHIELDS,
    turn: 0,
    stageTurns: 0,
    nextId: 1,
    cells: [],
    bag: makeStarterBag(),
    drawPile: [],
    discardPile: [],
    hand: [],
    relics: [],
    ownedModIds: [],
    draftOptions: [],
    shiftUsedThisStage: false,
    bonusActionReady: false,
    bonusActionUsedThisTurn: false,
    stats: {
      totalTurns: 0,
      totalModTriggers: 0,
      bestChain: 0,
      threatsCleared: 0,
      tilesPlaced: 0,
      tilesReplaced: 0,
      shieldDamageTaken: 0,
      stagesCleared: 0,
      relicTriggers: {},
    },
    lastEvents: [],
    lastChain: 0,
  };
  setupStage(state, 1);
  return state;
}

function recordModTrigger(state, events, modId, label, col, row, chain, trackStats = true) {
  events.push({ type: 'modTrigger', modId, label, col, row, chain });
  if (trackStats) {
    state.stats.totalModTriggers += 1;
    state.stats.relicTriggers[modId] = (state.stats.relicTriggers[modId] || 0) + 1;
  }
}

export function getValidPlacements(state) {
  if (state.phase !== 'play') return [];
  const moves = [];
  for (let h = 0; h < state.hand.length; h++) {
    for (const cell of state.cells) {
      if (cell.kind === 'empty' || cell.kind === 'tile') {
        moves.push({ handIndex: h, col: cell.col, row: cell.row, isReplace: cell.kind === 'tile' });
      }
    }
  }
  return moves;
}

function livingThreats(state) {
  return state.cells.filter((c) => c.kind === 'threat' && c.threat && c.threat.hp > 0);
}

// Shared core pulse resolution (used by previewPlacement, placeTile, and useShiftAbility)
function runPulseQueue(state, initialJobs, events, opts = {}) {
  const {
    trackStats = false,
    relayCounts = new Map(),
    stunnedThreats = new Set(),
    modTriggers = [],
    threatDmgAccum = new Map(),
  } = opts;

  const hasWrap = hasRelic(state, 'WRAP_EDGES');
  const hasCornerEcho = hasRelic(state, 'CORNER_ECHO');
  const hasDominoShatter = hasRelic(state, 'DOMINO_SHATTER');
  const hasGap = hasRelic(state, 'CONDUCTOR_GAP');
  const hasResonance = hasRelic(state, 'RESONANCE_RING');
  const hasStunChain = hasRelic(state, 'STUN_CHAIN');
  const hasAmpSeed = hasRelic(state, 'AMPLIFIER_SEED');

  const queue = initialJobs.slice();
  let pulseCount = 0;
  let maxChain = 0;
  let totalDamage = 0;
  let totalKills = 0;
  let resonanceTriggeredAt = new Set();

  function trackMod(modId, label, col, row, chain) {
    recordModTrigger(state, events, modId, label, col, row, chain, trackStats);
    modTriggers.push({ modId, label, col, row, chain });
  }

  function applyThreatDamage(cell, dmg, chain, sourceTileId, sourceKind) {
    if (!cell || cell.kind !== 'threat' || !cell.threat || cell.threat.hp <= 0) return false;
    const t = cell.threat;
    const actualDmg = Math.max(1, dmg);
    t.hp -= actualDmg;
    totalDamage += actualDmg;

    let delayed = false;
    if (sourceTileId === 'FREEZE_RING' && t.hp > 0 && t.countdown < 6) {
      t.countdown = Math.min(6, t.countdown + 1);
      delayed = true;
      trackMod('FREEZE_RING', '+1 CD', cell.col, cell.row, chain);
    }
    if (hasStunChain && chain >= 3 && t.hp > 0 && !stunnedThreats.has(t.id)) {
      stunnedThreats.add(t.id);
      t.countdown = Math.min(7, t.countdown + 1);
      delayed = true;
      trackMod('STUN_CHAIN', 'STUN +1', cell.col, cell.row, chain);
    }

    const killed = t.hp <= 0;
    const prev = threatDmgAccum.get(t.id) || { col: cell.col, row: cell.row, threatId: t.id, totalDmg: 0, remainingHp: t.hp, killed: false, delayed: false };
    prev.totalDmg += actualDmg;
    prev.remainingHp = Math.max(0, t.hp);
    prev.killed = killed;
    prev.delayed = prev.delayed || delayed;
    threatDmgAccum.set(t.id, prev);

    events.push({
      type: 'threatHit',
      col: cell.col,
      row: cell.row,
      threatId: t.id,
      dmg: actualDmg,
      remainingHp: Math.max(0, t.hp),
      chain,
      delayed,
      killed,
      source: sourceKind,
    });

    if (killed) {
      totalKills += 1;
      const shatteredCol = cell.col;
      const shatteredRow = cell.row;
      const shatteredId = t.id;
      cell.kind = 'empty';
      cell.threat = null;
      if (trackStats) state.stats.threatsCleared += 1;
      events.push({
        type: 'threatShatter',
        col: shatteredCol,
        row: shatteredRow,
        threatId: shatteredId,
        chain,
      });

      if (hasDominoShatter && pulseCount < GLOBAL_PULSE_CAP) {
        const blastDmg = Math.max(2, chain);
        trackMod('DOMINO_SHATTER', 'SHATTER!', shatteredCol, shatteredRow, chain);
        for (const [dc, dr] of DIRS_ORTHO) {
          queue.push({
            fromCol: shatteredCol,
            fromRow: shatteredRow,
            dc,
            dr,
            range: 1,
            pierce: false,
            chain: Math.max(2, chain),
            flatBonus: 0,
            fixedDmg: blastDmg,
            amped: cell.amp,
            sourceTileId: 'DOMINO_SHATTER',
            source: 'domino',
          });
        }
      }
    }
    return killed;
  }

  function emitResonanceCheck(chain) {
    if (!hasResonance || chain < 3 || chain % 3 !== 0) return;
    if (resonanceTriggeredAt.has(chain)) return;
    const targets = livingThreats(state);
    if (!targets.length) return;
    resonanceTriggeredAt.add(chain);
    trackMod('RESONANCE_RING', `RES ×${chain}`, targets[0].col, targets[0].row, chain);
    for (const tc of targets) {
      applyThreatDamage(tc, 1, chain, 'RESONANCE_RING', 'resonance');
    }
  }

  while (queue.length > 0 && pulseCount < GLOBAL_PULSE_CAP) {
    const job = queue.shift();
    const {
      fromCol,
      fromRow,
      dc,
      dr,
      range = 1,
      pierce = false,
      chain = 1,
      flatBonus = 0,
      fixedDmg = null,
      amped: startAmped = false,
      sourceTileId = 'CROSS',
      source = 'place',
    } = job;

    if (chain > maxChain) maxChain = chain;
    emitResonanceCheck(chain);

    const originCell = getCell(state, fromCol, fromRow);
    let curAmped = startAmped || Boolean(originCell && originCell.amp);
    let curFlat = flatBonus + (hasAmpSeed && originCell && originCell.amp ? 1 : 0);

    let c = fromCol;
    let r = fromRow;
    let prevC = fromCol;
    let prevR = fromRow;
    let wrappedOnce = false;
    let gapLeaped = false;
    const stepsMax = range >= 50 ? Math.max(state.cols, state.rows) * 2 + 2 : range;
    let stepsDone = 0;

    while (stepsDone < stepsMax && pulseCount < GLOBAL_PULSE_CAP) {
      let nc = c + dc;
      let nr = r + dr;
      let didWrap = false;

      if (!inBounds(state, nc, nr)) {
        if (hasWrap && !wrappedOnce && range >= 50 && (dc === 0 || dr === 0)) {
          wrappedOnce = true;
          didWrap = true;
          nc = (nc + state.cols) % state.cols;
          nr = (nr + state.rows) % state.rows;
          trackMod('WRAP_EDGES', 'WRAP!', nc, nr, chain);
        } else {
          break;
        }
      }

      const target = getCell(state, nc, nr);
      if (!target) break;

      // Record pulse segment
      pulseCount += 1;
      stepsDone += 1;
      if (target.amp) {
        if (!curAmped && hasAmpSeed) {
          curFlat += 1;
          trackMod('AMPLIFIER_SEED', 'AMP +1', nc, nr, chain);
        }
        curAmped = true;
      }

      const base = fixedDmg !== null ? fixedDmg : chainBaseDamage(chain);
      const dmg = Math.max(1, (base + curFlat) * (curAmped ? 2 : 1));

      events.push({
        type: 'pulse',
        fromCol: prevC,
        fromRow: prevR,
        toCol: nc,
        toRow: nr,
        dc,
        dr,
        chain,
        dmg,
        wrapped: didWrap,
        amped: curAmped,
        tileId: sourceTileId,
        source,
      });

      prevC = nc;
      prevR = nr;
      c = nc;
      r = nr;

      if (target.kind === 'stone') {
        if (hasGap && range === 1 && !gapLeaped) {
          gapLeaped = true;
          stepsDone -= 1; // leap 1 extra cell over Stone
          trackMod('CONDUCTOR_GAP', 'LEAP', nc, nr, chain);
          continue;
        }
        break;
      }

      if (target.kind === 'empty') {
        if (hasGap && range === 1 && !gapLeaped) {
          gapLeaped = true;
          stepsDone -= 1; // leap 1 extra cell across empty socket
          trackMod('CONDUCTOR_GAP', 'LEAP', nc, nr, chain);
          continue;
        }
        continue;
      }

      if (target.kind === 'threat') {
        applyThreatDamage(target, dmg, chain, sourceTileId, source);
        if (!pierce) break;
        continue;
      }

      if (target.kind === 'tile' && target.tile) {
        const hitTile = target.tile;
        const hitDef = TILE_MAP[hitTile.id];
        if (!hitDef) break;

        const key = `${nc},${nr}`;
        const prevRelays = relayCounts.get(key) || 0;
        const cornerBoost = hasCornerEcho && isCorner(state, nc, nr);
        const cap = hitTile.id === 'MIRROR' || cornerBoost ? 3 : 2;

        if (prevRelays < cap) {
          relayCounts.set(key, prevRelays + 1);
          const nextChain = chain + 1;
          if (nextChain > maxChain) maxChain = nextChain;
          const relayFlat = hitTile.id === 'CONDUIT' ? 1 : 0;

          events.push({
            type: 'relay',
            col: nc,
            row: nr,
            tileId: hitTile.id,
            chain: nextChain,
            relayCount: prevRelays + 1,
          });

          if (hitTile.id === 'MIRROR') {
            // Reflect along '/' mirror: (dc,dr) -> (-dr,-dc). If blocked immediately, flip to (dr,dc)
            let rdc = -dr;
            let rdr = -dc;
            const probe = getCell(state, nc + rdc, nr + rdr);
            if ((!probe || probe.kind === 'stone') && !hasWrap) {
              rdc = dr;
              rdr = dc;
            }
            trackMod('MIRROR', 'BOUNCE', nc, nr, nextChain);
            queue.push({
              fromCol: nc,
              fromRow: nr,
              dc: rdc,
              dr: rdr,
              range: 99,
              pierce: false,
              chain: nextChain,
              flatBonus: curFlat + relayFlat,
              amped: curAmped || target.amp,
              sourceTileId: 'MIRROR',
              source: 'mirror',
            });
          } else if (hitTile.id === 'PRISM') {
            trackMod('PRISM', 'PRISM', nc, nr, nextChain);
            for (const [pdc, pdr] of DIRS_DIAG) {
              queue.push({
                fromCol: nc,
                fromRow: nr,
                dc: pdc,
                dr: pdr,
                range: 99,
                pierce: false,
                chain: nextChain,
                flatBonus: curFlat + relayFlat,
                amped: curAmped || target.amp,
                sourceTileId: 'PRISM',
                source: 'relay',
              });
            }
          } else {
            const outDirs = getDirsForPattern(hitDef.dirs);
            if (hitTile.id === 'CONDUIT') {
              trackMod('CONDUIT', '+1 RELAY', nc, nr, nextChain);
            }
            for (const [odc, odr] of outDirs) {
              queue.push({
                fromCol: nc,
                fromRow: nr,
                dc: odc,
                dr: odr,
                range: hitDef.range,
                pierce: hitDef.pierce,
                chain: nextChain,
                flatBonus: curFlat + relayFlat,
                amped: curAmped || target.amp,
                sourceTileId: hitTile.id,
                source: 'relay',
              });
            }
          }

          if (cornerBoost) {
            const inDc = nc === 0 ? 1 : -1;
            const inDr = nr === 0 ? 1 : -1;
            trackMod('CORNER_ECHO', 'CORNER', nc, nr, nextChain);
            queue.push({
              fromCol: nc,
              fromRow: nr,
              dc: inDc,
              dr: inDr,
              range: 99,
              pierce: false,
              chain: nextChain,
              flatBonus: curFlat,
              amped: curAmped || target.amp,
              sourceTileId: 'CORNER_ECHO',
              source: 'corner',
            });
          }
        }

        // Piercing beams and CONDUIT allow the original ray to keep traveling straight through!
        if (!pierce && hitTile.id !== 'CONDUIT') {
          break;
        }
      }
    }
  }

  return {
    pulseCount,
    maxChain,
    totalDamage,
    totalKills,
    threatDmgAccum,
    modTriggers,
  };
}

function applyMagnetPull(state, col, row, events, modTriggers, trackStats) {
  const moves = [];
  for (const [dc, dr] of DIRS_ORTHO) {
    let dist = 1;
    while (inBounds(state, col + dc * dist, row + dr * dist)) {
      const scan = getCell(state, col + dc * dist, row + dr * dist);
      if (scan.kind === 'stone' || scan.kind === 'threat') break;
      if (scan.kind === 'tile' && scan.tile) {
        if (dist > 1) {
          const destCol = col + dc * (dist - 1);
          const destRow = row + dr * (dist - 1);
          const dest = getCell(state, destCol, destRow);
          if (dest && dest.kind === 'empty') {
            dest.kind = 'tile';
            dest.tile = scan.tile;
            scan.kind = 'empty';
            scan.tile = null;
            moves.push({
              fromCol: scan.col,
              fromRow: scan.row,
              toCol: destCol,
              toRow: destRow,
              tileId: dest.tile.id,
            });
            events.push({
              type: 'tileMove',
              fromCol: scan.col,
              fromRow: scan.row,
              toCol: destCol,
              toRow: destRow,
              tileId: dest.tile.id,
            });
          }
        }
        break;
      }
      dist++;
    }
  }
  if (moves.length) {
    recordModTrigger(state, events, 'MAGNET', `PULL ${moves.length}`, col, row, 1, trackStats);
    modTriggers.push({ modId: 'MAGNET', label: `PULL ${moves.length}`, col, row, chain: 1 });
  }
  return moves;
}

function applyBloomPair(state, col, row, events, modTriggers, trackStats) {
  if (!hasRelic(state, 'BLOOM_PAIR')) return;
  const center = getCell(state, col, row);
  if (!center || center.kind !== 'tile' || !center.tile) return;
  let bloomed = false;
  for (const [dc, dr] of DIRS_ORTHO) {
    const n = getCell(state, col + dc, row + dr);
    if (n && n.kind === 'tile' && n.tile && n.tile.id === center.tile.id) {
      center.tile.durability = Math.min(6, center.tile.durability + 1);
      n.tile.durability = Math.min(6, n.tile.durability + 1);
      bloomed = true;
    }
  }
  if (bloomed) {
    recordModTrigger(state, events, 'BLOOM_PAIR', '+1 DUR', col, row, 1, trackStats);
    modTriggers.push({ modId: 'BLOOM_PAIR', label: '+1 DUR', col, row, chain: 1 });
  }
}

function resolvePlacementCore(state, handIndex, col, row, trackStats) {
  if (state.phase !== 'play') return { ok: false, reason: 'not-playing' };
  if (handIndex < 0 || handIndex >= state.hand.length) return { ok: false, reason: 'bad-hand-index' };
  const cell = getCell(state, col, row);
  if (!cell) return { ok: false, reason: 'out-of-bounds' };
  if (cell.kind === 'stone' || cell.kind === 'threat') return { ok: false, reason: 'blocked' };

  const tileId = state.hand[handIndex];
  const tileDef = TILE_MAP[tileId];
  if (!tileDef) return { ok: false, reason: 'unknown-tile' };

  const events = [];
  const modTriggers = [];
  const relayCounts = new Map();
  const stunnedThreats = new Set();
  const threatDmgAccum = new Map();
  const oldTile = cell.kind === 'tile' && cell.tile ? { ...cell.tile } : null;
  const isOvercharge = Boolean(oldTile);

  events.push({
    type: 'place',
    col,
    row,
    tileId,
    replacedTileId: oldTile ? oldTile.id : null,
    isOvercharge,
  });

  const initialJobs = [];

  // Overclock Push: fire old tile FIRST before replacing
  if (oldTile && hasRelic(state, 'OVERCLOCK_PUSH')) {
    const oldDef = TILE_MAP[oldTile.id];
    if (oldDef) {
      recordModTrigger(state, events, 'OVERCLOCK_PUSH', 'OVERCLOCK', col, row, 1, trackStats);
      modTriggers.push({ modId: 'OVERCLOCK_PUSH', label: 'OVERCLOCK', col, row, chain: 1 });
      for (const [dc, dr] of getDirsForPattern(oldDef.dirs)) {
        initialJobs.push({
          fromCol: col,
          fromRow: row,
          dc,
          dr,
          range: oldDef.range,
          pierce: oldDef.pierce,
          chain: 1,
          flatBonus: 0,
          amped: cell.amp,
          sourceTileId: oldTile.id,
          source: 'overclock',
        });
      }
    }
  }

  // Replacing SPLITTER or having DECAY_BURST triggers shatter blast
  if (oldTile && (oldTile.id === 'SPLITTER' || hasRelic(state, 'DECAY_BURST'))) {
    const burstMod = oldTile.id === 'SPLITTER' ? 'SPLITTER' : 'DECAY_BURST';
    recordModTrigger(state, events, burstMod, 'SHATTER', col, row, 1, trackStats);
    modTriggers.push({ modId: burstMod, label: 'SHATTER', col, row, chain: 1 });
    for (const [dc, dr] of DIRS_ORTHO) {
      initialJobs.push({
        fromCol: col,
        fromRow: row,
        dc,
        dr,
        range: 1,
        pierce: false,
        chain: 2,
        fixedDmg: 2,
        amped: cell.amp,
        sourceTileId: burstMod,
        source: 'shatter',
      });
    }
  }

  // Place the new tile
  cell.kind = 'tile';
  cell.tile = {
    uid: state.nextId++,
    id: tileId,
    durability: tileDef.durability,
    maxDurability: tileDef.durability,
  };

  // Mark tile played (move from hand to discard)
  state.hand.splice(handIndex, 1);
  state.discardPile.push(tileId);
  if (trackStats) {
    state.stats.tilesPlaced += 1;
    if (oldTile) state.stats.tilesReplaced += 1;
  }

  // Magnet pulls friendly tiles before firing
  let moves = [];
  if (tileId === 'MAGNET') {
    moves = applyMagnetPull(state, col, row, events, modTriggers, trackStats);
  }

  // Bloom Pair bonus durability
  applyBloomPair(state, col, row, events, modTriggers, trackStats);

  // Queue placed tile's pattern
  const startChain = oldTile && hasRelic(state, 'OVERCLOCK_PUSH') ? 2 : 1;
  for (const [dc, dr] of getDirsForPattern(tileDef.dirs)) {
    initialJobs.push({
      fromCol: col,
      fromRow: row,
      dc,
      dr,
      range: tileDef.range,
      pierce: tileDef.pierce,
      chain: startChain,
      flatBonus: 0,
      amped: cell.amp,
      sourceTileId: tileId,
      source: 'place',
    });
  }

  // Symmetry Mirror relic fires a ghost pulse from horizontally mirrored cell
  if (hasRelic(state, 'SYMMETRY_MIRROR')) {
    const mCol = state.cols - 1 - col;
    const mCell = getCell(state, mCol, row);
    if (mCol !== col && mCell && (mCell.kind === 'empty' || mCell.kind === 'tile')) {
      recordModTrigger(state, events, 'SYMMETRY_MIRROR', 'GHOST', mCol, row, startChain, trackStats);
      modTriggers.push({ modId: 'SYMMETRY_MIRROR', label: 'GHOST', col: mCol, row, chain: startChain });
      for (const [dc, dr] of getDirsForPattern(tileDef.dirs)) {
        initialJobs.push({
          fromCol: mCol,
          fromRow: row,
          dc,
          dr,
          range: tileDef.range,
          pierce: tileDef.pierce,
          chain: startChain,
          flatBonus: 0,
          amped: mCell.amp,
          sourceTileId: tileId,
          source: 'echo',
        });
      }
    }
  }

  const res = runPulseQueue(state, initialJobs, events, {
    trackStats,
    relayCounts,
    stunnedThreats,
    modTriggers,
    threatDmgAccum,
  });

  if (trackStats && res.maxChain > state.stats.bestChain) {
    state.stats.bestChain = res.maxChain;
  }

  // Check Battery Carry bonus action
  const earnedBonus =
    hasRelic(state, 'BATTERY_CARRY') &&
    res.maxChain >= 5 &&
    !state.bonusActionUsedThisTurn &&
    livingThreats(state).length > 0;

  if (earnedBonus) {
    recordModTrigger(state, events, 'BATTERY_CARRY', 'BONUS +1', col, row, res.maxChain, trackStats);
    modTriggers.push({ modId: 'BATTERY_CARRY', label: 'BONUS +1', col, row, chain: res.maxChain });
  }

  return {
    ok: true,
    col,
    row,
    tileId,
    replacedTileId: oldTile ? oldTile.id : null,
    isOvercharge,
    events,
    moves,
    chainCount: res.maxChain,
    totalDamage: res.totalDamage,
    totalKills: res.totalKills,
    threatDmgAccum,
    modTriggers,
    earnedBonus,
  };
}

function endOfTurnPhase(state, events, placedCol, placedRow) {
  // 1. Echo Seed end-of-turn pulses (adjacent threats take 1 dmg)
  const echoJobs = [];
  for (const cell of state.cells) {
    if (cell.kind === 'tile' && cell.tile && cell.tile.id === 'ECHO_SEED') {
      recordModTrigger(state, events, 'ECHO_SEED', 'ECHO', cell.col, cell.row, 1, true);
      for (const [dc, dr] of DIRS_ORTHO) {
        const adj = getCell(state, cell.col + dc, cell.row + dr);
        if (adj && adj.kind === 'threat') {
          echoJobs.push({
            fromCol: cell.col,
            fromRow: cell.row,
            dc,
            dr,
            range: 1,
            pierce: false,
            chain: 1,
            fixedDmg: 1,
            amped: cell.amp,
            sourceTileId: 'ECHO_SEED',
            source: 'echo',
          });
        }
      }
    }
  }
  if (echoJobs.length) {
    runPulseQueue(state, echoJobs, events, { trackStats: true });
  }

  // Check if echoes cleared the stage/wave early
  if (checkWaveOrStageClear(state, events)) {
    return;
  }

  // 2. Friendly tile durability tick (skip freshly placed tile this exact turn so durability feels generous & exact)
  const decayJobs = [];
  for (const cell of state.cells) {
    if (cell.kind === 'tile' && cell.tile) {
      if (cell.col === placedCol && cell.row === placedRow) continue;
      cell.tile.durability -= 1;
      const expired = cell.tile.durability <= 0;
      events.push({
        type: 'tileDecay',
        col: cell.col,
        row: cell.row,
        tileId: cell.tile.id,
        newDurability: Math.max(0, cell.tile.durability),
        expired,
      });
      if (expired) {
        const expId = cell.tile.id;
        cell.kind = 'empty';
        cell.tile = null;
        if (expId === 'SPLITTER' || hasRelic(state, 'DECAY_BURST')) {
          const burstMod = expId === 'SPLITTER' ? 'SPLITTER' : 'DECAY_BURST';
          recordModTrigger(state, events, burstMod, 'BURST!', cell.col, cell.row, 1, true);
          for (const [dc, dr] of DIRS_ORTHO) {
            decayJobs.push({
              fromCol: cell.col,
              fromRow: cell.row,
              dc,
              dr,
              range: 1,
              pierce: false,
              chain: 2,
              fixedDmg: 2,
              amped: cell.amp,
              sourceTileId: burstMod,
              source: 'shatter',
            });
          }
        }
      }
    }
  }
  if (decayJobs.length) {
    runPulseQueue(state, decayJobs, events, { trackStats: true });
  }

  if (checkWaveOrStageClear(state, events)) {
    return;
  }

  // 3. Threat countdown tick
  for (const cell of livingThreats(state)) {
    const t = cell.threat;
    t.countdown -= 1;
    if (t.countdown <= 0) {
      t.countdown = t.resetCd;
      state.shields = Math.max(0, state.shields - 1);
      state.stats.shieldDamageTaken += 1;
      events.push({
        type: 'threatTick',
        col: cell.col,
        row: cell.row,
        threatId: t.id,
        newCountdown: t.countdown,
        struck: true,
      });
      events.push({
        type: 'shieldHit',
        col: cell.col,
        row: cell.row,
        shieldsLeft: state.shields,
      });
      if (state.shields <= 0) {
        state.phase = 'lost';
        break;
      }
    } else {
      events.push({
        type: 'threatTick',
        col: cell.col,
        row: cell.row,
        threatId: t.id,
        newCountdown: t.countdown,
        struck: false,
      });
    }
  }
}

function generateDraftOptions(state) {
  const ownedSet = new Set(state.ownedModIds);
  const availRelics = RELICS.filter((r) => !ownedSet.has(r.id));
  const bagCounts = getBagCounts(state.bag);
  // Allow picking shop tiles up to 2 copies in bag so builds can lean into a tile theme
  const availTiles = SHOP_TILES.filter((t) => (bagCounts[t.id] || 0) < 2);

  const chosen = [];
  const shuffledTiles = shuffleArray(state, availTiles);
  const shuffledRelics = shuffleArray(state, availRelics);

  // Guarantee a rich mix: 1 Tile + 1 Relic + 1 wild (alternating bias)
  if (shuffledTiles.length) chosen.push(shuffledTiles.shift());
  if (shuffledRelics.length) chosen.push(shuffledRelics.shift());

  const rest = shuffleArray(state, [...shuffledTiles, ...shuffledRelics]);
  while (chosen.length < 3 && rest.length) {
    chosen.push(rest.shift());
  }

  return shuffleArray(state, chosen).map((item) => ({
    ...item,
    synergyNote: getSynergyNote(item, state.ownedModIds, bagCounts),
  }));
}

function checkWaveOrStageClear(state, events) {
  if (livingThreats(state).length > 0) return false;

  const cfg = getStageConfig(state.stage);
  if (state.wave < cfg.waves.length) {
    state.wave += 1;
    spawnWaveThreats(state, cfg.waves[state.wave - 1], events, false);
    spawnStarterSpark(state, events);
    return false;
  }

  // Stage cleared!
  state.stats.stagesCleared += 1;
  if ((state.stage === 2 || state.stage === 4 || state.stage === 6) && state.shields < state.maxShields) {
    state.shields += 1;
    events.push({ type: 'shieldRepair', shieldsLeft: state.shields });
  }
  events.push({ type: 'stageClear', stage: state.stage });
  if (state.stage >= TOTAL_STAGES) {
    state.phase = 'won';
    state.draftOptions = [];
  } else {
    state.phase = 'draft';
    state.draftOptions = generateDraftOptions(state);
  }
  return true;
}

// Public API: Pure read-only preview of placement
export function previewPlacement(state, handIndex, col, row) {
  const sim = cloneState(state);
  const res = resolvePlacementCore(sim, handIndex, col, row, false);
  if (!res.ok) {
    return { valid: false, reason: res.reason, segments: [], relayNodes: [], modTriggers: [], threatPreview: [], chainCount: 0, totalDamage: 0, totalKills: 0 };
  }

  const segments = res.events
    .filter((e) => e.type === 'pulse')
    .map((e) => ({
      fromCol: e.fromCol,
      fromRow: e.fromRow,
      toCol: e.toCol,
      toRow: e.toRow,
      dc: e.dc,
      dr: e.dr,
      chain: e.chain,
      dmg: e.dmg,
      wrapped: e.wrapped,
      amped: e.amped,
      source: e.source,
    }));

  const relayNodes = res.events
    .filter((e) => e.type === 'relay')
    .map((e) => ({
      col: e.col,
      row: e.row,
      tileId: e.tileId,
      chain: e.chain,
      relayCount: e.relayCount,
    }));

  const threatPreview = Array.from(res.threatDmgAccum.values());

  return {
    valid: true,
    col,
    row,
    tileId: res.tileId,
    replacedTileId: res.replacedTileId,
    isOvercharge: res.isOvercharge,
    segments,
    relayNodes,
    moves: res.moves,
    chainCount: res.chainCount,
    threatPreview,
    totalDamage: res.totalDamage,
    totalKills: res.totalKills,
    modTriggers: res.modTriggers,
    triggersBonus: res.earnedBonus,
    events: res.events,
  };
}

// Public API: Commit a tile placement
export function placeTile(state, handIndex, col, row) {
  const next = cloneState(state);
  const res = resolvePlacementCore(next, handIndex, col, row, true);
  if (!res.ok) {
    return { ok: false, reason: res.reason, state };
  }

  const events = res.events;
  next.lastChain = res.chainCount;

  // Check if placement already cleared the wave/stage
  const cleared = checkWaveOrStageClear(next, events);

  if (!cleared && next.phase === 'play') {
    if (res.earnedBonus) {
      // Bonus action: keep board fresh, refill hand, skip threat/decay tick
      next.bonusActionReady = true;
      next.bonusActionUsedThisTurn = true;
      drawFromBag(next, HAND_SIZE);
    } else {
      // Normal turn ends: Echoes, durability decay, threat countdowns
      next.bonusActionReady = false;
      next.bonusActionUsedThisTurn = false;
      next.turn += 1;
      next.stageTurns += 1;
      next.stats.totalTurns += 1;
      endOfTurnPhase(next, events, col, row);
      if (next.phase === 'play') {
        drawFromBag(next, HAND_SIZE);
      }
    }
  }

  next.lastEvents = events;
  return {
    ok: true,
    state: next,
    events,
    chain: res.chainCount,
    totalDamage: res.totalDamage,
    totalKills: res.totalKills,
    modTriggers: res.modTriggers,
    bonusAction: res.earnedBonus,
  };
}

// Public API: GRAVITY_SHIFT relic active ability (+0 turn cost, once per stage)
export function useShiftAbility(state) {
  if (state.phase !== 'play') return { ok: false, reason: 'not-playing', state };
  if (!hasRelic(state, 'GRAVITY_SHIFT')) return { ok: false, reason: 'no-relic', state };
  if (state.shiftUsedThisStage) return { ok: false, reason: 'already-used', state };

  const next = cloneState(state);
  next.shiftUsedThisStage = true;
  const threats = livingThreats(next);
  const tiles = next.cells.filter((c) => c.kind === 'tile' && c.tile);
  if (!tiles.length || !threats.length) {
    return { ok: false, reason: 'nothing-to-shift', state };
  }

  // Choose cardinal direction that points closest to average threat centroid (tie: most tiles moved)
  const avgTc = threats.reduce((s, t) => s + t.col, 0) / threats.length;
  const avgTr = threats.reduce((s, t) => s + t.row, 0) / threats.length;
  const avgFc = tiles.reduce((s, t) => s + t.col, 0) / tiles.length;
  const avgFr = tiles.reduce((s, t) => s + t.row, 0) / tiles.length;

  const diffC = avgTc - avgFc;
  const diffR = avgTr - avgFr;
  let bestDir = DIRS_ORTHO[0];
  let bestDot = -Infinity;
  for (const [dc, dr] of DIRS_ORTHO) {
    const dot = dc * diffC + dr * diffR;
    if (dot > bestDot) {
      bestDot = dot;
      bestDir = [dc, dr];
    }
  }

  const [dc, dr] = bestDir;
  const events = [];
  recordModTrigger(next, events, 'GRAVITY_SHIFT', 'SHIFT!', Math.round(avgFc), Math.round(avgFr), 1, true);

  // Process tiles back-to-front along shift direction so chains compress smoothly
  const ordered = tiles.slice().sort((a, b) => {
    if (dc !== 0) return (b.col - a.col) * dc;
    return (b.row - a.row) * dr;
  });

  const fireJobs = [];
  for (const src of ordered) {
    const dest = getCell(next, src.col + dc, src.row + dr);
    let targetCell = src;
    if (dest && dest.kind === 'empty') {
      dest.kind = 'tile';
      dest.tile = src.tile;
      src.kind = 'empty';
      src.tile = null;
      events.push({
        type: 'tileMove',
        fromCol: src.col,
        fromRow: src.row,
        toCol: dest.col,
        toRow: dest.row,
        tileId: dest.tile.id,
      });
      targetCell = dest;
    }
    const def = TILE_MAP[targetCell.tile.id];
    if (def) {
      for (const [odc, odr] of getDirsForPattern(def.dirs)) {
        fireJobs.push({
          fromCol: targetCell.col,
          fromRow: targetCell.row,
          dc: odc,
          dr: odr,
          range: def.range,
          pierce: def.pierce,
          chain: 1,
          flatBonus: 0,
          amped: targetCell.amp,
          sourceTileId: targetCell.tile.id,
          source: 'shift',
        });
      }
    }
  }

  const res = runPulseQueue(next, fireJobs, events, { trackStats: true });
  if (res.maxChain > next.stats.bestChain) {
    next.stats.bestChain = res.maxChain;
  }
  next.lastChain = res.maxChain;

  checkWaveOrStageClear(next, events);
  next.lastEvents = events;

  return {
    ok: true,
    state: next,
    events,
    dir: bestDir,
    chain: res.maxChain,
    totalDamage: res.totalDamage,
    totalKills: res.totalKills,
  };
}

export function getDraftOptions(state) {
  if (state.phase !== 'draft') return [];
  const bagCounts = getBagCounts(state.bag);
  return state.draftOptions.map((opt) => ({
    ...opt,
    synergyNote: getSynergyNote(opt, state.ownedModIds, bagCounts),
  }));
}

export function pickUpgrade(state, modId) {
  if (state.phase !== 'draft') return { ok: false, reason: 'not-draft', state };
  const chosen = state.draftOptions.find((d) => d.id === modId);
  if (!chosen) return { ok: false, reason: 'invalid-option', state };

  const next = cloneState(state);
  if (chosen.kind === 'TILE') {
    next.bag.push(chosen.id);
    if (!next.ownedModIds.includes(chosen.id)) {
      next.ownedModIds.push(chosen.id);
    }
  } else {
    if (!next.relics.includes(chosen.id)) {
      next.relics.push(chosen.id);
    }
    if (!next.ownedModIds.includes(chosen.id)) {
      next.ownedModIds.push(chosen.id);
    }
  }

  // Advance to next stage
  setupStage(next, next.stage + 1);
  return { ok: true, state: next, picked: chosen };
}

export function getOwnedMods(state) {
  return state.ownedModIds.map((id) => UPGRADE_MAP[id]).filter(Boolean);
}

export function getRunSummary(state) {
  const mods = getOwnedMods(state);
  return {
    won: state.phase === 'won',
    seed: state.seed,
    stage: state.phase === 'won' ? state.totalStages : state.stage,
    totalStages: state.totalStages,
    turns: state.stats.totalTurns,
    bestChain: state.stats.bestChain,
    extraLabel: 'SHATTERED',
    extraValue: state.stats.threatsCleared,
    mods,
    relicIds: state.relics.slice(),
    bag: state.bag.slice(),
    stats: { ...state.stats },
    subtitle:
      state.phase === 'won'
        ? `Cleared all ${state.totalStages} seals with ${state.shields}/${state.maxShields} shields.`
        : `Fell on Stage ${state.stage} (Wave ${state.wave}/${state.totalWaves}).`,
  };
}
