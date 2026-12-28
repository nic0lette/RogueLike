import { PALETTE } from '../../core/palette';
import type { UpgradeDef } from '../../core/types';

export const SLIDE_UPGRADES: UpgradeDef[] = [
  {
    id: 'pierce',
    name: 'Pierce',
    tagline: 'Keep sliding straight through popped foes',
    icon: 'pierce',
    accent: PALETTE.player,
    tag: 'FLOW',
  },
  {
    id: 'wake_wave',
    name: 'Wake Wave',
    tagline: 'Slides sweep sideways hitting adjacent tiles',
    icon: 'wake',
    accent: PALETTE.slate,
    tag: 'SWEEP',
  },
  {
    id: 'bulldoze',
    name: 'Bulldoze',
    tagline: 'Bumping foes shoves them into walls for bonus pop',
    icon: 'bulldoze',
    accent: PALETTE.coral,
    tag: 'SHOVE',
  },
  {
    id: 'corner_spark',
    name: 'Corner Spark',
    tagline: 'Slamming into a wall sparks nearby foes',
    icon: 'spark',
    accent: PALETTE.gold,
    tag: 'SLAM',
  },
  {
    id: 'swap_step',
    name: 'Swap Step',
    tagline: '1-tile bumps swap places cleanly with the foe',
    icon: 'swap',
    accent: PALETTE.plum,
    tag: 'TRICK',
  },
  {
    id: 'double_bounce',
    name: 'Double Bounce',
    tagline: 'Stopping on a wall strikes all 4 adjacent tiles',
    icon: 'bounce',
    accent: PALETTE.ochre,
    tag: 'ECHO',
  },
  {
    id: 'trail_bombs',
    name: 'Trail Bombs',
    tagline: 'Leaving tiles drops tiny timer bombs',
    icon: 'bomb',
    accent: PALETTE.coral,
    tag: 'TRAP',
  },
  {
    id: 'cross_pulse',
    name: 'Cross Pulse',
    tagline: 'Landing sends a 4-way cross damage pulse',
    icon: 'cross',
    accent: PALETTE.plum,
    tag: 'BLAST',
  },
  {
    id: 'magnet_land',
    name: 'Magnet Land',
    tagline: 'Ending a slide pulls nearby foes one tile closer',
    icon: 'magnet',
    accent: PALETTE.slate,
    tag: 'PULL',
  },
  {
    id: 'clone_shadow',
    name: 'Shadow Echo',
    tagline: 'An echo slides opposite your direction',
    icon: 'clone',
    accent: PALETTE.playerLight,
    tag: 'ECHO',
  },
  {
    id: 'wrap_board',
    name: 'Wrap Board',
    tagline: 'Outer edges wrap you to the opposite side',
    icon: 'warp',
    accent: PALETTE.gold,
    tag: 'PORTAL',
  },
  {
    id: 'chain_pop',
    name: 'Chain Pop',
    tagline: 'Popped foes blast all 4 adjacent tiles',
    icon: 'chain',
    accent: PALETTE.ochre,
    tag: 'CASCADE',
  },
];

export const SLIDE_UPGRADE_MAP: Record<string, UpgradeDef> = Object.fromEntries(
  SLIDE_UPGRADES.map((u) => [u.id, u])
);
