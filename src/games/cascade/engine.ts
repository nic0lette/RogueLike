// Pure headless deterministic game engine for CASCADE (Spatial Domino-Circuit Relay Deckbuilder).
// ZERO window/document/DOM references — runs identically in Node (sim.ts) and browser.

import { fromState, hashSeed, type PRNG } from '../../core/prng';
import type { RouteOption, UpgradeOffer } from '../../core/types';
import {
  getBagCounts,
  pickCascadeRoutes,
  rollCascadeDraft,
  STARTER_TILES,
  TILE_MAP,
  UPGRADE_MAP,
  type PatternDirs,
  type RelicDef,
  type RelicId,
  type TileDef,
  type TileId,
} from './upgrades';

export const TOTAL_STAGES = 7;
export const MAX_SHIELDS = 5;
export const HAND_SIZE = 3;
export const GLOBAL_PULSE_CAP = 72;

export type ShiftDir = 'up' | 'down' | 'left' | 'right';
export type ThreatVariant = 'normal' | 'fast' | 'boss' | 'reflector' | 'linked';
export type CascadePhase = 'play' | 'draft' | 'route' | 'won' | 'lost';

export const SHIFT_DIR_VEC: Record<ShiftDir, [number, number]> = {
  up: [0, -1],
  right: [1, 0],
  down: [0, 1],
  left: [-1, 0],
};

const DIRS_ORTHO: ReadonlyArray<[number, number]> = [
  [0, -1],
  [1, 0],
  [0, 1],
  [-1, 0],
];
const DIRS_DIAG: ReadonlyArray<[number, number]> = [
  [1, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
];
const DIRS_ROW: ReadonlyArray<[number, number]> = [
  [-1, 0],
  [1, 0],
];
const DIRS_COL: ReadonlyArray<[number, number]> = [
  [0, -1],
  [0, 1],
];
const DIRS_SLASH: ReadonlyArray<[number, number]> = [
  [1, -1],
  [-1, 1],
];
const DIRS_ALL8: ReadonlyArray<[number, number]> = [...DIRS_ORTHO, ...DIRS_DIAG];

function getDirsForPattern(dirsKey: PatternDirs): ReadonlyArray<[number, number]> {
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

export interface PlacedTile {
  uid: number;
  id: TileId;
  durability: number;
  maxDurability: number;
  mirrorFlip?: boolean;
}

export interface Threat {
  id: number;
  hp: number;
  maxHp: number;
  countdown: number;
  resetCd: number;
  fast: boolean;
  isBoss: boolean;
  variant: ThreatVariant;
  linkGroup?: number;
}

export interface CascadeCell {
  col: number;
  row: number;
  kind: 'empty' | 'stone' | 'tile' | 'threat';
  amp: boolean;
  tile: PlacedTile | null;
  threat: Threat | null;
}

export type CascadeEvent =
  | {
      type: 'place';
      col: number;
      row: number;
      tileId: TileId;
      replacedTileId: TileId | null;
      isOvercharge: boolean;
      chain: number;
    }
  | {
      type: 'tileMove';
      fromCol: number;
      fromRow: number;
      toCol: number;
      toRow: number;
      tileId: TileId;
      uid: number;
      phase: 'magnet' | 'shift';
      chain: number;
    }
  | {
      type: 'pulse';
      fromCol: number;
      fromRow: number;
      toCol: number;
      toRow: number;
      dc: number;
      dr: number;
      chain: number;
      dmg: number;
      wrapped: boolean;
      amped: boolean;
      tileId: string;
      source: string;
      isEot?: boolean;
      superburst?: boolean;
    }
  | {
      type: 'relay';
      col: number;
      row: number;
      tileId: TileId;
      chain: number;
      relayCount: number;
      mirrorFlip?: boolean;
    }
  | {
      type: 'reflect';
      col: number;
      row: number;
      chain: number;
      inDc: number;
      inDr: number;
      outDc: number;
      outDr: number;
    }
  | {
      type: 'linkPulse';
      fromCol: number;
      fromRow: number;
      toCol: number;
      toRow: number;
      targetId: number;
      dmg: number;
      chain: number;
    }
  | {
      type: 'threatHit';
      col: number;
      row: number;
      threatId: number;
      dmg: number;
      remainingHp: number;
      chain: number;
      delayed: boolean;
      killed: boolean;
      source: string;
      isEot?: boolean;
    }
  | {
      type: 'threatShatter';
      col: number;
      row: number;
      threatId: number;
      chain: number;
      isEot?: boolean;
    }
  | {
      type: 'modTrigger';
      modId: string;
      label: string;
      col: number;
      row: number;
      chain: number;
    }
  | {
      type: 'tileDecay';
      col: number;
      row: number;
      tileId: TileId;
      uid: number;
      newDurability: number;
      expired: boolean;
    }
  | {
      type: 'threatTick';
      col: number;
      row: number;
      threatId: number;
      newCountdown: number;
      struck: boolean;
    }
  | {
      type: 'shieldHit';
      col: number;
      row: number;
      shieldsLeft: number;
      cozySaved?: boolean;
    }
  | {
      type: 'shieldRepair';
      shieldsLeft: number;
    }
  | {
      type: 'waveSpawn';
      wave: number;
      threats: Array<{ col: number; row: number } & Threat>;
    }
  | {
      type: 'stageClear';
      stage: number;
    }
  | {
      type: 'bagTrim';
      removedTileId: TileId;
    };

export interface CascadeStats {
  totalTurns: number;
  totalModTriggers: number;
  bestChain: number;
  threatsCleared: number;
  tilesPlaced: number;
  tilesReplaced: number;
  shieldDamageTaken: number;
  stagesCleared: number;
  relicTriggers: Record<string, number>;
}

export interface CascadeState {
  seed: string;
  rngState: number;
  stage: number;
  totalStages: number;
  isEncore: boolean;
  cozy: boolean;
  wave: number;
  totalWaves: number;
  cols: number;
  rows: number;
  phase: CascadePhase;
  shields: number;
  maxShields: number;
  turn: number;
  stageTurns: number;
  nextId: number;
  nextLinkGroup: number;
  cells: CascadeCell[];
  bag: TileId[];
  drawPile: TileId[];
  discardPile: TileId[];
  hand: TileId[];
  relics: RelicId[];
  ownedModIds: string[];
  draftOptions: UpgradeOffer[];
  routeOptions: RouteOption[];
  lastRoute: string | null;
  pendingRoute: string | null;
  shiftUsedThisStage: boolean;
  bonusActionReady: boolean;
  bonusActionUsedThisTurn: boolean;
  stats: CascadeStats;
  lastEvents: CascadeEvent[];
  lastChain: number;
}

export interface ThreatPreviewItem {
  col: number;
  row: number;
  threatId: number;
  totalDmg: number;
  remainingHp: number;
  killed: boolean;
  delayed: boolean;
  isEot?: boolean;
}

export interface PreviewSegment {
  fromCol: number;
  fromRow: number;
  toCol: number;
  toRow: number;
  dc: number;
  dr: number;
  chain: number;
  dmg: number;
  wrapped: boolean;
  amped: boolean;
  source: string;
  isEot?: boolean;
  superburst?: boolean;
}

export interface RelayPreviewNode {
  col: number;
  row: number;
  tileId: TileId;
  chain: number;
  relayCount: number;
  mirrorFlip?: boolean;
}

export interface LinkPreviewEdge {
  fromCol: number;
  fromRow: number;
  toCol: number;
  toRow: number;
  dmg: number;
  chain: number;
}

export interface ReflectPreviewNode {
  col: number;
  row: number;
  chain: number;
  outDc: number;
  outDr: number;
}

export interface ModTriggerSummary {
  modId: string;
  label: string;
  col: number;
  row: number;
  chain: number;
}

export interface PlacementPreview {
  valid: boolean;
  reason?: string;
  col: number;
  row: number;
  tileId?: TileId;
  replacedTileId?: TileId | null;
  isOvercharge?: boolean;
  segments: PreviewSegment[];
  relayNodes: RelayPreviewNode[];
  reflectNodes: ReflectPreviewNode[];
  linkEdges: LinkPreviewEdge[];
  moves: Array<{ fromCol: number; fromRow: number; toCol: number; toRow: number; tileId: TileId }>;
  chainCount: number;
  threatPreview: ThreatPreviewItem[];
  totalDamage: number;
  totalKills: number;
  modTriggers: ModTriggerSummary[];
  triggersBonus?: boolean;
  events?: CascadeEvent[];
}

export interface ShiftPreview {
  valid: boolean;
  reason?: string;
  dir: ShiftDir;
  moves: Array<{ fromCol: number; fromRow: number; toCol: number; toRow: number; tileId: TileId }>;
  segments: PreviewSegment[];
  relayNodes: RelayPreviewNode[];
  reflectNodes: ReflectPreviewNode[];
  linkEdges: LinkPreviewEdge[];
  threatPreview: ThreatPreviewItem[];
  chainCount: number;
  totalDamage: number;
  totalKills: number;
  modTriggers: ModTriggerSummary[];
}

export interface ValidMove {
  handIndex: number;
  col: number;
  row: number;
  isReplace: boolean;
}

export interface BestMoveResult {
  move: ValidMove;
  preview: PlacementPreview;
  score: number;
}

export interface ActionResult {
  ok: boolean;
  reason?: string;
  state: CascadeState;
  snapshotBefore: CascadeState;
  events: CascadeEvent[];
  chain: number;
  totalDamage: number;
  totalKills: number;
  modTriggers: ModTriggerSummary[];
  bonusAction?: boolean;
  dir?: ShiftDir;
}

interface PulseJob {
  fromCol: number;
  fromRow: number;
  dc: number;
  dr: number;
  range: number;
  pierce: boolean;
  chain: number;
  flatBonus: number;
  fixedDmg: number | null;
  amped: boolean;
  sourceTileId: string;
  source: string;
  isEot?: boolean;
  superburst?: boolean;
}

interface ThreatSpec {
  hp: number;
  cd: number;
  resetCd: number;
  variant?: ThreatVariant;
  linkPair?: boolean;
}

interface StageConfig {
  cols: number;
  rows: number;
  stones: number;
  amps: number;
  waves: ThreatSpec[][];
}

// Deterministic Mulberry32 step operating directly on state.rngState
function nextFloat(state: CascadeState): number {
  const s = (state.rngState + 0x6d2b79f5) >>> 0;
  state.rngState = s;
  let t = Math.imul(s ^ (s >>> 15), 1 | s);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function randInt(state: CascadeState, min: number, max: number): number {
  if (min >= max) return min;
  return min + Math.floor(nextFloat(state) * (max - min + 1));
}

function shuffleArray<T>(state: CascadeState, arr: readonly T[]): T[] {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(nextFloat(state) * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

function stateRng(state: CascadeState): PRNG {
  return fromState(state.rngState, state.seed);
}

function syncRng(state: CascadeState, rng: PRNG): void {
  state.rngState = rng.getState();
}

export function inBounds(state: CascadeState, col: number, row: number): boolean {
  return col >= 0 && row >= 0 && col < state.cols && row < state.rows;
}

export function getCell(state: CascadeState, col: number, row: number): CascadeCell | null {
  if (!inBounds(state, col, row)) return null;
  return state.cells[row * state.cols + col];
}

function isCorner(state: CascadeState, col: number, row: number): boolean {
  return (col === 0 || col === state.cols - 1) && (row === 0 || row === state.rows - 1);
}

export function hasRelic(state: CascadeState, relicId: RelicId): boolean {
  return state.relics.includes(relicId);
}

export function cloneState(state: CascadeState): CascadeState {
  return {
    ...state,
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
    routeOptions: state.routeOptions.map((r) => ({ ...r })),
    stats: {
      ...state.stats,
      relicTriggers: { ...state.stats.relicTriggers },
    },
    lastEvents: [],
  };
}

function chainBaseDamage(chain: number): number {
  if (chain <= 1) return 1;
  if (chain <= 3) return 2;
  if (chain <= 5) return 3;
  return 4;
}

function getStageConfig(stage: number): StageConfig {
  switch (stage) {
    case 1:
      return {
        cols: 4,
        rows: 4,
        stones: 1,
        amps: 2,
        waves: [
          [
            { hp: 2, cd: 5, resetCd: 6, variant: 'normal' },
            { hp: 2, cd: 6, resetCd: 6, variant: 'normal' },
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
            { hp: 2, cd: 5, resetCd: 6, variant: 'normal' },
            { hp: 3, cd: 6, resetCd: 6, variant: 'normal' },
            { hp: 3, cd: 7, resetCd: 6, variant: 'normal' },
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
            { hp: 4, cd: 4, resetCd: 5, variant: 'normal' },
            { hp: 5, cd: 5, resetCd: 5, variant: 'normal' },
          ],
          [
            { hp: 4, cd: 4, resetCd: 5, variant: 'fast' },
            { hp: 5, cd: 6, resetCd: 5, variant: 'normal' },
          ],
        ],
      };
    case 4:
      // Expands to 4×5 + introduces Reflector Seal!
      return {
        cols: 4,
        rows: 5,
        stones: 3,
        amps: 2,
        waves: [
          [
            { hp: 6, cd: 3, resetCd: 3, variant: 'reflector' },
            { hp: 7, cd: 4, resetCd: 3, variant: 'normal' },
            { hp: 6, cd: 4, resetCd: 3, variant: 'normal' },
          ],
          [
            { hp: 5, cd: 3, resetCd: 3, variant: 'fast' },
            { hp: 6, cd: 4, resetCd: 3, variant: 'normal' },
          ],
        ],
      };
    case 5:
      // Introduces Linked Seal pair!
      return {
        cols: 4,
        rows: 5,
        stones: 3,
        amps: 2,
        waves: [
          [
            { hp: 7, cd: 3, resetCd: 3, variant: 'linked', linkPair: true },
            { hp: 7, cd: 4, resetCd: 3, variant: 'linked', linkPair: true },
            { hp: 6, cd: 2, resetCd: 2, variant: 'fast' },
          ],
          [
            { hp: 8, cd: 3, resetCd: 3, variant: 'reflector' },
            { hp: 9, cd: 4, resetCd: 3, variant: 'normal' },
            { hp: 6, cd: 3, resetCd: 2, variant: 'fast' },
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
            { hp: 8, cd: 3, resetCd: 3, variant: 'reflector' },
            { hp: 8, cd: 3, resetCd: 3, variant: 'linked', linkPair: true },
            { hp: 8, cd: 4, resetCd: 3, variant: 'linked', linkPair: true },
          ],
          [
            { hp: 9, cd: 3, resetCd: 2, variant: 'reflector' },
            { hp: 9, cd: 3, resetCd: 3, variant: 'normal' },
            { hp: 7, cd: 2, resetCd: 2, variant: 'fast' },
          ],
        ],
      };
    case 7:
      return {
        cols: 4,
        rows: 5,
        stones: 2,
        amps: 3,
        waves: [
          [
            { hp: 22, cd: 3, resetCd: 3, variant: 'boss' },
            { hp: 7, cd: 2, resetCd: 2, variant: 'reflector' },
            { hp: 7, cd: 3, resetCd: 3, variant: 'normal' },
          ],
          [
            { hp: 26, cd: 3, resetCd: 2, variant: 'boss' },
            { hp: 9, cd: 3, resetCd: 3, variant: 'linked', linkPair: true },
            { hp: 9, cd: 3, resetCd: 3, variant: 'linked', linkPair: true },
          ],
        ],
      };
    default: {
      // Encore scaling (stage 8+)
      const tier = Math.max(1, stage - TOTAL_STAGES);
      const hpBoost = tier * 2;
      const bossRound = tier % 2 === 0;
      const waves: ThreatSpec[][] = [
        [
          { hp: 6 + hpBoost, cd: 4, resetCd: 4, variant: 'reflector' },
          { hp: 6 + hpBoost, cd: 4, resetCd: 4, variant: 'linked', linkPair: true },
          { hp: 6 + hpBoost, cd: 5, resetCd: 4, variant: 'linked', linkPair: true },
        ],
        bossRound
          ? [
              { hp: 22 + hpBoost * 2, cd: 4, resetCd: 3, variant: 'boss' },
              { hp: 6 + hpBoost, cd: 3, resetCd: 3, variant: 'reflector' },
              { hp: 6 + hpBoost, cd: 4, resetCd: 4, variant: 'fast' },
            ]
          : [
              { hp: 7 + hpBoost, cd: 4, resetCd: 4, variant: 'reflector' },
              { hp: 6 + hpBoost, cd: 3, resetCd: 3, variant: 'fast' },
              { hp: 8 + hpBoost, cd: 5, resetCd: 4, variant: 'normal' },
            ],
      ];
      return {
        cols: 4,
        rows: 5,
        stones: 2 + (tier % 2),
        amps: 3,
        waves,
      };
    }
  }
}

function makeStarterBag(): TileId[] {
  const bag: TileId[] = [];
  for (const tile of STARTER_TILES) {
    bag.push(tile.id, tile.id);
  }
  return bag;
}

function drawFromBag(state: CascadeState, count: number): void {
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

function resetDeckForStage(state: CascadeState): void {
  state.drawPile = shuffleArray(state, state.bag);
  state.discardPile = [];
  state.hand = [];
  drawFromBag(state, HAND_SIZE);
}

function recordModTrigger(
  state: CascadeState,
  events: CascadeEvent[],
  modId: string,
  label: string,
  col: number,
  row: number,
  chain: number,
  trackStats = true
): void {
  events.push({ type: 'modTrigger', modId, label, col, row, chain });
  if (trackStats) {
    state.stats.totalModTriggers += 1;
    state.stats.relicTriggers[modId] = (state.stats.relicTriggers[modId] || 0) + 1;
  }
}

function spawnStarterSpark(state: CascadeState, events: CascadeEvent[]): void {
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

function spawnWaveThreats(
  state: CascadeState,
  waveSpecs: ThreatSpec[],
  events: CascadeEvent[],
  isInitial = false
): void {
  const spawned: Array<{ col: number; row: number } & Threat> = [];
  const pendingPairSpecs = waveSpecs.filter((s) => s.linkPair);
  const currentLinkGroup = pendingPairSpecs.length >= 2 ? state.nextLinkGroup++ : undefined;
  let pairCount = 0;

  for (const spec of waveSpecs) {
    let candidates = state.cells.filter((c) => c.kind === 'empty' && !c.amp);
    if (!candidates.length) {
      candidates = state.cells.filter((c) => c.kind === 'empty');
    }
    if (!candidates.length) {
      candidates = state.cells
        .filter((c) => c.kind === 'tile')
        .sort((a, b) => (a.tile?.durability || 0) - (b.tile?.durability || 0));
    }
    if (!candidates.length) continue;

    const variant: ThreatVariant = spec.variant ?? 'normal';
    const isBoss = variant === 'boss';
    let cell: CascadeCell;

    if (isBoss && isInitial) {
      const centerPref = candidates.filter(
        (c) => (c.col === 1 || c.col === 2) && (c.row === 0 || c.row === 1)
      );
      cell = centerPref.length
        ? centerPref[randInt(state, 0, centerPref.length - 1)]
        : candidates[randInt(state, 0, candidates.length - 1)];
    } else if (isBoss) {
      const centerPref = candidates.filter((c) => c.col === 1 || c.col === 2);
      cell = centerPref.length
        ? centerPref[randInt(state, 0, centerPref.length - 1)]
        : candidates[randInt(state, 0, candidates.length - 1)];
    } else {
      cell = candidates[randInt(state, 0, candidates.length - 1)];
    }

    const cozyBonus = state.cozy ? 1 : 0;
    const assignedLinkGroup =
      spec.linkPair && currentLinkGroup !== undefined ? currentLinkGroup : undefined;
    if (assignedLinkGroup !== undefined) pairCount += 1;

    cell.kind = 'threat';
    cell.tile = null;
    cell.threat = {
      id: state.nextId++,
      hp: spec.hp,
      maxHp: spec.hp,
      countdown: spec.cd + cozyBonus,
      resetCd: (spec.resetCd || 3) + cozyBonus,
      fast: variant === 'fast',
      isBoss,
      variant: assignedLinkGroup !== undefined ? 'linked' : variant,
      linkGroup: assignedLinkGroup,
    };
    spawned.push({ col: cell.col, row: cell.row, ...cell.threat });
  }

  // If an odd single linkPair somehow spawned alone, downgrade to normal
  if (pairCount === 1 && currentLinkGroup !== undefined) {
    for (const c of state.cells) {
      if (c.threat && c.threat.linkGroup === currentLinkGroup) {
        c.threat.variant = 'normal';
        delete c.threat.linkGroup;
      }
    }
  }

  if (spawned.length) {
    events.push({ type: 'waveSpawn', wave: state.wave, threats: spawned });
  }
}

function applyRouteTerrain(state: CascadeState, routeId: string | null, events: CascadeEvent[]): void {
  if (!routeId) return;
  if (routeId === 'amp_cross') {
    const empties = shuffleArray(
      state,
      state.cells.filter((c) => c.kind === 'empty' && !c.amp)
    );
    // Prefer orthogonal-aligned cells to encourage cross combos
    const crossPref = empties.filter(
      (c) => c.col === 1 || c.col === 2 || c.row === Math.floor(state.rows / 2)
    );
    const pool = crossPref.length >= 2 ? crossPref : empties;
    for (let i = 0; i < Math.min(2, pool.length); i++) {
      pool[i].amp = true;
    }
    if (state.shields < state.maxShields) {
      state.shields += 1;
      events.push({ type: 'shieldRepair', shieldsLeft: state.shields });
    }
  } else if (routeId === 'twin_corners') {
    const corners: Array<[number, number]> = [
      [0, 0],
      [state.cols - 1, state.rows - 1],
      [state.cols - 1, 0],
      [0, state.rows - 1],
    ];
    let placed = 0;
    const ids: TileId[] = ['MIRROR', 'PRISM'];
    for (const [cc, rr] of corners) {
      if (placed >= 2) break;
      const cell = getCell(state, cc, rr);
      if (!cell || cell.kind !== 'empty') continue;
      const tid = ids[placed];
      const def = TILE_MAP[tid];
      cell.kind = 'tile';
      cell.tile = {
        uid: state.nextId++,
        id: tid,
        durability: def.durability,
        maxDurability: def.durability,
      };
      placed += 1;
    }
  } else if (routeId === 'relay_corridor') {
    // Clear any stones in middle columns
    for (const c of state.cells) {
      if (c.kind === 'stone' && (c.col === 1 || c.col === 2)) {
        c.kind = 'empty';
      }
    }
    const midCandidates = state.cells.filter(
      (c) => c.kind === 'empty' && (c.col === 1 || c.col === 2)
    );
    if (midCandidates.length) {
      const pick = midCandidates[Math.floor(midCandidates.length / 2)];
      const def = TILE_MAP.CONDUIT;
      pick.kind = 'tile';
      pick.tile = {
        uid: state.nextId++,
        id: 'CONDUIT',
        durability: def.durability,
        maxDurability: def.durability,
      };
    }
  } else if (routeId === 'trim_tune') {
    const starterSet = new Set<TileId>(STARTER_TILES.map((t) => t.id));
    if (state.bag.length > 4) {
      const counts = getBagCounts(state.bag);
      let removeId: TileId | null = null;
      let highest = 0;
      for (const id of starterSet) {
        if ((counts[id] || 0) > highest) {
          highest = counts[id];
          removeId = id;
        }
      }
      if (removeId) {
        const idx = state.bag.indexOf(removeId);
        if (idx >= 0) {
          state.bag.splice(idx, 1);
          events.push({ type: 'bagTrim', removedTileId: removeId });
        }
      }
    }
    if (state.shields < state.maxShields) {
      state.shields += 1;
      events.push({ type: 'shieldRepair', shieldsLeft: state.shields });
    }
  }
}

function setupStage(state: CascadeState, stage: number, routeId: string | null = null): void {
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
  state.routeOptions = [];
  state.pendingRoute = null;

  const cells: CascadeCell[] = [];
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

  // Apply bag trim before resetting deck for stage!
  const events: CascadeEvent[] = [];
  if (routeId === 'trim_tune') {
    applyRouteTerrain(state, 'trim_tune', events);
  }

  // Place Stone blockers (avoid corners and adjacent walls)
  const stoneCap = routeId === 'relay_corridor' ? Math.max(1, cfg.stones - 1) : cfg.stones;
  const stoneCandidates = cells.filter((c) => {
    if (isCorner(state, c.col, c.row)) return false;
    if (routeId === 'relay_corridor' && (c.col === 1 || c.col === 2)) return false;
    return true;
  });
  const shuffledStones = shuffleArray(state, stoneCandidates);
  let placedStones = 0;
  for (const cell of shuffledStones) {
    if (placedStones >= stoneCap) break;
    const adjStone = DIRS_ORTHO.some(([dc, dr]) => {
      const n = getCell(state, cell.col + dc, cell.row + dr);
      return n !== null && n.kind === 'stone';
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
  spawnWaveThreats(state, cfg.waves[0], events, true);

  // Route bonuses (terrain / free tiles)
  if (routeId && routeId !== 'trim_tune') {
    applyRouteTerrain(state, routeId, events);
  }

  // Starter Spark free Conduit
  spawnStarterSpark(state, events);

  // Fresh shuffled hand
  resetDeckForStage(state);
  state.lastEvents = events;
}

export function createRun(seed = 'LAB001', cozy = false): CascadeState {
  const seedStr = String(seed ?? 'LAB001').trim().toUpperCase() || 'LAB001';
  const state: CascadeState = {
    seed: seedStr,
    rngState: hashSeed(seedStr),
    stage: 1,
    totalStages: TOTAL_STAGES,
    isEncore: false,
    cozy: Boolean(cozy),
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
    nextLinkGroup: 1,
    cells: [],
    bag: makeStarterBag(),
    drawPile: [],
    discardPile: [],
    hand: [],
    relics: [],
    ownedModIds: [],
    draftOptions: [],
    routeOptions: [],
    lastRoute: null,
    pendingRoute: null,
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

export function livingThreats(state: CascadeState): CascadeCell[] {
  return state.cells.filter((c) => c.kind === 'threat' && c.threat !== null && c.threat.hp > 0);
}

export function getValidPlacements(state: CascadeState): ValidMove[] {
  if (state.phase !== 'play') return [];
  const moves: ValidMove[] = [];
  for (let h = 0; h < state.hand.length; h++) {
    for (const cell of state.cells) {
      if (cell.kind === 'empty' || cell.kind === 'tile') {
        moves.push({ handIndex: h, col: cell.col, row: cell.row, isReplace: cell.kind === 'tile' });
      }
    }
  }
  return moves;
}

/** Shared helper for SPLITTER and DECAY_BURST expiration/replacement blasts.
 *  Audit fix: When BOTH SPLITTER and DECAY_BURST trigger together, fire an 8-way 3-dmg Superburst! */
function pushExpireBurst(
  state: CascadeState,
  cell: CascadeCell,
  tileId: TileId,
  events: CascadeEvent[],
  modTriggers: ModTriggerSummary[],
  queue: PulseJob[],
  labelPrefix: string,
  trackStats: boolean
): void {
  const isSplitter = tileId === 'SPLITTER';
  const hasDecay = hasRelic(state, 'DECAY_BURST');
  if (!isSplitter && !hasDecay) return;

  if (isSplitter && hasDecay) {
    // Stacking fix: 8-way 3-dmg Superburst!
    recordModTrigger(state, events, 'SPLITTER', 'SUPER!', cell.col, cell.row, 2, trackStats);
    modTriggers.push({ modId: 'SPLITTER', label: 'SUPER!', col: cell.col, row: cell.row, chain: 2 });
    recordModTrigger(state, events, 'DECAY_BURST', '8×3 BURST!', cell.col, cell.row, 2, trackStats);
    modTriggers.push({ modId: 'DECAY_BURST', label: '8×3 BURST!', col: cell.col, row: cell.row, chain: 2 });
    for (const [dc, dr] of DIRS_ALL8) {
      queue.push({
        fromCol: cell.col,
        fromRow: cell.row,
        dc,
        dr,
        range: 1,
        pierce: false,
        chain: 2,
        flatBonus: 0,
        fixedDmg: 3,
        amped: cell.amp,
        sourceTileId: 'SPLITTER',
        source: 'superburst',
        superburst: true,
      });
    }
    return;
  }

  const burstMod = isSplitter ? 'SPLITTER' : 'DECAY_BURST';
  recordModTrigger(state, events, burstMod, labelPrefix, cell.col, cell.row, 1, trackStats);
  modTriggers.push({ modId: burstMod, label: labelPrefix, col: cell.col, row: cell.row, chain: 1 });
  for (const [dc, dr] of DIRS_ORTHO) {
    queue.push({
      fromCol: cell.col,
      fromRow: cell.row,
      dc,
      dr,
      range: 1,
      pierce: false,
      chain: 2,
      flatBonus: 0,
      fixedDmg: 2,
      amped: cell.amp,
      sourceTileId: burstMod,
      source: 'shatter',
    });
  }
}

interface PulseRunResult {
  pulseCount: number;
  maxChain: number;
  totalDamage: number;
  totalKills: number;
  threatDmgAccum: Map<number, ThreatPreviewItem>;
  modTriggers: ModTriggerSummary[];
}

function runPulseQueue(
  state: CascadeState,
  initialJobs: PulseJob[],
  events: CascadeEvent[],
  opts: {
    trackStats?: boolean;
    relayCounts?: Map<string, number>;
    reflectCounts?: Map<number, number>;
    stunnedThreats?: Set<number>;
    modTriggers?: ModTriggerSummary[];
    threatDmgAccum?: Map<number, ThreatPreviewItem>;
    isEotDefault?: boolean;
  } = {}
): PulseRunResult {
  const {
    trackStats = false,
    relayCounts = new Map<string, number>(),
    reflectCounts = new Map<number, number>(),
    stunnedThreats = new Set<number>(),
    modTriggers = [],
    threatDmgAccum = new Map<number, ThreatPreviewItem>(),
    isEotDefault = false,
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
  const resonanceTriggeredAt = new Set<number>();

  function trackMod(modId: string, label: string, col: number, row: number, chain: number): void {
    recordModTrigger(state, events, modId, label, col, row, chain, trackStats);
    modTriggers.push({ modId, label, col, row, chain });
  }

  function applyThreatDamage(
    cell: CascadeCell,
    dmg: number,
    chain: number,
    sourceTileId: string,
    sourceKind: string,
    isEot: boolean,
    hitDc = 0,
    hitDr = 0,
    hitAmped = false
  ): boolean {
    if (!cell || cell.kind !== 'threat' || !cell.threat || cell.threat.hp <= 0) return false;
    const t = cell.threat;
    const actualDmg = Math.max(1, dmg);
    const originCol = cell.col;
    const originRow = cell.row;
    const originId = t.id;
    const originVariant = t.variant;
    const originLinkGroup = t.linkGroup;
    const originAmp = cell.amp;

    t.hp -= actualDmg;
    totalDamage += actualDmg;

    let delayed = false;
    if (sourceTileId === 'FREEZE_RING' && t.hp > 0 && t.countdown < 6) {
      t.countdown = Math.min(6, t.countdown + 1);
      delayed = true;
      trackMod('FREEZE_RING', '+1 CD', originCol, originRow, chain);
    }
    if (hasStunChain && chain >= 3 && t.hp > 0 && !stunnedThreats.has(originId)) {
      stunnedThreats.add(originId);
      t.countdown = Math.min(7, t.countdown + 1);
      delayed = true;
      trackMod('STUN_CHAIN', 'STUN +1', originCol, originRow, chain);
    }

    const killed = t.hp <= 0;
    const prev = threatDmgAccum.get(originId) || {
      col: originCol,
      row: originRow,
      threatId: originId,
      totalDmg: 0,
      remainingHp: Math.max(0, t.hp),
      killed: false,
      delayed: false,
      isEot,
    };
    prev.totalDmg += actualDmg;
    prev.remainingHp = Math.max(0, t.hp);
    prev.killed = killed;
    prev.delayed = prev.delayed || delayed;
    if (isEot && !prev.killed) prev.isEot = true;
    threatDmgAccum.set(originId, prev);

    events.push({
      type: 'threatHit',
      col: originCol,
      row: originRow,
      threatId: originId,
      dmg: actualDmg,
      remainingHp: Math.max(0, t.hp),
      chain,
      delayed,
      killed,
      source: sourceKind,
      isEot: isEot || undefined,
    });

    if (killed) {
      totalKills += 1;
      cell.kind = 'empty';
      cell.threat = null;
      if (trackStats) state.stats.threatsCleared += 1;
      events.push({
        type: 'threatShatter',
        col: originCol,
        row: originRow,
        threatId: originId,
        chain,
        isEot: isEot || undefined,
      });

      if (hasDominoShatter && pulseCount < GLOBAL_PULSE_CAP) {
        const blastDmg = Math.max(2, chain);
        trackMod('DOMINO_SHATTER', 'SHATTER!', originCol, originRow, chain);
        for (const [dc, dr] of DIRS_ORTHO) {
          queue.push({
            fromCol: originCol,
            fromRow: originRow,
            dc,
            dr,
            range: 1,
            pierce: false,
            chain: Math.max(2, chain),
            flatBonus: 0,
            fixedDmg: blastDmg,
            amped: originAmp,
            sourceTileId: 'DOMINO_SHATTER',
            source: 'domino',
            isEot,
          });
        }
      }
    }

    // New Seal Variant 1: Linked Seal — damaging one deals 1 bonus resonance dmg to its partner!
    if (originVariant === 'linked' && originLinkGroup !== undefined && sourceKind !== 'link') {
      const partner = state.cells.find(
        (c) =>
          c.kind === 'threat' &&
          c.threat !== null &&
          c.threat.hp > 0 &&
          c.threat.id !== originId &&
          c.threat.linkGroup === originLinkGroup
      );
      if (partner && partner.threat) {
        events.push({
          type: 'linkPulse',
          fromCol: originCol,
          fromRow: originRow,
          toCol: partner.col,
          toRow: partner.row,
          targetId: partner.threat.id,
          dmg: 1,
          chain,
        });
        applyThreatDamage(partner, 1, chain, 'LINKED_SEAL', 'link', isEot);
      }
    }

    // New Seal Variant 2: Reflector Seal — bounces hitting directional pulses 90° clockwise!
    if (
      originVariant === 'reflector' &&
      (hitDc !== 0 || hitDr !== 0) &&
      sourceKind !== 'resonance' &&
      sourceKind !== 'link' &&
      sourceKind !== 'echo' &&
      pulseCount < GLOBAL_PULSE_CAP
    ) {
      const bounces = reflectCounts.get(originId) || 0;
      if (bounces < 2) {
        reflectCounts.set(originId, bounces + 1);
        // 90° clockwise in screen coords (+x right, +y down): (dc, dr) -> (-dr, dc)
        const outDc = -hitDr;
        const outDr = hitDc;
        const nextChain = chain + 1;
        if (nextChain > maxChain) maxChain = nextChain;
        events.push({
          type: 'reflect',
          col: originCol,
          row: originRow,
          chain: nextChain,
          inDc: hitDc,
          inDr: hitDr,
          outDc,
          outDr,
        });
        queue.push({
          fromCol: originCol,
          fromRow: originRow,
          dc: outDc,
          dr: outDr,
          range: 99,
          pierce: false,
          chain: nextChain,
          flatBonus: 0,
          fixedDmg: null,
          amped: hitAmped || originAmp,
          sourceTileId: 'REFLECTOR_SEAL',
          source: 'reflect',
          isEot,
        });
      }
    }

    return killed;
  }

  function emitResonanceCheck(chain: number, isEot: boolean): void {
    if (!hasResonance || chain < 3 || chain % 3 !== 0) return;
    if (resonanceTriggeredAt.has(chain)) return;
    const targets = livingThreats(state);
    if (!targets.length) return;
    resonanceTriggeredAt.add(chain);
    trackMod('RESONANCE_RING', `RES ×${chain}`, targets[0].col, targets[0].row, chain);
    for (const tc of targets) {
      applyThreatDamage(tc, 1, chain, 'RESONANCE_RING', 'resonance', isEot);
    }
  }

  while (queue.length > 0 && pulseCount < GLOBAL_PULSE_CAP) {
    const job = queue.shift()!;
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
      isEot = isEotDefault,
      superburst = false,
    } = job;

    if (chain > maxChain) maxChain = chain;
    emitResonanceCheck(chain, Boolean(isEot));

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
        isEot: isEot || undefined,
        superburst: superburst || undefined,
      });

      prevC = nc;
      prevR = nr;
      c = nc;
      r = nr;

      if (target.kind === 'stone') {
        if (hasGap && range === 1 && !gapLeaped) {
          gapLeaped = true;
          stepsDone -= 1;
          trackMod('CONDUCTOR_GAP', 'LEAP', nc, nr, chain);
          continue;
        }
        break;
      }

      if (target.kind === 'empty') {
        if (hasGap && range === 1 && !gapLeaped) {
          gapLeaped = true;
          stepsDone -= 1;
          trackMod('CONDUCTOR_GAP', 'LEAP', nc, nr, chain);
          continue;
        }
        continue;
      }

      if (target.kind === 'threat') {
        applyThreatDamage(target, dmg, chain, sourceTileId, source, Boolean(isEot), dc, dr, curAmped);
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
          const tileFlat = hitDef.flatDmgBonus ?? 0;

          if (hitTile.id === 'MIRROR') {
            let rdc = -dr;
            let rdr = -dc;
            let flipped = false;
            const probe = getCell(state, nc + rdc, nr + rdr);
            if ((!probe || probe.kind === 'stone') && !hasWrap) {
              rdc = dr;
              rdr = dc;
              flipped = true;
              hitTile.mirrorFlip = true;
            } else {
              hitTile.mirrorFlip = false;
            }
            events.push({
              type: 'relay',
              col: nc,
              row: nr,
              tileId: hitTile.id,
              chain: nextChain,
              relayCount: prevRelays + 1,
              mirrorFlip: flipped || undefined,
            });
            trackMod('MIRROR', flipped ? 'FLIP ↘' : 'BOUNCE', nc, nr, nextChain);
            queue.push({
              fromCol: nc,
              fromRow: nr,
              dc: rdc,
              dr: rdr,
              range: 99,
              pierce: false,
              chain: nextChain,
              flatBonus: curFlat + relayFlat,
              fixedDmg: null,
              amped: curAmped || target.amp,
              sourceTileId: 'MIRROR',
              source: 'mirror',
              isEot,
            });
          } else if (hitTile.id === 'PRISM') {
            events.push({
              type: 'relay',
              col: nc,
              row: nr,
              tileId: hitTile.id,
              chain: nextChain,
              relayCount: prevRelays + 1,
            });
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
                fixedDmg: null,
                amped: curAmped || target.amp,
                sourceTileId: 'PRISM',
                source: 'relay',
                isEot,
              });
            }
          } else {
            events.push({
              type: 'relay',
              col: nc,
              row: nr,
              tileId: hitTile.id,
              chain: nextChain,
              relayCount: prevRelays + 1,
            });
            const outDirs = getDirsForPattern(hitDef.dirs);
            if (hitTile.id === 'CONDUIT') {
              trackMod('CONDUIT', '+1 RELAY', nc, nr, nextChain);
            } else if (hitTile.id === 'NOVA_RING') {
              trackMod('NOVA_RING', '+1 DMG', nc, nr, nextChain);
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
                flatBonus: curFlat + relayFlat + tileFlat,
                fixedDmg: null,
                amped: curAmped || target.amp,
                sourceTileId: hitTile.id,
                source: 'relay',
                isEot,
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
              fixedDmg: null,
              amped: curAmped || target.amp,
              sourceTileId: 'CORNER_ECHO',
              source: 'corner',
              isEot,
            });
          }
        }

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

function applyMagnetPull(
  state: CascadeState,
  col: number,
  row: number,
  events: CascadeEvent[],
  modTriggers: ModTriggerSummary[],
  trackStats: boolean
): Array<{ fromCol: number; fromRow: number; toCol: number; toRow: number; tileId: TileId }> {
  const moves: Array<{ fromCol: number; fromRow: number; toCol: number; toRow: number; tileId: TileId }> = [];
  for (const [dc, dr] of DIRS_ORTHO) {
    let dist = 1;
    while (inBounds(state, col + dc * dist, row + dr * dist)) {
      const scan = getCell(state, col + dc * dist, row + dr * dist);
      if (!scan || scan.kind === 'stone' || scan.kind === 'threat') break;
      if (scan.kind === 'tile' && scan.tile) {
        if (dist > 1) {
          const destCol = col + dc * (dist - 1);
          const destRow = row + dr * (dist - 1);
          const dest = getCell(state, destCol, destRow);
          if (dest && dest.kind === 'empty') {
            const tile = scan.tile;
            dest.kind = 'tile';
            dest.tile = tile;
            scan.kind = 'empty';
            scan.tile = null;
            moves.push({
              fromCol: scan.col,
              fromRow: scan.row,
              toCol: destCol,
              toRow: destRow,
              tileId: tile.id,
            });
            events.push({
              type: 'tileMove',
              fromCol: scan.col,
              fromRow: scan.row,
              toCol: destCol,
              toRow: destRow,
              tileId: tile.id,
              uid: tile.uid,
              phase: 'magnet',
              chain: 1,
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

function applyBloomPair(
  state: CascadeState,
  col: number,
  row: number,
  events: CascadeEvent[],
  modTriggers: ModTriggerSummary[],
  trackStats: boolean
): void {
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

function resolvePlacementCore(
  state: CascadeState,
  handIndex: number,
  col: number,
  row: number,
  trackStats: boolean
): {
  ok: boolean;
  reason?: string;
  col: number;
  row: number;
  tileId?: TileId;
  replacedTileId?: TileId | null;
  isOvercharge?: boolean;
  events: CascadeEvent[];
  moves: Array<{ fromCol: number; fromRow: number; toCol: number; toRow: number; tileId: TileId }>;
  chainCount: number;
  totalDamage: number;
  totalKills: number;
  threatDmgAccum: Map<number, ThreatPreviewItem>;
  modTriggers: ModTriggerSummary[];
  earnedBonus: boolean;
} {
  const emptyFail = (reason: string) => ({
    ok: false,
    reason,
    col,
    row,
    events: [] as CascadeEvent[],
    moves: [],
    chainCount: 0,
    totalDamage: 0,
    totalKills: 0,
    threatDmgAccum: new Map<number, ThreatPreviewItem>(),
    modTriggers: [] as ModTriggerSummary[],
    earnedBonus: false,
  });

  if (state.phase !== 'play') return emptyFail('not-playing');
  if (handIndex < 0 || handIndex >= state.hand.length) return emptyFail('bad-hand-index');
  const cell = getCell(state, col, row);
  if (!cell) return emptyFail('out-of-bounds');
  if (cell.kind === 'stone' || cell.kind === 'threat') return emptyFail('blocked');

  const tileId = state.hand[handIndex];
  const tileDef = TILE_MAP[tileId];
  if (!tileDef) return emptyFail('unknown-tile');

  const events: CascadeEvent[] = [];
  const modTriggers: ModTriggerSummary[] = [];
  const relayCounts = new Map<string, number>();
  const reflectCounts = new Map<number, number>();
  const stunnedThreats = new Set<number>();
  const threatDmgAccum = new Map<number, ThreatPreviewItem>();
  const oldTile = cell.kind === 'tile' && cell.tile ? { ...cell.tile } : null;
  const isOvercharge = Boolean(oldTile);

  events.push({
    type: 'place',
    col,
    row,
    tileId,
    replacedTileId: oldTile ? oldTile.id : null,
    isOvercharge,
    chain: 1,
  });

  const initialJobs: PulseJob[] = [];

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
          flatBonus: oldDef.flatDmgBonus ?? 0,
          fixedDmg: null,
          amped: cell.amp,
          sourceTileId: oldTile.id,
          source: 'overclock',
        });
      }
    }
  }

  // Replacing SPLITTER and/or having DECAY_BURST triggers shatter burst (stacks into 8-way 3-dmg Superburst!)
  if (oldTile) {
    pushExpireBurst(state, cell, oldTile.id, events, modTriggers, initialJobs, 'SHATTER', trackStats);
  }

  // Place the new tile
  cell.kind = 'tile';
  cell.tile = {
    uid: state.nextId++,
    id: tileId,
    durability: tileDef.durability,
    maxDurability: tileDef.durability,
  };

  // Mark tile played
  state.hand.splice(handIndex, 1);
  state.discardPile.push(tileId);
  if (trackStats) {
    state.stats.tilesPlaced += 1;
    if (oldTile) state.stats.tilesReplaced += 1;
  }

  // Magnet pulls friendly tiles before firing
  let moves: Array<{ fromCol: number; fromRow: number; toCol: number; toRow: number; tileId: TileId }> = [];
  if (tileId === 'MAGNET') {
    moves = applyMagnetPull(state, col, row, events, modTriggers, trackStats);
  }

  // Bloom Pair bonus durability
  applyBloomPair(state, col, row, events, modTriggers, trackStats);

  // Queue placed tile's pattern
  const startChain = oldTile && hasRelic(state, 'OVERCLOCK_PUSH') ? 2 : 1;
  const tileFlat = tileDef.flatDmgBonus ?? 0;
  for (const [dc, dr] of getDirsForPattern(tileDef.dirs)) {
    initialJobs.push({
      fromCol: col,
      fromRow: row,
      dc,
      dr,
      range: tileDef.range,
      pierce: tileDef.pierce,
      chain: startChain,
      flatBonus: tileFlat,
      fixedDmg: null,
      amped: cell.amp,
      sourceTileId: tileId,
      source: 'place',
    });
  }

  // Symmetry Ghost relic fires a ghost copy from horizontally mirrored cell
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
          flatBonus: tileFlat,
          fixedDmg: null,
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
    reflectCounts,
    stunnedThreats,
    modTriggers,
    threatDmgAccum,
  });

  if (trackStats && res.maxChain > state.stats.bestChain) {
    state.stats.bestChain = res.maxChain;
  }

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

/** Shared EoT Echo Seed + Tile Decay resolver (used by both live turn resolution and previewPlacement). */
function resolveEotEffects(
  state: CascadeState,
  events: CascadeEvent[],
  placedCol: number,
  placedRow: number,
  opts: {
    trackStats: boolean;
    modTriggers?: ModTriggerSummary[];
    threatDmgAccum?: Map<number, ThreatPreviewItem>;
  }
): { totalDamage: number; totalKills: number; maxChain: number } {
  const { trackStats, modTriggers = [], threatDmgAccum } = opts;
  let totalDamage = 0;
  let totalKills = 0;
  let maxChain = 0;

  // 1. Echo Seed end-of-turn pulses — Audit fix: ONLY emit modTrigger when at least one adjacent threat is hit!
  const echoJobs: PulseJob[] = [];
  for (const cell of state.cells) {
    if (cell.kind === 'tile' && cell.tile && cell.tile.id === 'ECHO_SEED') {
      const localJobs: PulseJob[] = [];
      for (const [dc, dr] of DIRS_ORTHO) {
        const adj = getCell(state, cell.col + dc, cell.row + dr);
        if (adj && adj.kind === 'threat' && adj.threat && adj.threat.hp > 0) {
          localJobs.push({
            fromCol: cell.col,
            fromRow: cell.row,
            dc,
            dr,
            range: 1,
            pierce: false,
            chain: 1,
            flatBonus: 0,
            fixedDmg: 1,
            amped: cell.amp,
            sourceTileId: 'ECHO_SEED',
            source: 'echo',
            isEot: true,
          });
        }
      }
      if (localJobs.length > 0) {
        recordModTrigger(state, events, 'ECHO_SEED', 'ECHO', cell.col, cell.row, 1, trackStats);
        modTriggers.push({ modId: 'ECHO_SEED', label: 'ECHO', col: cell.col, row: cell.row, chain: 1 });
        echoJobs.push(...localJobs);
      }
    }
  }
  if (echoJobs.length > 0) {
    const echoRes = runPulseQueue(state, echoJobs, events, {
      trackStats,
      modTriggers,
      threatDmgAccum,
      isEotDefault: true,
    });
    totalDamage += echoRes.totalDamage;
    totalKills += echoRes.totalKills;
    maxChain = Math.max(maxChain, echoRes.maxChain);
  }

  if (livingThreats(state).length === 0) {
    return { totalDamage, totalKills, maxChain };
  }

  // 2. Friendly tile durability tick (skip freshly placed tile this exact turn)
  const decayJobs: PulseJob[] = [];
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
        uid: cell.tile.uid,
        newDurability: Math.max(0, cell.tile.durability),
        expired,
      });
      if (expired) {
        const expId = cell.tile.id;
        cell.kind = 'empty';
        cell.tile = null;
        pushExpireBurst(state, cell, expId, events, modTriggers, decayJobs, 'BURST!', trackStats);
      }
    }
  }
  if (decayJobs.length > 0) {
    for (const j of decayJobs) j.isEot = true;
    const decRes = runPulseQueue(state, decayJobs, events, {
      trackStats,
      modTriggers,
      threatDmgAccum,
      isEotDefault: true,
    });
    totalDamage += decRes.totalDamage;
    totalKills += decRes.totalKills;
    maxChain = Math.max(maxChain, decRes.maxChain);
  }

  return { totalDamage, totalKills, maxChain };
}

function endOfTurnPhase(state: CascadeState, events: CascadeEvent[], placedCol: number, placedRow: number): void {
  const eotRes = resolveEotEffects(state, events, placedCol, placedRow, { trackStats: true });
  if (eotRes.maxChain > state.stats.bestChain) {
    state.stats.bestChain = eotRes.maxChain;
  }

  if (checkWaveOrStageClear(state, events)) {
    return;
  }

  // 3. Threat countdown tick
  for (const cell of livingThreats(state)) {
    const t = cell.threat!;
    t.countdown -= 1;
    if (t.countdown <= 0) {
      t.countdown = t.resetCd;
      let cozySaved = false;
      if (state.cozy && state.shields <= 1) {
        state.shields = 1;
        cozySaved = true;
      } else {
        state.shields = Math.max(state.cozy ? 1 : 0, state.shields - 1);
      }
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
        cozySaved: cozySaved || undefined,
      });
      if (state.shields <= 0 && !state.cozy) {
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

function checkWaveOrStageClear(state: CascadeState, events: CascadeEvent[]): boolean {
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
  if (state.cozy && state.shields < state.maxShields) {
    state.shields = state.maxShields;
    events.push({ type: 'shieldRepair', shieldsLeft: state.shields });
  } else if ((state.stage === 2 || state.stage === 4 || state.stage === 6) && state.shields < state.maxShields) {
    state.shields += 1;
    events.push({ type: 'shieldRepair', shieldsLeft: state.shields });
  }
  events.push({ type: 'stageClear', stage: state.stage });

  if (!state.isEncore && state.stage >= TOTAL_STAGES) {
    state.phase = 'won';
    state.draftOptions = [];
    state.routeOptions = [];
  } else {
    state.phase = 'draft';
    const rng = stateRng(state);
    state.draftOptions = rollCascadeDraft(state.bag, state.relics, rng);
    state.routeOptions = pickCascadeRoutes(state.lastRoute, rng);
    syncRng(state, rng);
    if (state.draftOptions.length === 0) {
      state.phase = 'route';
    }
  }
  return true;
}

function extractPreviewData(events: CascadeEvent[]) {
  const segments: PreviewSegment[] = [];
  const relayNodes: RelayPreviewNode[] = [];
  const reflectNodes: ReflectPreviewNode[] = [];
  const linkEdges: LinkPreviewEdge[] = [];

  for (const e of events) {
    if (e.type === 'pulse') {
      segments.push({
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
        isEot: e.isEot,
        superburst: e.superburst,
      });
    } else if (e.type === 'relay') {
      relayNodes.push({
        col: e.col,
        row: e.row,
        tileId: e.tileId,
        chain: e.chain,
        relayCount: e.relayCount,
        mirrorFlip: e.mirrorFlip,
      });
    } else if (e.type === 'reflect') {
      reflectNodes.push({
        col: e.col,
        row: e.row,
        chain: e.chain,
        outDc: e.outDc,
        outDr: e.outDr,
      });
    } else if (e.type === 'linkPulse') {
      linkEdges.push({
        fromCol: e.fromCol,
        fromRow: e.fromRow,
        toCol: e.toCol,
        toRow: e.toRow,
        dmg: e.dmg,
        chain: e.chain,
      });
    }
  }
  return { segments, relayNodes, reflectNodes, linkEdges };
}

/** Pure read-only preview of placing a tile — includes EoT Echo Seed & expiring Decay/Splitter damage! */
export function previewPlacement(
  state: CascadeState,
  handIndex: number,
  col: number,
  row: number
): PlacementPreview {
  const sim = cloneState(state);
  const res = resolvePlacementCore(sim, handIndex, col, row, false);
  if (!res.ok) {
    return {
      valid: false,
      reason: res.reason,
      col,
      row,
      segments: [],
      relayNodes: [],
      reflectNodes: [],
      linkEdges: [],
      moves: [],
      chainCount: 0,
      threatPreview: [],
      totalDamage: 0,
      totalKills: 0,
      modTriggers: [],
    };
  }

  let totalDamage = res.totalDamage;
  let totalKills = res.totalKills;
  let chainCount = res.chainCount;

  // Include End-of-Turn Echo Seed & expiring Splitter/Decay Burst effects in preview!
  if (!res.earnedBonus && livingThreats(sim).length > 0) {
    const eot = resolveEotEffects(sim, res.events, col, row, {
      trackStats: false,
      modTriggers: res.modTriggers,
      threatDmgAccum: res.threatDmgAccum,
    });
    totalDamage += eot.totalDamage;
    totalKills += eot.totalKills;
    chainCount = Math.max(chainCount, eot.maxChain);
  }

  const { segments, relayNodes, reflectNodes, linkEdges } = extractPreviewData(res.events);

  return {
    valid: true,
    col,
    row,
    tileId: res.tileId,
    replacedTileId: res.replacedTileId,
    isOvercharge: res.isOvercharge,
    segments,
    relayNodes,
    reflectNodes,
    linkEdges,
    moves: res.moves,
    chainCount,
    threatPreview: Array.from(res.threatDmgAccum.values()),
    totalDamage,
    totalKills,
    modTriggers: res.modTriggers,
    triggersBonus: res.earnedBonus,
    events: res.events,
  };
}

function resolveShiftCore(
  state: CascadeState,
  dir: ShiftDir,
  trackStats: boolean
): {
  ok: boolean;
  reason?: string;
  events: CascadeEvent[];
  moves: Array<{ fromCol: number; fromRow: number; toCol: number; toRow: number; tileId: TileId }>;
  chain: number;
  totalDamage: number;
  totalKills: number;
  threatDmgAccum: Map<number, ThreatPreviewItem>;
  modTriggers: ModTriggerSummary[];
} {
  const fail = (reason: string) => ({
    ok: false,
    reason,
    events: [] as CascadeEvent[],
    moves: [],
    chain: 0,
    totalDamage: 0,
    totalKills: 0,
    threatDmgAccum: new Map<number, ThreatPreviewItem>(),
    modTriggers: [] as ModTriggerSummary[],
  });

  if (state.phase !== 'play') return fail('not-playing');
  if (!hasRelic(state, 'GRAVITY_SHIFT')) return fail('no-relic');
  if (state.shiftUsedThisStage) return fail('already-used');

  const tiles = state.cells.filter((c) => c.kind === 'tile' && c.tile !== null);
  const threats = livingThreats(state);
  if (!tiles.length || !threats.length) return fail('nothing-to-shift');

  state.shiftUsedThisStage = true;
  const [dc, dr] = SHIFT_DIR_VEC[dir];
  const events: CascadeEvent[] = [];
  const modTriggers: ModTriggerSummary[] = [];
  const moves: Array<{ fromCol: number; fromRow: number; toCol: number; toRow: number; tileId: TileId }> = [];

  recordModTrigger(state, events, 'GRAVITY_SHIFT', `SHIFT ${dir.toUpperCase()}`, tiles[0].col, tiles[0].row, 1, trackStats);
  modTriggers.push({
    modId: 'GRAVITY_SHIFT',
    label: `SHIFT ${dir.toUpperCase()}`,
    col: tiles[0].col,
    row: tiles[0].row,
    chain: 1,
  });

  const ordered = tiles.slice().sort((a, b) => {
    if (dc !== 0) return (b.col - a.col) * dc;
    return (b.row - a.row) * dr;
  });

  const fireJobs: PulseJob[] = [];
  for (const src of ordered) {
    const dest = getCell(state, src.col + dc, src.row + dr);
    let targetCell = src;
    if (dest && dest.kind === 'empty' && src.tile) {
      const movingTile = src.tile;
      dest.kind = 'tile';
      dest.tile = movingTile;
      src.kind = 'empty';
      src.tile = null;
      moves.push({
        fromCol: src.col,
        fromRow: src.row,
        toCol: dest.col,
        toRow: dest.row,
        tileId: movingTile.id,
      });
      events.push({
        type: 'tileMove',
        fromCol: src.col,
        fromRow: src.row,
        toCol: dest.col,
        toRow: dest.row,
        tileId: movingTile.id,
        uid: movingTile.uid,
        phase: 'shift',
        chain: 1,
      });
      targetCell = dest;
    }
    const def = targetCell.tile ? TILE_MAP[targetCell.tile.id] : undefined;
    if (def) {
      const tileFlat = def.flatDmgBonus ?? 0;
      for (const [odc, odr] of getDirsForPattern(def.dirs)) {
        fireJobs.push({
          fromCol: targetCell.col,
          fromRow: targetCell.row,
          dc: odc,
          dr: odr,
          range: def.range,
          pierce: def.pierce,
          chain: 1,
          flatBonus: tileFlat,
          fixedDmg: null,
          amped: targetCell.amp,
          sourceTileId: targetCell.tile!.id,
          source: 'shift',
        });
      }
    }
  }

  const res = runPulseQueue(state, fireJobs, events, {
    trackStats,
    modTriggers,
  });

  if (trackStats && res.maxChain > state.stats.bestChain) {
    state.stats.bestChain = res.maxChain;
  }

  return {
    ok: true,
    events,
    moves,
    chain: res.maxChain,
    totalDamage: res.totalDamage,
    totalKills: res.totalKills,
    threatDmgAccum: res.threatDmgAccum,
    modTriggers,
  };
}

/** Pure read-only directional preview for GRAVITY_SHIFT relic. */
export function previewGravityShift(state: CascadeState, dir: ShiftDir): ShiftPreview {
  const sim = cloneState(state);
  const res = resolveShiftCore(sim, dir, false);
  if (!res.ok) {
    return {
      valid: false,
      reason: res.reason,
      dir,
      moves: [],
      segments: [],
      relayNodes: [],
      reflectNodes: [],
      linkEdges: [],
      threatPreview: [],
      chainCount: 0,
      totalDamage: 0,
      totalKills: 0,
      modTriggers: [],
    };
  }
  const { segments, relayNodes, reflectNodes, linkEdges } = extractPreviewData(res.events);
  return {
    valid: true,
    dir,
    moves: res.moves,
    segments,
    relayNodes,
    reflectNodes,
    linkEdges,
    threatPreview: Array.from(res.threatDmgAccum.values()),
    chainCount: res.chain,
    totalDamage: res.totalDamage,
    totalKills: res.totalKills,
    modTriggers: res.modTriggers,
  };
}

/** Commit a tile placement, returning snapshotBefore for synchronized wave-by-wave animation. */
export function placeTile(state: CascadeState, handIndex: number, col: number, row: number): ActionResult {
  const snapshotBefore = cloneState(state);
  const next = cloneState(state);
  const res = resolvePlacementCore(next, handIndex, col, row, true);
  if (!res.ok) {
    return {
      ok: false,
      reason: res.reason,
      state,
      snapshotBefore,
      events: [],
      chain: 0,
      totalDamage: 0,
      totalKills: 0,
      modTriggers: [],
    };
  }

  const events = res.events;
  next.lastChain = res.chainCount;

  const cleared = checkWaveOrStageClear(next, events);
  if (!cleared && next.phase === 'play') {
    if (res.earnedBonus) {
      next.bonusActionReady = true;
      next.bonusActionUsedThisTurn = true;
      drawFromBag(next, HAND_SIZE);
    } else {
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
    snapshotBefore,
    events,
    chain: res.chainCount,
    totalDamage: res.totalDamage,
    totalKills: res.totalKills,
    modTriggers: res.modTriggers,
    bonusAction: res.earnedBonus,
  };
}

/** Apply player-chosen directional GRAVITY_SHIFT (+0 turn cost, once per stage). */
export function applyGravityShift(state: CascadeState, dir: ShiftDir): ActionResult {
  const snapshotBefore = cloneState(state);
  const next = cloneState(state);
  const res = resolveShiftCore(next, dir, true);
  if (!res.ok) {
    return {
      ok: false,
      reason: res.reason,
      state,
      snapshotBefore,
      events: [],
      chain: 0,
      totalDamage: 0,
      totalKills: 0,
      modTriggers: [],
    };
  }

  next.lastChain = res.chain;
  checkWaveOrStageClear(next, res.events);
  next.lastEvents = res.events;
  return {
    ok: true,
    state: next,
    snapshotBefore,
    events: res.events,
    chain: res.chain,
    totalDamage: res.totalDamage,
    totalKills: res.totalKills,
    modTriggers: res.modTriggers,
    dir,
  };
}

export function pickUpgrade(
  state: CascadeState,
  modId: string,
  skipRoute = false
): { ok: boolean; reason?: string; state: CascadeState; picked?: UpgradeOffer } {
  if (state.phase !== 'draft') return { ok: false, reason: 'not-draft', state };
  const chosen = state.draftOptions.find((d) => d.id === modId);
  if (!chosen) return { ok: false, reason: 'invalid-option', state };

  const next = cloneState(state);
  if (chosen.kind === 'tile') {
    next.bag.push(chosen.id as TileId);
  } else if (!next.relics.includes(chosen.id as RelicId)) {
    next.relics.push(chosen.id as RelicId);
  }
  if (!next.ownedModIds.includes(chosen.id)) {
    next.ownedModIds.push(chosen.id);
  }

  if (!skipRoute && next.routeOptions.length > 0) {
    next.phase = 'route';
    next.draftOptions = [];
  } else {
    setupStage(next, next.stage + 1, null);
  }
  return { ok: true, state: next, picked: chosen };
}

export function chooseRoute(
  state: CascadeState,
  routeId: string
): { ok: boolean; reason?: string; state: CascadeState } {
  if (state.phase !== 'route') return { ok: false, reason: 'not-route', state };
  const valid = state.routeOptions.find((r) => r.id === routeId);
  if (!valid) return { ok: false, reason: 'invalid-route', state };

  const next = cloneState(state);
  next.lastRoute = routeId;
  setupStage(next, next.stage + 1, routeId);
  return { ok: true, state: next };
}

export function continueEncore(state: CascadeState): CascadeState {
  const next = cloneState(state);
  next.isEncore = true;
  if (next.cozy) {
    next.shields = next.maxShields;
  } else if (next.shields < next.maxShields) {
    next.shields += 1;
  }
  const rng = stateRng(next);
  next.draftOptions = rollCascadeDraft(next.bag, next.relics, rng);
  next.routeOptions = pickCascadeRoutes(next.lastRoute, rng);
  syncRng(next, rng);
  next.phase = next.draftOptions.length > 0 ? 'draft' : 'route';
  if (next.phase === 'route' && next.routeOptions.length === 0) {
    setupStage(next, next.stage + 1, null);
  }
  return next;
}

export function getOwnedMods(state: CascadeState): Array<TileDef | RelicDef> {
  return state.ownedModIds.map((id) => UPGRADE_MAP[id]).filter(Boolean);
}

/** Smart Hint / AI evaluator: respects CD=1 urgency first, then kills, then chain length. */
export function scorePlacement(state: CascadeState, move: ValidMove, preview: PlacementPreview): number {
  if (!preview.valid) return -1e9;
  let score = 0;

  for (const tp of preview.threatPreview) {
    const cell = getCell(state, tp.col, tp.row);
    const threat = cell?.threat;
    const cd = threat ? threat.countdown : 3;
    const urgency = cd <= 1 ? 3.2 : cd === 2 ? 1.65 : 1.0;

    if (tp.killed) {
      score += 140 * urgency + (threat?.isBoss ? 90 : 0);
    } else {
      score += tp.totalDmg * 24 * urgency;
      if (tp.delayed) {
        score += cd <= 1 ? 130 : cd === 2 ? 48 : 14;
      }
    }
  }

  score += preview.chainCount * 11;
  score += preview.relayNodes.length * 6;
  score += preview.reflectNodes.length * 8;
  score += preview.linkEdges.length * 6;
  score += preview.modTriggers.length * 4;
  if (preview.triggersBonus) score += 75;

  const targetCell = getCell(state, move.col, move.row);
  if (targetCell?.amp) score += 16;

  let adjTiles = 0;
  let adjThreats = 0;
  for (const [dc, dr] of DIRS_ALL8) {
    const n = getCell(state, move.col + dc, move.row + dr);
    if (!n) continue;
    if (n.kind === 'tile') adjTiles += 1;
    if (n.kind === 'threat') adjThreats += 1;
  }
  score += adjTiles * 5 + adjThreats * 4;

  const tid = preview.tileId;
  if (tid === 'CONDUIT' || tid === 'PRISM' || tid === 'MIRROR') score += 9;
  if (tid === 'ECHO_SEED' || tid === 'NOVA_RING') score += 8;

  if (move.isReplace && targetCell?.tile) {
    const oldDur = targetCell.tile.durability;
    const oldId = targetCell.tile.id;
    const goodReplace =
      hasRelic(state, 'OVERCLOCK_PUSH') ||
      hasRelic(state, 'DECAY_BURST') ||
      oldId === 'SPLITTER' ||
      preview.totalKills > 0 ||
      preview.chainCount >= 4;
    if (!goodReplace) {
      score -= 10 + oldDur * 9;
    } else if (hasRelic(state, 'OVERCLOCK_PUSH')) {
      score += 14;
    }
  }

  return score;
}

export function findBestMove(state: CascadeState): BestMoveResult | null {
  if (state.phase !== 'play') return null;
  const moves = getValidPlacements(state);
  let best: BestMoveResult | null = null;
  for (const mv of moves) {
    const pv = previewPlacement(state, mv.handIndex, mv.col, mv.row);
    if (!pv.valid) continue;
    const score = scorePlacement(state, mv, pv);
    if (!best || score > best.score) {
      best = { move: mv, preview: pv, score };
    }
  }
  return best;
}

export function findBestMoveByHand(
  state: CascadeState
): { byHand: Record<number, BestMoveResult>; bestHandIndex: number } {
  const byHand: Record<number, BestMoveResult> = {};
  let bestHandIndex = -1;
  let globalBest = -1e9;
  if (state.phase !== 'play') return { byHand, bestHandIndex };

  for (const mv of getValidPlacements(state)) {
    const pv = previewPlacement(state, mv.handIndex, mv.col, mv.row);
    if (!pv.valid) continue;
    const sc = scorePlacement(state, mv, pv);
    const prev = byHand[mv.handIndex];
    if (!prev || sc > prev.score) {
      byHand[mv.handIndex] = { move: mv, preview: pv, score: sc };
    }
    if (sc > globalBest) {
      globalBest = sc;
      bestHandIndex = mv.handIndex;
    }
  }

  for (const k of Object.keys(byHand)) {
    const idx = Number(k);
    if (byHand[idx].score < 22) delete byHand[idx];
  }
  if (globalBest < 22 || !byHand[bestHandIndex]) {
    bestHandIndex = -1;
  }
  return { byHand, bestHandIndex };
}

/** Stateful wrapper class around the pure deterministic engine. */
export class CascadeSim {
  state: CascadeState;

  constructor(seed = 'LAB001', cozy = false) {
    this.state = createRun(seed, cozy);
  }

  reset(seed?: string, cozy = this.state.cozy): CascadeState {
    this.state = createRun(seed ?? this.state.seed, cozy);
    return this.state;
  }

  setCozy(cozy: boolean): void {
    this.state.cozy = Boolean(cozy);
    if (cozy && this.state.shields <= 0) {
      this.state.shields = 1;
    }
  }

  getValidPlacements(): ValidMove[] {
    return getValidPlacements(this.state);
  }

  previewPlacement(handIndex: number, col: number, row: number): PlacementPreview {
    return previewPlacement(this.state, handIndex, col, row);
  }

  placeTile(handIndex: number, col: number, row: number): ActionResult {
    const res = placeTile(this.state, handIndex, col, row);
    if (res.ok) this.state = res.state;
    return res;
  }

  previewGravityShift(dir: ShiftDir): ShiftPreview {
    return previewGravityShift(this.state, dir);
  }

  applyGravityShift(dir: ShiftDir): ActionResult {
    const res = applyGravityShift(this.state, dir);
    if (res.ok) this.state = res.state;
    return res;
  }

  pickUpgrade(modId: string, skipRoute = false): { ok: boolean; reason?: string; state: CascadeState; picked?: UpgradeOffer } {
    const res = pickUpgrade(this.state, modId, skipRoute);
    if (res.ok) this.state = res.state;
    return res;
  }

  chooseRoute(routeId: string): { ok: boolean; reason?: string; state: CascadeState } {
    const res = chooseRoute(this.state, routeId);
    if (res.ok) this.state = res.state;
    return res;
  }

  continueEncore(): CascadeState {
    this.state = continueEncore(this.state);
    return this.state;
  }

  findBestMove(): BestMoveResult | null {
    return findBestMove(this.state);
  }

  getOwnedMods(): Array<TileDef | RelicDef> {
    return getOwnedMods(this.state);
  }
}
