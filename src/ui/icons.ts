import type { LegendItem } from '../core/types';

export function getUpgradeIconSvg(icon: string): string {
  const s = (inner: string) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${inner}</svg>`;

  switch (icon) {
    case 'echo':
      return s('<circle cx="9" cy="12" r="5"/><circle cx="15.5" cy="12" r="5" stroke-dasharray="2.5 2.5"/>');
    case 'wave':
      return s('<circle cx="12" cy="12" r="3"/><circle cx="12" cy="12" r="7" stroke-opacity="0.75"/><circle cx="12" cy="12" r="10" stroke-dasharray="2 3"/>');
    case 'bolt':
    case 'tether':
      return s('<path d="M13 2L5 14h6l-1 8 8-12h-6l1-8z"/>');
    case 'magnet':
      return s('<path d="M6 4v7a6 6 0 0 0 12 0V4"/><path d="M6 7h4M14 7h4"/>');
    case 'split':
      return s('<circle cx="6" cy="12" r="2.5"/><circle cx="17" cy="7" r="2.5"/><circle cx="17" cy="17" r="2.5"/><path d="M8.5 11L14.5 8M8.5 13L14.5 16"/>');
    case 'warp':
      return s('<path d="M4 12a8 8 0 0 1 13.5-5.7"/><path d="M20 12a8 8 0 0 1-13.5 5.7"/><polyline points="14 6 18 6.5 17.5 10.5"/><polyline points="10 18 6 17.5 6.5 13.5"/>');
    case 'mine':
    case 'trail':
      return s('<circle cx="12" cy="12" r="4.5" fill="currentColor" fill-opacity="0.25"/><path d="M12 3v3M12 18v3M3 12h3M18 12h3M5.6 5.6l2.1 2.1M16.3 16.3l2.1 2.1M18.4 5.6l-2.1 2.1M7.7 16.3l-2.1 2.1"/>');
    case 'vortex':
      return s('<path d="M12 12c2-2 5-1.5 5 1s-3 5-7 4-6-5-4-9 8-4 11-1"/>');
    case 'pinball':
    case 'bounce':
      return s('<path d="M4 17l5-5 4 4 7-9"/><polyline points="15 7 20 7 20 12"/>');
    case 'beam':
      return s('<path d="M3 12h18"/><path d="M7 7l-4 5 4 5M17 7l4 5-4 5"/>');
    case 'chain':
      return s('<rect x="3" y="9" width="7" height="6" rx="3"/><rect x="14" y="9" width="7" height="6" rx="3"/><path d="M10 12h4"/>');
    case 'orbit':
      return s('<circle cx="12" cy="12" r="3" fill="currentColor"/><ellipse cx="12" cy="12" rx="9" ry="4.5" transform="rotate(-25 12 12)"/><circle cx="19" cy="8.5" r="1.6" fill="currentColor"/>');
    case 'boomerang':
      return s('<path d="M5 17C5 10 10 5 17 5c1.5 0 2.5 1 2 2.5-3 1.5-6 3.5-8.5 6.5L7 19c-1.2.4-2-.6-2-2z"/>');
    case 'wake':
      return s('<path d="M4 8c4 0 4 8 8 8s4-8 8-8"/><path d="M4 15c3 0 4-3 8-3s5 3 8 3" stroke-opacity="0.65"/>');
    case 'dash':
      return s('<path d="M4 12h13"/><polyline points="12 6 18 12 12 18"/><path d="M3 7h4M3 17h4" stroke-opacity="0.6"/>');
    case 'domino':
      return s('<rect x="4" y="6" width="5" height="12" rx="1.5"/><rect x="11" y="6" width="5" height="12" rx="1.5" transform="rotate(14 13.5 18)"/>');
    case 'pulse':
      return s('<circle cx="12" cy="12" r="8"/><path d="M7 12h2.5l1.5-3 2 6 1.5-3H17"/>');
    case 'seed':
    case 'ricochet':
      return s('<polygon points="12,3 20,12 12,21 4,12"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>');
    case 'mirror':
      return s('<circle cx="8" cy="12" r="4"/><circle cx="16" cy="12" r="4" stroke-opacity="0.6"/><line x1="12" y1="4" x2="12" y2="20" stroke-dasharray="2 2"/>');
    case 'sweep':
      return s('<path d="M12 12L4 7M12 12l8-5"/><path d="M5 17a9 9 0 0 1 14 0" stroke-dasharray="2.5 2"/>');
    case 'pierce':
      return s('<line x1="3" y1="12" x2="21" y2="12"/><polyline points="15 6 21 12 15 18"/><line x1="10" y1="5" x2="10" y2="19" stroke-opacity="0.6"/>');
    case 'bulldoze':
      return s('<rect x="3" y="8" width="9" height="8" rx="2"/><polyline points="14 8 18 12 14 16"/><polyline points="18 8 22 12 18 16"/>');
    case 'spark':
      return s('<path d="M12 3l2.2 6.8L21 12l-6.8 2.2L12 21l-2.2-6.8L3 12l6.8-2.2L12 3z"/>');
    case 'swap':
      return s('<path d="M4 9h14l-3-3M20 15H6l3 3"/>');
    case 'cross':
      return s('<path d="M12 3v18M3 12h18"/><circle cx="12" cy="12" r="3" fill="currentColor" fill-opacity="0.25"/>');
    case 'clone':
      return s('<rect x="5" y="7" width="8" height="10" rx="2"/><rect x="11" y="5" width="8" height="10" rx="2" stroke-dasharray="2.5 2"/>');
    case 'bomb':
      return s('<circle cx="12" cy="13" r="6.5"/><path d="M12 6.5V4M15 4l2-1.5"/>');
    default:
      return s('<polygon points="12,3 21,12 12,21 3,12"/>');
  }
}

export function getUiIconSvg(name: 'soundOn' | 'soundOff' | 'restart' | 'heart' | 'star' | 'trophy' | 'skull'): string {
  switch (name) {
    case 'soundOn':
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5" fill="currentColor" fill-opacity="0.18"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M18.8 5.5a9 9 0 0 1 0 13"/></svg>';
    case 'soundOff':
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="22" y1="9" x2="16" y2="15"/><line x1="16" y1="9" x2="22" y2="15"/></svg>';
    case 'restart':
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.3" stroke-linecap="round" stroke-linejoin="round"><path d="M3 12a9 9 0 1 0 3-6.7L3 8"/><polyline points="3 3 3 8 8 8"/></svg>';
    case 'heart':
      return '<svg viewBox="0 0 24 24" fill="#DE5B46" stroke="#22252B" stroke-width="1.4" stroke-linejoin="round"><path d="M12 20.5S4 15.2 4 9.2A4.6 4.6 0 0 1 12 6a4.6 4.6 0 0 1 8 3.2c0 6-8 11.3-8 11.3z"/></svg>';
    case 'star':
      return '<svg viewBox="0 0 24 24" fill="#E5A93B" stroke="#22252B" stroke-width="1.6" stroke-linejoin="round"><polygon points="12 2.5 14.9 8.6 21.6 9.5 16.7 14.2 17.9 20.9 12 17.7 6.1 20.9 7.3 14.2 2.4 9.5 9.1 8.6 12 2.5"/></svg>';
    case 'trophy':
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0V4z"/><path d="M7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3"/></svg>';
    case 'skull':
      return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3a7 7 0 0 0-7 7c0 2.5 1.3 4.7 3 6v3h8v-3c1.7-1.3 3-3.5 3-6a7 7 0 0 0-7-7z"/><circle cx="9.5" cy="11" r="1.2" fill="currentColor"/><circle cx="14.5" cy="11" r="1.2" fill="currentColor"/></svg>';
  }
}

export function getLegendShapeSvg(shape: LegendItem['shape'], color: string): string {
  switch (shape) {
    case 'player':
      return `<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="12" r="9" fill="${color}" stroke="#22252B" stroke-width="2"/><circle cx="12" cy="12" r="3.4" fill="#FCFBF8"/></svg>`;
    case 'circle':
      return `<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="12" r="8.5" fill="${color}" stroke="#22252B" stroke-width="2"/></svg>`;
    case 'square':
    case 'monolith':
      return `<svg viewBox="0 0 24 24" width="20" height="20"><rect x="4" y="4" width="16" height="16" rx="4" fill="${color}" stroke="#22252B" stroke-width="2"/></svg>`;
    case 'triangle':
      return `<svg viewBox="0 0 24 24" width="20" height="20"><polygon points="12,3 21,19 3,19" fill="${color}" stroke="#22252B" stroke-width="2" stroke-linejoin="round"/></svg>`;
    case 'diamond':
      return `<svg viewBox="0 0 24 24" width="20" height="20"><polygon points="12,3 21,12 12,21 3,12" fill="${color}" stroke="#22252B" stroke-width="2" stroke-linejoin="round"/></svg>`;
    case 'hexagon':
      return `<svg viewBox="0 0 24 24" width="20" height="20"><polygon points="12,2.5 20.5,7.2 20.5,16.8 12,21.5 3.5,16.8 3.5,7.2" fill="${color}" stroke="#22252B" stroke-width="2" stroke-linejoin="round"/></svg>`;
    case 'octagon':
      return `<svg viewBox="0 0 24 24" width="20" height="20"><polygon points="8.2,3 15.8,3 21,8.2 21,15.8 15.8,21 8.2,21 3,15.8 3,8.2" fill="${color}" stroke="#22252B" stroke-width="2" stroke-linejoin="round"/></svg>`;
    case 'star':
      return `<svg viewBox="0 0 24 24" width="20" height="20"><polygon points="12 2.5 14.9 8.6 21.6 9.5 16.7 14.2 17.9 20.9 12 17.7 6.1 20.9 7.3 14.2 2.4 9.5 9.1 8.6 12 2.5" fill="${color}" stroke="#22252B" stroke-width="1.6" stroke-linejoin="round"/></svg>`;
    case 'ring':
      return `<svg viewBox="0 0 24 24" width="20" height="20"><circle cx="12" cy="12" r="8" fill="none" stroke="${color}" stroke-width="2" stroke-dasharray="3 2.5"/><circle cx="12" cy="12" r="3" fill="${color}"/></svg>`;
  }
}
