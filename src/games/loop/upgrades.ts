import { PALETTE } from '../../core/palette';
import type { UpgradeDef } from '../../core/types';

export const LOOP_UPGRADES: UpgradeDef[] = [
  {
    id: 'double_knot',
    name: 'Double Knot',
    tagline: 'Catching 2+ foes sends an outer shockwave',
    icon: 'wave',
    accent: PALETTE.coral,
    tag: 'BURST',
  },
  {
    id: 'shrink_crush',
    name: 'Shrink Crush',
    tagline: 'Caught foes slam together for extra pop',
    icon: 'vortex',
    accent: PALETTE.plum,
    tag: 'CRUSH',
  },
  {
    id: 'magnet_loop',
    name: 'Magnet Loop',
    tagline: 'Closing a loop pulls nearby foes inward',
    icon: 'magnet',
    accent: PALETTE.slate,
    tag: 'PULL',
  },
  {
    id: 'ink_fence',
    name: 'Ink Fence',
    tagline: 'Loop outline lingers 1 turn and pops crossers',
    icon: 'trail',
    accent: PALETTE.ochre,
    tag: 'TRAP',
  },
  {
    id: 'echo_ring',
    name: 'Echo Ring',
    tagline: 'Previous loop snaps a ghost echo next turn',
    icon: 'echo',
    accent: PALETTE.player,
    tag: 'ECHO',
  },
  {
    id: 'chain_fuse',
    name: 'Chain Fuse',
    tagline: 'Popped foes zap the nearest outside shape',
    icon: 'bolt',
    accent: PALETTE.gold,
    tag: 'ARC',
  },
  {
    id: 'long_ribbon',
    name: 'Long Ribbon',
    tagline: 'Longer ribbon that refills on gold pips',
    icon: 'wake',
    accent: PALETTE.slate,
    tag: 'INK',
  },
  {
    id: 'rubber_band',
    name: 'Rubber Band',
    tagline: 'Open strokes snap straight and bump foes',
    icon: 'dash',
    accent: PALETTE.coral,
    tag: 'SNAP',
  },
  {
    id: 'bubble_shield',
    name: 'Bubble Shield',
    tagline: 'Looping yourself grants a 1-hit barrier',
    icon: 'pulse',
    accent: PALETTE.player,
    tag: 'GUARD',
  },
  {
    id: 'vortex_core',
    name: 'Vortex Core',
    tagline: 'Loop center pulls foes closer next turn',
    icon: 'orbit',
    accent: PALETTE.plum,
    tag: 'WELL',
  },
  {
    id: 'cut_through',
    name: 'Cut Through',
    tagline: 'Draw through shapes to crack them directly',
    icon: 'pierce',
    accent: PALETTE.coral,
    tag: 'SLICE',
  },
  {
    id: 'split_sparks',
    name: 'Split Sparks',
    tagline: 'Caught foes burst sparks at neighbors',
    icon: 'split',
    accent: PALETTE.ochre,
    tag: 'SPARK',
  },
];

export const LOOP_UPGRADE_IDS: string[] = LOOP_UPGRADES.map((u) => u.id);

export const LOOP_UPGRADE_MAP: Record<string, UpgradeDef> = Object.fromEntries(
  LOOP_UPGRADES.map((u) => [u.id, u])
);
