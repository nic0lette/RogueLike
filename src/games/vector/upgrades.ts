import type { PRNG } from '../../core/prng';
import type { RouteOption, UpgradeDef, UpgradeOffer } from '../../core/types';

// 24 consolidated horizontal rule-altering mods for VECTOR (zero pure stat sticks):
// - 6 SLING imports
// - 3 Fusions
// - 15 VECTOR stars
export const VECTOR_UPGRADES: UpgradeDef[] = [
  // --- 6 SLING Imports ---
  {
    id: 'MOON_ORBIT',
    name: 'Moon Orbit',
    tagline: 'A spinning satellite orbits your puck and knocks foes aside.',
    icon: 'orbit',
    accent: 'sage',
    tag: 'ORBIT',
    kind: 'mod',
    synergies: ['PHASE_BANK', 'SECOND_WIND', 'DRAFTING_WAKE', 'SNAP_TETHER'],
  },
  {
    id: 'WALL_BEAM',
    name: 'Wall Beam',
    tagline: 'Wall bounces fire a fast ceramic beam across the board.',
    icon: 'beam',
    accent: 'ochre',
    tag: 'BOUNCE',
    kind: 'mod',
    synergies: ['WARP_WALLS', 'BANK_PULSE', 'BUMPER_WAKE', 'RICOCHET_ECHO'],
  },
  {
    id: 'WARP_WALLS',
    name: 'Warp Walls',
    tagline: 'Side walls wrap your striker to the opposite edge.',
    icon: 'warp',
    accent: 'plum',
    tag: 'ARENA',
    kind: 'mod',
    synergies: ['WALL_BEAM', 'GHOST_TWIN', 'PHASE_BANK', 'DRAFTING_WAKE'],
  },
  {
    id: 'PINBALL_COIL',
    name: 'Pinball Coil',
    tagline: 'Bumper bounces boost speed and spark a radial pop.',
    icon: 'pinball',
    accent: 'gold',
    tag: 'BOUNCE',
    kind: 'mod',
    synergies: ['BUMPER_WAKE', 'BANK_PULSE', 'RICOCHET_ECHO', 'CUSHION_GUARD'],
  },
  {
    id: 'SNAP_TETHER',
    name: 'Snap Tether',
    tagline: 'Impacts zap the nearest nearby foe with an arc line.',
    icon: 'tether',
    accent: 'cobalt',
    tag: 'IMPACT',
    kind: 'mod',
    synergies: ['LINK_ARC', 'DOMINO_FUSE', 'SPLITTER_ORBS', 'ECHO_PUCK'],
  },
  {
    id: 'ECHO_PUCK',
    name: 'Echo Puck',
    tagline: 'A ghost copy repeats your exact shot moments behind.',
    icon: 'echo',
    accent: 'sage',
    tag: 'LAUNCH',
    kind: 'mod',
    synergies: ['GHOST_TWIN', 'EMBER_TRAIL', 'SPLITTER_ORBS', 'SNAP_TETHER'],
  },

  // --- 3 Fusions ---
  {
    id: 'EMBER_TRAIL',
    name: 'Ember Trail',
    tagline: 'Your path drops persistent mines that pop enemies on contact.',
    icon: 'mine',
    accent: 'terra',
    tag: 'TRAIL',
    kind: 'mod',
    synergies: ['MAGNETIC_REST', 'REPULSOR_HALO', 'ECHO_PUCK', 'GRAVITY_SINK'],
  },
  {
    id: 'DRAFTING_WAKE',
    name: 'Drafting Wake',
    tagline: 'Fast passes continuously pull nearby foes into your slipstream.',
    icon: 'wake',
    accent: 'sage',
    tag: 'TRAIL',
    kind: 'mod',
    synergies: ['PHASE_BANK', 'EMBER_TRAIL', 'BOOMERANG_REST', 'WARP_WALLS'],
  },
  {
    id: 'REPULSOR_HALO',
    name: 'Repulsor Halo',
    tagline: 'Stopping blasts nearby foes outward and pops adjacent ones.',
    icon: 'wave',
    accent: 'ochre',
    tag: 'REST',
    kind: 'mod',
    synergies: ['SPIKE_WALLS', 'DOMINO_FUSE', 'EMBER_TRAIL', 'BUMPER_WAKE'],
  },

  // --- 15 VECTOR Stars ---
  {
    id: 'BUMPER_WAKE',
    name: 'Bumper Wake',
    tagline: 'First wall bounce leaves a temporary elastic bumper for 2 turns.',
    icon: 'bounce',
    accent: 'terra',
    tag: 'BOUNCE',
    kind: 'mod',
    synergies: ['PINBALL_COIL', 'BANK_PULSE', 'CUSHION_GUARD', 'SPIKE_WALLS'],
  },
  {
    id: 'MAGNETIC_REST',
    name: 'Magnetic Rest',
    tagline: 'Stopping pulls nearby foes inward to spark domino crashes.',
    icon: 'magnet',
    accent: 'ochre',
    tag: 'REST',
    kind: 'mod',
    synergies: ['DOMINO_FUSE', 'EMBER_TRAIL', 'GRAVITY_SINK', 'BOOMERANG_REST'],
  },
  {
    id: 'GHOST_TWIN',
    name: 'Ghost Twin',
    tagline: 'Also launches a mirrored twin striker at opposite horizontal angle.',
    icon: 'mirror',
    accent: 'cobalt',
    tag: 'LAUNCH',
    kind: 'mod',
    synergies: ['ECHO_PUCK', 'SPLITTER_ORBS', 'WARP_WALLS', 'LINK_ARC'],
  },
  {
    id: 'DOMINO_FUSE',
    name: 'Domino Fuse',
    tagline: 'Enemy-to-enemy crashes explode for bonus shockwave damage.',
    icon: 'domino',
    accent: 'terra',
    tag: 'CHAIN',
    kind: 'mod',
    synergies: ['MAGNETIC_REST', 'REPULSOR_HALO', 'GRAVITY_SINK', 'PINATA_SPLIT'],
  },
  {
    id: 'SPLITTER_ORBS',
    name: 'Splitter Orbs',
    tagline: 'First bounce or enemy hit spawns 2 perpendicular mini-orbs.',
    icon: 'split',
    accent: 'cobalt',
    tag: 'SPLIT',
    kind: 'mod',
    synergies: ['GHOST_TWIN', 'RICOCHET_ECHO', 'SNAP_TETHER', 'PINATA_SPLIT'],
  },
  {
    id: 'PHASE_BANK',
    name: 'Phase Bank',
    tagline: 'After 1 wall bounce, slice through enemies without slowing.',
    icon: 'dash',
    accent: 'terra',
    tag: 'BOUNCE',
    kind: 'mod',
    synergies: ['SECOND_WIND', 'DRAFTING_WAKE', 'MOON_ORBIT', 'WARP_WALLS'],
  },
  {
    id: 'GRAVITY_SINK',
    name: 'Gravity Sink',
    tagline: 'Defeated enemies leave a 1-turn well pulling neighbors inward.',
    icon: 'vortex',
    accent: 'plum',
    tag: 'KO',
    kind: 'mod',
    synergies: ['DOMINO_FUSE', 'MAGNETIC_REST', 'EMBER_TRAIL', 'PINATA_SPLIT'],
  },
  {
    id: 'BANK_PULSE',
    name: 'Bank Pulse',
    tagline: 'Bounces charge a radial shockwave discharged on next hit.',
    icon: 'pulse',
    accent: 'terra',
    tag: 'BOUNCE',
    kind: 'mod',
    synergies: ['PINBALL_COIL', 'BUMPER_WAKE', 'WALL_BEAM', 'RICOCHET_ECHO'],
  },
  {
    id: 'CUSHION_GUARD',
    name: 'Cushion Guard',
    tagline: 'Ending a shot after 2+ wall bounces grants 1 temp Guard.',
    icon: 'shield',
    accent: 'cobalt',
    tag: 'GUARD',
    kind: 'mod',
    synergies: ['BUMPER_WAKE', 'PINBALL_COIL', 'RICOCHET_ECHO', 'SECOND_WIND'],
  },
  {
    id: 'LINK_ARC',
    name: 'Link Arc',
    tagline: 'Enemies hit in one turn link; knocking one tugs the rest.',
    icon: 'chain',
    accent: 'cobalt',
    tag: 'CHAIN',
    kind: 'mod',
    synergies: ['SNAP_TETHER', 'DOMINO_FUSE', 'GHOST_TWIN', 'PHASE_BANK'],
  },
  {
    id: 'SPIKE_WALLS',
    name: 'Spike Walls',
    tagline: 'Enemies slammed into outer walls take 2 dmg and are stunned.',
    icon: 'spike',
    accent: 'terra',
    tag: 'WALL',
    kind: 'mod',
    synergies: ['REPULSOR_HALO', 'BUMPER_WAKE', 'BANK_PULSE', 'DOMINO_FUSE'],
  },
  {
    id: 'SECOND_WIND',
    name: 'Second Wind',
    tagline: 'Defeating a foe mid-shot refreshes your speed once per turn.',
    icon: 'spark',
    accent: 'sage',
    tag: 'KO',
    kind: 'mod',
    synergies: ['PHASE_BANK', 'MOON_ORBIT', 'GRAVITY_SINK', 'CUSHION_GUARD'],
  },
  {
    id: 'RICOCHET_ECHO',
    name: 'Ricochet Echo',
    tagline: 'Every 3rd bounce fires a homing chime orb at the nearest foe.',
    icon: 'ricochet',
    accent: 'cobalt',
    tag: 'BOUNCE',
    kind: 'mod',
    synergies: ['PINBALL_COIL', 'BANK_PULSE', 'WALL_BEAM', 'SPLITTER_ORBS'],
  },
  {
    id: 'PINATA_SPLIT',
    name: 'Piñata Split',
    tagline: 'Defeated foes burst into 2 ricocheting pinball beads.',
    icon: 'pinata',
    accent: 'gold',
    tag: 'KO',
    kind: 'mod',
    synergies: ['DOMINO_FUSE', 'SPLITTER_ORBS', 'GRAVITY_SINK', 'SECOND_WIND'],
  },
  {
    id: 'BOOMERANG_REST',
    name: 'Boomerang Rest',
    tagline: 'After stopping, reel back an arc that sweeps nearby foes.',
    icon: 'boomerang',
    accent: 'plum',
    tag: 'REST',
    kind: 'mod',
    synergies: ['MAGNETIC_REST', 'DRAFTING_WAKE', 'EMBER_TRAIL', 'REPULSOR_HALO'],
  },
];

export const VECTOR_UPGRADE_IDS: string[] = VECTOR_UPGRADES.map((u) => u.id);

export const VECTOR_UPGRADE_MAP: Record<string, UpgradeDef> = Object.fromEntries(
  VECTOR_UPGRADES.map((u) => [u.id, u])
);

export const VECTOR_ROUTES: RouteOption[] = [
  {
    id: 'pinball',
    title: 'Bumper Pinball',
    tag: 'ARENA',
    accent: 'terra',
    icon: 'pinball',
    rewardLabel: '+1 Guard',
    description: 'Elastic round pegs primed for joyful chain-pings and bank shots.',
  },
  {
    id: 'twin_pockets',
    title: 'Twin Pockets',
    tag: 'ARENA',
    accent: 'plum',
    icon: 'pocket',
    rewardLabel: '+1 Shield',
    description: 'Wide corner voids plus mid-wall pockets for swift knock-outs.',
  },
  {
    id: 'alley',
    title: 'Bank Alley',
    tag: 'ARENA',
    accent: 'cobalt',
    icon: 'pillar',
    rewardLabel: '+1 Chime',
    description: 'Twin stone pillars framing fast central corridors and a boost strip.',
  },
  {
    id: 'orbital',
    title: 'Orbital Ring',
    tag: 'ARENA',
    accent: 'sage',
    icon: 'orbit',
    rewardLabel: '+1 Guard',
    description: 'Central resonant bumper cluster ringed by harmonic chime pegs.',
  },
  {
    id: 'chime_gallery',
    title: 'Chime Gallery',
    tag: 'ARENA',
    accent: 'gold',
    icon: 'chime',
    rewardLabel: '+1 Shield',
    description: 'A musical scatter of speed-refreshing chimes with a launch lane.',
  },
];

export const VECTOR_ROUTE_MAP: Record<string, RouteOption> = Object.fromEntries(
  VECTOR_ROUTES.map((r) => [r.id, r])
);

export function getVectorUpgrade(id: string): UpgradeDef | undefined {
  return VECTOR_UPGRADE_MAP[id];
}

export function getVectorSynergyNote(candidate: UpgradeDef, ownedIds: readonly string[]): string | undefined {
  if (!ownedIds.length) return undefined;
  const ownedSet = new Set(ownedIds);
  const matches: string[] = [];

  for (const synId of candidate.synergies ?? []) {
    if (ownedSet.has(synId) && VECTOR_UPGRADE_MAP[synId]) {
      matches.push(VECTOR_UPGRADE_MAP[synId].name);
    }
  }
  if (matches.length === 0) {
    for (const id of ownedIds) {
      const owned = VECTOR_UPGRADE_MAP[id];
      if (owned?.synergies?.includes(candidate.id) && !matches.includes(owned.name)) {
        matches.push(owned.name);
      }
    }
  }
  if (matches.length === 0) return undefined;
  if (matches.length === 1) return `Pairs with ${matches[0]}`;
  return `Pairs with ${matches[0]} + ${matches[1]}`;
}

export function rollVectorDraft(ownedIds: readonly string[], rng: PRNG): UpgradeOffer[] {
  const ownedSet = new Set(ownedIds);
  const pool = VECTOR_UPGRADES.filter((u) => !ownedSet.has(u.id));
  if (pool.length === 0) return [];

  const shuffled = rng.shuffle(pool);
  const picked: UpgradeDef[] = [];

  if (ownedIds.length > 0 && shuffled.length > 3) {
    const synMatch = shuffled.find((u) => Boolean(getVectorSynergyNote(u, ownedIds)));
    if (synMatch) picked.push(synMatch);
  }

  for (const candidate of shuffled) {
    if (picked.length >= 3) break;
    if (!picked.some((p) => p.id === candidate.id)) {
      picked.push(candidate);
    }
  }

  return picked.map((u) => ({
    ...u,
    synergyNote: getVectorSynergyNote(u, ownedIds),
  }));
}

export function pickVectorRoutes(lastRoute: string | null, rng: PRNG): RouteOption[] {
  const filtered = lastRoute ? VECTOR_ROUTES.filter((r) => r.id !== lastRoute) : VECTOR_ROUTES;
  const pool = filtered.length >= 2 ? filtered : VECTOR_ROUTES;
  return rng.sample(pool, 2).map((r) => ({ ...r }));
}
