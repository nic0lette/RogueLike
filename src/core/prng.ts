// Deterministic Mulberry32 PRNG + FNV-1a string hashing with shareable 6-char seed codes.

const SEED_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

export interface PRNG {
  readonly seedCode: string;
  next(): number;
  int(min: number, max: number): number;
  float(min: number, max: number): number;
  range(min: number, max: number): number;
  chance(prob: number): boolean;
  pick<T>(items: readonly T[]): T;
  weightedPick<T>(items: readonly T[], weightFn: (item: T) => number): T;
  shuffle<T>(items: readonly T[]): T[];
  sample<T>(items: readonly T[], n: number): T[];
  getState(): number;
}

export function randomSeedCode(length = 6): string {
  let out = '';
  for (let i = 0; i < length; i++) {
    out += SEED_ALPHABET[Math.floor(Math.random() * SEED_ALPHABET.length)];
  }
  return out;
}

export function normalizeSeedCode(input?: string | number | null): string {
  if (input === null || input === undefined || String(input).trim() === '') {
    return randomSeedCode(6);
  }
  const cleaned = String(input)
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 12);
  return cleaned || randomSeedCode(6);
}

export function hashSeed(input: string | number): number {
  if (typeof input === 'number' && Number.isFinite(input)) {
    return (input >>> 0) || 0x9e3779b9;
  }
  const str = String(input ?? 'LAB001').trim().toUpperCase();
  let h = 2166136261 >>> 0;
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h || 0x9e3779b9;
}

export function fromState(initialState: number, seedCode = 'LAB001'): PRNG {
  let state = (initialState >>> 0) || 0x9e3779b9;

  function next(): number {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  function int(min: number, max: number): number {
    const lo = Math.ceil(Math.min(min, max));
    const hi = Math.floor(Math.max(min, max));
    if (lo === hi) return lo;
    return lo + Math.floor(next() * (hi - lo + 1));
  }

  function float(min: number, max: number): number {
    return min + next() * (max - min);
  }

  function chance(prob: number): boolean {
    return next() < prob;
  }

  function pick<T>(items: readonly T[]): T {
    if (items.length === 0) {
      throw new Error('PRNG.pick called on empty array');
    }
    return items[Math.floor(next() * items.length)];
  }

  function shuffle<T>(items: readonly T[]): T[] {
    const copy = items.slice();
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(next() * (i + 1));
      const tmp = copy[i];
      copy[i] = copy[j];
      copy[j] = tmp;
    }
    return copy;
  }

  function sample<T>(items: readonly T[], n: number): T[] {
    if (n <= 0 || items.length === 0) return [];
    return shuffle(items).slice(0, Math.min(n, items.length));
  }

  function weightedPick<T>(items: readonly T[], weightFn: (item: T) => number): T {
    if (items.length === 0) {
      throw new Error('PRNG.weightedPick called on empty array');
    }
    let total = 0;
    const weights = items.map((item) => {
      const w = Math.max(0, Number(weightFn(item)) || 0);
      total += w;
      return w;
    });
    if (total <= 0) return pick(items);
    let r = next() * total;
    for (let i = 0; i < items.length; i++) {
      r -= weights[i];
      if (r <= 0) return items[i];
    }
    return items[items.length - 1];
  }

  return {
    seedCode,
    next,
    int,
    float,
    range: float,
    chance,
    pick,
    weightedPick,
    shuffle,
    sample,
    getState: () => state >>> 0,
  };
}

export function createRNG(seed?: string | number | null): PRNG {
  const code = typeof seed === 'number' ? String(seed) : normalizeSeedCode(seed);
  return fromState(hashSeed(code), code);
}
