// 18 pure horizontal upgrades for SLIDE — zero stat sticks, every mod alters rules.

export const UPGRADES = [
  {
    id: 'ICE_WAKE',
    name: 'Ice Wake',
    tag: 'ON STEP',
    glyph: 'ice',
    color: '#366899',
    rule: 'Tiles you step off freeze into Ice for 2 turns; shoved units slide until blocked.',
    synergies: ['SHOCKWAVE_WAIT', 'GRAPPLE_WAIT', 'CONDUCTIVE_GRID', 'CORNER_WRAP'],
  },
  {
    id: 'GRAPPLE_WAIT',
    name: 'Grapple Wait',
    tag: 'ON WAIT',
    glyph: 'grapple',
    color: '#366899',
    rule: 'Waiting pulls all units in your row & column 1 tile toward you.',
    synergies: ['SHOCKWAVE_WAIT', 'CROSS_SWAP', 'SPRING_FORGE', 'ICE_WAKE'],
  },
  {
    id: 'SHOCKWAVE_WAIT',
    name: 'Shockwave Wait',
    tag: 'ON WAIT',
    glyph: 'repulse',
    color: '#D99B26',
    rule: 'Waiting shoves all 4 orthogonal neighbors outward 1 tile.',
    synergies: ['ICE_WAKE', 'NEWTON_CRADLE', 'OBELISK_DROP', 'PINBALL_WALL'],
  },
  {
    id: 'VAULT_LEAP',
    name: 'Vault Leap',
    tag: 'MOVE',
    glyph: 'vault',
    color: '#366899',
    rule: 'Tap behind an adjacent unit to leap over it, shoving it into your old tile.',
    synergies: ['RECOIL_STEP', 'REDIRECT_BEAM', 'ECHO_BLOCK', 'HOOK_STEP'],
  },
  {
    id: 'NEWTON_CRADLE',
    name: 'Newton Cradle',
    tag: 'ON SHOVE',
    glyph: 'newton',
    color: '#D95D39',
    rule: 'Shoving a unit into another transfers momentum down the line, damaging each.',
    synergies: ['SHOCKWAVE_WAIT', 'CHAIN_BLAST', 'CONDUCTIVE_GRID', 'PINBALL_WALL'],
  },
  {
    id: 'SIDE_PLOW',
    name: 'Side Plow',
    tag: 'ON STEP',
    glyph: 'plow',
    color: '#D95D39',
    rule: 'Stepping forward shoves enemies on your immediate flanks outward.',
    synergies: ['ICE_WAKE', 'NEWTON_CRADLE', 'ECHO_BLOCK', 'CHAIN_BLAST'],
  },
  {
    id: 'CONDUCTIVE_GRID',
    name: 'Conductive Grid',
    tag: 'TILE',
    glyph: 'bolt',
    color: '#D99B26',
    rule: 'Collisions electrify the tile; colliding/stepping on one zaps ALL Electrified tiles once.',
    synergies: ['ICE_WAKE', 'NEWTON_CRADLE', 'PINBALL_WALL', 'SPRING_FORGE'],
  },
  {
    id: 'ECHO_BLOCK',
    name: 'Echo Block',
    tag: 'ON STEP',
    glyph: 'block',
    color: '#3D8361',
    rule: 'Leaving a tile spawns a 1-turn solid Echo Block (cover & slam wall).',
    synergies: ['SIDE_PLOW', 'PINBALL_WALL', 'REDIRECT_BEAM', 'VAULT_LEAP'],
  },
  {
    id: 'CORNER_WRAP',
    name: 'Corner Wrap',
    tag: 'ON COLLISION',
    glyph: 'wrap',
    color: '#366899',
    rule: 'Shoving a unit into an outer edge wraps it to the opposite edge.',
    synergies: ['ICE_WAKE', 'NEWTON_CRADLE', 'HOOK_STEP', 'SPRING_FORGE'],
  },
  {
    id: 'SWAP_DIAG',
    name: 'Swap Diag',
    tag: 'MOVE',
    glyph: 'diag',
    color: '#D99B26',
    rule: 'Tap any diagonal enemy to swap places with it.',
    synergies: ['REDIRECT_BEAM', 'CROSS_SWAP', 'ECHO_BLOCK', 'SPRING_FORGE'],
  },
  {
    id: 'RECOIL_STEP',
    name: 'Recoil Step',
    tag: 'ON SHOVE',
    glyph: 'recoil',
    color: '#D95D39',
    rule: 'After shoving a unit, you hop 1 tile backward automatically if open.',
    synergies: ['VAULT_LEAP', 'HOOK_STEP', 'SPRING_FORGE', 'ICE_WAKE'],
  },
  {
    id: 'PINBALL_WALL',
    name: 'Pinball Wall',
    tag: 'ON COLLISION',
    glyph: 'bounce',
    color: '#D95D39',
    rule: 'Units slammed into walls/pillars bounce 1 tile back.',
    synergies: ['NEWTON_CRADLE', 'OBELISK_DROP', 'ECHO_BLOCK', 'CONDUCTIVE_GRID'],
  },
  {
    id: 'OBELISK_DROP',
    name: 'Obelisk Drop',
    tag: 'ON CLEAR',
    glyph: 'obelisk',
    color: '#3D8361',
    rule: 'Defeated enemies leave a 2-turn solid Obelisk (slam wall & cover).',
    synergies: ['PINBALL_WALL', 'SHOCKWAVE_WAIT', 'NEWTON_CRADLE', 'CHAIN_BLAST'],
  },
  {
    id: 'CHAIN_BLAST',
    name: 'Chain Blast',
    tag: 'ON CLEAR',
    glyph: 'domino',
    color: '#D95D39',
    rule: 'Enemies killed by Collision shove all 4 orthogonal neighbors outward.',
    synergies: ['NEWTON_CRADLE', 'OBELISK_DROP', 'CONDUCTIVE_GRID', 'SIDE_PLOW'],
  },
  {
    id: 'HOOK_STEP',
    name: 'Hook Step',
    tag: 'ON STEP',
    glyph: 'hook',
    color: '#366899',
    rule: 'Stepping away from an adjacent enemy drags it 1 tile behind you.',
    synergies: ['ICE_WAKE', 'CORNER_WRAP', 'RECOIL_STEP', 'SPRING_FORGE'],
  },
  {
    id: 'CROSS_SWAP',
    name: 'Cross Swap',
    tag: 'ON WAIT',
    glyph: 'rotate',
    color: '#D99B26',
    rule: 'Waiting rotates all 4 orthogonal neighbors 90° clockwise around you.',
    synergies: ['GRAPPLE_WAIT', 'REDIRECT_BEAM', 'SHOCKWAVE_WAIT', 'SWAP_DIAG'],
  },
  {
    id: 'SPRING_FORGE',
    name: 'Spring Forge',
    tag: 'TILE',
    glyph: 'spring',
    color: '#3D8361',
    rule: 'Waiting turns your tile into a permanent Spring Pad (launches units 2 tiles).',
    synergies: ['GRAPPLE_WAIT', 'HOOK_STEP', 'CORNER_WRAP', 'CONDUCTIVE_GRID'],
  },
  {
    id: 'REDIRECT_BEAM',
    name: 'Redirect Beam',
    tag: 'DEFENSE',
    glyph: 'redirect',
    color: '#366899',
    rule: 'Shoving a telegraphing enemy rotates its attack 90° clockwise.',
    synergies: ['CROSS_SWAP', 'SWAP_DIAG', 'VAULT_LEAP', 'ECHO_BLOCK'],
  },
];

export const UPGRADE_MAP = Object.fromEntries(UPGRADES.map((u) => [u.id, u]));

export function getSynergyNote(candidate, ownedIds = []) {
  if (!candidate || !ownedIds || !ownedIds.length) return null;
  const ownedSet = new Set(ownedIds);
  for (const sid of candidate.synergies || []) {
    if (ownedSet.has(sid) && UPGRADE_MAP[sid]) {
      return `Synergy with ${UPGRADE_MAP[sid].name}`;
    }
  }
  for (const oid of ownedIds) {
    const owned = UPGRADE_MAP[oid];
    if (owned && (owned.synergies || []).includes(candidate.id)) {
      return `Synergy with ${owned.name}`;
    }
  }
  return null;
}
