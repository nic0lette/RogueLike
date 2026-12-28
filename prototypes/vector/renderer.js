// Crisp Canvas 2D renderer for VECTOR — warm ceramic tabletop aesthetic.

import { ARENA, getArenaPockets } from './engine.js';

const PALETTE = {
  page: '#E9E2D4',
  paper: '#F6F2EA',
  card: '#FDFBF7',
  recess: '#E2DACB',
  rail: '#D5CBB8',
  ink: '#1E242B',
  inkSoft: '#4F5861',
  inkMuted: '#7C8287',
  terra: '#D95D39',
  sage: '#3D8361',
  ochre: '#D99B26',
  cobalt: '#366899',
  clay: '#8F4A3D',
  player: '#257A57',
  playerDark: '#164E37',
  boss: '#7A2418',
  void: '#23282E',
};

const MOD_COLORS = {
  BUMPER_WAKE: PALETTE.terra,
  MAGNETIC_REST: PALETTE.ochre,
  REPULSOR_HALO: PALETTE.ochre,
  GHOST_TWIN: PALETTE.cobalt,
  DOMINO_FUSE: PALETTE.terra,
  POCKET_WARP: PALETTE.sage,
  SPLITTER_ORBS: PALETTE.cobalt,
  STATIC_TRAIL: PALETTE.ochre,
  PHASE_BANK: PALETTE.terra,
  AFTERIMAGE: PALETTE.cobalt,
  ANCHOR_TETHER: PALETTE.cobalt,
  GRAVITY_SINK: PALETTE.sage,
  BANK_PULSE: PALETTE.terra,
  CUSHION_GUARD: PALETTE.cobalt,
  SWAP_CAROM: PALETTE.terra,
  LINK_ARC: PALETTE.cobalt,
  SPIKE_WALLS: PALETTE.terra,
  SECOND_WIND: PALETTE.sage,
  RICOCHET_ECHO: PALETTE.cobalt,
  PINATA_SPLIT: PALETTE.ochre,
  SLINGSHOT_TETHER: PALETTE.sage,
  BOOMERANG_REST: PALETTE.cobalt,
  WALL_MAGNET: PALETTE.terra,
  DRAFTING_WAKE: PALETTE.sage,
};

function drawPolygon(ctx, cx, cy, r, sides, rotation = 0) {
  ctx.beginPath();
  for (let i = 0; i < sides; i++) {
    const a = rotation + (i * Math.PI * 2) / sides;
    const px = cx + Math.cos(a) * r;
    const py = cy + Math.sin(a) * r;
    if (i === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  }
  ctx.closePath();
}

function drawRoundedSquare(ctx, cx, cy, half, rad) {
  const x = cx - half;
  const y = cy - half;
  const s = half * 2;
  ctx.beginPath();
  ctx.roundRect(x, y, s, s, rad);
  ctx.closePath();
}

function drawArrowHead(ctx, x, y, angle, size, color) {
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(angle);
  ctx.beginPath();
  ctx.moveTo(size, 0);
  ctx.lineTo(-size * 0.7, -size * 0.65);
  ctx.lineTo(-size * 0.35, 0);
  ctx.lineTo(-size * 0.7, size * 0.65);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
  ctx.restore();
}

export class VectorRenderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.dpr = 1;
    this.scale = 1;
    this.pad = 12; // rail padding around logical arena
    this.logicalW = ARENA.width + this.pad * 2;
    this.logicalH = ARENA.height + this.pad * 2;

    this.effects = []; // { kind, ... , age, maxAge }
    this.shakeTime = 0;
    this.shakeAmp = 0;
    this.hitFlash = 0;
    this.ambientTime = 0;
    this.resize();
  }

  resize() {
    const parent = this.canvas.parentElement;
    const availW = parent ? Math.max(200, parent.clientWidth - 16) : 384;
    const availH = parent ? Math.max(280, parent.clientHeight - 12) : 564;
    const scale = Math.min(availW / this.logicalW, availH / this.logicalH);
    const cssW = Math.floor(this.logicalW * scale);
    const cssH = Math.floor(this.logicalH * scale);
    this.dpr = Math.min(2, window.devicePixelRatio || 1);
    this.canvas.style.width = `${cssW}px`;
    this.canvas.style.height = `${cssH}px`;
    this.canvas.width = Math.round(cssW * this.dpr);
    this.canvas.height = Math.round(cssH * this.dpr);
    this.scale = scale;
  }

  // Convert client pointer coordinates to logical arena coordinates
  clientToArena(clientX, clientY) {
    const rect = this.canvas.getBoundingClientRect();
    const x = (clientX - rect.left) / (rect.width / this.logicalW) - this.pad;
    const y = (clientY - rect.top) / (rect.height / this.logicalH) - this.pad;
    return { x, y };
  }

  arenaToPercent(ax, ay) {
    return {
      xPct: ((ax + this.pad) / this.logicalW) * 100,
      yPct: ((ay + this.pad) / this.logicalH) * 100,
    };
  }

  pushEffect(fx) {
    this.effects.push({ age: 0, maxAge: 0.42, ...fx });
  }

  _pushBadge(x, y, text, color = PALETTE.ink) {
    if (!text) return;
    // Gently offset vertically if another active badge is close so pills never stack directly on top of each other
    let by = y - 16;
    const nearby = this.effects.filter(
      (fx) => fx.kind === 'badge' && fx.age < 0.45 && Math.hypot(fx.x - x, fx.y - by) < 36
    );
    if (nearby.length > 0) {
      by -= nearby.length * 18;
    }
    const clampedX = Math.max(40, Math.min(ARENA.width - 40, x));
    const clampedY = Math.max(24, Math.min(ARENA.height - 20, by));
    this.pushEffect({
      kind: 'badge',
      x: clampedX,
      y: clampedY,
      text: String(text),
      color,
      maxAge: 0.86,
    });
  }

  _pushSparkles(x, y, color, count = 5, radius = 26) {
    for (let i = 0; i < count; i++) {
      const a = (i * Math.PI * 2) / count + (this.ambientTime * 2.1 + x * 0.03);
      this.pushEffect({
        kind: 'spark',
        x,
        y,
        vx: Math.cos(a) * (radius * 2.1),
        vy: Math.sin(a) * (radius * 2.1),
        size: 2.2 + (i % 2) * 1.1,
        color,
        maxAge: 0.36 + (i % 2) * 0.08,
      });
    }
  }

  shake(amp = 2.6, duration = 0.12) {
    this.shakeAmp = Math.max(this.shakeAmp, amp * 0.72);
    this.shakeTime = Math.max(this.shakeTime, duration);
  }

  stepEffects(dt) {
    this.ambientTime += dt;
    if (this.shakeTime > 0) {
      this.shakeTime = Math.max(0, this.shakeTime - dt);
      if (this.shakeTime === 0) this.shakeAmp = 0;
    }
    if (this.hitFlash > 0) {
      this.hitFlash = Math.max(0, this.hitFlash - dt * 4.2);
    }
    for (const fx of this.effects) fx.age += dt;
    this.effects = this.effects.filter((fx) => fx.age < fx.maxAge);
  }

  addEventEffects(ev) {
    switch (ev.type) {
      case 'wall_bounce':
        this.pushEffect({ kind: 'ripple', x: ev.x, y: ev.y, r: 22, color: PALETTE.inkSoft, maxAge: 0.28 });
        break;
      case 'bumper_hit':
        this.pushEffect({ kind: 'ripple', x: ev.x, y: ev.y, r: 34, color: PALETTE.terra, maxAge: 0.34 });
        this._pushBadge(ev.x, ev.y - 6, 'BUMP', PALETTE.terra);
        this.shake(2.0, 0.07);
        break;
      case 'impact':
        this.pushEffect({ kind: 'burst', x: ev.x, y: ev.y, r: 18 + ev.amount * 4.5, color: PALETTE.terra, maxAge: 0.26 });
        this._pushSparkles(ev.x, ev.y, PALETTE.ochre, 4, 18);
        this.shake(1.8 + ev.amount * 0.65, 0.08);
        break;
      case 'enemy_collision':
        this.pushEffect({ kind: 'burst', x: ev.x, y: ev.y, r: 24, color: PALETTE.ochre, maxAge: 0.32 });
        this._pushSparkles(ev.x, ev.y, PALETTE.ochre, 5, 22);
        this._pushBadge(ev.x, ev.y, 'BUMP', PALETTE.ochre);
        this.shake(2.6, 0.09);
        break;
      case 'mod_trigger': {
        const modColor = MOD_COLORS[ev.modId] || PALETTE.cobalt;
        this.pushEffect({ kind: 'ripple', x: ev.x, y: ev.y, r: 32, color: modColor, maxAge: 0.38 });
        this._pushBadge(ev.x, ev.y, ev.label || ev.modId, modColor);
        break;
      }
      case 'shockwave':
        this.pushEffect({
          kind: 'ring',
          x: ev.x,
          y: ev.y,
          r: ev.r || 80,
          color: MOD_COLORS[ev.modId] || PALETTE.terra,
          maxAge: 0.48,
        });
        this.shake(2.8, 0.12);
        break;
      case 'portal_warp':
        this.pushEffect({ kind: 'line', x1: ev.fromX, y1: ev.fromY, x2: ev.toX, y2: ev.toY, color: PALETTE.cobalt, width: 2.5, dashed: true, maxAge: 0.44 });
        this.pushEffect({ kind: 'ripple', x: ev.fromX, y: ev.fromY, r: 34, color: PALETTE.cobalt, maxAge: 0.38 });
        this.pushEffect({ kind: 'ripple', x: ev.toX, y: ev.toY, r: 38, color: PALETTE.ochre, maxAge: 0.42 });
        this._pushSparkles(ev.toX, ev.toY, PALETTE.cobalt, 6, 24);
        break;
      case 'swap':
        this.pushEffect({ kind: 'line', x1: ev.x1, y1: ev.y1, x2: ev.x2, y2: ev.y2, color: PALETTE.terra, width: 2.2, dashed: true, maxAge: 0.36 });
        break;
      case 'pull':
        this.pushEffect({ kind: 'line', x1: ev.x, y1: ev.y, x2: ev.tx, y2: ev.ty, color: PALETTE.ochre, width: 1.8, dashed: true, maxAge: 0.28 });
        break;
      case 'link_pull':
        this.pushEffect({ kind: 'line', x1: ev.x1, y1: ev.y1, x2: ev.x2, y2: ev.y2, color: PALETTE.cobalt, width: 2.2, maxAge: 0.34 });
        break;
      case 'trail_jolt':
        this.pushEffect({ kind: 'burst', x: ev.x, y: ev.y, r: 26, color: PALETTE.ochre, maxAge: 0.3 });
        break;
      case 'void_fall':
        this.pushEffect({ kind: 'ripple', x: ev.x, y: ev.y, r: 40, color: PALETTE.sage, maxAge: 0.52 });
        this._pushSparkles(ev.x, ev.y, PALETTE.sage, 7, 28);
        this._pushBadge(ev.x, ev.y, 'VOID!', PALETTE.sage);
        this.shake(3.0, 0.12);
        break;
      case 'enemy_clear':
        this.pushEffect({ kind: 'ring', x: ev.x, y: ev.y, r: 36, color: PALETTE.sage, maxAge: 0.4 });
        this._pushSparkles(ev.x, ev.y, PALETTE.sage, 6, 24);
        this.shake(2.2, 0.09);
        break;
      case 'enemy_laser':
      case 'enemy_radial':
        this.pushEffect({
          kind: 'laser',
          x1: ev.fromX,
          y1: ev.fromY,
          x2: ev.toX,
          y2: ev.toY,
          color: ev.hitPlayer ? PALETTE.terra : PALETTE.cobalt,
          maxAge: 0.34,
        });
        break;
      case 'player_hurt':
        this.hitFlash = 0.65;
        this.shake(4.4, 0.18);
        this.pushEffect({ kind: 'ring', x: ev.x, y: ev.y, r: 46, color: PALETTE.terra, maxAge: 0.42 });
        break;
      case 'guard_gain':
        this.pushEffect({ kind: 'ring', x: ev.x, y: ev.y, r: 36, color: PALETTE.cobalt, maxAge: 0.48 });
        this._pushSparkles(ev.x, ev.y, PALETTE.cobalt, 5, 22);
        break;
      case 'stage_overtime':
        this.pushEffect({ kind: 'ring', x: ev.x, y: ev.y, r: 64, color: PALETTE.ochre, maxAge: 0.55 });
        this._pushBadge(ev.x, ev.y - 12, 'OVERTIME', PALETTE.ochre);
        break;
      case 'chime_ping':
        this.pushEffect({ kind: 'ring', x: ev.x, y: ev.y, r: 30, color: PALETTE.sage, maxAge: 0.42 });
        this._pushSparkles(ev.x, ev.y, PALETTE.ochre, 4, 18);
        break;
      case 'chime_orb':
        this.pushEffect({ kind: 'ripple', x: ev.x, y: ev.y, r: 28, color: PALETTE.cobalt, maxAge: 0.36 });
        break;
      case 'pedestal_hit':
        this.pushEffect({ kind: 'ring', x: ev.x, y: ev.y, r: 44, color: PALETTE.ochre, maxAge: 0.58 });
        this._pushSparkles(ev.x, ev.y, PALETTE.ochre, 8, 30);
        this._pushBadge(ev.x, ev.y - 6, '+GUARD', PALETTE.ochre);
        this.shake(1.8, 0.08);
        break;
      case 'boost_pad':
        this.pushEffect({ kind: 'ripple', x: ev.x, y: ev.y, r: 24, color: PALETTE.sage, maxAge: 0.3 });
        break;
      case 'boomerang_arc':
        this.pushEffect({ kind: 'line', x1: ev.x1, y1: ev.y1, x2: ev.x2, y2: ev.y2, color: PALETTE.cobalt, width: 2.6, dashed: true, maxAge: 0.44 });
        this.pushEffect({ kind: 'ripple', x: ev.x2, y: ev.y2, r: 36, color: PALETTE.cobalt, maxAge: 0.38 });
        break;
      default:
        break;
    }
  }

  render(state, opts = {}) {
    const {
      frame = null,
      aim = null, // { angle, power, preview }
      showIntents = true,
    } = opts;

    const ctx = this.ctx;
    ctx.save();
    ctx.setTransform(this.dpr * this.scale, 0, 0, this.dpr * this.scale, 0, 0);

    // Subtle camera micro-shake
    if (this.shakeTime > 0) {
      const sx = (Math.sin(this.ambientTime * 95) * this.shakeAmp * this.shakeTime) / 0.16;
      const sy = (Math.cos(this.ambientTime * 112) * this.shakeAmp * this.shakeTime) / 0.16;
      ctx.translate(sx, sy);
    }

    const activeMods = state.ownedMods || [];
    const hasWarp = activeMods.includes('POCKET_WARP');
    const hasSpike = activeMods.includes('SPIKE_WALLS');

    // Outer ceramic rail frame
    ctx.fillStyle = PALETTE.rail;
    ctx.beginPath();
    ctx.roundRect(0, 0, this.logicalW, this.logicalH, 24);
    ctx.fill();

    // Inner recessed bevel shadow
    ctx.save();
    ctx.beginPath();
    ctx.roundRect(this.pad, this.pad, ARENA.width, ARENA.height, 14);
    ctx.clip();

    // Playable warm paper surface
    ctx.fillStyle = PALETTE.paper;
    ctx.fillRect(this.pad, this.pad, ARENA.width, ARENA.height);

    ctx.translate(this.pad, this.pad);

    // Subtle drafting grid dots
    ctx.fillStyle = 'rgba(30, 36, 43, 0.08)';
    for (let gx = 30; gx < ARENA.width; gx += 30) {
      for (let gy = 30; gy < ARENA.height; gy += 30) {
        ctx.beginPath();
        ctx.arc(gx, gy, 1.1, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Center tabletop ring + mid-line hairline
    ctx.strokeStyle = 'rgba(30, 36, 43, 0.075)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(20, ARENA.height / 2);
    ctx.lineTo(ARENA.width - 20, ARENA.height / 2);
    ctx.stroke();
    ctx.beginPath();
    ctx.arc(ARENA.width / 2, ARENA.height / 2, 42, 0, Math.PI * 2);
    ctx.stroke();

    // Spike Wall edge teeth when SPIKE_WALLS active
    if (hasSpike) {
      ctx.fillStyle = 'rgba(217, 93, 57, 0.42)';
      const step = 18;
      for (let x = 44; x < ARENA.width - 40; x += step) {
        ctx.beginPath(); ctx.moveTo(x - 5, 0); ctx.lineTo(x + 5, 0); ctx.lineTo(x, 7); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(x - 5, ARENA.height); ctx.lineTo(x + 5, ARENA.height); ctx.lineTo(x, ARENA.height - 7); ctx.closePath(); ctx.fill();
      }
      for (let y = 44; y < ARENA.height - 40; y += step) {
        ctx.beginPath(); ctx.moveTo(0, y - 5); ctx.lineTo(0, y + 5); ctx.lineTo(7, y); ctx.closePath(); ctx.fill();
        ctx.beginPath(); ctx.moveTo(ARENA.width, y - 5); ctx.lineTo(ARENA.width, y + 5); ctx.lineTo(ARENA.width - 7, y); ctx.closePath(); ctx.fill();
      }
    }

    // Dynamic void pockets (corner + mid-wall in twin_pockets; Cobalt/Ochre warp vortex when POCKET_WARP active)
    const pockets = getArenaPockets(state);
    for (const c of pockets) {
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.beginPath();
      ctx.arc(0, 0, c.r + 7, 0, Math.PI * 2);
      ctx.fillStyle = hasWarp ? 'rgba(54, 104, 153, 0.16)' : 'rgba(30, 36, 43, 0.09)';
      ctx.fill();

      ctx.beginPath();
      ctx.arc(0, 0, c.r, 0, Math.PI * 2);
      ctx.fillStyle = hasWarp ? '#1E3A54' : PALETTE.void;
      ctx.fill();

      if (hasWarp) {
        const pulse = 0.5 + 0.5 * Math.sin(this.ambientTime * 4 + (c.id === 'TL' || c.id === 'BR' || c.id === 'ML' ? 0 : Math.PI));
        ctx.strokeStyle = c.id === 'TL' || c.id === 'BR' || c.id === 'ML' ? PALETTE.cobalt : PALETTE.ochre;
        ctx.lineWidth = 2.5;
        ctx.setLineDash([7, 5]);
        ctx.lineDashOffset = -this.ambientTime * 22;
        ctx.beginPath();
        ctx.arc(0, 0, c.r + 4 + pulse * 3, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else {
        ctx.strokeStyle = 'rgba(217, 155, 38, 0.45)';
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.arc(0, 0, c.r + 3, 0, Math.PI * 2);
        ctx.stroke();
      }
      ctx.restore();
    }

    // Boost Lanes / Slip Pads (directional translucent chevron strips)
    const boostLanes = state.boostLanes || [];
    for (const lane of boostLanes) {
      this._drawBoostLane(ctx, lane);
    }

    // Entities source: replay frame during animation, live state otherwise
    const player = frame ? frame.player : state.player;
    const enemies = frame ? frame.enemies : state.enemies;
    const obstacles = frame ? frame.obstacles : state.obstacles;
    const chimes = frame ? (frame.chimes || state.chimes || []) : (state.chimes || []);
    const pedestals = frame ? (frame.pedestals || state.pedestals || []) : (state.pedestals || []);
    const decoys = frame ? frame.decoys : state.decoys;
    const wells = frame ? frame.wells : state.gravityWells;
    const orbs = frame ? frame.orbs : [];

    // Chime Pegs (pass-through glowing sage/ochre rings)
    for (const ch of chimes) {
      this._drawChimePeg(ctx, ch);
    }

    // Bonus Toy Pedestals (optional ochre diamond/ring awarding +1 temp Guard)
    for (const ped of pedestals) {
      if (!ped.collected) this._drawPedestal(ctx, ped);
    }

    // Gravity wells (GRAVITY_SINK)
    for (const w of wells) {
      const pulse = 0.5 + 0.5 * Math.sin(this.ambientTime * 5);
      ctx.save();
      ctx.fillStyle = 'rgba(61, 131, 97, 0.08)';
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.r * 0.42, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(61, 131, 97, 0.45)';
      ctx.lineWidth = 1.4;
      ctx.setLineDash([5, 5]);
      ctx.lineDashOffset = this.ambientTime * 18;
      ctx.beginPath();
      ctx.arc(w.x, w.y, 18 + pulse * 14, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = PALETTE.sage;
      ctx.beginPath();
      ctx.arc(w.x, w.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Charged STATIC_TRAIL from previous launch
    if (state.staticTrail && state.staticTrail.length >= 2) {
      ctx.save();
      ctx.strokeStyle = 'rgba(217, 155, 38, 0.42)';
      ctx.lineWidth = 6;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      state.staticTrail.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();

      ctx.strokeStyle = PALETTE.ochre;
      ctx.lineWidth = 2;
      ctx.setLineDash([6, 6]);
      ctx.lineDashOffset = -this.ambientTime * 28;
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Telegraphed enemy intents (drawn beneath discs for super crisp readability)
    if (showIntents && !frame) {
      this._drawIntents(ctx, state.enemies);
    }

    // Live aiming preview trajectory + knockback arrow (or subtle cancel zone cue)
    if (aim && (aim.preview || aim.canceling) && !frame) {
      this._drawAimPreview(ctx, player, aim);
    }

    // Obstacles (pillars & bumpers)
    for (const obs of obstacles) {
      this._drawObstacle(ctx, obs);
    }

    // Decoys (AFTERIMAGE) — translucent dashed emerald to read as your decoy
    for (const dec of decoys) {
      ctx.save();
      ctx.fillStyle = 'rgba(37, 122, 87, 0.28)';
      ctx.strokeStyle = PALETTE.player;
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(dec.x, dec.y, dec.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = PALETTE.playerDark;
      ctx.beginPath();
      ctx.arc(dec.x, dec.y, 4, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Active link lines between linked enemies
    const linkedEnemies = enemies.filter((e) => e.linked);
    if (linkedEnemies.length >= 2) {
      ctx.save();
      ctx.strokeStyle = 'rgba(54, 104, 153, 0.65)';
      ctx.lineWidth = 2;
      ctx.setLineDash([4, 4]);
      for (let i = 1; i < linkedEnemies.length; i++) {
        ctx.beginPath();
        ctx.moveTo(linkedEnemies[i - 1].x, linkedEnemies[i - 1].y);
        ctx.lineTo(linkedEnemies[i].x, linkedEnemies[i].y);
        ctx.stroke();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Tether line if tethered enemy exists during shot
    for (const e of enemies) {
      if (e.tethered) {
        ctx.save();
        ctx.strokeStyle = PALETTE.cobalt;
        ctx.lineWidth = 2.2;
        ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(player.x, player.y);
        ctx.lineTo(e.x, e.y);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.restore();
      }
    }

    // Enemies
    for (const e of enemies) {
      this._drawEnemy(ctx, e);
    }

    // Secondary orbs (Ghost Twin, Splitter Orbs, Chime Echo, Piñata Beads)
    for (const o of orbs) {
      ctx.save();
      if (o.kind === 'ghost') {
        ctx.fillStyle = 'rgba(54, 104, 153, 0.28)';
        ctx.strokeStyle = PALETTE.cobalt;
        ctx.lineWidth = 2;
        ctx.setLineDash([3, 2]);
      } else if (o.kind === 'chime') {
        ctx.fillStyle = 'rgba(61, 131, 97, 0.25)';
        ctx.strokeStyle = PALETTE.cobalt;
        ctx.lineWidth = 2.1;
      } else if (o.kind === 'bead') {
        ctx.fillStyle = PALETTE.ochre;
        ctx.strokeStyle = PALETTE.card;
        ctx.lineWidth = 1.5;
      } else {
        ctx.fillStyle = PALETTE.cobalt;
        ctx.strokeStyle = PALETTE.card;
        ctx.lineWidth = 1.5;
      }
      ctx.beginPath();
      ctx.arc(o.x, o.y, o.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (o.kind === 'chime') {
        ctx.fillStyle = PALETTE.ochre;
        ctx.beginPath();
        ctx.arc(o.x, o.y, 2.4, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Player striker
    this._drawPlayer(ctx, player, state.tempShields || 0, aim, Boolean(frame));

    // Transient VFX (shockwaves, bursts, laser flashes, ripples, sparkles, badges)
    this._drawEffects(ctx);

    // Soft warm hit tint (no harsh flashing)
    if (this.hitFlash > 0.01) {
      ctx.fillStyle = `rgba(217, 93, 57, ${this.hitFlash * 0.15})`;
      ctx.fillRect(0, 0, ARENA.width, ARENA.height);
    }

    ctx.restore();

    // Inner recessed border stroke
    ctx.strokeStyle = 'rgba(30, 36, 43, 0.22)';
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.roundRect(this.pad, this.pad, ARENA.width, ARENA.height, 14);
    ctx.stroke();

    ctx.restore();
  }

  _drawBoostLane(ctx, lane) {
    ctx.save();
    ctx.translate(lane.x, lane.y);
    ctx.rotate(lane.angle);
    const halfL = lane.len * 0.5;
    const halfW = lane.w * 0.5;

    // Soft translucent lane bed
    ctx.fillStyle = 'rgba(61, 131, 97, 0.09)';
    ctx.strokeStyle = 'rgba(61, 131, 97, 0.24)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.roundRect(-halfL, -halfW, lane.len, lane.w, 8);
    ctx.fill();
    ctx.stroke();

    // Gently animated chevrons showing boost direction
    const count = Math.max(3, Math.floor(lane.len / 26));
    const phase = (this.ambientTime * 1.6) % 1;
    for (let i = 0; i < count; i++) {
      const t = ((i + phase) / count) * 0.84 + 0.08;
      const cx = -halfL + t * lane.len;
      const alpha = 0.22 + 0.36 * Math.sin(t * Math.PI);
      ctx.strokeStyle = `rgba(61, 131, 97, ${alpha.toFixed(2)})`;
      ctx.lineWidth = 2;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      ctx.moveTo(cx - 5, -halfW * 0.48);
      ctx.lineTo(cx + 4, 0);
      ctx.lineTo(cx - 5, halfW * 0.48);
      ctx.stroke();
    }
    ctx.restore();
  }

  _drawChimePeg(ctx, ch) {
    ctx.save();
    const pulse = 0.5 + 0.5 * Math.sin(this.ambientTime * 3.2 + (ch.noteIdx || 0) * 0.9);
    const glowR = ch.pinged ? ch.r + 5 : ch.r + 1.5 + pulse * 2;

    // Outer resonant sage/ochre aura (clearly pass-through!)
    ctx.fillStyle = ch.pinged ? 'rgba(217, 155, 38, 0.20)' : 'rgba(61, 131, 97, 0.09)';
    ctx.beginPath();
    ctx.arc(ch.x, ch.y, glowR, 0, Math.PI * 2);
    ctx.fill();

    // Thin hollow concentric chime ring
    ctx.strokeStyle = ch.pinged ? PALETTE.ochre : 'rgba(61, 131, 97, 0.58)';
    ctx.lineWidth = ch.pinged ? 2.2 : 1.6;
    ctx.setLineDash(ch.pinged ? [] : [4, 3]);
    ctx.beginPath();
    ctx.arc(ch.x, ch.y, ch.r, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Delicate inner ring + ochre dot
    ctx.strokeStyle = 'rgba(217, 155, 38, 0.55)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.arc(ch.x, ch.y, ch.r * 0.5, 0, Math.PI * 2);
    ctx.stroke();

    ctx.fillStyle = ch.pinged ? PALETTE.ochre : PALETTE.sage;
    ctx.beginPath();
    ctx.arc(ch.x, ch.y, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  _drawPedestal(ctx, ped) {
    ctx.save();
    const bob = Math.sin(this.ambientTime * 3.6 + ped.x * 0.05) * 1.8;
    const cy = ped.y + bob;

    // Soft ochre dotted halo
    ctx.strokeStyle = 'rgba(217, 155, 38, 0.42)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([3, 3]);
    ctx.beginPath();
    ctx.arc(ped.x, cy, ped.r + 3.5, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);

    // Tactile ochre diamond token
    ctx.fillStyle = PALETTE.card;
    ctx.strokeStyle = PALETTE.ochre;
    ctx.lineWidth = 2.4;
    drawPolygon(ctx, ped.x, cy, ped.r - 2.5, 4, 0);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = PALETTE.ochre;
    drawPolygon(ctx, ped.x, cy, 4.2, 4, 0);
    ctx.fill();
    ctx.restore();
  }

  _drawObstacle(ctx, obs) {
    ctx.save();
    // Tactile offset drop shadow
    ctx.fillStyle = 'rgba(30, 36, 43, 0.16)';
    ctx.beginPath();
    ctx.arc(obs.x + 2, obs.y + 4, obs.r, 0, Math.PI * 2);
    ctx.fill();

    if (obs.kind === 'bumper') {
      if (obs.drifting) {
        ctx.strokeStyle = 'rgba(61, 131, 97, 0.55)';
        ctx.lineWidth = 2;
        ctx.setLineDash([4, 3]);
        ctx.beginPath();
        ctx.arc(obs.x, obs.y, obs.r + 4.5, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      }
      ctx.fillStyle = PALETTE.card;
      ctx.beginPath();
      ctx.arc(obs.x, obs.y, obs.r, 0, Math.PI * 2);
      ctx.fill();

      ctx.strokeStyle = obs.drifting ? PALETTE.sage : obs.temp ? PALETTE.ochre : PALETTE.terra;
      ctx.lineWidth = obs.temp ? 3.5 : 4.2;
      if (obs.temp) ctx.setLineDash([5, 3]);
      ctx.beginPath();
      ctx.arc(obs.x, obs.y, obs.r - 2.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      ctx.fillStyle = obs.drifting ? PALETTE.sage : obs.temp ? PALETTE.ochre : PALETTE.terra;
      ctx.beginPath();
      ctx.arc(obs.x, obs.y, 4.2, 0, Math.PI * 2);
      ctx.fill();
    } else {
      // Solid pillar
      ctx.fillStyle = '#CFC4B0';
      ctx.strokeStyle = PALETTE.inkSoft;
      ctx.lineWidth = 2;
      drawPolygon(ctx, obs.x, obs.y, obs.r, 8, Math.PI / 8);
      ctx.fill();
      ctx.stroke();
      ctx.fillStyle = '#EAE2D3';
      drawPolygon(ctx, obs.x, obs.y - 1.5, obs.r * 0.62, 8, Math.PI / 8);
      ctx.fill();
    }
    ctx.restore();
  }

  _drawIntents(ctx, enemies) {
    for (const e of enemies) {
      if (e.hp <= 0 || !e.intent) continue;
      const it = e.intent;
      if (it.stunned || it.type === 'stunned') continue;

      ctx.save();
      if (it.type === 'step') {
        const d = Math.hypot(it.targetX - e.x, it.targetY - e.y);
        if (d > 8) {
          ctx.strokeStyle = 'rgba(143, 74, 61, 0.32)';
          ctx.lineWidth = 1.9;
          ctx.setLineDash([4, 4]);
          ctx.beginPath();
          ctx.moveTo(e.x, e.y);
          ctx.lineTo(it.targetX, it.targetY);
          ctx.stroke();
          ctx.setLineDash([]);
          drawArrowHead(ctx, it.targetX, it.targetY, Math.atan2(it.dirY, it.dirX), 5.2, 'rgba(143, 74, 61, 0.48)');
        }
      } else if (it.type === 'charge' || it.type === 'boss_charge') {
        ctx.strokeStyle = 'rgba(217, 93, 57, 0.10)';
        ctx.lineWidth = e.r * 1.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(it.targetX, it.targetY);
        ctx.stroke();

        ctx.strokeStyle = 'rgba(217, 93, 57, 0.50)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([6, 5]);
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(it.targetX, it.targetY);
        ctx.stroke();
        ctx.setLineDash([]);
        drawArrowHead(ctx, it.targetX, it.targetY, Math.atan2(it.dirY, it.dirX), 6.5, 'rgba(217, 93, 57, 0.72)');
      } else if (it.type === 'laser') {
        ctx.strokeStyle = 'rgba(54, 104, 153, 0.50)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 6]);
        ctx.lineDashOffset = -this.ambientTime * 10;
        ctx.beginPath();
        ctx.moveTo(e.x, e.y);
        ctx.lineTo(it.targetX, it.targetY);
        ctx.stroke();
        ctx.setLineDash([]);

        ctx.fillStyle = 'rgba(54, 104, 153, 0.65)';
        ctx.beginPath();
        ctx.arc(it.targetX, it.targetY, 3, 0, Math.PI * 2);
        ctx.fill();
      } else if (it.type === 'radial' && it.rays) {
        ctx.strokeStyle = 'rgba(217, 93, 57, 0.40)';
        ctx.lineWidth = 1.8;
        ctx.setLineDash([5, 6]);
        ctx.lineDashOffset = -this.ambientTime * 10;
        for (const r of it.rays) {
          ctx.beginPath();
          ctx.moveTo(e.x, e.y);
          ctx.lineTo(r.endX, r.endY);
          ctx.stroke();
        }
        ctx.setLineDash([]);
      }
      ctx.restore();
    }
  }

  _drawEnemy(ctx, e) {
    ctx.save();
    // Shadow
    ctx.fillStyle = 'rgba(30, 36, 43, 0.17)';
    ctx.beginPath();
    ctx.arc(e.x + 1.5, e.y + 3.5, e.r, 0, Math.PI * 2);
    ctx.fill();

    if (e.type === 'stepper') {
      ctx.fillStyle = PALETTE.clay;
      ctx.strokeStyle = PALETTE.card;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    } else if (e.type === 'charger') {
      ctx.fillStyle = PALETTE.terra;
      ctx.strokeStyle = PALETTE.card;
      ctx.lineWidth = 2;
      drawRoundedSquare(ctx, e.x, e.y, e.r - 1, 5);
      ctx.fill();
      ctx.stroke();
    } else if (e.type === 'sniper') {
      const a = e.intent ? Math.atan2(e.intent.dirY, e.intent.dirX) : Math.PI / 2;
      ctx.fillStyle = PALETTE.cobalt;
      ctx.strokeStyle = PALETTE.card;
      ctx.lineWidth = 2;
      drawPolygon(ctx, e.x, e.y, e.r + 1, 3, a);
      ctx.fill();
      ctx.stroke();
    } else if (e.type === 'splitter') {
      ctx.fillStyle = PALETTE.ochre;
      ctx.strokeStyle = PALETTE.card;
      ctx.lineWidth = 2;
      drawPolygon(ctx, e.x, e.y, e.r + 1, 4, 0);
      ctx.fill();
      ctx.stroke();
      ctx.strokeStyle = 'rgba(30,36,43,0.28)';
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(e.x - 5, e.y);
      ctx.lineTo(e.x + 5, e.y);
      ctx.stroke();
    } else if (e.type === 'boss') {
      // Hexagon Core
      ctx.fillStyle = PALETTE.boss;
      ctx.strokeStyle = PALETTE.card;
      ctx.lineWidth = 2.6;
      drawPolygon(ctx, e.x, e.y, e.r, 6, Math.PI / 6);
      ctx.fill();
      ctx.stroke();

      const pulse = 0.78 + 0.22 * Math.sin(this.ambientTime * 4.5);
      ctx.fillStyle = PALETTE.terra;
      drawPolygon(ctx, e.x, e.y, e.r * 0.44 * pulse, 6, Math.PI / 6);
      ctx.fill();

      // Curved HP arc around boss
      const hpRatio = Math.max(0, e.hp / e.maxHp);
      ctx.strokeStyle = 'rgba(253, 251, 247, 0.25)';
      ctx.lineWidth = 3.2;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r + 5, -Math.PI / 2, Math.PI * 1.5);
      ctx.stroke();
      ctx.strokeStyle = PALETTE.terra;
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r + 5, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * hpRatio);
      ctx.stroke();
    }

    // HP pips for non-boss enemies
    if (e.type !== 'boss') {
      const pipGap = 6;
      const startX = e.x - ((e.maxHp - 1) * pipGap) / 2;
      const py = e.y + e.r + 5.5;
      for (let i = 0; i < e.maxHp; i++) {
        ctx.beginPath();
        ctx.arc(startX + i * pipGap, py, 2.2, 0, Math.PI * 2);
        ctx.fillStyle = i < e.hp ? PALETTE.ink : 'rgba(30, 36, 43, 0.18)';
        ctx.fill();
      }
    } else {
      ctx.font = '700 10px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = PALETTE.card;
      ctx.fillText(String(e.hp), e.x, e.y + 0.5);
    }

    // Stunned ring badge (SPIKE_WALLS)
    if (e.stunned) {
      ctx.strokeStyle = PALETTE.ochre;
      ctx.lineWidth = 2;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(e.x, e.y, e.r + 4.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    ctx.restore();
  }

  _drawPlayer(ctx, player, tempShields, aim, isReplaying = false) {
    ctx.save();
    const isAiming = Boolean(aim && aim.power > 0.05);
    const showBeacon = !isAiming && !isReplaying;

    // Soft breathing emerald beacon halo when idle
    if (showBeacon) {
      const pulse = 0.5 + 0.5 * Math.sin(this.ambientTime * 2.8);
      ctx.strokeStyle = `rgba(37, 122, 87, ${(0.24 + (1 - pulse) * 0.28).toFixed(2)})`;
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.r + 5 + pulse * 3, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Slingshot elastic pull-back band when aiming
    if (isAiming) {
      const pullDist = 14 + aim.power * 34;
      const bx = player.x - Math.cos(aim.angle) * pullDist;
      const by = player.y - Math.sin(aim.angle) * pullDist;
      const bandColor = aim.power > 0.78 ? PALETTE.terra : aim.power > 0.45 ? PALETTE.ochre : PALETTE.sage;

      ctx.strokeStyle = bandColor;
      ctx.lineWidth = 3.2;
      ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(player.x, player.y);
      ctx.lineTo(bx, by);
      ctx.stroke();

      ctx.fillStyle = bandColor;
      ctx.beginPath();
      ctx.arc(bx, by, 5.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = PALETTE.card;
      ctx.lineWidth = 1.6;
      ctx.stroke();
    }

    // Drop shadow
    ctx.fillStyle = 'rgba(22, 78, 55, 0.25)';
    ctx.beginPath();
    ctx.arc(player.x + 1.5, player.y + 3.5, player.r, 0, Math.PI * 2);
    ctx.fill();

    // Temp guard rings (CUSHION_GUARD)
    for (let g = 0; g < tempShields; g++) {
      ctx.strokeStyle = 'rgba(54, 104, 153, 0.75)';
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.r + 4.5 + g * 4, 0, Math.PI * 2);
      ctx.stroke();
    }

    // Emerald striker puck body
    ctx.fillStyle = PALETTE.player;
    ctx.strokeStyle = PALETTE.card;
    ctx.lineWidth = 2.6;
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Inner ivory ring
    ctx.strokeStyle = PALETTE.card;
    ctx.lineWidth = 1.7;
    ctx.beginPath();
    ctx.arc(player.x, player.y, player.r * 0.62, 0, Math.PI * 2);
    ctx.stroke();

    // Bold 4-point white star crest
    const starOuter = player.r * 0.45;
    const starInner = player.r * 0.18;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const ang = (i * Math.PI) / 4 - Math.PI / 2;
      const rad = i % 2 === 0 ? starOuter : starInner;
      const sx = player.x + Math.cos(ang) * rad;
      const sy = player.y + Math.sin(ang) * rad;
      if (i === 0) ctx.moveTo(sx, sy);
      else ctx.lineTo(sx, sy);
    }
    ctx.closePath();
    ctx.fillStyle = PALETTE.card;
    ctx.fill();

    // Warm ochre center dot
    ctx.fillStyle = PALETTE.ochre;
    ctx.beginPath();
    ctx.arc(player.x, player.y, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Compact YOU pill beneath striker while idle (hidden while aiming or mid-shot)
    if (showBeacon) {
      const pillW = 30;
      const pillH = 13;
      const pillX = Math.max(4, Math.min(ARENA.width - pillW - 4, player.x - pillW * 0.5));
      const rawPillY = player.y + player.r + 11;
      const pillCy = rawPillY > ARENA.height - 9 ? Math.max(9, player.y - player.r - 11) : rawPillY;

      ctx.fillStyle = PALETTE.playerDark;
      ctx.strokeStyle = PALETTE.card;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.roundRect(pillX, pillCy - pillH * 0.5, pillW, pillH, pillH * 0.5);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = PALETTE.card;
      ctx.font = '700 8.5px "JetBrains Mono", ui-monospace, monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText('YOU', pillX + pillW * 0.5, pillCy + 0.5);
    }

    ctx.restore();
  }

  _drawAimPreview(ctx, player, aim) {
    // Soft cancel zone halo around striker when dragging < 16px
    if (aim.canceling && !aim.preview) {
      ctx.save();
      ctx.strokeStyle = 'rgba(30, 36, 43, 0.28)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([4, 4]);
      ctx.beginPath();
      ctx.arc(player.x, player.y, player.r + 11, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
      return;
    }

    const pv = aim.preview;
    if (!pv || !pv.points || pv.points.length < 2) return;
    ctx.save();

    // Faint dotted restRing(s) for MAGNETIC_REST / REPULSOR_HALO
    const rings = pv.restRings && pv.restRings.length > 0
      ? pv.restRings
      : (pv.restRing ? [pv.restRing] : []);
    for (const rr of rings) {
      const color = rr.kind === 'magnet' ? 'rgba(217, 155, 38, 0.28)' : 'rgba(217, 93, 57, 0.24)';
      const fillColor = rr.kind === 'magnet' ? 'rgba(217, 155, 38, 0.04)' : 'rgba(217, 93, 57, 0.035)';
      ctx.save();
      ctx.fillStyle = fillColor;
      ctx.beginPath();
      ctx.arc(rr.x, rr.y, rr.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.4;
      ctx.setLineDash([4, 7]);
      ctx.lineDashOffset = rr.kind === 'magnet' ? this.ambientTime * 14 : -this.ambientTime * 14;
      ctx.beginPath();
      ctx.arc(rr.x, rr.y, rr.r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.restore();
    }

    // Subtle mirrored Ghost Twin preview line when active
    if (pv.mirrorPoints && pv.mirrorPoints.length >= 2) {
      ctx.strokeStyle = 'rgba(54, 104, 153, 0.30)';
      ctx.lineWidth = 1.8;
      ctx.lineCap = 'round';
      ctx.setLineDash([3, 6]);
      ctx.lineDashOffset = -this.ambientTime * 16;
      ctx.beginPath();
      pv.mirrorPoints.forEach((pt, idx) => {
        if (idx === 0) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      });
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Faint golden shimmer underlay when STATIC_TRAIL is owned
    if (pv.staticTrail) {
      const shimmer = 0.16 + 0.08 * Math.sin(this.ambientTime * 5);
      ctx.strokeStyle = `rgba(217, 155, 38, ${shimmer.toFixed(2)})`;
      ctx.lineWidth = 6.5;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.beginPath();
      for (let i = 0; i < pv.points.length; i++) {
        const pt = pv.points[i];
        if (i === 0 || pt.warpResume) ctx.moveTo(pt.x, pt.y);
        else ctx.lineTo(pt.x, pt.y);
      }
      ctx.stroke();
    }

    // Dotted primary path segments
    ctx.strokeStyle = 'rgba(30, 36, 43, 0.62)';
    ctx.lineWidth = 2.2;
    ctx.lineCap = 'round';
    ctx.setLineDash([4, 6]);
    ctx.lineDashOffset = -this.ambientTime * 22;

    ctx.beginPath();
    for (let i = 0; i < pv.points.length; i++) {
      const pt = pv.points[i];
      if (i === 0 || pt.warpResume) ctx.moveTo(pt.x, pt.y);
      else ctx.lineTo(pt.x, pt.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    // Warp connector arc when POCKET_WARP triggers in preview
    if (pv.warpPreview) {
      ctx.strokeStyle = 'rgba(54, 104, 153, 0.55)';
      ctx.lineWidth = 1.8;
      ctx.setLineDash([3, 4]);
      ctx.beginPath();
      ctx.moveTo(pv.warpPreview.fromX, pv.warpPreview.fromY);
      ctx.lineTo(pv.warpPreview.toX, pv.warpPreview.toY);
      ctx.stroke();
      ctx.setLineDash([]);
    }

    // Ghost bumper cue at first wall bounce when BUMPER_WAKE is owned
    if (pv.ghostBumper) {
      const gb = pv.ghostBumper;
      ctx.save();
      ctx.fillStyle = 'rgba(217, 155, 38, 0.12)';
      ctx.strokeStyle = 'rgba(217, 155, 38, 0.58)';
      ctx.lineWidth = 1.6;
      ctx.setLineDash([3, 3]);
      ctx.beginPath();
      ctx.arc(gb.x, gb.y, gb.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = 'rgba(217, 155, 38, 0.55)';
      ctx.beginPath();
      ctx.arc(gb.x, gb.y, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Soft expanding ticks at bounce points when BANK_PULSE is owned
    if (pv.bankPulseMarks && pv.bankPulseMarks.length > 0) {
      const pulsePhase = (this.ambientTime * 1.8) % 1;
      for (const bm of pv.bankPulseMarks) {
        const tickR = 8 + bm.charge * 3.5 + pulsePhase * 5;
        ctx.save();
        ctx.strokeStyle = `rgba(217, 93, 57, ${(0.45 * (1 - pulsePhase * 0.5)).toFixed(2)})`;
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.arc(bm.x, bm.y, tickR, 0, Math.PI * 2);
        ctx.stroke();
        // Tiny charge ticks
        for (let k = 0; k < bm.charge; k++) {
          const a = (k * Math.PI * 2) / Math.max(1, bm.charge) - Math.PI / 2;
          ctx.beginPath();
          ctx.moveTo(bm.x + Math.cos(a) * (tickR - 2.5), bm.y + Math.sin(a) * (tickR - 2.5));
          ctx.lineTo(bm.x + Math.cos(a) * (tickR + 3.5), bm.y + Math.sin(a) * (tickR + 3.5));
          ctx.stroke();
        }
        ctx.restore();
      }
    }

    // Bounce markers (clear bank-shot visual confirmation!)
    const bounces = pv.bouncePoints && pv.bouncePoints.length > 0
      ? pv.bouncePoints
      : (pv.firstBounce ? [pv.firstBounce] : []);
    bounces.forEach((bp, idx) => {
      const isFirst = idx === 0;
      ctx.fillStyle = PALETTE.card;
      ctx.strokeStyle = bp.kind === 'bumper' ? PALETTE.terra : PALETTE.ink;
      ctx.lineWidth = isFirst ? 2 : 1.5;
      ctx.beginPath();
      ctx.arc(bp.x, bp.y, isFirst ? 4.4 : 3.2, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    });

    // Hit target highlight ring + outcome-tinted predicted knockback arrow
    if (pv.hitTarget) {
      const ht = pv.hitTarget;
      const outcome = pv.knockback?.outcome || 'open';
      const kbColor =
        outcome === 'void'
          ? PALETTE.sage
          : outcome === 'domino'
            ? PALETTE.ochre
            : PALETTE.terra;

      ctx.strokeStyle = kbColor;
      ctx.lineWidth = 2.4;
      if (ht.phaseThrough) ctx.setLineDash([4, 3]);
      ctx.beginPath();
      ctx.arc(ht.x, ht.y, ht.r + 5.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);

      if (pv.knockback) {
        const kb = pv.knockback;
        const ex = kb.x + kb.dx * kb.len;
        const ey = kb.y + kb.dy * kb.len;
        ctx.strokeStyle = kbColor;
        ctx.lineWidth = 2.6;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(kb.x + kb.dx * (ht.r + 2), kb.y + kb.dy * (ht.r + 2));
        ctx.lineTo(ex, ey);
        ctx.stroke();
        drawArrowHead(ctx, ex, ey, Math.atan2(kb.dy, kb.dx), 7, kbColor);
      }
    }

    ctx.restore();
  }

  _drawEffects(ctx) {
    // Draw non-badge VFX first so floating synergy badges stay super crisp on top
    for (const fx of this.effects) {
      if (fx.kind === 'badge') continue;
      const t = Math.min(1, fx.age / fx.maxAge);
      const ease = 1 - Math.pow(1 - t, 3);
      const alpha = 1 - t;
      ctx.save();
      ctx.globalAlpha = Math.max(0, alpha);

      if (fx.kind === 'ripple' || fx.kind === 'ring') {
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = fx.kind === 'ring' ? 3 * alpha + 0.8 : 2;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, fx.r * ease, 0, Math.PI * 2);
        ctx.stroke();
      } else if (fx.kind === 'burst') {
        ctx.fillStyle = fx.color;
        ctx.beginPath();
        ctx.arc(fx.x, fx.y, fx.r * (0.4 + 0.6 * ease), 0, Math.PI * 2);
        ctx.fill();
      } else if (fx.kind === 'spark') {
        const px = fx.x + fx.vx * ease * 0.42;
        const py = fx.y + fx.vy * ease * 0.42;
        ctx.fillStyle = fx.color;
        ctx.beginPath();
        ctx.arc(px, py, fx.size * (1 - t * 0.5), 0, Math.PI * 2);
        ctx.fill();
      } else if (fx.kind === 'line') {
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = fx.width || 2;
        if (fx.dashed) ctx.setLineDash([5, 4]);
        ctx.beginPath();
        ctx.moveTo(fx.x1, fx.y1);
        ctx.lineTo(fx.x2, fx.y2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (fx.kind === 'laser') {
        ctx.strokeStyle = fx.color;
        ctx.lineWidth = 5 * alpha + 1.4;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(fx.x1, fx.y1);
        ctx.lineTo(fx.x2, fx.y2);
        ctx.stroke();
        ctx.strokeStyle = PALETTE.card;
        ctx.lineWidth = 1.4 * alpha;
        ctx.stroke();
      }
      ctx.restore();
    }

    // Gentle floating synergy / combo pills on top layer
    for (const fx of this.effects) {
      if (fx.kind !== 'badge') continue;
      const t = Math.min(1, fx.age / fx.maxAge);
      const pop = t < 0.14 ? 0.78 + (t / 0.14) * 0.28 : 1.06 - Math.min(0.06, (t - 0.14) * 0.18);
      const floatY = fx.y - (1 - Math.pow(1 - t, 2.4)) * 26;
      const alpha = t < 0.62 ? 1 : Math.max(0, 1 - (t - 0.62) / 0.38);

      ctx.save();
      ctx.globalAlpha = alpha;
      ctx.translate(fx.x, floatY);
      ctx.scale(pop, pop);

      ctx.font = '700 9.5px "Space Grotesk", "DM Sans", sans-serif';
      const textW = ctx.measureText(fx.text).width;
      const pw = textW + 14;
      const ph = 18;

      ctx.fillStyle = 'rgba(253, 251, 247, 0.94)';
      ctx.strokeStyle = fx.color;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.roundRect(-pw / 2, -ph / 2, pw, ph, 9);
      ctx.fill();
      ctx.stroke();

      ctx.fillStyle = fx.color;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(fx.text, 0, 0.6);
      ctx.restore();
    }
  }
}
