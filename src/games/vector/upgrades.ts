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

const SVG_CORNER_HOLES = (r: number) =>
  `<circle cx="4" cy="4" r="${r}" fill="#232A32" stroke="#1E242B" stroke-width="1.5"/>` +
  `<circle cx="116" cy="4" r="${r}" fill="#232A32" stroke="#1E242B" stroke-width="1.5"/>` +
  `<circle cx="4" cy="78" r="${r}" fill="#232A32" stroke="#1E242B" stroke-width="1.5"/>` +
  `<circle cx="116" cy="78" r="${r}" fill="#232A32" stroke="#1E242B" stroke-width="1.5"/>`;

export const VECTOR_ROUTES: RouteOption[] = [
  {
    id: 'center_pit',
    title: 'The Pit',
    tag: 'ARENA',
    accent: 'plum',
    icon: 'pocket',
    rewardLabel: '+1 Heart',
    description: 'Giant hole right in the middle — knock enemies in from any side.',
    previewSvg: `<svg viewBox="0 0 120 82" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="120" height="82" fill="#EFE8DA"/>
      <circle cx="60" cy="40" r="24" fill="none" stroke="rgba(217,93,57,0.45)" stroke-width="1.2" stroke-dasharray="3 3"/>
      <line x1="20" y1="40" x2="100" y2="40" stroke="rgba(30,36,43,0.12)" stroke-width="1"/>
      <line x1="60" y1="10" x2="60" y2="70" stroke="rgba(30,36,43,0.12)" stroke-width="1"/>
      ${SVG_CORNER_HOLES(6.5)}
      <circle cx="60" cy="40" r="15" fill="#232A32" stroke="#1E242B" stroke-width="2"/>
      <circle cx="60" cy="40" r="10" fill="#15191E" stroke="rgba(217,93,57,0.55)" stroke-width="1.2" stroke-dasharray="3 2"/>
      <circle cx="24" cy="40" r="6" fill="#C9BFA9" stroke="#1E242B" stroke-width="1.5"/>
      <circle cx="24" cy="40" r="3.2" fill="#D95D39" stroke="#1E242B" stroke-width="1"/>
      <circle cx="96" cy="40" r="6" fill="#C9BFA9" stroke="#1E242B" stroke-width="1.5"/>
      <circle cx="96" cy="40" r="3.2" fill="#D95D39" stroke="#1E242B" stroke-width="1"/>
      <polygon points="60,12 64,16 60,20 56,16" fill="#E5A93B" stroke="#1E242B" stroke-width="1.2"/>
    </svg>`,
  },
  {
    id: 'speed_track',
    title: 'Speed Track',
    tag: 'ARENA',
    accent: 'sage',
    icon: 'dash',
    rewardLabel: '+Speed Bells',
    description: 'Four fast boost lanes loop around the edges like a racetrack.',
    previewSvg: `<svg viewBox="0 0 120 82" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="120" height="82" fill="#EFE8DA"/>
      <rect x="13" y="11" width="94" height="60" rx="14" fill="none" stroke="rgba(37,122,87,0.22)" stroke-width="1.4" stroke-dasharray="4 3"/>
      ${SVG_CORNER_HOLES(6.5)}
      <rect x="30" y="7" width="60" height="9" rx="4.5" fill="#CFE6D8" stroke="#257A57" stroke-width="1.1"/>
      <path d="M56 9.5l3.5 2-3.5 2" fill="none" stroke="#257A57" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="30" y="66" width="60" height="9" rx="4.5" fill="#CFE6D8" stroke="#257A57" stroke-width="1.1"/>
      <path d="M64 68.5l-3.5 2 3.5 2" fill="none" stroke="#257A57" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="8" y="20" width="9" height="42" rx="4.5" fill="#CFE6D8" stroke="#257A57" stroke-width="1.1"/>
      <path d="M10.5 44l2-3.5 2 3.5" fill="none" stroke="#257A57" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="103" y="20" width="9" height="42" rx="4.5" fill="#CFE6D8" stroke="#257A57" stroke-width="1.1"/>
      <path d="M105.5 38l2 3.5 2-3.5" fill="none" stroke="#257A57" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>
      <circle cx="46" cy="41" r="7" fill="#4E5864" stroke="#1E242B" stroke-width="1.6"/>
      <circle cx="74" cy="41" r="7" fill="#4E5864" stroke="#1E242B" stroke-width="1.6"/>
    </svg>`,
  },
  {
    id: 'pinball',
    title: 'Pinball Table',
    tag: 'ARENA',
    accent: 'terra',
    icon: 'pinball',
    rewardLabel: '+1 Guard',
    description: 'Packed with giant super-bouncy bumpers for wild ricochets.',
    previewSvg: `<svg viewBox="0 0 120 82" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="120" height="82" fill="#EFE8DA"/>
      <path d="M16 74 L16 32 Q16 8 60 8 Q104 8 104 32 L104 74" fill="none" stroke="rgba(217,93,57,0.28)" stroke-width="1.5" stroke-dasharray="4 3"/>
      ${SVG_CORNER_HOLES(6.5)}
      <circle cx="60" cy="18" r="6.8" fill="#C9BFA9" stroke="#1E242B" stroke-width="1.5"/>
      <circle cx="60" cy="18" r="3.6" fill="#D95D39" stroke="#1E242B" stroke-width="1"/>
      <circle cx="38" cy="30" r="6.2" fill="#C9BFA9" stroke="#1E242B" stroke-width="1.5"/>
      <circle cx="38" cy="30" r="3.3" fill="#D95D39" stroke="#1E242B" stroke-width="1"/>
      <circle cx="82" cy="30" r="6.2" fill="#C9BFA9" stroke="#1E242B" stroke-width="1.5"/>
      <circle cx="82" cy="30" r="3.3" fill="#D95D39" stroke="#1E242B" stroke-width="1"/>
      <circle cx="28" cy="46" r="5.6" fill="#C9BFA9" stroke="#1E242B" stroke-width="1.5"/>
      <circle cx="28" cy="46" r="3" fill="#D95D39" stroke="#1E242B" stroke-width="1"/>
      <circle cx="92" cy="46" r="5.6" fill="#C9BFA9" stroke="#1E242B" stroke-width="1.5"/>
      <circle cx="92" cy="46" r="3" fill="#D95D39" stroke="#1E242B" stroke-width="1"/>
      <circle cx="40" cy="61" r="6" fill="#C9BFA9" stroke="#1E242B" stroke-width="1.5"/>
      <circle cx="40" cy="61" r="3.2" fill="#D95D39" stroke="#1E242B" stroke-width="1"/>
      <circle cx="80" cy="61" r="6" fill="#C9BFA9" stroke="#1E242B" stroke-width="1.5"/>
      <circle cx="80" cy="61" r="3.2" fill="#D95D39" stroke="#1E242B" stroke-width="1"/>
      <circle cx="60" cy="45" r="3" fill="#E5A93B" stroke="#257A57" stroke-width="1.2"/>
    </svg>`,
  },
  {
    id: 'alley',
    title: 'Twin Walls',
    tag: 'ARENA',
    accent: 'cobalt',
    icon: 'pillar',
    rewardLabel: '+Extra Bomb',
    description: 'Two stone walls block lasers, with a turbo lane straight up the middle.',
    previewSvg: `<svg viewBox="0 0 120 82" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="120" height="82" fill="#EFE8DA"/>
      <line x1="50" y1="6" x2="50" y2="76" stroke="rgba(54,104,153,0.22)" stroke-width="1.2" stroke-dasharray="3 3"/>
      <line x1="70" y1="6" x2="70" y2="76" stroke="rgba(54,104,153,0.22)" stroke-width="1.2" stroke-dasharray="3 3"/>
      ${SVG_CORNER_HOLES(6.5)}
      <rect x="53.5" y="27" width="13" height="33" rx="6.5" fill="#CFE6D8" stroke="#257A57" stroke-width="1.1"/>
      <path d="M57.5 46l2.5-4 2.5 4" fill="none" stroke="#257A57" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M57.5 38l2.5-4 2.5 4" fill="none" stroke="#257A57" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="19" y="42" width="27" height="10" rx="5" fill="#4E5864" stroke="#1E242B" stroke-width="1.6"/>
      <rect x="74" y="28" width="27" height="10" rx="5" fill="#4E5864" stroke="#1E242B" stroke-width="1.6"/>
      <circle cx="60" cy="17" r="6" fill="#C9BFA9" stroke="#1E242B" stroke-width="1.5"/>
      <circle cx="60" cy="17" r="3.2" fill="#D95D39" stroke="#1E242B" stroke-width="1"/>
    </svg>`,
  },
  {
    id: 'six_pockets',
    title: 'Six Pockets',
    tag: 'ARENA',
    accent: 'gold',
    icon: 'pocket',
    rewardLabel: '+1 Heart',
    description: 'Pool table with 6 huge pockets and slick felt for long slides.',
    previewSvg: `<svg viewBox="0 0 120 82" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="120" height="82" fill="#EFE8DA"/>
      <line x1="8" y1="60" x2="112" y2="60" stroke="rgba(30,36,43,0.18)" stroke-width="1.2"/>
      <path d="M44 60 A16 14 0 0 0 76 60" fill="none" stroke="rgba(30,36,43,0.18)" stroke-width="1.2"/>
      <circle cx="60" cy="22" r="2" fill="rgba(30,36,43,0.22)"/>
      <circle cx="60" cy="41" r="2" fill="rgba(30,36,43,0.22)"/>
      ${SVG_CORNER_HOLES(10)}
      <circle cx="2" cy="41" r="8.5" fill="#232A32" stroke="#1E242B" stroke-width="1.6"/>
      <circle cx="118" cy="41" r="8.5" fill="#232A32" stroke="#1E242B" stroke-width="1.6"/>
      <circle cx="38" cy="31" r="5.5" fill="#C9BFA9" stroke="#1E242B" stroke-width="1.5"/>
      <circle cx="38" cy="31" r="2.9" fill="#D95D39" stroke="#1E242B" stroke-width="1"/>
      <circle cx="82" cy="31" r="5.5" fill="#C9BFA9" stroke="#1E242B" stroke-width="1.5"/>
      <circle cx="82" cy="31" r="2.9" fill="#D95D39" stroke="#1E242B" stroke-width="1"/>
    </svg>`,
  },
  {
    id: 'orbital',
    title: 'Spinning Ring',
    tag: 'ARENA',
    accent: 'ochre',
    icon: 'orbit',
    rewardLabel: '+1 Guard',
    description: 'A ring of bumpers and speed bells slowly spins around the center.',
    previewSvg: `<svg viewBox="0 0 120 82" xmlns="http://www.w3.org/2000/svg">
      <rect x="0" y="0" width="120" height="82" fill="#EFE8DA"/>
      <circle cx="60" cy="41" r="25" fill="none" stroke="rgba(217,155,38,0.55)" stroke-width="1.5" stroke-dasharray="4 3"/>
      <path d="M55 16 l4-2.5 l-1 5" fill="rgba(217,155,38,0.75)"/>
      <path d="M65 66 l-4 2.5 l1-5" fill="rgba(217,155,38,0.75)"/>
      ${SVG_CORNER_HOLES(6.5)}
      <circle cx="60" cy="41" r="7.5" fill="#C9BFA9" stroke="#1E242B" stroke-width="1.6"/>
      <circle cx="60" cy="41" r="4" fill="#D95D39" stroke="#1E242B" stroke-width="1"/>
      <circle cx="85" cy="41" r="5" fill="#C9BFA9" stroke="#1E242B" stroke-width="1.4"/>
      <circle cx="85" cy="41" r="2.5" fill="#D95D39"/>
      <circle cx="47.5" cy="19.3" r="5" fill="#C9BFA9" stroke="#1E242B" stroke-width="1.4"/>
      <circle cx="47.5" cy="19.3" r="2.5" fill="#D95D39"/>
      <circle cx="47.5" cy="62.7" r="5" fill="#C9BFA9" stroke="#1E242B" stroke-width="1.4"/>
      <circle cx="47.5" cy="62.7" r="2.5" fill="#D95D39"/>
      <circle cx="72.5" cy="19.3" r="4" fill="#F2E2BA" stroke="#257A57" stroke-width="1.3" stroke-dasharray="2 2"/>
      <circle cx="35" cy="41" r="4" fill="#F2E2BA" stroke="#257A57" stroke-width="1.3" stroke-dasharray="2 2"/>
      <circle cx="72.5" cy="62.7" r="4" fill="#F2E2BA" stroke="#257A57" stroke-width="1.3" stroke-dasharray="2 2"/>
    </svg>`,
  },
];

const BOSS_VAULT_SVG = (accentTint: string) => `<svg viewBox="0 0 120 82" xmlns="http://www.w3.org/2000/svg">
  <rect x="0" y="0" width="120" height="82" fill="#EFE8DA"/>
  <rect x="6" y="6" width="108" height="70" rx="10" fill="${accentTint}" stroke="rgba(122,36,24,0.3)" stroke-width="1.2" stroke-dasharray="4 3"/>
  ${SVG_CORNER_HOLES(6)}
  <polygon points="60,8 71,14 71,27 60,33 49,27 49,14" fill="#7A2418" stroke="#1E242B" stroke-width="1.8"/>
  <circle cx="56" cy="20" r="2.1" fill="#FFFFFF"/>
  <circle cx="64" cy="20" r="2.1" fill="#FFFFFF"/>
  <circle cx="33" cy="39" r="6.8" fill="#4E5864" stroke="#1E242B" stroke-width="1.6"/>
  <circle cx="87" cy="39" r="6.8" fill="#4E5864" stroke="#1E242B" stroke-width="1.6"/>
  <circle cx="19" cy="25" r="4.8" fill="#C9BFA9" stroke="#1E242B" stroke-width="1.4"/>
  <circle cx="19" cy="25" r="2.4" fill="#D95D39"/>
  <circle cx="101" cy="25" r="4.8" fill="#C9BFA9" stroke="#1E242B" stroke-width="1.4"/>
  <circle cx="101" cy="25" r="2.4" fill="#D95D39"/>
  <circle cx="21" cy="56" r="4.8" fill="#C9BFA9" stroke="#1E242B" stroke-width="1.4"/>
  <circle cx="21" cy="56" r="2.4" fill="#D95D39"/>
  <circle cx="99" cy="56" r="4.8" fill="#C9BFA9" stroke="#1E242B" stroke-width="1.4"/>
  <circle cx="99" cy="56" r="2.4" fill="#D95D39"/>
  <circle cx="60" cy="49" r="3" fill="#F2E2BA" stroke="#257A57" stroke-width="1.2" stroke-dasharray="2 2"/>
  <polygon points="60,34 64,38 60,42 56,38" fill="#E5A93B" stroke="#1E242B" stroke-width="1.1"/>
</svg>`;

export const VECTOR_BOSS_ROUTES: RouteOption[] = [
  {
    id: 'boss_vault_heal',
    title: 'The Hex Vault (Heal)',
    tag: 'BOSS',
    accent: 'terra',
    icon: 'pillar',
    rewardLabel: '+2 Hearts & Bombs',
    description: '2 pillars, 4 bumpers. Smash Charge Relays, return Fuse Bombs, and bait Pillar Crashes. Enter with +2 Hearts & extra Pop-Gems.',
    previewSvg: BOSS_VAULT_SVG('rgba(217,93,57,0.06)'),
  },
  {
    id: 'boss_vault_guard',
    title: 'The Hex Vault (Guard)',
    tag: 'BOSS',
    accent: 'cobalt',
    icon: 'shield',
    rewardLabel: '+2 Guard & Bells',
    description: '2 pillars, 4 bumpers. Smash Charge Relays, return Fuse Bombs, and bait Pillar Crashes. Enter with +2 Guard & extra Speed Bells.',
    previewSvg: BOSS_VAULT_SVG('rgba(54,104,153,0.06)'),
  },
];

export const VECTOR_ROUTE_MAP: Record<string, RouteOption> = Object.fromEntries(
  [...VECTOR_ROUTES, ...VECTOR_BOSS_ROUTES].map((r) => [r.id, r])
);

export function pickVectorBossRoutes(): RouteOption[] {
  return VECTOR_BOSS_ROUTES.map((r) => ({ ...r }));
}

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
