// Crisp Canvas 2D renderer for CASCADE with warm ceramic tray, tactile domino tiles,
// glowing preview pulse webs, and beat-by-beat cascade playback animations.

import { TILE_MAP } from './upgrades.js';

const PALETTE = {
  paper: '#F6F2EA',
  card: '#FDFBF7',
  tray: '#E9E2D4',
  trayRim: '#D8CEBC',
  socket: '#DDD4C3',
  socketDark: '#CFC4B0',
  ink: '#1E242B',
  inkSoft: '#4F5861',
  inkMuted: '#7C8287',
  terra: '#D95D39',
  terraDark: '#9E3F24',
  sage: '#3D8361',
  sageDark: '#285C43',
  ochre: '#D99B26',
  ochreDark: '#8C610B',
  cobalt: '#366899',
  cobaltDark: '#244B73',
  stoneTop: '#8C867B',
  stoneMid: '#777167',
  stoneRim: '#5A554D',
};

function roundRectPath(ctx, x, y, w, h, r) {
  const rad = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + rad, y);
  ctx.arcTo(x + w, y, x + w, y + h, rad);
  ctx.arcTo(x + w, y + h, x, y + h, rad);
  ctx.arcTo(x, y + h, x, y, rad);
  ctx.arcTo(x, y, x + w, y, rad);
  ctx.closePath();
}

function chainColor(chain, amped = false) {
  if (amped) return PALETTE.ochre;
  if (chain >= 4) return PALETTE.terra;
  if (chain >= 2) return PALETTE.ochre;
  return PALETTE.cobalt;
}

export class CascadeRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(2.5, window.devicePixelRatio || 1);

    this.state = null;
    this.preview = null;
    this.selectedHandIndex = -1;
    this.selectedCell = null; // { col, row }
    this.bestHintCell = null; // { col, row, chainCount, totalKills }

    // Layout metrics in CSS pixels
    this.width = 360;
    this.height = 360;
    this.trayX = 0;
    this.trayY = 0;
    this.trayW = 0;
    this.trayH = 0;
    this.cellSize = 72;
    this.gap = 8;
    this.pad = 12;

    // Animation state
    this.rafId = null;
    this.startTime = performance.now();
    this.animating = false;
    this.activePulses = []; // { fromCol, fromRow, toCol, toRow, chain, color, born, dur, wrapped, amped }
    this.rings = []; // { col, row, color, born, dur, maxR }
    this.floats = []; // { col, row, text, color, born, dur }
    this.sparks = []; // { x, y, vx, vy, color, born, dur, size }
    this.shakes = new Map(); // "col,row" -> { born, dur, amp }
    this.boardShake = { born: -9999, dur: 0, amp: 0 };
    this.flashCells = new Map(); // "col,row" -> { color, born, dur }
    this.scheduledTimers = [];
  }

  start() {
    if (this.rafId) return;
    const loop = (now) => {
      this.render(now);
      this.rafId = requestAnimationFrame(loop);
    };
    this.rafId = requestAnimationFrame(loop);
  }

  destroy() {
    if (this.rafId) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    this._clearTimers();
  }

  _clearTimers() {
    for (const id of this.scheduledTimers) clearTimeout(id);
    this.scheduledTimers = [];
  }

  setState(state) {
    this.state = state;
    this.resize();
  }

  setPreview(preview, selectedHandIndex = -1, selectedCell = null) {
    this.preview = preview;
    this.selectedHandIndex = selectedHandIndex;
    this.selectedCell = selectedCell;
  }

  setBestHint(cell = null) {
    this.bestHintCell = cell;
  }

  resize() {
    if (!this.canvas || !this.canvas.parentElement) return;
    const rect = this.canvas.parentElement.getBoundingClientRect();
    const availW = Math.max(220, rect.width - 16);
    const availH = Math.max(220, rect.height - 12);

    const cols = this.state ? this.state.cols : 4;
    const rows = this.state ? this.state.rows : 4;
    const gap = Math.max(6, Math.min(10, Math.round(availW * 0.022)));
    const pad = Math.max(10, Math.min(15, Math.round(availW * 0.036)));

    const maxCellW = (availW - pad * 2 - gap * (cols - 1)) / cols;
    const maxCellH = (availH - pad * 2 - gap * (rows - 1)) / rows;
    const cellSize = Math.floor(Math.max(46, Math.min(88, maxCellW, maxCellH)));

    const trayW = cols * cellSize + (cols - 1) * gap + pad * 2;
    const trayH = rows * cellSize + (rows - 1) * gap + pad * 2;

    this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
    this.width = trayW + 16;
    this.height = trayH + 18;
    this.trayX = 8;
    this.trayY = 6;
    this.trayW = trayW;
    this.trayH = trayH;
    this.cellSize = cellSize;
    this.gap = gap;
    this.pad = pad;

    this.canvas.style.width = `${this.width}px`;
    this.canvas.style.height = `${this.height}px`;
    this.canvas.width = Math.round(this.width * this.dpr);
    this.canvas.height = Math.round(this.height * this.dpr);
  }

  cellRect(col, row) {
    return {
      x: this.trayX + this.pad + col * (this.cellSize + this.gap),
      y: this.trayY + this.pad + row * (this.cellSize + this.gap),
      w: this.cellSize,
      h: this.cellSize,
    };
  }

  cellCenter(col, row) {
    const r = this.cellRect(col, row);
    return { x: r.x + r.w / 2, y: r.y + r.h / 2 };
  }

  cellAtPoint(clientX, clientY) {
    if (!this.state) return null;
    const rect = this.canvas.getBoundingClientRect();
    const x = clientX - rect.left;
    const y = clientY - rect.top;

    for (let r = 0; r < this.state.rows; r++) {
      for (let c = 0; c < this.state.cols; c++) {
        const cr = this.cellRect(c, r);
        if (x >= cr.x - this.gap / 2 && x <= cr.x + cr.w + this.gap / 2 && y >= cr.y - this.gap / 2 && y <= cr.y + cr.h + this.gap / 2) {
          return { col: c, row: r };
        }
      }
    }
    return null;
  }

  _spawnSparks(col, row, color, count = 8) {
    const { x, y } = this.cellCenter(col, row);
    const now = performance.now();
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + Math.random() * 0.5;
      const spd = 28 + Math.random() * 68;
      this.sparks.push({
        x,
        y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd,
        color,
        born: now,
        dur: 380 + Math.random() * 200,
        size: 2.5 + Math.random() * 2.5,
      });
    }
  }

  playEvents(events = [], callbacks = {}) {
    this._clearTimers();
    if (!events || !events.length) {
      this.animating = false;
      if (callbacks.onComplete) callbacks.onComplete();
      return;
    }

    this.animating = true;
    const maxStep = events.reduce((m, e) => Math.max(m, e.chain || 1), 1);
    const stepDelay = maxStep >= 5 ? 85 : 115;

    let maxTime = 240;

    // Track same-step threatShatter events so overlapping -dmg floats are suppressed on kills
    const shatterSameStep = new Set(
      events
        .filter((e) => e.type === 'threatShatter')
        .map((e) => `${e.col},${e.row},${Math.max(1, e.chain || 1)}`)
    );

    // Schedule pulses/relays/hits grouped by chain wave
    for (const ev of events) {
      let delay = 0;
      if (ev.type === 'place' || ev.type === 'tileMove') {
        delay = 0;
      } else if (ev.type === 'pulse' || ev.type === 'relay' || ev.type === 'threatHit' || ev.type === 'threatShatter' || ev.type === 'modTrigger') {
        const c = Math.max(1, ev.chain || 1);
        delay = (c - 1) * stepDelay + (ev.type === 'threatHit' ? 50 : ev.type === 'threatShatter' ? 75 : 20);
      } else if (ev.type === 'tileDecay') {
        delay = maxStep * stepDelay + 60;
      } else if (ev.type === 'threatTick' || ev.type === 'shieldHit') {
        delay = maxStep * stepDelay + (ev.struck ? 140 : 80);
      } else if (ev.type === 'waveSpawn' || ev.type === 'stageClear') {
        delay = maxStep * stepDelay + 240;
      }
      if (delay + 280 > maxTime) maxTime = delay + 280;

      const timer = setTimeout(() => {
        const now = performance.now();
        if (ev.type === 'place') {
          this.rings.push({ col: ev.col, row: ev.row, color: PALETTE.cobalt, born: now, dur: 320, maxR: this.cellSize * 0.62 });
          this.flashCells.set(`${ev.col},${ev.row}`, { color: 'rgba(253,251,247,0.85)', born: now, dur: 220 });
        } else if (ev.type === 'pulse') {
          const col = chainColor(ev.chain, ev.amped);
          this.activePulses.push({
            fromCol: ev.fromCol,
            fromRow: ev.fromRow,
            toCol: ev.toCol,
            toRow: ev.toRow,
            chain: ev.chain,
            color: col,
            born: now,
            dur: 320,
            wrapped: ev.wrapped,
            amped: ev.amped,
          });
        } else if (ev.type === 'relay') {
          const col = chainColor(ev.chain, false);
          this.rings.push({ col: ev.col, row: ev.row, color: col, born: now, dur: 360, maxR: this.cellSize * 0.66 });
          this.floats.push({ col: ev.col, row: ev.row, text: `×${ev.chain}`, color: col, born: now, dur: 650 });
        } else if (ev.type === 'threatHit') {
          const stepKey = `${ev.col},${ev.row},${Math.max(1, ev.chain || 1)}`;
          this.shakes.set(`${ev.col},${ev.row}`, { born: now, dur: 240, amp: ev.killed ? 7 : 4.5 });
          this.flashCells.set(`${ev.col},${ev.row}`, { color: 'rgba(255,255,255,0.7)', born: now, dur: 170 });
          if (!ev.killed && !shatterSameStep.has(stepKey)) {
            this.floats.push({ col: ev.col, row: ev.row, text: `-${ev.dmg}`, color: PALETTE.terra, born: now, dur: 650 });
          }
          this._spawnSparks(ev.col, ev.row, PALETTE.terra, ev.killed ? 14 : 6);
        } else if (ev.type === 'threatShatter') {
          this.rings.push({ col: ev.col, row: ev.row, color: PALETTE.terra, born: now, dur: 460, maxR: this.cellSize * 0.92 });
          this.floats.push({ col: ev.col, row: ev.row, text: 'SHATTER!', color: PALETTE.terraDark, born: now, dur: 820 });
          this._spawnSparks(ev.col, ev.row, PALETTE.ochre, 12);
          this.boardShake = { born: now, dur: 180, amp: 3.5 };
        } else if (ev.type === 'modTrigger') {
          this.floats.push({ col: ev.col, row: ev.row, text: ev.label, color: PALETTE.sage, born: now, dur: 760 });
          this.rings.push({ col: ev.col, row: ev.row, color: PALETTE.ochre, born: now, dur: 380, maxR: this.cellSize * 0.6 });
        } else if (ev.type === 'tileDecay' && ev.expired) {
          this._spawnSparks(ev.col, ev.row, PALETTE.inkMuted, 8);
        } else if (ev.type === 'shieldHit') {
          this.boardShake = { born: now, dur: 320, amp: 6.5 };
          this.rings.push({ col: ev.col, row: ev.row, color: PALETTE.terra, born: now, dur: 420, maxR: this.cellSize * 1.1 });
        }
        if (callbacks.onEvent) callbacks.onEvent(ev);
      }, delay);
      this.scheduledTimers.push(timer);
    }

    const doneTimer = setTimeout(() => {
      this.animating = false;
      if (callbacks.onComplete) callbacks.onComplete();
    }, Math.min(maxTime, 1200));
    this.scheduledTimers.push(doneTimer);
  }

  render(now) {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);
    ctx.clearRect(0, 0, this.width, this.height);

    if (!this.state) {
      ctx.restore();
      return;
    }

    // Subtle board shake
    let bx = 0;
    let by = 0;
    const bsAge = now - this.boardShake.born;
    if (bsAge >= 0 && bsAge < this.boardShake.dur) {
      const k = 1 - bsAge / this.boardShake.dur;
      bx = Math.sin(now * 0.09) * this.boardShake.amp * k;
      by = Math.cos(now * 0.11) * this.boardShake.amp * k * 0.6;
    }
    ctx.translate(bx, by);

    this._drawTray(ctx);

    // Draw recessed cell sockets & golden amps
    for (const cell of this.state.cells) {
      this._drawSocket(ctx, cell, now);
    }

    // Draw pieces (stone, friendly tiles, threat seals)
    for (const cell of this.state.cells) {
      if (cell.kind === 'stone') {
        this._drawStone(ctx, cell);
      } else if (cell.kind === 'tile' && cell.tile) {
        const isTarget = this.selectedCell && this.selectedCell.col === cell.col && this.selectedCell.row === cell.row;
        this._drawTile(ctx, cell, now, isTarget);
      } else if (cell.kind === 'threat' && cell.threat) {
        this._drawThreat(ctx, cell, now);
      }
    }

    // Draw preview domino pulse web when player selected a cell
    if (this.preview && this.preview.valid && !this.animating) {
      this._drawPreview(ctx, now);
    }

    // Draw cell flash overlays
    for (const [key, fl] of this.flashCells.entries()) {
      const age = now - fl.born;
      if (age >= fl.dur) {
        this.flashCells.delete(key);
        continue;
      }
      const [c, r] = key.split(',').map(Number);
      const rect = this.cellRect(c, r);
      ctx.save();
      ctx.globalAlpha = 1 - age / fl.dur;
      ctx.fillStyle = fl.color;
      roundRectPath(ctx, rect.x, rect.y, rect.w, rect.h, 12);
      ctx.fill();
      ctx.restore();
    }

    // Draw animated cascade pulses
    this._drawActivePulses(ctx, now);

    // Draw expanding rings
    this._drawRings(ctx, now);

    // Draw sparks
    this._drawSparks(ctx, now);

    // Draw floating text callouts
    this._drawFloats(ctx, now);

    ctx.restore();
  }

  _drawTray(ctx) {
    // Tray bottom drop shadow
    ctx.save();
    ctx.fillStyle = 'rgba(30, 36, 43, 0.14)';
    roundRectPath(ctx, this.trayX, this.trayY + 6, this.trayW, this.trayH, 20);
    ctx.fill();

    // Ceramic base lip
    ctx.fillStyle = PALETTE.trayRim;
    roundRectPath(ctx, this.trayX, this.trayY + 2, this.trayW, this.trayH, 20);
    ctx.fill();

    // Top warm ceramic surface
    const grad = ctx.createLinearGradient(0, this.trayY, 0, this.trayY + this.trayH);
    grad.addColorStop(0, '#F1ECE1');
    grad.addColorStop(1, '#E5DDD0');
    ctx.fillStyle = grad;
    roundRectPath(ctx, this.trayX, this.trayY, this.trayW, this.trayH, 20);
    ctx.fill();

    ctx.strokeStyle = 'rgba(30, 36, 43, 0.1)';
    ctx.lineWidth = 1.25;
    ctx.stroke();

    // Subtle top ceramic sheen
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.65)';
    ctx.lineWidth = 1;
    roundRectPath(ctx, this.trayX + 1.5, this.trayY + 1.5, this.trayW - 3, this.trayH - 3, 18.5);
    ctx.stroke();
    ctx.restore();
  }

  _drawSocket(ctx, cell, now) {
    const r = this.cellRect(cell.col, cell.row);
    const rad = Math.max(10, Math.round(this.cellSize * 0.19));

    ctx.save();
    // Recessed socket fill
    ctx.fillStyle = cell.amp ? 'rgba(217, 155, 38, 0.22)' : PALETTE.socket;
    roundRectPath(ctx, r.x, r.y, r.w, r.h, rad);
    ctx.fill();

    // Inner recessed top shadow
    ctx.strokeStyle = cell.amp ? 'rgba(140, 97, 11, 0.35)' : 'rgba(30, 36, 43, 0.09)';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    // Subtle bottom cream rim highlight
    ctx.beginPath();
    ctx.moveTo(r.x + rad, r.y + r.h - 0.8);
    ctx.lineTo(r.x + r.w - rad, r.y + r.h - 0.8);
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.52)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Golden ×2 Amplifier cell motif
    if (cell.amp) {
      const pulse = 0.5 + 0.5 * Math.sin(now * 0.004 + cell.col + cell.row);
      ctx.save();
      ctx.setLineDash([4, 3]);
      ctx.strokeStyle = `rgba(217, 155, 38, ${0.55 + pulse * 0.35})`;
      ctx.lineWidth = 1.6;
      roundRectPath(ctx, r.x + 4, r.y + 4, r.w - 8, r.h - 8, Math.max(7, rad - 3));
      ctx.stroke();
      ctx.restore();

      ctx.fillStyle = PALETTE.ochreDark;
      ctx.font = `700 ${Math.max(11, Math.round(this.cellSize * 0.21))}px "JetBrains Mono", ui-monospace, monospace`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('×2', r.x + r.w / 2, r.y + r.h / 2 + (cell.kind === 'tile' ? -r.h * 0.28 : 0));
    }

    // Highlight valid placement sockets subtly when a hand card is selected
    if (
      !this.animating &&
      this.selectedHandIndex >= 0 &&
      (cell.kind === 'empty' || cell.kind === 'tile')
    ) {
      const isSelected = this.selectedCell && this.selectedCell.col === cell.col && this.selectedCell.row === cell.row;
      const isBest =
        this.bestHintCell &&
        this.bestHintCell.col === cell.col &&
        this.bestHintCell.row === cell.row;

      if (isSelected) {
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 2.6;
        roundRectPath(ctx, r.x + 1, r.y + 1, r.w - 2, r.h - 2, rad);
        ctx.stroke();
      } else if (isBest) {
        const glow = 0.5 + 0.5 * Math.sin(now * 0.0036);
        ctx.save();
        ctx.fillStyle = `rgba(217, 155, 38, ${0.14 + glow * 0.14})`;
        roundRectPath(ctx, r.x + 1, r.y + 1, r.w - 2, r.h - 2, rad);
        ctx.fill();
        ctx.strokeStyle = `rgba(217, 155, 38, ${0.52 + glow * 0.36})`;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([5, 3]);
        roundRectPath(ctx, r.x + 2, r.y + 2, r.w - 4, r.h - 4, rad - 1);
        ctx.stroke();
        ctx.restore();
      } else if (cell.kind === 'empty') {
        ctx.fillStyle = 'rgba(255, 253, 248, 0.22)';
        roundRectPath(ctx, r.x + 2, r.y + 2, r.w - 4, r.h - 4, rad - 1);
        ctx.fill();
      }
    }

    ctx.restore();
  }

  _drawStone(ctx, cell) {
    const r = this.cellRect(cell.col, cell.row);
    const pad = 3;
    const x = r.x + pad;
    const y = r.y + pad;
    const w = r.w - pad * 2;
    const h = r.h - pad * 2;
    const rad = Math.max(9, Math.round(this.cellSize * 0.16));

    ctx.save();
    // Base thickness
    ctx.fillStyle = PALETTE.stoneRim;
    roundRectPath(ctx, x, y + 3, w, h - 2, rad);
    ctx.fill();

    // Top carved stone face
    const grad = ctx.createLinearGradient(x, y, x + w, y + h);
    grad.addColorStop(0, PALETTE.stoneTop);
    grad.addColorStop(1, PALETTE.stoneMid);
    ctx.fillStyle = grad;
    roundRectPath(ctx, x, y, w, h - 3, rad);
    ctx.fill();

    // Inner bevel polygon
    ctx.strokeStyle = 'rgba(255, 255, 255, 0.24)';
    ctx.lineWidth = 1.4;
    roundRectPath(ctx, x + 5, y + 5, w - 10, h - 13, Math.max(5, rad - 4));
    ctx.stroke();

    // Subtle stone slash marks
    ctx.strokeStyle = 'rgba(30, 36, 43, 0.18)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(x + w * 0.28, y + h * 0.62);
    ctx.lineTo(x + w * 0.44, y + h * 0.34);
    ctx.moveTo(x + w * 0.56, y + h * 0.58);
    ctx.lineTo(x + w * 0.68, y + h * 0.36);
    ctx.stroke();
    ctx.restore();
  }

  _drawTileGlyph(ctx, tileId, cx, cy, radius, color) {
    ctx.save();
    ctx.translate(cx, cy);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    const r = radius;
    const lw = Math.max(2.2, r * 0.19);
    ctx.lineWidth = lw;

    switch (tileId) {
      case 'CROSS':
        ctx.beginPath();
        ctx.moveTo(0, -r);
        ctx.lineTo(0, r);
        ctx.moveTo(-r, 0);
        ctx.lineTo(r, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.24, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'DIAG':
        ctx.beginPath();
        ctx.moveTo(-r * 0.8, -r * 0.8);
        ctx.lineTo(r * 0.8, r * 0.8);
        ctx.moveTo(r * 0.8, -r * 0.8);
        ctx.lineTo(-r * 0.8, r * 0.8);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.23, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'ROW':
      case 'BEAM_H': {
        ctx.beginPath();
        ctx.moveTo(-r * 1.02, 0);
        ctx.lineTo(r * 1.02, 0);
        ctx.stroke();
        if (tileId === 'BEAM_H') {
          ctx.lineWidth = Math.max(1.8, lw * 0.72);
          ctx.beginPath();
          ctx.moveTo(-r * 0.72, -r * 0.34);
          ctx.lineTo(-r * 1.06, 0);
          ctx.lineTo(-r * 0.72, r * 0.34);
          ctx.moveTo(r * 0.72, -r * 0.34);
          ctx.lineTo(r * 1.06, 0);
          ctx.lineTo(r * 0.72, r * 0.34);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(-r * 0.88, 0, r * 0.16, 0, Math.PI * 2);
          ctx.arc(r * 0.88, 0, r * 0.16, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'COL':
      case 'BEAM_V': {
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.02);
        ctx.lineTo(0, r * 1.02);
        ctx.stroke();
        if (tileId === 'BEAM_V') {
          ctx.lineWidth = Math.max(1.8, lw * 0.72);
          ctx.beginPath();
          ctx.moveTo(-r * 0.34, -r * 0.72);
          ctx.lineTo(0, -r * 1.06);
          ctx.lineTo(r * 0.34, -r * 0.72);
          ctx.moveTo(-r * 0.34, r * 0.72);
          ctx.lineTo(0, r * 1.06);
          ctx.lineTo(r * 0.34, r * 0.72);
          ctx.stroke();
        } else {
          ctx.beginPath();
          ctx.arc(0, -r * 0.88, r * 0.16, 0, Math.PI * 2);
          ctx.arc(0, r * 0.88, r * 0.16, 0, Math.PI * 2);
          ctx.fill();
        }
        break;
      }
      case 'PRISM':
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.9);
        ctx.lineTo(r * 0.9, r * 0.75);
        ctx.lineTo(-r * 0.9, r * 0.75);
        ctx.closePath();
        ctx.stroke();
        ctx.globalAlpha = 0.25;
        ctx.fill();
        ctx.globalAlpha = 1;
        break;
      case 'MIRROR':
        ctx.lineWidth = lw * 1.3;
        ctx.beginPath();
        ctx.moveTo(-r * 0.82, r * 0.82);
        ctx.lineTo(r * 0.82, -r * 0.82);
        ctx.stroke();
        ctx.lineWidth = Math.max(1.5, lw * 0.6);
        ctx.globalAlpha = 0.55;
        ctx.beginPath();
        ctx.moveTo(-r * 0.5, -r * 0.5);
        ctx.lineTo(r * 0.05, -r * 0.5);
        ctx.moveTo(r * 0.5, r * 0.5);
        ctx.lineTo(r * 0.5, -r * 0.05);
        ctx.stroke();
        ctx.globalAlpha = 1;
        break;
      case 'MAGNET':
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.lineWidth = Math.max(1.8, lw * 0.78);
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.85, Math.PI * 0.15, Math.PI * 0.85);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.85, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
        break;
      case 'ECHO_SEED':
        ctx.beginPath();
        ctx.arc(-r * 0.36, 0, r * 0.42, 0, Math.PI * 2);
        ctx.fill();
        ctx.beginPath();
        ctx.arc(r * 0.38, 0, r * 0.42, 0, Math.PI * 2);
        ctx.stroke();
        break;
      case 'FREEZE_RING':
        ctx.beginPath();
        ctx.moveTo(0, -r * 0.95);
        ctx.lineTo(r * 0.9, 0);
        ctx.lineTo(0, r * 0.95);
        ctx.lineTo(-r * 0.9, 0);
        ctx.closePath();
        ctx.stroke();
        ctx.globalAlpha = 0.25;
        ctx.fill();
        ctx.globalAlpha = 1;
        break;
      case 'SPLITTER':
        ctx.beginPath();
        ctx.moveTo(-r * 0.75, -r * 0.75);
        ctx.lineTo(r * 0.75, r * 0.75);
        ctx.moveTo(r * 0.75, -r * 0.75);
        ctx.lineTo(-r * 0.75, r * 0.75);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
        ctx.fillStyle = PALETTE.card;
        ctx.fill();
        ctx.stroke();
        break;
      case 'NOVA_RING':
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI * i) / 4;
          ctx.beginPath();
          ctx.moveTo(Math.cos(a) * r * 0.42, Math.sin(a) * r * 0.42);
          ctx.lineTo(Math.cos(a) * r * 0.98, Math.sin(a) * r * 0.98);
          ctx.stroke();
        }
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.28, 0, Math.PI * 2);
        ctx.fill();
        break;
      case 'CONDUIT':
        ctx.beginPath();
        ctx.moveTo(0, -r * 1.0);
        ctx.lineTo(0, -r * 0.42);
        ctx.moveTo(0, r * 0.42);
        ctx.lineTo(0, r * 1.0);
        ctx.moveTo(-r * 1.0, 0);
        ctx.lineTo(-r * 0.42, 0);
        ctx.moveTo(r * 0.42, 0);
        ctx.lineTo(r * 1.0, 0);
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.4, 0, Math.PI * 2);
        ctx.stroke();
        break;
      default:
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.5, 0, Math.PI * 2);
        ctx.fill();
        break;
    }
    ctx.restore();
  }

  _drawTile(ctx, cell, now, isSelectedReplace = false) {
    const def = TILE_MAP[cell.tile.id];
    const color = def ? def.color : PALETTE.ink;
    const r = this.cellRect(cell.col, cell.row);
    const pad = 2;
    const x = r.x + pad;
    const y = r.y + pad;
    const w = r.w - pad * 2;
    const h = r.h - pad * 2;
    const rad = Math.max(9, Math.round(this.cellSize * 0.17));

    ctx.save();
    // Base bevel shadow
    ctx.fillStyle = 'rgba(30, 36, 43, 0.16)';
    roundRectPath(ctx, x, y + 3, w, h - 2, rad);
    ctx.fill();

    // Ivory domino body
    ctx.fillStyle = PALETTE.card;
    roundRectPath(ctx, x, y, w, h - 3, rad);
    ctx.fill();

    // Accent border ring (amber if on amp cell or subtle best-glow)
    const isBestReplace =
      !this.animating &&
      this.selectedHandIndex >= 0 &&
      !isSelectedReplace &&
      this.bestHintCell &&
      this.bestHintCell.col === cell.col &&
      this.bestHintCell.row === cell.row;

    if (isBestReplace) {
      const glow = 0.5 + 0.5 * Math.sin(now * 0.0036);
      ctx.save();
      ctx.strokeStyle = `rgba(217, 155, 38, ${0.55 + glow * 0.35})`;
      ctx.lineWidth = 3.2;
      ctx.setLineDash([5, 3]);
      roundRectPath(ctx, x - 2, y - 2, w + 4, h + 1, rad + 2);
      ctx.stroke();
      ctx.restore();
    }

    ctx.strokeStyle = isSelectedReplace
      ? PALETTE.ochre
      : cell.amp
      ? PALETTE.ochre
      : 'rgba(30, 36, 43, 0.2)';
    ctx.lineWidth = cell.amp || isSelectedReplace ? 2.2 : 1.3;
    ctx.stroke();

    // Subtle colored wash behind glyph
    ctx.save();
    ctx.globalAlpha = 0.09;
    ctx.fillStyle = color;
    roundRectPath(ctx, x + 4, y + 4, w - 8, h - 11, Math.max(6, rad - 4));
    ctx.fill();
    ctx.restore();

    // Crisp geometric pattern glyph
    this._drawTileGlyph(ctx, cell.tile.id, x + w / 2, y + (h - 3) / 2, Math.min(w, h) * 0.27, color);

    // Subtle ×2 micro-pill if tile sits on golden amplifier
    if (cell.amp) {
      ctx.fillStyle = PALETTE.ochre;
      roundRectPath(ctx, x + 4, y + 4, 19, 13, 4);
      ctx.fill();
      ctx.fillStyle = '#FDFBF7';
      ctx.font = '700 8.5px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('×2', x + 13.5, y + 10.5);
    }

    // Subtle corner durability dots (bottom-right, up to 6 for Conduit + Bloom Pair)
    const dur = Math.max(0, cell.tile.durability);
    const maxDots = Math.min(6, dur);
    const dotR = Math.max(2.0, Math.min(3.0, this.cellSize * (maxDots >= 6 ? 0.036 : 0.042)));
    const dotGap = dotR * (maxDots >= 6 ? 2.25 : 2.5);
    const dotY = y + h - 8.5;
    const startX = x + w - 7 - (maxDots - 1) * dotGap;
    for (let i = 0; i < maxDots; i++) {
      ctx.beginPath();
      ctx.arc(startX + i * dotGap, dotY, dotR, 0, Math.PI * 2);
      ctx.fillStyle = dur <= 1 ? PALETTE.terra : PALETTE.inkSoft;
      ctx.fill();
    }

    // If highlighted in preview relay web, draw energized ring
    if (this.preview && this.preview.valid && !this.animating) {
      const hit = this.preview.relayNodes.find((n) => n.col === cell.col && n.row === cell.row);
      if (hit) {
        const pulse = 0.5 + 0.5 * Math.sin(now * 0.006);
        ctx.strokeStyle = chainColor(hit.chain, cell.amp);
        ctx.lineWidth = 3;
        ctx.globalAlpha = 0.72 + pulse * 0.28;
        roundRectPath(ctx, x - 1, y - 1, w + 2, h - 1, rad + 1);
        ctx.stroke();
        ctx.globalAlpha = 1;

        // Crisp chain badge top-right
        const bx = x + w - 10;
        const by = y + 10;
        ctx.fillStyle = '#FDFBF7';
        ctx.beginPath();
        ctx.arc(bx, by, 11.2, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = chainColor(hit.chain, cell.amp);
        ctx.beginPath();
        ctx.arc(bx, by, 9.5, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#FDFBF7';
        ctx.font = '700 9.5px "JetBrains Mono", ui-monospace, monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(`×${hit.chain}`, bx, by + 0.5);
      }
    }

    ctx.restore();
  }

  _drawThreat(ctx, cell, now) {
    const t = cell.threat;
    const r = this.cellRect(cell.col, cell.row);
    let sx = 0;
    let sy = 0;
    const sh = this.shakes.get(`${cell.col},${cell.row}`);
    if (sh) {
      const age = now - sh.born;
      if (age < sh.dur) {
        const k = 1 - age / sh.dur;
        sx = Math.sin(now * 0.14) * sh.amp * k;
        sy = Math.cos(now * 0.17) * sh.amp * k * 0.6;
      } else {
        this.shakes.delete(`${cell.col},${cell.row}`);
      }
    }

    const cx = r.x + r.w / 2 + sx;
    const cy = r.y + r.h / 2 - 2 + sy;
    const baseR = r.w * (t.isBoss ? 0.43 : 0.39);
    const urgent = t.countdown <= 1;
    const breath = urgent ? 0.5 + 0.5 * Math.sin(now * 0.004) : 0;
    const pulse = urgent ? breath * 0.025 : 0;

    ctx.save();
    ctx.translate(cx, cy);
    ctx.scale(1 + pulse, 1 + pulse);

    // Warm, gentle amber/terracotta breathing ring when countdown == 1 (no harsh strobe)
    if (urgent) {
      ctx.beginPath();
      ctx.arc(0, 0, baseR + 6 + breath * 2.5, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(217, 155, 38, ${0.28 + breath * 0.22})`;
      ctx.lineWidth = 4.5;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, baseR + 3.5 + breath * 1.4, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(217, 93, 57, ${0.32 + breath * 0.2})`;
      ctx.lineWidth = 2.0;
      ctx.stroke();
    }

    // Emblem shadow
    ctx.fillStyle = PALETTE.terraDark;
    this._traceThreatShape(ctx, baseR, t.fast, t.isBoss, 3);
    ctx.fill();

    // Main emblem fill
    ctx.fillStyle = t.isBoss ? '#B84023' : PALETTE.terra;
    this._traceThreatShape(ctx, baseR, t.fast, t.isBoss, 0);
    ctx.fill();

    // Boss crown / inner octagonal rim
    if (t.isBoss) {
      ctx.strokeStyle = PALETTE.ochre;
      ctx.lineWidth = 2.2;
      this._traceThreatShape(ctx, baseR * 0.8, false, true, 0);
      ctx.stroke();
    } else {
      ctx.strokeStyle = 'rgba(253, 251, 247, 0.28)';
      ctx.lineWidth = 1.4;
      this._traceThreatShape(ctx, baseR * 0.82, t.fast, false, 0);
      ctx.stroke();
    }

    // Bold countdown numeral
    ctx.fillStyle = '#FDFBF7';
    ctx.font = `700 ${Math.round(baseR * 1.1)}px "Space Grotesk", "Avenir Next", system-ui, sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(t.countdown), 0, -1);

    ctx.restore();

    // HP Pips (or compact HP bar for Boss / high-HP seals)
    const pipY = r.y + r.h - 7.5;
    if (t.maxHp <= 7) {
      const pipR = Math.max(2.6, Math.min(3.5, r.w * 0.048));
      const gap = pipR * 2.4;
      const startX = r.x + r.w / 2 - ((t.maxHp - 1) * gap) / 2;
      for (let i = 0; i < t.maxHp; i++) {
        ctx.beginPath();
        ctx.arc(startX + i * gap, pipY, pipR, 0, Math.PI * 2);
        if (i < t.hp) {
          ctx.fillStyle = '#FDFBF7';
          ctx.fill();
          ctx.strokeStyle = PALETTE.terraDark;
          ctx.lineWidth = 1.1;
          ctx.stroke();
        } else {
          ctx.fillStyle = 'rgba(30, 36, 43, 0.22)';
          ctx.fill();
        }
      }
    } else {
      const bw = r.w * 0.72;
      const bh = 6;
      const bx = r.x + (r.w - bw) / 2;
      const by = pipY - bh / 2;
      ctx.fillStyle = 'rgba(30, 36, 43, 0.35)';
      roundRectPath(ctx, bx, by, bw, bh, 3);
      ctx.fill();
      const frac = Math.max(0, t.hp / t.maxHp);
      ctx.fillStyle = '#FDFBF7';
      roundRectPath(ctx, bx + 1, by + 1, Math.max(0, (bw - 2) * frac), bh - 2, 2);
      ctx.fill();
      ctx.fillStyle = PALETTE.ink;
      ctx.font = '700 8.5px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'bottom';
      ctx.fillText(`${t.hp}/${t.maxHp}`, r.x + r.w / 2, by - 1);
    }

    // Preview predicted damage / bold SHATTER! ring directly on Threat
    if (this.preview && this.preview.valid && !this.animating) {
      const tp = this.preview.threatPreview.find((p) => p.threatId === t.id);
      if (tp) {
        ctx.save();
        if (tp.killed) {
          const pulse2 = 0.5 + 0.5 * Math.sin(now * 0.008);
          // Warm golden outer glow ring
          ctx.strokeStyle = `rgba(217, 155, 38, ${0.42 + pulse2 * 0.28})`;
          ctx.lineWidth = 6.5;
          roundRectPath(ctx, r.x, r.y, r.w, r.h, 14);
          ctx.stroke();

          // Bold dashed shatter frame
          ctx.strokeStyle = PALETTE.ochre;
          ctx.lineWidth = 3.2;
          ctx.globalAlpha = 0.85 + pulse2 * 0.15;
          ctx.setLineDash([6, 3]);
          roundRectPath(ctx, r.x + 1, r.y + 1, r.w - 2, r.h - 2, 13);
          ctx.stroke();
          ctx.setLineDash([]);

          // Inner halo around emblem
          ctx.strokeStyle = `rgba(253, 251, 247, ${0.7 + pulse2 * 0.3})`;
          ctx.lineWidth = 2.4;
          ctx.beginPath();
          ctx.arc(cx, cy, baseR + 2.5, 0, Math.PI * 2);
          ctx.stroke();
          ctx.globalAlpha = 1;
        }
        const label = tp.killed ? 'SHATTER!' : `-${tp.totalDmg}${tp.delayed ? ' +1' : ''}`;
        ctx.font = '700 10.5px "JetBrains Mono", ui-monospace, monospace';
        const tw = ctx.measureText(label).width + 12;
        const px = r.x + r.w / 2 - tw / 2;
        const py = r.y - 3;
        ctx.fillStyle = '#FDFBF7';
        roundRectPath(ctx, px - 1.5, py - 1.5, tw + 3, 20, 10);
        ctx.fill();
        ctx.fillStyle = tp.killed ? PALETTE.ochreDark : PALETTE.ink;
        roundRectPath(ctx, px, py, tw, 17, 8.5);
        ctx.fill();
        ctx.fillStyle = '#FDFBF7';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(label, r.x + r.w / 2, py + 9);
        ctx.restore();
      }
    }
  }

  _traceThreatShape(ctx, r, fast, isBoss, yOffset) {
    ctx.beginPath();
    if (isBoss) {
      for (let i = 0; i < 8; i++) {
        const a = (Math.PI * 2 * i) / 8 + Math.PI / 8;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r + yOffset;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    } else if (fast) {
      ctx.moveTo(0, -r * 1.05 + yOffset);
      ctx.lineTo(r * 1.02, yOffset);
      ctx.lineTo(0, r * 1.05 + yOffset);
      ctx.lineTo(-r * 1.02, yOffset);
      ctx.closePath();
    } else {
      for (let i = 0; i < 6; i++) {
        const a = (Math.PI * 2 * i) / 6 - Math.PI / 6;
        const px = Math.cos(a) * r;
        const py = Math.sin(a) * r + yOffset;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
    }
  }

  _drawPreview(ctx, now) {
    const pv = this.preview;
    if (!pv || !pv.valid) return;

    // Ghost placed tile
    const cr = this.cellRect(pv.col, pv.row);
    const tileDef = TILE_MAP[pv.tileId];
    if (tileDef) {
      ctx.save();
      ctx.globalAlpha = 0.72;
      ctx.fillStyle = PALETTE.card;
      roundRectPath(ctx, cr.x + 3, cr.y + 3, cr.w - 6, cr.h - 6, 11);
      ctx.fill();
      ctx.strokeStyle = tileDef.color;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      this._drawTileGlyph(ctx, pv.tileId, cr.x + cr.w / 2, cr.y + cr.h / 2, cr.w * 0.25, tileDef.color);
      ctx.restore();
    }

    // Bright, crisp marching domino pulse web
    ctx.save();
    ctx.lineCap = 'round';
    const dashOffset = -(now * 0.048) % 20;
    for (const seg of pv.segments) {
      if (seg.wrapped) {
        // Draw small portal rings on wrapped edge cells
        const a = this.cellCenter(seg.toCol, seg.toRow);
        ctx.fillStyle = '#FDFBF7';
        ctx.beginPath();
        ctx.arc(a.x, a.y, 8, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = PALETTE.cobalt;
        ctx.beginPath();
        ctx.arc(a.x, a.y, 5.5, 0, Math.PI * 2);
        ctx.fill();
        continue;
      }
      const p1 = this.cellCenter(seg.fromCol, seg.fromRow);
      const p2 = this.cellCenter(seg.toCol, seg.toRow);
      const col = chainColor(seg.chain, seg.amped);

      // Soft cream cushion so lines pop effortlessly over tiles & sockets
      ctx.strokeStyle = 'rgba(253, 251, 247, 0.85)';
      ctx.lineWidth = seg.amped ? 9.5 : 8.2;
      ctx.setLineDash([]);
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      // Subtle dark contrast track
      ctx.strokeStyle = 'rgba(30, 36, 43, 0.25)';
      ctx.lineWidth = seg.amped ? 6.5 : 5.4;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      // Animated bright marching beam
      ctx.strokeStyle = col;
      ctx.lineWidth = seg.amped ? 4.8 : 3.8;
      ctx.setLineDash([8, 5]);
      ctx.lineDashOffset = dashOffset;
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      // Crisp directional destination dot
      ctx.setLineDash([]);
      ctx.fillStyle = '#FDFBF7';
      ctx.beginPath();
      ctx.arc(p2.x, p2.y, 5.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = col;
      ctx.beginPath();
      ctx.arc(p2.x, p2.y, 3.6, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.restore();

    // Bold chain & dmg summary pill above preview cell
    if (pv.chainCount >= 2 || pv.totalDamage > 0) {
      const parts = [];
      if (pv.chainCount >= 2) parts.push(`×${pv.chainCount}`);
      if (pv.totalKills > 0) {
        parts.push(`${pv.totalKills} KO`);
      } else if (pv.totalDamage > 0) {
        parts.push(`${pv.totalDamage} DMG`);
      }
      if (pv.triggersBonus) parts.push('+1 ACT');
      const label = parts.join(' • ');
      const cx = cr.x + cr.w / 2;
      const py = Math.max(6, cr.y - 22);

      ctx.save();
      ctx.font = '700 11.5px "JetBrains Mono", ui-monospace, monospace';
      const tw = ctx.measureText(label).width + 16;
      const bx = Math.max(4, Math.min(this.width - tw - 4, cx - tw / 2));

      // Crisp shadow & cream rim
      ctx.fillStyle = 'rgba(30, 36, 43, 0.22)';
      roundRectPath(ctx, bx, py + 2, tw, 22, 11);
      ctx.fill();
      ctx.fillStyle = '#FDFBF7';
      roundRectPath(ctx, bx - 1.5, py - 1.5, tw + 3, 25, 12.5);
      ctx.fill();

      ctx.fillStyle =
        pv.chainCount >= 4 || pv.totalKills > 0
          ? PALETTE.terra
          : pv.chainCount >= 2
          ? PALETTE.ochreDark
          : PALETTE.cobalt;
      roundRectPath(ctx, bx, py, tw, 22, 11);
      ctx.fill();
      ctx.fillStyle = '#FDFBF7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, bx + tw / 2, py + 11.5);
      ctx.restore();
    }
  }

  _drawActivePulses(ctx, now) {
    for (let i = this.activePulses.length - 1; i >= 0; i--) {
      const p = this.activePulses[i];
      const age = now - p.born;
      if (age >= p.dur) {
        this.activePulses.splice(i, 1);
        continue;
      }
      if (p.wrapped) continue;
      const t = age / p.dur;
      const p1 = this.cellCenter(p.fromCol, p.fromRow);
      const p2 = this.cellCenter(p.toCol, p.toRow);

      ctx.save();
      ctx.globalAlpha = 1 - t * t;
      ctx.strokeStyle = p.color;
      ctx.lineWidth = (p.amped ? 8 : 6) * (1 - t * 0.45);
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(p1.x, p1.y);
      ctx.lineTo(p2.x, p2.y);
      ctx.stroke();

      // Traveling spark head
      const hx = p1.x + (p2.x - p1.x) * Math.min(1, t * 1.45);
      const hy = p1.y + (p2.y - p1.y) * Math.min(1, t * 1.45);
      ctx.fillStyle = '#FDFBF7';
      ctx.beginPath();
      ctx.arc(hx, hy, 5.2 * (1 - t * 0.4), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawRings(ctx, now) {
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const rg = this.rings[i];
      const age = now - rg.born;
      if (age >= rg.dur) {
        this.rings.splice(i, 1);
        continue;
      }
      const t = age / rg.dur;
      const c = this.cellCenter(rg.col, rg.row);
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = rg.color;
      ctx.lineWidth = 3.5 * (1 - t * 0.6);
      ctx.beginPath();
      ctx.arc(c.x, c.y, 10 + rg.maxR * t, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawSparks(ctx, now) {
    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i];
      const age = now - sp.born;
      if (age >= sp.dur) {
        this.sparks.splice(i, 1);
        continue;
      }
      const t = age / sp.dur;
      const sec = age / 1000;
      const x = sp.x + sp.vx * sec;
      const y = sp.y + sp.vy * sec + 32 * sec * sec;
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.fillStyle = sp.color;
      ctx.beginPath();
      ctx.arc(x, y, sp.size * (1 - t * 0.5), 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawFloats(ctx, now) {
    for (let i = this.floats.length - 1; i >= 0; i--) {
      const fl = this.floats[i];
      const age = now - fl.born;
      if (age >= fl.dur) {
        this.floats.splice(i, 1);
        continue;
      }
      const t = age / fl.dur;
      const c = this.cellCenter(fl.col, fl.row);
      const y = c.y - 12 - t * 28;
      ctx.save();
      ctx.globalAlpha = t < 0.7 ? 1 : (1 - t) / 0.3;
      ctx.font = '700 11px "JetBrains Mono", ui-monospace, monospace';
      const tw = ctx.measureText(fl.text).width + 12;
      ctx.fillStyle = fl.color;
      roundRectPath(ctx, c.x - tw / 2, y - 9, tw, 18, 9);
      ctx.fill();
      ctx.fillStyle = '#FDFBF7';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(fl.text, c.x, y + 0.5);
      ctx.restore();
    }
  }
}
