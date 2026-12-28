export interface Rng {
  next(): number;
  range(min: number, max: number): number;
  int(min: number, max: number): number;
  pick<T>(items: readonly T[]): T;
  shuffle<T>(items: readonly T[]): T[];
  chance(prob: number): boolean;
}

export function createRng(seed: number): Rng {
  let a = (seed >>> 0) || 1;
  const next = () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  return {
    next,
    range: (min, max) => min + next() * (max - min),
    int: (min, max) => min + Math.floor(next() * (max - min + 1)),
    pick: (items) => items[Math.floor(next() * items.length)],
    shuffle: (items) => {
      const arr = items.slice();
      for (let i = arr.length - 1; i > 0; i--) {
        const j = Math.floor(next() * (i + 1));
        [arr[i], arr[j]] = [arr[j], arr[i]];
      }
      return arr;
    },
    chance: (prob) => next() < prob,
  };
}

export function clamp(v: number, min: number, max: number): number {
  return v < min ? min : v > max ? max : v;
}

export function lerp(a: number, b: number, t: number): number {
  return a + (b - a) * t;
}

export function dist(ax: number, ay: number, bx: number, by: number): number {
  return Math.hypot(bx - ax, by - ay);
}

export function easeOutCubic(t: number): number {
  const f = 1 - clamp(t, 0, 1);
  return 1 - f * f * f;
}

export function easeOutBack(t: number): number {
  const x = clamp(t, 0, 1);
  const c1 = 1.70158;
  const c3 = c1 + 1;
  return 1 + c3 * Math.pow(x - 1, 3) + c1 * Math.pow(x - 1, 2);
}

interface DotParticle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  r: number;
  color: string;
  life: number;
  maxLife: number;
  gravity: number;
  square?: boolean;
  rot?: number;
  vrot?: number;
}

interface RingParticle {
  x: number;
  y: number;
  startR: number;
  endR: number;
  color: string;
  lineWidth: number;
  life: number;
  maxLife: number;
}

interface LabelParticle {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  life: number;
  maxLife: number;
  size: number;
}

export class ParticleSystem {
  private dots: DotParticle[] = [];
  private rings: RingParticle[] = [];
  private labels: LabelParticle[] = [];

  clear(): void {
    this.dots.length = 0;
    this.rings.length = 0;
    this.labels.length = 0;
  }

  burst(x: number, y: number, color: string, count = 10, speed = 130, r = 3.5, maxLife = 0.45): void {
    for (let i = 0; i < count; i++) {
      const a = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.4;
      const spd = speed * (0.45 + Math.random() * 0.75);
      this.dots.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: r * (0.65 + Math.random() * 0.7),
        color,
        life: 0,
        maxLife: maxLife * (0.7 + Math.random() * 0.5),
        gravity: 0,
      });
    }
  }

  confetti(x: number, y: number, colors: string[], count = 20): void {
    for (let i = 0; i < count; i++) {
      const a = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.4;
      const spd = 90 + Math.random() * 190;
      this.dots.push({
        x,
        y,
        vx: Math.cos(a) * spd,
        vy: Math.sin(a) * spd,
        r: 3 + Math.random() * 3.5,
        color: colors[i % colors.length],
        life: 0,
        maxLife: 0.9 + Math.random() * 0.6,
        gravity: 240,
        square: true,
        rot: Math.random() * Math.PI,
        vrot: (Math.random() - 0.5) * 10,
      });
    }
  }

  ring(x: number, y: number, startR: number, endR: number, color: string, maxLife = 0.35, lineWidth = 3): void {
    this.rings.push({ x, y, startR, endR, color, lineWidth, life: 0, maxLife });
  }

  label(x: number, y: number, text: string, color = '#22252B', size = 14, maxLife = 0.65): void {
    this.labels.push({ x, y, vy: -42, text, color, life: 0, maxLife, size });
  }

  update(dt: number): void {
    for (let i = this.dots.length - 1; i >= 0; i--) {
      const p = this.dots[i];
      p.life += dt;
      if (p.life >= p.maxLife) {
        this.dots.splice(i, 1);
        continue;
      }
      p.vy += p.gravity * dt;
      const drag = p.gravity > 0 ? 0.985 : 0.92;
      p.vx *= Math.pow(drag, dt * 60);
      p.vy *= Math.pow(drag, dt * 60);
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.rot !== undefined && p.vrot !== undefined) {
        p.rot += p.vrot * dt;
      }
    }

    for (let i = this.rings.length - 1; i >= 0; i--) {
      const r = this.rings[i];
      r.life += dt;
      if (r.life >= r.maxLife) {
        this.rings.splice(i, 1);
      }
    }

    for (let i = this.labels.length - 1; i >= 0; i--) {
      const l = this.labels[i];
      l.life += dt;
      if (l.life >= l.maxLife) {
        this.labels.splice(i, 1);
        continue;
      }
      l.y += l.vy * dt;
      l.vy *= Math.pow(0.92, dt * 60);
    }
  }

  draw(ctx: CanvasRenderingContext2D): void {
    for (const r of this.rings) {
      const t = r.life / r.maxLife;
      const e = easeOutCubic(t);
      const rad = lerp(r.startR, r.endR, e);
      ctx.save();
      ctx.globalAlpha = 1 - t;
      ctx.strokeStyle = r.color;
      ctx.lineWidth = Math.max(0.8, r.lineWidth * (1 - t * 0.65));
      ctx.beginPath();
      ctx.arc(r.x, r.y, rad, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    for (const p of this.dots) {
      const t = p.life / p.maxLife;
      ctx.save();
      ctx.globalAlpha = 1 - t * t;
      ctx.fillStyle = p.color;
      if (p.square) {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.rot ?? 0);
        const s = p.r * (1 - t * 0.35);
        ctx.fillRect(-s / 2, -s / 2, s, s * 1.4);
      } else {
        ctx.beginPath();
        ctx.arc(p.x, p.y, Math.max(0.5, p.r * (1 - t * 0.7)), 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    for (const l of this.labels) {
      const t = l.life / l.maxLife;
      const pop = t < 0.2 ? easeOutBack(t / 0.2) : 1;
      ctx.save();
      ctx.globalAlpha = t > 0.65 ? (1 - t) / 0.35 : 1;
      ctx.translate(l.x, l.y);
      ctx.scale(pop, pop);
      ctx.font = `800 ${l.size}px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.lineWidth = 3.5;
      ctx.strokeStyle = '#FCFBF8';
      ctx.strokeText(l.text, 0, 0);
      ctx.fillStyle = l.color;
      ctx.fillText(l.text, 0, 0);
      ctx.restore();
    }
  }
}

export class ScreenShake {
  private power = 0;
  private ox = 0;
  private oy = 0;

  trigger(amount: number): void {
    this.power = Math.min(5, Math.max(this.power, amount));
  }

  update(dt: number): void {
    if (this.power <= 0.08) {
      this.power = 0;
      this.ox = 0;
      this.oy = 0;
      return;
    }
    this.ox = (Math.random() - 0.5) * 2 * this.power;
    this.oy = (Math.random() - 0.5) * 2 * this.power;
    this.power *= Math.pow(0.82, dt * 60);
  }

  get x(): number {
    return this.ox;
  }

  get y(): number {
    return this.oy;
  }
}

export class Hitstop {
  private remaining = 0;

  trigger(ms: number): void {
    this.remaining = Math.max(this.remaining, ms / 1000);
  }

  consume(dt: number): boolean {
    if (this.remaining > 0) {
      this.remaining = Math.max(0, this.remaining - dt);
      return true;
    }
    return false;
  }

  reset(): void {
    this.remaining = 0;
  }
}
