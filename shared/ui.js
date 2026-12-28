// Shared UI helpers for HUD, horizontal-upgrade drafts, mod inspector, run summary, and geometric SVG glyphs.

const SVG_NS = 'http://www.w3.org/2000/svg';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined && text !== null) node.textContent = String(text);
  return node;
}

const GLYPHS = {
  // Core UI icons
  home: `<path d="M4 11.5L12 5l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H14.5v-5.5h-5V20.5H5.5A1.5 1.5 0 0 1 4 19v-7.5z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>`,
  restart: `<path d="M19 12a7 7 0 1 1-2.05-4.95L19 9" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><path d="M19 4.5V9h-4.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/>`,
  soundOn: `<path d="M5 9.5h3.5L13 5.5v13l-4.5-4H5v-5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M16.2 9a4.2 4.2 0 0 1 0 6M18.6 6.6a7.6 7.6 0 0 1 0 10.8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
  soundOff: `<path d="M5 9.5h3.5L13 5.5v13l-4.5-4H5v-5z" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/><path d="M16.2 9.2l4.6 5.6M20.8 9.2l-4.6 5.6" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
  wait: `<circle cx="12" cy="12" r="4" fill="currentColor"/><circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="3 3"/>`,

  // Shared geometric upgrade glyphs
  bounce: `<path d="M4 18L11 6l9 12" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><circle cx="11" cy="6" r="2.2" fill="currentColor"/><line x1="3" y1="3.5" x2="21" y2="3.5" stroke="currentColor" stroke-width="1.6" opacity="0.45"/>`,
  magnet: `<circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M6 12a6 6 0 0 1 6-6M18 12a6 6 0 0 1-6 6M12 3v2M12 19v2M3 12h2M19 12h2" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
  repulse: `<circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M12 7V3.5M12 20.5V17M7 12H3.5M20.5 12H17M8.5 8.5L6 6M15.5 15.5L18 18M15.5 8.5L18 6M8.5 15.5L6 18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
  twin: `<circle cx="8.5" cy="12" r="3.6" fill="currentColor"/><circle cx="15.5" cy="12" r="3.6" fill="none" stroke="currentColor" stroke-width="2" stroke-dasharray="2.5 2"/>`,
  domino: `<rect x="4" y="6" width="6" height="12" rx="1.6" fill="none" stroke="currentColor" stroke-width="1.8"/><rect x="14" y="6" width="6" height="12" rx="1.6" fill="currentColor" transform="rotate(-14 17 12)"/>`,
  warp: `<path d="M5 17C5 10 10 5 17 5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M19 7c0 7-5 12-12 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="3 2.5"/><circle cx="5" cy="17" r="2.1" fill="currentColor"/><circle cx="19" cy="7" r="2.1" fill="none" stroke="currentColor" stroke-width="2"/>`,
  split: `<circle cx="6.5" cy="12" r="2.4" fill="currentColor"/><path d="M9 12h3M12 12l5-5M12 12l5 5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/><circle cx="18" cy="6.5" r="2.2" fill="currentColor"/><circle cx="18" cy="17.5" r="2.2" fill="currentColor"/>`,
  trail: `<path d="M4 17L10 9l5 6 5-9" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><circle cx="4" cy="17" r="1.8" fill="currentColor"/><circle cx="20" cy="6" r="2.4" fill="none" stroke="currentColor" stroke-width="1.9"/>`,
  phase: `<circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-dasharray="3 2"/><path d="M3.5 12h17" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>`,
  decoy: `<circle cx="8" cy="15" r="3.4" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="16" cy="9" r="3.4" fill="currentColor"/><path d="M10.5 13l3-2" stroke="currentColor" stroke-width="1.8" stroke-dasharray="2 2"/>`,
  tether: `<circle cx="6.5" cy="17" r="2.8" fill="currentColor"/><circle cx="17.5" cy="7" r="2.8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.8 14.8l6.4-5.6" stroke="currentColor" stroke-width="2" stroke-dasharray="2.5 2"/>`,
  well: `<circle cx="12" cy="12" r="8" fill="none" stroke="currentColor" stroke-width="1.6" opacity="0.4"/><circle cx="12" cy="12" r="5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>`,
  pulse: `<circle cx="12" cy="12" r="2.5" fill="currentColor"/><circle cx="12" cy="12" r="5.5" fill="none" stroke="currentColor" stroke-width="1.8"/><circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="1.4" opacity="0.55"/>`,
  shield: `<path d="M12 3.5l7 3v5.4c0 4.4-3 7.6-7 8.8-4-1.2-7-4.4-7-8.8V6.5l7-3z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>`,
  swap: `<path d="M5 9h12m0 0l-3-3m3 3l-3 3M19 15H7m0 0l3-3m-3 3l3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  link: `<circle cx="7" cy="12" r="3" fill="currentColor"/><circle cx="17" cy="12" r="3" fill="currentColor"/><path d="M10 12h4" stroke="currentColor" stroke-width="2.2"/>`,
  spike: `<path d="M4 18V6l4 3 4-4 4 4 4-3v12H4z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/>`,
  refresh: `<path d="M5 12a7 7 0 0 1 12-4.9M19 12a7 7 0 0 1-12 4.9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M17 4v3.5h-3.5M7 20v-3.5h3.5" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,

  // Slide glyphs
  ice: `<polygon points="12,3 20,12 12,21 4,12" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><polygon points="12,7.5 16,12 12,16.5 8,12" fill="currentColor" opacity="0.3"/>`,
  grapple: `<path d="M3.5 12h5m0 0L6 9.5M8.5 12L6 14.5M20.5 12h-5m0 0l2.5-2.5M15.5 12l2.5 2.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>`,
  vault: `<path d="M5 16c1.5-8 12.5-8 14 0" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round"/><circle cx="12" cy="15.5" r="2.8" fill="none" stroke="currentColor" stroke-width="2"/><path d="M16.8 14.2L19 16l2-1.9" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/>`,
  newton: `<circle cx="6.5" cy="12" r="2.5" fill="currentColor"/><circle cx="12" cy="12" r="2.5" fill="none" stroke="currentColor" stroke-width="1.9"/><circle cx="17.5" cy="12" r="2.5" fill="currentColor"/><path d="M4 6h16" stroke="currentColor" stroke-width="1.5" opacity="0.4"/>`,
  plow: `<path d="M12 19V5m0 0L9 8m3-3l3 3M8 12H3.5M16 12h4.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  bolt: `<path d="M13 3L6 13h5l-1 8 8-10h-5l0-8z" fill="currentColor"/>`,
  block: `<rect x="5" y="5" width="14" height="14" rx="3" fill="none" stroke="currentColor" stroke-width="2"/><rect x="9" y="9" width="6" height="6" rx="1" fill="currentColor"/>`,
  wrap: `<path d="M4 12h16M16 8l4 4-4 4" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round"/><line x1="3.5" y1="5" x2="3.5" y2="19" stroke="currentColor" stroke-width="1.8" stroke-dasharray="2.5 2"/><line x1="20.5" y1="5" x2="20.5" y2="19" stroke="currentColor" stroke-width="1.8" stroke-dasharray="2.5 2"/>`,
  diag: `<path d="M6 18L18 6M14 6h4v4M10 18H6v-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  recoil: `<circle cx="15" cy="12" r="3" fill="currentColor"/><path d="M10 12H4m0 0l3-3m-3 3l3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  obelisk: `<polygon points="12,3 17,9 17,20 7,20 7,9" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><line x1="12" y1="7" x2="12" y2="16" stroke="currentColor" stroke-width="1.8"/>`,
  rotate: `<path d="M17.5 8.5A7 7 0 1 0 19 12" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path d="M18 4.5v4.2h-4.2" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  spring: `<path d="M6 18h12M7 15l10-3-10-3 10-3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  hook: `<path d="M7 17h6a4 4 0 0 0 0-8H6m0 0l3-3M6 9l3 3" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  redirect: `<circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M12 4v3M12 17v3M20 12h-3M7 12H4M15.5 6.5l2.5 2.5" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>`,

  // Cascade glyphs
  cross: `<path d="M12 4v16M4 12h16" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>`,
  crossDiag: `<path d="M5.5 5.5l13 13M18.5 5.5l-13 13" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><circle cx="12" cy="12" r="2.2" fill="currentColor"/>`,
  beamH: `<path d="M3 12h18M6.5 8.5L3 12l3.5 3.5M17.5 8.5L21 12l-3.5 3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  beamV: `<path d="M12 3v18M8.5 6.5L12 3l3.5 3.5M8.5 17.5L12 21l3.5-3.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>`,
  prism: `<polygon points="12,4 20,18 4,18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 9l4 7H8l4-7z" fill="currentColor" opacity="0.28"/>`,
  mirror: `<line x1="6" y1="18" x2="18" y2="6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M6 8h5M16 13v5" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" opacity="0.6"/>`,
  nova: `<circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M12 3.5v3M12 17.5v3M3.5 12h3M17.5 12h3M6 6l2.2 2.2M15.8 15.8L18 18M18 6l-2.2 2.2M8.2 15.8L6 18" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>`,
  corner: `<path d="M5 19V5h14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/><circle cx="9" cy="9" r="2.2" fill="currentColor"/><circle cx="14" cy="14" r="2.2" fill="none" stroke="currentColor" stroke-width="1.8"/>`,
  amp: `<rect x="4.5" y="4.5" width="15" height="15" rx="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 15l6-6M9 9l6 6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/>`,
  conduit: `<circle cx="12" cy="12" r="4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M2.5 12H8M16 12h5.5M12 2.5V8M12 16v5.5" stroke="currentColor" stroke-width="1.9" stroke-linecap="round"/>`,
  battery: `<rect x="4" y="7" width="14" height="10" rx="2" fill="none" stroke="currentColor" stroke-width="2"/><line x1="20" y1="10" x2="20" y2="14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><rect x="7" y="10" width="8" height="4" rx="1" fill="currentColor"/>`,
  shift: `<path d="M5 12h11M13 8l4 4-4 4" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" stroke-linejoin="round"/><rect x="4" y="5" width="4" height="4" rx="1" fill="currentColor" opacity="0.45"/><rect x="4" y="15" width="4" height="4" rx="1" fill="currentColor" opacity="0.45"/>`,
};

export function createIconSvg(glyphName, color = 'currentColor') {
  const svg = document.createElementNS(SVG_NS, 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('aria-hidden', 'true');
  svg.style.color = color;
  svg.innerHTML = GLYPHS[glyphName] || GLYPHS.pulse;
  return svg;
}

export function tagClassFor(tag = '') {
  const upper = String(tag).toUpperCase();
  if (upper.includes('BOUNCE') || upper.includes('SHOVE') || upper.includes('COLLISION') || upper.includes('ATTACK')) {
    return 'tag-terra';
  }
  if (upper.includes('TILE') || upper.includes('ARENA') || upper.includes('RELAY') || upper.includes('ECHO') || upper.includes('CLEAR')) {
    return 'tag-sage';
  }
  if (upper.includes('WAIT') || upper.includes('REST') || upper.includes('CHAIN') || upper.includes('AMP')) {
    return 'tag-ochre';
  }
  return 'tag-cobalt';
}

export function renderHud(container, opts = {}) {
  const {
    gameName = 'LAB',
    seed = '',
    stage = 1,
    totalStages = 6,
    shields = 3,
    maxShields = 3,
    tempShields = 0,
    muted = false,
    metricText = '',
    onHome = null,
    onRestart = null,
    onToggleMute = null,
  } = opts;

  container.innerHTML = '';

  const left = el('div', 'hud-group');
  if (onHome) {
    const homeBtn = el('button', 'icon-btn');
    homeBtn.type = 'button';
    homeBtn.setAttribute('aria-label', 'Back to Lab');
    homeBtn.title = 'Lab';
    homeBtn.appendChild(createIconSvg('home'));
    homeBtn.addEventListener('click', onHome);
    left.appendChild(homeBtn);
  }
  const titleWrap = el('div', 'hud-title-wrap');
  titleWrap.appendChild(el('span', 'hud-game-name', gameName));
  if (seed) titleWrap.appendChild(el('span', 'hud-seed', `#${seed}`));
  left.appendChild(titleWrap);

  const center = el('div', 'hud-meters');
  const stagePips = el('div', 'stage-pips');
  stagePips.setAttribute('aria-label', `Stage ${stage} of ${totalStages}`);
  for (let i = 1; i <= totalStages; i++) {
    const pip = el('span', 'stage-pip');
    if (i < stage) pip.classList.add('done');
    else if (i === stage) pip.classList.add('current');
    if (i === totalStages) pip.classList.add('boss');
    stagePips.appendChild(pip);
  }
  center.appendChild(stagePips);

  const shieldRow = el('div', 'hud-group');
  if (metricText) {
    shieldRow.appendChild(el('span', 'hud-metric-pill', metricText));
  }
  const shieldPips = el('div', 'shield-pips');
  shieldPips.setAttribute('aria-label', `${shields} of ${maxShields} shields`);
  for (let i = 0; i < maxShields; i++) {
    const sp = el('span', 'shield-pip');
    if (i >= shields) sp.classList.add('empty');
    shieldPips.appendChild(sp);
  }
  for (let i = 0; i < tempShields; i++) {
    const tp = el('span', 'shield-pip temp');
    shieldPips.appendChild(tp);
  }
  shieldRow.appendChild(shieldPips);
  center.appendChild(shieldRow);

  const right = el('div', 'hud-group');
  if (onToggleMute) {
    const muteBtn = el('button', 'icon-btn');
    muteBtn.type = 'button';
    muteBtn.setAttribute('aria-label', muted ? 'Unmute audio' : 'Mute audio');
    muteBtn.appendChild(createIconSvg(muted ? 'soundOff' : 'soundOn'));
    muteBtn.addEventListener('click', onToggleMute);
    right.appendChild(muteBtn);
  }
  if (onRestart) {
    const restartBtn = el('button', 'icon-btn');
    restartBtn.type = 'button';
    restartBtn.setAttribute('aria-label', 'Restart run');
    restartBtn.appendChild(createIconSvg('restart'));
    restartBtn.addEventListener('click', onRestart);
    right.appendChild(restartBtn);
  }

  container.appendChild(left);
  container.appendChild(center);
  container.appendChild(right);
}

export function renderModStrip(container, mods = [], onInspect = null, emptyLabel = 'NO MODS YET') {
  container.innerHTML = '';
  if (!mods.length) {
    container.appendChild(el('span', 'mod-chip empty-label', emptyLabel));
    return;
  }
  for (const mod of mods) {
    const chip = el('button', 'mod-chip');
    chip.type = 'button';
    chip.appendChild(createIconSvg(mod.glyph || 'pulse', mod.color || '#1E242B'));
    chip.appendChild(document.createTextNode(mod.name));
    if (onInspect) {
      chip.addEventListener('click', () => onInspect(mod));
    }
    container.appendChild(chip);
  }
}

export function spawnFloatBadge(layerEl, xPct, yPct, text, color = '#1E242B') {
  if (!layerEl) return;
  const badge = el('div', 'float-badge', text);
  badge.style.left = `${Math.max(12, Math.min(88, xPct))}%`;
  badge.style.top = `${Math.max(10, Math.min(88, yPct))}%`;
  badge.style.background = color;
  layerEl.appendChild(badge);
  setTimeout(() => {
    badge.remove();
  }, 980);
}

export function clearModal(rootEl) {
  const existing = rootEl.querySelector('.modal-backdrop');
  if (existing) existing.remove();
}

export function showModDraft(rootEl, options, onSelect, meta = {}) {
  clearModal(rootEl);
  const {
    kicker = 'STAGE CLEAR',
    title = 'Pick 1 Mod',
    subtitle = 'Every choice reshapes your rules.',
    ownedCount = 0,
  } = meta;

  const backdrop = el('div', 'modal-backdrop');
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');

  const sheet = el('div', 'modal-sheet');
  sheet.appendChild(el('div', 'modal-kicker', `${kicker}${ownedCount ? ` • ${ownedCount} ACTIVE` : ''}`));
  sheet.appendChild(el('h2', 'modal-title', title));
  if (subtitle) sheet.appendChild(el('p', 'modal-sub', subtitle));

  const list = el('div', 'draft-list');
  options.forEach((mod, idx) => {
    const card = el('button', 'draft-card');
    card.type = 'button';
    card.dataset.modId = mod.id;
    card.dataset.draftIndex = String(idx);
    if (mod.synergyNote) card.classList.add('synergy');

    const glyphBox = el('div', 'draft-glyph');
    glyphBox.appendChild(createIconSvg(mod.glyph || 'pulse', mod.color || '#1E242B'));

    const body = el('div', 'draft-body');
    const top = el('div', 'draft-top');
    top.appendChild(el('span', 'draft-name', mod.name));
    if (mod.tag) {
      top.appendChild(el('span', `draft-tag ${tagClassFor(mod.tag)}`, mod.tag));
    }
    body.appendChild(top);
    body.appendChild(el('div', 'draft-rule', mod.rule || mod.desc || ''));
    if (mod.synergyNote) {
      body.appendChild(el('div', 'draft-synergy-note', `★ ${mod.synergyNote}`));
    }

    card.appendChild(glyphBox);
    card.appendChild(body);
    card.addEventListener('click', () => {
      clearModal(rootEl);
      onSelect(mod, idx);
    });
    list.appendChild(card);
  });

  sheet.appendChild(list);
  backdrop.appendChild(sheet);
  rootEl.appendChild(backdrop);
  return backdrop;
}

export function showRouteChoice(rootEl, routes, onSelect, meta = {}) {
  clearModal(rootEl);
  const { kicker = 'NEXT ROOM', title = 'Choose Path' } = meta;

  const backdrop = el('div', 'modal-backdrop');
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');

  const sheet = el('div', 'modal-sheet');
  sheet.appendChild(el('div', 'modal-kicker', kicker));
  sheet.appendChild(el('h2', 'modal-title', title));

  const grid = el('div', 'route-grid');
  routes.forEach((route, idx) => {
    const btn = el('button', 'route-card');
    btn.type = 'button';
    btn.dataset.routeId = route.id || String(idx);
    btn.appendChild(el('span', `draft-tag ${tagClassFor(route.tag || 'ARENA')}`, route.tag || 'ROOM'));
    btn.appendChild(el('div', 'draft-name', route.title));
    btn.appendChild(el('div', 'draft-rule', route.rule));
    btn.addEventListener('click', () => {
      clearModal(rootEl);
      onSelect(route, idx);
    });
    grid.appendChild(btn);
  });

  sheet.appendChild(grid);
  backdrop.appendChild(sheet);
  rootEl.appendChild(backdrop);
  return backdrop;
}

export function showModInspector(rootEl, mod) {
  clearModal(rootEl);
  const backdrop = el('div', 'modal-backdrop');
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');

  const sheet = el('div', 'modal-sheet');
  const head = el('div', 'inspector-head');
  const glyphBox = el('div', 'draft-glyph');
  glyphBox.appendChild(createIconSvg(mod.glyph || 'pulse', mod.color || '#1E242B'));

  const info = el('div', 'draft-body');
  if (mod.tag) info.appendChild(el('span', `draft-tag ${tagClassFor(mod.tag)}`, mod.tag));
  info.appendChild(el('h2', 'modal-title', mod.name));

  head.appendChild(glyphBox);
  head.appendChild(info);
  sheet.appendChild(head);
  sheet.appendChild(el('p', 'modal-sub', mod.rule || mod.desc || ''));
  if (mod.kind) {
    sheet.appendChild(el('div', 'modal-kicker', `TYPE: ${mod.kind}`));
  }

  const closeBtn = el('button', 'btn btn-primary', 'Close');
  closeBtn.type = 'button';
  closeBtn.addEventListener('click', () => clearModal(rootEl));
  sheet.appendChild(closeBtn);

  backdrop.addEventListener('click', (e) => {
    if (e.target === backdrop) clearModal(rootEl);
  });
  backdrop.appendChild(sheet);
  rootEl.appendChild(backdrop);
}

export function showRunSummary(rootEl, summary, handlers = {}) {
  clearModal(rootEl);
  const {
    won = false,
    seed = 'LAB001',
    stage = 1,
    totalStages = 6,
    turns = 0,
    bestChain = 0,
    extraLabel = 'CLEARED',
    extraValue = 0,
    mods = [],
    subtitle = '',
  } = summary;

  const { onNewRun, onReplaySeed, onBackToLab } = handlers;

  const backdrop = el('div', 'modal-backdrop');
  backdrop.setAttribute('role', 'dialog');
  backdrop.setAttribute('aria-modal', 'true');

  const sheet = el('div', 'modal-sheet');
  sheet.appendChild(el('div', 'modal-kicker', `${won ? 'RUN COMPLETE' : 'RUN ENDED'} • #${seed}`));
  sheet.appendChild(el('h2', 'modal-title', won ? 'Cleared!' : 'Out of Shields'));
  if (subtitle) sheet.appendChild(el('p', 'modal-sub', subtitle));

  const stats = el('div', 'summary-stats');
  const pairs = [
    ['STAGE', `${Math.min(stage, totalStages)} / ${totalStages}`],
    ['TURNS', String(turns)],
    ['BEST CHAIN', String(bestChain)],
    [extraLabel, String(extraValue)],
  ];
  for (const [label, val] of pairs) {
    const tile = el('div', 'stat-tile');
    tile.appendChild(el('span', 'stat-label', label));
    tile.appendChild(el('span', 'stat-value', val));
    stats.appendChild(tile);
  }
  sheet.appendChild(stats);

  if (mods && mods.length) {
    sheet.appendChild(el('div', 'modal-kicker', `MODS (${mods.length})`));
    const modWrap = el('div', 'summary-mods');
    for (const mod of mods) {
      const chip = el('span', 'mod-chip');
      chip.appendChild(createIconSvg(mod.glyph || 'pulse', mod.color || '#1E242B'));
      chip.appendChild(document.createTextNode(mod.name));
      modWrap.appendChild(chip);
    }
    sheet.appendChild(modWrap);
  }

  const actions = el('div', 'summary-actions');
  if (onNewRun) {
    const btn = el('button', `btn ${won ? 'btn-sage' : 'btn-terra'} full`, 'New Run');
    btn.type = 'button';
    btn.id = 'btn-new-run';
    btn.addEventListener('click', () => {
      clearModal(rootEl);
      onNewRun();
    });
    actions.appendChild(btn);
  }
  if (onReplaySeed) {
    const btn = el('button', 'btn btn-secondary', 'Replay Seed');
    btn.type = 'button';
    btn.id = 'btn-replay-seed';
    btn.addEventListener('click', () => {
      clearModal(rootEl);
      onReplaySeed(seed);
    });
    actions.appendChild(btn);
  }
  if (onBackToLab) {
    const btn = el('button', 'btn btn-secondary', 'Lab');
    btn.type = 'button';
    btn.id = 'btn-summary-lab';
    btn.addEventListener('click', () => {
      clearModal(rootEl);
      onBackToLab();
    });
    actions.appendChild(btn);
  }
  sheet.appendChild(actions);

  backdrop.appendChild(sheet);
  rootEl.appendChild(backdrop);
  return backdrop;
}

export function setMicroHint(container, text) {
  const existing = container.querySelector('.micro-hint');
  if (!text) {
    if (existing) existing.remove();
    return;
  }
  if (existing && existing.textContent === text) return;
  if (existing) existing.remove();
  const hint = el('div', 'micro-hint', text);
  container.appendChild(hint);
}
