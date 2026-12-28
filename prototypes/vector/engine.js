// Pure headless deterministic physics & rules engine for VECTOR v2 ("Zen Toy-Box").
// Zero window/document dependencies — runs identically in Node and browser.

import { hashSeed } from '../../shared/prng.js';
import { UPGRADES, UPGRADE_MAP, getSynergyNote } from './upgrades.js';

export const ARENA = {
  width: 360,
  height: 540,
  strikerR: 13,
  pocketR: 26,
  minClearance: Math.ceil(2.6 * 13) + 2, // >= 2.6 * strikerRadius (36px)
  dt: 0.018,
  maxSubsteps: 295,
  maxSecondaryOrbs: 18,
  maxPortalWarps: 3,
  minSpeed: 28,
  maxSpeed: 645,
  minLaunchSpeed: 180,
  maxLaunchSpeed: 575,
  strikerDrag: 0.988,
  enemyDrag: 0.962,
  orbDrag: 0.985,
  bumperDrag: 0.978,
  wallRestitution: 0.97,
  bumperRestitution: 1.12,
  totalStages: 7,
  corners: [
    { id: 'TL', x: 0, y: 0, oppX: 360, oppY: 540, nx: 0.7071, ny: 0.7071, isCorner: true },
    { id: 'TR', x: 360, y: 0, oppX: 0, oppY: 540, nx: -0.7071, ny: 0.7071, isCorner: true },
    { id: 'BL', x: 0, y: 540, oppX: 360, oppY: 0, nx: 0.7071, ny: -0.7071, isCorner: true },
    { id: 'BR', x: 360, y: 540, oppX: 0, oppY: 0, nx: -0.7071, ny: -0.7071, isCorner: true },
  ],
};

export const ROOM_ARCHETYPES = [
  {
    id: 'pinball',
    title: 'Bumper Pinball',
    tag: 'ARENA',
    rule: '4–5 elastic round pegs for joyful chain-pings. +1 temp Guard.',
    reward: 'temp_guard',
  },
  {
    id: 'twin_pockets',
    title: 'Twin Pockets',
    tag: 'ARENA',
    rule: 'Wider corner & mid-wall void openings for easy knock-outs. Restore +1 Shield.',
    reward: 'heal_shield',
  },
  {
    id: 'alley',
    title: 'Bank Alley',
    tag: 'ARENA',
    rule: 'Twin center pillars framing fast bank-shot corridors. +1 Chime Peg.',
    reward: 'extra_chime',
  },
  {
    id: 'orbital',
    title: 'Orbital Ring',
    tag: 'ARENA',
    rule: 'Central resonant bumper cluster + ring of pass-through chimes. +1 temp Guard.',
    reward: 'temp_guard',
  },
  {
    id: 'chime_gallery',
    title: 'Chime Gallery',
    tag: 'ARENA',
    rule: 'Generous scatter of harmonic Chime Pegs & a Boost Lane. Restore +1 Shield.',
    reward: 'heal_shield',
  },
];

export const ROOM_ARCHETYPE_MAP = Object.fromEntries(ROOM_ARCHETYPES.map((r) => [r.id, r]));

// --- Deterministic PRNG backed directly by integer state.rngState (clone-safe) ---

function nextRand(state) {
  state.rngState = (state.rngState + 0x6d2b79f5) >>> 0;
  let t = Math.imul(state.rngState ^ (state.rngState >>> 15), 1 | state.rngState);
  t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function randFloat(state, min, max) {
  return min + nextRand(state) * (max - min);
}

function shuffleWith(state, arr) {
  const out = arr.slice();
  for (let i = out.length - 1; i > 0; i--) {
    const j = Math.floor(nextRand(state) * (i + 1));
    const tmp = out[i];
    out[i] = out[j];
    out[j] = tmp;
  }
  return out;
}

// --- Geometry helpers ---

function clamp(v, lo, hi) {
  return v < lo ? lo : v > hi ? hi : v;
}

function hypot(dx, dy) {
  return Math.hypot(dx, dy);
}

function normalize(dx, dy) {
  const d = Math.hypot(dx, dy);
  if (d < 1e-6) return { x: 0, y: -1, d: 0 };
  return { x: dx / d, y: dy / d, d };
}

function distToSegment(px, py, x1, y1, x2, y2) {
  const vx = x2 - x1;
  const vy = y2 - y1;
  const wx = px - x1;
  const wy = py - y1;
  const len2 = vx * vx + vy * vy;
  if (len2 < 1e-6) return Math.hypot(px - x1, py - y1);
  const t = clamp((wx * vx + wy * vy) / len2, 0, 1);
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy));
}

function pointInBoostLane(px, py, lane, pad = 6) {
  const dx = px - lane.x;
  const dy = py - lane.y;
  const localAlong = dx * lane.dirX + dy * lane.dirY;
  const perpX = -lane.dirY;
  const perpY = lane.dirX;
  const localAcross = dx * perpX + dy * perpY;
  return Math.abs(localAlong) <= lane.len * 0.5 + pad && Math.abs(localAcross) <= lane.w * 0.5 + pad;
}

function rayCircleIntersect(ox, oy, dx, dy, cx, cy, r, maxDist) {
  const fx = ox - cx;
  const fy = oy - cy;
  const b = 2 * (fx * dx + fy * dy);
  const c = fx * fx + fy * fy - r * r;
  let disc = b * b - 4 * c;
  if (disc < 0) return null;
  disc = Math.sqrt(disc);
  const t1 = (-b - disc) / 2;
  if (t1 >= 0.5 && t1 <= maxDist) return t1;
  const t2 = (-b + disc) / 2;
  if (t2 >= 0.5 && t2 <= maxDist) return t2;
  return null;
}

function hasMod(state, id) {
  return state.ownedMods.includes(id);
}

function makeId(state, prefix) {
  state.nextId = (state.nextId || 1) + 1;
  return `${prefix}${state.nextId}`;
}

export function cloneState(state) {
  return JSON.parse(JSON.stringify(state));
}

export function getArenaPockets(state) {
  if (state && Array.isArray(state.pockets) && state.pockets.length > 0) {
    return state.pockets;
  }
  return ARENA.corners.map((c) => ({ ...c, r: ARENA.pocketR }));
}

function buildPocketsForArchetype(archetypeId) {
  if (archetypeId === 'twin_pockets') {
    const cr = 30;
    return [
      { id: 'TL', x: 0, y: 0, oppX: 360, oppY: 540, nx: 0.7071, ny: 0.7071, r: cr, isCorner: true },
      { id: 'TR', x: 360, y: 0, oppX: 0, oppY: 540, nx: -0.7071, ny: 0.7071, r: cr, isCorner: true },
      { id: 'BL', x: 0, y: 540, oppX: 360, oppY: 0, nx: 0.7071, ny: -0.7071, r: cr, isCorner: true },
      { id: 'BR', x: 360, y: 540, oppX: 0, oppY: 0, nx: -0.7071, ny: -0.7071, r: cr, isCorner: true },
      { id: 'ML', x: 0, y: ARENA.height / 2, oppX: 360, oppY: ARENA.height / 2, nx: 1, ny: 0, r: 18, isCorner: false },
      { id: 'MR', x: 360, y: ARENA.height / 2, oppX: 0, oppY: ARENA.height / 2, nx: -1, ny: 0, r: 18, isCorner: false },
    ];
  }
  return ARENA.corners.map((c) => ({ ...c, r: ARENA.pocketR }));
}

function clearOfObstacles(x, y, r, obstacles, decoys = [], minGap = ARENA.minClearance, checkWalls = true, pockets = null) {
  if (checkWalls) {
    if (x - r < minGap || x + r > ARENA.width - minGap) return false;
    if (y - r < minGap || y + r > ARENA.height - minGap) return false;
  }
  const activePockets = pockets || ARENA.corners.map((c) => ({ ...c, r: ARENA.pocketR }));
  for (const p of activePockets) {
    if (hypot(x - p.x, y - p.y) < p.r + r + minGap * 0.75) {
      return false;
    }
  }
  for (const obs of obstacles) {
    if (hypot(x - obs.x, y - obs.y) < obs.r + r + minGap) return false;
  }
  for (const dec of decoys) {
    if (hypot(x - dec.x, y - dec.y) < dec.r + r + 12) return false;
  }
  return true;
}

function enemySpec(type, stage, isMini = false) {
  const encoreBonus = stage >= 8 ? Math.min(3, Math.floor((stage - 6) / 2)) : 0;
  switch (type) {
    case 'stepper':
      return {
        type: 'stepper',
        r: isMini ? 10 : 14,
        hp: isMini ? 1 : (stage >= 5 ? 3 : 2) + encoreBonus,
        maxHp: isMini ? 1 : (stage >= 5 ? 3 : 2) + encoreBonus,
        isMini,
      };
    case 'charger':
      return {
        type: 'charger',
        r: 15,
        hp: (stage >= 5 ? 4 : 3) + encoreBonus,
        maxHp: (stage >= 5 ? 4 : 3) + encoreBonus,
        isMini: false,
      };
    case 'sniper':
      return {
        type: 'sniper',
        r: 14,
        hp: (stage >= 6 ? 3 : 2) + encoreBonus,
        maxHp: (stage >= 6 ? 3 : 2) + encoreBonus,
        isMini: false,
      };
    case 'splitter':
      return {
        type: 'splitter',
        r: 15,
        hp: (stage >= 5 ? 4 : 3) + encoreBonus,
        maxHp: (stage >= 5 ? 4 : 3) + encoreBonus,
        isMini: false,
      };
    case 'boss':
      return {
        type: 'boss',
        r: 25,
        hp: 18 + (stage >= 8 ? (stage - 7) * 4 : 0),
        maxHp: 18 + (stage >= 8 ? (stage - 7) * 4 : 0),
        isMini: false,
      };
    default:
      return { type: 'stepper', r: 14, hp: 2, maxHp: 2, isMini: false };
  }
}

function createEnemy(state, type, x, y, hpOverride = null, isMini = false) {
  const spec = enemySpec(type, state.stage, isMini);
  const hp = hpOverride ?? spec.hp;
  return {
    id: makeId(state, 'e'),
    type: spec.type,
    x,
    y,
    vx: 0,
    vy: 0,
    r: spec.r,
    hp,
    maxHp: Math.max(hp, spec.maxHp),
    isMini: spec.isMini,
    stunned: false,
    tethered: false,
    linked: false,
    intent: null,
    joltTurn: -1,
    wallSlamCooldown: 0,
  };
}

// --- Raycast for snipers & boss laser telegraphs ---

export function castLaserRay(state, ox, oy, dirX, dirY, maxLen = 650, ignoreEnemyId = null) {
  let bestT = maxLen;
  let blocker = { kind: 'wall', id: null };

  if (dirX > 1e-6) {
    const t = (ARENA.width - ox) / dirX;
    if (t > 0 && t < bestT) {
      bestT = t;
      blocker = { kind: 'wall', id: 'R' };
    }
  } else if (dirX < -1e-6) {
    const t = (0 - ox) / dirX;
    if (t > 0 && t < bestT) {
      bestT = t;
      blocker = { kind: 'wall', id: 'L' };
    }
  }
  if (dirY > 1e-6) {
    const t = (ARENA.height - oy) / dirY;
    if (t > 0 && t < bestT) {
      bestT = t;
      blocker = { kind: 'wall', id: 'B' };
    }
  } else if (dirY < -1e-6) {
    const t = (0 - oy) / dirY;
    if (t > 0 && t < bestT) {
      bestT = t;
      blocker = { kind: 'wall', id: 'T' };
    }
  }

  for (const obs of state.obstacles) {
    const t = rayCircleIntersect(ox, oy, dirX, dirY, obs.x, obs.y, obs.r, bestT);
    if (t !== null && t < bestT) {
      bestT = t;
      blocker = { kind: obs.kind, id: obs.id };
    }
  }

  for (const dec of state.decoys) {
    const t = rayCircleIntersect(ox, oy, dirX, dirY, dec.x, dec.y, dec.r, bestT);
    if (t !== null && t < bestT) {
      bestT = t;
      blocker = { kind: 'decoy', id: dec.id };
    }
  }

  for (const e of state.enemies) {
    if (e.id === ignoreEnemyId || e.hp <= 0) continue;
    const t = rayCircleIntersect(ox, oy, dirX, dirY, e.x, e.y, e.r, bestT);
    if (t !== null && t < bestT) {
      bestT = t;
      blocker = { kind: 'enemy', id: e.id };
    }
  }

  return {
    endX: ox + dirX * bestT,
    endY: oy + dirY * bestT,
    dist: bestT,
    blocker,
  };
}

export function computeIntents(state) {
  const px = state.player.x;
  const py = state.player.y;
  const overtime = Math.max(0, (state.stageTurn || 0) - 11);
  for (const e of state.enemies) {
    if (e.hp <= 0) continue;
    if (e.stunned) {
      e.intent = {
        type: 'stunned',
        targetX: e.x,
        targetY: e.y,
        dirX: 0,
        dirY: 0,
        stunned: true,
      };
      continue;
    }

    const n = normalize(px - e.x, py - e.y);
    if (e.type === 'stepper') {
      const baseStep = e.isMini ? 58 : 74;
      const stepDist = baseStep + Math.min(130, overtime * 22);
      const d = Math.min(stepDist, Math.max(0, n.d - (e.r + state.player.r - 2)));
      e.intent = {
        type: 'step',
        targetX: clamp(e.x + n.x * d, e.r + 6, ARENA.width - e.r - 6),
        targetY: clamp(e.y + n.y * d, e.r + 6, ARENA.height - e.r - 6),
        dirX: n.x,
        dirY: n.y,
        stunned: false,
      };
    } else if (e.type === 'splitter') {
      const stepDist = 62 + Math.min(120, overtime * 20);
      const d = Math.min(stepDist, Math.max(0, n.d - (e.r + state.player.r - 2)));
      e.intent = {
        type: 'step',
        targetX: clamp(e.x + n.x * d, e.r + 6, ARENA.width - e.r - 6),
        targetY: clamp(e.y + n.y * d, e.r + 6, ARENA.height - e.r - 6),
        dirX: n.x,
        dirY: n.y,
        stunned: false,
      };
    } else if (e.type === 'charger') {
      const dashLen = 175 + Math.min(140, overtime * 24);
      const ray = castLaserRay(state, e.x, e.y, n.x, n.y, dashLen, e.id);
      const stopD = Math.max(0, ray.dist - e.r);
      e.intent = {
        type: 'charge',
        targetX: clamp(e.x + n.x * stopD, e.r + 4, ARENA.width - e.r - 4),
        targetY: clamp(e.y + n.y * stopD, e.r + 4, ARENA.height - e.r - 4),
        dirX: n.x,
        dirY: n.y,
        dashLen,
        stunned: false,
      };
    } else if (e.type === 'sniper') {
      const ray = castLaserRay(state, e.x, e.y, n.x, n.y, 640, e.id);
      e.intent = {
        type: 'laser',
        targetX: ray.endX,
        targetY: ray.endY,
        dirX: n.x,
        dirY: n.y,
        stunned: false,
      };
    } else if (e.type === 'boss') {
      const pattern = state.bossPhaseTick % 3;
      if (pattern === 0) {
        const spokeCount = overtime > 0 ? 8 : 6;
        const baseAngle = state.bossPhaseTick % 2 === 0 ? 0 : Math.PI / spokeCount;
        const rays = [];
        for (let k = 0; k < spokeCount; k++) {
          const a = baseAngle + (k * Math.PI * 2) / spokeCount;
          const dx = Math.cos(a);
          const dy = Math.sin(a);
          const ray = castLaserRay(state, e.x, e.y, dx, dy, 540, e.id);
          rays.push({ dirX: dx, dirY: dy, endX: ray.endX, endY: ray.endY });
        }
        e.intent = {
          type: 'radial',
          targetX: e.x,
          targetY: e.y,
          dirX: n.x,
          dirY: n.y,
          rays,
          stunned: false,
        };
      } else if (pattern === 1) {
        const dashLen = 210 + Math.min(120, overtime * 20);
        const ray = castLaserRay(state, e.x, e.y, n.x, n.y, dashLen, e.id);
        const stopD = Math.max(0, ray.dist - e.r);
        e.intent = {
          type: 'boss_charge',
          targetX: clamp(e.x + n.x * stopD, e.r + 4, ARENA.width - e.r - 4),
          targetY: clamp(e.y + n.y * stopD, e.r + 4, ARENA.height - e.r - 4),
          dirX: n.x,
          dirY: n.y,
          dashLen,
          stunned: false,
        };
      } else {
        const ray = castLaserRay(state, e.x, e.y, n.x, n.y, 640, e.id);
        e.intent = {
          type: 'laser',
          targetX: ray.endX,
          targetY: ray.endY,
          dirX: n.x,
          dirY: n.y,
          summon: state.enemies.filter((x) => x.hp > 0 && x.type !== 'boss').length < 2,
          stunned: false,
        };
      }
    }
  }
}

// --- Stage generation with 5 distinct arena archetypes & toys ---

function makeObstacle(state, kind, x, y, r, temp = false, ttl = 99) {
  return {
    id: makeId(state, kind === 'pillar' ? 'p' : 'b'),
    kind,
    x: Math.round(x),
    y: Math.round(y),
    r,
    temp,
    ttl,
    vx: 0,
    vy: 0,
    drifting: false,
  };
}

function makeChime(state, x, y, noteIdx = 0) {
  return {
    id: makeId(state, 'ch'),
    x: Math.round(x),
    y: Math.round(y),
    r: 13,
    noteIdx: noteIdx % 8,
    pinged: false,
  };
}

function makeBoostLane(state, x, y, angle, len = 88, w = 26) {
  return {
    id: makeId(state, 'bl'),
    x: Math.round(x),
    y: Math.round(y),
    len,
    w,
    angle,
    dirX: Math.cos(angle),
    dirY: Math.sin(angle),
  };
}

function makePedestal(state, x, y) {
  return {
    id: makeId(state, 'pd'),
    x: Math.round(x),
    y: Math.round(y),
    r: 13,
    collected: false,
  };
}

function tryPlaceObstacle(state, obstacles, pockets, kind, r, yMin, yMax, minGap = ARENA.minClearance) {
  const spawnX = ARENA.width / 2;
  const spawnY = ARENA.height - 82;
  for (let attempt = 0; attempt < 90; attempt++) {
    const x = randFloat(state, 52, ARENA.width - 52);
    const y = randFloat(state, yMin, yMax);
    if (hypot(x - spawnX, y - spawnY) < r + ARENA.strikerR + 48) continue;
    if (!clearOfObstacles(x, y, r, obstacles, [], minGap, true, pockets)) continue;
    obstacles.push(makeObstacle(state, kind, x, y, r));
    return true;
  }
  return false;
}

function placeRandomChimes(state, chimes, obstacles, pockets, count, yMin = 105, yMax = 400) {
  const spawnX = ARENA.width / 2;
  const spawnY = ARENA.height - 82;
  let placed = 0;
  for (let i = 0; i < count; i++) {
    for (let attempt = 0; attempt < 60; attempt++) {
      const x = randFloat(state, 50, ARENA.width - 50);
      const y = randFloat(state, yMin, yMax);
      if (hypot(x - spawnX, y - spawnY) < 44) continue;
      if (pockets.some((p) => hypot(x - p.x, y - p.y) < p.r + 30)) continue;
      if (obstacles.some((o) => hypot(x - o.x, y - o.y) < o.r + 24)) continue;
      if (chimes.some((c) => hypot(x - c.x, y - c.y) < 44)) continue;
      chimes.push(makeChime(state, x, y, chimes.length));
      placed++;
      break;
    }
  }
  return placed;
}

function buildArchetypeLayout(state, archetypeId, pockets) {
  const obstacles = [];
  const chimes = [];
  const boostLanes = [];
  const pedestals = [];

  if (archetypeId === 'pinball') {
    // 4–5 elastic round pegs for joyful chain-pings
    const presets = [
      { x: 108, y: 175 },
      { x: 252, y: 175 },
      { x: 180, y: 270 },
      { x: 108, y: 365 },
      { x: 252, y: 365 },
    ];
    const pegCount = nextRand(state) > 0.4 ? 5 : 4;
    for (let i = 0; i < pegCount; i++) {
      const p = presets[i];
      obstacles.push(makeObstacle(state, 'bumper', p.x + randFloat(state, -10, 10), p.y + randFloat(state, -10, 10), 15));
    }
    chimes.push(makeChime(state, 180, 130, 0));
    chimes.push(makeChime(state, 180, 405, 2));
    if (nextRand(state) > 0.45) {
      boostLanes.push(makeBoostLane(state, 62, 270, -Math.PI / 2, 92, 24));
    }
  } else if (archetypeId === 'twin_pockets') {
    // Wider corner & mid-wall void openings + clean bank bumpers
    obstacles.push(makeObstacle(state, 'bumper', 122, 220, 15));
    obstacles.push(makeObstacle(state, 'bumper', 238, 220, 15));
    obstacles.push(makeObstacle(state, 'pillar', 180, 322, 17));
    chimes.push(makeChime(state, 74, 155, 0));
    chimes.push(makeChime(state, 286, 155, 2));
    boostLanes.push(makeBoostLane(state, 180, 220, nextRand(state) > 0.5 ? 0 : Math.PI, 86, 24));
  } else if (archetypeId === 'alley') {
    // Twin center pillars framing fast bank-shot corridors
    obstacles.push(makeObstacle(state, 'pillar', 112, 232, 20));
    obstacles.push(makeObstacle(state, 'pillar', 248, 232, 20));
    obstacles.push(makeObstacle(state, 'pillar', 112, 328, 18));
    obstacles.push(makeObstacle(state, 'pillar', 248, 328, 18));
    obstacles.push(makeObstacle(state, 'bumper', 180, 156, 15));
    boostLanes.push(makeBoostLane(state, 180, 280, -Math.PI / 2, 108, 28));
    chimes.push(makeChime(state, 56, 280, 1));
    chimes.push(makeChime(state, 304, 280, 3));
  } else if (archetypeId === 'orbital') {
    // Central resonant bumper cluster + ring of pass-through chimes
    const cx = ARENA.width / 2;
    const cy = 262;
    obstacles.push(makeObstacle(state, 'bumper', cx, cy, 18));
    obstacles.push(makeObstacle(state, 'bumper', cx - 72, cy - 18, 14));
    obstacles.push(makeObstacle(state, 'bumper', cx + 72, cy - 18, 14));
    const ringCount = 6;
    const ringR = 86;
    for (let i = 0; i < ringCount; i++) {
      const a = (i * Math.PI * 2) / ringCount - Math.PI / 2;
      const x = clamp(cx + Math.cos(a) * ringR, 42, ARENA.width - 42);
      const y = clamp(cy + Math.sin(a) * ringR, 76, ARENA.height - 130);
      if (obstacles.every((o) => hypot(x - o.x, y - o.y) >= o.r + 18)) {
        chimes.push(makeChime(state, x, y, i));
      }
    }
  } else if (archetypeId === 'chime_gallery') {
    // Generous scatter of harmonic Chime Pegs & a Boost Lane
    obstacles.push(makeObstacle(state, 'bumper', 92, 198, 15));
    obstacles.push(makeObstacle(state, 'bumper', 268, 198, 15));
    boostLanes.push(makeBoostLane(state, 180, 315, -Math.PI / 2, 114, 28));
    const galleryPts = [
      { x: 180, y: 120 },
      { x: 96, y: 280 },
      { x: 264, y: 280 },
      { x: 132, y: 205 },
      { x: 228, y: 205 },
      { x: 92, y: 372 },
      { x: 268, y: 372 },
    ];
    galleryPts.forEach((pt, i) => {
      chimes.push(makeChime(state, pt.x + randFloat(state, -8, 8), pt.y + randFloat(state, -8, 8), i));
    });
  } else {
    // Stage 1 inviting open tabletop with 2 elastic bumpers + gentle chimes + a starter slip pad
    obstacles.push(makeObstacle(state, 'bumper', 106, 285, 16));
    obstacles.push(makeObstacle(state, 'bumper', 254, 285, 16));
    chimes.push(makeChime(state, 180, 232, 0));
    chimes.push(makeChime(state, 180, 355, 2));
    boostLanes.push(makeBoostLane(state, 180, 294, -Math.PI / 2, 82, 26));
  }

  // Room reward bonus chime if player picked Bank Alley
  if (state.bonusChime) {
    state.bonusChime = false;
    placeRandomChimes(state, chimes, obstacles, pockets, 1, 130, 360);
  }

  // Optional Bonus Toy Pedestal (never required to clear stage!) behind a fun bank shot
  if (state.stage >= 2 && nextRand(state) < 0.45) {
    const spots = [
      { x: 52, y: 98 },
      { x: 308, y: 98 },
      { x: 46, y: 210 },
      { x: 314, y: 210 },
      { x: 180, y: 74 },
    ];
    const shuffledSpots = shuffleWith(state, spots);
    for (const sp of shuffledSpots) {
      const clearObs = obstacles.every((o) => hypot(sp.x - o.x, sp.y - o.y) >= o.r + 22);
      const clearPkt = pockets.every((p) => hypot(sp.x - p.x, sp.y - p.y) >= p.r + 28);
      if (clearObs && clearPkt) {
        pedestals.push(makePedestal(state, sp.x, sp.y));
        break;
      }
    }
  }

  return { obstacles, chimes, boostLanes, pedestals };
}

function buildEnemyList(stage, state) {
  if (stage === 1) {
    return [
      { type: 'stepper', hp: 2 },
      { type: 'stepper', hp: 2 },
      { type: 'stepper', hp: 1 },
    ];
  }
  if (stage === 2) {
    return [
      { type: 'stepper', hp: 2 },
      { type: 'stepper', hp: 2 },
      { type: 'charger', hp: 2 },
      { type: 'sniper', hp: 2 },
    ];
  }
  if (stage === 3) {
    return [
      { type: 'stepper', hp: 2 },
      { type: 'splitter', hp: 3 },
      { type: 'sniper', hp: 2 },
      { type: 'charger', hp: 3 },
    ];
  }
  if (stage === 4) {
    return [
      { type: 'charger', hp: 4 },
      { type: 'charger', hp: 3 },
      { type: 'splitter', hp: 4 },
      { type: 'sniper', hp: 3 },
      { type: 'sniper', hp: 2 },
    ];
  }
  if (stage === 5) {
    return [
      { type: 'sniper', hp: 3 },
      { type: 'sniper', hp: 3 },
      { type: 'charger', hp: 4 },
      { type: 'splitter', hp: 4 },
      { type: 'stepper', hp: 3 },
    ];
  }
  if (stage === 6) {
    return [
      { type: 'splitter', hp: 4 },
      { type: 'charger', hp: 4 },
      { type: 'charger', hp: 4 },
      { type: 'sniper', hp: 3 },
      { type: 'sniper', hp: 3 },
    ];
  }
  // Encore (Stage 8+) rotating escalating toy-box mixes!
  const pool = ['stepper', 'charger', 'sniper', 'splitter'];
  const count = Math.min(7, 5 + Math.floor((stage - 7) / 2));
  const list = [];
  for (let i = 0; i < count; i++) {
    const t = pool[Math.floor(nextRand(state) * pool.length)];
    list.push({ type: t, hp: enemySpec(t, stage).hp });
  }
  return list;
}

function setupStage(state) {
  state.player.x = ARENA.width / 2;
  state.player.y = ARENA.height - 82;
  state.player.vx = 0;
  state.player.vy = 0;
  state.decoys = [];
  state.gravityWells = [];
  state.staticTrail = [];
  state.stageTurn = 0;
  state.stageCushionProcs = 0;
  state.bossPhaseTick = 0;

  if (state.cozyMode) {
    state.shields = state.maxShields;
  }

  const stage = state.stage;
  const archetypeId = stage === 1 ? 'classic' : (state.roomArchetype || 'pinball');
  state.roomArchetype = archetypeId;
  state.pockets = buildPocketsForArchetype(archetypeId);

  // Stage 7 Boss Arena (also blends flavor of chosen route archetype!)
  if (stage === 7 || (stage > 7 && stage % 5 === 2)) {
    state.obstacles = [
      makeObstacle(state, 'pillar', 96, 270, 19),
      makeObstacle(state, 'pillar', 264, 270, 19),
      makeObstacle(state, 'bumper', 88, 122, 15),
      makeObstacle(state, 'bumper', 272, 122, 15),
    ];
    state.chimes = [
      makeChime(state, 180, 270, 0),
      makeChime(state, 180, 360, 2),
    ];
    state.boostLanes = [];
    state.pedestals = [];

    if (archetypeId === 'pinball') {
      state.obstacles.push(makeObstacle(state, 'bumper', 180, 326, 14));
    } else if (archetypeId === 'orbital') {
      state.chimes.push(makeChime(state, 122, 210, 1), makeChime(state, 238, 210, 3), makeChime(state, 122, 330, 4), makeChime(state, 238, 330, 5));
    } else if (archetypeId === 'chime_gallery') {
      state.chimes.push(makeChime(state, 70, 330, 1), makeChime(state, 290, 330, 3));
      state.boostLanes.push(makeBoostLane(state, 180, 385, -Math.PI / 2, 88, 26));
    } else if (archetypeId === 'alley') {
      state.boostLanes.push(makeBoostLane(state, 180, 286, -Math.PI / 2, 100, 26));
    }
    if (state.bonusChime) {
      state.bonusChime = false;
      placeRandomChimes(state, state.chimes, state.obstacles, state.pockets, 1, 130, 380);
    }

    state.enemies = [
      createEnemy(state, 'boss', ARENA.width / 2, 138, enemySpec('boss', stage).hp),
      createEnemy(state, 'sniper', 76, 195, enemySpec('sniper', stage).hp),
      createEnemy(state, 'charger', 284, 195, enemySpec('charger', stage).hp),
    ];
    computeIntents(state);
    return;
  }

  const layout = buildArchetypeLayout(state, archetypeId, state.pockets);
  state.obstacles = layout.obstacles;
  state.chimes = layout.chimes;
  state.boostLanes = layout.boostLanes;
  state.pedestals = layout.pedestals;
  state.enemies = [];

  const enemyList = buildEnemyList(stage, state);
  for (const spec of enemyList) {
    const r = enemySpec(spec.type, stage).r;
    let placed = false;
    const yMax = spec.type === 'sniper' ? 210 : 296;
    for (let attempt = 0; attempt < 95; attempt++) {
      const x = randFloat(state, 46, ARENA.width - 46);
      const y = randFloat(state, 66, yMax);
      let ok = clearOfObstacles(x, y, r, state.obstacles, [], 15, false, state.pockets);
      if (ok && (x - r < 24 || x + r > ARENA.width - 24 || y - r < 24)) ok = false;
      if (ok) {
        for (const other of state.enemies) {
          if (hypot(x - other.x, y - other.y) < r + other.r + 18) {
            ok = false;
            break;
          }
        }
      }
      if (ok && hypot(x - state.player.x, y - state.player.y) < 130) ok = false;
      if (ok) {
        state.enemies.push(createEnemy(state, spec.type, Math.round(x), Math.round(y), spec.hp));
        placed = true;
        break;
      }
    }
    if (!placed) {
      const idx = state.enemies.length;
      const fx = clamp(76 + ((idx * 68) % 210), 48, ARENA.width - 48);
      const fy = clamp(82 + Math.floor(idx / 4) * 58, 62, 236);
      state.enemies.push(createEnemy(state, spec.type, fx, fy, spec.hp));
    }
  }

  computeIntents(state);
}

// --- Public API: Run lifecycle ---

export function createRun(seed = 'VEC001', opts = {}) {
  const seedStr = String(seed || 'VEC001').trim().toUpperCase();
  const state = {
    seed: seedStr,
    rngState: hashSeed(seedStr),
    nextId: 1,
    stage: 1,
    totalStages: ARENA.totalStages,
    encore: false,
    cozyMode: Boolean(opts.cozyMode),
    roomArchetype: 'classic',
    bonusChime: false,
    phase: 'aim', // 'aim' | 'draft' | 'route' | 'victory' | 'game_over'
    turn: 0,
    stageTurn: 0,
    stageCushionProcs: 0,
    shields: 4,
    maxShields: 4,
    tempShields: 0,
    ownedMods: [],
    draftOptions: [],
    routeOptions: [],
    player: {
      x: ARENA.width / 2,
      y: ARENA.height - 82,
      vx: 0,
      vy: 0,
      r: ARENA.strikerR,
    },
    pockets: buildPocketsForArchetype('classic'),
    obstacles: [],
    chimes: [],
    boostLanes: [],
    pedestals: [],
    enemies: [],
    decoys: [],
    gravityWells: [],
    staticTrail: [],
    bossPhaseTick: 0,
    stats: {
      kills: 0,
      voidFalls: 0,
      wallBounces: 0,
      dominoHits: 0,
      modTriggers: 0,
      chimePings: 0,
      pedestalsCollected: 0,
      bestChain: 0,
      damageTaken: 0,
    },
  };
  setupStage(state);
  return state;
}

export function setCozyMode(state, enabled) {
  state.cozyMode = Boolean(enabled);
  if (state.cozyMode && state.phase !== 'game_over') {
    state.shields = Math.max(state.shields, state.maxShields);
  }
  return state;
}

export function getDraftOptions(state) {
  if (state.phase === 'draft' && state.draftOptions.length > 0) {
    return state.draftOptions.map((id) => {
      const mod = UPGRADE_MAP[id];
      return {
        ...mod,
        synergyNote: getSynergyNote(mod, state.ownedMods),
      };
    });
  }
  return [];
}

export function getRouteOptions(state) {
  if (state.phase === 'route' && state.routeOptions.length > 0) {
    return state.routeOptions
      .map((id) => ROOM_ARCHETYPE_MAP[id])
      .filter(Boolean)
      .map((r) => ({ ...r }));
  }
  return [];
}

function rollDraftOptions(state) {
  const pool = UPGRADES.filter((u) => !state.ownedMods.includes(u.id));
  if (pool.length <= 3) return pool.map((u) => u.id);

  const shuffled = shuffleWith(state, pool);
  const picked = [];
  if (state.ownedMods.length > 0) {
    const synCandidate = shuffled.find((u) => getSynergyNote(u, state.ownedMods));
    if (synCandidate) picked.push(synCandidate.id);
  }
  for (const u of shuffled) {
    if (picked.length >= 3) break;
    if (!picked.includes(u.id)) picked.push(u.id);
  }
  return picked;
}

function rollRouteOptions(state) {
  const available = ROOM_ARCHETYPES.filter((r) => r.id !== state.roomArchetype);
  const pool = available.length >= 2 ? available : ROOM_ARCHETYPES;
  return shuffleWith(state, pool).slice(0, 2).map((r) => r.id);
}

function enterDraftOrRoute(state, eventsPush) {
  const rolled = rollDraftOptions(state);
  if (rolled.length > 0) {
    state.phase = 'draft';
    state.draftOptions = rolled;
    eventsPush({ type: 'draft_ready', options: rolled.slice() });
  } else {
    // All 24 mods owned in deep Encore! Skip directly to next room choice
    state.phase = 'route';
    state.routeOptions = rollRouteOptions(state);
    eventsPush({ type: 'route_ready', options: state.routeOptions.slice() });
  }
}

export function pickUpgrade(state, modId) {
  if (state.phase !== 'draft') return { state, events: [] };
  const valid = UPGRADE_MAP[modId] && !state.ownedMods.includes(modId);
  const chosenId = valid ? modId : state.draftOptions[0];
  if (chosenId && !state.ownedMods.includes(chosenId)) {
    state.ownedMods.push(chosenId);
  }
  state.draftOptions = [];
  state.routeOptions = rollRouteOptions(state);
  state.phase = 'route';
  return {
    state,
    events: [
      { type: 'mod_picked', modId: chosenId, stage: state.stage },
      { type: 'route_ready', options: state.routeOptions.slice() },
    ],
  };
}

export function pickRoute(state, routeId) {
  if (state.phase !== 'route') return { state, events: [] };
  const chosenId = ROOM_ARCHETYPE_MAP[routeId] ? routeId : (state.routeOptions[0] || 'pinball');
  const chosen = ROOM_ARCHETYPE_MAP[chosenId] || ROOM_ARCHETYPES[0];

  state.roomArchetype = chosen.id;
  state.routeOptions = [];

  if (chosen.reward === 'temp_guard') {
    state.tempShields = Math.min(2, state.tempShields + 1);
  } else if (chosen.reward === 'heal_shield') {
    state.shields = Math.min(state.maxShields, state.shields + 1);
  } else if (chosen.reward === 'extra_chime') {
    state.bonusChime = true;
  }

  state.stage += 1;
  state.phase = 'aim';
  setupStage(state);
  return {
    state,
    events: [{ type: 'route_picked', routeId: chosen.id, stage: state.stage, reward: chosen.reward }],
  };
}

export function enterEncore(state) {
  if (state.phase !== 'victory') return { state, events: [] };
  state.encore = true;
  const events = [];
  enterDraftOrRoute(state, (ev) => events.push(ev));
  return { state, events };
}

export function getRunSummary(state) {
  return {
    won: state.phase === 'victory',
    encore: Boolean(state.encore),
    cozyMode: Boolean(state.cozyMode),
    roomArchetype: state.roomArchetype,
    seed: state.seed,
    stage: state.stage,
    totalStages: state.totalStages,
    turns: state.turn,
    bestChain: state.stats.bestChain,
    extraLabel: 'MOD TRIGGERS',
    extraValue: state.stats.modTriggers,
    kills: state.stats.kills,
    voidFalls: state.stats.voidFalls,
    dominoHits: state.stats.dominoHits,
    modTriggers: state.stats.modTriggers,
    chimePings: state.stats.chimePings,
    pedestalsCollected: state.stats.pedestalsCollected,
    ownedMods: state.ownedMods.slice(),
    mods: state.ownedMods.map((id) => UPGRADE_MAP[id]).filter(Boolean),
  };
}

// --- Trajectory Preview (pure, non-mutating) ---

function predictKnockbackOutcome(state, enemy, dx, dy, dist) {
  const pockets = getArenaPockets(state);
  const stepCount = 12;
  const maxD = dist * 1.45;
  for (let i = 1; i <= stepCount; i++) {
    const t = (i / stepCount) * maxD;
    const px = enemy.x + dx * t;
    const py = enemy.y + dy * t;
    for (const p of pockets) {
      if (hypot(px - p.x, py - p.y) < p.r + 10) {
        return { outcome: 'void', endX: p.x, endY: p.y };
      }
    }
    for (const other of state.enemies) {
      if (other.id === enemy.id || other.hp <= 0) continue;
      if (hypot(px - other.x, py - other.y) < enemy.r + other.r + 3) {
        return { outcome: 'domino', endX: px, endY: py };
      }
    }
    for (const obs of state.obstacles) {
      if (obs.kind === 'bumper' && hypot(px - obs.x, py - obs.y) < enemy.r + obs.r + 2) {
        return { outcome: 'bumper', endX: px, endY: py };
      }
    }
    if (px - enemy.r <= 2 || px + enemy.r >= ARENA.width - 2 || py - enemy.r <= 2 || py + enemy.r >= ARENA.height - 2) {
      return { outcome: 'wall', endX: clamp(px, enemy.r, ARENA.width - enemy.r), endY: clamp(py, enemy.r, ARENA.height - enemy.r) };
    }
  }
  return { outcome: 'open', endX: enemy.x + dx * dist, endY: enemy.y + dy * dist };
}

function traceMirrorPreview(state, angle, startSpeed) {
  const mirrorAngle = Math.atan2(Math.sin(angle), -Math.cos(angle));
  let x = state.player.x;
  let y = state.player.y;
  let vx = Math.cos(mirrorAngle) * startSpeed;
  let vy = Math.sin(mirrorAngle) * startSpeed;
  const r = ARENA.strikerR - 1;
  const pts = [{ x, y }];
  let bounces = 0;
  for (let i = 0; i < 95; i++) {
    x += vx * ARENA.dt;
    y += vy * ARENA.dt;
    let bounced = false;
    if (x - r < 0) { x = r; vx = Math.abs(vx) * ARENA.wallRestitution; bounced = true; }
    else if (x + r > ARENA.width) { x = ARENA.width - r; vx = -Math.abs(vx) * ARENA.wallRestitution; bounced = true; }
    if (y - r < 0) { y = r; vy = Math.abs(vy) * ARENA.wallRestitution; bounced = true; }
    else if (y + r > ARENA.height) { y = ARENA.height - r; vy = -Math.abs(vy) * ARENA.wallRestitution; bounced = true; }
    if (bounced) {
      bounces++;
      pts.push({ x, y });
      if (bounces >= 2) break;
    }
    if (i % 5 === 0) pts.push({ x, y });
    vx *= ARENA.orbDrag;
    vy *= ARENA.orbDrag;
    if (Math.hypot(vx, vy) < ARENA.minSpeed) break;
  }
  pts.push({ x, y });
  return pts;
}

export function previewShot(state, angle, power = 0.7) {
  const clampedP = clamp(power, 0.15, 1.0);
  const dirX = Math.cos(angle);
  const dirY = Math.sin(angle);
  const startSpeed = ARENA.minLaunchSpeed + clampedP * (ARENA.maxLaunchSpeed - ARENA.minLaunchSpeed);
  const maxTravel = Math.max(360, ((startSpeed * ARENA.dt) / (1 - ARENA.strikerDrag)) * 0.92);

  let x = state.player.x;
  let y = state.player.y;
  let vx = dirX * startSpeed;
  let vy = dirY * startSpeed;
  const r = state.player.r;
  const pockets = getArenaPockets(state);
  const boostLanes = state.boostLanes || [];

  const hasWarp = hasMod(state, 'POCKET_WARP');
  const hasPhase = hasMod(state, 'PHASE_BANK');
  const hasMag = hasMod(state, 'MAGNETIC_REST');
  const hasRep = hasMod(state, 'REPULSOR_HALO');
  const hasBumperWake = hasMod(state, 'BUMPER_WAKE');
  const hasBankPulse = hasMod(state, 'BANK_PULSE');
  const staticTrail = hasMod(state, 'STATIC_TRAIL');
  const mirrorPoints = hasMod(state, 'GHOST_TWIN') ? traceMirrorPreview(state, angle, startSpeed) : null;

  const points = [{ x, y }];
  const bouncePoints = [];
  const bankPulseMarks = [];
  let firstBounce = null;
  let firstWallBounce = null;
  let hitTarget = null;
  let knockback = null;
  let warpPreview = null;
  let bounces = 0;
  let pulseCharge = 0;
  let warps = 0;
  let traveled = 0;

  for (let i = 0; i < 195 && traveled < maxTravel; i++) {
    // Softly mirror boost lane acceleration for crisp preview feel
    for (const lane of boostLanes) {
      if (pointInBoostLane(x, y, lane, 4)) {
        vx += lane.dirX * 14;
        vy += lane.dirY * 14;
        const spd = Math.hypot(vx, vy);
        if (spd > ARENA.maxSpeed) {
          vx = (vx / spd) * ARENA.maxSpeed;
          vy = (vy / spd) * ARENA.maxSpeed;
        }
      }
    }

    const stepVx = vx * ARENA.dt;
    const stepVy = vy * ARENA.dt;
    x += stepVx;
    y += stepVy;
    traveled += Math.hypot(stepVx, stepVy);

    // Pockets (corner & mid-wall)
    let pocketHit = false;
    for (const p of pockets) {
      const d = hypot(x - p.x, y - p.y);
      if (d < p.r + r * 0.72) {
        if (hasWarp && warps < 1) {
          const opp = pockets.find((k) => k.x === p.oppX && k.y === p.oppY) || pockets[0];
          const fromX = x;
          const fromY = y;
          x = opp.x + opp.nx * (opp.r + r + 14);
          y = opp.y + opp.ny * (opp.r + r + 14);
          points.push({ x: fromX, y: fromY, warpBreak: true });
          points.push({ x, y, warpResume: true });
          warpPreview = { fromX, fromY, toX: x, toY: y };
          vx *= 1.24;
          vy *= 1.24;
          warps++;
          if (hasBankPulse && pulseCharge < 3) {
            pulseCharge++;
            bankPulseMarks.push({ x, y, charge: pulseCharge });
          }
          pocketHit = true;
          break;
        } else {
          const dot = vx * p.nx + vy * p.ny;
          if (dot < 0) {
            vx = (vx - 2 * dot * p.nx) * ARENA.wallRestitution;
            vy = (vy - 2 * dot * p.ny) * ARENA.wallRestitution;
          }
          x = p.x + p.nx * (p.r + r + 2);
          y = p.y + p.ny * (p.r + r + 2);
          if (!firstBounce) firstBounce = { x, y };
          if (!firstWallBounce) firstWallBounce = { x, y };
          bouncePoints.push({ x, y, kind: 'wall' });
          if (hasBankPulse && pulseCharge < 3) {
            pulseCharge++;
            bankPulseMarks.push({ x, y, charge: pulseCharge });
          }
          bounces++;
          points.push({ x, y });
          pocketHit = true;
          break;
        }
      }
    }

    // Outer walls
    if (!pocketHit) {
      let bounced = false;
      if (x - r < 0) {
        x = r;
        vx = Math.abs(vx) * ARENA.wallRestitution;
        bounced = true;
      } else if (x + r > ARENA.width) {
        x = ARENA.width - r;
        vx = -Math.abs(vx) * ARENA.wallRestitution;
        bounced = true;
      }
      if (y - r < 0) {
        y = r;
        vy = Math.abs(vy) * ARENA.wallRestitution;
        bounced = true;
      } else if (y + r > ARENA.height) {
        y = ARENA.height - r;
        vy = -Math.abs(vy) * ARENA.wallRestitution;
        bounced = true;
      }
      if (bounced) {
        if (!firstBounce) firstBounce = { x, y };
        if (!firstWallBounce) firstWallBounce = { x, y };
        bouncePoints.push({ x, y, kind: 'wall' });
        if (hasBankPulse && pulseCharge < 3) {
          pulseCharge++;
          bankPulseMarks.push({ x, y, charge: pulseCharge });
        }
        bounces++;
        points.push({ x, y });
        if (bounces >= 2 && hitTarget) break;
      }
    }

    // Obstacles
    for (const obs of state.obstacles) {
      const dx = x - obs.x;
      const dy = y - obs.y;
      const d = Math.hypot(dx, dy);
      if (d < r + obs.r && d > 1e-5) {
        const nx = dx / d;
        const ny = dy / d;
        x = obs.x + nx * (r + obs.r + 0.5);
        y = obs.y + ny * (r + obs.r + 0.5);
        const dot = vx * nx + vy * ny;
        if (dot < 0) {
          const rest = obs.kind === 'bumper' ? ARENA.bumperRestitution : ARENA.wallRestitution;
          vx = (vx - 2 * dot * nx) * rest;
          vy = (vy - 2 * dot * ny) * rest;
        }
        if (!firstBounce) firstBounce = { x, y };
        bouncePoints.push({ x, y, kind: obs.kind });
        if (obs.kind === 'bumper' && hasBankPulse && pulseCharge < 3) {
          pulseCharge++;
          bankPulseMarks.push({ x, y, charge: pulseCharge });
        }
        bounces++;
        points.push({ x, y });
      }
    }

    // Decoys
    for (const dec of state.decoys) {
      const dx = x - dec.x;
      const dy = y - dec.y;
      const d = Math.hypot(dx, dy);
      if (d < r + dec.r && d > 1e-5) {
        const nx = dx / d;
        const ny = dy / d;
        x = dec.x + nx * (r + dec.r + 0.5);
        y = dec.y + ny * (r + dec.r + 0.5);
        const dot = vx * nx + vy * ny;
        if (dot < 0) {
          vx = (vx - 2 * dot * nx) * ARENA.bumperRestitution;
          vy = (vy - 2 * dot * ny) * ARENA.bumperRestitution;
        }
        points.push({ x, y });
      }
    }

    // First enemy impact check
    if (!hitTarget) {
      for (const e of state.enemies) {
        if (e.hp <= 0) continue;
        const dx = e.x - x;
        const dy = e.y - y;
        const d = Math.hypot(dx, dy);
        if (d < r + e.r) {
          const kn = normalize(dx, dy);
          const kbLen = Math.round(44 + clampedP * 28);
          const pred = predictKnockbackOutcome(state, e, kn.x, kn.y, kbLen);
          hitTarget = { id: e.id, x: e.x, y: e.y, r: e.r, type: e.type, phaseThrough: hasPhase && bounces >= 1 };
          knockback = { x: e.x, y: e.y, dx: kn.x, dy: kn.y, len: kbLen, outcome: pred.outcome };
          points.push({ x, y });
          if (!hasPhase || bounces === 0) {
            break;
          }
          break;
        }
      }
      if (hitTarget && (!hasPhase || bounces === 0)) break;
    }

    if (i % 4 === 0) points.push({ x, y });

    vx *= ARENA.strikerDrag;
    vy *= ARENA.strikerDrag;
    if (bounces >= 2 && traveled > 210) break;
    if (Math.hypot(vx, vy) < ARENA.minSpeed) break;
  }

  if (points[points.length - 1].x !== x || points[points.length - 1].y !== y) {
    points.push({ x, y });
  }

  const endPt = points[points.length - 1];
  const restRings = [];
  if (hasMag) restRings.push({ kind: 'magnet', r: 155, x: endPt.x, y: endPt.y });
  if (hasRep) restRings.push({ kind: 'repulse', r: 125, x: endPt.x, y: endPt.y });
  const restRing = restRings.length > 0 ? restRings[0] : null;

  const ghostBumper = hasBumperWake && firstWallBounce
    ? {
        x: clamp(firstWallBounce.x, 42, ARENA.width - 42),
        y: clamp(firstWallBounce.y, 42, ARENA.height - 42),
        r: 14,
      }
    : null;

  return {
    points,
    bouncePoints,
    firstBounce,
    hitTarget,
    knockback,
    warpPreview,
    mirrorPoints,
    restRing,
    restRings,
    ghostBumper,
    bankPulseMarks,
    staticTrail,
  };
}

// --- Turn resolution ---

function snapshotFrame(state, orbs, extra = {}) {
  return {
    player: { x: state.player.x, y: state.player.y, r: state.player.r },
    enemies: state.enemies
      .filter((e) => e.hp > 0)
      .map((e) => ({
        id: e.id,
        type: e.type,
        x: e.x,
        y: e.y,
        r: e.r,
        hp: e.hp,
        maxHp: e.maxHp,
        isMini: e.isMini,
        stunned: e.stunned,
        tethered: e.tethered,
        linked: e.linked,
      })),
    orbs: orbs.map((o) => ({ x: o.x, y: o.y, r: o.r, kind: o.kind })),
    obstacles: state.obstacles.map((o) => ({
      id: o.id,
      kind: o.kind,
      x: o.x,
      y: o.y,
      r: o.r,
      temp: o.temp,
      ttl: o.ttl,
      drifting: Boolean(o.drifting),
    })),
    chimes: (state.chimes || []).map((c) => ({ id: c.id, x: c.x, y: c.y, r: c.r, noteIdx: c.noteIdx, pinged: Boolean(c.pinged) })),
    pedestals: (state.pedestals || []).map((p) => ({ id: p.id, x: p.x, y: p.y, r: p.r, collected: Boolean(p.collected) })),
    decoys: state.decoys.map((d) => ({ x: d.x, y: d.y, r: d.r })),
    wells: state.gravityWells.map((w) => ({ x: w.x, y: w.y, r: w.r })),
    ...extra,
  };
}

export function fireShot(state, angle, power = 0.75) {
  if (state.phase !== 'aim') {
    return { state, events: [], frames: [], turnStats: { chain: 0, modTriggers: 0 } };
  }

  const events = [];
  const frames = [];
  const turnStats = {
    chain: 0,
    modTriggers: 0,
    kills: 0,
    wallBounces: 0,
    portalWarps: 0,
    orbsSpawned: 0,
    chimePings: 0,
  };

  const pushEvent = (ev) => {
    events.push({ ...ev, frameIdx: frames.length });
  };

  const emitMod = (modId, label, x, y) => {
    turnStats.modTriggers += 1;
    state.stats.modTriggers += 1;
    pushEvent({ type: 'mod_trigger', modId, label, x, y });
  };

  state.turn += 1;
  state.stageTurn += 1;

  const clampedP = clamp(power, 0.15, 1.0);
  const startX = state.player.x;
  const startY = state.player.y;
  const launchSpeed = ARENA.minLaunchSpeed + clampedP * (ARENA.maxLaunchSpeed - ARENA.minLaunchSpeed);

  state.player.vx = Math.cos(angle) * launchSpeed;
  state.player.vy = Math.sin(angle) * launchSpeed;

  const pockets = getArenaPockets(state);
  const boostLanes = state.boostLanes || [];

  // Reset per-turn enemy & chime transient statuses
  for (const e of state.enemies) {
    e.tethered = false;
    e.linked = false;
    e.wallSlamCooldown = 0;
  }
  for (const c of state.chimes || []) {
    c.pinged = false;
  }
  for (const obs of state.obstacles) {
    obs.vx = 0;
    obs.vy = 0;
    obs.drifting = false;
  }

  const orbs = [];
  const hitThisTurn = new Set();
  const draftPulledSet = new Set();
  const pairCooldown = new Map();
  const chimeCooldown = new Map();
  const boostSoundCd = new Map();
  let wallBounces = 0;
  let totalBouncesForEcho = 0;
  let bankPulseCharge = 0;
  let bumperWakeUsed = false;
  let splitterUsed = false;
  let swapUsed = false;
  let tetherTargetId = null;
  let secondWindUsed = false;
  let portalWarps = 0;
  let wallBounceCd = 0;
  let cornerBounceCd = 0;
  let turnChimeIdx = 0;
  let driftingBumperId = null;

  const prevStaticTrail = state.staticTrail.slice();
  const newStaticTrail = [];
  if (hasMod(state, 'STATIC_TRAIL')) {
    newStaticTrail.push({ x: startX, y: startY });
  }

  // AFTERIMAGE: drop solid decoy at start spot
  if (hasMod(state, 'AFTERIMAGE')) {
    state.decoys.push({
      id: makeId(state, 'd'),
      x: startX,
      y: startY,
      r: ARENA.strikerR,
      ttl: 1,
    });
    emitMod('AFTERIMAGE', 'DECOY', startX, startY);
  }

  // GHOST_TWIN: launch mirrored ghost striker at opposite horizontal angle
  if (hasMod(state, 'GHOST_TWIN') && turnStats.orbsSpawned < ARENA.maxSecondaryOrbs) {
    const mirrorAngle = Math.atan2(Math.sin(angle), -Math.cos(angle));
    orbs.push({
      id: makeId(state, 'o'),
      kind: 'ghost',
      x: startX,
      y: startY,
      vx: Math.cos(mirrorAngle) * launchSpeed,
      vy: Math.sin(mirrorAngle) * launchSpeed,
      r: ARENA.strikerR - 1,
      life: 160,
      bounces: 0,
    });
    turnStats.orbsSpawned += 1;
    emitMod('GHOST_TWIN', 'TWIN', startX, startY);
  }

  // SLINGSHOT_TETHER: launch nudges nearest bumper loose like a drifting puck for 1 turn
  if (hasMod(state, 'SLINGSHOT_TETHER')) {
    let bestBumper = null;
    let bestDist = Infinity;
    for (const obs of state.obstacles) {
      if (obs.kind !== 'bumper') continue;
      const d = hypot(obs.x - startX, obs.y - startY);
      if (d < bestDist) {
        bestDist = d;
        bestBumper = obs;
      }
    }
    if (bestBumper) {
      let dirX = Math.cos(angle);
      let dirY = Math.sin(angle);
      // Aim softly toward nearest living enemy so the loose bumper creates fun chain collisions
      let nearestEnemy = null;
      let nDist = Infinity;
      for (const e of state.enemies) {
        if (e.hp <= 0) continue;
        const d = hypot(e.x - bestBumper.x, e.y - bestBumper.y);
        if (d < nDist) { nDist = d; nearestEnemy = e; }
      }
      if (nearestEnemy) {
        const toE = normalize(nearestEnemy.x - bestBumper.x, nearestEnemy.y - bestBumper.y);
        const blend = normalize(toE.x * 0.72 + dirX * 0.28, toE.y * 0.72 + dirY * 0.28);
        dirX = blend.x;
        dirY = blend.y;
      }
      bestBumper.vx = dirX * 295;
      bestBumper.vy = dirY * 295;
      bestBumper.drifting = true;
      driftingBumperId = bestBumper.id;
      emitMod('SLINGSHOT_TETHER', 'LOOSE!', bestBumper.x, bestBumper.y);
    }
  }

  pushEvent({ type: 'launch', x: startX, y: startY, angle, power: clampedP });
  frames.push(snapshotFrame(state, orbs));

  const cooldownKey = (a, b) => (a < b ? `${a}:${b}` : `${b}:${a}`);
  const canHitPair = (a, b) => (pairCooldown.get(cooldownKey(a, b)) || 0) <= 0;
  const setPairCd = (a, b, cd = 5) => pairCooldown.set(cooldownKey(a, b), cd);

  // Interactive arena toy helpers: Chime Pegs, Boost Lanes, Bonus Toy Pedestals
  const checkChimes = (body, bodyKey, isPlayer = false) => {
    for (const ch of state.chimes || []) {
      const key = `${bodyKey}:${ch.id}`;
      if ((chimeCooldown.get(key) || 0) > 0) continue;
      if (hypot(body.x - ch.x, body.y - ch.y) < body.r + ch.r) {
        chimeCooldown.set(key, 18);
        ch.pinged = true;
        turnStats.chain += 1;
        turnStats.chimePings += 1;
        state.stats.chimePings += 1;
        const noteIdx = turnChimeIdx % 10;
        turnChimeIdx += 1;
        const spd = Math.hypot(body.vx, body.vy);
        if (spd > 15 && spd < ARENA.maxSpeed) {
          const boost = Math.min(ARENA.maxSpeed, spd * (isPlayer ? 1.12 : 1.08));
          body.vx = (body.vx / spd) * boost;
          body.vy = (body.vy / spd) * boost;
        }
        pushEvent({ type: 'chime_ping', x: ch.x, y: ch.y, noteIdx, chimeId: ch.id });
      }
    }
  };

  const checkPedestals = (body) => {
    for (const ped of state.pedestals || []) {
      if (ped.collected) continue;
      if (hypot(body.x - ped.x, body.y - ped.y) < body.r + ped.r + 3) {
        ped.collected = true;
        state.stats.pedestalsCollected += 1;
        state.tempShields = Math.min(1, state.tempShields + 1);
        turnStats.chain += 1;
        pushEvent({ type: 'pedestal_hit', x: ped.x, y: ped.y });
        pushEvent({ type: 'guard_gain', x: state.player.x, y: state.player.y, tempShields: state.tempShields });
      }
    }
  };

  const applyBoostLanes = (body, bodyKey, accel = 16, maxSpd = ARENA.maxSpeed) => {
    for (const lane of boostLanes) {
      if (pointInBoostLane(body.x, body.y, lane, 4)) {
        body.vx += lane.dirX * accel;
        body.vy += lane.dirY * accel;
        const spd = Math.hypot(body.vx, body.vy);
        if (spd > maxSpd) {
          body.vx = (body.vx / spd) * maxSpd;
          body.vy = (body.vy / spd) * maxSpd;
        }
        const key = `${bodyKey}:${lane.id}`;
        if ((boostSoundCd.get(key) || 0) <= 0) {
          boostSoundCd.set(key, 26);
          if (bodyKey === 'player') {
            pushEvent({ type: 'boost_pad', x: body.x, y: body.y, angle: lane.angle });
          }
        }
      }
    }
  };

  // Trigger RICOCHET_ECHO chime orb toward nearest enemy
  const tryRicochetEcho = (bx, by) => {
    if (!hasMod(state, 'RICOCHET_ECHO')) return;
    if (totalBouncesForEcho <= 0 || totalBouncesForEcho % 3 !== 0) return;
    if (turnStats.orbsSpawned >= ARENA.maxSecondaryOrbs) return;
    let target = null;
    let bestD = Infinity;
    for (const e of state.enemies) {
      if (e.hp <= 0) continue;
      const d = hypot(e.x - bx, e.y - by);
      if (d < bestD) { bestD = d; target = e; }
    }
    const dir = target ? normalize(target.x - bx, target.y - by) : { x: 0, y: -1 };
    orbs.push({
      id: makeId(state, 'o'),
      kind: 'chime',
      x: clamp(bx + dir.x * 12, 14, ARENA.width - 14),
      y: clamp(by + dir.y * 12, 14, ARENA.height - 14),
      vx: dir.x * 355,
      vy: dir.y * 355,
      r: 7,
      life: 115,
      bounces: 0,
    });
    turnStats.orbsSpawned += 1;
    emitMod('RICOCHET_ECHO', 'ECHO!', bx, by);
    pushEvent({ type: 'chime_orb', x: bx, y: by });
  };

  // Trigger WALL_MAGNET nudging nearby foes toward closest corner void
  const tryWallMagnet = (bx, by) => {
    if (!hasMod(state, 'WALL_MAGNET')) return;
    const candidates = state.enemies
      .filter((e) => e.hp > 0)
      .map((e) => ({ e, d: hypot(e.x - bx, e.y - by) }))
      .filter((item) => item.d <= 250)
      .sort((a, b) => a.d - b.d)
      .slice(0, 2);
    if (candidates.length === 0) return;
    for (const { e } of candidates) {
      let bestPocket = pockets[0];
      let bestPd = Infinity;
      for (const p of pockets) {
        const pd = hypot(p.x - e.x, p.y - e.y);
        if (pd < bestPd) { bestPd = pd; bestPocket = p; }
      }
      const n = normalize(bestPocket.x - e.x, bestPocket.y - e.y);
      e.vx += n.x * 150;
      e.vy += n.y * 150;
      pushEvent({ type: 'pull', x: e.x, y: e.y, tx: bestPocket.x, ty: bestPocket.y });
    }
    emitMod('WALL_MAGNET', 'NUDGE', bx, by);
  };

  // Shared damage & clear helper
  const damageEnemy = (enemy, amount, source, hitX, hitY) => {
    if (!enemy || enemy.hp <= 0 || amount <= 0) return false;
    enemy.hp -= amount;
    turnStats.chain += 1;
    pushEvent({
      type: 'impact',
      enemyId: enemy.id,
      amount,
      source,
      x: hitX ?? enemy.x,
      y: hitY ?? enemy.y,
      remainingHp: Math.max(0, enemy.hp),
    });

    if (enemy.hp <= 0) {
      enemy.hp = 0;
      enemy.vx = 0;
      enemy.vy = 0;
      state.stats.kills += 1;
      turnStats.kills += 1;
      if (source === 'void') state.stats.voidFalls += 1;
      pushEvent({
        type: source === 'void' ? 'void_fall' : 'enemy_clear',
        enemyId: enemy.id,
        enemyType: enemy.type,
        x: enemy.x,
        y: enemy.y,
      });

      // Splitter spawns 2 minis ONLY if not void-killed and not already mini
      if (enemy.type === 'splitter' && !enemy.isMini && source !== 'void') {
        const perp = normalize(-state.player.vy || 1, state.player.vx || 0);
        const offsets = [
          { x: enemy.x + perp.x * 16, y: enemy.y + perp.y * 16 },
          { x: enemy.x - perp.x * 16, y: enemy.y - perp.y * 16 },
        ];
        for (const off of offsets) {
          const mx = clamp(off.x, 18, ARENA.width - 18);
          const my = clamp(off.y, 18, ARENA.height - 18);
          const mini = createEnemy(state, 'stepper', mx, my, 1, true);
          mini.vx = (mx - enemy.x) * 6;
          mini.vy = (my - enemy.y) * 6;
          state.enemies.push(mini);
          pushEvent({ type: 'enemy_split', enemyId: mini.id, x: mx, y: my });
        }
      }

      // PINATA_SPLIT: defeated foes burst into 2 pinball beads that ricochet across the table
      if (hasMod(state, 'PINATA_SPLIT')) {
        const baseA = ((state.turn * 1.13 + enemy.x * 0.04 + enemy.y * 0.03) % (Math.PI * 2));
        let spawned = 0;
        for (let bi = 0; bi < 2; bi++) {
          if (turnStats.orbsSpawned >= ARENA.maxSecondaryOrbs) break;
          const a = baseA + bi * Math.PI + 0.35;
          orbs.push({
            id: makeId(state, 'o'),
            kind: 'bead',
            x: clamp(enemy.x + Math.cos(a) * 14, 14, ARENA.width - 14),
            y: clamp(enemy.y + Math.sin(a) * 14, 14, ARENA.height - 14),
            vx: Math.cos(a) * 385,
            vy: Math.sin(a) * 385,
            r: 6,
            life: 105,
            bounces: 0,
          });
          turnStats.orbsSpawned += 1;
          spawned++;
        }
        if (spawned > 0) emitMod('PINATA_SPLIT', 'BURST!', enemy.x, enemy.y);
      }

      // GRAVITY_SINK: leave a 1-turn gravity well pulling neighbors inward
      if (hasMod(state, 'GRAVITY_SINK')) {
        state.gravityWells.push({
          id: makeId(state, 'w'),
          x: enemy.x,
          y: enemy.y,
          r: 112,
          ttl: 1,
        });
        emitMod('GRAVITY_SINK', 'SINK', enemy.x, enemy.y);
        for (const other of state.enemies) {
          if (other.hp <= 0 || other.id === enemy.id) continue;
          const n = normalize(enemy.x - other.x, enemy.y - other.y);
          if (n.d < 120 && n.d > 6) {
            const pull = 220 * (1 - n.d / 130);
            other.vx += n.x * pull;
            other.vy += n.y * pull;
            pushEvent({ type: 'pull', x: other.x, y: other.y, tx: enemy.x, ty: enemy.y });
          }
        }
      }

      // SECOND_WIND: refresh striker speed once per turn when defeating an enemy mid-shot
      if (hasMod(state, 'SECOND_WIND') && !secondWindUsed) {
        const ps = Math.hypot(state.player.vx, state.player.vy);
        if (ps > 5) {
          const n = normalize(state.player.vx, state.player.vy);
          const targetSpd = Math.max(ps, 440);
          state.player.vx = n.x * targetSpd;
          state.player.vy = n.y * targetSpd;
          secondWindUsed = true;
          emitMod('SECOND_WIND', 'WIND!', state.player.x, state.player.y);
        }
      }

      return true;
    }
    return false;
  };

  // Helper to apply knockback + LINK_ARC sympathetic pull
  const applyEnemyKnock = (enemy, ivx, ivy) => {
    enemy.vx += ivx;
    enemy.vy += ivy;
    if (hasMod(state, 'LINK_ARC') && enemy.linked) {
      let triggered = false;
      for (const other of state.enemies) {
        if (other.hp <= 0 || other.id === enemy.id || !other.linked) continue;
        const n = normalize(enemy.x - other.x, enemy.y - other.y);
        if (n.d > 4) {
          other.vx += n.x * 165;
          other.vy += n.y * 165;
          pushEvent({ type: 'link_pull', x1: enemy.x, y1: enemy.y, x2: other.x, y2: other.y });
          triggered = true;
        }
      }
      if (triggered) emitMod('LINK_ARC', 'LINK!', enemy.x, enemy.y);
    }
  };

  const applyRadialShockwave = (cx, cy, radius, pushStrength, dmg, sourceMod, label) => {
    pushEvent({ type: 'shockwave', x: cx, y: cy, r: radius, modId: sourceMod });
    emitMod(sourceMod, label, cx, cy);
    for (const e of state.enemies) {
      if (e.hp <= 0) continue;
      const n = normalize(e.x - cx, e.y - cy);
      if (n.d <= radius + e.r) {
        const scale = Math.max(0.45, 1 - n.d / (radius + e.r + 20));
        applyEnemyKnock(e, n.x * pushStrength * scale, n.y * pushStrength * scale);
        if (dmg > 0) damageEnemy(e, dmg, sourceMod, e.x, e.y);
      }
    }
  };

  const checkStaticTrailJolt = (enemy, trail) => {
    if (!trail || trail.length < 2 || enemy.hp <= 0) return;
    if (enemy.joltTurn === state.turn) return;
    for (let i = 1; i < trail.length; i++) {
      const d = distToSegment(enemy.x, enemy.y, trail[i - 1].x, trail[i - 1].y, trail[i].x, trail[i].y);
      if (d <= enemy.r + 7) {
        enemy.joltTurn = state.turn;
        pushEvent({ type: 'trail_jolt', x: enemy.x, y: enemy.y });
        emitMod('STATIC_TRAIL', 'JOLT!', enemy.x, enemy.y);
        damageEnemy(enemy, 1, 'STATIC_TRAIL', enemy.x, enemy.y);
        return;
      }
    }
  };

  // Helper to resolve pockets (corner & mid-wall) for any moving body
  const handlePockets = (body, kind) => {
    for (const p of pockets) {
      const d = hypot(body.x - p.x, body.y - p.y);
      if (kind === 'player') {
        if (d < p.r + body.r * 0.72) {
          if (hasMod(state, 'POCKET_WARP') && portalWarps < ARENA.maxPortalWarps) {
            const opp = pockets.find((k) => k.x === p.oppX && k.y === p.oppY) || pockets[0];
            const fromX = body.x;
            const fromY = body.y;
            body.x = opp.x + opp.nx * (opp.r + body.r + 14);
            body.y = opp.y + opp.ny * (opp.r + body.r + 14);
            const spd = Math.min(ARENA.maxSpeed, Math.hypot(body.vx, body.vy) * 1.24 + 45);
            const n = normalize(body.vx, body.vy);
            let nvx = n.x;
            let nvy = n.y;
            if (nvx * opp.nx + nvy * opp.ny < 0.3) {
              const adj = normalize(nvx + opp.nx * 0.9, nvy + opp.ny * 0.9);
              nvx = adj.x;
              nvy = adj.y;
            }
            body.vx = nvx * spd;
            body.vy = nvy * spd;
            portalWarps += 1;
            turnStats.portalWarps += 1;
            pushEvent({ type: 'portal_warp', fromX, fromY, toX: body.x, toY: body.y });
            emitMod('POCKET_WARP', 'WARP!', body.x, body.y);
            if (hasMod(state, 'BANK_PULSE') && bankPulseCharge < 3) {
              bankPulseCharge += 1;
              emitMod('BANK_PULSE', `PULSE +${bankPulseCharge}`, body.x, body.y);
            }
            return true;
          } else {
            const dot = body.vx * p.nx + body.vy * p.ny;
            if (dot < 0) {
              body.vx = (body.vx - 2 * dot * p.nx) * ARENA.wallRestitution;
              body.vy = (body.vy - 2 * dot * p.ny) * ARENA.wallRestitution;
            } else if (dot < 40) {
              body.vx += p.nx * 50;
              body.vy += p.ny * 50;
            }
            body.x = p.x + p.nx * (p.r + body.r + 2);
            body.y = p.y + p.ny * (p.r + body.r + 2);
            if (cornerBounceCd <= 0) {
              cornerBounceCd = 6;
              wallBounces += 1;
              totalBouncesForEcho += 1;
              turnStats.wallBounces += 1;
              state.stats.wallBounces += 1;
              pushEvent({ type: 'wall_bounce', x: body.x, y: body.y, count: wallBounces });
              tryRicochetEcho(body.x, body.y);
              tryWallMagnet(body.x, body.y);
              return true;
            }
            return false;
          }
        }
      } else if (kind === 'enemy') {
        if (d < p.r + 8 && body.hp > 0) {
          if (body.type === 'boss') {
            body.x = p.x + p.nx * (p.r + body.r + 6);
            body.y = p.y + p.ny * (p.r + body.r + 6);
            body.vx = p.nx * 240;
            body.vy = p.ny * 240;
            damageEnemy(body, 2, 'void', p.x + p.nx * 18, p.y + p.ny * 18);
            pushEvent({ type: 'void_fall', enemyId: body.id, enemyType: body.type, x: p.x + p.nx * 18, y: p.y + p.ny * 18 });
          } else {
            damageEnemy(body, 999, 'void', p.x + p.nx * 14, p.y + p.ny * 14);
          }
          return true;
        }
      } else {
        if (d < p.r + body.r * 0.6) {
          const dot = body.vx * p.nx + body.vy * p.ny;
          if (dot < 0) {
            body.vx = (body.vx - 2 * dot * p.nx) * 0.92;
            body.vy = (body.vy - 2 * dot * p.ny) * 0.92;
          }
          body.x = p.x + p.nx * (p.r + body.r + 1.5);
          body.y = p.y + p.ny * (p.r + body.r + 1.5);
          return true;
        }
      }
    }
    return false;
  };

  let spawnedTempBumperId = null;
  let tempBumperGrace = 0;

  // --- Main fixed-timestep substep loop ---
  for (let step = 0; step < ARENA.maxSubsteps; step++) {
    if (wallBounceCd > 0) wallBounceCd -= 1;
    if (cornerBounceCd > 0) cornerBounceCd -= 1;
    if (tempBumperGrace > 0) tempBumperGrace -= 1;

    for (const [k, v] of pairCooldown) {
      if (v <= 1) pairCooldown.delete(k);
      else pairCooldown.set(k, v - 1);
    }
    for (const [k, v] of chimeCooldown) {
      if (v <= 1) chimeCooldown.delete(k);
      else chimeCooldown.set(k, v - 1);
    }
    for (const [k, v] of boostSoundCd) {
      if (v <= 1) boostSoundCd.delete(k);
      else boostSoundCd.set(k, v - 1);
    }

    // 1. Move player & interactive toy checks
    applyBoostLanes(state.player, 'player', 16, ARENA.maxSpeed);
    state.player.x += state.player.vx * ARENA.dt;
    state.player.y += state.player.vy * ARENA.dt;
    checkChimes(state.player, 'player', true);
    checkPedestals(state.player);

    // DRAFTING_WAKE: fast passes near foes pull them gently into your slipstream
    if (hasMod(state, 'DRAFTING_WAKE') && step % 2 === 0) {
      const pSpd = Math.hypot(state.player.vx, state.player.vy);
      if (pSpd >= 205) {
        const pn = { x: state.player.vx / pSpd, y: state.player.vy / pSpd };
        const wakeX = state.player.x - pn.x * 16;
        const wakeY = state.player.y - pn.y * 16;
        for (const e of state.enemies) {
          if (e.hp <= 0) continue;
          const d = hypot(e.x - state.player.x, e.y - state.player.y);
          if (d >= state.player.r + e.r + 4 && d <= state.player.r + e.r + 74) {
            const toWake = normalize(wakeX - e.x, wakeY - e.y);
            e.vx += toWake.x * 26;
            e.vy += toWake.y * 26;
            if (!draftPulledSet.has(e.id)) {
              draftPulledSet.add(e.id);
              pushEvent({ type: 'pull', x: e.x, y: e.y, tx: wakeX, ty: wakeY });
              emitMod('DRAFTING_WAKE', 'WAKE', e.x, e.y);
            }
          }
        }
      }
    }

    if (hasMod(state, 'STATIC_TRAIL') && step % 3 === 0) {
      const last = newStaticTrail[newStaticTrail.length - 1];
      if (!last || hypot(state.player.x - last.x, state.player.y - last.y) >= 14) {
        newStaticTrail.push({ x: state.player.x, y: state.player.y });
      }
    }

    // Player pocket check & outer walls
    let pWallBounced = handlePockets(state.player, 'player');
    let hitSideWall = false;
    const r = state.player.r;
    if (state.player.x - r < 0) {
      state.player.x = r;
      state.player.vx = Math.abs(state.player.vx) * ARENA.wallRestitution;
      hitSideWall = true;
    } else if (state.player.x + r > ARENA.width) {
      state.player.x = ARENA.width - r;
      state.player.vx = -Math.abs(state.player.vx) * ARENA.wallRestitution;
      hitSideWall = true;
    }
    if (state.player.y - r < 0) {
      state.player.y = r;
      state.player.vy = Math.abs(state.player.vy) * ARENA.wallRestitution;
      hitSideWall = true;
    } else if (state.player.y + r > ARENA.height) {
      state.player.y = ARENA.height - r;
      state.player.vy = -Math.abs(state.player.vy) * ARENA.wallRestitution;
      hitSideWall = true;
    }
    if (hitSideWall && wallBounceCd <= 0) {
      wallBounceCd = 5;
      pWallBounced = true;
      wallBounces += 1;
      totalBouncesForEcho += 1;
      turnStats.wallBounces += 1;
      state.stats.wallBounces += 1;
      pushEvent({ type: 'wall_bounce', x: state.player.x, y: state.player.y, count: wallBounces });
      tryRicochetEcho(state.player.x, state.player.y);
      tryWallMagnet(state.player.x, state.player.y);
    }

    if (pWallBounced) {
      if (hasMod(state, 'BANK_PULSE') && bankPulseCharge < 3) {
        bankPulseCharge += 1;
        emitMod('BANK_PULSE', `PULSE +${bankPulseCharge}`, state.player.x, state.player.y);
      }
      if (hasMod(state, 'BUMPER_WAKE') && !bumperWakeUsed) {
        bumperWakeUsed = true;
        const bx = clamp(state.player.x, 42, ARENA.width - 42);
        const by = clamp(state.player.y, 42, ARENA.height - 42);
        const clear = state.obstacles.every((o) => hypot(bx - o.x, by - o.y) >= o.r + 22)
          && pockets.every((p) => hypot(bx - p.x, by - p.y) >= p.r + 28);
        if (clear && state.obstacles.length < 11) {
          const tbId = makeId(state, 'tb');
          spawnedTempBumperId = tbId;
          tempBumperGrace = 10;
          state.obstacles.push(makeObstacle(state, 'bumper', bx, by, 14, true, 2));
          state.obstacles[state.obstacles.length - 1].id = tbId;
          emitMod('BUMPER_WAKE', 'BUMPER', bx, by);
        }
      }
    }

    // 1b. Update drifting bumper from SLINGSHOT_TETHER
    for (const obs of state.obstacles) {
      if (!obs.drifting) continue;
      const bSpd = Math.hypot(obs.vx, obs.vy);
      if (bSpd < 12) { obs.vx = 0; obs.vy = 0; obs.drifting = false; continue; }
      obs.x += obs.vx * ARENA.dt;
      obs.y += obs.vy * ARENA.dt;
      if (obs.x - obs.r < 0) { obs.x = obs.r; obs.vx = Math.abs(obs.vx) * 0.9; }
      else if (obs.x + obs.r > ARENA.width) { obs.x = ARENA.width - obs.r; obs.vx = -Math.abs(obs.vx) * 0.9; }
      if (obs.y - obs.r < 0) { obs.y = obs.r; obs.vy = Math.abs(obs.vy) * 0.9; }
      else if (obs.y + obs.r > ARENA.height) { obs.y = ARENA.height - obs.r; obs.vy = -Math.abs(obs.vy) * 0.9; }
      handlePockets(obs, 'orb');
      // Keep out of other obstacles
      for (const other of state.obstacles) {
        if (other.id === obs.id) continue;
        const dx = obs.x - other.x;
        const dy = obs.y - other.y;
        const d = Math.hypot(dx, dy);
        if (d < obs.r + other.r && d > 1e-5) {
          const nx = dx / d;
          const ny = dy / d;
          obs.x = other.x + nx * (obs.r + other.r + 0.5);
          obs.y = other.y + ny * (obs.r + other.r + 0.5);
          const dot = obs.vx * nx + obs.vy * ny;
          if (dot < 0) {
            obs.vx = (obs.vx - 2 * dot * nx) * 0.92;
            obs.vy = (obs.vy - 2 * dot * ny) * 0.92;
          }
        }
      }
      // Drifting bumper knocks & pings enemies!
      for (const e of state.enemies) {
        if (e.hp <= 0) continue;
        const dx = e.x - obs.x;
        const dy = e.y - obs.y;
        const d = Math.hypot(dx, dy);
        if (d < obs.r + e.r && d > 1e-5 && canHitPair(obs.id, e.id)) {
          setPairCd(obs.id, e.id, 8);
          const nx = dx / d;
          const ny = dy / d;
          e.x += nx * (obs.r + e.r - d) * 0.6;
          e.y += ny * (obs.r + e.r - d) * 0.6;
          applyEnemyKnock(e, nx * 240, ny * 240);
          pushEvent({ type: 'bumper_hit', x: obs.x, y: obs.y, obsId: obs.id });
          damageEnemy(e, 1, 'SLINGSHOT_TETHER', e.x, e.y);
          obs.vx *= -0.65;
          obs.vy *= -0.65;
        }
      }
      obs.vx *= ARENA.bumperDrag;
      obs.vy *= ARENA.bumperDrag;
    }

    // Player vs obstacles & decoys
    for (const obs of state.obstacles) {
      if (obs.id === spawnedTempBumperId && tempBumperGrace > 0) continue;
      if (obs.id === driftingBumperId && step < 6) continue;
      const dx = state.player.x - obs.x;
      const dy = state.player.y - obs.y;
      const d = Math.hypot(dx, dy);
      if (d < state.player.r + obs.r && d > 1e-5) {
        const nx = dx / d;
        const ny = dy / d;
        state.player.x = obs.x + nx * (state.player.r + obs.r + 0.5);
        state.player.y = obs.y + ny * (state.player.r + obs.r + 0.5);
        const dot = state.player.vx * nx + state.player.vy * ny;
        if (dot < 0) {
          const rest = obs.kind === 'bumper' ? ARENA.bumperRestitution : ARENA.wallRestitution;
          state.player.vx = (state.player.vx - 2 * dot * nx) * rest;
          state.player.vy = (state.player.vy - 2 * dot * ny) * rest;
          const spd = Math.hypot(state.player.vx, state.player.vy);
          if (spd > ARENA.maxSpeed) {
            state.player.vx = (state.player.vx / spd) * ARENA.maxSpeed;
            state.player.vy = (state.player.vy / spd) * ARENA.maxSpeed;
          }
          if (obs.kind === 'bumper' && canHitPair('player', obs.id)) {
            setPairCd('player', obs.id, 6);
            totalBouncesForEcho += 1;
            pushEvent({ type: 'bumper_hit', x: obs.x, y: obs.y, obsId: obs.id });
            tryRicochetEcho(obs.x, obs.y);
            if (hasMod(state, 'BANK_PULSE') && bankPulseCharge < 3) {
              bankPulseCharge += 1;
              emitMod('BANK_PULSE', `PULSE +${bankPulseCharge}`, obs.x, obs.y);
            }
          }
        }
      }
    }
    for (const dec of state.decoys) {
      if (step < 5) continue;
      const dx = state.player.x - dec.x;
      const dy = state.player.y - dec.y;
      const d = Math.hypot(dx, dy);
      if (d < state.player.r + dec.r && d > 1e-5) {
        const nx = dx / d;
        const ny = dy / d;
        state.player.x = dec.x + nx * (state.player.r + dec.r + 0.5);
        state.player.y = dec.y + ny * (state.player.r + dec.r + 0.5);
        const dot = state.player.vx * nx + state.player.vy * ny;
        if (dot < 0) {
          state.player.vx = (state.player.vx - 2 * dot * nx) * ARENA.bumperRestitution;
          state.player.vy = (state.player.vy - 2 * dot * ny) * ARENA.bumperRestitution;
        }
      }
    }

    // 2. Move secondary orbs (Ghost Twin, Splitter Orbs, Chime Echo, Piñata Beads)
    for (const orb of orbs) {
      if (orb.life <= 0) continue;
      orb.life -= 1;
      applyBoostLanes(orb, orb.id, 14, ARENA.maxSpeed);
      orb.x += orb.vx * ARENA.dt;
      orb.y += orb.vy * ARENA.dt;
      checkChimes(orb, orb.id, false);
      checkPedestals(orb);
      handlePockets(orb, 'orb');
      if (orb.x - orb.r < 0) { orb.x = orb.r; orb.vx = Math.abs(orb.vx) * 0.94; orb.bounces++; }
      else if (orb.x + orb.r > ARENA.width) { orb.x = ARENA.width - orb.r; orb.vx = -Math.abs(orb.vx) * 0.94; orb.bounces++; }
      if (orb.y - orb.r < 0) { orb.y = orb.r; orb.vy = Math.abs(orb.vy) * 0.94; orb.bounces++; }
      else if (orb.y + orb.r > ARENA.height) { orb.y = ARENA.height - orb.r; orb.vy = -Math.abs(orb.vy) * 0.94; orb.bounces++; }

      for (const obs of state.obstacles) {
        const dx = orb.x - obs.x;
        const dy = orb.y - obs.y;
        const d = Math.hypot(dx, dy);
        if (d < orb.r + obs.r && d > 1e-5) {
          const nx = dx / d;
          const ny = dy / d;
          orb.x = obs.x + nx * (orb.r + obs.r + 0.5);
          orb.y = obs.y + ny * (orb.r + obs.r + 0.5);
          const dot = orb.vx * nx + orb.vy * ny;
          if (dot < 0) {
            const rest = obs.kind === 'bumper' ? 1.05 : 0.94;
            orb.vx = (orb.vx - 2 * dot * nx) * rest;
            orb.vy = (orb.vy - 2 * dot * ny) * rest;
          }
        }
      }

      orb.vx *= ARENA.orbDrag;
      orb.vy *= ARENA.orbDrag;
      if (Math.hypot(orb.vx, orb.vy) < ARENA.minSpeed) orb.life = 0;
    }

    // 3. Move enemies & check enemy wall/obstacle/void collisions
    for (const e of state.enemies) {
      if (e.hp <= 0) continue;
      if (e.wallSlamCooldown > 0) e.wallSlamCooldown -= 1;
      const eSpd = Math.hypot(e.vx, e.vy);
      if (eSpd < 1) continue;

      applyBoostLanes(e, e.id, 22, 520);
      e.x += e.vx * ARENA.dt;
      e.y += e.vy * ARENA.dt;

      if (handlePockets(e, 'enemy')) continue;

      let wallHit = false;
      if (e.x - e.r < 0) { e.x = e.r; e.vx = Math.abs(e.vx) * 0.78; wallHit = true; }
      else if (e.x + e.r > ARENA.width) { e.x = ARENA.width - e.r; e.vx = -Math.abs(e.vx) * 0.78; wallHit = true; }
      if (e.y - e.r < 0) { e.y = e.r; e.vy = Math.abs(e.vy) * 0.78; wallHit = true; }
      else if (e.y + e.r > ARENA.height) { e.y = ARENA.height - e.r; e.vy = -Math.abs(e.vy) * 0.78; wallHit = true; }

      if (wallHit && eSpd >= 125 && e.wallSlamCooldown <= 0) {
        e.wallSlamCooldown = 10;
        const slamDmg = hasMod(state, 'SPIKE_WALLS') ? 2 : 1;
        damageEnemy(e, slamDmg, hasMod(state, 'SPIKE_WALLS') ? 'SPIKE_WALLS' : 'wall_slam', e.x, e.y);
        if (hasMod(state, 'SPIKE_WALLS') && e.hp > 0) {
          e.stunned = true;
          e.vx *= 1.25;
          e.vy *= 1.25;
          emitMod('SPIKE_WALLS', 'STUN', e.x, e.y);
        }
      }

      for (const obs of state.obstacles) {
        const dx = e.x - obs.x;
        const dy = e.y - obs.y;
        const d = Math.hypot(dx, dy);
        if (d < e.r + obs.r && d > 1e-5) {
          const nx = dx / d;
          const ny = dy / d;
          e.x = obs.x + nx * (e.r + obs.r + 0.5);
          e.y = obs.y + ny * (e.r + obs.r + 0.5);
          const dot = e.vx * nx + e.vy * ny;
          if (dot < 0) {
            const rest = obs.kind === 'bumper' ? 1.18 : 0.78;
            e.vx = (e.vx - 2 * dot * nx) * rest;
            e.vy = (e.vy - 2 * dot * ny) * rest;
            if (obs.kind === 'bumper' && eSpd >= 80 && e.wallSlamCooldown <= 0) {
              e.wallSlamCooldown = 8;
              pushEvent({ type: 'bumper_hit', x: obs.x, y: obs.y, obsId: obs.id });
              damageEnemy(e, 1, 'bumper', e.x, e.y);
            }
          }
        }
      }

      for (const dec of state.decoys) {
        const dx = e.x - dec.x;
        const dy = e.y - dec.y;
        const d = Math.hypot(dx, dy);
        if (d < e.r + dec.r && d > 1e-5) {
          const nx = dx / d;
          const ny = dy / d;
          e.x = dec.x + nx * (e.r + dec.r + 0.5);
          e.y = dec.y + ny * (e.r + dec.r + 0.5);
          const dot = e.vx * nx + e.vy * ny;
          if (dot < 0) {
            e.vx = (e.vx - 2 * dot * nx) * 0.9;
            e.vy = (e.vy - 2 * dot * ny) * 0.9;
          }
        }
      }

      if (prevStaticTrail.length >= 2 && eSpd >= 45) {
        checkStaticTrailJolt(e, prevStaticTrail);
      }

      e.vx *= ARENA.enemyDrag;
      e.vy *= ARENA.enemyDrag;
      if (Math.hypot(e.vx, e.vy) < 12) {
        e.vx = 0;
        e.vy = 0;
      }
    }

    // 4. Player vs Enemy collisions
    for (const e of state.enemies) {
      if (e.hp <= 0) continue;
      const dx = e.x - state.player.x;
      const dy = e.y - state.player.y;
      const d = Math.hypot(dx, dy);
      const minD = state.player.r + e.r;
      if (d < minD && d > 1e-5) {
        const nx = dx / d;
        const ny = dy / d;
        const pSpd = Math.hypot(state.player.vx, state.player.vy);
        const phaseSlice = hasMod(state, 'PHASE_BANK') && wallBounces >= 1;

        if (!phaseSlice) {
          const overlap = minD - d;
          state.player.x -= nx * overlap * 0.55;
          state.player.y -= ny * overlap * 0.55;
          e.x += nx * overlap * 0.45;
          e.y += ny * overlap * 0.45;
        }

        if (canHitPair('player', e.id)) {
          setPairCd('player', e.id, phaseSlice ? 9 : 6);
          const firstEnemyHit = hitThisTurn.size === 0;
          hitThisTurn.add(e.id);

          if (hasMod(state, 'LINK_ARC')) {
            e.linked = true;
          }

          if (hasMod(state, 'ANCHOR_TETHER') && !tetherTargetId) {
            tetherTargetId = e.id;
            e.tethered = true;
            pushEvent({ type: 'tether', enemyId: e.id, x: e.x, y: e.y });
            emitMod('ANCHOR_TETHER', 'TETHER', e.x, e.y);
          }

          if (hasMod(state, 'SWAP_CAROM') && wallBounces >= 1 && !swapUsed) {
            swapUsed = true;
            const tx = state.player.x;
            const ty = state.player.y;
            state.player.x = e.x;
            state.player.y = e.y;
            e.x = tx;
            e.y = ty;
            pushEvent({ type: 'swap', x1: tx, y1: ty, x2: state.player.x, y2: state.player.y });
            emitMod('SWAP_CAROM', 'SWAP!', state.player.x, state.player.y);
          }

          const hitDmg = pSpd >= 400 ? 2 : 1;
          const kbStrength = clamp(240 + pSpd * 0.52, 220, 480);
          applyEnemyKnock(e, nx * kbStrength, ny * kbStrength);
          pushEvent({ type: 'knockback', enemyId: e.id, x: e.x, y: e.y, dx: nx, dy: ny });
          damageEnemy(e, hitDmg, 'striker', (state.player.x + e.x) / 2, (state.player.y + e.y) / 2);

          if (phaseSlice) {
            emitMod('PHASE_BANK', 'PHASE', e.x, e.y);
          } else {
            const dot = state.player.vx * nx + state.player.vy * ny;
            if (dot > 0) {
              state.player.vx = (state.player.vx - 1.48 * dot * nx) * 0.88;
              state.player.vy = (state.player.vy - 1.48 * dot * ny) * 0.88;
            }
          }

          if (hasMod(state, 'BANK_PULSE') && bankPulseCharge > 0) {
            const charges = bankPulseCharge;
            bankPulseCharge = 0;
            applyRadialShockwave(
              e.x,
              e.y,
              64 + charges * 22,
              210 + charges * 65,
              1,
              'BANK_PULSE',
              `PULSE x${charges}!`
            );
          }

          if (hasMod(state, 'SPLITTER_ORBS') && !splitterUsed && firstEnemyHit) {
            splitterUsed = true;
            const nVel = normalize(state.player.vx, state.player.vy);
            const perpAngles = [
              Math.atan2(nVel.x, -nVel.y),
              Math.atan2(-nVel.x, nVel.y),
            ];
            for (const pa of perpAngles) {
              if (turnStats.orbsSpawned >= ARENA.maxSecondaryOrbs) break;
              orbs.push({
                id: makeId(state, 'o'),
                kind: 'mini',
                x: e.x + Math.cos(pa) * (e.r + 9),
                y: e.y + Math.sin(pa) * (e.r + 9),
                vx: Math.cos(pa) * 390,
                vy: Math.sin(pa) * 390,
                r: 7,
                life: 110,
                bounces: 0,
              });
              turnStats.orbsSpawned += 1;
            }
            emitMod('SPLITTER_ORBS', 'SPLIT!', e.x, e.y);
          }
        }
      }
    }

    // 5. Secondary orb vs Enemy collisions
    for (const orb of orbs) {
      if (orb.life <= 0) continue;
      for (const e of state.enemies) {
        if (e.hp <= 0) continue;
        const dx = e.x - orb.x;
        const dy = e.y - orb.y;
        const d = Math.hypot(dx, dy);
        if (d < orb.r + e.r && d > 1e-5) {
          const nx = dx / d;
          const ny = dy / d;
          const overlap = orb.r + e.r - d;
          orb.x -= nx * overlap * 0.6;
          orb.y -= ny * overlap * 0.6;
          e.x += nx * overlap * 0.4;
          e.y += ny * overlap * 0.4;
          if (canHitPair(orb.id, e.id)) {
            setPairCd(orb.id, e.id, 6);
            if (hasMod(state, 'LINK_ARC')) e.linked = true;
            const kb = orb.kind === 'ghost' ? 270 : orb.kind === 'chime' ? 215 : 195;
            applyEnemyKnock(e, nx * kb, ny * kb);
            damageEnemy(e, 1, orb.kind, orb.x, orb.y);
            const dot = orb.vx * nx + orb.vy * ny;
            if (dot > 0) {
              orb.vx = (orb.vx - 1.75 * dot * nx) * 0.9;
              orb.vy = (orb.vy - 1.75 * dot * ny) * 0.9;
            }
          }
        }
      }
    }

    // 6. Enemy vs Enemy domino collisions
    for (let i = 0; i < state.enemies.length; i++) {
      const a = state.enemies[i];
      if (a.hp <= 0) continue;
      for (let j = i + 1; j < state.enemies.length; j++) {
        const b = state.enemies[j];
        if (b.hp <= 0) continue;
        const dx = b.x - a.x;
        const dy = b.y - a.y;
        const d = Math.hypot(dx, dy);
        const minD = a.r + b.r;
        if (d < minD && d > 1e-5) {
          const nx = dx / d;
          const ny = dy / d;
          const overlap = minD - d;
          a.x -= nx * overlap * 0.5;
          a.y -= ny * overlap * 0.5;
          b.x += nx * overlap * 0.5;
          b.y += ny * overlap * 0.5;

          const relSpeed = Math.hypot(a.vx - b.vx, a.vy - b.vy);
          if (relSpeed >= 55 && canHitPair(a.id, b.id)) {
            setPairCd(a.id, b.id, 8);
            const mx = (a.x + b.x) / 2;
            const my = (a.y + b.y) / 2;
            state.stats.dominoHits += 1;
            pushEvent({ type: 'enemy_collision', aId: a.id, bId: b.id, x: mx, y: my });

            const p = (a.vx - b.vx) * nx + (a.vy - b.vy) * ny;
            if (p > 0) {
              a.vx -= p * 0.85 * nx;
              a.vy -= p * 0.85 * ny;
              b.vx += p * 0.85 * nx;
              b.vy += p * 0.85 * ny;
            }

            const fuse = hasMod(state, 'DOMINO_FUSE');
            const dominoDmg = fuse ? 2 : 1;
            damageEnemy(a, dominoDmg, fuse ? 'DOMINO_FUSE' : 'domino', mx, my);
            damageEnemy(b, dominoDmg, fuse ? 'DOMINO_FUSE' : 'domino', mx, my);

            if (fuse) {
              emitMod('DOMINO_FUSE', 'DOMINO!', mx, my);
              pushEvent({ type: 'shockwave', x: mx, y: my, r: 84, modId: 'DOMINO_FUSE' });
              for (const c of state.enemies) {
                if (c.hp <= 0 || c.id === a.id || c.id === b.id) continue;
                if (hypot(c.x - mx, c.y - my) <= 84 + c.r) {
                  damageEnemy(c, 1, 'DOMINO_FUSE', c.x, c.y);
                }
              }
            }
          }
        }
      }
    }

    state.player.vx *= ARENA.strikerDrag;
    state.player.vy *= ARENA.strikerDrag;

    const activeOrbs = orbs.filter((o) => o.life > 0);
    if (step % 3 === 0) {
      frames.push(snapshotFrame(state, activeOrbs));
    }

    const pSpeed = Math.hypot(state.player.vx, state.player.vy);
    const anyOrbMoving = activeOrbs.length > 0;
    const anyBumperDrifting = state.obstacles.some((o) => o.drifting);
    const anyEnemyMoving = state.enemies.some((e) => e.hp > 0 && Math.hypot(e.vx, e.vy) >= 18);
    if (pSpeed < ARENA.minSpeed && !anyOrbMoving && !anyBumperDrifting && !anyEnemyMoving) {
      break;
    }
  }

  // Stop residual player & drifting bumper velocities cleanly
  state.player.vx = 0;
  state.player.vy = 0;
  for (const obs of state.obstacles) {
    obs.vx = 0;
    obs.vy = 0;
    obs.drifting = false;
  }

  // --- ON REST triggers ---

  // BOOMERANG_REST: reel back a short arc toward launch origin, sweeping nearby foes along the line
  if (hasMod(state, 'BOOMERANG_REST')) {
    const dx = startX - state.player.x;
    const dy = startY - state.player.y;
    const dist = Math.hypot(dx, dy);
    if (dist >= 24) {
      const reelDist = clamp(dist * 0.34, 42, 108);
      const rn = normalize(dx, dy);
      const fromX = state.player.x;
      const fromY = state.player.y;
      const toX = clamp(fromX + rn.x * reelDist, state.player.r + 8, ARENA.width - state.player.r - 8);
      const toY = clamp(fromY + rn.y * reelDist, state.player.r + 8, ARENA.height - state.player.r - 8);

      // Push arc motion across 4 crisp replay frames
      const swept = new Set();
      const perpX = -rn.y;
      const perpY = rn.x;
      const arcBulge = 16;
      for (let f = 1; f <= 4; f++) {
        const t = f / 4;
        const arc = Math.sin(t * Math.PI) * arcBulge;
        let nx = fromX + (toX - fromX) * t + perpX * arc;
        let ny = fromY + (toY - fromY) * t + perpY * arc;
        nx = clamp(nx, state.player.r + 8, ARENA.width - state.player.r - 8);
        ny = clamp(ny, state.player.r + 8, ARENA.height - state.player.r - 8);
        // Keep clear of solid obstacles
        for (const obs of state.obstacles) {
          const odx = nx - obs.x;
          const ody = ny - obs.y;
          const od = Math.hypot(odx, ody);
          if (od < state.player.r + obs.r + 2 && od > 1e-5) {
            nx = obs.x + (odx / od) * (state.player.r + obs.r + 2);
            ny = obs.y + (ody / od) * (state.player.r + obs.r + 2);
          }
        }
        state.player.x = nx;
        state.player.y = ny;
        checkChimes(state.player, 'boom', true);
        checkPedestals(state.player);
        for (const e of state.enemies) {
          if (e.hp <= 0 || swept.has(e.id)) continue;
          if (hypot(e.x - nx, e.y - ny) <= 58 + e.r) {
            swept.add(e.id);
            applyEnemyKnock(e, rn.x * 235, rn.y * 235);
            damageEnemy(e, 1, 'BOOMERANG_REST', e.x, e.y);
          }
        }
        frames.push(snapshotFrame(state, []));
      }
      pushEvent({ type: 'boomerang_arc', x1: fromX, y1: fromY, x2: state.player.x, y2: state.player.y });
      emitMod('BOOMERANG_REST', 'REEL!', state.player.x, state.player.y);
    }
  }

  // CUSHION_GUARD: ending a shot after 2+ wall bounces restores 1 temp guard ring (max 1 active, 2/stage)
  if (hasMod(state, 'CUSHION_GUARD') && wallBounces >= 2 && state.tempShields < 1 && (state.stageCushionProcs || 0) < 2) {
    state.tempShields += 1;
    state.stageCushionProcs = (state.stageCushionProcs || 0) + 1;
    pushEvent({ type: 'guard_gain', x: state.player.x, y: state.player.y, tempShields: state.tempShields });
    emitMod('CUSHION_GUARD', '+GUARD', state.player.x, state.player.y);
  }

  // ANCHOR_TETHER: yank tethered enemy toward striker
  if (tetherTargetId) {
    const t = state.enemies.find((e) => e.id === tetherTargetId && e.hp > 0);
    if (t) {
      const n = normalize(state.player.x - t.x, state.player.y - t.y);
      if (n.d > state.player.r + t.r + 6) {
        t.vx += n.x * Math.min(360, n.d * 2.1);
        t.vy += n.y * Math.min(360, n.d * 2.1);
        pushEvent({ type: 'pull', x: t.x, y: t.y, tx: state.player.x, ty: state.player.y });
        emitMod('ANCHOR_TETHER', 'YANK', t.x, t.y);
      }
      t.tethered = false;
    }
  }

  // MAGNETIC_REST: pull nearby enemies inward toward player
  if (hasMod(state, 'MAGNETIC_REST')) {
    const px = state.player.x;
    const py = state.player.y;
    let pulled = 0;
    for (const e of state.enemies) {
      if (e.hp <= 0) continue;
      const n = normalize(px - e.x, py - e.y);
      if (n.d <= 155 && n.d > state.player.r + e.r + 4) {
        e.vx += n.x * Math.min(310, 145 + (155 - n.d));
        e.vy += n.y * Math.min(310, 145 + (155 - n.d));
        pushEvent({ type: 'pull', x: e.x, y: e.y, tx: px, ty: py });
        pulled++;
      }
    }
    if (pulled > 0) emitMod('MAGNETIC_REST', 'PULL', px, py);
  }

  // REPULSOR_HALO: blast adjacent enemies outward into walls/hazards
  if (hasMod(state, 'REPULSOR_HALO')) {
    const px = state.player.x;
    const py = state.player.y;
    const nearby = state.enemies.filter((e) => e.hp > 0 && hypot(e.x - px, e.y - py) <= 125 + e.r);
    if (nearby.length > 0) {
      pushEvent({ type: 'shockwave', x: px, y: py, r: 125, modId: 'REPULSOR_HALO' });
      emitMod('REPULSOR_HALO', 'BLAST!', px, py);
      for (const e of nearby) {
        const n = normalize(e.x - px, e.y - py);
        applyEnemyKnock(e, n.x * 365, n.y * 365);
        pushEvent({ type: 'blast', x: e.x, y: e.y, dx: n.x, dy: n.y });
      }
    }
  }

  // Quick settle phase for rest-triggered pulls/blasts (max 70 substeps)
  if (state.enemies.some((e) => e.hp > 0 && Math.hypot(e.vx, e.vy) >= 12)) {
    for (let s = 0; s < 70; s++) {
      let moving = false;
      for (const e of state.enemies) {
        if (e.hp <= 0) continue;
        const spd = Math.hypot(e.vx, e.vy);
        if (spd < 10) { e.vx = 0; e.vy = 0; continue; }
        moving = true;
        applyBoostLanes(e, e.id, 18, 500);
        e.x += e.vx * ARENA.dt;
        e.y += e.vy * ARENA.dt;
        if (handlePockets(e, 'enemy')) continue;
        let wh = false;
        if (e.x - e.r < 0) { e.x = e.r; e.vx = Math.abs(e.vx) * 0.72; wh = true; }
        else if (e.x + e.r > ARENA.width) { e.x = ARENA.width - e.r; e.vx = -Math.abs(e.vx) * 0.72; wh = true; }
        if (e.y - e.r < 0) { e.y = e.r; e.vy = Math.abs(e.vy) * 0.72; wh = true; }
        else if (e.y + e.r > ARENA.height) { e.y = ARENA.height - e.r; e.vy = -Math.abs(e.vy) * 0.72; wh = true; }
        if (wh && spd >= 120) {
          damageEnemy(e, hasMod(state, 'SPIKE_WALLS') ? 2 : 1, hasMod(state, 'SPIKE_WALLS') ? 'SPIKE_WALLS' : 'wall_slam', e.x, e.y);
          if (hasMod(state, 'SPIKE_WALLS') && e.hp > 0) {
            e.stunned = true;
            emitMod('SPIKE_WALLS', 'STUN', e.x, e.y);
          }
        }
        const pdx = e.x - state.player.x;
        const pdy = e.y - state.player.y;
        const pd = Math.hypot(pdx, pdy);
        if (pd < e.r + state.player.r && pd > 1e-5) {
          const n = { x: pdx / pd, y: pdy / pd };
          e.x = state.player.x + n.x * (e.r + state.player.r + 1);
          e.y = state.player.y + n.y * (e.r + state.player.r + 1);
          e.vx *= -0.3;
          e.vy *= -0.3;
        }
        if (prevStaticTrail.length >= 2) checkStaticTrailJolt(e, prevStaticTrail);
        e.vx *= ARENA.enemyDrag;
        e.vy *= ARENA.enemyDrag;
      }
      for (let i = 0; i < state.enemies.length; i++) {
        const a = state.enemies[i];
        if (a.hp <= 0) continue;
        for (let j = i + 1; j < state.enemies.length; j++) {
          const b = state.enemies[j];
          if (b.hp <= 0) continue;
          const dx = b.x - a.x;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          if (d < a.r + b.r && d > 1e-5) {
            const nx = dx / d;
            const ny = dy / d;
            const ov = a.r + b.r - d;
            a.x -= nx * ov * 0.5;
            a.y -= ny * ov * 0.5;
            b.x += nx * ov * 0.5;
            b.y += ny * ov * 0.5;
            const rel = Math.hypot(a.vx - b.vx, a.vy - b.vy);
            if (rel >= 60 && canHitPair(a.id, b.id)) {
              setPairCd(a.id, b.id, 10);
              const mx = (a.x + b.x) / 2;
              const my = (a.y + b.y) / 2;
              state.stats.dominoHits += 1;
              pushEvent({ type: 'enemy_collision', aId: a.id, bId: b.id, x: mx, y: my });
              const fuse = hasMod(state, 'DOMINO_FUSE');
              damageEnemy(a, fuse ? 2 : 1, fuse ? 'DOMINO_FUSE' : 'domino', mx, my);
              damageEnemy(b, fuse ? 2 : 1, fuse ? 'DOMINO_FUSE' : 'domino', mx, my);
              if (fuse) {
                emitMod('DOMINO_FUSE', 'DOMINO!', mx, my);
                pushEvent({ type: 'shockwave', x: mx, y: my, r: 80, modId: 'DOMINO_FUSE' });
                for (const c of state.enemies) {
                  if (c.hp <= 0 || c.id === a.id || c.id === b.id) continue;
                  if (hypot(c.x - mx, c.y - my) <= 80 + c.r) {
                    damageEnemy(c, 1, 'DOMINO_FUSE', c.x, c.y);
                  }
                }
              }
              a.vx *= -0.25; a.vy *= -0.25;
              b.vx *= -0.25; b.vy *= -0.25;
            }
          }
        }
      }
      if (s % 4 === 0) frames.push(snapshotFrame(state, []));
      if (!moving) break;
    }
  }

  for (const e of state.enemies) {
    e.vx = 0;
    e.vy = 0;
  }

  state.enemies = state.enemies.filter((e) => e.hp > 0);
  if (turnStats.chain > state.stats.bestChain) state.stats.bestChain = turnStats.chain;

  if (hasMod(state, 'STATIC_TRAIL')) {
    newStaticTrail.push({ x: state.player.x, y: state.player.y });
    state.staticTrail = newStaticTrail;
  } else {
    state.staticTrail = [];
  }

  frames.push(snapshotFrame(state, []));

  // Check stage clear before enemy turn!
  if (state.enemies.length === 0) {
    pushEvent({ type: 'stage_clear', stage: state.stage });
    if (!state.encore && state.stage >= state.totalStages) {
      state.phase = 'victory';
      pushEvent({ type: 'victory' });
    } else {
      enterDraftOrRoute(state, pushEvent);
    }
    return { state, events, frames, turnStats };
  }

  // --- Enemy turn ---
  pushEvent({ type: 'enemy_turn_start' });

  const damagePlayer = (amount, sourceId, x, y) => {
    for (let i = 0; i < amount; i++) {
      if (state.tempShields > 0) {
        state.tempShields -= 1;
      } else {
        state.shields -= 1;
        if (state.cozyMode && state.shields < 1) {
          state.shields = 1;
        }
      }
      state.stats.damageTaken += 1;
    }
    pushEvent({
      type: 'player_hurt',
      amount,
      sourceId,
      x,
      y,
      shields: state.shields,
      tempShields: state.tempShields,
      cozy: Boolean(state.cozyMode),
    });
  };

  for (const e of state.enemies.slice()) {
    if (e.hp <= 0) continue;
    const intent = e.intent;
    if (!intent) continue;

    if (intent.stunned || intent.type === 'stunned') {
      e.stunned = false;
      continue;
    }

    if (intent.type === 'step') {
      const oldX = e.x;
      const oldY = e.y;
      e.x = intent.targetX;
      e.y = intent.targetY;
      checkStaticTrailJolt(e, state.staticTrail);
      if (e.hp <= 0) continue;

      pushEvent({ type: 'enemy_move', enemyId: e.id, fromX: oldX, fromY: oldY, toX: e.x, toY: e.y });

      if (hypot(e.x - state.player.x, e.y - state.player.y) <= e.r + state.player.r + 16) {
        damagePlayer(1, e.id, state.player.x, state.player.y);
      }
    } else if (intent.type === 'charge' || intent.type === 'boss_charge') {
      const ox = e.x;
      const oy = e.y;
      const ray = castLaserRay(
        state,
        ox,
        oy,
        intent.dirX,
        intent.dirY,
        intent.dashLen ?? (intent.type === 'boss_charge' ? 215 : 180),
        e.id
      );
      const hitPlayerDist = rayCircleIntersect(ox, oy, intent.dirX, intent.dirY, state.player.x, state.player.y, state.player.r + e.r * 0.72, ray.dist);
      const finalDist = Math.max(0, ray.dist - e.r);
      e.x = clamp(ox + intent.dirX * finalDist, e.r + 4, ARENA.width - e.r - 4);
      e.y = clamp(oy + intent.dirY * finalDist, e.r + 4, ARENA.height - e.r - 4);
      pushEvent({ type: 'enemy_dash', enemyId: e.id, fromX: ox, fromY: oy, toX: e.x, toY: e.y });
      if (hitPlayerDist !== null) {
        damagePlayer(1, e.id, state.player.x, state.player.y);
      }
      checkStaticTrailJolt(e, state.staticTrail);
      if (ray.blocker.kind === 'decoy') {
        pushEvent({ type: 'enemy_blocked_decoy', enemyId: e.id, x: e.x, y: e.y });
      }
    } else if (intent.type === 'laser') {
      const ray = castLaserRay(state, e.x, e.y, intent.dirX, intent.dirY, 640, e.id);
      const hitPlayer = rayCircleIntersect(e.x, e.y, intent.dirX, intent.dirY, state.player.x, state.player.y, state.player.r, ray.dist);
      pushEvent({
        type: 'enemy_laser',
        enemyId: e.id,
        fromX: e.x,
        fromY: e.y,
        toX: ray.endX,
        toY: ray.endY,
        hitPlayer: hitPlayer !== null,
      });
      if (hitPlayer !== null) {
        damagePlayer(1, e.id, state.player.x, state.player.y);
      } else if (ray.blocker.kind === 'enemy' && ray.blocker.id) {
        const victim = state.enemies.find((x) => x.id === ray.blocker.id && x.hp > 0);
        if (victim) damageEnemy(victim, 1, 'friendly_fire', ray.endX, ray.endY);
      }
      if (e.type === 'boss' && intent.summon) {
        const sx = clamp(e.x + (state.stageTurn % 2 === 0 ? -70 : 70), 42, ARENA.width - 42);
        const sy = clamp(e.y + 52, 60, 320);
        const minion = createEnemy(state, 'stepper', sx, sy, 1, true);
        state.enemies.push(minion);
        pushEvent({ type: 'enemy_split', enemyId: minion.id, x: sx, y: sy });
      }
    } else if (intent.type === 'radial' && intent.rays) {
      let hurt = false;
      for (const rSpec of intent.rays) {
        const ray = castLaserRay(state, e.x, e.y, rSpec.dirX, rSpec.dirY, 520, e.id);
        const hitP = rayCircleIntersect(e.x, e.y, rSpec.dirX, rSpec.dirY, state.player.x, state.player.y, state.player.r, ray.dist);
        pushEvent({
          type: 'enemy_radial',
          enemyId: e.id,
          fromX: e.x,
          fromY: e.y,
          toX: ray.endX,
          toY: ray.endY,
          hitPlayer: hitP !== null,
        });
        if (hitP !== null) hurt = true;
      }
      if (hurt) damagePlayer(1, e.id, state.player.x, state.player.y);
    }
  }

  // Gentle Overtime closing pulse if a stage drags past 16 turns
  if (state.stageTurn >= 17 && state.enemies.some((e) => e.hp > 0)) {
    pushEvent({ type: 'stage_overtime', stageTurn: state.stageTurn, x: state.player.x, y: state.player.y });
    if (!state.cozyMode) {
      damagePlayer(1, 'overtime', state.player.x, state.player.y);
    }
  }

  if (state.enemies.some((e) => e.hp > 0 && e.type === 'boss')) {
    state.bossPhaseTick += 1;
  }

  // Decay temp obstacles, decoys, and gravity wells after enemy turn
  state.obstacles = state.obstacles.filter((o) => {
    if (!o.temp) return true;
    o.ttl -= 1;
    return o.ttl > 0;
  });
  state.decoys = state.decoys.filter((d) => {
    d.ttl -= 1;
    return d.ttl > 0;
  });
  state.gravityWells = state.gravityWells.filter((w) => {
    w.ttl -= 1;
    return w.ttl > 0;
  });

  state.enemies = state.enemies.filter((e) => e.hp > 0);
  for (const e of state.enemies) {
    e.vx = 0;
    e.vy = 0;
  }
  frames.push(snapshotFrame(state, []));

  if (!state.cozyMode && state.shields <= 0) {
    state.shields = 0;
    state.phase = 'game_over';
    pushEvent({ type: 'game_over' });
  } else if (state.enemies.length === 0) {
    pushEvent({ type: 'stage_clear', stage: state.stage });
    if (!state.encore && state.stage >= state.totalStages) {
      state.phase = 'victory';
      pushEvent({ type: 'victory' });
    } else {
      enterDraftOrRoute(state, pushEvent);
    }
  } else {
    computeIntents(state);
  }

  return { state, events, frames, turnStats };
}
