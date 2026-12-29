import type { LegendEntry } from '../core/types';

function wrap(inner: string, strokeWidth = 2.2): string {
  return `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="${strokeWidth}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;
}

export function getUpgradeIconSvg(icon: string): string {
  switch (icon) {
    // Games / Emblems
    case 'game_vector':
      return wrap('<circle cx="7" cy="17" r="3" fill="currentColor" fill-opacity="0.22"/><path d="M9.5 14.5L17 7"/><polyline points="12 7 17 7 17 12"/><circle cx="19" cy="19" r="2.2" fill="currentColor" stroke="none"/>', 2.2);
    case 'game_glide':
      return wrap('<rect x="4" y="4" width="16" height="16" rx="3"/><path d="M7 12h9"/><polyline points="12.5 8.5 16 12 12.5 15.5"/><line x1="18" y1="7" x2="18" y2="17" stroke-opacity="0.5"/>', 2.1);
    case 'game_cascade':
      return wrap('<rect x="3" y="3" width="7" height="7" rx="1.8" fill="currentColor" fill-opacity="0.2"/><rect x="14" y="3" width="7" height="7" rx="1.8"/><rect x="3" y="14" width="7" height="7" rx="1.8"/><rect x="14" y="14" width="7" height="7" rx="1.8" fill="currentColor" fill-opacity="0.2"/><path d="M10 6.5h4M6.5 10v4M17.5 10v4M10 17.5h4"/>', 2);
    case 'game_loop':
      return wrap('<path d="M5 13c0-5 4-8 8.5-8S20 8.5 20 12.5 16.5 19 11 19c-4.5 0-7.5-2.5-7.5-6z" stroke-dasharray="1.5 0"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>', 2.2);

    // Upgrades & Routes
    case 'echo':
      return wrap('<circle cx="9" cy="12" r="5"/><circle cx="15.5" cy="12" r="5" stroke-dasharray="2.5 2.5"/>');
    case 'wave':
      return wrap('<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7" stroke-opacity="0.75"/><circle cx="12" cy="12" r="10" stroke-dasharray="2 3"/>');
    case 'bolt':
    case 'tether':
      return wrap('<path d="M13 2L5 14h6l-1 8 8-12h-6l1-8z"/>');
    case 'magnet':
      return wrap('<path d="M6 4v7a6 6 0 0 0 12 0V4"/><path d="M6 7h4M14 7h4"/>');
    case 'split':
      return wrap('<circle cx="6" cy="12" r="2.5"/><circle cx="17" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/><path d="M8.5 11L14.5 8M8.5 13L14.5 16"/>');
    case 'warp':
      return wrap('<path d="M4 12a8 8 0 0 1 13.5-5.7"/><path d="M20 12a8 8 0 0 1-13.5 5.7"/><polyline points="14 6 18 6.5 17.5 10.5"/><polyline points="10 18 6 17.5 6.5 13.5"/>');
    case 'mine':
    case 'trail':
      return wrap('<circle cx="12" cy="12" r="4.5" fill="currentColor" fill-opacity="0.25"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>');
    case 'vortex':
      return wrap('<path d="M12 12c2-2 5-1.5 5 1s-3 5-7 4-6-5-4-9 8-4 11-1"/>');
    case 'pinball':
    case 'bounce':
      return wrap('<path d="M4 17l5-5 4 4 7-9"/><polyline points="15 7 20 7 20 12"/>');
    case 'beam':
      return wrap('<path d="M3 12h18"/><path d="M7 7l-4 5 4 5M17 7l4 5-4 5"/>');
    case 'beam_v':
      return wrap('<path d="M12 3v18"/><path d="M7 7l5-4 5 4M7 17l5 4 5-4"/>');
    case 'chain':
      return wrap('<rect x="3" y="9" width="7" height="6" rx="3"/><rect x="14" y="9" width="7" height="6" rx="3"/><path d="M10 12h4"/>');
    case 'orbit':
      return wrap('<circle cx="12" cy="12" r="3" fill="currentColor"/><ellipse cx="12" cy="12" rx="9" ry="4.5" transform="rotate(-25 12 12)"/><circle cx="19" cy="8.5" r="1.6" fill="currentColor"/>');
    case 'boomerang':
      return wrap('<path d="M5 17C5 10 10 5 17 5c1.5 0 2.5 1 2 2.5-3 1.5-6 3.5-8.5 6.5L7 19c-1.2.4-2-.6-2-2z"/>');
    case 'wake':
      return wrap('<path d="M4 8c4 0 4 8 8 8s4-8 8-8"/><path d="M4 15c3 0 4-3 8-3s5 3 8 3" stroke-opacity="0.65"/>');
    case 'dash':
      return wrap('<path d="M4 12h13"/><polyline points="12 6 18 12 12 18"/><path d="M3 7h4M3 17h4" stroke-opacity="0.6"/>');
    case 'domino':
      return wrap('<rect x="4" y="6" width="5" height="12" rx="1.5"/><rect x="11" y="6" width="5" height="12" rx="1.5" transform="rotate(14 13.5 18)"/>');
    case 'pulse':
      return wrap('<circle cx="12" cy="12" r="8"/><path d="M7 12h2.5l1.5-3 2 6 1.5-3H17"/>');
    case 'seed':
    case 'ricochet':
      return wrap('<polygon points="12,3 20,12 12,21 4,12"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>');
    case 'mirror':
      return wrap('<circle cx="8" cy="12" r="4"/><circle cx="16" cy="12" r="4" stroke-opacity="0.6"/><line x1="12" y1="4" x2="12" y2="20" stroke-dasharray="2 2"/>');
    case 'slash':
      return wrap('<line x1="5" y1="19" x2="19" y2="5" stroke-width="2.8"/><path d="M7 7l4 1-1 4" stroke-opacity="0.7"/>');
    case 'sweep':
      return wrap('<path d="M12 12L4 7M12 12l8-5"/><path d="M5 17a9 9 0 0 1 14 0" stroke-dasharray="2.5 2"/>');
    case 'pierce':
      return wrap('<line x1="3" y1="12" x2="21" y2="12"/><polyline points="15 6 21 12 15 18"/><line x1="10" y1="5" x2="10" y2="19" stroke-opacity="0.6"/>');
    case 'bulldoze':
      return wrap('<rect x="3" y="8" width="9" height="8" rx="2"/><polyline points="14 8 18 12 14 16"/><polyline points="18 8 22 12 18 16"/>');
    case 'spark':
      return wrap('<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3z"/>');
    case 'swap':
      return wrap('<path d="M4 9h14l-3-3M20 15H6l3 3"/>');
    case 'cross':
      return wrap('<path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity="0.25"/>');
    case 'diag':
      return wrap('<path d="M5 5l14 14M19 5L5 19"/><circle cx="12" cy="12" r="2.8" fill="currentColor" fill-opacity="0.25"/>');
    case 'clone':
      return wrap('<rect x="5" y="7" width="8" height="10" rx="2"/><rect x="11" y="5" width="8" height="10" rx="2" stroke-dasharray="2.5 2"/>');
    case 'bomb':
      return wrap('<circle cx="12" cy="13" r="6.5"/><path d="M12 6.5V4M15 4l2-1.5"/>');
    case 'shield':
      return wrap('<path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z" fill="currentColor" fill-opacity="0.18"/>');
    case 'freeze':
      return wrap('<path d="M12 3v18M3 12h18M5.6 5.6l12.8 12.8M18.4 5.6L5.6 18.4"/>');
    case 'spring':
      return wrap('<path d="M6 19h12M7 15l10-3M7 11l10-3M7 7h10"/><polyline points="9 5 12 2 15 5"/>');
    case 'pillar':
      return wrap('<polygon points="8,4 16,4 20,8 20,16 16,20 8,20 4,16 4,8" fill="currentColor" fill-opacity="0.18"/>');
    case 'chime':
      return wrap('<circle cx="12" cy="12" r="7"/><circle cx="12" cy="12" r="2.4" fill="currentColor"/><path d="M12 2v2M12 20v2M2 12h2M20 12h2"/>');
    case 'crystal':
      return wrap('<polygon points="12,2.5 18.5,8.5 16,21 8,21 5.5,8.5" fill="currentColor" fill-opacity="0.22"/><line x1="12" y1="2.5" x2="12" y2="21"/>');
    case 'pocket':
      return wrap('<circle cx="12" cy="12" r="7.5" fill="currentColor" fill-opacity="0.3"/><circle cx="12" cy="12" r="3.5" fill="currentColor"/>');
    case 'grid':
      return wrap('<rect x="4" y="4" width="16" height="16" rx="2.5"/><path d="M12 4v16M4 12h16"/>');
    case 'scissors':
      return wrap('<circle cx="6" cy="7" r="2.5"/><circle cx="6" cy="17" r="2.5"/><path d="M8 8.5L20 18M8 15.5L20 6"/>');
    case 'figure8':
      return wrap('<circle cx="8" cy="12" r="4.5"/><circle cx="16" cy="12" r="4.5"/>');
    case 'knot':
      return wrap('<path d="M6 12c0-4 6-4 6 0s6 4 6 0-6-4-6 0-6 4-6 0z"/><circle cx="12" cy="12" r="2" fill="currentColor"/>');
    case 'blot':
      return wrap('<circle cx="12" cy="12" r="6" fill="currentColor" fill-opacity="0.28"/><circle cx="18" cy="7" r="1.8" fill="currentColor"/><circle cx="6" cy="17" r="1.5" fill="currentColor"/>');
    case 'gold':
      return wrap('<polygon points="12 3 14.5 9 21 9.5 16 14 17.5 20.5 12 17 6.5 20.5 8 14 3 9.5 9.5 9" fill="currentColor" fill-opacity="0.28"/>');
    case 'battery':
      return wrap('<rect x="4" y="7" width="14" height="10" rx="2"/><line x1="20" y1="10" x2="20" y2="14"/><path d="M11 9.5L9 12h4l-2 2.5"/>');
    case 'gravity':
      return wrap('<circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M12 3v4M12 17v4M3 12h4M17 12h4"/><polyline points="10 5 12 7 14 5"/><polyline points="10 19 12 17 14 19"/>');
    case 'amp':
      return wrap('<polygon points="12,3 21,12 12,21 3,12" fill="currentColor" fill-opacity="0.2"/><path d="M9 12h6M12 9v6"/>');
    case 'trim':
      return wrap('<path d="M5 12h14"/><circle cx="12" cy="12" r="8" stroke-dasharray="3 2.5"/>');
    case 'wind':
      return wrap('<path d="M4 9h11a2.5 2.5 0 1 0-2.5-2.5"/><path d="M4 15h14a2.5 2.5 0 1 1-2.5 2.5"/>');
    case 'star':
      return wrap('<polygon points="12 2.5 14.9 8.6 21.6 9.5 16.7 14.2 17.9 20.9 12 17.7 6.1 20.9 7.3 14.2 2.4 9.5 9.1 8.6 12 2.5" fill="currentColor" fill-opacity="0.22"/>');
    case 'pinata':
      return wrap('<circle cx="12" cy="12" r="5"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3M5 5l2 2M17 17l2 2M19 5l-2 2M7 17l-2 2"/>');
    case 'ribbon':
      return wrap('<path d="M3 14c3-6 7-6 9 0s6 6 9 0"/>');
    case 'conduit':
      return wrap('<rect x="6" y="6" width="12" height="12" rx="3"/><circle cx="12" cy="12" r="2.5" fill="currentColor"/><path d="M12 2v4M12 18v4M2 12h4M18 12h4"/>');
    case 'spike':
      return wrap('<polygon points="12,3 15,9 21,9 16,13.5 18,20 12,16.2 6,20 8,13.5 3,9 9,9"/>');
    default:
      return wrap('<polygon points="12,3 21,12 12,21 3,12"/>');
  }
}

export function getUiIconSvg(
  name:
    | 'home'
    | 'soundOn'
    | 'soundOff'
    | 'restart'
    | 'heart'
    | 'shield'
    | 'star'
    | 'trophy'
    | 'skull'
    | 'copy'
    | 'help'
    | 'play'
): string {
  switch (name) {
    case 'home':
      return wrap('<path d="M3 10.5L12 3l9 7.5"/><path d="M5.5 9.5V20h13V9.5"/>', 2.2);
    case 'soundOn':
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" fill-opacity="0.18"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.5a9 9 0 0 1 0 13"/></svg>';
    case 'soundOff':
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>';
    case 'restart':
      return wrap('<path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><polyline points="3 3 3 8 8 8"/>', 2.3);
    case 'heart':
      return '<svg viewBox="0 0 24 24" fill="#D95D39" stroke="#1E242B" stroke-width="1.6" stroke-linejoin="round"><path d="M12 20.5S4 15.2 4 9.2A4.6 4.6 0 0 1 12 6a4.6 4.6 0 0 1 8 3.2c0 6-8 11.3-8 11.3z"/></svg>';
    case 'shield':
      return '<svg viewBox="0 0 24 24" fill="#366899" stroke="#1E242B" stroke-width="1.6" stroke-linejoin="round"><path d="M12 3l7 3v5c0 4.5-3 8.5-7 10-4-1.5-7-5.5-7-10V6l7-3z"/></svg>';
    case 'star':
      return '<svg viewBox="0 0 24 24" fill="#E5A93B" stroke="#1E242B" stroke-width="1.6" stroke-linejoin="round"><polygon points="12 2.5 14.9 8.6 21.6 9.5 16.7 14.2 17.9 20.9 12 17.7 6.1 20.9 7.3 14.2 2.4 9.5 9.1 8.6 12 2.5"/></svg>';
    case 'trophy':
      return wrap('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/>');
    case 'skull':
      return wrap('<path d="M12 3a7 7 0 0 0-7 7c0 2.5 1.3 4.7 3 6v3h8v-3c1.7-1.3 3-3.5 3-6a7 7 0 0 0-7-7z"/><circle cx="9.5" cy="11" r="1.2" fill="currentColor"/><circle cx="14.5" cy="11" r="1.2" fill="currentColor"/>');
    case 'copy':
      return wrap('<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"/>', 2.1);
    case 'help':
      return wrap('<circle cx="12" cy="12" r="9"/><path d="M9.5 9a2.5 2.5 0 0 1 5 .5c0 1.8-2.5 2.3-2.5 3.8"/><circle cx="12" cy="17" r="0.8" fill="currentColor"/>', 2.1);
    case 'play':
      return '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="6,4 20,12 6,20"/></svg>';
  }
}

export function getLegendShapeSvg(shape: LegendEntry['shape'], color: string): string {
  switch (shape) {
    case 'player':
      return `<svg viewBox="0 0 24 24" width="22" height="22"><circle cx="12" cy="12" r="9" fill="#FCFBF8" stroke="#1E242B" stroke-width="2"/><circle cx="12" cy="12" r="6.3" fill="${color}"/><polygon points="12,8 13.1,10.9 16,12 13.1,13.1 12,16 10.9,13.1 8,12 10.9,10.9" fill="#FCFBF8"/></svg>`;
    case 'circle':
      return `<svg viewBox="0 0 24 24" width="22" height="22"><circle cx="12" cy="12" r="8.2" fill="${color}" stroke="#1E242B" stroke-width="2"/></svg>`;
    case 'square':
      return `<svg viewBox="0 0 24 24" width="22" height="22"><rect x="4" y="4" width="16" height="16" rx="4" fill="${color}" stroke="#1E242B" stroke-width="2"/></svg>`;
    case 'triangle':
      return `<svg viewBox="0 0 24 24" width="22" height="22"><polygon points="12,3 21,19 3,19" fill="${color}" stroke="#1E242B" stroke-width="2" stroke-linejoin="round"/></svg>`;
    case 'diamond':
      return `<svg viewBox="0 0 24 24" width="22" height="22"><polygon points="12,3 21,12 12,21 3,12" fill="${color}" stroke="#1E242B" stroke-width="2" stroke-linejoin="round"/></svg>`;
    case 'hexagon':
      return `<svg viewBox="0 0 24 24" width="22" height="22"><polygon points="12,2.5 20.5,7.2 20.5,16.8 12,21.5 3.5,16.8 3.5,7.2" fill="${color}" stroke="#1E242B" stroke-width="2" stroke-linejoin="round"/></svg>`;
    case 'octagon':
      return `<svg viewBox="0 0 24 24" width="22" height="22"><polygon points="8.2,3 15.8,3 21,8.2 21,15.8 15.8,21 8.2,21 3,15.8 3,8.2" fill="${color}" stroke="#1E242B" stroke-width="2" stroke-linejoin="round"/></svg>`;
    case 'pillar':
      return `<svg viewBox="0 0 24 24" width="22" height="22"><polygon points="8.2,4 15.8,4 20,8.2 20,15.8 15.8,20 8.2,20 4,15.8 4,8.2" fill="${color}" stroke="#1E242B" stroke-width="2" stroke-linejoin="round"/></svg>`;
    case 'star':
      return `<svg viewBox="0 0 24 24" width="22" height="22"><polygon points="12 2.5 14.9 8.6 21.6 9.5 16.7 14.2 17.9 20.9 12 17.7 6.1 20.9 7.3 14.2 2.4 9.5 9.1 8.6 12 2.5" fill="${color}" stroke="#1E242B" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    case 'ring':
      return `<svg viewBox="0 0 24 24" width="22" height="22"><circle cx="12" cy="12" r="8" fill="none" stroke="${color}" stroke-width="2.2" stroke-dasharray="3 2.5"/><circle cx="12" cy="12" r="3" fill="${color}"/></svg>`;
    case 'bar':
      return `<svg viewBox="0 0 24 24" width="22" height="22"><rect x="3" y="8.5" width="18" height="7" rx="3.5" fill="${color}" stroke="#1E242B" stroke-width="2"/></svg>`;
    case 'tile':
      return `<svg viewBox="0 0 24 24" width="22" height="22"><rect x="3.5" y="3.5" width="17" height="17" rx="4" fill="#FCFBF8" stroke="#1E242B" stroke-width="2"/><path d="M12 7v10M7 12h10" stroke="${color}" stroke-width="2.4" stroke-linecap="round"/></svg>`;
    case 'crystal':
      return `<svg viewBox="0 0 24 24" width="22" height="22"><polygon points="12,2.5 19,9 15.5,21 8.5,21 5,9" fill="${color}" stroke="#1E242B" stroke-width="2" stroke-linejoin="round"/><line x1="12" y1="2.5" x2="12" y2="21" stroke="#FCFBF8" stroke-width="1.4" opacity="0.7"/></svg>`;
    case 'pocket':
      return `<svg viewBox="0 0 24 24" width="22" height="22"><circle cx="12" cy="12" r="8.5" fill="${color}" stroke="#1E242B" stroke-width="2"/><circle cx="12" cy="12" r="4.5" fill="#1E242B"/></svg>`;
  }
}
