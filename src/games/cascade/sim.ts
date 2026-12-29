// Headless Monte Carlo simulation & upgrade verification harness for CASCADE.

import {
  applyGravityShift,
  CascadeSim,
  chooseRoute,
  createRun,
  findBestMove,
  getCell,
  getValidPlacements,
  hasRelic,
  pickUpgrade,
  placeTile,
  previewGravityShift,
  previewPlacement,
  type CascadeState,
  type ShiftDir,
} from './engine';
import {
  CASCADE_UPGRADES,
  getBagCounts,
  RELICS,
  SHOP_TILES,
  TILE_MAP,
  type RelicId,
  type TileId,
} from './upgrades';

export interface SimReport {
  game: 'cascade';
  seeds: number;
  randomWinRate: number;
  smartWinRate: number;
  skillDelta: number;
  avgTurnsSmart: number;
  avgStageSmart: number;
  modTriggersPerTurn: number;
  maxChain: number;
  uniqueWinningMods: number;
  totalMods: number;
  crashes: number;
  softlocks: number;
  warnings: string[];
}

export interface UpgradeCheckResult {
  total: number;
  passed: number;
  failures: string[];
}

const MAX_TURNS_PER_RUN = 180;
const SHIFT_DIRS: readonly ShiftDir[] = ['up', 'right', 'down', 'left'];

function seededPickIndex(seedInt: number, salt: number, len: number): number {
  let h = (seedInt ^ Math.imul(salt + 1, 0x9e3779b1)) >>> 0;
  h = Math.imul(h ^ (h >>> 16), 0x85ebca6b) >>> 0;
  h = Math.imul(h ^ (h >>> 13), 0xc2b2ae35) >>> 0;
  h = (h ^ (h >>> 16)) >>> 0;
  return h % len;
}

function chooseSmartDraftId(state: CascadeState): string {
  const opts = state.draftOptions;
  const ownedSet = new Set(state.ownedModIds);
  const bagCounts = getBagCounts(state.bag);
  let best = opts[0];
  let bestScore = -1;

  for (const opt of opts) {
    let sc = 10;
    if (opt.kind === 'relic') sc += 8;
    if (
      opt.id === 'AMPLIFIER_SEED' ||
      opt.id === 'OVERCLOCK_PUSH' ||
      opt.id === 'DOMINO_SHATTER' ||
      opt.id === 'RESONANCE_RING' ||
      opt.id === 'BATTERY_CARRY' ||
      opt.id === 'SYMMETRY_MIRROR' ||
      opt.id === 'WRAP_EDGES'
    ) {
      sc += 14;
    }
    if (
      opt.id === 'NOVA_RING' ||
      opt.id === 'BEAM_H' ||
      opt.id === 'BEAM_V' ||
      opt.id === 'CONDUIT' ||
      opt.id === 'PRISM' ||
      opt.id === 'MIRROR'
    ) {
      sc += 11;
    }
    if (opt.synergies) {
      for (const s of opt.synergies) {
        if (ownedSet.has(s)) sc += 8;
        if (bagCounts[s] > 0) sc += 3;
      }
    }
    if (sc > bestScore) {
      bestScore = sc;
      best = opt;
    }
  }
  return best.id;
}

function chooseBestShiftDir(state: CascadeState): { dir: ShiftDir; score: number } | null {
  let best: { dir: ShiftDir; score: number } | null = null;
  for (const dir of SHIFT_DIRS) {
    const pv = previewGravityShift(state, dir);
    if (!pv.valid) continue;
    const sc = pv.totalKills * 150 + pv.totalDamage * 24 + pv.chainCount * 10 + pv.moves.length * 4;
    if (!best || sc > best.score) {
      best = { dir, score: sc };
    }
  }
  return best;
}

function runSingleGame(seed: string, mode: 'random' | 'smart', seedInt: number) {
  let state = createRun(seed, false);
  let steps = 0;
  let crashed = false;
  let softlocked = false;

  try {
    while (state.phase === 'play' || state.phase === 'draft' || state.phase === 'route') {
      steps += 1;
      if (steps > MAX_TURNS_PER_RUN * 2 + 40 || state.stats.totalTurns > MAX_TURNS_PER_RUN) {
        softlocked = true;
        break;
      }

      if (state.phase === 'draft') {
        if (!state.draftOptions.length) {
          softlocked = true;
          break;
        }
        const pickId =
          mode === 'smart'
            ? chooseSmartDraftId(state)
            : state.draftOptions[seededPickIndex(seedInt, steps + 777, state.draftOptions.length)].id;
        const res = pickUpgrade(state, pickId, false);
        if (!res.ok) {
          softlocked = true;
          break;
        }
        state = res.state;
        continue;
      }

      if (state.phase === 'route') {
        if (!state.routeOptions.length) {
          softlocked = true;
          break;
        }
        let routeId: string;
        if (mode === 'smart') {
          const trimOpt = state.routeOptions.find((r) => r.id === 'trim_tune');
          const ampOpt = state.routeOptions.find((r) => r.id === 'amp_cross');
          routeId =
            trimOpt && state.bag.length >= 9
              ? trimOpt.id
              : ampOpt
              ? ampOpt.id
              : state.routeOptions[0].id;
        } else {
          routeId = state.routeOptions[seededPickIndex(seedInt, steps + 333, state.routeOptions.length)].id;
        }
        const res = chooseRoute(state, routeId);
        if (!res.ok) {
          softlocked = true;
          break;
        }
        state = res.state;
        continue;
      }

      if (mode === 'smart' && hasRelic(state, 'GRAVITY_SHIFT') && !state.shiftUsedThisStage) {
        const tileCount = state.cells.filter((c) => c.kind === 'tile').length;
        const urgentThreat = state.cells.some((c) => c.kind === 'threat' && c.threat && c.threat.countdown <= 2);
        if (tileCount >= 3 || (tileCount >= 2 && urgentThreat)) {
          const bestShift = chooseBestShiftDir(state);
          if (bestShift && bestShift.score >= 25) {
            const shiftRes = applyGravityShift(state, bestShift.dir);
            if (shiftRes.ok) {
              state = shiftRes.state;
              continue;
            }
          }
        }
      }

      let handIndex = 0;
      let col = 0;
      let row = 0;
      if (mode === 'random') {
        const moves = getValidPlacements(state);
        if (!moves.length) {
          softlocked = true;
          break;
        }
        const mv = moves[seededPickIndex(seedInt, steps, moves.length)];
        handIndex = mv.handIndex;
        col = mv.col;
        row = mv.row;
      } else {
        const best = findBestMove(state);
        if (!best) {
          softlocked = true;
          break;
        }
        handIndex = best.move.handIndex;
        col = best.move.col;
        row = best.move.row;
      }

      const res = placeTile(state, handIndex, col, row);
      if (!res.ok) {
        softlocked = true;
        break;
      }
      state = res.state;
    }
  } catch {
    crashed = true;
  }

  return {
    won: state.phase === 'won',
    stage: state.phase === 'won' ? state.totalStages : state.stage,
    turns: state.stats.totalTurns,
    modTriggers: state.stats.totalModTriggers,
    maxChain: state.stats.bestChain,
    ownedModIds: state.ownedModIds.slice(),
    crashed,
    softlocked,
  };
}

export function runCascadeSims(seedCount: number): SimReport {
  const count = Math.max(1, Math.floor(seedCount));
  const randomResults = [];
  const smartResults = [];

  for (let i = 0; i < count; i++) {
    const seed = `CS${String(i + 1).padStart(4, '0')}`;
    randomResults.push(runSingleGame(seed, 'random', i + 1));
    smartResults.push(runSingleGame(seed, 'smart', i + 1));
  }

  const randWins = randomResults.filter((r) => r.won).length;
  const smartWins = smartResults.filter((r) => r.won).length;
  const randomWinRate = Number((randWins / count).toFixed(3));
  const smartWinRate = Number((smartWins / count).toFixed(3));
  const skillDelta = Number((smartWinRate - randomWinRate).toFixed(3));

  const totalTurnsSmart = smartResults.reduce((s, r) => s + r.turns, 0);
  const totalStageSmart = smartResults.reduce((s, r) => s + r.stage, 0);
  const totalModTriggers = smartResults.reduce((s, r) => s + r.modTriggers, 0);
  const maxChain = smartResults.reduce((m, r) => Math.max(m, r.maxChain), 0);
  const crashes =
    randomResults.filter((r) => r.crashed).length + smartResults.filter((r) => r.crashed).length;
  const softlocks =
    randomResults.filter((r) => r.softlocked).length + smartResults.filter((r) => r.softlocked).length;

  const winMods = new Set<string>();
  for (const r of smartResults) {
    if (r.won) {
      for (const id of r.ownedModIds) winMods.add(id);
    }
  }

  const warnings: string[] = [];
  if (crashes > 0) warnings.push(`Detected ${crashes} crashes`);
  if (softlocks > 0) warnings.push(`Detected ${softlocks} softlocks`);
  if (skillDelta <= 0.1) warnings.push(`Low skill delta (${skillDelta})`);
  if (smartWinRate < 0.25) warnings.push(`Smart win rate low (${smartWinRate})`);
  if (smartWinRate > 0.96) warnings.push(`Smart win rate very high (${smartWinRate})`);

  return {
    game: 'cascade',
    seeds: count,
    randomWinRate,
    smartWinRate,
    skillDelta,
    avgTurnsSmart: Number((totalTurnsSmart / count).toFixed(1)),
    avgStageSmart: Number((totalStageSmart / count).toFixed(2)),
    modTriggersPerTurn: Number((totalModTriggers / Math.max(1, totalTurnsSmart)).toFixed(2)),
    maxChain,
    uniqueWinningMods: winMods.size,
    totalMods: CASCADE_UPGRADES.length,
    crashes,
    softlocks,
    warnings,
  };
}

// ── Clean deterministic board builder for upgrade verification ────────────────

function makeBlankBoard(cols = 4, rows = 4): CascadeState {
  const st = createRun('TEST01', false);
  st.cols = cols;
  st.rows = rows;
  st.phase = 'play';
  st.relics = [];
  st.ownedModIds = [];
  st.hand = ['CROSS'];
  st.bag = ['CROSS', 'DIAG', 'ROW', 'COL'];
  st.cells = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      st.cells.push({ col: c, row: r, kind: 'empty', amp: false, tile: null, threat: null });
    }
  }
  return st;
}

function putTile(st: CascadeState, col: number, row: number, id: TileId, dur?: number): void {
  const cell = getCell(st, col, row)!;
  const def = TILE_MAP[id];
  cell.kind = 'tile';
  cell.tile = {
    uid: st.nextId++,
    id,
    durability: dur ?? def.durability,
    maxDurability: def.durability,
  };
}

function putThreat(
  st: CascadeState,
  col: number,
  row: number,
  hp = 10,
  cd = 5,
  variant: 'normal' | 'fast' | 'boss' | 'reflector' | 'linked' = 'normal',
  linkGroup?: number
): void {
  const cell = getCell(st, col, row)!;
  cell.kind = 'threat';
  cell.tile = null;
  cell.threat = {
    id: st.nextId++,
    hp,
    maxHp: hp,
    countdown: cd,
    resetCd: cd,
    fast: variant === 'fast',
    isBoss: variant === 'boss',
    variant,
    linkGroup,
  };
}

export function verifyCascadeUpgrades(): UpgradeCheckResult {
  const failures: string[] = [];
  const checked = new Set<string>();

  const assertMod = (id: string, ok: boolean, msg: string) => {
    checked.add(id);
    if (!ok) failures.push(`${id}: ${msg}`);
  };

  // Check catalog totals
  if (SHOP_TILES.length !== 10 || RELICS.length !== 14 || CASCADE_UPGRADES.length !== 24) {
    failures.push(`CATALOG: expected 10 tiles + 14 relics = 24, got ${SHOP_TILES.length}+${RELICS.length}=${CASCADE_UPGRADES.length}`);
  }

  // 1. PRISM
  {
    const st = makeBlankBoard();
    putTile(st, 1, 1, 'PRISM');
    putThreat(st, 2, 2, 10, 5);
    st.hand = ['ROW'];
    const res = placeTile(st, 0, 0, 1);
    assertMod('PRISM', res.ok && res.events.some((e) => e.type === 'modTrigger' && e.modId === 'PRISM') && res.totalDamage > 0, 'did not split incoming pulse into diagonal ray hitting threat');
  }

  // 2. MIRROR
  {
    const st = makeBlankBoard();
    putTile(st, 2, 1, 'MIRROR');
    putThreat(st, 2, 0, 10, 5);
    st.hand = ['ROW'];
    const res = placeTile(st, 0, 0, 1);
    assertMod('MIRROR', res.ok && res.events.some((e) => e.type === 'modTrigger' && e.modId === 'MIRROR') && res.totalDamage > 0, 'did not bounce incoming pulse');
  }

  // 3. MAGNET
  {
    const st = makeBlankBoard();
    putTile(st, 3, 1, 'CROSS');
    putThreat(st, 2, 2, 10, 5);
    st.hand = ['MAGNET'];
    const res = placeTile(st, 0, 1, 1);
    assertMod('MAGNET', res.ok && res.events.some((e) => e.type === 'tileMove' && e.fromCol === 3 && e.toCol === 2), 'did not pull friendly tile closer');
  }

  // 4. ECHO_SEED (zero false triggers on empty neighbors + EoT dmg & preview!)
  {
    const stEmpty = makeBlankBoard();
    putThreat(stEmpty, 3, 3, 10, 5);
    stEmpty.hand = ['ECHO_SEED'];
    const resEmpty = placeTile(stEmpty, 0, 0, 0);
    const falseTrigger = resEmpty.events.some((e) => e.type === 'modTrigger' && e.modId === 'ECHO_SEED');

    const stHit = makeBlankBoard();
    putThreat(stHit, 1, 0, 10, 5);
    stHit.hand = ['ECHO_SEED'];
    const pv = previewPlacement(stHit, 0, 0, 0);
    const resHit = placeTile(stHit, 0, 0, 0);
    const hitTrigger = resHit.events.some((e) => e.type === 'modTrigger' && e.modId === 'ECHO_SEED');
    const pvHasEot = pv.segments.some((s) => s.isEot && s.source === 'echo');
    assertMod(
      'ECHO_SEED',
      !falseTrigger && hitTrigger && pvHasEot && pv.totalDamage >= 2,
      `falseTrigger=${falseTrigger}, hitTrigger=${hitTrigger}, pvHasEot=${pvHasEot}, pvDmg=${pv.totalDamage}`
    );
  }

  // 5 & 6. FREEZE_RING !== NOVA_RING
  {
    const freezeDef = TILE_MAP.FREEZE_RING;
    const novaDef = TILE_MAP.NOVA_RING;
    const stF = makeBlankBoard();
    putThreat(stF, 1, 0, 10, 3);
    stF.hand = ['FREEZE_RING'];
    const resF = placeTile(stF, 0, 0, 0);
    const delayed = resF.events.some((e) => e.type === 'threatHit' && e.delayed);
    assertMod('FREEZE_RING', freezeDef.durability === 3 && delayed, 'expected dur 3 and +1 CD delay');

    const stN = makeBlankBoard();
    putThreat(stN, 1, 0, 10, 3);
    stN.hand = ['NOVA_RING'];
    const resN = placeTile(stN, 0, 0, 0);
    const novaNotSame =
      novaDef.durability === 4 &&
      novaDef.flatDmgBonus === 1 &&
      (novaDef.durability !== freezeDef.durability || novaDef.flatDmgBonus !== freezeDef.flatDmgBonus);
    assertMod('NOVA_RING', novaNotSame && resN.totalDamage === 2 && !resN.events.some((e) => e.type === 'threatHit' && e.delayed), `expected dur=4 flat=+1 dmg=2 distinct from FREEZE_RING, got dmg=${resN.totalDamage}`);
  }

  // 7. SPLITTER (+ stacking with DECAY_BURST verified under DECAY_BURST too!)
  {
    const st = makeBlankBoard();
    putTile(st, 1, 1, 'SPLITTER', 2);
    putThreat(st, 1, 0, 10, 5);
    st.hand = ['CROSS'];
    const res = placeTile(st, 0, 1, 1);
    const blastHit = res.events.find((e) => e.type === 'threatHit' && e.source === 'shatter');
    assertMod('SPLITTER', Boolean(blastHit && blastHit.type === 'threatHit' && blastHit.dmg === 2), 'did not blast orthogonal threat for 2 dmg on replace');
  }

  // 8. BEAM_H
  {
    const st = makeBlankBoard();
    putThreat(st, 1, 1, 10, 5);
    putThreat(st, 2, 1, 10, 5);
    st.hand = ['BEAM_H'];
    const res = placeTile(st, 0, 0, 1);
    const hits = res.events.filter((e) => e.type === 'threatHit').length;
    assertMod('BEAM_H', hits === 2, `expected piercing row to hit 2 threats, hit ${hits}`);
  }

  // 9. BEAM_V
  {
    const st = makeBlankBoard();
    putThreat(st, 1, 1, 10, 5);
    putThreat(st, 1, 2, 10, 5);
    st.hand = ['BEAM_V'];
    const res = placeTile(st, 0, 1, 0);
    const hits = res.events.filter((e) => e.type === 'threatHit').length;
    assertMod('BEAM_V', hits === 2, `expected piercing col to hit 2 threats, hit ${hits}`);
  }

  // 10. CONDUIT
  {
    const st = makeBlankBoard();
    putTile(st, 1, 1, 'CONDUIT');
    putThreat(st, 2, 1, 10, 5);
    st.hand = ['ROW'];
    const res = placeTile(st, 0, 0, 1);
    assertMod('CONDUIT', res.events.some((e) => e.type === 'modTrigger' && e.modId === 'CONDUIT') && res.totalDamage >= 3, `expected relay +1 dmg, got ${res.totalDamage}`);
  }

  // 11. WRAP_EDGES
  {
    const st = makeBlankBoard();
    st.relics = ['WRAP_EDGES'];
    putThreat(st, 3, 1, 10, 5);
    st.hand = ['ROW'];
    const res = placeTile(st, 0, 0, 1);
    assertMod('WRAP_EDGES', res.events.some((e) => e.type === 'pulse' && e.wrapped) && res.totalDamage >= 1, 'did not wrap row beam across edge');
  }

  // 12. CORNER_ECHO
  {
    const st = makeBlankBoard();
    st.relics = ['CORNER_ECHO'];
    putTile(st, 0, 0, 'CROSS');
    putThreat(st, 1, 1, 10, 5);
    st.hand = ['ROW'];
    const res = placeTile(st, 0, 2, 0);
    assertMod('CORNER_ECHO', res.events.some((e) => e.type === 'modTrigger' && e.modId === 'CORNER_ECHO'), 'did not trigger corner inward diagonal echo');
  }

  // 13. DOMINO_SHATTER
  {
    const st = makeBlankBoard();
    st.relics = ['DOMINO_SHATTER'];
    putThreat(st, 1, 1, 1, 5);
    putThreat(st, 2, 1, 10, 5);
    st.hand = ['CROSS'];
    const res = placeTile(st, 0, 0, 1);
    assertMod('DOMINO_SHATTER', res.events.some((e) => e.type === 'modTrigger' && e.modId === 'DOMINO_SHATTER') && res.totalDamage >= 3, 'did not fire shatter blast on kill');
  }

  // 14. CONDUCTOR_GAP
  {
    const st = makeBlankBoard();
    st.relics = ['CONDUCTOR_GAP'];
    putThreat(st, 2, 1, 10, 5);
    st.hand = ['CROSS'];
    const res = placeTile(st, 0, 0, 1);
    assertMod('CONDUCTOR_GAP', res.events.some((e) => e.type === 'modTrigger' && e.modId === 'CONDUCTOR_GAP') && res.totalDamage >= 1, 'did not leap 1 empty cell');
  }

  // 15. RESONANCE_RING
  {
    const st = makeBlankBoard();
    st.relics = ['RESONANCE_RING'];
    putTile(st, 1, 1, 'CROSS');
    putTile(st, 2, 1, 'CROSS');
    putThreat(st, 3, 3, 10, 5);
    st.hand = ['ROW'];
    const res = placeTile(st, 0, 0, 1);
    assertMod('RESONANCE_RING', res.events.some((e) => e.type === 'modTrigger' && e.modId === 'RESONANCE_RING'), 'did not splash threats at chain ×3');
  }

  // 16. SYMMETRY_MIRROR
  {
    const st = makeBlankBoard();
    st.relics = ['SYMMETRY_MIRROR'];
    putThreat(st, 3, 1, 10, 5);
    st.hand = ['CROSS'];
    const res = placeTile(st, 0, 0, 0);
    assertMod('SYMMETRY_MIRROR', res.events.some((e) => e.type === 'modTrigger' && e.modId === 'SYMMETRY_MIRROR') && res.totalDamage >= 1, 'did not fire ghost copy at mirrored column');
  }

  // 17. OVERCLOCK_PUSH
  {
    const st = makeBlankBoard();
    st.relics = ['OVERCLOCK_PUSH'];
    putTile(st, 1, 1, 'ROW');
    putThreat(st, 3, 1, 10, 5);
    st.hand = ['COL'];
    const res = placeTile(st, 0, 1, 1);
    assertMod('OVERCLOCK_PUSH', res.events.some((e) => e.type === 'modTrigger' && e.modId === 'OVERCLOCK_PUSH') && res.totalDamage >= 1, 'did not fire old tile before replace');
  }

  // 18. BLOOM_PAIR
  {
    const st = makeBlankBoard();
    st.relics = ['BLOOM_PAIR'];
    putTile(st, 1, 1, 'CROSS', 3);
    putThreat(st, 3, 3, 10, 5);
    st.hand = ['CROSS'];
    const res = placeTile(st, 0, 2, 1);
    const placedCell = getCell(res.state, 2, 1);
    assertMod('BLOOM_PAIR', res.events.some((e) => e.type === 'modTrigger' && e.modId === 'BLOOM_PAIR') && (placedCell?.tile?.durability ?? 0) === 5, 'did not boost adjacent identical tile durability');
  }

  // 19. STARTER_SPARK
  {
    const sim = new CascadeSim('SPARK1', false);
    sim.state.relics = ['STARTER_SPARK'];
    sim.state.draftOptions = [];
    // Clear via placing or verify via stage setup by triggering route
    sim.state.phase = 'route';
    sim.state.routeOptions = [{ id: 'amp_cross', title: 'Amp', tag: 'AMP', accent: 'gold', icon: 'amp', rewardLabel: '', description: '' }];
    sim.chooseRoute('amp_cross');
    const hasConduit = sim.state.cells.some((c) => c.kind === 'tile' && c.tile?.id === 'CONDUIT');
    assertMod('STARTER_SPARK', hasConduit, 'did not spawn free Conduit on stage start');
  }

  // 20. DECAY_BURST + SPLITTER 8-way 3-dmg Superburst stacking fix!
  {
    const st = makeBlankBoard();
    st.relics = ['DECAY_BURST'];
    putTile(st, 1, 1, 'SPLITTER', 2);
    putThreat(st, 0, 0, 10, 5); // Diagonal neighbor — ONLY hit by 8-way Superburst!
    putThreat(st, 1, 0, 10, 5); // Orthogonal neighbor
    st.hand = ['ROW'];
    const res = placeTile(st, 0, 1, 1);
    const diagHit = res.events.find((e) => e.type === 'threatHit' && e.col === 0 && e.row === 0 && e.source === 'superburst');
    const orthoHit = res.events.find((e) => e.type === 'threatHit' && e.col === 1 && e.row === 0 && e.source === 'superburst');
    assertMod(
      'DECAY_BURST',
      Boolean(
        diagHit && diagHit.type === 'threatHit' && diagHit.dmg === 3 &&
        orthoHit && orthoHit.type === 'threatHit' && orthoHit.dmg === 3 &&
        res.events.filter((e) => e.type === 'pulse' && e.superburst).length === 8
      ),
      'SPLITTER + DECAY_BURST did not stack into 8-way 3-dmg Superburst'
    );
  }

  // 21. BATTERY_CARRY
  {
    const st = makeBlankBoard();
    st.relics = ['BATTERY_CARRY'];
    putTile(st, 1, 0, 'ROW');
    putTile(st, 2, 0, 'ROW');
    putTile(st, 3, 0, 'COL');
    putTile(st, 3, 1, 'CROSS');
    putThreat(st, 0, 3, 20, 5);
    st.hand = ['ROW'];
    const res = placeTile(st, 0, 0, 0);
    assertMod('BATTERY_CARRY', Boolean(res.bonusAction && res.chain >= 5), `expected bonus action at chain>=5, got chain=${res.chain} bonus=${res.bonusAction}`);
  }

  // 22. GRAVITY_SHIFT (explicit player direction)
  {
    const st = makeBlankBoard();
    st.relics = ['GRAVITY_SHIFT'];
    putTile(st, 1, 1, 'CROSS');
    putThreat(st, 3, 1, 10, 5);
    const pvRight = previewGravityShift(st, 'right');
    const resRight = applyGravityShift(st, 'right');
    assertMod(
      'GRAVITY_SHIFT',
      pvRight.valid && resRight.ok && resRight.dir === 'right' && resRight.events.some((e) => e.type === 'tileMove' && e.toCol === 2 && e.toRow === 1) && resRight.totalDamage >= 1,
      'directional right shift did not slide tile to (2,1) and hit threat at (3,1)'
    );
  }

  // 23. STUN_CHAIN
  {
    const st = makeBlankBoard();
    st.relics = ['STUN_CHAIN'];
    putTile(st, 1, 1, 'CROSS');
    putTile(st, 2, 1, 'CROSS');
    putThreat(st, 3, 1, 10, 3);
    st.hand = ['ROW'];
    const res = placeTile(st, 0, 0, 1);
    assertMod('STUN_CHAIN', res.events.some((e) => e.type === 'modTrigger' && e.modId === 'STUN_CHAIN'), 'did not delay threat at chain >= 3');
  }

  // 24. AMPLIFIER_SEED
  {
    const st = makeBlankBoard();
    st.relics = ['AMPLIFIER_SEED'];
    getCell(st, 1, 1)!.amp = true;
    putThreat(st, 2, 1, 10, 5);
    st.hand = ['ROW'];
    const res = placeTile(st, 0, 0, 1);
    assertMod('AMPLIFIER_SEED', res.events.some((e) => e.type === 'modTrigger' && e.modId === 'AMPLIFIER_SEED') && res.totalDamage === 4, `expected (1+1)*2=4 dmg on ×2 cell, got ${res.totalDamage}`);
  }

  // Bonus checks for Reflector Seal, Linked Seal, and trim_tune route
  {
    const stRef = makeBlankBoard();
    putThreat(stRef, 2, 1, 10, 5, 'reflector');
    putThreat(stRef, 2, 2, 10, 5, 'normal');
    stRef.hand = ['ROW'];
    const resRef = placeTile(stRef, 0, 0, 1);
    const reflected = resRef.events.some((e) => e.type === 'reflect' && e.outDc === 0 && e.outDr === 1);
    const hitBelow = resRef.events.some((e) => e.type === 'threatHit' && e.col === 2 && e.row === 2);
    if (!reflected || !hitBelow) {
      failures.push('SEAL_REFLECTOR: did not bounce rightward pulse 90° CW downward into (2,2)');
    }

    const stLink = makeBlankBoard();
    putThreat(stLink, 1, 1, 10, 5, 'linked', 1);
    putThreat(stLink, 3, 3, 10, 5, 'linked', 1);
    stLink.hand = ['CROSS'];
    const resLink = placeTile(stLink, 0, 0, 1);
    const linkedDmg = resLink.events.some((e) => e.type === 'linkPulse' && e.toCol === 3 && e.toRow === 3 && e.dmg === 1);
    if (!linkedDmg) {
      failures.push('SEAL_LINKED: damaging one linked seal did not deal 1 resonance dmg to partner');
    }

    const simTrim = new CascadeSim('TRIM1', false);
    const startBagLen = simTrim.state.bag.length;
    simTrim.state.phase = 'route';
    simTrim.state.routeOptions = [{ id: 'trim_tune', title: 'Trim', tag: 'TRIM', accent: 'plum', icon: 'trim', rewardLabel: '', description: '' }];
    simTrim.chooseRoute('trim_tune');
    if (simTrim.state.bag.length !== startBagLen - 1) {
      failures.push(`ROUTE_TRIM_TUNE: expected bag length ${startBagLen - 1}, got ${simTrim.state.bag.length}`);
    }
  }

  return {
    total: 24,
    passed: checked.size - failures.filter((f) => checked.has(f.split(':')[0])).length,
    failures,
  };
}
