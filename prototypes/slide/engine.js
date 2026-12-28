// Pure headless deterministic engine for SLIDE (5x5 Kinetic Push-Tactics Roguelike).
// ZERO window / document references — runs identically in Node (sim.mjs) and browser.

import { hashSeed } from '../../shared/prng.js';
import { UPGRADES, UPGRADE_MAP, getSynergyNote } from './upgrades.js';

export const SIZE = 5;
export const TOTAL_STAGES = 6;
export const MAX_CHAIN_EVENTS = 40;
export const MAX_ICE_SLIDE = 8;
export const STAGE_OVERTIME_TURN = 36;
export const STAGE_OVERTIME_INTERVAL = 1;

const CARDINALS = [
  { dx: 0, dy: -1 },
  { dx: 1, dy: 0 },
  { dx: 0, dy: 1 },
  { dx: -1, dy: 0 },
];

const DIAGONALS = [
  { dx: 1, dy: -1 },
  { dx: 1, dy: 1 },
  { dx: -1, dy: 1 },
  { dx: -1, dy: -1 },
];

const ROUTE_DEFS = [
  {
    id: 'tight_arena',
    tag: 'ARENA',
    title: 'Tight Arena',
    rule: 'More pillars for slams & cover. +1 temp shield.',
    pillars: 4,
    voids: 1,
    springs: 1,
    ice: 0,
    heal: 0,
    tempShield: 1,
  },
  {
    id: 'pit_room',
    tag: 'HAZARD',
    title: 'Open Pit Room',
    rule: 'Extra void pits for knock-outs. Restore +1 shield.',
    pillars: 1,
    voids: 4,
    springs: 1,
    ice: 0,
    heal: 1,
    tempShield: 0,
  },
  {
    id: 'spring_lab',
    tag: 'KINETIC',
    title: 'Spring Lab',
    rule: 'Extra spring pads across the grid. +1 temp shield.',
    pillars: 2,
    voids: 2,
    springs: 4,
    ice: 0,
    heal: 0,
    tempShield: 1,
  },
  {
    id: 'ice_vault',
    tag: 'TILE',
    title: 'Frost Chamber',
    rule: 'Frozen ice lanes on spawn. Restore +1 shield.',
    pillars: 2,
    voids: 2,
    springs: 1,
    ice: 5,
    heal: 1,
    tempShield: 0,
  },
];

// --- Pure deterministic Mulberry32 helpers tied to state.rngState ---

function rngFloat(state) {
  state.rngState = (state.rngState + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state.rngState ^ (state.rngState >>> 15), 1 | state.rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function rngInt(state, min, max) {
  const lo = Math.ceil(Math.min(min, max));
  const hi = Math.floor(Math.max(min, max));
  if (lo >= hi) return lo;
  return lo + Math.floor(rngFloat(state) * (hi - lo + 1));
}

function rngPick(state, arr) {
  if (!arr || !arr.length) return undefined;
  return arr[Math.floor(rngFloat(state) * arr.length)];
}

function rngShuffle(state, arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(rngFloat(state) * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

// --- Grid & Tile helpers ---

export function inBounds(x, y) {
  return x >= 0 && x < SIZE && y >= 0 && y < SIZE;
}

export function tileIndex(x, y) {
  return y * SIZE + x;
}

export function getTile(state, x, y) {
  if (!inBounds(x, y)) return null;
  return state.tiles[tileIndex(x, y)];
}

export function isSolidTile(tile) {
  if (!tile) return true;
  return tile.base === 'pillar' || tile.echo > 0 || tile.obelisk > 0;
}

export function isVoidTile(tile) {
  return Boolean(tile && tile.base === 'void');
}

export function getEnemyAt(state, x, y) {
  for (const e of state.enemies) {
    if (e.x === x && e.y === y && e.hp > 0) return e;
  }
  return null;
}

export function hasMod(state, modId) {
  return state.ownedMods.includes(modId);
}

function rotateCW(dx, dy) {
  return { dx: -dy, dy: dx };
}

function makeTile(base = 'floor') {
  return {
    base, // 'floor' | 'pillar' | 'void' | 'spring'
    ice: 0,
    electrified: false,
    echo: 0,
    echoCreatedTurn: -1,
    obelisk: 0,
  };
}

// BFS connectivity check: every non-solid, non-void tile must be reachable from player spawn.
function isBoardConnected(tiles, px, py) {
  const startIdx = tileIndex(px, py);
  if (isSolidTile(tiles[startIdx]) || isVoidTile(tiles[startIdx])) return false;

  const visited = new Uint8Array(SIZE * SIZE);
  const queue = [{ x: px, y: py }];
  visited[startIdx] = 1;
  let reached = 0;

  while (queue.length) {
    const cur = queue.shift();
    reached++;
    for (const d of CARDINALS) {
      const nx = cur.x + d.dx;
      const ny = cur.y + d.dy;
      if (!inBounds(nx, ny)) continue;
      const ni = tileIndex(nx, ny);
      if (visited[ni]) continue;
      const t = tiles[ni];
      if (isSolidTile(t) || isVoidTile(t)) continue;
      visited[ni] = 1;
      queue.push({ x: nx, y: ny });
    }
  }

  let totalWalkable = 0;
  for (let i = 0; i < tiles.length; i++) {
    if (!isSolidTile(tiles[i]) && !isVoidTile(tiles[i])) totalWalkable++;
  }
  if (reached !== totalWalkable) return false;

  // Ensure player has at least 2 open orthogonal moves at spawn
  let openNeighbors = 0;
  for (const d of CARDINALS) {
    const nx = px + d.dx;
    const ny = py + d.dy;
    if (!inBounds(nx, ny)) continue;
    const t = tiles[tileIndex(nx, ny)];
    if (!isSolidTile(t) && !isVoidTile(t)) openNeighbors++;
  }
  return openNeighbors >= 2;
}

function getStageRoster(stage) {
  switch (stage) {
    case 1:
      return ['drifter', 'drifter'];
    case 2:
      return ['drifter', 'rammer'];
    case 3:
      return ['drifter', 'rammer', 'caster'];
    case 4:
      return ['splitter', 'turret'];
    case 5:
      return ['turret', 'caster', 'rammer', 'drifter'];
    case 6:
    default:
      return ['boss', 'turret', 'turret'];
  }
}

function createEnemy(state, type, x, y, opts = {}) {
  const id = state.nextEnemyId++;
  let hp = 2;
  let armor = false;
  if (type === 'drifter') hp = opts.mini ? 1 : state.stage <= 2 ? 1 : 2;
  else if (type === 'rammer') hp = 2;
  else if (type === 'caster') hp = 2;
  else if (type === 'turret') {
    hp = 2;
    armor = true;
  } else if (type === 'splitter') hp = 2;
  else if (type === 'boss') {
    hp = 5;
    armor = true;
  }

  return {
    id,
    type,
    x,
    y,
    hp,
    maxHp: hp,
    armor,
    mini: Boolean(opts.mini),
    intent: null,
    intentPhase: opts.intentPhase ?? 0,
    facing: opts.facing ?? { dx: 0, dy: 1 },
    stunned: false,
  };
}

function chooseDirToward(ex, ey, px, py) {
  const adx = Math.abs(px - ex);
  const ady = Math.abs(py - ey);
  if (adx >= ady && adx > 0) return { dx: Math.sign(px - ex), dy: 0 };
  if (ady > 0) return { dx: 0, dy: Math.sign(py - ey) };
  return { dx: 0, dy: 1 };
}

function hasClearLine(state, x1, y1, dx, dy) {
  let x = x1 + dx;
  let y = y1 + dy;
  while (inBounds(x, y)) {
    const t = getTile(state, x, y);
    if (isSolidTile(t)) return false;
    if (x === state.player.x && y === state.player.y) return true;
    x += dx;
    y += dy;
  }
  return false;
}

function computeEnemyIntent(state, enemy) {
  const px = state.player.x;
  const py = state.player.y;
  const dx = px - enemy.x;
  const dy = py - enemy.y;
  const manhattan = Math.abs(dx) + Math.abs(dy);

  if (enemy.type === 'drifter' || enemy.type === 'splitter') {
    if (manhattan === 1) {
      return { kind: 'melee', dx: Math.sign(dx), dy: Math.sign(dy) };
    }
    const candidates = [];
    if (dx !== 0) candidates.push({ dx: Math.sign(dx), dy: 0 });
    if (dy !== 0) candidates.push({ dx: 0, dy: Math.sign(dy) });
    // Prefer direction with larger delta, fall back if blocked
    if (Math.abs(dy) > Math.abs(dx)) candidates.reverse();
    for (const c of candidates) {
      const nx = enemy.x + c.dx;
      const ny = enemy.y + c.dy;
      if (!inBounds(nx, ny)) continue;
      const t = getTile(state, nx, ny);
      if (isSolidTile(t) || isVoidTile(t)) continue;
      const occ = getEnemyAt(state, nx, ny);
      if (occ) continue;
      return { kind: 'step', dx: c.dx, dy: c.dy };
    }
    // Otherwise try any open step closer or sideways
    for (const c of CARDINALS) {
      const nx = enemy.x + c.dx;
      const ny = enemy.y + c.dy;
      if (!inBounds(nx, ny)) continue;
      const t = getTile(state, nx, ny);
      if (isSolidTile(t) || isVoidTile(t)) continue;
      if (!getEnemyAt(state, nx, ny)) {
        return { kind: 'step', dx: c.dx, dy: c.dy };
      }
    }
    return { kind: 'melee', ...chooseDirToward(enemy.x, enemy.y, px, py) };
  }

  if (enemy.type === 'rammer') {
    // Prefer aligning directly with player on a clear line
    if (dx === 0 && dy !== 0) {
      const dir = { dx: 0, dy: Math.sign(dy) };
      if (hasClearLine(state, enemy.x, enemy.y, dir.dx, dir.dy)) {
        return { kind: 'dash', ...dir };
      }
    }
    if (dy === 0 && dx !== 0) {
      const dir = { dx: Math.sign(dx), dy: 0 };
      if (hasClearLine(state, enemy.x, enemy.y, dir.dx, dir.dy)) {
        return { kind: 'dash', ...dir };
      }
    }
    // Otherwise pick best cardinal line toward player
    const best = chooseDirToward(enemy.x, enemy.y, px, py);
    return { kind: 'dash', ...best };
  }

  if (enemy.type === 'caster') {
    enemy.intentPhase = (enemy.intentPhase || 0) + 1;
    // Alternate beam turns with gentle repositioning steps so casters feel dynamic and zen
    if (enemy.intentPhase % 2 === 0 && manhattan > 1) {
      const candidates = [];
      if (dx !== 0) candidates.push({ dx: Math.sign(dx), dy: 0 });
      if (dy !== 0) candidates.push({ dx: 0, dy: Math.sign(dy) });
      if (Math.abs(dy) > Math.abs(dx)) candidates.reverse();
      for (const c of candidates) {
        const nx = enemy.x + c.dx;
        const ny = enemy.y + c.dy;
        if (!inBounds(nx, ny)) continue;
        const t = getTile(state, nx, ny);
        if (isSolidTile(t) || isVoidTile(t)) continue;
        if (!getEnemyAt(state, nx, ny)) {
          return { kind: 'step', dx: c.dx, dy: c.dy };
        }
      }
    }
    if (dx === 0 && dy !== 0) {
      return { kind: 'beam', dx: 0, dy: Math.sign(dy) };
    }
    if (dy === 0 && dx !== 0) {
      return { kind: 'beam', dx: Math.sign(dx), dy: 0 };
    }
    const dir = chooseDirToward(enemy.x, enemy.y, px, py);
    return { kind: 'beam', ...dir };
  }

  if (enemy.type === 'turret') {
    // Stationary dual-axis beam (horizontal pair OR vertical pair, rotates 90° CW with Redirect Beam)
    enemy.intentPhase = (enemy.intentPhase || 0) + 1;
    const isHoriz = enemy.intentPhase % 2 === 1;
    return {
      kind: 'dualBeam',
      dirs: isHoriz
        ? [
            { dx: 1, dy: 0 },
            { dx: -1, dy: 0 },
          ]
        : [
            { dx: 0, dy: 1 },
            { dx: 0, dy: -1 },
          ],
    };
  }

  if (enemy.type === 'boss') {
    enemy.intentPhase = (enemy.intentPhase || 0) + 1;
    const mode = enemy.intentPhase % 3;
    if (mode === 1) {
      return { kind: 'cross' };
    }
    if (mode === 2) {
      const dir = chooseDirToward(enemy.x, enemy.y, px, py);
      return { kind: 'dash', ...dir };
    }
    // Dual perpendicular corner beams toward player
    const sx = dx === 0 ? 1 : Math.sign(dx);
    const sy = dy === 0 ? 1 : Math.sign(dy);
    return {
      kind: 'dualBeam',
      dirs: [
        { dx: sx, dy: 0 },
        { dx: 0, dy: sy },
      ],
    };
  }

  return { kind: 'step', ...chooseDirToward(enemy.x, enemy.y, px, py) };
}

export function getTelegraphCells(state, enemy) {
  const intent = enemy?.intent;
  if (!intent) return [];
  const cells = [];

  if (intent.kind === 'step') {
    const nx = enemy.x + intent.dx;
    const ny = enemy.y + intent.dy;
    if (inBounds(nx, ny)) {
      cells.push({ x: nx, y: ny, kind: 'step', dx: intent.dx, dy: intent.dy });
    }
    return cells;
  }

  if (intent.kind === 'melee') {
    const nx = enemy.x + intent.dx;
    const ny = enemy.y + intent.dy;
    if (inBounds(nx, ny)) {
      cells.push({ x: nx, y: ny, kind: 'danger', dx: intent.dx, dy: intent.dy });
    }
    return cells;
  }

  if (intent.kind === 'dash' || intent.kind === 'beam') {
    let x = enemy.x + intent.dx;
    let y = enemy.y + intent.dy;
    while (inBounds(x, y)) {
      const t = getTile(state, x, y);
      if (isSolidTile(t)) break;
      cells.push({ x, y, kind: 'danger', dx: intent.dx, dy: intent.dy });
      if (intent.kind === 'dash') {
        if ((x === state.player.x && y === state.player.y) || getEnemyAt(state, x, y)) break;
      }
      x += intent.dx;
      y += intent.dy;
    }
    return cells;
  }

  if (intent.kind === 'dualBeam') {
    for (const d of intent.dirs || []) {
      let x = enemy.x + d.dx;
      let y = enemy.y + d.dy;
      while (inBounds(x, y)) {
        const t = getTile(state, x, y);
        if (isSolidTile(t)) break;
        cells.push({ x, y, kind: 'danger', dx: d.dx, dy: d.dy });
        x += d.dx;
        y += d.dy;
      }
    }
    return cells;
  }

  if (intent.kind === 'cross') {
    for (const d of CARDINALS) {
      let x = enemy.x + d.dx;
      let y = enemy.y + d.dy;
      while (inBounds(x, y)) {
        const t = getTile(state, x, y);
        if (isSolidTile(t)) break;
        cells.push({ x, y, kind: 'danger', dx: d.dx, dy: d.dy });
        x += d.dx;
        y += d.dy;
      }
    }
    return cells;
  }

  return cells;
}

function generateStage(state, stage, routeDef = null) {
  state.stage = stage;
  state.stageTurn = 1;
  state.routeLabel = routeDef ? routeDef.title : stage === 1 ? 'Entry Grid' : stage === TOTAL_STAGES ? 'Core Chamber' : 'Arena';
  state.enemies = [];

  const isBoss = stage === TOTAL_STAGES;
  const targetPillars = routeDef ? routeDef.pillars : isBoss ? 2 : Math.min(3, stage <= 2 ? 2 : 1 + Math.floor(stage / 2));
  const targetVoids = routeDef ? routeDef.voids : isBoss ? 3 : 3;
  const targetSprings = routeDef ? routeDef.springs : isBoss ? 2 : 2;
  const targetIce = routeDef ? routeDef.ice : stage === 1 ? 2 : 2;

  let tiles = null;
  let px = 2;
  let py = 3;

  for (let attempt = 0; attempt < 45; attempt++) {
    const candidate = Array.from({ length: SIZE * SIZE }, () => makeTile('floor'));
    px = isBoss ? 2 : rngInt(state, 1, 3);
    py = isBoss ? 4 : rngInt(state, 2, 4);

    // Reserve player tile and boss core tile
    const reserved = new Set([tileIndex(px, py)]);
    if (isBoss) reserved.add(tileIndex(2, 1));

    const indices = rngShuffle(
      state,
      Array.from({ length: SIZE * SIZE }, (_, i) => i).filter((i) => !reserved.has(i)),
    );

    let cursor = 0;
    for (let i = 0; i < targetPillars && cursor < indices.length; i++, cursor++) {
      candidate[indices[cursor]].base = 'pillar';
    }
    for (let i = 0; i < targetVoids && cursor < indices.length; i++, cursor++) {
      candidate[indices[cursor]].base = 'void';
    }
    for (let i = 0; i < targetSprings && cursor < indices.length; i++, cursor++) {
      candidate[indices[cursor]].base = 'spring';
    }
    for (let i = 0; i < targetIce && cursor < indices.length; i++, cursor++) {
      candidate[indices[cursor]].ice = 2;
    }

    if (isBoardConnected(candidate, px, py)) {
      tiles = candidate;
      break;
    }
  }

  // Fallback guaranteed open & connected layout
  if (!tiles) {
    tiles = Array.from({ length: SIZE * SIZE }, () => makeTile('floor'));
    px = 2;
    py = 4;
    tiles[tileIndex(1, 2)].base = 'pillar';
    tiles[tileIndex(3, 2)].base = 'pillar';
    tiles[tileIndex(0, 0)].base = 'void';
    tiles[tileIndex(4, 0)].base = 'void';
  }

  state.tiles = tiles;
  state.player.x = px;
  state.player.y = py;

  // Place enemies cleanly on walkable unoccupied tiles away from player
  const roster = getStageRoster(stage);
  const openCells = [];
  for (let y = 0; y < SIZE; y++) {
    for (let x = 0; x < SIZE; x++) {
      const t = getTile(state, x, y);
      if (isSolidTile(t) || isVoidTile(t)) continue;
      if (x === px && y === py) continue;
      const dist = Math.abs(x - px) + Math.abs(y - py);
      openCells.push({ x, y, dist });
    }
  }

  if (isBoss) {
    // Boss at (2, 1) (fallback nearest open), dual turrets on flanks
    const bossPos = !isSolidTile(getTile(state, 2, 1)) && !isVoidTile(getTile(state, 2, 1))
      ? { x: 2, y: 1 }
      : openCells.sort((a, b) => b.dist - a.dist)[0];
    state.enemies.push(createEnemy(state, 'boss', bossPos.x, bossPos.y, { intentPhase: 0 }));

    const flankSpots = [
      { x: 0, y: 1 },
      { x: 4, y: 1 },
      { x: 0, y: 2 },
      { x: 4, y: 2 },
    ];
    let placed = 0;
    for (const sp of flankSpots) {
      if (placed >= 2) break;
      const t = getTile(state, sp.x, sp.y);
      if (!t || isSolidTile(t) || isVoidTile(t) || getEnemyAt(state, sp.x, sp.y)) continue;
      if (sp.x === px && sp.y === py) continue;
      state.enemies.push(createEnemy(state, 'turret', sp.x, sp.y, { intentPhase: placed }));
      placed++;
    }
    // Guarantee 2 turrets even if flanks happened to be blocked
    while (placed < 2) {
      const avail = openCells.filter((c) => !getEnemyAt(state, c.x, c.y) && c.dist >= 2);
      const chosen = avail.length ? rngPick(state, avail) : openCells.find((c) => !getEnemyAt(state, c.x, c.y));
      if (!chosen) break;
      state.enemies.push(createEnemy(state, 'turret', chosen.x, chosen.y, { intentPhase: placed }));
      placed++;
    }
  } else {
    // Prefer distance >= 2 from player
    const farCells = rngShuffle(state, openCells.filter((c) => c.dist >= 2));
    const nearCells = rngShuffle(state, openCells.filter((c) => c.dist < 2));
    const pool = [...farCells, ...nearCells];

    roster.forEach((type, idx) => {
      const spot = pool.find((c) => !getEnemyAt(state, c.x, c.y));
      if (!spot) return;
      state.enemies.push(createEnemy(state, type, spot.x, spot.y, { intentPhase: idx }));
    });
  }

  for (const e of state.enemies) {
    e.intent = computeEnemyIntent(state, e);
  }
}

// --- Public lifecycle API ---

const STARTER_KINETIC_MODS = [
  'ICE_WAKE',
  'ECHO_BLOCK',
  'CONDUCTIVE_GRID',
];

export function createRun(seed = 'SLIDE1') {
  const seedStr = String(seed ?? 'SLIDE1').trim().toUpperCase();
  const state = {
    seed: seedStr,
    rngState: hashSeed(seedStr),
    stage: 1,
    totalStages: TOTAL_STAGES,
    turn: 1,
    stageTurn: 1,
    phase: 'playing', // 'playing' | 'draft' | 'route' | 'victory' | 'gameover'
    routeLabel: 'Entry Grid',
    player: {
      x: 2,
      y: 3,
      shields: 4,
      maxShields: 5,
      tempShields: 0,
    },
    tiles: [],
    enemies: [],
    nextEnemyId: 1,
    ownedMods: [],
    draftOptions: [],
    routeOptions: [],
    stats: {
      kills: 0,
      voidKills: 0,
      collisionKills: 0,
      friendlyFireHits: 0,
      modTriggers: 0,
      bestChain: 0,
      maxChainThisTurn: 0,
    },
  };

  // Start with 1 lively kinetic toy so the very first turn already pops!
  const starterMod = rngPick(state, STARTER_KINETIC_MODS);
  if (starterMod) {
    state.ownedMods.push(starterMod);
  }

  generateStage(state, 1, null);
  return state;
}

export function cloneState(state) {
  return {
    seed: state.seed,
    rngState: state.rngState,
    stage: state.stage,
    totalStages: state.totalStages,
    turn: state.turn,
    stageTurn: state.stageTurn ?? 1,
    phase: state.phase,
    routeLabel: state.routeLabel,
    player: { ...state.player },
    tiles: state.tiles.map((t) => ({ ...t })),
    enemies: state.enemies.map((e) => ({
      ...e,
      facing: e.facing ? { ...e.facing } : null,
      intent: e.intent
        ? {
            ...e.intent,
            dirs: e.intent.dirs ? e.intent.dirs.map((d) => ({ ...d })) : undefined,
          }
        : null,
    })),
    nextEnemyId: state.nextEnemyId,
    ownedMods: state.ownedMods.slice(),
    draftOptions: state.draftOptions.slice(),
    routeOptions: state.routeOptions.map((r) => ({ ...r })),
    stats: { ...state.stats },
  };
}

export function getLegalActions(state) {
  if (state.phase !== 'playing') return [];
  const actions = [];
  const { x: px, y: py } = state.player;

  for (const d of CARDINALS) {
    const nx = px + d.dx;
    const ny = py + d.dy;
    if (!inBounds(nx, ny)) continue;
    const tile = getTile(state, nx, ny);
    if (isSolidTile(tile) || isVoidTile(tile)) continue;

    const enemy = getEnemyAt(state, nx, ny);
    if (enemy) {
      actions.push({ type: 'shove', x: nx, y: ny, dx: d.dx, dy: d.dy, label: 'Shove' });
      if (hasMod(state, 'VAULT_LEAP')) {
        const vx = px + d.dx * 2;
        const vy = py + d.dy * 2;
        if (inBounds(vx, vy)) {
          const vt = getTile(state, vx, vy);
          if (!isSolidTile(vt) && !isVoidTile(vt) && !getEnemyAt(state, vx, vy)) {
            actions.push({ type: 'vault', x: vx, y: vy, dx: d.dx, dy: d.dy, label: 'Vault' });
          }
        }
      }
    } else {
      actions.push({ type: 'step', x: nx, y: ny, dx: d.dx, dy: d.dy, label: 'Step' });
    }
  }

  if (hasMod(state, 'SWAP_DIAG')) {
    for (const d of DIAGONALS) {
      const nx = px + d.dx;
      const ny = py + d.dy;
      if (!inBounds(nx, ny)) continue;
      if (getEnemyAt(state, nx, ny)) {
        actions.push({ type: 'swap', x: nx, y: ny, dx: d.dx, dy: d.dy, label: 'Swap' });
      }
    }
  }

  // Wait is always legal (prevents softlocks and powers [ON WAIT] mods)
  actions.push({ type: 'wait', x: px, y: py, dx: 0, dy: 0, label: 'Wait' });
  return actions;
}

// Pure trajectory preview for a direct shove action (matches shoveEnemy rules without mutating state).
export function previewShovePath(state, action) {
  if (!state || !action || action.type !== 'shove') return null;
  const enemy = getEnemyAt(state, action.x, action.y);
  if (!enemy) return null;

  const { dx, dy } = action;
  if (dx === 0 && dy === 0) return null;

  const segments = [];
  const hasWrapMod = hasMod(state, 'CORNER_WRAP');
  const hasConductive = hasMod(state, 'CONDUCTIVE_GRID');
  const hasPinball = hasMod(state, 'PINBALL_WALL');
  const hasNewton = hasMod(state, 'NEWTON_CRADLE');

  let cx = enemy.x;
  let cy = enemy.y;
  let slideSteps = 0;
  let springLaunchRemaining = 0;
  let movedAny = false;
  let collided = false;
  let collisionKind = null;
  let hitX = null;
  let hitY = null;
  let hitZap = false;
  let hitSpring = false;
  let hitIce = false;
  let hasWrap = false;
  let zapDmg = 0;
  let simHp = enemy.hp;

  while (slideSteps < MAX_ICE_SLIDE) {
    let nx = cx + dx;
    let ny = cy + dy;
    let wrapped = false;

    if (!inBounds(nx, ny)) {
      if (hasWrapMod) {
        nx = (nx + SIZE) % SIZE;
        ny = (ny + SIZE) % SIZE;
        wrapped = true;
        hasWrap = true;
      } else {
        collided = true;
        collisionKind = 'wall';
        hitX = nx;
        hitY = ny;
        const curTile = getTile(state, cx, cy);
        if (hasConductive && curTile && curTile.electrified) {
          hitZap = true;
          zapDmg += 1;
        }
        break;
      }
    }

    const nextTile = getTile(state, nx, ny);

    if (isSolidTile(nextTile)) {
      collided = true;
      collisionKind = nextTile.base === 'pillar' ? 'pillar' : nextTile.obelisk > 0 ? 'obelisk' : 'echo';
      hitX = nx;
      hitY = ny;
      const curTile = getTile(state, cx, cy);
      if (hasConductive && curTile && curTile.electrified) {
        hitZap = true;
        zapDmg += 1;
      }
      break;
    }

    if (nx === state.player.x && ny === state.player.y) {
      collided = true;
      collisionKind = 'bumper';
      hitX = nx;
      hitY = ny;
      const curTile = getTile(state, cx, cy);
      if (hasConductive && curTile && curTile.electrified) {
        hitZap = true;
        zapDmg += 1;
      }
      break;
    }

    const other = getEnemyAt(state, nx, ny);
    if (other && other.id !== enemy.id) {
      collided = true;
      collisionKind = 'unit';
      hitX = nx;
      hitY = ny;
      const curTile = getTile(state, cx, cy);
      if (hasConductive && ((curTile && curTile.electrified) || nextTile.electrified)) {
        hitZap = true;
        zapDmg += 1;
      }
      break;
    }

    const isIce = nextTile.ice > 0;
    const isSpring = nextTile.base === 'spring';
    if (isIce) hitIce = true;
    if (isSpring) hitSpring = true;

    segments.push({
      fromX: cx,
      fromY: cy,
      toX: nx,
      toY: ny,
      wrapped,
      ice: isIce,
      spring: isSpring,
    });

    cx = nx;
    cy = ny;
    movedAny = true;
    slideSteps++;

    if (isVoidTile(nextTile)) {
      collided = true;
      collisionKind = 'void';
      hitX = nx;
      hitY = ny;
      simHp = 0;
      break;
    }

    if (hasConductive && nextTile.electrified) {
      hitZap = true;
      zapDmg += 1;
      simHp -= 1;
      if (simHp <= 0) break;
    }

    if (isSpring && springLaunchRemaining === 0) {
      springLaunchRemaining = 2;
      continue;
    }
    if (springLaunchRemaining > 0) {
      springLaunchRemaining--;
      if (springLaunchRemaining > 0) continue;
    }

    if (isIce) {
      continue;
    }

    break;
  }

  let dmg = 0;
  let lethal = false;
  if (collisionKind === 'void') {
    dmg = 999;
    lethal = true;
  } else if (collided) {
    dmg = 2 + zapDmg;
    lethal = enemy.hp <= dmg;
  } else if (movedAny && simHp > 0) {
    const landTile = getTile(state, cx, cy);
    if (hasConductive && landTile && landTile.electrified && !hitZap) {
      hitZap = true;
      zapDmg += 1;
    }
    dmg = 1 + zapDmg;
    lethal = enemy.hp <= dmg;
  } else if (simHp <= 0) {
    dmg = zapDmg;
    lethal = true;
  }

  const isWallOrSolid =
    collisionKind === 'wall' ||
    collisionKind === 'pillar' ||
    collisionKind === 'echo' ||
    collisionKind === 'obelisk';

  return {
    enemyId: enemy.id,
    fromX: enemy.x,
    fromY: enemy.y,
    toX: cx,
    toY: cy,
    dx,
    dy,
    segments,
    collided,
    collisionKind,
    hitX,
    hitY,
    dmg,
    lethal,
    hitZap,
    hitSpring,
    hitIce,
    hasWrap,
    pinballBounce: isWallOrSolid && !lethal && hasPinball,
    newtonUnit: collisionKind === 'unit' && hasNewton,
  };
}

// --- Action resolution & chain engine ---

export function applyAction(state, action) {
  const events = [];
  if (state.phase !== 'playing' || !action) {
    return { state, events };
  }

  const ctx = {
    events,
    chainCount: 0,
    modTriggers: 0,
    emit(ev) {
      events.push(ev);
    },
    mod(modId, x, y, note) {
      ctx.modTriggers++;
      state.stats.modTriggers++;
      events.push({ type: 'modTrigger', modId, name: UPGRADE_MAP[modId]?.name || modId, x, y, note });
    },
    bumpChain() {
      ctx.chainCount++;
      if (ctx.chainCount > state.stats.maxChainThisTurn) {
        state.stats.maxChainThisTurn = ctx.chainCount;
      }
      if (ctx.chainCount > state.stats.bestChain) {
        state.stats.bestChain = ctx.chainCount;
      }
      return ctx.chainCount <= MAX_CHAIN_EVENTS;
    },
  };

  state.stats.maxChainThisTurn = 0;

  // --- Helper: redirect beam 90° CW if REDIRECT_BEAM is owned ---
  function maybeRedirectEnemy(enemy) {
    if (!hasMod(state, 'REDIRECT_BEAM') || !enemy || enemy.hp <= 0 || !enemy.intent) return;
    const it = enemy.intent;
    if (it.kind === 'beam' || it.kind === 'dash' || it.kind === 'melee') {
      const rot = rotateCW(it.dx, it.dy);
      it.dx = rot.dx;
      it.dy = rot.dy;
      ctx.mod('REDIRECT_BEAM', enemy.x, enemy.y, '↻ 90°');
    } else if (it.kind === 'dualBeam' && Array.isArray(it.dirs)) {
      it.dirs = it.dirs.map((d) => rotateCW(d.dx, d.dy));
      ctx.mod('REDIRECT_BEAM', enemy.x, enemy.y, '↻ 90°');
    }
  }

  // --- Helper: Conductive Grid global zap wave ---
  function triggerElectricWave(originX, originY) {
    if (!hasMod(state, 'CONDUCTIVE_GRID')) return;
    const originTile = getTile(state, originX, originY);
    if (!originTile || !originTile.electrified) return;

    const visited = new Set();
    const toZap = [];
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const idx = tileIndex(x, y);
        if (visited.has(idx)) continue;
        if (state.tiles[idx].electrified) {
          visited.add(idx);
          toZap.push({ x, y, tile: state.tiles[idx] });
        }
      }
    }
    if (!toZap.length) return;

    ctx.mod('CONDUCTIVE_GRID', originX, originY, `ZAP ×${toZap.length}`);
    for (const z of toZap) {
      z.tile.electrified = false;
      ctx.emit({ type: 'zap', x: z.x, y: z.y });
      const victim = getEnemyAt(state, z.x, z.y);
      if (victim) {
        damageEnemy(victim, 1, 'zap', z.x, z.y);
      }
    }
  }

  function electrifyTile(x, y) {
    if (!hasMod(state, 'CONDUCTIVE_GRID')) return;
    const t = getTile(state, x, y);
    if (!t || isSolidTile(t) || isVoidTile(t)) return;
    if (t.electrified) {
      triggerElectricWave(x, y);
    } else {
      t.electrified = true;
      ctx.mod('CONDUCTIVE_GRID', x, y, 'CHARGED');
    }
  }

  // --- Helper: damage player ---
  function damagePlayer(amount, cause, fromX, fromY) {
    if (state.phase === 'gameover') return;
    let remaining = amount;
    let blockedByTemp = false;
    while (remaining > 0) {
      if (state.player.tempShields > 0) {
        state.player.tempShields--;
        blockedByTemp = true;
      } else {
        state.player.shields = Math.max(0, state.player.shields - 1);
      }
      remaining--;
    }
    ctx.emit({
      type: 'hurt',
      x: state.player.x,
      y: state.player.y,
      fromX,
      fromY,
      cause,
      blockedByTemp,
      shields: state.player.shields,
      tempShields: state.player.tempShields,
    });
    if (state.player.shields <= 0) {
      state.phase = 'gameover';
      ctx.emit({ type: 'gameOver' });
    }
  }

  // --- Helper: damage / kill enemy ---
  function damageEnemy(enemy, amount, cause, fx = enemy.x, fy = enemy.y) {
    if (!enemy || enemy.hp <= 0) return false;
    enemy.hp -= amount;
    if (cause === 'friendlyFire') {
      state.stats.friendlyFireHits++;
    }
    if (enemy.hp <= 0) {
      enemy.hp = 0;
      const ex = enemy.x;
      const ey = enemy.y;
      const wasType = enemy.type;
      const wasMini = enemy.mini;
      state.enemies = state.enemies.filter((e) => e.id !== enemy.id);
      state.stats.kills++;
      if (cause === 'void') state.stats.voidKills++;
      if (cause === 'collision') state.stats.collisionKills++;

      ctx.emit({
        type: 'kill',
        enemyId: enemy.id,
        enemyType: wasType,
        x: ex,
        y: ey,
        cause,
      });

      if (cause !== 'void') {
        const deathTile = getTile(state, ex, ey);
        if (hasMod(state, 'OBELISK_DROP') && deathTile && !isSolidTile(deathTile) && !isVoidTile(deathTile)) {
          deathTile.obelisk = 2;
          ctx.mod('OBELISK_DROP', ex, ey, 'OBELISK');
        }
        // Splitter spawns 2 tiny 1-HP drifters if not killed in void
        if (wasType === 'splitter' && !wasMini) {
          let spawned = 0;
          for (const d of CARDINALS) {
            if (spawned >= 2) break;
            const sx = ex + d.dx;
            const sy = ey + d.dy;
            if (!inBounds(sx, sy)) continue;
            const st = getTile(state, sx, sy);
            if (isSolidTile(st) || isVoidTile(st)) continue;
            if (getEnemyAt(state, sx, sy) || (state.player.x === sx && state.player.y === sy)) continue;
            const mini = createEnemy(state, 'drifter', sx, sy, { mini: true });
            mini.intent = computeEnemyIntent(state, mini);
            state.enemies.push(mini);
            ctx.emit({ type: 'enemyMove', enemyId: mini.id, fromX: ex, fromY: ey, toX: sx, toY: sy, spawn: true });
            spawned++;
          }
        }
      }

      // CHAIN_BLAST on collision kill
      if (cause === 'collision' && hasMod(state, 'CHAIN_BLAST') && ctx.bumpChain()) {
        ctx.mod('CHAIN_BLAST', ex, ey, 'BLAST');
        for (const d of CARDINALS) {
          const neighbor = getEnemyAt(state, ex + d.dx, ey + d.dy);
          if (neighbor) {
            shoveEnemy(neighbor, d.dx, d.dy, { source: 'blast', bounceDepth: 0, redirect: true });
          }
        }
      }
      return true;
    }
    if (cause === 'collision' && enemy.type !== 'boss' && enemy.type !== 'turret') {
      enemy.stunned = true;
    }
    return false;
  }

  // --- Helper: launch player from a spring tile safely ---
  function maybeSpringPlayer(dx, dy) {
    if (dx === 0 && dy === 0) return;
    let steps = 0;
    while (steps < 2 && ctx.bumpChain()) {
      const curTile = getTile(state, state.player.x, state.player.y);
      if (!curTile || curTile.base !== 'spring') break;
      ctx.emit({ type: 'slide', entity: 'player', fromX: state.player.x, fromY: state.player.y, dx, dy, spring: true });
      for (let i = 0; i < 2; i++) {
        const nx = state.player.x + dx;
        const ny = state.player.y + dy;
        if (!inBounds(nx, ny)) break;
        const nt = getTile(state, nx, ny);
        if (isSolidTile(nt) || isVoidTile(nt)) break;
        if (getEnemyAt(state, nx, ny)) break;
        const ox = state.player.x;
        const oy = state.player.y;
        state.player.x = nx;
        state.player.y = ny;
        ctx.emit({ type: 'step', fromX: ox, fromY: oy, toX: nx, toY: ny, spring: true });
        if (nt.electrified) triggerElectricWave(nx, ny);
      }
      steps++;
    }
  }

  // --- Core shove / slide / wrap / Newton / Pinball / Void / Spring resolver ---
  function shoveEnemy(enemy, dx, dy, opts = {}) {
    if (!enemy || enemy.hp <= 0) return;
    if (!ctx.bumpChain()) return;

    const bounceDepth = opts.bounceDepth ?? 0;
    const isDirect = Boolean(opts.isDirect);
    if (opts.redirect !== false && !opts.noRedirect) {
      maybeRedirectEnemy(enemy);
    }

    const startX = enemy.x;
    const startY = enemy.y;
    let movedAny = false;
    let collided = false;
    let slideSteps = 0;
    let springLaunchRemaining = 0;
    let iceTriggered = false;
    const slamDmg = isDirect ? 2 : 1;

    while (slideSteps < MAX_ICE_SLIDE) {
      if (!enemy || enemy.hp <= 0) break;

      let nx = enemy.x + dx;
      let ny = enemy.y + dy;
      let wrapped = false;

      // Grid outer edge check
      if (!inBounds(nx, ny)) {
        if (hasMod(state, 'CORNER_WRAP')) {
          nx = (nx + SIZE) % SIZE;
          ny = (ny + SIZE) % SIZE;
          wrapped = true;
          ctx.mod('CORNER_WRAP', nx, ny, 'WRAP');
        } else {
          // Wall collision at outer edge
          collided = true;
          ctx.emit({
            type: 'collision',
            enemyId: enemy.id,
            x: enemy.x,
            y: enemy.y,
            hitX: nx,
            hitY: ny,
            kind: 'wall',
            dmg: slamDmg,
          });
          electrifyTile(enemy.x, enemy.y);
          damageEnemy(enemy, slamDmg, 'collision', enemy.x, enemy.y);
          if (enemy.hp > 0 && hasMod(state, 'PINBALL_WALL') && bounceDepth < 2 && ctx.bumpChain()) {
            ctx.mod('PINBALL_WALL', enemy.x, enemy.y, 'BOUNCE');
            shoveEnemy(enemy, -dx, -dy, { source: 'pinball', bounceDepth: bounceDepth + 1, noRedirect: true });
          }
          break;
        }
      }

      const nextTile = getTile(state, nx, ny);

      // Solid obstacle collision (pillar / echo / obelisk)
      if (isSolidTile(nextTile)) {
        collided = true;
        ctx.emit({
          type: 'collision',
          enemyId: enemy.id,
          x: enemy.x,
          y: enemy.y,
          hitX: nx,
          hitY: ny,
          kind: nextTile.base === 'pillar' ? 'pillar' : nextTile.obelisk > 0 ? 'obelisk' : 'echo',
          dmg: slamDmg,
        });
        electrifyTile(enemy.x, enemy.y);
        damageEnemy(enemy, slamDmg, 'collision', enemy.x, enemy.y);
        if (enemy.hp > 0 && hasMod(state, 'PINBALL_WALL') && bounceDepth < 2 && ctx.bumpChain()) {
          ctx.mod('PINBALL_WALL', enemy.x, enemy.y, 'BOUNCE');
          shoveEnemy(enemy, -dx, -dy, { source: 'pinball', bounceDepth: bounceDepth + 1, noRedirect: true });
        }
        break;
      }

      // Player occupies target tile (acts as bumper, zero self-damage from player's own shove/bounce)
      if (nx === state.player.x && ny === state.player.y) {
        collided = true;
        ctx.emit({
          type: 'collision',
          enemyId: enemy.id,
          x: enemy.x,
          y: enemy.y,
          hitX: nx,
          hitY: ny,
          kind: 'bumper',
          dmg: slamDmg,
        });
        electrifyTile(enemy.x, enemy.y);
        damageEnemy(enemy, slamDmg, 'collision', enemy.x, enemy.y);
        break;
      }

      // Another enemy occupies target tile!
      const other = getEnemyAt(state, nx, ny);
      if (other && other.id !== enemy.id) {
        collided = true;
        ctx.emit({
          type: 'collision',
          enemyId: enemy.id,
          otherId: other.id,
          x: enemy.x,
          y: enemy.y,
          hitX: nx,
          hitY: ny,
          kind: 'unit',
          dmg: slamDmg,
        });
        electrifyTile(enemy.x, enemy.y);
        electrifyTile(nx, ny);

        // Damage both units (unless Newton transfers first cleanly)
        const useNewton = hasMod(state, 'NEWTON_CRADLE') && ctx.bumpChain();
        if (useNewton) {
          ctx.mod('NEWTON_CRADLE', nx, ny, 'CRADLE');
        }
        damageEnemy(enemy, slamDmg, 'collision', enemy.x, enemy.y);
        damageEnemy(other, 1, 'collision', nx, ny);

        if (useNewton && other.hp > 0) {
          shoveEnemy(other, dx, dy, { source: 'newton', bounceDepth: bounceDepth + 1, noRedirect: false });
        }
        break;
      }

      // Move enemy into (nx, ny)
      const prevX = enemy.x;
      const prevY = enemy.y;
      enemy.x = nx;
      enemy.y = ny;
      movedAny = true;
      slideSteps++;

      if (slideSteps === 1 && !wrapped) {
        ctx.emit({
          type: 'shove',
          enemyId: enemy.id,
          fromX: prevX,
          fromY: prevY,
          toX: nx,
          toY: ny,
          dx,
          dy,
          isDirect,
        });
      } else {
        ctx.emit({
          type: 'slide',
          entity: 'enemy',
          enemyId: enemy.id,
          fromX: prevX,
          fromY: prevY,
          toX: nx,
          toY: ny,
          dx,
          dy,
          wrapped,
          ice: nextTile.ice > 0,
        });
      }

      // Void pit — instant elimination!
      if (isVoidTile(nextTile)) {
        collided = true;
        ctx.emit({ type: 'voidFall', enemyId: enemy.id, enemyType: enemy.type, x: nx, y: ny });
        damageEnemy(enemy, 999, 'void', nx, ny);
        break;
      }

      // Electrified tile zap trigger
      if (nextTile.electrified) {
        triggerElectricWave(nx, ny);
        if (enemy.hp <= 0) break;
      }

      // Spring pad launches 2 additional tiles!
      if (nextTile.base === 'spring' && springLaunchRemaining === 0) {
        springLaunchRemaining = 2;
        ctx.emit({ type: 'slide', entity: 'enemy', enemyId: enemy.id, fromX: nx, fromY: ny, toX: nx, toY: ny, spring: true });
        continue;
      }
      if (springLaunchRemaining > 0) {
        springLaunchRemaining--;
        if (springLaunchRemaining > 0) continue;
      }

      // Ice tile keeps unit sliding until blocked!
      if (nextTile.ice > 0) {
        if (!iceTriggered && hasMod(state, 'ICE_WAKE')) {
          iceTriggered = true;
          ctx.mod('ICE_WAKE', nx, ny, 'SLIDE');
        }
        continue;
      }

      // Otherwise stop after 1 tile of movement
      break;
    }

    // Direct shoves always feel crisp and kinetic even in open space (1 impact dmg + brief stun)
    if (isDirect && !collided && movedAny && enemy && enemy.hp > 0) {
      ctx.emit({ type: 'shoveHit', enemyId: enemy.id, x: enemy.x, y: enemy.y, dmg: 1 });
      electrifyTile(enemy.x, enemy.y);
      damageEnemy(enemy, 1, 'shove', enemy.x, enemy.y);
      if (enemy.hp > 0 && enemy.type !== 'boss') {
        enemy.stunned = true;
      }
    }
  }

  // --- Helper: leave player's previous tile (ICE_WAKE / ECHO_BLOCK) ---
  function onPlayerLeaveTile(ox, oy, allowEcho = true) {
    const oldTile = getTile(state, ox, oy);
    if (!oldTile) return;
    if (hasMod(state, 'ICE_WAKE') && !isVoidTile(oldTile) && !isSolidTile(oldTile)) {
      oldTile.ice = 2;
      ctx.mod('ICE_WAKE', ox, oy, 'ICE');
    }
    if (
      allowEcho &&
      hasMod(state, 'ECHO_BLOCK') &&
      !isVoidTile(oldTile) &&
      !isSolidTile(oldTile) &&
      !getEnemyAt(state, ox, oy)
    ) {
      oldTile.echo = 1;
      oldTile.echoCreatedTurn = state.turn;
      ctx.mod('ECHO_BLOCK', ox, oy, 'ECHO');
    }
  }

  // --- 1. Resolve player action ---
  const ox = state.player.x;
  const oy = state.player.y;

  if (action.type === 'step') {
    const { dx, dy } = action;
    const nx = ox + dx;
    const ny = oy + dy;
    state.player.x = nx;
    state.player.y = ny;
    ctx.emit({ type: 'step', fromX: ox, fromY: oy, toX: nx, toY: ny, dx, dy });

    // HOOK_STEP pulls enemy directly behind old position into (ox, oy)
    let pulledIntoOldTile = false;
    if (hasMod(state, 'HOOK_STEP')) {
      const behindX = ox - dx;
      const behindY = oy - dy;
      const behindEnemy = getEnemyAt(state, behindX, behindY);
      if (behindEnemy) {
        ctx.mod('HOOK_STEP', behindX, behindY, 'HOOK');
        shoveEnemy(behindEnemy, dx, dy, { source: 'hook', bounceDepth: 0 });
        if (getEnemyAt(state, ox, oy)) pulledIntoOldTile = true;
      }
    }

    onPlayerLeaveTile(ox, oy, !pulledIntoOldTile);

    // SIDE_PLOW shoves enemies on immediate flanks of destination outward
    if (hasMod(state, 'SIDE_PLOW')) {
      const flanks = [
        { fx: -dy, fy: dx },
        { fx: dy, fy: -dx },
      ];
      for (const fl of flanks) {
        const fe = getEnemyAt(state, nx + fl.fx, ny + fl.fy);
        if (fe) {
          ctx.mod('SIDE_PLOW', fe.x, fe.y, 'PLOW');
          shoveEnemy(fe, fl.fx, fl.fy, { source: 'plow', bounceDepth: 0 });
        }
      }
    }

    // Landing checks for player
    const destTile = getTile(state, state.player.x, state.player.y);
    if (destTile && destTile.electrified) {
      triggerElectricWave(state.player.x, state.player.y);
    }
    maybeSpringPlayer(dx, dy);
  } else if (action.type === 'shove') {
    const { dx, dy } = action;
    const enemy = getEnemyAt(state, ox + dx, oy + dy);
    if (enemy) {
      shoveEnemy(enemy, dx, dy, { source: 'player', isDirect: true, bounceDepth: 0 });
    }
    // RECOIL_STEP hops player 1 tile backward automatically if open
    if (hasMod(state, 'RECOIL_STEP')) {
      const rx = ox - dx;
      const ry = oy - dy;
      const rt = getTile(state, rx, ry);
      if (rt && !isSolidTile(rt) && !isVoidTile(rt) && !getEnemyAt(state, rx, ry)) {
        state.player.x = rx;
        state.player.y = ry;
        ctx.mod('RECOIL_STEP', rx, ry, 'RECOIL');
        ctx.emit({ type: 'step', fromX: ox, fromY: oy, toX: rx, toY: ry, dx: -dx, dy: -dy, recoil: true });
        onPlayerLeaveTile(ox, oy, !getEnemyAt(state, ox, oy));
        if (rt.electrified) triggerElectricWave(rx, ry);
        maybeSpringPlayer(-dx, -dy);
      }
    }
  } else if (action.type === 'vault') {
    const { dx, dy } = action;
    const enemy = getEnemyAt(state, ox + dx, oy + dy);
    const vx = ox + dx * 2;
    const vy = oy + dy * 2;
    state.player.x = vx;
    state.player.y = vy;
    ctx.mod('VAULT_LEAP', vx, vy, 'VAULT');
    ctx.emit({ type: 'step', fromX: ox, fromY: oy, toX: vx, toY: vy, dx, dy, vault: true });
    if (enemy) {
      // Shove vaulted enemy into player's old tile
      shoveEnemy(enemy, -dx, -dy, { source: 'vault', bounceDepth: 0 });
    }
    onPlayerLeaveTile(ox, oy, !getEnemyAt(state, ox, oy));
    const destTile = getTile(state, state.player.x, state.player.y);
    if (destTile && destTile.electrified) triggerElectricWave(state.player.x, state.player.y);
    maybeSpringPlayer(dx, dy);
  } else if (action.type === 'swap') {
    const { dx, dy } = action;
    const sx = ox + dx;
    const sy = oy + dy;
    const enemy = getEnemyAt(state, sx, sy);
    if (enemy) {
      state.player.x = sx;
      state.player.y = sy;
      enemy.x = ox;
      enemy.y = oy;
      ctx.mod('SWAP_DIAG', sx, sy, 'SWAP');
      ctx.emit({ type: 'step', fromX: ox, fromY: oy, toX: sx, toY: sy, dx, dy, swap: true });
      ctx.emit({ type: 'enemyMove', enemyId: enemy.id, fromX: sx, fromY: sy, toX: ox, toY: oy, swap: true });
      const pt = getTile(state, state.player.x, state.player.y);
      if (pt && pt.electrified) triggerElectricWave(state.player.x, state.player.y);
      const et = getTile(state, enemy.x, enemy.y);
      if (et && et.electrified) triggerElectricWave(enemy.x, enemy.y);
    }
  } else if (action.type === 'wait') {
    ctx.emit({ type: 'step', fromX: ox, fromY: oy, toX: ox, toY: oy, dx: 0, dy: 0, wait: true });

    // 1. SPRING_FORGE: turn current tile into permanent Spring Pad
    if (hasMod(state, 'SPRING_FORGE')) {
      const curTile = getTile(state, ox, oy);
      if (curTile && curTile.base === 'floor') {
        curTile.base = 'spring';
        ctx.mod('SPRING_FORGE', ox, oy, 'SPRING');
      }
    }

    // 2. CROSS_SWAP: rotate all 4 orthogonal neighbors 90° CW around player
    if (hasMod(state, 'CROSS_SWAP')) {
      const ring = CARDINALS.map((d) => ({
        x: ox + d.dx,
        y: oy + d.dy,
        enemy: getEnemyAt(state, ox + d.dx, oy + d.dy),
      }));
      if (ring.some((r) => r.enemy)) {
        ctx.mod('CROSS_SWAP', ox, oy, 'ROTATE');
        const moves = [];
        for (let i = 0; i < 4; i++) {
          const src = ring[i];
          if (!src.enemy) continue;
          const dst = ring[(i + 1) % 4];
          moves.push({ enemy: src.enemy, fromX: src.x, fromY: src.y, toX: dst.x, toY: dst.y });
        }
        // Pass 1: apply wall hits vs position swaps atomically
        const landed = [];
        for (const m of moves) {
          if (m.enemy.hp <= 0) continue;
          const dt = getTile(state, m.toX, m.toY);
          if (!dt || isSolidTile(dt)) {
            ctx.emit({
              type: 'collision',
              enemyId: m.enemy.id,
              x: m.fromX,
              y: m.fromY,
              hitX: m.toX,
              hitY: m.toY,
              kind: 'wall',
            });
            damageEnemy(m.enemy, 1, 'collision', m.fromX, m.fromY);
          } else {
            m.enemy.x = m.toX;
            m.enemy.y = m.toY;
            ctx.emit({
              type: 'enemyMove',
              enemyId: m.enemy.id,
              fromX: m.fromX,
              fromY: m.fromY,
              toX: m.toX,
              toY: m.toY,
              rotate: true,
            });
            landed.push({ enemy: m.enemy, x: m.toX, y: m.toY, tile: dt });
          }
        }
        // Pass 2: trigger void pits & electric waves after all rotations settle
        for (const l of landed) {
          if (l.enemy.hp <= 0) continue;
          if (isVoidTile(l.tile)) {
            ctx.emit({ type: 'voidFall', enemyId: l.enemy.id, enemyType: l.enemy.type, x: l.x, y: l.y });
            damageEnemy(l.enemy, 999, 'void', l.x, l.y);
          } else if (l.tile.electrified) {
            triggerElectricWave(l.x, l.y);
          }
        }
      }
    }

    // 3. GRAPPLE_WAIT: pull all enemies in row & column 1 tile toward player (nearest-first)
    if (hasMod(state, 'GRAPPLE_WAIT')) {
      let pulledAny = false;
      for (const d of CARDINALS) {
        const line = [];
        for (let dist = 1; dist < SIZE; dist++) {
          const tx = ox + d.dx * dist;
          const ty = oy + d.dy * dist;
          if (!inBounds(tx, ty)) break;
          const e = getEnemyAt(state, tx, ty);
          if (e) line.push(e);
        }
        for (const e of line) {
          if (e.hp <= 0) continue;
          if (!pulledAny) {
            ctx.mod('GRAPPLE_WAIT', ox, oy, 'GRAPPLE');
            pulledAny = true;
          }
          shoveEnemy(e, -d.dx, -d.dy, { source: 'grapple', bounceDepth: 0 });
        }
      }
    }

    // 4. SHOCKWAVE_WAIT: shove all 4 orthogonal neighbors outward 1 tile
    if (hasMod(state, 'SHOCKWAVE_WAIT')) {
      const neighbors = CARDINALS.map((d) => ({ d, enemy: getEnemyAt(state, ox + d.dx, oy + d.dy) })).filter(
        (n) => n.enemy,
      );
      if (neighbors.length) {
        ctx.mod('SHOCKWAVE_WAIT', ox, oy, 'SHOCKWAVE');
        for (const n of neighbors) {
          if (n.enemy.hp > 0) {
            shoveEnemy(n.enemy, n.d.dx, n.d.dy, { source: 'shockwave', bounceDepth: 0 });
          }
        }
      }
    }
  }

  // --- Helper: check stage clear / victory ---
  function checkClear() {
    if (state.phase !== 'playing') return true;
    if (state.enemies.length === 0) {
      if (state.stage >= state.totalStages) {
        state.phase = 'victory';
        ctx.emit({ type: 'victory', stage: state.stage });
      } else {
        const autoHeal = state.player.shields < 2 ? 1 : 0;
        if (autoHeal) {
          state.player.shields = Math.min(state.player.maxShields, state.player.shields + autoHeal);
        }
        state.phase = 'draft';
        state.draftOptions = rollDraftOptions(state);
        state.routeOptions = rollRouteOptions(state);
        ctx.emit({ type: 'stageClear', stage: state.stage, heal: autoHeal });
      }
      return true;
    }
    return false;
  }

  if (checkClear()) return { state, events };

  // Expire Echo Blocks created on earlier turns (after player has had a turn to slam into them)
  for (const t of state.tiles) {
    if (t.echo > 0 && t.echoCreatedTurn < state.turn) {
      t.echo = 0;
      t.echoCreatedTurn = -1;
    }
  }

  // --- 2. Resolve enemy intents in deterministic order ---
  const actingOrder = state.enemies.map((e) => e.id);
  for (const eid of actingOrder) {
    if (state.phase !== 'playing') break;
    const enemy = state.enemies.find((e) => e.id === eid);
    if (!enemy || enemy.hp <= 0 || !enemy.intent) continue;
    if (enemy.stunned) {
      enemy.stunned = false;
      continue;
    }

    const intent = enemy.intent;

    if (intent.kind === 'step') {
      const nx = enemy.x + intent.dx;
      const ny = enemy.y + intent.dy;
      if (!inBounds(nx, ny)) continue;
      const nt = getTile(state, nx, ny);
      if (isSolidTile(nt) || isVoidTile(nt)) continue;
      if (nx === state.player.x && ny === state.player.y) {
        damagePlayer(1, enemy.type, enemy.x, enemy.y);
      } else if (!getEnemyAt(state, nx, ny)) {
        const fx = enemy.x;
        const fy = enemy.y;
        enemy.x = nx;
        enemy.y = ny;
        ctx.emit({ type: 'enemyMove', enemyId: enemy.id, fromX: fx, fromY: fy, toX: nx, toY: ny });
        if (nt.electrified) {
          triggerElectricWave(nx, ny);
        } else if (nt.base === 'spring' && enemy.hp > 0) {
          shoveEnemy(enemy, intent.dx, intent.dy, { source: 'spring', bounceDepth: 0, noRedirect: true });
        }
      }
    } else if (intent.kind === 'melee') {
      const tx = enemy.x + intent.dx;
      const ty = enemy.y + intent.dy;
      if (inBounds(tx, ty)) {
        ctx.emit({
          type: 'beamFire',
          enemyId: enemy.id,
          fromX: enemy.x,
          fromY: enemy.y,
          cells: [{ x: tx, y: ty }],
          melee: true,
        });
        if (tx === state.player.x && ty === state.player.y) {
          damagePlayer(1, enemy.type, enemy.x, enemy.y);
        } else {
          const victim = getEnemyAt(state, tx, ty);
          if (victim) {
            ctx.emit({ type: 'friendlyFire', attackerId: enemy.id, victimId: victim.id, x: tx, y: ty });
            damageEnemy(victim, 1, 'friendlyFire', enemy.x, enemy.y);
          }
        }
      }
    } else if (intent.kind === 'dash') {
      let cx = enemy.x;
      let cy = enemy.y;
      for (let i = 0; i < SIZE; i++) {
        const nx = cx + intent.dx;
        const ny = cy + intent.dy;
        if (!inBounds(nx, ny)) break;
        const nt = getTile(state, nx, ny);
        if (isSolidTile(nt)) break;
        if (nx === state.player.x && ny === state.player.y) {
          damagePlayer(1, enemy.type, cx, cy);
          break;
        }
        const victim = getEnemyAt(state, nx, ny);
        if (victim) {
          ctx.emit({ type: 'friendlyFire', attackerId: enemy.id, victimId: victim.id, x: nx, y: ny });
          damageEnemy(victim, 1, 'friendlyFire', cx, cy);
          break;
        }
        const fx = cx;
        const fy = cy;
        cx = nx;
        cy = ny;
        enemy.x = cx;
        enemy.y = cy;
        ctx.emit({ type: 'enemyMove', enemyId: enemy.id, fromX: fx, fromY: fy, toX: cx, toY: cy, dash: true });
        if (isVoidTile(nt)) {
          ctx.emit({ type: 'voidFall', enemyId: enemy.id, enemyType: enemy.type, x: cx, y: cy });
          damageEnemy(enemy, 999, 'void', cx, cy);
          break;
        }
        if (nt.electrified) {
          triggerElectricWave(cx, cy);
          if (enemy.hp <= 0) break;
        }
      }
    } else if (intent.kind === 'beam' || intent.kind === 'dualBeam' || intent.kind === 'cross') {
      const dirs =
        intent.kind === 'beam'
          ? [{ dx: intent.dx, dy: intent.dy }]
          : intent.kind === 'dualBeam'
            ? intent.dirs || []
            : CARDINALS;
      const hitCells = [];
      for (const d of dirs) {
        let rx = enemy.x + d.dx;
        let ry = enemy.y + d.dy;
        while (inBounds(rx, ry)) {
          const rt = getTile(state, rx, ry);
          if (isSolidTile(rt)) break;
          hitCells.push({ x: rx, y: ry });
          rx += d.dx;
          ry += d.dy;
        }
      }
      if (hitCells.length) {
        ctx.emit({
          type: 'beamFire',
          enemyId: enemy.id,
          fromX: enemy.x,
          fromY: enemy.y,
          cells: hitCells,
        });
        for (const c of hitCells) {
          if (c.x === state.player.x && c.y === state.player.y) {
            damagePlayer(1, enemy.type, enemy.x, enemy.y);
          } else {
            const victim = getEnemyAt(state, c.x, c.y);
            if (victim && victim.id !== enemy.id) {
              ctx.emit({ type: 'friendlyFire', attackerId: enemy.id, victimId: victim.id, x: c.x, y: c.y });
              damageEnemy(victim, 1, 'friendlyFire', enemy.x, enemy.y);
            }
          }
        }
      }
    }

    if (checkClear()) return { state, events };
  }

  if (state.phase !== 'playing') return { state, events };

  // --- 2.5 Gentle stage overtime wave (only after prolonged stalls in one room) ---
  const curStageTurn = state.stageTurn ?? 1;
  if (
    curStageTurn >= STAGE_OVERTIME_TURN &&
    (curStageTurn - STAGE_OVERTIME_TURN) % STAGE_OVERTIME_INTERVAL === 0
  ) {
    ctx.emit({ type: 'overtime', x: state.player.x, y: state.player.y, stageTurn: curStageTurn });
    damagePlayer(1, 'overtime', 2, 2);
    if (state.phase !== 'playing') return { state, events };
  }

  // --- 3. Tick tile durations & compute next telegraphs ---
  for (const t of state.tiles) {
    if (t.ice > 0) t.ice--;
    if (t.obelisk > 0) t.obelisk--;
  }

  state.turn += 1;
  state.stageTurn = curStageTurn + 1;

  for (const e of state.enemies) {
    e.stunned = false;
    e.intent = computeEnemyIntent(state, e);
  }

  return { state, events };
}

// --- Draft & Route selection ---

const EARLY_LIVELY_MODS = [
  'ICE_WAKE',
  'SHOCKWAVE_WAIT',
  'NEWTON_CRADLE',
  'CONDUCTIVE_GRID',
  'ECHO_BLOCK',
  'SPRING_FORGE',
  'PINBALL_WALL',
  'RECOIL_STEP',
  'SIDE_PLOW',
  'REDIRECT_BEAM',
];

function rollDraftOptions(state) {
  const ownedSet = new Set(state.ownedMods);
  const pool = UPGRADES.filter((u) => !ownedSet.has(u.id));
  const shuffled = rngShuffle(state, pool);
  const picked = [];

  // Early runs guarantee lively, toy-like kinetic mods right away
  if (state.ownedMods.length < 2) {
    const lively = shuffled.filter((u) => EARLY_LIVELY_MODS.includes(u.id));
    for (const u of lively) {
      if (picked.length >= 2) break;
      picked.push(u);
    }
  }

  // Guarantee at least 1 synergistic pick when available
  if (state.ownedMods.length > 0 && !picked.some((p) => getSynergyNote(p, state.ownedMods))) {
    const syn = shuffled.find((u) => !picked.some((p) => p.id === u.id) && getSynergyNote(u, state.ownedMods));
    if (syn) picked.push(syn);
  }

  for (const u of shuffled) {
    if (picked.length >= 3) break;
    if (!picked.some((p) => p.id === u.id)) picked.push(u);
  }
  return picked.slice(0, 3).map((u) => u.id);
}

function rollRouteOptions(state) {
  const shuffled = rngShuffle(state, ROUTE_DEFS);
  return shuffled.slice(0, 2).map((r) => ({ ...r }));
}

export function getDraftOptions(state) {
  if (state.phase !== 'draft') return [];
  if (!state.draftOptions.length) {
    state.draftOptions = rollDraftOptions(state);
  }
  return state.draftOptions.map((id) => {
    const mod = UPGRADE_MAP[id];
    const synergyNote = getSynergyNote(mod, state.ownedMods);
    return { ...mod, synergyNote };
  });
}

export function pickUpgrade(state, modId) {
  if (state.phase !== 'draft') return state;
  const chosenId = UPGRADE_MAP[modId] ? modId : state.draftOptions[0];
  if (chosenId && !state.ownedMods.includes(chosenId)) {
    state.ownedMods.push(chosenId);
  }
  state.draftOptions = [];
  state.phase = 'route';
  if (!state.routeOptions.length) {
    state.routeOptions = rollRouteOptions(state);
  }
  return state;
}

export function getRouteOptions(state) {
  if (state.phase !== 'route') return [];
  if (!state.routeOptions.length) {
    state.routeOptions = rollRouteOptions(state);
  }
  return state.routeOptions.map((r) => ({ ...r }));
}

export function pickRoute(state, routeId) {
  if (state.phase !== 'route') return state;
  const route = state.routeOptions.find((r) => r.id === routeId) || state.routeOptions[0] || ROUTE_DEFS[0];
  if (route.heal) {
    state.player.shields = Math.min(state.player.maxShields, state.player.shields + route.heal);
  }
  if (route.tempShield) {
    state.player.tempShields = Math.min(2, state.player.tempShields + route.tempShield);
  }
  state.routeOptions = [];
  state.phase = 'playing';
  generateStage(state, state.stage + 1, route);
  return state;
}

export function getRunSummary(state) {
  return {
    won: state.phase === 'victory',
    seed: state.seed,
    stage: state.stage,
    totalStages: state.totalStages,
    turns: state.turn,
    bestChain: state.stats.bestChain,
    extraLabel: 'FOES KO',
    extraValue: state.stats.kills,
    mods: state.ownedMods.map((id) => UPGRADE_MAP[id]).filter(Boolean),
    subtitle:
      state.phase === 'victory'
        ? `${state.stats.voidKills} void drops • ${state.stats.friendlyFireHits} friendly-fire hits`
        : `Reached Stage ${state.stage} (${state.routeLabel})`,
    stats: { ...state.stats },
  };
}
