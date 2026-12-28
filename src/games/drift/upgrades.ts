import { PALETTE } from '../../core/palette';
import type { UpgradeDef } from '../../core/types';

export const DRIFT_UPGRADES: UpgradeDef[] = [
  {
    id: 'boomerang',
    name: 'Boomerang',
    tagline: 'Bolts curve back to you through foes',
    icon: 'boomerang',
    accent: PALETTE.player,
    tag: 'Arc',
  },
  {
    id: 'wake',
    name: 'Silk Wake',
    tagline: 'Moving leaves soft damaging ribbon trails',
    icon: 'wake',
    accent: PALETTE.playerLight,
    tag: 'Trail',
  },
  {
    id: 'orbitals',
    name: 'Orbitals',
    tagline: 'Two shapes orbit you and knock foes back',
    icon: 'orbit',
    accent: PALETTE.slate,
    tag: 'Orbit',
  },
  {
    id: 'snap_dash',
    name: 'Snap Dash',
    tagline: 'Sharp turns burst forward through enemies',
    icon: 'dash',
    accent: PALETTE.gold,
    tag: 'Dash',
  },
  {
    id: 'domino_pop',
    name: 'Domino Pop',
    tagline: 'Popped foes explode into tiny shards',
    icon: 'domino',
    accent: PALETTE.coral,
    tag: 'Burst',
  },
  {
    id: 'tether_arc',
    name: 'Tether Arc',
    tagline: 'Auto-zaps the nearest foe while close',
    icon: 'tether',
    accent: PALETTE.slate,
    tag: 'Zap',
  },
  {
    id: 'magnet_pull',
    name: 'Magnet Pull',
    tagline: 'Combo pips vacuum in from far away',
    icon: 'magnet',
    accent: PALETTE.ochre,
    tag: 'Pull',
  },
  {
    id: 'pulse_ring',
    name: 'Pulse Ring',
    tagline: 'Periodic calm wave knocks foes outward',
    icon: 'pulse',
    accent: PALETTE.player,
    tag: 'Wave',
  },
  {
    id: 'ricochet_seed',
    name: 'Ricochet Seed',
    tagline: 'Bolts bounce off walls and pillars',
    icon: 'ricochet',
    accent: PALETTE.ochre,
    tag: 'Bounce',
  },
  {
    id: 'gravity_drop',
    name: 'Gravity Drop',
    tagline: 'Periodically drops a pulling anchor orb',
    icon: 'vortex',
    accent: PALETTE.plum,
    tag: 'Anchor',
  },
  {
    id: 'mirror_ghost',
    name: 'Mirror Ghost',
    tagline: 'Trailing echo repeats your auto-bolts',
    icon: 'mirror',
    accent: PALETTE.plum,
    tag: 'Echo',
  },
  {
    id: 'sweep_beam',
    name: 'Sweep Beam',
    tagline: 'Slow rotating beacon slices through shapes',
    icon: 'sweep',
    accent: PALETTE.gold,
    tag: 'Beam',
  },
];

export const DRIFT_UPGRADE_MAP = new Map<string, UpgradeDef>(
  DRIFT_UPGRADES.map((u) => [u.id, u])
);
