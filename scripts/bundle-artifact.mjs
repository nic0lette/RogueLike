#!/usr/bin/env node
// Bundles the entire Roguelike Prototype Lab (Hub + VECTOR v2 + SLIDE + CASCADE)
// into a single, 100% self-contained, zero-network HTML artifact.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const ARTIFACT_OUT =
  process.argv[2] ||
  '/home/antigravity/.gemini/jetski/brain/v1/default/jetski_remote_agents_3p_devbox/b86dcc5e-9bb8-4075-9e14-7b3e605fdedd/roguelike-lab.html';

function read(rel) {
  return fs.readFileSync(path.join(rootDir, rel), 'utf8');
}

// Convert clean named ESM source into a CommonJS-like factory body for our inline registry.
function transformModule(code, fromRel) {
  const fromDir = path.posix.dirname(fromRel);
  const exportedNames = [];

  // Rewrite import { a, b as c } from '...';
  let out = code.replace(
    /^import\s+\{([\s\S]*?)\}\s+from\s+['"]([^'"]+)['"];?\s*$/gm,
    (_, specs, specPath) => {
      const target = path.posix.normalize(path.posix.join(fromDir, specPath));
      const mappings = specs
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
        .map((s) => {
          const m = s.match(/^([A-Za-z0-9_$]+)(?:\s+as\s+([A-Za-z0-9_$]+))?$/);
          if (!m) throw new Error(`Unsupported import spec "${s}" in ${fromRel}`);
          return m[2] ? `${m[1]}: ${m[2]}` : m[1];
        })
        .join(', ');
      return `const { ${mappings} } = __req(${JSON.stringify(target)});`;
    }
  );

  // Rewrite export const/let/var/function/class declarations
  out = out.replace(
    /^export\s+(const|let|var|function|class)\s+([A-Za-z0-9_$]+)/gm,
    (_, kind, name) => {
      exportedNames.push(name);
      return `${kind} ${name}`;
    }
  );

  // Safe overrides for srcdoc navigation & history
  out = out.replace(
    /window\.location\.href\s*=\s*['"]\.\.\/\.\.\/index\.html['"];?/g,
    `window.parent.postMessage({ type: 'lab-home' }, '*');`
  );
  out = out.replace(
    /window\.history\.replaceState\(([^;]*)\);/g,
    `try { if (window.location.protocol !== 'about:' && window.location.protocol !== 'data:') window.history.replaceState($1); } catch {}`
  );

  // Escape closing script tags if any ever appeared in template strings
  out = out.replace(/<\/script>/gi, '<\\/script>');

  const exportAssign = exportedNames
    .map((n) => `__exp[${JSON.stringify(n)}] = ${n};`)
    .join('\n');

  return `${out}\n${exportAssign}\n`;
}

function buildPrototypeSrcdoc(name) {
  const html = read(`prototypes/${name}/index.html`);
  const bodyMatch = html.match(/<body[^>]*>([\s\S]*?)<\/body>/i);
  if (!bodyMatch) throw new Error(`No <body> in prototypes/${name}/index.html`);
  // Remove module script tags inside body
  const bodyInner = bodyMatch[1].replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '').trim();

  const sharedCss = read('shared/theme.css');
  const protoCss = read(`prototypes/${name}/styles.css`);

  const modFiles = [
    'shared/prng.js',
    'shared/audio.js',
    'shared/ui.js',
    `prototypes/${name}/upgrades.js`,
    `prototypes/${name}/engine.js`,
    `prototypes/${name}/renderer.js`,
    `prototypes/${name}/main.js`,
  ];

  const defs = modFiles
    .map((rel) => {
      const body = transformModule(read(rel), rel);
      return `__defs[${JSON.stringify(rel)}] = function(__exp, __req) {\n${body}\n};`;
    })
    .join('\n\n');

  const titleMatch = html.match(/<title>([^<]+)<\/title>/i);
  const title = titleMatch ? titleMatch[1] : name.toUpperCase();

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
<title>${title}</title>
<style>
${sharedCss}
${protoCss}
</style>
</head>
<body>
${bodyInner}
<script>
(function() {
  const __defs = Object.create(null);
  const __cache = Object.create(null);
  function __req(id) {
    if (__cache[id]) return __cache[id];
    const fn = __defs[id];
    if (!fn) throw new Error('Missing bundled module: ' + id);
    const exp = {};
    __cache[id] = exp;
    fn(exp, __req);
    return exp;
  }
  ${defs}
  __req(${JSON.stringify(`prototypes/${name}/main.js`)});
})();
<\/script>
</body>
</html>`;
}

function buildHubHtml() {
  const rootCss = read('shared/theme.css');
  const vectorDoc = buildPrototypeSrcdoc('vector');
  const slideDoc = buildPrototypeSrcdoc('slide');
  const cascadeDoc = buildPrototypeSrcdoc('cascade');

  const docsPayload = JSON.stringify({
    vector: vectorDoc,
    slide: slideDoc,
    cascade: cascadeDoc,
  }).replace(/<\/script>/gi, '<\\/script>');

  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover" />
<meta name="description" content="Self-contained Roguelike Prototype Lab — play VECTOR v2, CASCADE, and SLIDE offline." />
<title>Roguelike Prototype Lab — Self-Contained Playtest</title>
<link rel="icon" type="image/svg+xml" href="data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 32 32'%3E%3Crect width='32' height='32' rx='8' fill='%231E242B'/%3E%3Ccircle cx='16' cy='16' r='8' fill='%23D95D39'/%3E%3Ccircle cx='16' cy='16' r='3' fill='%23F6F2EA'/%3E%3C/svg%3E" />
<style>
${rootCss}

.lab-shell {
  padding: 18px 16px calc(16px + env(safe-area-inset-bottom));
  gap: 14px;
  overflow-y: auto;
  justify-content: space-between;
}
.lab-header { display: flex; flex-direction: column; gap: 6px; padding-top: 4px; }
.lab-kicker {
  font-family: var(--font-mono);
  font-size: 10.5px;
  font-weight: 700;
  letter-spacing: 0.14em;
  text-transform: uppercase;
  color: var(--ink-muted);
}
.lab-title {
  margin: 0;
  font-family: var(--font-display);
  font-size: 27px;
  font-weight: 700;
  letter-spacing: -0.03em;
  line-height: 1.06;
  color: var(--ink);
}
.lab-sub { margin: 0; font-size: 13.5px; line-height: 1.42; color: var(--ink-soft); }
.lab-pillars { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 2px; }
.pillar-chip {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.06em;
  text-transform: uppercase;
  padding: 4px 8px;
  border-radius: 7px;
  background: var(--bg-tray);
  border: 1px solid var(--line);
  color: var(--ink-soft);
}
.proto-list { display: flex; flex-direction: column; gap: 12px; margin: 4px 0; }
.proto-card {
  width: 100%;
  text-align: left;
  display: flex;
  flex-direction: column;
  gap: 10px;
  padding: 15px 15px 14px;
  border-radius: 20px;
  background: var(--bg-card);
  border: 1px solid var(--line-strong);
  box-shadow: var(--shadow-sm);
  color: var(--ink);
  transition: transform 0.12s ease, box-shadow 0.12s ease, border-color 0.15s ease;
}
.proto-card:hover { border-color: var(--ink); transform: translateY(-1px); }
.proto-card:active { transform: translateY(2px); box-shadow: var(--shadow-press); }
.proto-card.featured {
  border-color: var(--accent-terra);
  background: linear-gradient(145deg, #FDFBF7 0%, rgba(217, 93, 57, 0.065) 100%);
}
.proto-head { display: flex; align-items: center; gap: 12px; }
.proto-icon {
  width: 52px;
  height: 52px;
  min-width: 52px;
  border-radius: 15px;
  display: flex;
  align-items: center;
  justify-content: center;
  border: 1px solid var(--line);
}
.proto-icon svg { width: 32px; height: 32px; }
.icon-vector { background: var(--accent-terra-soft); color: #A63F22; }
.icon-slide { background: var(--accent-cobalt-soft); color: #264F79; }
.icon-cascade { background: var(--accent-sage-soft); color: #295E45; }
.proto-title-block { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
.proto-row { display: flex; align-items: center; justify-content: space-between; gap: 8px; }
.proto-name { font-family: var(--font-display); font-size: 19px; font-weight: 700; letter-spacing: -0.02em; line-height: 1.1; }
.proto-v2 { font-size: 12px; color: var(--accent-terra); font-family: var(--font-mono); font-weight: 700; letter-spacing: 0.06em; }
.proto-verb {
  font-family: var(--font-mono);
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.08em;
  text-transform: uppercase;
  padding: 3px 7px;
  border-radius: 6px;
  background: var(--bg-tray);
  border: 1px solid var(--line);
  color: var(--ink-soft);
}
.proto-verb.pick {
  background: var(--accent-terra-soft);
  color: #9E3F24;
  border-color: rgba(217, 93, 57, 0.28);
}
.proto-desc { margin: 0; font-size: 13px; line-height: 1.38; color: var(--ink-soft); }
.proto-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 8px;
  border-top: 1px solid var(--line);
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--ink-muted);
}
.proto-play { font-family: var(--font-display); font-weight: 700; font-size: 12.5px; color: var(--ink); letter-spacing: 0.02em; }
.proto-card.featured .proto-play { color: var(--accent-terra); }
.lab-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 8px;
  padding-top: 6px;
  border-top: 1px solid var(--line);
  font-family: var(--font-mono);
  font-size: 10.5px;
  color: var(--ink-muted);
}

/* Full-bleed game iframe host */
#player-view {
  position: fixed;
  inset: 0;
  width: 100%;
  height: 100dvh;
  display: none;
  background: var(--bg-page);
  z-index: 20;
}
#player-view.active { display: block; }
#game-frame {
  width: 100%;
  height: 100%;
  border: 0;
  display: block;
}
</style>
</head>
<body>
<main class="lab-stage" id="hub-view">
  <div class="app-shell lab-shell">
    <header class="lab-header">
      <div class="lab-kicker">EXPERIMENTS 01 – 03 • UNTHEMED • OFFLINE</div>
      <h1 class="lab-title">Roguelike Prototype Lab</h1>
      <p class="lab-sub">
        Three zen, low-mental-load roguelikes built for a relaxing 5–15 minute workday break. Pure horizontal upgrades, zero stat sticks.
      </p>
      <div class="lab-pillars">
        <span class="pillar-chip">Zen • No Timers</span>
        <span class="pillar-chip">No Stat Sticks</span>
        <span class="pillar-chip">Seeded Procgen</span>
        <span class="pillar-chip">5–15 Min Break</span>
      </div>
    </header>

    <section class="proto-list" aria-label="Playable prototypes">
      <button type="button" class="proto-card featured" id="play-vector" data-game="vector">
        <div class="proto-head">
          <div class="proto-icon icon-vector" aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="none">
              <path d="M5 24L15 8l12 16" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" stroke-dasharray="3.5 3.5" />
              <circle cx="15" cy="8" r="3.4" fill="currentColor" />
              <circle cx="27" cy="24" r="3.2" fill="none" stroke="currentColor" stroke-width="2.4" />
              <line x1="4" y1="4.5" x2="28" y2="4.5" stroke="currentColor" stroke-width="2" opacity="0.35" />
            </svg>
          </div>
          <div class="proto-title-block">
            <div class="proto-row">
              <span class="proto-name">VECTOR <span class="proto-v2">v2</span></span>
              <span class="proto-verb pick">Zen Pick</span>
            </div>
            <p class="proto-desc">Pull anywhere, watch bank shots chime off pegs &amp; pockets, build playful ricochet chains. Includes Cozy Mode &amp; Encore.</p>
          </div>
        </div>
        <div class="proto-meta">
          <span>5 Arenas • 24 Mods • Encore</span>
          <span class="proto-play">Play →</span>
        </div>
      </button>

      <button type="button" class="proto-card" id="play-cascade" data-game="cascade">
        <div class="proto-head">
          <div class="proto-icon icon-cascade" aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="none">
              <path d="M16 5v22M5 16h22" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" />
              <circle cx="16" cy="16" r="4.2" fill="currentColor" />
              <circle cx="16" cy="6" r="2.5" fill="none" stroke="currentColor" stroke-width="2" />
              <circle cx="26" cy="16" r="2.5" fill="none" stroke="currentColor" stroke-width="2" />
              <circle cx="6" cy="26" r="2.5" fill="currentColor" opacity="0.4" />
              <path d="M8 24l5-5" stroke="currentColor" stroke-width="2" stroke-dasharray="2.5 2.5" />
            </svg>
          </div>
          <div class="proto-title-block">
            <div class="proto-row">
              <span class="proto-name">CASCADE</span>
              <span class="proto-verb">Relay Web</span>
            </div>
            <p class="proto-desc">Calm domino-circuit tile drafting. Preview pulse chains and weave lush glowing relays at your own pace.</p>
          </div>
        </div>
        <div class="proto-meta">
          <span>7 Stages • Preview-Tap • 24 Mods</span>
          <span class="proto-play">Play →</span>
        </div>
      </button>

      <button type="button" class="proto-card" id="play-slide" data-game="slide">
        <div class="proto-head">
          <div class="proto-icon icon-slide" aria-hidden="true">
            <svg viewBox="0 0 32 32" fill="none">
              <rect x="4" y="4" width="24" height="24" rx="5" stroke="currentColor" stroke-width="2.2" opacity="0.4" />
              <circle cx="12" cy="16" r="4" fill="currentColor" />
              <path d="M17.5 16h7m0 0l-3.2-3.2M24.5 16l-3.2 3.2" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round" />
              <rect x="20" y="7" width="5" height="5" rx="1.2" fill="currentColor" opacity="0.35" />
            </svg>
          </div>
          <div class="proto-title-block">
            <div class="proto-row">
              <span class="proto-name">SLIDE</span>
              <span class="proto-verb">Push Grid</span>
            </div>
            <p class="proto-desc">5×5 kinetic tactics. Shove enemies into pits, ice wakes, springs, and each other with live push previews.</p>
          </div>
        </div>
        <div class="proto-meta">
          <span>6 Stages • Tap / Swipe • 18 Mods</span>
          <span class="proto-play">Play →</span>
        </div>
      </button>
    </section>

    <footer class="lab-footer">
      <span>Zero-network self-contained build</span>
      <span>Permadeath • Seeded</span>
    </footer>
  </div>
</main>

<div id="player-view" aria-live="polite">
  <iframe id="game-frame" title="Roguelike Prototype"></iframe>
</div>

<script>
(function() {
  const GAME_DOCS = ${docsPayload};
  const hubView = document.getElementById('hub-view');
  const playerView = document.getElementById('player-view');
  const frame = document.getElementById('game-frame');

  function openGame(key) {
    if (!GAME_DOCS[key]) return;
    frame.srcdoc = GAME_DOCS[key];
    hubView.style.display = 'none';
    playerView.classList.add('active');
  }

  function closeGame() {
    playerView.classList.remove('active');
    hubView.style.display = '';
    frame.srcdoc = '';
  }

  document.querySelectorAll('[data-game]').forEach((btn) => {
    btn.addEventListener('click', () => openGame(btn.dataset.game));
  });

  window.addEventListener('message', (ev) => {
    if (ev.data && ev.data.type === 'lab-home') {
      closeGame();
    }
  });
})();
<\/script>
</body>
</html>`;
}

const outHtml = buildHubHtml();
fs.mkdirSync(path.dirname(ARTIFACT_OUT), { recursive: true });
fs.writeFileSync(ARTIFACT_OUT, outHtml, 'utf8');
const kb = (Buffer.byteLength(outHtml, 'utf8') / 1024).toFixed(1);
console.log(`Bundled self-contained artifact: ${ARTIFACT_OUT} (${kb} KB)`);
