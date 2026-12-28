import type { UpgradeDef } from '../../core/types';

export const SLING_UPGRADES: UpgradeDef[] = [
  {
    id: 'echo',
    name: 'Echo Puck',
    tagline: 'Ghost copy repeats your shot slightly behind.',
    icon: 'echo',
    accent: '#1E8A70',
    tag: 'Twin',
  },
  {
    id: 'shockwave',
    name: 'Rest Wave',
    tagline: 'Stopping unleashes a push-and-pop ring.',
    icon: 'wave',
    accent: '#DE5B46',
    tag: 'Burst',
  },
  {
    id: 'tether',
    name: 'Snap Tether',
    tagline: 'Impacts zap the nearest foe with a line.',
    icon: 'tether',
    accent: '#D98E2B',
    tag: 'Arc',
  },
  {
    id: 'magnet',
    name: 'Pull Magnet',
    tagline: 'Nearby foes curve toward your rolling puck.',
    icon: 'magnet',
    accent: '#4776A3',
    tag: 'Pull',
  },
  {
    id: 'split_pop',
    name: 'Split Shot',
    tagline: 'First bounce splits off two mini-pucks.',
    icon: 'split',
    accent: '#1E8A70',
    tag: 'Split',
  },
  {
    id: 'warp_walls',
    name: 'Warp Walls',
    tagline: 'Side walls wrap you to the opposite side.',
    icon: 'warp',
    accent: '#895B87',
    tag: 'Wrap',
  },
  {
    id: 'trail',
    name: 'Ember Trail',
    tagline: 'Leaving a path drops popping ember dots.',
    icon: 'trail',
    accent: '#DE5B46',
    tag: 'Trail',
  },
  {
    id: 'gravity_well',
    name: 'Sink Well',
    tagline: 'Resting puck pulls enemies inward together.',
    icon: 'vortex',
    accent: '#895B87',
    tag: 'Well',
  },
  {
    id: 'pinball',
    name: 'Pinball Coil',
    tagline: 'Bumper bounces boost speed and spark.',
    icon: 'pinball',
    accent: '#E5A93B',
    tag: 'Boost',
  },
  {
    id: 'bounce_beam',
    name: 'Wall Beam',
    tagline: 'Wall bounces fire a quick laser pulse.',
    icon: 'beam',
    accent: '#D98E2B',
    tag: 'Pulse',
  },
  {
    id: 'chain_bump',
    name: 'Domino Bump',
    tagline: 'Knocked foes damage foes they hit.',
    icon: 'chain',
    accent: '#4776A3',
    tag: 'Chain',
  },
  {
    id: 'orbiter',
    name: 'Moon Orbit',
    tagline: 'A spinning satellite orbits your puck.',
    icon: 'orbit',
    accent: '#1E8A70',
    tag: 'Orbit',
  },
];

export const SLING_UPGRADE_IDS = SLING_UPGRADES.map((u) => u.id);

export function getSlingUpgrade(id: string): UpgradeDef | undefined {
  return SLING_UPGRADES.find((u) => u.id === id);
}
