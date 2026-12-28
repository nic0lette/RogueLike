import { createRng } from '../../core/juice';
import { MAX_SHOT_SECONDS, SlingSim } from './SlingGame';
import { TOTAL_ROOMS } from './rooms';
import { SLING_UPGRADE_IDS } from './upgrades';

export interface SlingSimResult {
  won: boolean;
  roomsCleared: number;
  totalRooms: number;
  defeatedCount: number;
  turns: number;
  maxShotSeconds: number;
  nanFound: boolean;
  softlock: boolean;
  error?: string;
}

export interface SlingUpgradeCheck {
  upgradeId: string;
  ok: boolean;
  result: SlingSimResult;
}

export function simulateSling(seed: number, forcedUpgrades?: string[]): SlingSimResult {
  const botRng = createRng((seed ^ 0xa5a5a5a5) >>> 0);
  let won = false;
  let offeredChoices: string[] = [];

  const sim = new SlingSim({
    onOfferUpgrades: (choices) => {
      offeredChoices = choices.map((c) => c.id);
    },
    onRunEnd: (didWin) => {
      won = didWin;
    },
  });

  try {
    sim.startNewRun(seed);
    if (forcedUpgrades && forcedUpgrades.length > 0) {
      for (const id of forcedUpgrades) {
        sim.forceAddUpgrade(id);
      }
    }

    const dt = 1 / 60;
    const maxTotalTicks = 60 * 60 * 6; // 6 simulated minutes hard cap
    const maxTurns = 120;
    let ticks = 0;
    let nanFound = false;
    let softlock = false;

    while (sim.phase !== 'ended' && ticks < maxTotalTicks && sim.turns <= maxTurns) {
      if (sim.phase === 'aim') {
        const alive = sim.livingEnemies();
        if (alive.length === 0) {
          sim.step(dt);
          ticks++;
          continue;
        }
        // Pick nearest or random living enemy, occasionally bounce a slight angle
        const target = botRng.chance(0.75)
          ? alive.reduce((best, e) => {
              const db = Math.hypot(best.x - sim.player.x, best.y - sim.player.y);
              const de = Math.hypot(e.x - sim.player.x, e.y - sim.player.y);
              return de < db ? e : best;
            }, alive[0])
          : botRng.pick(alive);

        const baseAngle = Math.atan2(target.y - sim.player.y, target.x - sim.player.x);
        const jitter = botRng.range(-0.18, 0.18);
        const angle = baseAngle + jitter;
        const power = botRng.range(0.68, 1.0);
        sim.launchShot(Math.cos(angle), Math.sin(angle), power);
      } else if (sim.phase === 'offer') {
        const pick = offeredChoices.length > 0 ? botRng.pick(offeredChoices) : SLING_UPGRADE_IDS[0];
        offeredChoices = [];
        sim.applyUpgrade(pick);
      } else {
        sim.step(dt);
      }

      if (sim.hasNaN()) {
        nanFound = true;
        break;
      }

      if (sim.phase === 'shot' && sim.shotTime > MAX_SHOT_SECONDS + 0.5) {
        softlock = true;
        break;
      }

      ticks++;
    }

    if (sim.phase !== 'ended' && (ticks >= maxTotalTicks || sim.turns > maxTurns)) {
      softlock = true;
    }

    return {
      won,
      roomsCleared: won ? TOTAL_ROOMS : sim.roomIndex,
      totalRooms: TOTAL_ROOMS,
      defeatedCount: sim.defeatedCount,
      turns: sim.turns,
      maxShotSeconds: Number(sim.maxShotSeconds.toFixed(3)),
      nanFound,
      softlock,
    };
  } catch (err) {
    return {
      won: false,
      roomsCleared: sim.roomIndex,
      totalRooms: TOTAL_ROOMS,
      defeatedCount: sim.defeatedCount,
      turns: sim.turns,
      maxShotSeconds: Number(sim.maxShotSeconds.toFixed(3)),
      nanFound: false,
      softlock: true,
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export function verifySlingUpgrades(): { allOk: boolean; checks: SlingUpgradeCheck[] } {
  const checks: SlingUpgradeCheck[] = [];
  for (let i = 0; i < SLING_UPGRADE_IDS.length; i++) {
    const id = SLING_UPGRADE_IDS[i];
    const result = simulateSling(4200 + i * 37, [id]);
    const ok = !result.error && !result.nanFound && !result.softlock && result.defeatedCount > 0;
    checks.push({ upgradeId: id, ok, result });
  }
  return {
    allOk: checks.every((c) => c.ok),
    checks,
  };
}
