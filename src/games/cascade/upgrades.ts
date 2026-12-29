import { ACCENT_HEX } from '../../core/palette';
import type { PRNG } from '../../core/prng';
import type {
  AccentColor,
  RouteOption,
  UpgradeDef,
  UpgradeOffer,
} from '../../core/types';

export type StarterTileId = 'CROSS' | 'DIAG' | 'ROW' | 'COL';
export type ShopTileId =
  | 'PRISM'
  | 'MIRROR'
  | 'MAGNET'
  | 'ECHO_SEED'
  | 'FREEZE_RING'
  | 'NOVA_RING'
  | 'SPLITTER'
  | 'BEAM_H'
  | 'BEAM_V'
  | 'CONDUIT';
export type TileId = StarterTileId | ShopTileId;

export type RelicId =
  | 'WRAP_EDGES'
  | 'CORNER_ECHO'
  | 'DOMINO_SHATTER'
  | 'CONDUCTOR_GAP'
  | 'RESONANCE_RING'
  | 'SYMMETRY_MIRROR'
  | 'OVERCLOCK_PUSH'
  | 'BLOOM_PAIR'
  | 'STARTER_SPARK'
  | 'DECAY_BURST'
  | 'BATTERY_CARRY'
  | 'GRAVITY_SHIFT'
  | 'STUN_CHAIN'
  | 'AMPLIFIER_SEED';

export type PatternDirs = 'ortho' | 'diag' | 'row' | 'col' | 'slash' | 'all8';

export interface TileDef extends UpgradeDef {
  id: TileId;
  kind: 'tile';
  accent: AccentColor;
  color: string;
  durability: number;
  range: number;
  dirs: PatternDirs;
  pierce: boolean;
  flatDmgBonus?: number;
  shortRule: string;
  synergies: string[];
}

export interface RelicDef extends UpgradeDef {
  id: RelicId;
  kind: 'relic';
  accent: AccentColor;
  color: string;
  synergies: string[];
}

export const STARTER_TILES: TileDef[] = [
  {
    id: 'CROSS',
    name: 'Cross',
    kind: 'tile',
    tag: 'TILE • +',
    icon: 'cross',
    accent: 'cobalt',
    color: ACCENT_HEX.cobalt,
    durability: 4,
    range: 1,
    dirs: 'ortho',
    pierce: false,
    tagline: 'Fires 4 orthogonal cells (+). Relays friendly tiles hit.',
    description: 'Fires 4 orthogonal cells (+). Relays friendly tiles hit.',
    shortRule: '+ 1-cell',
    synergies: ['CONDUIT', 'CONDUCTOR_GAP', 'NOVA_RING', 'MAGNET'],
  },
  {
    id: 'DIAG',
    name: 'X-Cross',
    kind: 'tile',
    tag: 'TILE • ×',
    icon: 'diag',
    accent: 'sage',
    color: ACCENT_HEX.sage,
    durability: 4,
    range: 1,
    dirs: 'diag',
    pierce: false,
    tagline: 'Fires 4 diagonal cells (×). Relays friendly tiles hit.',
    description: 'Fires 4 diagonal cells (×). Relays friendly tiles hit.',
    shortRule: '× 1-cell',
    synergies: ['PRISM', 'CORNER_ECHO', 'NOVA_RING', 'FREEZE_RING'],
  },
  {
    id: 'ROW',
    name: 'Row Beam',
    kind: 'tile',
    tag: 'TILE • ↔',
    icon: 'beam',
    accent: 'ochre',
    color: ACCENT_HEX.ochre,
    durability: 3,
    range: 99,
    dirs: 'row',
    pierce: false,
    tagline: 'Fires left & right across the row. Stops at Stone or Seal.',
    description: 'Fires left & right across the row. Stops at Stone or Seal.',
    shortRule: '↔ ray',
    synergies: ['WRAP_EDGES', 'MIRROR', 'BEAM_H', 'SYMMETRY_MIRROR'],
  },
  {
    id: 'COL',
    name: 'Col Beam',
    kind: 'tile',
    tag: 'TILE • ↕',
    icon: 'beam_v',
    accent: 'terra',
    color: ACCENT_HEX.terra,
    durability: 3,
    range: 99,
    dirs: 'col',
    pierce: false,
    tagline: 'Fires up & down across the column. Stops at Stone or Seal.',
    description: 'Fires up & down across the column. Stops at Stone or Seal.',
    shortRule: '↕ ray',
    synergies: ['WRAP_EDGES', 'MIRROR', 'BEAM_V', 'OVERCLOCK_PUSH'],
  },
];

export const SHOP_TILES: TileDef[] = [
  {
    id: 'PRISM',
    name: 'Prism',
    kind: 'tile',
    tag: 'TILE • SPLIT',
    icon: 'spark',
    accent: 'gold',
    color: ACCENT_HEX.gold,
    durability: 4,
    range: 99,
    dirs: 'diag',
    pierce: false,
    tagline: 'Turns any incoming pulse into 4 diagonal rays. Fires × rays on place.',
    description: 'Converts any incoming pulse into 4 diagonal rays. Fires × rays on place.',
    shortRule: '× rays',
    synergies: ['ROW', 'COL', 'BEAM_H', 'BEAM_V', 'MIRROR', 'WRAP_EDGES', 'CORNER_ECHO'],
  },
  {
    id: 'MIRROR',
    name: 'Mirror',
    kind: 'tile',
    tag: 'TILE • BOUNCE',
    icon: 'mirror',
    accent: 'cobalt',
    color: ACCENT_HEX.cobalt,
    durability: 4,
    range: 99,
    dirs: 'slash',
    pierce: false,
    tagline: 'Bounces pulses 90° along / (auto-flips at walls). Fires ↗↙ rays.',
    description: 'Bounces incoming pulses 90° along / (up to 3 relays/turn). Flips angle if blocked. Fires ↗↙ rays on place.',
    shortRule: '/ bounce',
    synergies: ['ROW', 'COL', 'BEAM_H', 'BEAM_V', 'PRISM', 'CORNER_ECHO', 'WRAP_EDGES'],
  },
  {
    id: 'MAGNET',
    name: 'Magnet',
    kind: 'tile',
    tag: 'TILE • PULL',
    icon: 'magnet',
    accent: 'sage',
    color: ACCENT_HEX.sage,
    durability: 3,
    range: 1,
    dirs: 'ortho',
    pierce: false,
    tagline: 'Pulls orthogonal friendly tiles 1 cell closer before firing a + pulse.',
    description: 'Pulls orthogonal friendly tiles 1 cell closer before firing a + pulse.',
    shortRule: 'pull +',
    synergies: ['CROSS', 'CONDUIT', 'BLOOM_PAIR', 'GRAVITY_SHIFT', 'SPLITTER'],
  },
  {
    id: 'ECHO_SEED',
    name: 'Echo Seed',
    kind: 'tile',
    tag: 'TILE • ECHO',
    icon: 'seed',
    accent: 'sage',
    color: ACCENT_HEX.sage,
    durability: 4,
    range: 1,
    dirs: 'ortho',
    pierce: false,
    tagline: 'Fires + AND pulses adjacent Seals for 1 dmg at end of turn.',
    description: 'Fires + normally AND pulses orthogonally adjacent Seals for 1 dmg at end of turn.',
    shortRule: '+ & echo',
    synergies: ['RESONANCE_RING', 'DECAY_BURST', 'BLOOM_PAIR', 'AMPLIFIER_SEED', 'STUN_CHAIN'],
  },
  {
    id: 'FREEZE_RING',
    name: 'Freeze Ring',
    kind: 'tile',
    tag: 'TILE • FREEZE',
    icon: 'freeze',
    accent: 'cobalt',
    color: ACCENT_HEX.cobalt,
    durability: 3,
    range: 1,
    dirs: 'all8',
    pierce: false,
    tagline: 'Fires all 8 neighbors. Delays hit Seals by +1 CD (max 6).',
    description: 'Fires all 8 neighbors (3-turn durability). Seals hit delay their Countdown by +1 (max 6).',
    shortRule: '8-way +1cd',
    synergies: ['STUN_CHAIN', 'NOVA_RING', 'DIAG', 'ECHO_SEED', 'RESONANCE_RING'],
  },
  {
    id: 'NOVA_RING',
    name: 'Nova Ring',
    kind: 'tile',
    tag: 'TILE • 8-WAY+',
    icon: 'wave',
    accent: 'terra',
    color: ACCENT_HEX.terra,
    durability: 4,
    range: 1,
    dirs: 'all8',
    pierce: false,
    flatDmgBonus: 1,
    tagline: 'Fires all 8 neighbors for +1 flat dmg (4-turn durability).',
    description: 'Heavy 8-way blast tile (4-turn durability). Every pulse it emits gains +1 flat damage.',
    shortRule: '8-way +1dmg',
    synergies: ['RESONANCE_RING', 'FREEZE_RING', 'DOMINO_SHATTER', 'AMPLIFIER_SEED', 'BATTERY_CARRY'],
  },
  {
    id: 'SPLITTER',
    name: 'Splitter',
    kind: 'tile',
    tag: 'TILE • SHATTER',
    icon: 'split',
    accent: 'terra',
    color: ACCENT_HEX.terra,
    durability: 3,
    range: 1,
    dirs: 'diag',
    pierce: false,
    tagline: 'Fires ×. On expire/replace, blasts + for 2 dmg (8-way 3 dmg w/ Decay).',
    description: 'Fires ×. When it expires or is replaced, blasts 4 orthogonal cells for 2 dmg. Stacks with Decay Burst into an 8-way 3-dmg Superburst!',
    shortRule: '× & blast',
    synergies: ['DECAY_BURST', 'DOMINO_SHATTER', 'OVERCLOCK_PUSH', 'MAGNET'],
  },
  {
    id: 'BEAM_H',
    name: 'Pierce Row',
    kind: 'tile',
    tag: 'TILE • PIERCE',
    icon: 'beam',
    accent: 'ochre',
    color: ACCENT_HEX.ochre,
    durability: 3,
    range: 99,
    dirs: 'row',
    pierce: true,
    tagline: 'Piercing horizontal beam: passes through Seals & relays full row.',
    description: 'Piercing horizontal beam: passes through Seals AND relays every tile in the row.',
    shortRule: '↔ pierce',
    synergies: ['WRAP_EDGES', 'MIRROR', 'CONDUIT', 'PRISM', 'AMPLIFIER_SEED'],
  },
  {
    id: 'BEAM_V',
    name: 'Pierce Col',
    kind: 'tile',
    tag: 'TILE • PIERCE',
    icon: 'beam_v',
    accent: 'terra',
    color: ACCENT_HEX.terra,
    durability: 3,
    range: 99,
    dirs: 'col',
    pierce: true,
    tagline: 'Piercing vertical beam: passes through Seals & relays full column.',
    description: 'Piercing vertical beam: passes through Seals AND relays every tile in the column.',
    shortRule: '↕ pierce',
    synergies: ['WRAP_EDGES', 'MIRROR', 'CONDUIT', 'PRISM', 'AMPLIFIER_SEED'],
  },
  {
    id: 'CONDUIT',
    name: 'Conduit',
    kind: 'tile',
    tag: 'TILE • RELAY',
    icon: 'conduit',
    accent: 'sage',
    color: ACCENT_HEX.sage,
    durability: 5,
    range: 1,
    dirs: 'ortho',
    pierce: false,
    tagline: 'Long-life junction (5 turns). Fires + and gives relayed pulses +1 dmg.',
    description: 'Long-life junction (5 turns). Fires + and lets incoming beams pass through with +1 relay dmg.',
    shortRule: '+ • +1 relay',
    synergies: ['BEAM_H', 'BEAM_V', 'CONDUCTOR_GAP', 'STARTER_SPARK', 'AMPLIFIER_SEED'],
  },
];

export const RELICS: RelicDef[] = [
  {
    id: 'WRAP_EDGES',
    name: 'Wrap Edges',
    kind: 'relic',
    tag: 'RELIC • ARENA',
    icon: 'warp',
    accent: 'cobalt',
    color: ACCENT_HEX.cobalt,
    tagline: 'Row/col rays and piercing beams wrap around opposite tray edges once.',
    description: 'Row/col rays and piercing beams wrap around opposite tray edges once.',
    synergies: ['ROW', 'COL', 'BEAM_H', 'BEAM_V', 'MIRROR', 'PRISM'],
  },
  {
    id: 'CORNER_ECHO',
    name: 'Corner Echo',
    kind: 'relic',
    tag: 'RELIC • RELAY',
    icon: 'spark',
    accent: 'ochre',
    color: ACCENT_HEX.ochre,
    tagline: 'Corner tiles relay up to 3× per turn and fire an inward diagonal.',
    description: 'Tiles in tray corners relay up to 3× per turn and fire an extra inward diagonal ray.',
    synergies: ['MIRROR', 'PRISM', 'DIAG', 'NOVA_RING', 'BATTERY_CARRY'],
  },
  {
    id: 'DOMINO_SHATTER',
    name: 'Domino Shatter',
    kind: 'relic',
    tag: 'RELIC • CHAIN',
    icon: 'domino',
    accent: 'terra',
    color: ACCENT_HEX.terra,
    tagline: 'Shattering a Seal fires a + pulse (dmg = chain, min 2) from its cell.',
    description: 'Shattering a Seal fires a + pulse (dmg = chain, min 2) from its cell.',
    synergies: ['SPLITTER', 'NOVA_RING', 'RESONANCE_RING', 'AMPLIFIER_SEED'],
  },
  {
    id: 'CONDUCTOR_GAP',
    name: 'Arc Leap',
    kind: 'relic',
    tag: 'RELIC • RELAY',
    icon: 'chain',
    accent: 'sage',
    color: ACCENT_HEX.sage,
    tagline: 'Short-range pulses (+, ×, Nova) leap 1 extra cell over empty/Stone.',
    description: 'Short-range pulses (+, ×, Nova) leap 1 extra cell across empty sockets or Stone.',
    synergies: ['CROSS', 'DIAG', 'CONDUIT', 'NOVA_RING', 'FREEZE_RING'],
  },
  {
    id: 'RESONANCE_RING',
    name: 'Resonance Ring',
    kind: 'relic',
    tag: 'RELIC • CHAIN',
    icon: 'pulse',
    accent: 'gold',
    color: ACCENT_HEX.gold,
    tagline: 'At chain multiples of 3 (×3, ×6…), all Seals take 1 splash dmg.',
    description: 'Each time a chain hits a multiple of 3 (×3, ×6…), all living Seals take 1 splash dmg.',
    synergies: ['BATTERY_CARRY', 'NOVA_RING', 'BEAM_H', 'BEAM_V', 'ECHO_SEED'],
  },
  {
    id: 'SYMMETRY_MIRROR',
    name: 'Symmetry Ghost',
    kind: 'relic',
    tag: 'RELIC • ECHO',
    icon: 'swap',
    accent: 'cobalt',
    color: ACCENT_HEX.cobalt,
    tagline: 'Placing a tile fires a ghost copy from the mirrored horizontal cell.',
    description: 'Placing a tile fires a ghost copy from its horizontally mirrored empty/friendly cell.',
    synergies: ['ROW', 'COL', 'NOVA_RING', 'BEAM_H', 'BEAM_V', 'AMPLIFIER_SEED'],
  },
  {
    id: 'OVERCLOCK_PUSH',
    name: 'Overclock',
    kind: 'relic',
    tag: 'RELIC • SHOVE',
    icon: 'bolt',
    accent: 'terra',
    color: ACCENT_HEX.terra,
    tagline: 'Replacing a tile fires the old tile first, then the new one at ×2.',
    description: 'Replacing a friendly tile fires the OLD tile pattern first, then the new tile starting at chain ×2.',
    synergies: ['SPLITTER', 'DECAY_BURST', 'NOVA_RING', 'CONDUIT', 'BATTERY_CARRY'],
  },
  {
    id: 'BLOOM_PAIR',
    name: 'Bloom Pair',
    kind: 'relic',
    tag: 'RELIC • TILE',
    icon: 'clone',
    accent: 'sage',
    color: ACCENT_HEX.sage,
    tagline: 'Adjacent identical tiles gain +1 durability on placement (max 6).',
    description: 'Orthogonally adjacent identical tiles gain +1 durability on placement (max 6).',
    synergies: ['CROSS', 'DIAG', 'MAGNET', 'ECHO_SEED', 'CONDUIT'],
  },
  {
    id: 'STARTER_SPARK',
    name: 'Starter Spark',
    kind: 'relic',
    tag: 'RELIC • ARENA',
    icon: 'chime',
    accent: 'gold',
    color: ACCENT_HEX.gold,
    tagline: 'Each stage/wave spawns 1 free Conduit tile on an empty socket.',
    description: 'Each stage/wave spawns 1 free Conduit tile on an empty socket.',
    synergies: ['CONDUIT', 'MAGNET', 'CONDUCTOR_GAP', 'BLOOM_PAIR'],
  },
  {
    id: 'DECAY_BURST',
    name: 'Decay Burst',
    kind: 'relic',
    tag: 'RELIC • SHATTER',
    icon: 'spike',
    accent: 'terra',
    color: ACCENT_HEX.terra,
    tagline: 'Expired/replaced tiles blast + for 2 dmg (8-way 3 dmg on Splitter!).',
    description: 'Whenever a friendly tile expires or is replaced, it fires a 2-dmg + blast. Stacks with Splitter into an 8-way 3-dmg Superburst!',
    synergies: ['SPLITTER', 'OVERCLOCK_PUSH', 'ROW', 'COL', 'ECHO_SEED'],
  },
  {
    id: 'BATTERY_CARRY',
    name: 'Battery Carry',
    kind: 'relic',
    tag: 'RELIC • CHAIN',
    icon: 'battery',
    accent: 'cobalt',
    color: ACCENT_HEX.cobalt,
    tagline: 'Hit chain ×5+ for 1 bonus placement before Seals tick (1/turn).',
    description: 'Reach chain ×5+ to earn 1 bonus placement before Seals tick (max 1/turn).',
    synergies: ['RESONANCE_RING', 'NOVA_RING', 'CORNER_ECHO', 'OVERCLOCK_PUSH', 'BEAM_H', 'BEAM_V'],
  },
  {
    id: 'GRAVITY_SHIFT',
    name: 'Gravity Shift',
    kind: 'relic',
    tag: 'RELIC • ARENA',
    icon: 'gravity',
    accent: 'sage',
    color: ACCENT_HEX.sage,
    tagline: 'Once/stage, SHIFT slides all tiles 1 cell your chosen way & refires.',
    description: 'Once per stage, activate SHIFT to choose a direction (up/down/left/right), slide all friendly tiles 1 cell, and refire them for free.',
    synergies: ['MAGNET', 'CROSS', 'DIAG', 'CONDUIT', 'BLOOM_PAIR'],
  },
  {
    id: 'STUN_CHAIN',
    name: 'Stun Chain',
    kind: 'relic',
    tag: 'RELIC • DELAY',
    icon: 'shield',
    accent: 'plum',
    color: ACCENT_HEX.plum,
    tagline: 'Hitting a Seal at chain ×3+ delays its CD by +1 (once/Seal/turn).',
    description: 'Hitting a Seal at chain ×3+ delays its Countdown by +1 (once per Seal per turn).',
    synergies: ['FREEZE_RING', 'RESONANCE_RING', 'BATTERY_CARRY', 'BEAM_H', 'BEAM_V'],
  },
  {
    id: 'AMPLIFIER_SEED',
    name: 'Amp Seed',
    kind: 'relic',
    tag: 'RELIC • AMP',
    icon: 'amp',
    accent: 'gold',
    color: ACCENT_HEX.gold,
    tagline: 'Spawns +1 golden ×2 cell per stage. ×2 pulses also deal +1 base dmg.',
    description: 'Each stage spawns +1 golden ×2 cell. Pulses from or across ×2 cells gain +1 flat damage before doubling.',
    synergies: ['BEAM_H', 'BEAM_V', 'CONDUIT', 'NOVA_RING', 'SYMMETRY_MIRROR', 'ECHO_SEED'],
  },
];

export const ALL_TILES: TileDef[] = [...STARTER_TILES, ...SHOP_TILES];

/** All 24 draftable upgrades (10 shop tiles + 14 rule relics). */
export const CASCADE_UPGRADES: UpgradeDef[] = [...SHOP_TILES, ...RELICS];

export const TILE_MAP: Record<TileId, TileDef> = Object.fromEntries(
  ALL_TILES.map((t) => [t.id, t])
) as Record<TileId, TileDef>;

export const RELIC_MAP: Record<RelicId, RelicDef> = Object.fromEntries(
  RELICS.map((r) => [r.id, r])
) as Record<RelicId, RelicDef>;

export const UPGRADE_MAP: Record<string, TileDef | RelicDef> = Object.fromEntries(
  [...STARTER_TILES, ...SHOP_TILES, ...RELICS].map((u) => [u.id, u])
);

export const CASCADE_ROUTES: RouteOption[] = [
  {
    id: 'amp_cross',
    title: 'Amp Sanctuary',
    tag: 'AMP ×2',
    accent: 'gold',
    icon: 'amp',
    rewardLabel: '+2 ×2 sockets',
    description: 'Adds 2 golden ×2 amplifier cells in a cross geometry.',
  },
  {
    id: 'twin_corners',
    title: 'Twin Corners',
    tag: 'RELAYS',
    accent: 'cobalt',
    icon: 'spark',
    rewardLabel: '2 corner tiles',
    description: 'Starts with 2 free Mirrors/Prisms tucked into opposite corners.',
  },
  {
    id: 'relay_corridor',
    title: 'Relay Corridor',
    tag: 'OPEN LANE',
    accent: 'sage',
    icon: 'conduit',
    rewardLabel: 'Open + Conduit',
    description: 'Clears central stones for clean beam lanes and places 1 free Conduit.',
  },
  {
    id: 'trim_tune',
    title: 'Tune & Trim',
    tag: 'DECK THIN',
    accent: 'plum',
    icon: 'trim',
    rewardLabel: '-1 starter tile',
    description: 'Trims 1 basic starter tile from your bag to sharpen draws & repairs +1 Shield.',
  },
];

export function getBagCounts(bag: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const id of bag) {
    counts[id] = (counts[id] || 0) + 1;
  }
  return counts;
}

export function getSynergyNote(
  candidate: TileDef | RelicDef,
  ownedIds: readonly string[] = [],
  bagCounts: Record<string, number> = {}
): string {
  if (!candidate.synergies?.length) return '';
  const ownedSet = new Set(ownedIds);
  const matches: string[] = [];
  for (const synId of candidate.synergies) {
    const hasRelicOrMod = ownedSet.has(synId);
    const hasTileInBag = (bagCounts[synId] || 0) > 0;
    if (hasRelicOrMod || hasTileInBag) {
      const def = UPGRADE_MAP[synId];
      if (def) matches.push(def.name);
    }
  }
  if (!matches.length) return '';
  const starterNames = new Set(STARTER_TILES.map((t) => t.name));
  const nonStarter = matches.filter((name) => !starterNames.has(name));
  const picked = (nonStarter.length ? nonStarter : matches).slice(0, 2);
  return `Synergizes with ${picked.join(' + ')}`;
}

/** Guarantees 1 Tile + 1 Relic + 1 wild when available, with synergy notes. */
export function rollCascadeDraft(
  bagIds: readonly string[],
  relicIds: readonly string[],
  rng: PRNG
): UpgradeOffer[] {
  const ownedRelics = new Set(relicIds);
  const bagCounts = getBagCounts(bagIds);
  const availRelics = RELICS.filter((r) => !ownedRelics.has(r.id));
  const availTiles = SHOP_TILES.filter((t) => (bagCounts[t.id] || 0) < 2);

  const shuffledTiles = rng.shuffle(availTiles);
  const shuffledRelics = rng.shuffle(availRelics);
  const chosen: Array<TileDef | RelicDef> = [];

  if (shuffledTiles.length) chosen.push(shuffledTiles.shift()!);
  if (shuffledRelics.length) chosen.push(shuffledRelics.shift()!);

  const rest = rng.shuffle([...shuffledTiles, ...shuffledRelics]);
  while (chosen.length < 3 && rest.length) {
    chosen.push(rest.shift()!);
  }

  return rng.shuffle(chosen).map((item) => ({
    ...item,
    synergyNote: getSynergyNote(item, relicIds, bagCounts) || undefined,
  }));
}

export function pickCascadeRoutes(
  lastRoute: string | null,
  rng: PRNG
): RouteOption[] {
  const pool = CASCADE_ROUTES.filter((r) => r.id !== lastRoute);
  const source = pool.length >= 2 ? pool : CASCADE_ROUTES;
  return rng.sample(source, 2);
}
