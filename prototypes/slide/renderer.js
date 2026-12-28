// Crisp DPR-scaled Canvas 2D renderer for SLIDE.
// Warm paper ceramic tabletop aesthetic matching shared/theme.css.

import { SIZE, getTile, getTelegraphCells, isSolidTile, isVoidTile, inBounds, previewShovePath } from './engine.js';

const PALETTE = {
  paper: '#F6F2EA',
  tray: '#ECE6D9',
  recess: '#DDD4C4',
  tileTop: '#FDFBF7',
  tileSide: '#D8CEBD',
  tileRim: 'rgba(30, 36, 43, 0.11)',
  ink: '#1E242B',
  inkSoft: '#4F5861',
  inkMuted: '#7C8287',
  terra: '#D95D39',
  terraDark: '#9E3F24',
  terraSoft: 'rgba(217, 93, 57, 0.16)',
  sage: '#3D8361',
  sageDark: '#285C43',
  sageSoft: 'rgba(61, 131, 97, 0.18)',
  ochre: '#D99B26',
  ochreDark: '#9C6C0F',
  ochreSoft: 'rgba(217, 155, 38, 0.22)',
  cobalt: '#366899',
  cobaltDark: '#23476A',
  cobaltSoft: 'rgba(54, 104, 153, 0.2)',
  clay: '#8F4A3D',
  player: '#257A57',
  playerLight: '#33996F',
  playerDark: '#164E37',
  boss: '#7A2418',
  bossDark: '#4B140D',
  turret: '#633329',
  turretDark: '#3E1E17',
  voidRim: '#2D343D',
  voidDeep: '#15191F',
  stone: '#6B737B',
  stoneLight: '#8E969E',
  stoneDark: '#474E55',
};

function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

function easeOutCubic(t) {
  return 1 - Math.pow(1 - t, 3);
}

function easeOutBack(t) {
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(t - 1, 3) + c1 * Math.pow(t - 1, 2);
}

function roundRectPath(ctx, x, y, w, h, r) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.lineTo(x + w - radius, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
  ctx.lineTo(x + w, y + h - radius);
  ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
  ctx.lineTo(x + radius, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
  ctx.lineTo(x, y + radius);
  ctx.quadraticCurveTo(x, y, x + radius, y);
  ctx.closePath();
}

function cloneVisualState(state) {
  return {
    phase: state.phase,
    stage: state.stage,
    turn: state.turn,
    player: { ...state.player },
    tiles: state.tiles.map((t) => ({ ...t })),
    enemies: state.enemies.map((e) => ({
      ...e,
      intent: e.intent
        ? {
            ...e.intent,
            dirs: e.intent.dirs ? e.intent.dirs.map((d) => ({ ...d })) : undefined,
          }
        : null,
    })),
    ownedMods: state.ownedMods ? state.ownedMods.slice() : [],
  };
}

export class SlideRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);

    this.width = 360;
    this.height = 360;
    this.boardX = 0;
    this.boardY = 0;
    this.boardSize = 320;
    this.cellSize = 60;
    this.gap = 6;

    this.state = null;
    this.legalActions = [];
    this.hoveredTile = null;

    // Animation state
    this.animating = false;
    this.playerVisual = null; // { x, y, sx, sy, hop }
    this.enemyVisuals = new Map(); // id -> { x, y, sx, sy, scale, alpha, hop, rot, hitFlash }
    this.particles = [];
    this.rings = [];
    this.beams = [];
    this.zapArcs = [];
    this.voidDrops = [];
    this.shake = { mag: 0, x: 0, y: 0 };
    this.hurtFlash = 0;
    this._playbackId = 0;
    this._raf = null;
    this._lastTime = 0;
    this._destroyed = false;

    this._stripePattern = this._buildStripePattern();
    this._onResize = () => this.resize();
    window.addEventListener('resize', this._onResize);

    this.resize();
    this._startLoop();
  }

  _buildStripePattern() {
    const off = document.createElement('canvas');
    off.width = 16;
    off.height = 16;
    const octx = off.getContext('2d');
    octx.strokeStyle = 'rgba(217, 93, 57, 0.28)';
    octx.lineWidth = 3;
    octx.beginPath();
    octx.moveTo(-4, 16);
    octx.lineTo(16, -4);
    octx.moveTo(4, 20);
    octx.lineTo(20, 4);
    octx.stroke();
    return this.ctx.createPattern(off, 'repeat');
  }

  resize() {
    const parent = this.canvas.parentElement;
    if (!parent) return;
    const pw = Math.max(200, parent.clientWidth - 8);
    const ph = Math.max(200, parent.clientHeight - 8);
    const side = Math.floor(Math.min(pw, ph, 412));

    this.dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    this.width = side;
    this.height = side;
    this.canvas.width = Math.round(side * this.dpr);
    this.canvas.height = Math.round(side * this.dpr);
    this.canvas.style.width = `${side}px`;
    this.canvas.style.height = `${side}px`;

    const pad = Math.max(10, Math.round(side * 0.036));
    this.boardX = pad;
    this.boardY = pad;
    this.boardSize = side - pad * 2;
    this.gap = Math.max(5, Math.round(this.boardSize * 0.02));
    this.cellSize = (this.boardSize - this.gap * (SIZE - 1)) / SIZE;
  }

  cellRect(gx, gy) {
    return {
      x: this.boardX + gx * (this.cellSize + this.gap),
      y: this.boardY + gy * (this.cellSize + this.gap),
      s: this.cellSize,
    };
  }

  cellCenter(gx, gy) {
    const r = this.cellRect(gx, gy);
    return { x: r.x + r.s * 0.5, y: r.y + r.s * 0.5 };
  }

  tileToPercent(gx, gy) {
    const c = this.cellCenter(gx, gy);
    return {
      xPct: (c.x / this.width) * 100,
      yPct: (c.y / this.height) * 100,
    };
  }

  hitTestTile(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const px = ((clientX - rect.left) / rect.width) * this.width;
    const py = ((clientY - rect.top) / rect.height) * this.height;
    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const cr = this.cellRect(x, y);
        const halfGap = this.gap * 0.5;
        if (
          px >= cr.x - halfGap &&
          px <= cr.x + cr.s + halfGap &&
          py >= cr.y - halfGap &&
          py <= cr.y + cr.s + halfGap
        ) {
          return { x, y };
        }
      }
    }
    return null;
  }

  setHover(tile) {
    this.hoveredTile = tile;
  }

  _syncVisualsFromState(state) {
    if (!state) return;
    this.playerVisual = {
      x: state.player.x,
      y: state.player.y,
      sx: 1,
      sy: 1,
      hop: 0,
    };
    const keep = new Set();
    for (const e of state.enemies) {
      keep.add(e.id);
      this.enemyVisuals.set(e.id, {
        x: e.x,
        y: e.y,
        sx: 1,
        sy: 1,
        scale: 1,
        alpha: 1,
        hop: 0,
        rot: 0,
        hitFlash: 0,
      });
    }
    for (const id of Array.from(this.enemyVisuals.keys())) {
      if (!keep.has(id)) this.enemyVisuals.delete(id);
    }
  }

  setState(state, legalActions = []) {
    this.state = cloneVisualState(state);
    this.legalActions = legalActions || [];
    if (!this.animating) {
      this._syncVisualsFromState(this.state);
    }
  }

  cancelPlayback(finalState, legalActions = []) {
    this._playbackId++;
    this.animating = false;
    this.beams = [];
    this.zapArcs = [];
    if (finalState) {
      this.state = cloneVisualState(finalState);
      this.legalActions = legalActions || [];
      this._syncVisualsFromState(this.state);
    }
  }

  _spawnParticles(gx, gy, color, count = 8, speed = 78) {
    const c = this.cellCenter(gx, gy);
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.45;
      const spd = speed * (0.55 + Math.random() * 0.75);
      this.particles.push({
        x: c.x,
        y: c.y,
        vx: Math.cos(ang) * spd,
        vy: Math.sin(ang) * spd - 14,
        r: 2.8 + Math.random() * 3.4,
        life: 0,
        maxLife: 0.28 + Math.random() * 0.22,
        color,
        shape: Math.random() < 0.5 ? 'rect' : 'circle',
        rot: Math.random() * Math.PI,
      });
    }
  }

  _spawnRing(gx, gy, color, maxRadiusFactor = 0.72) {
    const c = this.cellCenter(gx, gy);
    this.rings.push({
      x: c.x,
      y: c.y,
      r: this.cellSize * 0.16,
      maxR: this.cellSize * maxRadiusFactor,
      life: 0,
      maxLife: 0.28,
      color,
    });
  }

  _bumpShake(mag = 3.5) {
    this.shake.mag = Math.max(this.shake.mag, mag);
  }

  _tween(durationMs, playbackId, stepFn) {
    return new Promise((resolve) => {
      const start = performance.now();
      const tick = (now) => {
        if (this._destroyed || playbackId !== this._playbackId) {
          resolve(false);
          return;
        }
        const t = clamp((now - start) / Math.max(16, durationMs), 0, 1);
        stepFn(t);
        if (t >= 1) {
          resolve(true);
        } else {
          requestAnimationFrame(tick);
        }
      };
      requestAnimationFrame(tick);
    });
  }

  async playEvents(prevState, nextState, events = [], hooks = {}) {
    const playbackId = ++this._playbackId;
    this.animating = true;
    this.state = cloneVisualState(prevState);
    this.legalActions = [];
    this._syncVisualsFromState(this.state);

    const { onSound, onFloatBadge } = hooks;
    const tileSnapshot = nextState.tiles;
    const fast = events.length > 14;
    const scaleTime = (ms) => (fast ? Math.round(ms * 0.72) : ms);

    let chainBeep = 0;

    for (let i = 0; i < events.length; i++) {
      if (this._destroyed || playbackId !== this._playbackId) break;
      const ev = events[i];

      if (ev.type === 'step') {
        const pv = this.playerVisual || { x: ev.fromX, y: ev.fromY, sx: 1, sy: 1, hop: 0 };
        this.playerVisual = pv;
        if (ev.wait) {
          if (onSound) onSound('tap');
          this._spawnRing(ev.toX, ev.toY, PALETTE.sage, 0.78);
          await this._tween(scaleTime(140), playbackId, (t) => {
            const p = Math.sin(t * Math.PI);
            pv.sx = 1 + p * 0.14;
            pv.sy = 1 - p * 0.1;
          });
          pv.sx = 1;
          pv.sy = 1;
        } else {
          if (onSound) onSound(ev.spring || ev.vault ? 'bounce' : 'step', ev.spring ? 2 : 0);
          const dur = scaleTime(ev.vault ? 175 : ev.spring ? 115 : 120);
          await this._tween(dur, playbackId, (t) => {
            const e = easeOutCubic(t);
            pv.x = ev.fromX + (ev.toX - ev.fromX) * e;
            pv.y = ev.fromY + (ev.toY - ev.fromY) * e;
            pv.hop = ev.vault || ev.spring ? Math.sin(t * Math.PI) * 0.42 : Math.sin(t * Math.PI) * 0.08;
            const sq = Math.sin(t * Math.PI) * 0.12;
            pv.sx = 1 - sq * (ev.dy !== 0 ? 1 : -0.8);
            pv.sy = 1 + sq * (ev.dy !== 0 ? 1 : -0.8);
          });
          pv.x = ev.toX;
          pv.y = ev.toY;
          pv.hop = 0;
          pv.sx = 1;
          pv.sy = 1;
          this.state.player.x = ev.toX;
          this.state.player.y = ev.toY;
        }
      } else if (ev.type === 'shove' || ev.type === 'slide') {
        if (ev.entity === 'player') {
          this._spawnRing(ev.fromX, ev.fromY, PALETTE.sage, 0.65);
          continue;
        }
        const enemy = this.state.enemies.find((e) => e.id === ev.enemyId);
        let evis = this.enemyVisuals.get(ev.enemyId);
        if (!evis) {
          evis = { x: ev.fromX, y: ev.fromY, sx: 1, sy: 1, scale: 1, alpha: 1, hop: 0, rot: 0, hitFlash: 0 };
          this.enemyVisuals.set(ev.enemyId, evis);
        }
        if (ev.spring && ev.fromX === ev.toX && ev.fromY === ev.toY) {
          if (onSound) onSound('bounce', 3);
          this._spawnRing(ev.fromX, ev.fromY, PALETTE.sage, 0.8);
          continue;
        }
        if (onSound) onSound(ev.type === 'shove' ? 'impact' : 'bounce', ev.type === 'shove' ? 0.9 : 1);
        const dur = scaleTime(ev.wrapped ? 150 : ev.ice ? 85 : 105);
        const fromX = ev.fromX ?? evis.x;
        const fromY = ev.fromY ?? evis.y;
        const toX = ev.toX ?? fromX;
        const toY = ev.toY ?? fromY;

        await this._tween(dur, playbackId, (t) => {
          if (ev.wrapped) {
            if (t < 0.5) {
              evis.scale = 1 - t * 1.4;
              evis.alpha = 1 - t * 1.6;
              evis.x = fromX;
              evis.y = fromY;
            } else {
              const p = (t - 0.5) * 2;
              evis.scale = 0.3 + easeOutBack(p) * 0.7;
              evis.alpha = p;
              evis.x = toX;
              evis.y = toY;
            }
          } else {
            const e = easeOutCubic(t);
            evis.x = fromX + (toX - fromX) * e;
            evis.y = fromY + (toY - fromY) * e;
            evis.hop = ev.spring ? Math.sin(t * Math.PI) * 0.25 : 0;
            const stretch = Math.sin(t * Math.PI) * 0.14;
            evis.sx = 1 + (Math.abs(ev.dx || 0) ? stretch : -stretch * 0.5);
            evis.sy = 1 + (Math.abs(ev.dy || 0) ? stretch : -stretch * 0.5);
          }
        });
        evis.x = toX;
        evis.y = toY;
        evis.sx = 1;
        evis.sy = 1;
        evis.scale = 1;
        evis.alpha = 1;
        evis.hop = 0;
        if (enemy) {
          enemy.x = toX;
          enemy.y = toY;
        }
      } else if (ev.type === 'collision' || ev.type === 'shoveHit') {
        chainBeep++;
        if (onSound) {
          onSound('impact', ev.type === 'collision' ? 1.35 : 0.9);
          if (chainBeep >= 2) onSound('chain', chainBeep - 1);
        }
        this._bumpShake(ev.type === 'collision' ? 4.8 : 2.6);
        const evis = this.enemyVisuals.get(ev.enemyId);
        const color = ev.dmg >= 2 ? PALETTE.terra : PALETTE.ochre;
        this._spawnRing(ev.x, ev.y, color, 0.78);
        this._spawnParticles(ev.x, ev.y, color, ev.dmg >= 2 ? 10 : 6, ev.dmg >= 2 ? 96 : 68);
        if (ev.otherId) {
          const ovis = this.enemyVisuals.get(ev.otherId);
          if (ovis) ovis.hitFlash = 1;
          this._spawnRing(ev.hitX, ev.hitY, PALETTE.terra, 0.72);
        }
        if (ev.dmg && onFloatBadge) {
          const pos = this.tileToPercent(ev.x, ev.y);
          onFloatBadge(pos.xPct, pos.yPct - 4, `-${ev.dmg}`, ev.dmg >= 2 ? PALETTE.terra : PALETTE.ink);
        }
        if (evis) {
          evis.hitFlash = 1;
          const bdx = ev.hitX !== undefined ? Math.sign(ev.hitX - ev.x) : 0;
          const bdy = ev.hitY !== undefined ? Math.sign(ev.hitY - ev.y) : 0;
          await this._tween(scaleTime(110), playbackId, (t) => {
            const p = Math.sin(t * Math.PI);
            evis.x = ev.x + bdx * p * 0.22;
            evis.y = ev.y + bdy * p * 0.22;
            evis.sx = 1 + (Math.abs(bdy) ? p * 0.24 : -p * 0.22);
            evis.sy = 1 + (Math.abs(bdx) ? p * 0.24 : -p * 0.22);
            evis.hitFlash = 1 - t;
          });
          evis.x = ev.x;
          evis.y = ev.y;
          evis.sx = 1;
          evis.sy = 1;
          evis.hitFlash = 0;
        }
      } else if (ev.type === 'voidFall') {
        chainBeep++;
        if (onSound) onSound('chain', chainBeep + 2);
        this._spawnRing(ev.x, ev.y, PALETTE.cobalt, 0.85);
        this.voidDrops.push({
          x: ev.x,
          y: ev.y,
          type: ev.enemyType,
          life: 0,
          maxLife: 0.36,
        });
        const evis = this.enemyVisuals.get(ev.enemyId);
        if (evis) {
          await this._tween(scaleTime(175), playbackId, (t) => {
            evis.scale = Math.max(0.05, 1 - easeOutCubic(t));
            evis.alpha = 1 - t;
            evis.rot = t * Math.PI * 1.6;
          });
          this.enemyVisuals.delete(ev.enemyId);
        }
        this.state.enemies = this.state.enemies.filter((e) => e.id !== ev.enemyId);
        if (onFloatBadge) {
          const pos = this.tileToPercent(ev.x, ev.y);
          onFloatBadge(pos.xPct, pos.yPct, 'VOID KO', PALETTE.ink);
        }
      } else if (ev.type === 'kill') {
        if (ev.cause !== 'void') {
          if (onSound) onSound('shatter');
          this._bumpShake(3.6);
          this._spawnParticles(ev.x, ev.y, PALETTE.terra, 12, 110);
          this._spawnRing(ev.x, ev.y, PALETTE.terra, 0.92);
        }
        this.enemyVisuals.delete(ev.enemyId);
        this.state.enemies = this.state.enemies.filter((e) => e.id !== ev.enemyId);
      } else if (ev.type === 'zap') {
        if (onSound) onSound('chain', chainBeep + 3);
        this._spawnRing(ev.x, ev.y, PALETTE.ochre, 0.88);
        this._spawnParticles(ev.x, ev.y, PALETTE.ochre, 8, 92);
        this.zapArcs.push({ x: ev.x, y: ev.y, life: 0, maxLife: 0.28 });
        await this._tween(scaleTime(70), playbackId, () => {});
      } else if (ev.type === 'enemyMove') {
        let enemy = this.state.enemies.find((e) => e.id === ev.enemyId);
        let evis = this.enemyVisuals.get(ev.enemyId);
        if (!enemy && ev.spawn) {
          const nextE = nextState.enemies.find((e) => e.id === ev.enemyId);
          enemy = nextE
            ? { ...nextE, x: ev.fromX, y: ev.fromY }
            : { id: ev.enemyId, type: 'drifter', x: ev.fromX, y: ev.fromY, hp: 1, maxHp: 1, mini: true };
          this.state.enemies.push(enemy);
        }
        if (!evis) {
          evis = { x: ev.fromX, y: ev.fromY, sx: 1, sy: 1, scale: ev.spawn ? 0.3 : 1, alpha: 1, hop: 0, rot: 0, hitFlash: 0 };
          this.enemyVisuals.set(ev.enemyId, evis);
        }
        await this._tween(scaleTime(ev.dash ? 80 : 105), playbackId, (t) => {
          const e = easeOutCubic(t);
          evis.x = ev.fromX + (ev.toX - ev.fromX) * e;
          evis.y = ev.fromY + (ev.toY - ev.fromY) * e;
          if (ev.spawn) evis.scale = 0.3 + easeOutBack(t) * 0.7;
          if (ev.rotate || ev.swap) evis.hop = Math.sin(t * Math.PI) * 0.22;
        });
        evis.x = ev.toX;
        evis.y = ev.toY;
        evis.scale = 1;
        evis.hop = 0;
        if (enemy) {
          enemy.x = ev.toX;
          enemy.y = ev.toY;
        }
      } else if (ev.type === 'beamFire') {
        if (onSound) onSound('impact', 0.65);
        this.beams.push({
          fromX: ev.fromX,
          fromY: ev.fromY,
          cells: ev.cells || [],
          melee: Boolean(ev.melee),
          life: 0,
          maxLife: 0.26,
        });
        await this._tween(scaleTime(135), playbackId, () => {});
      } else if (ev.type === 'friendlyFire') {
        if (onSound) onSound('chain', 4);
        this._spawnRing(ev.x, ev.y, PALETTE.ochre, 0.76);
        if (onFloatBadge) {
          const pos = this.tileToPercent(ev.x, ev.y);
          onFloatBadge(pos.xPct, pos.yPct - 3, 'FRIENDLY FIRE', PALETTE.ochreDark);
        }
      } else if (ev.type === 'hurt') {
        if (onSound) onSound(ev.blockedByTemp ? 'shatter' : 'hurt');
        this.hurtFlash = ev.blockedByTemp ? 0.5 : 0.85;
        this._bumpShake(ev.blockedByTemp ? 3.5 : 6.2);
        this._spawnRing(ev.x, ev.y, ev.blockedByTemp ? PALETTE.cobalt : PALETTE.terra, 0.9);
        this._spawnParticles(ev.x, ev.y, ev.blockedByTemp ? PALETTE.cobalt : PALETTE.terra, 10, 95);
        await this._tween(scaleTime(140), playbackId, () => {});
      } else if (ev.type === 'modTrigger') {
        if (onSound) onSound('modTrigger');
        if (onFloatBadge && ev.note) {
          const pos = this.tileToPercent(ev.x, ev.y);
          onFloatBadge(pos.xPct, pos.yPct - 5, ev.note, PALETTE.cobaltDark);
        }
      } else if (ev.type === 'overtime') {
        if (onSound) onSound('impact', 0.85);
        this._bumpShake(3.2);
        this._spawnRing(2, 2, PALETTE.terra, 2.8);
        this._spawnRing(ev.x, ev.y, PALETTE.ochre, 0.95);
        if (onFloatBadge) {
          const pos = this.tileToPercent(ev.x, ev.y);
          onFloatBadge(pos.xPct, pos.yPct - 6, 'OVERTIME', PALETTE.terraDark);
        }
        await this._tween(scaleTime(140), playbackId, () => {});
      } else if (ev.type === 'stageClear') {
        if (onSound) onSound('stageClear');
        this._spawnRing(this.state.player.x, this.state.player.y, PALETTE.sage, 1.35);
        await this._tween(scaleTime(220), playbackId, () => {});
      } else if (ev.type === 'victory') {
        if (onSound) onSound('victory');
        await this._tween(scaleTime(240), playbackId, () => {});
      } else if (ev.type === 'gameOver') {
        if (onSound) onSound('gameOver');
        await this._tween(scaleTime(200), playbackId, () => {});
      }

      // Sync tile changes live during playback so ice/echo/obelisk/zap appear smoothly
      if (tileSnapshot && (ev.type === 'modTrigger' || ev.type === 'zap' || ev.type === 'kill')) {
        // Lightly reflect final ice/electrified/obelisk only when finishing
      }
    }

    if (playbackId === this._playbackId) {
      this.animating = false;
      this.state = cloneVisualState(nextState);
      this._syncVisualsFromState(this.state);
    }
  }

  _startLoop() {
    this._lastTime = performance.now();
    const frame = (now) => {
      if (this._destroyed) return;
      const dt = Math.min(0.05, (now - this._lastTime) / 1000);
      this._lastTime = now;
      this._updateFx(dt);
      this._render(now * 0.001);
      this._raf = requestAnimationFrame(frame);
    };
    this._raf = requestAnimationFrame(frame);
  }

  _updateFx(dt) {
    // Shake decay
    if (this.shake.mag > 0.05) {
      this.shake.x = (Math.random() - 0.5) * 2 * this.shake.mag;
      this.shake.y = (Math.random() - 0.5) * 2 * this.shake.mag;
      this.shake.mag *= Math.pow(0.002, dt);
    } else {
      this.shake.mag = 0;
      this.shake.x = 0;
      this.shake.y = 0;
    }

    if (this.hurtFlash > 0) {
      this.hurtFlash = Math.max(0, this.hurtFlash - dt * 2.8);
    }

    for (let i = this.particles.length - 1; i >= 0; i--) {
      const p = this.particles[i];
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vy += 120 * dt;
      p.vx *= 0.94;
      p.rot += dt * 5;
      if (p.life >= p.maxLife) this.particles.splice(i, 1);
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life += dt;
      if (r.life >= r.maxLife) this.rings.splice(i, 1);
    }

    for (let i = this.beams.length - 1; i >= 0; i--) {
      this.beams[i].life += dt;
      if (this.beams[i].life >= this.beams[i].maxLife) this.beams.splice(i, 1);
    }

    for (let i = this.zapArcs.length - 1; i >= 0; i--) {
      this.zapArcs[i].life += dt;
      if (this.zapArcs[i].life >= this.zapArcs[i].maxLife) this.zapArcs.splice(i, 1);
    }

    for (let i = this.voidDrops.length - 1; i >= 0; i--) {
      this.voidDrops[i].life += dt;
      if (this.voidDrops[i].life >= this.voidDrops[i].maxLife) this.voidDrops.splice(i, 1);
    }
  }

  _render(t) {
    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // Clear with soft warm ceramic tray surface
    ctx.clearRect(0, 0, this.width, this.height);
    roundRectPath(ctx, 0, 0, this.width, this.height, Math.round(this.width * 0.065));
    ctx.fillStyle = PALETTE.tray;
    ctx.fill();
    ctx.strokeStyle = 'rgba(30, 36, 43, 0.1)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (!this.state) {
      ctx.restore();
      return;
    }

    ctx.save();
    ctx.translate(this.shake.x, this.shake.y);

    // 1. Tiles base layer
    this._drawTiles(ctx, t);

    // 2. Telegraphed danger lanes (soft, clear)
    if (!this.animating) {
      this._drawTelegraphs(ctx, t);
    }

    // 3. Highlighted legal moves directly on the board
    const shovePreviews =
      !this.animating && this.state.phase === 'playing' ? this._getShovePreviews() : [];
    if (!this.animating && this.state.phase === 'playing') {
      this._drawLegalMoves(ctx, t);
      this._drawShovePaths(ctx, shovePreviews, t);
    }

    // 4. Void falling ghosts
    this._drawVoidDrops(ctx);

    // 5. Entities (enemies + player) sorted slightly by y for subtle ceramic overlap
    this._drawEntities(ctx, t);

    // 5b. Shove destination rings & KO/SLAM outcome badges (readable on touchscreens)
    if (shovePreviews.length) {
      this._drawShoveEndpoints(ctx, shovePreviews, t);
    }

    // 6. Active combat FX (beams, zap arcs, rings, shards)
    this._drawBeams(ctx);
    this._drawZapArcs(ctx);
    this._drawRings(ctx);
    this._drawParticles(ctx);

    ctx.restore();

    // Gentle hurt vignette flash
    if (this.hurtFlash > 0) {
      roundRectPath(ctx, 0, 0, this.width, this.height, Math.round(this.width * 0.065));
      ctx.fillStyle = `rgba(217, 93, 57, ${this.hurtFlash * 0.22})`;
      ctx.fill();
    }

    ctx.restore();
  }

  _drawTiles(ctx, t) {
    const rCorner = Math.max(8, this.cellSize * 0.18);
    const bevel = Math.max(3, this.cellSize * 0.065);

    for (let y = 0; y < SIZE; y++) {
      for (let x = 0; x < SIZE; x++) {
        const tile = getTile(this.state, x, y);
        const cr = this.cellRect(x, y);
        const isHover = this.hoveredTile && this.hoveredTile.x === x && this.hoveredTile.y === y;

        if (isVoidTile(tile)) {
          // Deep recessed rounded well
          roundRectPath(ctx, cr.x, cr.y, cr.s, cr.s, rCorner);
          const vgrad = ctx.createRadialGradient(
            cr.x + cr.s * 0.5,
            cr.y + cr.s * 0.54,
            cr.s * 0.08,
            cr.x + cr.s * 0.5,
            cr.y + cr.s * 0.5,
            cr.s * 0.65,
          );
          vgrad.addColorStop(0, PALETTE.voidDeep);
          vgrad.addColorStop(0.76, '#232931');
          vgrad.addColorStop(1, '#3B424B');
          ctx.fillStyle = vgrad;
          ctx.fill();

          // Inner recessed lip
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.14)';
          ctx.lineWidth = 1.2;
          roundRectPath(ctx, cr.x + 1.5, cr.y + 1.5, cr.s - 3, cr.s - 3, rCorner - 1);
          ctx.stroke();

          // Subtle concentric well ring
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.07)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.arc(cr.x + cr.s * 0.5, cr.y + cr.s * 0.52, cr.s * 0.24, 0, Math.PI * 2);
          ctx.stroke();
          continue;
        }

        // Standard raised ceramic tile base
        roundRectPath(ctx, cr.x, cr.y + bevel, cr.s, cr.s - bevel * 0.4, rCorner);
        ctx.fillStyle = PALETTE.tileSide;
        ctx.fill();

        roundRectPath(ctx, cr.x, cr.y, cr.s, cr.s - bevel * 0.85, rCorner);
        ctx.fillStyle = isHover ? '#FFFFFF' : PALETTE.tileTop;
        ctx.fill();
        ctx.strokeStyle = isHover ? 'rgba(30, 36, 43, 0.22)' : PALETTE.tileRim;
        ctx.lineWidth = 1;
        ctx.stroke();

        // Top glossy ceramic edge highlight
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.85)';
        ctx.lineWidth = 1;
        roundRectPath(ctx, cr.x + 1.5, cr.y + 1.5, cr.s - 3, cr.s - bevel - 2, rCorner - 1);
        ctx.stroke();

        const cx = cr.x + cr.s * 0.5;
        const cy = cr.y + (cr.s - bevel) * 0.5;

        // Ice state: cool translucent cobalt glaze + specular sheen
        if (tile.ice > 0) {
          roundRectPath(ctx, cr.x + 2, cr.y + 2, cr.s - 4, cr.s - bevel - 2.5, rCorner - 2);
          ctx.fillStyle = 'rgba(54, 104, 153, 0.20)';
          ctx.fill();
          ctx.strokeStyle = 'rgba(54, 104, 153, 0.48)';
          ctx.lineWidth = 1.4;
          ctx.stroke();

          ctx.save();
          ctx.clip();
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.58)';
          ctx.lineWidth = 3;
          ctx.beginPath();
          ctx.moveTo(cr.x - 4, cr.y + cr.s * 0.72);
          ctx.lineTo(cr.x + cr.s * 0.72, cr.y - 4);
          ctx.moveTo(cr.x + cr.s * 0.25, cr.y + cr.s * 0.96);
          ctx.lineTo(cr.x + cr.s * 0.98, cr.y + cr.s * 0.22);
          ctx.stroke();
          ctx.restore();

          // Tiny duration pips
          for (let k = 0; k < Math.min(tile.ice, 3); k++) {
            const dx = cx + (k - (Math.min(tile.ice, 3) - 1) * 0.5) * 7;
            ctx.fillStyle = PALETTE.cobalt;
            ctx.beginPath();
            ctx.arc(dx, cr.y + 7.5, 2, 0, Math.PI * 2);
            ctx.fill();
          }
        }

        // Spring pad: sage chevron cushion
        if (tile.base === 'spring') {
          const pulse = 1 + Math.sin(t * 3.2 + x + y) * 0.04;
          const padS = cr.s * 0.68;
          roundRectPath(ctx, cx - padS * 0.5, cy - padS * 0.5, padS, padS, rCorner * 0.65);
          ctx.fillStyle = 'rgba(61, 131, 97, 0.16)';
          ctx.fill();
          ctx.strokeStyle = PALETTE.sage;
          ctx.lineWidth = 1.5;
          ctx.stroke();

          ctx.save();
          ctx.translate(cx, cy);
          ctx.scale(pulse, pulse);
          ctx.strokeStyle = PALETTE.sageDark;
          ctx.lineWidth = 2.1;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          const cw = padS * 0.26;
          for (let k = -1; k <= 1; k += 2) {
            ctx.beginPath();
            ctx.moveTo(-cw, k * 4 + 2.5);
            ctx.lineTo(0, k * 4 - 3.5);
            ctx.lineTo(cw, k * 4 + 2.5);
            ctx.stroke();
          }
          ctx.restore();
        }

        // Electrified overlay: amber zigzag glow
        if (tile.electrified) {
          const glow = 0.14 + Math.sin(t * 6.5 + x * 2 + y) * 0.06;
          roundRectPath(ctx, cr.x + 2.5, cr.y + 2.5, cr.s - 5, cr.s - bevel - 3.5, rCorner - 2);
          ctx.fillStyle = `rgba(217, 155, 38, ${glow})`;
          ctx.fill();
          ctx.strokeStyle = PALETTE.ochre;
          ctx.lineWidth = 1.7;
          ctx.stroke();

          // Tiny crisp bolt zigzag in lower corner
          ctx.strokeStyle = PALETTE.ochreDark;
          ctx.lineWidth = 1.8;
          ctx.lineJoin = 'round';
          ctx.beginPath();
          ctx.moveTo(cr.x + cr.s - 13, cr.y + 6);
          ctx.lineTo(cr.x + cr.s - 17, cr.y + 12);
          ctx.lineTo(cr.x + cr.s - 12.5, cr.y + 12);
          ctx.lineTo(cr.x + cr.s - 15.5, cr.y + 18);
          ctx.stroke();
        }

        // Solid obstacles: Pillar, Echo Block, Obelisk
        if (tile.base === 'pillar') {
          const inset = cr.s * 0.1;
          const pw = cr.s - inset * 2;
          const ph = cr.s - bevel - inset * 1.6;
          roundRectPath(ctx, cr.x + inset, cr.y + inset * 0.7 + 4, pw, ph, rCorner * 0.7);
          ctx.fillStyle = PALETTE.stoneDark;
          ctx.fill();

          roundRectPath(ctx, cr.x + inset, cr.y + inset * 0.35, pw, ph - 2, rCorner * 0.7);
          const pgrad = ctx.createLinearGradient(cr.x, cr.y, cr.x, cr.y + ph);
          pgrad.addColorStop(0, PALETTE.stoneLight);
          pgrad.addColorStop(1, PALETTE.stone);
          ctx.fillStyle = pgrad;
          ctx.fill();
          ctx.strokeStyle = PALETTE.ink;
          ctx.lineWidth = 1.2;
          ctx.stroke();

          // Carved stone cap square
          const cap = pw * 0.46;
          roundRectPath(ctx, cx - cap * 0.5, cy - cap * 0.5 - 3, cap, cap, 4);
          ctx.strokeStyle = 'rgba(255, 255, 255, 0.35)';
          ctx.lineWidth = 1.2;
          ctx.stroke();
        } else if (tile.echo > 0) {
          const inset = cr.s * 0.13;
          const pw = cr.s - inset * 2;
          const ph = cr.s - bevel - inset * 1.8;
          ctx.save();
          ctx.setLineDash([5, 3]);
          roundRectPath(ctx, cr.x + inset, cr.y + inset * 0.7, pw, ph, rCorner * 0.65);
          ctx.fillStyle = 'rgba(61, 131, 97, 0.14)';
          ctx.fill();
          ctx.strokeStyle = PALETTE.sageDark;
          ctx.lineWidth = 2;
          ctx.stroke();
          ctx.setLineDash([]);
          const inner = pw * 0.36;
          roundRectPath(ctx, cx - inner * 0.5, cy - inner * 0.5 - 1, inner, inner, 3);
          ctx.fillStyle = 'rgba(61, 131, 97, 0.32)';
          ctx.fill();
          ctx.restore();
        } else if (tile.obelisk > 0) {
          const w = cr.s * 0.52;
          const h = cr.s * 0.72;
          ctx.fillStyle = 'rgba(30, 36, 43, 0.18)';
          ctx.beginPath();
          ctx.ellipse(cx, cy + h * 0.34, w * 0.58, h * 0.16, 0, 0, Math.PI * 2);
          ctx.fill();

          ctx.beginPath();
          ctx.moveTo(cx, cy - h * 0.52);
          ctx.lineTo(cx + w * 0.5, cy - h * 0.22);
          ctx.lineTo(cx + w * 0.44, cy + h * 0.32);
          ctx.lineTo(cx - w * 0.44, cy + h * 0.32);
          ctx.lineTo(cx - w * 0.5, cy - h * 0.22);
          ctx.closePath();
          ctx.fillStyle = PALETTE.inkSoft;
          ctx.fill();
          ctx.strokeStyle = PALETTE.ink;
          ctx.lineWidth = 1.4;
          ctx.stroke();

          ctx.strokeStyle = 'rgba(255, 255, 255, 0.45)';
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(cx, cy - h * 0.34);
          ctx.lineTo(cx, cy + h * 0.16);
          ctx.stroke();

          // Duration pips
          for (let k = 0; k < tile.obelisk; k++) {
            const dx = cx + (k - (tile.obelisk - 1) * 0.5) * 6;
            ctx.fillStyle = PALETTE.tileTop;
            ctx.beginPath();
            ctx.arc(dx, cy + h * 0.24, 1.8, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      }
    }
  }

  _drawTelegraphs(ctx, t) {
    const pulse = 0.72 + Math.sin(t * 4.2) * 0.16;
    const dangerSet = new Set();

    for (const enemy of this.state.enemies) {
      if (enemy.stunned) continue;
      const cells = getTelegraphCells(this.state, enemy);
      for (const cell of cells) {
        if (!inBounds(cell.x, cell.y)) continue;
        const cr = this.cellRect(cell.x, cell.y);
        const cx = cr.x + cr.s * 0.5;
        const cy = cr.y + cr.s * 0.48;

        if (cell.kind === 'danger') {
          const key = `${cell.x},${cell.y}`;
          if (!dangerSet.has(key)) {
            dangerSet.add(key);
            roundRectPath(ctx, cr.x + 3, cr.y + 3, cr.s - 6, cr.s - 9, Math.max(6, cr.s * 0.14));
            ctx.fillStyle = this._stripePattern || 'rgba(217, 93, 57, 0.14)';
            ctx.save();
            ctx.globalAlpha = pulse * 0.85;
            ctx.fill();
            ctx.strokeStyle = 'rgba(217, 93, 57, 0.42)';
            ctx.lineWidth = 1.2;
            ctx.stroke();
            ctx.restore();
          }

          // Subtle directional chevron inside danger lane
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(Math.atan2(cell.dy, cell.dx));
          ctx.strokeStyle = 'rgba(158, 63, 36, 0.48)';
          ctx.lineWidth = 1.7;
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          const sz = Math.max(4, cr.s * 0.1);
          ctx.beginPath();
          ctx.moveTo(-sz * 0.6, -sz);
          ctx.lineTo(sz * 0.7, 0);
          ctx.lineTo(-sz * 0.6, sz);
          ctx.stroke();
          ctx.restore();
        } else if (cell.kind === 'step') {
          // Soft sage/slate arrow preview for moving enemy
          ctx.save();
          ctx.translate(cx, cy);
          ctx.rotate(Math.atan2(cell.dy, cell.dx));
          ctx.fillStyle = 'rgba(79, 88, 97, 0.24)';
          const sz = Math.max(5, cr.s * 0.11);
          ctx.beginPath();
          ctx.moveTo(sz, 0);
          ctx.lineTo(-sz * 0.7, -sz * 0.72);
          ctx.lineTo(-sz * 0.35, 0);
          ctx.lineTo(-sz * 0.7, sz * 0.72);
          ctx.closePath();
          ctx.fill();
          ctx.restore();
        }
      }
    }
  }

  _drawLegalMoves(ctx, t) {
    const breath = 0.86 + Math.sin(t * 4.0) * 0.14;
    const pCenter = this.cellCenter(this.state.player.x, this.state.player.y);

    for (const act of this.legalActions) {
      if (act.type === 'wait') continue;
      const cr = this.cellRect(act.x, act.y);
      const cx = cr.x + cr.s * 0.5;
      const cy = cr.y + cr.s * 0.47;
      const isHover = this.hoveredTile && this.hoveredTile.x === act.x && this.hoveredTile.y === act.y;

      if (act.type === 'step') {
        const rr = cr.s * (isHover ? 0.25 : 0.2) * breath;
        ctx.save();
        ctx.beginPath();
        ctx.arc(cx, cy, rr, 0, Math.PI * 2);
        ctx.fillStyle = isHover ? 'rgba(61, 131, 97, 0.28)' : 'rgba(61, 131, 97, 0.14)';
        ctx.fill();
        ctx.strokeStyle = PALETTE.sage;
        ctx.lineWidth = isHover ? 2.4 : 1.7;
        ctx.stroke();

        ctx.beginPath();
        ctx.arc(cx, cy, 3.2, 0, Math.PI * 2);
        ctx.fillStyle = PALETTE.sageDark;
        ctx.fill();
        ctx.restore();
      } else if (act.type === 'shove') {
        // Bold terracotta highlight ring + push arrow
        ctx.save();
        roundRectPath(ctx, cr.x + 2, cr.y + 2, cr.s - 4, cr.s - 7, Math.max(7, cr.s * 0.16));
        ctx.strokeStyle = isHover ? PALETTE.terraDark : PALETTE.terra;
        ctx.lineWidth = isHover ? 3 : 2.1;
        ctx.fillStyle = isHover ? 'rgba(217, 93, 57, 0.16)' : 'rgba(217, 93, 57, 0.06)';
        ctx.fill();
        ctx.stroke();

        // Push arrow on outer edge pointing in shove direction
        const ax = cx + act.dx * (cr.s * 0.36);
        const ay = cy + act.dy * (cr.s * 0.36);
        ctx.translate(ax, ay);
        ctx.rotate(Math.atan2(act.dy, act.dx));
        ctx.scale(breath, breath);
        ctx.fillStyle = PALETTE.terra;
        const s = Math.max(6, cr.s * 0.125);
        ctx.beginPath();
        ctx.moveTo(s, 0);
        ctx.lineTo(-s * 0.65, -s * 0.78);
        ctx.lineTo(-s * 0.65, s * 0.78);
        ctx.closePath();
        ctx.fill();
        ctx.restore();
      } else if (act.type === 'vault') {
        // Curved cobalt arc over adjacent unit to landing square
        const midX = (pCenter.x + cx) * 0.5 + (act.dy !== 0 ? 12 : 0);
        const midY = (pCenter.y + cy) * 0.5 - (act.dx !== 0 ? 18 : 0);
        ctx.save();
        ctx.strokeStyle = PALETTE.cobalt;
        ctx.lineWidth = isHover ? 3 : 2.1;
        ctx.setLineDash([5, 3]);
        ctx.beginPath();
        ctx.moveTo(pCenter.x, pCenter.y);
        ctx.quadraticCurveTo(midX, midY, cx, cy);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.beginPath();
        ctx.arc(cx, cy, cr.s * (isHover ? 0.22 : 0.17), 0, Math.PI * 2);
        ctx.fillStyle = 'rgba(54, 104, 153, 0.22)';
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      } else if (act.type === 'swap') {
        // Ochre diagonal swap diamond
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(Math.PI / 4);
        const d = cr.s * (isHover ? 0.38 : 0.34) * breath;
        roundRectPath(ctx, -d, -d, d * 2, d * 2, 6);
        ctx.strokeStyle = PALETTE.ochre;
        ctx.lineWidth = isHover ? 3 : 2.1;
        ctx.fillStyle = isHover ? 'rgba(217, 155, 38, 0.2)' : 'rgba(217, 155, 38, 0.08)';
        ctx.fill();
        ctx.stroke();
        ctx.restore();
      }
    }
  }

  _getShovePreviews() {
    const out = [];
    if (!this.state || !this.legalActions.length) return out;
    for (const act of this.legalActions) {
      if (act.type !== 'shove') continue;
      const preview = previewShovePath(this.state, act);
      if (!preview) continue;
      const isHover = Boolean(
        this.hoveredTile && this.hoveredTile.x === act.x && this.hoveredTile.y === act.y,
      );
      out.push({ act, preview, isHover });
    }
    // Draw hovered shove last so it sits cleanly on top if paths cross
    out.sort((a, b) => Number(a.isHover) - Number(b.isHover));
    return out;
  }

  _drawShovePaths(ctx, previews, t) {
    if (!previews.length) return;
    const stepPitch = this.cellSize + this.gap;

    for (const { preview, isHover } of previews) {
      const { segments, dx, dy, lethal, collided, hitIce, hitSpring } = preview;
      const strokeColor = lethal
        ? PALETTE.sage
        : collided
          ? PALETTE.terra
          : hitIce || hitSpring
            ? PALETTE.cobalt
            : PALETTE.inkSoft;

      ctx.save();
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.globalAlpha = isHover ? 0.9 : 0.42;
      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = isHover ? 2.6 : 1.75;
      ctx.setLineDash([4.5, 4]);
      if (isHover) ctx.lineDashOffset = -t * 28;

      for (const seg of segments) {
        const fc = this.cellCenter(seg.fromX, seg.fromY);
        const tc = this.cellCenter(seg.toX, seg.toY);

        if (seg.wrapped) {
          // Clean exit & entry edge stubs so wrapped shoves never slash across the board
          const stub = stepPitch * 0.48;
          ctx.strokeStyle = PALETTE.cobalt;
          ctx.beginPath();
          ctx.moveTo(fc.x, fc.y);
          ctx.lineTo(fc.x + dx * stub, fc.y + dy * stub);
          ctx.stroke();

          ctx.beginPath();
          ctx.moveTo(tc.x - dx * stub, tc.y - dy * stub);
          ctx.lineTo(tc.x, tc.y);
          ctx.stroke();

          // Tiny wrap portal diamonds on both outer rims
          ctx.save();
          ctx.setLineDash([]);
          ctx.fillStyle = PALETTE.cobalt;
          for (const [px, py] of [
            [fc.x + dx * (stub * 0.95), fc.y + dy * (stub * 0.95)],
            [tc.x - dx * (stub * 0.95), tc.y - dy * (stub * 0.95)],
          ]) {
            ctx.beginPath();
            ctx.moveTo(px, py - 4);
            ctx.lineTo(px + 4, py);
            ctx.lineTo(px, py + 4);
            ctx.lineTo(px - 4, py);
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();
          ctx.strokeStyle = strokeColor;
        } else {
          ctx.strokeStyle = seg.ice ? PALETTE.cobalt : strokeColor;
          ctx.beginPath();
          ctx.moveTo(fc.x, fc.y);
          ctx.lineTo(tc.x, tc.y);
          ctx.stroke();
        }
      }

      // Draw faint ghost circle under the entity layer only when enemy moves to a new tile
      if (preview.toX !== preview.fromX || preview.toY !== preview.fromY) {
        const dest = this.cellCenter(preview.toX, preview.toY);
        ctx.setLineDash([]);
        ctx.fillStyle = lethal
          ? isHover
            ? 'rgba(61, 131, 97, 0.28)'
            : 'rgba(61, 131, 97, 0.14)'
          : collided
            ? isHover
              ? 'rgba(217, 93, 57, 0.24)'
              : 'rgba(217, 93, 57, 0.11)'
            : isHover
              ? 'rgba(54, 104, 153, 0.22)'
              : 'rgba(79, 88, 97, 0.1)';
        ctx.beginPath();
        ctx.arc(dest.x, dest.y, this.cellSize * (isHover ? 0.27 : 0.22), 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.restore();
    }
  }

  _drawShoveEndpoints(ctx, previews, t) {
    if (!previews.length) return;
    const breath = 1 + Math.sin(t * 5.0) * 0.06;
    const badgeOffsets = new Map();

    for (const { preview, isHover } of previews) {
      const { toX, toY, dx, dy, lethal, collided, collisionKind, pinballBounce, newtonUnit, hitZap } = preview;
      const dest = this.cellCenter(toX, toY);
      const isVoid = collisionKind === 'void';
      const isSameTile = toX === preview.fromX && toY === preview.fromY;

      const ringColor = lethal ? PALETTE.sage : collided ? PALETTE.terra : PALETTE.cobalt;
      const ringRadius = this.cellSize * (isHover ? 0.31 * breath : isSameTile ? 0.35 : 0.25);

      ctx.save();
      ctx.globalAlpha = isHover ? 0.96 : 0.72;

      // Crisp dotted landing ring
      ctx.strokeStyle = isVoid && !isHover ? '#58B486' : ringColor;
      ctx.lineWidth = isHover ? 2.4 : 1.7;
      ctx.setLineDash(lethal ? [4, 3] : [3, 3]);
      ctx.beginPath();
      ctx.arc(dest.x, dest.y, ringRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      // Solid impact bumper bar on wall/pillar/unit collision edge
      if (collided && !isVoid) {
        const edgeDist = this.cellSize * 0.44;
        const barHalf = this.cellSize * (isHover ? 0.26 : 0.19);
        const ix = dest.x + dx * edgeDist;
        const iy = dest.y + dy * edgeDist;
        const px = -dy;
        const py = dx;
        ctx.strokeStyle = lethal ? PALETTE.sageDark : PALETTE.terraDark;
        ctx.lineWidth = isHover ? 3.5 : 2.5;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(ix - px * barHalf, iy - py * barHalf);
        ctx.lineTo(ix + px * barHalf, iy + py * barHalf);
        ctx.stroke();
      }

      // Small outcome mini-pill: KO (sage) or SLAM (terra)
      let label = null;
      let pillBg = PALETTE.sage;
      if (lethal) {
        label = 'KO';
        pillBg = PALETTE.sage;
      } else if (collided) {
        label = 'SLAM';
        pillBg = PALETTE.terra;
      } else if (isHover) {
        label = hitZap ? '−2' : '−1';
        pillBg = PALETTE.cobalt;
      }

      if (label) {
        // Avoid overlapping two pills if multiple shoves point at the same cell
        const key = `${toX},${toY}`;
        const slot = badgeOffsets.get(key) || 0;
        badgeOffsets.set(key, slot + 1);

        let bx = isSameTile ? dest.x + dx * (this.cellSize * 0.22) : dest.x;
        let by = isSameTile
          ? dest.y + dy * (this.cellSize * 0.22) - 4
          : dest.y + (slot === 0 ? -this.cellSize * 0.04 : slot * 14);
        // Clamp softly inside canvas tray
        bx = clamp(bx, this.boardX + 18, this.boardX + this.boardSize - 18);
        by = clamp(by, this.boardY + 10, this.boardY + this.boardSize - 10);

        const suffix = isHover && pinballBounce ? ' ↺' : isHover && newtonUnit ? ' ⇄' : '';
        const text = `${label}${suffix}`;
        ctx.font = '700 9px "JetBrains Mono", monospace';
        const tw = ctx.measureText(text).width;
        const pw = tw + 10;
        const ph = 14;

        ctx.globalAlpha = isHover ? 1 : 0.88;
        roundRectPath(ctx, bx - pw * 0.5, by - ph * 0.5, pw, ph, 7);
        ctx.fillStyle = pillBg;
        ctx.fill();
        ctx.strokeStyle = PALETTE.tileTop;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.fillStyle = PALETTE.tileTop;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(text, bx, by + 0.5);
      }

      ctx.restore();
    }
  }

  _drawEntities(ctx, t) {
    const pv = this.playerVisual || {
      x: this.state.player.x,
      y: this.state.player.y,
      sx: 1,
      sy: 1,
      hop: 0,
    };

    // Highlight the tile the player currently occupies so YOU stands out immediately
    const px = this.animating ? Math.round(pv.x) : this.state.player.x;
    const py = this.animating ? Math.round(pv.y) : this.state.player.y;
    if (inBounds(px, py)) {
      const cr = this.cellRect(px, py);
      const bevel = Math.max(3, this.cellSize * 0.065);
      const rCorner = Math.max(8, this.cellSize * 0.18);
      ctx.save();
      roundRectPath(ctx, cr.x + 1.5, cr.y + 1.5, cr.s - 3, cr.s - bevel * 0.85 - 3, rCorner - 1);
      ctx.fillStyle = 'rgba(37, 122, 87, 0.14)';
      ctx.fill();
      ctx.strokeStyle = PALETTE.player;
      ctx.lineWidth = 2.6;
      ctx.stroke();
      ctx.restore();
    }

    const items = [];

    for (const e of this.state.enemies) {
      const vis = this.enemyVisuals.get(e.id) || {
        x: e.x,
        y: e.y,
        sx: 1,
        sy: 1,
        scale: 1,
        alpha: 1,
        hop: 0,
        rot: 0,
        hitFlash: 0,
      };
      items.push({ kind: 'enemy', y: vis.y, e, vis });
    }

    items.push({ kind: 'player', y: pv.y, vis: pv });

    items.sort((a, b) => a.y - b.y);

    for (const it of items) {
      if (it.kind === 'enemy') {
        this._drawEnemy(ctx, it.e, it.vis, t);
      } else {
        this._drawPlayer(ctx, it.vis, t);
      }
    }
  }

  _drawPlayer(ctx, vis, t) {
    const c = this.cellCenter(vis.x, vis.y);
    const hopPx = vis.hop * this.cellSize;
    const baseR = this.cellSize * 0.31;
    const idle = this.animating ? 1 : 1 + Math.sin(t * 2.8) * 0.025;
    const haloPulse = 0.5 + 0.5 * Math.sin(t * 2.8);

    ctx.save();
    ctx.translate(c.x, c.y - 2);

    // Ground shadow
    ctx.fillStyle = 'rgba(22, 78, 55, 0.24)';
    ctx.beginPath();
    ctx.ellipse(0, baseR * 0.66, baseR * (0.94 - vis.hop * 0.3), baseR * 0.34, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, -hopPx);

    // Soft breathing emerald beacon halo when waiting for input
    if (!this.animating) {
      ctx.beginPath();
      ctx.arc(0, 0, baseR + 4 + haloPulse * 3.5, 0, Math.PI * 2);
      ctx.strokeStyle = `rgba(37, 122, 87, ${(0.24 + (1 - haloPulse) * 0.28).toFixed(2)})`;
      ctx.lineWidth = 2.1;
      ctx.stroke();
    }

    ctx.save();
    ctx.scale(vis.sx * idle, vis.sy * idle);

    // Cobalt buffer aura when holding temp shields
    if (this.state.player.tempShields > 0) {
      ctx.beginPath();
      ctx.arc(0, 0, baseR + 5.5, 0, Math.PI * 2);
      ctx.strokeStyle = PALETTE.cobalt;
      ctx.lineWidth = 2.4;
      ctx.setLineDash([6, 4]);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Thick emerald ceramic disc lip
    ctx.beginPath();
    ctx.arc(0, 3.6, baseR, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.playerDark;
    ctx.fill();

    // Main emerald-jade player body
    ctx.beginPath();
    ctx.arc(0, 0, baseR, 0, Math.PI * 2);
    ctx.fillStyle = PALETTE.player;
    ctx.fill();
    ctx.strokeStyle = '#FDFBF7';
    ctx.lineWidth = 2.4;
    ctx.stroke();

    // Crisp inner white inlay ring
    ctx.beginPath();
    ctx.arc(0, 0, baseR * 0.66, 0, Math.PI * 2);
    ctx.strokeStyle = 'rgba(253, 251, 247, 0.92)';
    ctx.lineWidth = 1.6;
    ctx.stroke();

    // Bold 4-point white star / compass crest (distinct silhouette from every foe)
    const starOuter = baseR * 0.48;
    const starInner = baseR * 0.19;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4 - Math.PI / 2;
      const rad = i % 2 === 0 ? starOuter : starInner;
      const sx = Math.cos(ang) * rad;
      const sy = Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fillStyle = '#FDFBF7';
    ctx.fill();

    ctx.restore();

    // Compact high-contrast YOU pill tucked cleanly inside the tile bottom edge
    const pillW = Math.max(28, this.cellSize * 0.44);
    const pillH = Math.max(12.5, this.cellSize * 0.19);
    const pillY = baseR + 1.5;
    roundRectPath(ctx, -pillW * 0.5, pillY - pillH * 0.5, pillW, pillH, pillH * 0.5);
    ctx.fillStyle = PALETTE.playerDark;
    ctx.fill();
    ctx.strokeStyle = '#FDFBF7';
    ctx.lineWidth = 1.4;
    ctx.stroke();

    ctx.fillStyle = '#FDFBF7';
    ctx.font = `700 ${Math.max(8, Math.round(pillH * 0.66))}px "JetBrains Mono", ui-monospace, monospace`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText('YOU', 0, pillY + 0.5);

    ctx.restore();
  }

  _drawEnemy(ctx, enemy, vis, t) {
    const c = this.cellCenter(vis.x, vis.y);
    const hopPx = vis.hop * this.cellSize;
    const size = this.cellSize * (enemy.mini ? 0.44 : enemy.type === 'boss' ? 0.68 : 0.56);
    const r = size * 0.5;
    const fill = vis.hitFlash > 0.2 ? '#FFFFFF' : enemy.type === 'boss' ? PALETTE.boss : PALETTE.terra;
    const dark = enemy.type === 'boss' ? PALETTE.bossDark : PALETTE.terraDark;

    ctx.save();
    ctx.translate(c.x, c.y - 2);
    ctx.globalAlpha = clamp(vis.alpha, 0, 1);

    // Shadow
    ctx.fillStyle = 'rgba(30, 36, 43, 0.18)';
    ctx.beginPath();
    ctx.ellipse(0, r * 0.85, r * 0.88 * vis.scale, r * 0.3, 0, 0, Math.PI * 2);
    ctx.fill();

    ctx.translate(0, -hopPx);
    ctx.rotate(vis.rot);
    ctx.scale(vis.sx * vis.scale, vis.sy * vis.scale);

    // Armored outer chamfer ring (visual badge for turrets & boss)
    if (enemy.armor) {
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, r + 3.5, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (enemy.type === 'drifter') {
      // Rounded ceramic puck
      roundRectPath(ctx, -r, -r + 3.5, size, size, size * 0.36);
      ctx.fillStyle = dark;
      ctx.fill();
      roundRectPath(ctx, -r, -r, size, size, size * 0.36);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.4;
      ctx.stroke();
      ctx.fillStyle = PALETTE.tileTop;
      ctx.beginPath();
      ctx.arc(0, -1, r * 0.28, 0, Math.PI * 2);
      ctx.fill();
    } else if (enemy.type === 'rammer') {
      // Directional chevron wedge
      const ang = enemy.intent && enemy.intent.dx !== undefined ? Math.atan2(enemy.intent.dy, enemy.intent.dx) : Math.PI * 0.5;
      ctx.save();
      ctx.rotate(ang);
      ctx.beginPath();
      ctx.moveTo(r * 1.05, 0);
      ctx.lineTo(-r * 0.85, -r * 0.85);
      ctx.lineTo(-r * 0.45, 0);
      ctx.lineTo(-r * 0.85, r * 0.85);
      ctx.closePath();
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.6;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(-r * 0.1, 0, r * 0.22, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.tileTop;
      ctx.fill();
      ctx.restore();
    } else if (enemy.type === 'caster') {
      // Octagonal prism with amber core
      const drawOct = (oy) => {
        ctx.beginPath();
        for (let i = 0; i < 8; i++) {
          const a = (Math.PI / 4) * i + Math.PI / 8;
          const px = Math.cos(a) * r;
          const py = Math.sin(a) * r + oy;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      };
      drawOct(3.5);
      ctx.fillStyle = dark;
      ctx.fill();
      drawOct(0);
      ctx.fillStyle = vis.hitFlash > 0.2 ? '#FFFFFF' : PALETTE.clay;
      ctx.fill();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.5;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.36, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.ochre;
      ctx.fill();
    } else if (enemy.type === 'turret') {
      // Square ceramic tower with cross cannon ports
      roundRectPath(ctx, -r, -r + 3.5, size, size, 6);
      ctx.fillStyle = PALETTE.turretDark;
      ctx.fill();
      roundRectPath(ctx, -r, -r, size, size, 6);
      ctx.fillStyle = vis.hitFlash > 0.2 ? '#FFFFFF' : PALETTE.turret;
      ctx.fill();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Active firing axis bars
      ctx.strokeStyle = PALETTE.terra;
      ctx.lineWidth = 4;
      ctx.lineCap = 'round';
      if (enemy.intent && enemy.intent.dirs) {
        for (const d of enemy.intent.dirs) {
          ctx.beginPath();
          ctx.moveTo(0, 0);
          ctx.lineTo(d.dx * (r + 3), d.dy * (r + 3));
          ctx.stroke();
        }
      }
      ctx.beginPath();
      ctx.arc(0, 0, r * 0.32, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.terra;
      ctx.fill();
    } else if (enemy.type === 'splitter') {
      // Twin-lobed split block
      roundRectPath(ctx, -r, -r * 0.78 + 3, size, size * 0.78, size * 0.3);
      ctx.fillStyle = dark;
      ctx.fill();
      roundRectPath(ctx, -r, -r * 0.78, size, size * 0.78, size * 0.3);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = PALETTE.ink;
      ctx.lineWidth = 1.5;
      ctx.stroke();

      // Vertical split seam
      ctx.strokeStyle = PALETTE.tileTop;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.moveTo(0, -r * 0.65);
      ctx.lineTo(0, r * 0.65);
      ctx.stroke();

      ctx.fillStyle = PALETTE.tileTop;
      ctx.beginPath();
      ctx.arc(-r * 0.42, 0, r * 0.16, 0, Math.PI * 2);
      ctx.arc(r * 0.42, 0, r * 0.16, 0, Math.PI * 2);
      ctx.fill();
    } else if (enemy.type === 'boss') {
      // Commanding ochre-rimmed crimson hexagon monolith
      const drawHex = (oy) => {
        ctx.beginPath();
        for (let i = 0; i < 6; i++) {
          const a = (Math.PI / 3) * i - Math.PI / 6;
          const px = Math.cos(a) * r;
          const py = Math.sin(a) * r + oy;
          if (i === 0) ctx.moveTo(px, py);
          else ctx.lineTo(px, py);
        }
        ctx.closePath();
      };
      drawHex(4);
      ctx.fillStyle = PALETTE.bossDark;
      ctx.fill();
      drawHex(0);
      ctx.fillStyle = fill;
      ctx.fill();
      ctx.strokeStyle = PALETTE.ochre;
      ctx.lineWidth = 2.6;
      ctx.stroke();

      ctx.beginPath();
      ctx.arc(0, 0, r * 0.42, 0, Math.PI * 2);
      ctx.fillStyle = PALETTE.terra;
      ctx.fill();
      ctx.strokeStyle = PALETTE.tileTop;
      ctx.lineWidth = 1.5;
      ctx.stroke();
    }

    // Stunned orbiting halo
    if (enemy.stunned) {
      ctx.save();
      ctx.rotate(t * 4);
      ctx.strokeStyle = PALETTE.ochre;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(0, -r - 3, 6, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Crisp HP pips along bottom edge of unit
    const maxHp = Math.max(enemy.maxHp || enemy.hp, enemy.hp);
    const pipR = enemy.type === 'boss' ? 3.2 : 2.9;
    const pipGap = pipR * 2.5;
    const startX = -((maxHp - 1) * pipGap) * 0.5;
    const pipY = r + (enemy.type === 'boss' ? 7 : 5.5);

    for (let i = 0; i < maxHp; i++) {
      ctx.beginPath();
      ctx.arc(startX + i * pipGap, pipY, pipR, 0, Math.PI * 2);
      if (i < enemy.hp) {
        ctx.fillStyle = enemy.type === 'boss' ? PALETTE.ochre : PALETTE.tileTop;
        ctx.fill();
        ctx.strokeStyle = PALETTE.ink;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else {
        ctx.fillStyle = 'rgba(30, 36, 43, 0.28)';
        ctx.fill();
      }
    }

    ctx.restore();
  }

  _drawVoidDrops(ctx) {
    for (const vd of this.voidDrops) {
      const p = clamp(vd.life / vd.maxLife, 0, 1);
      const c = this.cellCenter(vd.x, vd.y);
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.rotate(p * Math.PI * 2.4);
      ctx.scale(1 - p, 1 - p);
      ctx.globalAlpha = 1 - p;
      ctx.fillStyle = PALETTE.terra;
      ctx.beginPath();
      ctx.arc(0, 0, this.cellSize * 0.26, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  _drawBeams(ctx) {
    for (const b of this.beams) {
      const p = clamp(b.life / b.maxLife, 0, 1);
      const alpha = (1 - p) * 0.85;
      for (const cell of b.cells) {
        const cr = this.cellRect(cell.x, cell.y);
        roundRectPath(ctx, cr.x + 3, cr.y + 3, cr.s - 6, cr.s - 8, 8);
        ctx.fillStyle = `rgba(217, 93, 57, ${alpha * 0.45})`;
        ctx.fill();
        ctx.strokeStyle = `rgba(217, 93, 57, ${alpha})`;
        ctx.lineWidth = 2.5 * (1 - p * 0.5);
        ctx.stroke();
      }
    }
  }

  _drawZapArcs(ctx) {
    for (const z of this.zapArcs) {
      const p = clamp(z.life / z.maxLife, 0, 1);
      const c = this.cellCenter(z.x, z.y);
      ctx.save();
      ctx.globalAlpha = 1 - p;
      ctx.strokeStyle = PALETTE.ochre;
      ctx.lineWidth = 3.2 * (1 - p * 0.5);
      ctx.beginPath();
      ctx.moveTo(c.x - 6, c.y - 18);
      ctx.lineTo(c.x + 7, c.y - 3);
      ctx.lineTo(c.x - 4, c.y + 1);
      ctx.lineTo(c.x + 5, c.y + 18);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawRings(ctx) {
    for (const r of this.rings) {
      const p = clamp(r.life / r.maxLife, 0, 1);
      const rad = r.r + (r.maxR - r.r) * easeOutCubic(p);
      ctx.save();
      ctx.globalAlpha = (1 - p) * 0.85;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = 3.5 * (1 - p * 0.7);
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }

  _drawParticles(ctx) {
    for (const p of this.particles) {
      const t = clamp(p.life / p.maxLife, 0, 1);
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.translate(p.x, p.y);
      ctx.rotate(p.rot);
      ctx.fillStyle = p.color;
      if (p.shape === 'rect') {
        const s = p.r * (1.2 - t * 0.5);
        ctx.fillRect(-s, -s, s * 2, s * 2);
      } else {
        ctx.beginPath();
        ctx.arc(0, 0, p.r * (1 - t * 0.4), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }
  }

  destroy() {
    this._destroyed = true;
    this._playbackId++;
    if (this._raf) cancelAnimationFrame(this._raf);
    window.removeEventListener('resize', this._onResize);
  }
}
