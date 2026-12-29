import type { PRNG } from '../../core/prng';
import type { RouteOption, UpgradeDef, UpgradeOffer } from '../../core/types';

// Curated Turn-1 starter pool so Stage 1 immediately showcases VECTOR's physics-mod identity.
export const STARTER_VECTOR_MODS: string[] = [
  'SPLITTER_ORBS',
  'BANK_PULSE',
  'ECHO_PUCK',
  'PINBALL_COIL',
  'EMBER_TRAIL',
  'WARP_WALLS',
  'SNAP_TETHER',
  'DOMINO_FUSE',
];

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
    description:
      'A golden ceramic satellite orbits your striker during shots, reel-backs, and rest settles, knocking nearby enemies aside for 1 dmg. Links foes and triggers Snap Tether.',
    icon: 'orbit',
    accent: 'sage',
    tag: 'ORBIT',
    kind: 'mod',
    synergies: ['PHASE_BANK', 'SECOND_WIND', 'DRAFTING_WAKE', 'SNAP_TETHER'],
  },
  {
    id: 'WALL_BEAM',
    name: 'Wall Beam',
    tagline: 'Wall bounces and Warp Walls fire a beam across the board.',
    description:
      'Every outer wall bounce and Warp Walls portal wrap slices a ceramic beam across the arena for 1 dmg. Echo Puck and Ghost Twin bounces also fire bonus beams.',
    icon: 'beam',
    accent: 'ochre',
    tag: 'BOUNCE',
    kind: 'mod',
    synergies: ['WARP_WALLS', 'BANK_PULSE', 'ECHO_PUCK', 'RICOCHET_ECHO'],
  },
  {
    id: 'WARP_WALLS',
    name: 'Warp Walls',
    tagline: 'Side walls wrap your striker to the opposite edge.',
    description:
      'Side rails act as horizontal portals (up to 4 wraps per shot) for your striker, Echo Puck, and Ghost Twin. Pairs directly with Wall Beam to fire full-width Portal Beams.',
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
    description:
      'Bouncing off elastic bumpers boosts speed and fires a radial shockwave (1 dmg to nearby foes). Echo Puck and Ghost Twin also trigger smaller bumper coil pops.',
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
    description:
      'Hits from your striker, secondary orbs, Moon Orbit, and Domino Fuse zap the nearest other enemy within 175px for 1 dmg, tug it inward, and mark it linked.',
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
    description:
      'Launches a trailing copy along your launch vector that power-hits on fast or banked impacts, wraps through Warp Walls, drops Ember mines, and triggers bumper/tether mods.',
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
    description:
      'Drops ceramic mines along your striker path, Boomerang reel-back, and Echo/Ghost trails. Mines persist across turns and detonate for 1 dmg against sliding, stepping, or charging foes.',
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
    description:
      'Gliding swiftly past enemies pulls them toward your slipstream—even during Boomerang reel-backs—setting up domino crashes, Ember detonations, and pocket funnels.',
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
    description:
      'When your shot settles, blasts enemies within 130px outward and deals 1 dmg at close range. If you also own Magnetic Rest, triggers a 2-beat Pull → Blast Slam-Nova!',
    icon: 'wave',
    accent: 'ochre',
    tag: 'REST',
    kind: 'mod',
    synergies: ['SPIKE_WALLS', 'DOMINO_FUSE', 'EMBER_TRAIL', 'MAGNETIC_REST'],
  },

  // --- 15 VECTOR Stars ---
  {
    id: 'BUMPER_WAKE',
    name: 'Bumper Wake',
    tagline: 'First wall bounce leaves a temporary elastic bumper for 2 turns.',
    description:
      'Spawns a temporary ochre bumper near your first valid wall bounce that lasts for 2 full future turns. Expands Pinball Coil, Bank Pulse, and Cushion Guard setups.',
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
    description:
      'Pulls foes within 165px inward when you stop—keeping a safe buffer outside enemy contact range. Owning Repulsor Halo upgrades this into a 2-beat Pull → Blast Slam-Nova!',
    icon: 'magnet',
    accent: 'ochre',
    tag: 'REST',
    kind: 'mod',
    synergies: ['DOMINO_FUSE', 'EMBER_TRAIL', 'GRAVITY_SINK', 'REPULSOR_HALO'],
  },
  {
    id: 'GHOST_TWIN',
    name: 'Ghost Twin',
    tagline: 'Also launches a mirrored twin striker at opposite horizontal angle.',
    description:
      'Fires a cobalt mirror twin alongside your shot (fanning cleanly on vertical launches). Inherits Warp Walls, Wall Beam, Ember Trail, Pinball Coil, and Split triggers.',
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
    description:
      'Enemy collisions deal 2 dmg each and detonate an 84px shockwave for 1 dmg to neighbors. Fires Snap Tether on impact for huge chain reactions.',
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
    description:
      'Splits off 2 angled mini-orbs on your striker’s first wall, obstacle, or enemy hit (biased away from rails). Triggers Snap Tether on impact.',
    icon: 'split',
    accent: 'cobalt',
    tag: 'SPLIT',
    kind: 'mod',
    synergies: ['GHOST_TWIN', 'RICOCHET_ECHO', 'SNAP_TETHER', 'PINATA_SPLIT'],
  },
  {
    id: 'PHASE_BANK',
    name: 'Phase Bank',
    tagline: 'After 1 wall or bumper bounce, slice through enemies at full speed.',
    description:
      'Once you bank off any wall, bumper, or pillar, your striker slices straight through enemies without losing momentum and gains a +10% speed surge on each slice.',
    icon: 'dash',
    accent: 'terra',
    tag: 'BOUNCE',
    kind: 'mod',
    synergies: ['SECOND_WIND', 'DRAFTING_WAKE', 'MOON_ORBIT', 'WARP_WALLS'],
  },
  {
    id: 'GRAVITY_SINK',
    name: 'Gravity Sink',
    tagline: 'Defeated enemies leave a gravity well pulling neighbors inward through next turn.',
    description:
      'Every KO creates a plum gravity well that pulls nearby foes inward immediately and persists through the entire following turn, feeding Domino Fuse and Void Pockets.',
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
    description:
      'Walls, bumpers, and pillars charge up to 3 pulse rings. Your next enemy impact unleashes a scaled shockwave (2 dmg at 3 charges) that knocks surrounding foes outward.',
    icon: 'pulse',
    accent: 'terra',
    tag: 'BOUNCE',
    kind: 'mod',
    synergies: ['PINBALL_COIL', 'BUMPER_WAKE', 'WALL_BEAM', 'RICOCHET_ECHO'],
  },
  {
    id: 'CUSHION_GUARD',
    name: 'Cushion Guard',
    tagline: 'Ending a shot after 2+ wall or bumper bounces grants +1 Guard.',
    description:
      'Rewards pinball control: finishing a turn with 2 or more wall, bumper, or pillar bounces grants +1 temporary Guard ring (up to 1 Guard, max 2 times per stage).',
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
    description:
      'Any damage source (striker, orbs, beams, tethers, embers, gems) links surviving foes for the turn. Knocking one linked enemy tugs every other linked enemy toward it.',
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
    description:
      'Lowers the wall-slam speed threshold and upgrades rail slams to 2 dmg. Non-bosses are stunned immediately—canceling their action this very turn—and bosses lose 1 shield.',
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
    description:
      'Triggers after collision bounce so your striker surges forward at high speed instead of stalling—even relaunching toward the nearest foe if a pocket KO ends your roll.',
    icon: 'spark',
    accent: 'sage',
    tag: 'KO',
    kind: 'mod',
    synergies: ['PHASE_BANK', 'MOON_ORBIT', 'GRAVITY_SINK', 'CUSHION_GUARD'],
  },
  {
    id: 'RICOCHET_ECHO',
    name: 'Ricochet Echo',
    tagline: 'Every 3rd bounce fires a homing chime orb that curves into foes.',
    description:
      'Every 3rd striker bounce (and 4th Echo/Ghost bounce) launches a golden chime orb that smoothly steers toward the nearest enemy for reliable follow-up hits.',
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
    description:
      'Every KO scatters 2 lively ochre beads across the arena. Post-shot beads continue bouncing during rest settles until they stop or clear the room.',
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
    description:
      'Pulls your striker partway back toward its launch spot along a curved arc, knocking aside nearby foes while firing Drafting Wake, Ember Trail, and Moon Orbit.',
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
    rewardLabel: '+1 HP',
    description: 'Wide corner voids plus mid-wall pockets for swift knock-outs.',
  },
  {
    id: 'alley',
    title: 'Bank Alley',
    tag: 'ARENA',
    accent: 'cobalt',
    icon: 'pillar',
    rewardLabel: '+Gem & Chime',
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
    rewardLabel: '+1 HP',
    description: 'A musical scatter of speed-refreshing chimes with a launch lane.',
  },
];

export const VECTOR_ROUTE_MAP: Record<string, RouteOption> = Object.fromEntries(
  VECTOR_ROUTES.map((r) => [r.id, r])
);

export function getVectorUpgrade(id: string): UpgradeDef | undefined {
  return VECTOR_UPGRADE_MAP[id];
}

function getSynergyMatches(candidate: UpgradeDef, ownedIds: readonly string[]): string[] {
  if (!ownedIds.length) return [];
  const ownedSet = new Set(ownedIds);
  const matches: string[] = [];

  for (const synId of candidate.synergies ?? []) {
    if (ownedSet.has(synId) && VECTOR_UPGRADE_MAP[synId] && !matches.includes(VECTOR_UPGRADE_MAP[synId].name)) {
      matches.push(VECTOR_UPGRADE_MAP[synId].name);
    }
  }
  for (const id of ownedIds) {
    const owned = VECTOR_UPGRADE_MAP[id];
    if (owned?.synergies?.includes(candidate.id) && !matches.includes(owned.name)) {
      matches.push(owned.name);
    }
  }
  return matches;
}

export function getVectorSynergyNote(candidate: UpgradeDef, ownedIds: readonly string[]): string | undefined {
  const matches = getSynergyMatches(candidate, ownedIds);
  if (matches.length === 0) return undefined;
  if (matches.length === 1) return `Pairs with ${matches[0]}`;
  return `Pairs with ${matches[0]} + ${matches[1]}`;
}

export function rollVectorDraft(ownedIds: readonly string[], rng: PRNG): UpgradeOffer[] {
  const ownedSet = new Set(ownedIds);
  const remaining = VECTOR_UPGRADES.filter((u) => !ownedSet.has(u.id));
  if (remaining.length === 0) return [];

  const picked: UpgradeDef[] = [];
  const pool = [...remaining];

  while (picked.length < 3 && pool.length > 0) {
    const weights = pool.map((u) => {
      const matches = getSynergyMatches(u, ownedIds).length;
      return 1 + matches * 2.5;
    });
    const total = weights.reduce((acc, w) => acc + w, 0);
    let r = rng.float(0, total);
    let idx = pool.length - 1;
    for (let i = 0; i < pool.length; i++) {
      r -= weights[i];
      if (r <= 0) {
        idx = i;
        break;
      }
    }
    const [chosen] = pool.splice(idx, 1);
    picked.push(chosen);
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
