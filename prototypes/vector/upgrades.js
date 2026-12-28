// 24 pure horizontal upgrades for VECTOR (no flat stat sticks).
// Every upgrade modifies arena physics, launch rules, collision reactions, or rest effects.

export const UPGRADES = [
  {
    id: 'BUMPER_WAKE',
    name: 'Bumper Wake',
    tag: '[ON BOUNCE]',
    glyph: 'bounce',
    color: '#D95D39',
    rule: 'First wall bounce leaves a temporary elastic bumper for 2 turns.',
    synergies: ['BANK_PULSE', 'CUSHION_GUARD', 'SPIKE_WALLS', 'RICOCHET_ECHO', 'SLINGSHOT_TETHER'],
  },
  {
    id: 'MAGNETIC_REST',
    name: 'Magnetic Rest',
    tag: '[ON REST]',
    glyph: 'magnet',
    color: '#D99B26',
    rule: 'Stopping pulls nearby enemies inward, causing collisions.',
    synergies: ['DOMINO_FUSE', 'STATIC_TRAIL', 'GRAVITY_SINK', 'LINK_ARC', 'BOOMERANG_REST'],
  },
  {
    id: 'REPULSOR_HALO',
    name: 'Repulsor Halo',
    tag: '[ON REST]',
    glyph: 'repulse',
    color: '#D99B26',
    rule: 'Stopping blasts adjacent enemies outward into walls/hazards.',
    synergies: ['SPIKE_WALLS', 'POCKET_WARP', 'DOMINO_FUSE', 'WALL_MAGNET', 'STATIC_TRAIL'],
  },
  {
    id: 'GHOST_TWIN',
    name: 'Ghost Twin',
    tag: '[LAUNCH]',
    glyph: 'twin',
    color: '#366899',
    rule: 'Also fires a mirrored ghost striker at opposite horizontal angle.',
    synergies: ['SPLITTER_ORBS', 'LINK_ARC', 'DOMINO_FUSE', 'STATIC_TRAIL', 'PINATA_SPLIT'],
  },
  {
    id: 'DOMINO_FUSE',
    name: 'Domino Fuse',
    tag: '[ON COLLISION]',
    glyph: 'domino',
    color: '#D95D39',
    rule: 'Enemy-to-enemy crashes deal bonus shock & arc damage.',
    synergies: ['MAGNETIC_REST', 'GRAVITY_SINK', 'PINATA_SPLIT', 'SLINGSHOT_TETHER', 'REPULSOR_HALO'],
  },
  {
    id: 'POCKET_WARP',
    name: 'Pocket Warp',
    tag: '[ARENA]',
    glyph: 'warp',
    color: '#3D8361',
    rule: 'Corner zones warp your striker out the opposite corner at boosted speed.',
    synergies: ['BANK_PULSE', 'PHASE_BANK', 'WALL_MAGNET', 'CUSHION_GUARD', 'REPULSOR_HALO'],
  },
  {
    id: 'SPLITTER_ORBS',
    name: 'Splitter Orbs',
    tag: '[ON IMPACT]',
    glyph: 'split',
    color: '#366899',
    rule: 'First hit spawns 2 perpendicular mini-orbs that also ricochet.',
    synergies: ['GHOST_TWIN', 'DOMINO_FUSE', 'PINATA_SPLIT', 'RICOCHET_ECHO', 'LINK_ARC'],
  },
  {
    id: 'STATIC_TRAIL',
    name: 'Static Trail',
    tag: '[TRAIL]',
    glyph: 'trail',
    color: '#D99B26',
    rule: 'Launch path stays charged 1 turn; enemies pushed across it get jolted.',
    synergies: ['MAGNETIC_REST', 'REPULSOR_HALO', 'DRAFTING_WAKE', 'BOOMERANG_REST', 'ANCHOR_TETHER'],
  },
  {
    id: 'PHASE_BANK',
    name: 'Phase Bank',
    tag: '[ON BOUNCE]',
    glyph: 'phase',
    color: '#D95D39',
    rule: 'After 1 wall bounce, your striker slices through enemies without slowing.',
    synergies: ['SECOND_WIND', 'LINK_ARC', 'DRAFTING_WAKE', 'BANK_PULSE', 'POCKET_WARP'],
  },
  {
    id: 'AFTERIMAGE',
    name: 'Afterimage',
    tag: '[LAUNCH]',
    glyph: 'decoy',
    color: '#366899',
    rule: 'Leaves a solid decoy disc at your start spot for 1 turn.',
    synergies: ['BUMPER_WAKE', 'SWAP_CAROM', 'SLINGSHOT_TETHER', 'REPULSOR_HALO', 'STATIC_TRAIL'],
  },
  {
    id: 'ANCHOR_TETHER',
    name: 'Anchor Tether',
    tag: '[ON IMPACT]',
    glyph: 'tether',
    color: '#366899',
    rule: 'Tethers first enemy hit; stopping yanks it toward you.',
    synergies: ['STATIC_TRAIL', 'DOMINO_FUSE', 'BOOMERANG_REST', 'LINK_ARC', 'MAGNETIC_REST'],
  },
  {
    id: 'GRAVITY_SINK',
    name: 'Gravity Sink',
    tag: '[ON CLEAR]',
    glyph: 'well',
    color: '#3D8361',
    rule: 'Defeated enemies leave a 1-turn gravity well pulling neighbors inward.',
    synergies: ['DOMINO_FUSE', 'SECOND_WIND', 'PINATA_SPLIT', 'MAGNETIC_REST', 'STATIC_TRAIL'],
  },
  {
    id: 'BANK_PULSE',
    name: 'Bank Pulse',
    tag: '[ON BOUNCE]',
    glyph: 'pulse',
    color: '#D95D39',
    rule: 'Each wall bounce charges a radial shockwave discharged on next impact.',
    synergies: ['BUMPER_WAKE', 'RICOCHET_ECHO', 'WALL_MAGNET', 'POCKET_WARP', 'SPIKE_WALLS'],
  },
  {
    id: 'CUSHION_GUARD',
    name: 'Cushion Guard',
    tag: '[ON BOUNCE]',
    glyph: 'shield',
    color: '#D95D39',
    rule: 'Ending a shot after 2+ wall bounces restores 1 Guard ring (max 2 per stage).',
    synergies: ['BUMPER_WAKE', 'POCKET_WARP', 'RICOCHET_ECHO', 'PHASE_BANK', 'SECOND_WIND'],
  },
  {
    id: 'SWAP_CAROM',
    name: 'Swap Carom',
    tag: '[ON BOUNCE]',
    glyph: 'swap',
    color: '#D95D39',
    rule: 'After a wall bounce, first enemy hit swaps places with your striker.',
    synergies: ['AFTERIMAGE', 'REPULSOR_HALO', 'MAGNETIC_REST', 'BOOMERANG_REST', 'ANCHOR_TETHER'],
  },
  {
    id: 'LINK_ARC',
    name: 'Link Arc',
    tag: '[ON IMPACT]',
    glyph: 'link',
    color: '#366899',
    rule: 'Enemies hit in the same turn link; knocking one pulls the others.',
    synergies: ['DOMINO_FUSE', 'PHASE_BANK', 'DRAFTING_WAKE', 'GHOST_TWIN', 'SPLITTER_ORBS'],
  },
  {
    id: 'SPIKE_WALLS',
    name: 'Spike Walls',
    tag: '[ON COLLISION]',
    glyph: 'spike',
    color: '#D95D39',
    rule: 'Enemies slammed into outer walls rebound and lose next intent (stunned).',
    synergies: ['REPULSOR_HALO', 'WALL_MAGNET', 'BANK_PULSE', 'BUMPER_WAKE', 'DOMINO_FUSE'],
  },
  {
    id: 'SECOND_WIND',
    name: 'Second Wind',
    tag: '[ON CLEAR]',
    glyph: 'refresh',
    color: '#3D8361',
    rule: 'Defeating an enemy mid-shot refreshes striker speed once per turn.',
    synergies: ['PHASE_BANK', 'GRAVITY_SINK', 'PINATA_SPLIT', 'CUSHION_GUARD', 'DRAFTING_WAKE'],
  },
  // --- 6 New v2 Toy-Box Spectacle Upgrades ---
  {
    id: 'RICOCHET_ECHO',
    name: 'Ricochet Echo',
    tag: '[ON BOUNCE]',
    glyph: 'pulse',
    color: '#366899',
    rule: 'Every 3rd bounce releases a gentle chime orb toward the nearest foe.',
    synergies: ['BUMPER_WAKE', 'BANK_PULSE', 'SPLITTER_ORBS', 'WALL_MAGNET', 'CUSHION_GUARD'],
  },
  {
    id: 'PINATA_SPLIT',
    name: 'Piñata Split',
    tag: '[ON CLEAR]',
    glyph: 'split',
    color: '#D99B26',
    rule: 'Defeated foes burst into 2 pinball beads that ricochet across the table.',
    synergies: ['DOMINO_FUSE', 'SPLITTER_ORBS', 'GRAVITY_SINK', 'SECOND_WIND', 'GHOST_TWIN'],
  },
  {
    id: 'SLINGSHOT_TETHER',
    name: 'Slingshot Tether',
    tag: '[LAUNCH]',
    glyph: 'tether',
    color: '#3D8361',
    rule: 'Launching nudges the nearest bumper loose like a drifting puck for 1 turn.',
    synergies: ['BUMPER_WAKE', 'AFTERIMAGE', 'DOMINO_FUSE', 'DRAFTING_WAKE', 'WALL_MAGNET'],
  },
  {
    id: 'BOOMERANG_REST',
    name: 'Boomerang Rest',
    tag: '[ON REST]',
    glyph: 'refresh',
    color: '#366899',
    rule: 'After stopping, reels back a short arc, sweeping nearby foes along the line.',
    synergies: ['MAGNETIC_REST', 'STATIC_TRAIL', 'ANCHOR_TETHER', 'DRAFTING_WAKE', 'SWAP_CAROM'],
  },
  {
    id: 'WALL_MAGNET',
    name: 'Wall Magnet',
    tag: '[ON BOUNCE]',
    glyph: 'magnet',
    color: '#D95D39',
    rule: 'Wall bounces nudge nearby foes sideways toward the closest corner void.',
    synergies: ['POCKET_WARP', 'RICOCHET_ECHO', 'BANK_PULSE', 'REPULSOR_HALO', 'SPIKE_WALLS'],
  },
  {
    id: 'DRAFTING_WAKE',
    name: 'Drafting Wake',
    tag: '[TRAIL]',
    glyph: 'trail',
    color: '#3D8361',
    rule: 'Fast passes near foes pull them gently into your slipstream.',
    synergies: ['PHASE_BANK', 'STATIC_TRAIL', 'BOOMERANG_REST', 'SLINGSHOT_TETHER', 'SECOND_WIND'],
  },
];

export const UPGRADE_MAP = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));

/**
 * Return a short synergy label when candidate pairs with any already-owned upgrade.
 * Returns null if no synergy matches.
 */
export function getSynergyNote(candidate, ownedIds = []) {
  if (!candidate || !ownedIds || ownedIds.length === 0) return null;
  const ownedSet = new Set(ownedIds);
  const matches = [];
  for (const synId of candidate.synergies || []) {
    if (ownedSet.has(synId) && UPGRADE_MAP[synId]) {
      matches.push(UPGRADE_MAP[synId].name);
    }
  }
  if (matches.length === 0) {
    // Also check reverse references for completeness
    for (const id of ownedIds) {
      const owned = UPGRADE_MAP[id];
      if (owned && (owned.synergies || []).includes(candidate.id)) {
        matches.push(owned.name);
      }
    }
  }
  if (matches.length === 0) return null;
  if (matches.length === 1) return `Pairs with ${matches[0]}`;
  return `Pairs with ${matches[0]} + ${matches[1]}`;
}
