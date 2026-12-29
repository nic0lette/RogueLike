import type { PRNG } from '../../core/prng';
import type { RouteOption, UpgradeDef, UpgradeOffer } from '../../core/types';

export const LOOP_UPGRADES: UpgradeDef[] = [
  // ── 12 Originals ──────────────────────────────────────────────────────────
  {
    id: 'DOUBLE_KNOT',
    name: 'Double Knot',
    tagline: 'Catching 2+ foes sends an outer shockwave & pushback',
    description: 'Closing a loop around 2 or more foes unleashes a 96px shockwave that deals 1 dmg and knocks nearby outside foes back.',
    icon: 'wave',
    accent: 'terra',
    tag: 'BURST',
    kind: 'mod',
    synergies: ['MAGNET_LOOP', 'SHRINK_CRUSH', 'CHAIN_FUSE', 'GOLD_RUSH'],
  },
  {
    id: 'SHRINK_CRUSH',
    name: 'Shrink Crush',
    tagline: 'Caught foes slam inward; 2+ caught takes +1 crush dmg',
    description: 'Pulls surviving encircled foes toward the loop centroid. Catching 2+ deals +1 bonus crush damage.',
    icon: 'knot',
    accent: 'plum',
    tag: 'CRUSH',
    kind: 'mod',
    synergies: ['MAGNET_LOOP', 'DOUBLE_KNOT', 'TETHER_KNOT', 'FIGURE_EIGHT'],
  },
  {
    id: 'MAGNET_LOOP',
    name: 'Magnet Loop',
    tagline: 'Closing any loop pulls nearby foes inward',
    description: 'Pulls outside foes within 118px up to 40px toward the loop centroid, keeping them displaced on their turn.',
    icon: 'magnet',
    accent: 'cobalt',
    tag: 'PULL',
    kind: 'mod',
    synergies: ['DOUBLE_KNOT', 'SHRINK_CRUSH', 'INK_FENCE', 'VORTEX_CORE'],
  },
  {
    id: 'INK_FENCE',
    name: 'Ink Fence',
    tagline: 'Loop outline lingers 1 turn and zaps crossers',
    description: 'Leaves a dashed ink perimeter for 1 enemy turn that deals 1 damage whenever an enemy crosses its border.',
    icon: 'grid',
    accent: 'ochre',
    tag: 'TRAP',
    kind: 'mod',
    synergies: ['MAGNET_LOOP', 'VORTEX_CORE', 'INK_BLOT', 'CHAIN_FUSE'],
  },
  {
    id: 'ECHO_RING',
    name: 'Echo Ring',
    tagline: 'Previous loop snaps a 0.85× ghost echo next turn',
    description: 'Your last closed loop leaves a shrinking ghost ring that snaps for 1 damage right after your next stroke.',
    icon: 'echo',
    accent: 'sage',
    tag: 'ECHO',
    kind: 'mod',
    synergies: ['ECHO_WELL', 'TETHER_KNOT', 'CHAIN_FUSE', 'MAGNET_LOOP'],
  },
  {
    id: 'CHAIN_FUSE',
    name: 'Chain Fuse',
    tagline: 'Popped foes arc lightning up to 3 hops away',
    description: 'Defeating an enemy zaps the nearest living foe within 165px for 1 damage, chaining up to 3 hops per cascade.',
    icon: 'bolt',
    accent: 'gold',
    tag: 'ARC',
    kind: 'mod',
    synergies: ['SPLIT_SPARKS', 'GOLD_RUSH', 'DOUBLE_KNOT', 'TETHER_KNOT'],
  },
  {
    id: 'LONG_RIBBON',
    name: 'Long Ribbon',
    tagline: '680px ink budget & +180px Gold Pip refunds',
    description: 'Boosts your stroke ribbon from 460px to 680px and raises Gold Pip ink refunds from +120px to +180px.',
    icon: 'ribbon',
    accent: 'cobalt',
    tag: 'INK',
    kind: 'mod',
    synergies: ['FIGURE_EIGHT', 'PINBALL_RIM', 'CUT_THROUGH', 'GOLD_RUSH'],
  },
  {
    id: 'RUBBER_BAND',
    name: 'Rubber Band',
    tagline: 'Open strokes snap straight on contact (free if empty)',
    description: 'Releasing an open stroke snaps taut between start and end, knocking foes aside for 1 dmg. Missing in empty air is free.',
    icon: 'bounce',
    accent: 'terra',
    tag: 'SNAP',
    kind: 'mod',
    synergies: ['CUT_THROUGH', 'PINBALL_RIM', 'INK_FENCE', 'TETHER_KNOT'],
  },
  {
    id: 'BUBBLE_SHIELD',
    name: 'Bubble Shield',
    tagline: 'Looping yourself grants a 1-hit barrier',
    description: 'Close any loop around your green core to gain a protective ceramic barrier that blocks the next hit.',
    icon: 'shield',
    accent: 'sage',
    tag: 'GUARD',
    kind: 'mod',
    synergies: ['SNAP_BACK', 'INK_BLOT', 'SLIPSTREAM_HOP'],
  },
  {
    id: 'VORTEX_CORE',
    name: 'Vortex Core',
    tagline: 'Loop centroid leaves a pulling gravity well',
    description: 'Drops a plum vortex at your loop center that pulls nearby foes 38px inward before their next step.',
    icon: 'vortex',
    accent: 'plum',
    tag: 'WELL',
    kind: 'mod',
    synergies: ['ECHO_WELL', 'INK_FENCE', 'MAGNET_LOOP', 'INK_BLOT'],
  },
  {
    id: 'CUT_THROUGH',
    name: 'Cut Through',
    tagline: 'Draw through foes to slice them (return to start to cancel)',
    description: 'Deals 1 slice damage to every foe your ink stroke crosses. Return within 18px of your start without looping to cancel free.',
    icon: 'scissors',
    accent: 'terra',
    tag: 'SLICE',
    kind: 'mod',
    synergies: ['RUBBER_BAND', 'LONG_RIBBON', 'PINBALL_RIM', 'TETHER_KNOT'],
  },
  {
    id: 'SPLIT_SPARKS',
    name: 'Split Sparks',
    tagline: 'Caught foes fire sparks at 2 outside neighbors',
    description: 'Every encircled foe arcs sparks to up to 2 living foes outside the loop within 124px for 1 damage each.',
    icon: 'spark',
    accent: 'ochre',
    tag: 'SPARK',
    kind: 'mod',
    synergies: ['CHAIN_FUSE', 'DOUBLE_KNOT', 'GOLD_RUSH', 'FIGURE_EIGHT'],
  },

  // ── 8 New Horizontal Ink Toys ─────────────────────────────────────────────
  {
    id: 'FIGURE_EIGHT',
    name: 'Figure Eight',
    tagline: 'Self-crossing double loops deal +1 dmg in either lobe',
    description: 'Draw a figure-8 crossing loop to snare foes in either lobe for +1 bonus damage on top of normal loop damage.',
    icon: 'figure8',
    accent: 'plum',
    tag: 'LOBE',
    kind: 'mod',
    synergies: ['LONG_RIBBON', 'SHRINK_CRUSH', 'SPLIT_SPARKS', 'PINBALL_RIM'],
  },
  {
    id: 'TETHER_KNOT',
    name: 'Tether Knot',
    tagline: 'Caught foes link for 1 turn and share damage',
    description: 'Ties encircled foes together (or to the nearest foe) for 1 turn. Damaging one arcs 1 damage to its linked allies.',
    icon: 'chain',
    accent: 'cobalt',
    tag: 'LINK',
    kind: 'mod',
    synergies: ['CHAIN_FUSE', 'ECHO_RING', 'SHRINK_CRUSH', 'CUT_THROUGH'],
  },
  {
    id: 'INK_BLOT',
    name: 'Ink Blot',
    tagline: 'Hopping leaves a puddle that halves steps & stops Darts',
    description: 'Every hop spills a 2-turn ink puddle at your takeoff spot. Foes inside take half steps and Dart charges cancel.',
    icon: 'blot',
    accent: 'ochre',
    tag: 'SLOW',
    kind: 'mod',
    synergies: ['SLIPSTREAM_HOP', 'SNAP_BACK', 'INK_FENCE', 'VORTEX_CORE'],
  },
  {
    id: 'PINBALL_RIM',
    name: 'Pinball Rim',
    tagline: 'Brushing the arena wall refunds +90px ink & +1 rim dmg',
    description: 'Graze within 18px of any wall border to refund +90px ink once per stroke and empower that stroke with +1 rim damage.',
    icon: 'pinball',
    accent: 'gold',
    tag: 'RIM',
    kind: 'mod',
    synergies: ['LONG_RIBBON', 'FIGURE_EIGHT', 'RUBBER_BAND', 'CUT_THROUGH'],
  },
  {
    id: 'GOLD_RUSH',
    name: 'Gold Rush',
    tagline: 'Popping 3+ foes in one turn spawns a fresh Gold Pip',
    description: 'High-value chains keep the ink flowing: pop 3 or more enemies in a single turn to drop a bonus Gold Pip.',
    icon: 'gold',
    accent: 'gold',
    tag: 'PIP',
    kind: 'mod',
    synergies: ['CHAIN_FUSE', 'DOUBLE_KNOT', 'SPLIT_SPARKS', 'LONG_RIBBON'],
  },
  {
    id: 'SNAP_BACK',
    name: 'Snap Back',
    tagline: 'Catching foes around yourself hops you toward center',
    description: 'Close a loop enclosing both yourself and enemies to immediately blink safely toward the center away from threats.',
    icon: 'swap',
    accent: 'sage',
    tag: 'BLINK',
    kind: 'mod',
    synergies: ['BUBBLE_SHIELD', 'SLIPSTREAM_HOP', 'INK_BLOT'],
  },
  {
    id: 'SLIPSTREAM_HOP',
    name: 'Slipstream Hop',
    tagline: 'Hopping past enemies deals 1 slipstream dmg',
    description: 'Turn defensive hops into sweeping attacks: grazing enemies along your hop path deals 1 damage.',
    icon: 'dash',
    accent: 'sage',
    tag: 'GRAZE',
    kind: 'mod',
    synergies: ['INK_BLOT', 'SNAP_BACK', 'BUBBLE_SHIELD'],
  },
  {
    id: 'ECHO_WELL',
    name: 'Echo Well',
    tagline: 'Vortex Core or Echo Ring pulls nearby foes on spawn',
    description: 'Whenever a Vortex Core well or Echo Ring forms, it pulses a bonus 24px micro-pull on foes within 135px.',
    icon: 'star',
    accent: 'plum',
    tag: 'PULSE',
    kind: 'mod',
    synergies: ['VORTEX_CORE', 'ECHO_RING', 'MAGNET_LOOP', 'INK_FENCE'],
  },
];

export const LOOP_UPGRADE_IDS: string[] = LOOP_UPGRADES.map((u) => u.id);

export const LOOP_UPGRADE_MAP: Record<string, UpgradeDef> = Object.fromEntries(
  LOOP_UPGRADES.map((u) => [u.id, u])
);

export const LOOP_ROUTES: RouteOption[] = [
  {
    id: 'open_inkwell',
    title: 'Open Inkwell',
    tag: 'FLOW',
    accent: 'sage',
    icon: 'game_loop',
    rewardLabel: '2 Gold Pips',
    description: 'Wide open paper arena seeded with 2 Gold Pips for sweeping loops.',
  },
  {
    id: 'pillar_gallery',
    title: 'Pillar Gallery',
    tag: 'COVER',
    accent: 'cobalt',
    icon: 'pillar',
    rewardLabel: 'Blocks Charges',
    description: 'Smooth stone pillars interrupt Dart charges and Boss slam lanes.',
  },
  {
    id: 'chime_circle',
    title: 'Chime Circle',
    tag: 'RHYTHM',
    accent: 'gold',
    icon: 'chime',
    rewardLabel: '+80px Ink / Peg',
    description: 'Glowing chime pegs refund ribbon ink and sing when grazed.',
  },
  {
    id: 'twin_splitters',
    title: 'Twin Splitters',
    tag: 'CHAIN',
    accent: 'plum',
    icon: 'split',
    rewardLabel: '+1 HP on Clear',
    description: 'Clustered Splitters ideal for chain lightning. Restores 1 HP on clear.',
  },
];

export const LOOP_ROUTE_MAP: Record<string, RouteOption> = Object.fromEntries(
  LOOP_ROUTES.map((r) => [r.id, r])
);

export function rollLoopDraft(ownedIds: readonly string[], rng: PRNG): UpgradeOffer[] {
  const ownedSet = new Set(ownedIds);
  const available = LOOP_UPGRADES.filter((u) => !ownedSet.has(u.id));
  const pool = available.length >= 3 ? available.slice() : LOOP_UPGRADES.slice();

  const chosen: UpgradeOffer[] = [];
  const count = Math.min(3, pool.length);

  for (let i = 0; i < count; i++) {
    const picked = rng.weightedPick(pool, (candidate) => {
      let w = 1;
      const matches = (candidate.synergies ?? []).filter((sid) => ownedSet.has(sid)).length;
      if (matches > 0) w += 1.15 + Math.min(2, matches - 1) * 0.55;
      return w;
    });
    const idx = pool.indexOf(picked);
    if (idx >= 0) pool.splice(idx, 1);

    const matchedId = (picked.synergies ?? []).find((sid) => ownedSet.has(sid));
    const synergyNote = matchedId
      ? `Pairs with ${LOOP_UPGRADE_MAP[matchedId]?.name ?? matchedId.replace(/_/g, ' ')}`
      : undefined;

    chosen.push(synergyNote ? { ...picked, synergyNote } : { ...picked });
  }

  return chosen;
}

export function pickLoopRoutes(lastRoute: string | null, rng: PRNG): RouteOption[] {
  const candidates = LOOP_ROUTES.filter((r) => r.id !== lastRoute);
  const pool = candidates.length >= 2 ? candidates : LOOP_ROUTES;
  return rng.sample(pool, 2);
}
