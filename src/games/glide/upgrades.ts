import type { PRNG } from '../../core/prng';
import type { RouteOption, UpgradeDef, UpgradeOffer } from '../../core/types';

export const WAIT_PULSE_MODS = [
  'SHOCKWAVE_WAIT',
  'CROSS_SWAP',
  'GRAPPLE_WAIT',
  'SPRING_FORGE',
] as const;

export const STARTER_GLIDE_MODS: string[] = [
  'BULLDOZE',
  'PIERCE',
  'SHOCKWAVE_WAIT',
  'WAKE_WAVE',
  'CHAIN_POP',
  'NEWTON_CRADLE',
  'CLONE_SHADOW',
  'GRAPPLE_WAIT',
];

// 18 pure horizontal rule-altering mods:
// 9 GLIDE stars + 9 SLIDE kinetic imports.
export const GLIDE_UPGRADES: UpgradeDef[] = [
  // ── GLIDE stars (9) ─────────────────────────────────────────
  {
    id: 'PIERCE',
    name: 'Pierce',
    tagline: 'Keep sliding straight through popped foes.',
    icon: 'pierce',
    accent: 'sage',
    tag: 'FLOW',
    kind: 'mod',
    synergies: ['WAKE_WAVE', 'TRAIL_BOMBS', 'BULLDOZE', 'WRAP_BOARD'],
    description:
      'Defeating an enemy mid-slide does not stop your momentum. You cleave right through into the next tile for multi-KO chains.',
  },
  {
    id: 'BULLDOZE',
    name: 'Bulldoze',
    tagline: 'Every bump shoves 1×1 foes to the wall for CRUSH! or VOID KO!.',
    icon: 'bulldoze',
    accent: 'terra',
    tag: 'SHOVE',
    kind: 'mod',
    synergies: ['NEWTON_CRADLE', 'PINBALL_WALL', 'OBELISK_DROP', 'PIERCE'],
    description:
      'Even short 1–2 tile bumps launch 1×1 foes straight across the board until they hit a wall, unit, pillar, or Void Pit.',
  },
  {
    id: 'WAKE_WAVE',
    name: 'Wake Wave',
    tagline: 'Sliding sweeps both adjacent flank tiles for 1 dmg.',
    icon: 'wake',
    accent: 'cobalt',
    tag: 'SWEEP',
    kind: 'mod',
    synergies: ['PIERCE', 'WRAP_BOARD', 'CLONE_SHADOW', 'CONDUCTIVE_GRID'],
    description:
      'As you slide across a lane, each tile you enter slashes the two perpendicular neighbor tiles once per enemy per turn.',
  },
  {
    id: 'TRAIL_BOMBS',
    name: 'Trail Bombs',
    tagline: 'Tiles you leave drop 2-turn cross-blast timer bombs.',
    icon: 'bomb',
    accent: 'terra',
    tag: 'TRAP',
    kind: 'mod',
    synergies: ['PIERCE', 'SWAP_STEP', 'MAGNET_LAND', 'SPRING_FORGE'],
    description:
      'Every tile vacated during your slide plants a mini bomb that ticks down for 2 turns before exploding in a 4-way cross blast.',
  },
  {
    id: 'CLONE_SHADOW',
    name: 'Shadow Echo',
    tagline: 'A shadow echo slides the opposite direction with you.',
    icon: 'clone',
    accent: 'sage',
    tag: 'ECHO',
    kind: 'mod',
    synergies: ['WRAP_BOARD', 'WAKE_WAVE', 'PIERCE', 'CHAIN_POP'],
    description:
      'Whenever you slide, a ghostly duplicate launches from your start tile in the opposite direction, deflecting and triggering Pierce & Wake.',
  },
  {
    id: 'WRAP_BOARD',
    name: 'Wrap Board',
    tagline: 'Outer edges wrap your slide to the opposite side.',
    icon: 'warp',
    accent: 'gold',
    tag: 'PORTAL',
    kind: 'mod',
    synergies: ['CLONE_SHADOW', 'WAKE_WAVE', 'PIERCE', 'CONDUCTIVE_GRID'],
    description:
      'Sliding into an open outer border portals you seamlessly onto the opposite edge, building massive 3+ tile momentum slams.',
  },
  {
    id: 'CHAIN_POP',
    name: 'Chain Pop',
    tagline: 'Popped foes detonate a 4-way cross blast (1 dmg).',
    icon: 'chain',
    accent: 'ochre',
    tag: 'CASCADE',
    kind: 'mod',
    synergies: ['CLONE_SHADOW', 'NEWTON_CRADLE', 'CONDUCTIVE_GRID', 'TRAIL_BOMBS'],
    description:
      'Every defeated enemy blasts all 4 orthogonal adjacent tiles for 1 damage, triggering Pop Crystals and domino knockouts.',
  },
  {
    id: 'SWAP_STEP',
    name: 'Swap Step',
    tagline: '1-tile bumps swap places cleanly with 1×1 foes (+1 dmg).',
    icon: 'swap',
    accent: 'plum',
    tag: 'TRICK',
    kind: 'mod',
    synergies: ['TRAIL_BOMBS', 'REDIRECT_BEAM', 'CROSS_SWAP', 'SPRING_FORGE'],
    description:
      'When colliding with an adjacent 1×1 foe on your very first step, you trade places, deal 1 dmg, and drop them on Cracks or Springs.',
  },
  {
    id: 'MAGNET_LAND',
    name: 'Magnet Land',
    tagline: 'Landing pulls nearby 1×1 foes (dist 2–3) 1 tile closer.',
    icon: 'magnet',
    accent: 'cobalt',
    tag: 'PULL',
    kind: 'mod',
    synergies: ['TRAIL_BOMBS', 'SHOCKWAVE_WAIT', 'GRAPPLE_WAIT', 'CHAIN_POP'],
    description:
      'Stopping after any slide tugs 1×1 enemies within Manhattan distance 2–3 one tile toward you—great for setting up Cracks and Bombs.',
  },

  // ── SLIDE kinetic imports (9) ───────────────────────────────
  {
    id: 'SHOCKWAVE_WAIT',
    name: 'Shockwave Pulse',
    tagline: 'Wait/Pulse shoves all 4 orthogonal neighbors outward 1 tile.',
    icon: 'wave',
    accent: 'ochre',
    tag: 'PULSE',
    kind: 'mod',
    synergies: ['NEWTON_CRADLE', 'OBELISK_DROP', 'PINBALL_WALL', 'MAGNET_LAND'],
    description:
      'Turns the center button into an ochre PULSE trigger that blasts adjacent 1×1 foes outward into walls, Void Pits, and Crystals.',
  },
  {
    id: 'CROSS_SWAP',
    name: 'Cross Rotate',
    tagline: 'Wait/Pulse rotates orthogonal foes 90° clockwise around you.',
    icon: 'warp',
    accent: 'ochre',
    tag: 'PULSE',
    kind: 'mod',
    synergies: ['REDIRECT_BEAM', 'GRAPPLE_WAIT', 'SHOCKWAVE_WAIT', 'SWAP_STEP'],
    description:
      'Turns the center button into PULSE, swinging adjacent 1×1 foes 90° clockwise around you—dodging hits and lining up friendly fire.',
  },
  {
    id: 'GRAPPLE_WAIT',
    name: 'Grapple Pulse',
    tagline: 'Wait/Pulse pulls all 1×1 foes in your row & column 1 tile closer.',
    icon: 'magnet',
    accent: 'ochre',
    tag: 'PULSE',
    kind: 'mod',
    synergies: ['SHOCKWAVE_WAIT', 'SPRING_FORGE', 'CROSS_SWAP', 'MAGNET_LAND'],
    description:
      'Turns the center button into PULSE, reeling in distant enemies across your crosshairs onto Cracks, Bombs, Springs, or Void Pits.',
  },
  {
    id: 'NEWTON_CRADLE',
    name: 'Newton Cradle',
    tagline: 'Shoving a foe into another ripples momentum down the line.',
    icon: 'domino',
    accent: 'terra',
    tag: 'SHOVE',
    kind: 'mod',
    synergies: ['BULLDOZE', 'SHOCKWAVE_WAIT', 'PINBALL_WALL', 'CHAIN_POP'],
    description:
      'Kinetic impacts transfer through lined-up 1×1 enemies, shoving and damaging every unit in the chain all the way to the wall or Void.',
  },
  {
    id: 'PINBALL_WALL',
    name: 'Pinball Wall',
    tagline: 'Foes slammed into walls/pillars rebound 1 tile (+1 dmg).',
    icon: 'pinball',
    accent: 'terra',
    tag: 'SLAM',
    kind: 'mod',
    synergies: ['BULLDOZE', 'NEWTON_CRADLE', 'OBELISK_DROP', 'CONDUCTIVE_GRID'],
    description:
      'Crashing an enemy into any solid wall, edge, or Obelisk snaps it back 1 tile with bonus rebound impact damage.',
  },
  {
    id: 'OBELISK_DROP',
    name: 'Obelisk Drop',
    tagline: 'Defeated foes leave a 2-turn Stop Pillar (cover & slam wall).',
    icon: 'pillar',
    accent: 'sage',
    tag: 'TERRAIN',
    kind: 'mod',
    synergies: ['PINBALL_WALL', 'SHOCKWAVE_WAIT', 'NEWTON_CRADLE', 'BULLDOZE'],
    description:
      'Slain enemies crystallize into temporary 2-turn pillars that block lasers, anchor your slides, and act as fresh CRUSH! surfaces.',
  },
  {
    id: 'REDIRECT_BEAM',
    name: 'Redirect Beam',
    tagline: 'Shoving a laser or hopper rotates its telegraph 90° clockwise.',
    icon: 'ricochet',
    accent: 'cobalt',
    tag: 'TRICK',
    kind: 'mod',
    synergies: ['CROSS_SWAP', 'SWAP_STEP', 'SHOCKWAVE_WAIT', 'BULLDOZE'],
    description:
      'Any knockback or slam on an aiming/firing Laser or leaping Hopper pivots its next attack 90° clockwise—turning enemy fire into friendly fire.',
  },
  {
    id: 'CONDUCTIVE_GRID',
    name: 'Conductive Grid',
    tagline: 'Slams electrify tiles; hitting one zaps ALL electrified tiles.',
    icon: 'bolt',
    accent: 'gold',
    tag: 'TILE',
    kind: 'mod',
    synergies: ['CHAIN_POP', 'NEWTON_CRADLE', 'PINBALL_WALL', 'WAKE_WAVE'],
    description:
      'Every slam or crush charges the impact tile with voltage. Triggering any electrified tile sends a 1-dmg arc across the entire grid.',
  },
  {
    id: 'SPRING_FORGE',
    name: 'Spring Forge',
    tagline: 'Wait/Pulse turns your tile into a Spring Pad (launches foes 2 tiles).',
    icon: 'spring',
    accent: 'sage',
    tag: 'PULSE',
    kind: 'mod',
    synergies: ['GRAPPLE_WAIT', 'TRAIL_BOMBS', 'BULLDOZE', 'CONDUCTIVE_GRID'],
    description:
      'Turns the center button into PULSE, forging a permanent Spring Pad underfoot that flings any 1×1 enemy stepped or shoved onto it 2 tiles.',
  },
];

export const GLIDE_UPGRADE_MAP: Record<string, UpgradeDef> = Object.fromEntries(
  GLIDE_UPGRADES.map((u) => [u.id, u])
);

export const GLIDE_ROUTES: RouteOption[] = [
  {
    id: 'bumper_lab',
    title: 'Bumper Lab',
    tag: 'DEFLECT',
    accent: 'cobalt',
    icon: 'bounce',
    rewardLabel: '+1 Heart',
    description: 'Extra / and \\ angled deflectors for pinball trick-shot slams.',
  },
  {
    id: 'void_rim',
    title: 'Void Rim',
    tag: 'LETHAL',
    accent: 'plum',
    icon: 'pocket',
    rewardLabel: '+1 Shield',
    description: 'Two deep Void Pits ready for instant shove KOs (safe rim for you).',
  },
  {
    id: 'crystal_vault',
    title: 'Crystal Vault',
    tag: 'BLAST',
    accent: 'gold',
    icon: 'crystal',
    rewardLabel: '+1 Heart',
    description: 'Volatile Pop Crystals packed in cross-blast chain formations.',
  },
  {
    id: 'pillar_maze',
    title: 'Pillar Maze',
    tag: 'CRUSH',
    accent: 'sage',
    icon: 'pillar',
    rewardLabel: '+1 Shield',
    description: 'Tight walls & extra Stop Pads built for rapid CRUSH! bounces.',
  },
];

export function hasWaitPulseMod(ownedIds: Iterable<string>): boolean {
  for (const id of ownedIds) {
    if ((WAIT_PULSE_MODS as readonly string[]).includes(id)) return true;
  }
  return false;
}

export function getSynergyNote(candidate: UpgradeDef, ownedIds: string[]): string | undefined {
  if (!ownedIds.length) return undefined;
  const ownedSet = new Set(ownedIds);
  for (const sid of candidate.synergies ?? []) {
    if (ownedSet.has(sid) && GLIDE_UPGRADE_MAP[sid]) {
      return `Synergy with ${GLIDE_UPGRADE_MAP[sid].name}`;
    }
  }
  for (const oid of ownedIds) {
    const owned = GLIDE_UPGRADE_MAP[oid];
    if (owned?.synergies?.includes(candidate.id)) {
      return `Synergy with ${owned.name}`;
    }
  }
  return undefined;
}

export function rollGlideDraft(ownedIds: string[], rng: PRNG, count = 3): UpgradeOffer[] {
  const ownedSet = new Set(ownedIds);
  const pool = GLIDE_UPGRADES.filter((u) => !ownedSet.has(u.id));
  if (pool.length === 0) return [];

  const remaining = pool.slice();
  const picked: UpgradeOffer[] = [];
  const target = Math.min(count, remaining.length);

  for (let i = 0; i < target; i++) {
    const choice = rng.weightedPick(remaining, (cand) => {
      let weight = 1;
      // Favor mods that synergize with owned rules
      for (const sid of cand.synergies ?? []) {
        if (ownedSet.has(sid)) weight += 1.4;
      }
      for (const oid of ownedIds) {
        if (GLIDE_UPGRADE_MAP[oid]?.synergies?.includes(cand.id)) weight += 0.9;
      }
      // Small boost to Pulse mods if the player has none yet
      if (!hasWaitPulseMod(ownedSet) && (WAIT_PULSE_MODS as readonly string[]).includes(cand.id)) {
        weight += 0.55;
      }
      return weight;
    });

    const idx = remaining.indexOf(choice);
    if (idx >= 0) remaining.splice(idx, 1);

    picked.push({
      ...choice,
      synergyNote: getSynergyNote(choice, ownedIds),
    });
  }

  return picked;
}

export function pickGlideRoutes(lastRoute: string | null, rng: PRNG): RouteOption[] {
  const candidates = lastRoute
    ? GLIDE_ROUTES.filter((r) => r.id !== lastRoute)
    : GLIDE_ROUTES.slice();
  return rng.sample(candidates, 2);
}
