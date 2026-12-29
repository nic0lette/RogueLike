import { writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { runCascadeSims, verifyCascadeUpgrades } from '../src/games/cascade/sim';
import { runGlideSims, verifyGlideUpgrades } from '../src/games/glide/sim';
import { runLoopSims, verifyLoopUpgrades } from '../src/games/loop/sim';
import { runVectorSims, verifyVectorUpgrades } from '../src/games/vector/sim';

interface AnySimReport {
  game: string;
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
  [key: string]: unknown;
}

interface AnyUpgradeResult {
  total: number;
  passed: number;
  failures: string[];
}

function parseSeedsArg(): number {
  const arg = process.argv.find((a) => a.startsWith('--seeds='));
  if (arg) {
    const n = Number(arg.split('=')[1]);
    if (Number.isFinite(n) && n > 0) return Math.floor(n);
  }
  const pos = Number(process.argv[2]);
  if (Number.isFinite(pos) && pos > 0) return Math.floor(pos);
  return 100;
}

const seeds = parseSeedsArg();
const vectorSeeds = Math.min(seeds, 150);

console.log(`\nRunning unified simulation harness (${seeds} seeds/game, VECTOR capped at ${vectorSeeds})...\n`);

const suites: Array<{
  name: string;
  verify: () => AnyUpgradeResult;
  run: () => AnySimReport;
}> = [
  { name: 'VECTOR', verify: verifyVectorUpgrades, run: () => runVectorSims(vectorSeeds) as unknown as AnySimReport },
  { name: 'GLIDE', verify: verifyGlideUpgrades, run: () => runGlideSims(seeds) as unknown as AnySimReport },
  { name: 'CASCADE', verify: verifyCascadeUpgrades, run: () => runCascadeSims(seeds) as unknown as AnySimReport },
  { name: 'LOOP', verify: verifyLoopUpgrades, run: () => runLoopSims(seeds) as unknown as AnySimReport },
];

const results: AnySimReport[] = [];
const upgradeChecks: Record<string, AnyUpgradeResult> = {};
let hardFailed = false;

for (const s of suites) {
  const t0 = Date.now();
  const upg = s.verify();
  upgradeChecks[s.name.toLowerCase()] = upg;
  const rep = s.run();
  const elapsedMs = Date.now() - t0;
  rep.elapsedMs = elapsedMs;
  results.push(rep);

  console.log(
    `[${s.name}] Upgrades ${upg.passed}/${upg.total} | Smart ${(rep.smartWinRate * 100).toFixed(1)}% | Random ${(rep.randomWinRate * 100).toFixed(1)}% | ` +
      `Skill +${(rep.skillDelta * 100).toFixed(1)}% | AvgTurns ${rep.avgTurnsSmart.toFixed(1)} | ModTrig ${rep.modTriggersPerTurn.toFixed(2)} | ` +
      `MaxChain ${rep.maxChain} | WinMods ${rep.uniqueWinningMods}/${rep.totalMods} | Crashes ${rep.crashes} | Softlocks ${rep.softlocks} (${elapsedMs}ms)`
  );

  if (upg.passed !== upg.total || upg.failures.length > 0) {
    console.error(`  FAIL upgrade checks in ${s.name}:`, upg.failures);
    hardFailed = true;
  }
  if (rep.crashes > 0) {
    console.error(`  FAIL crashes in ${s.name}: ${rep.crashes}`);
    hardFailed = true;
  }
  if (rep.softlocks > 0) {
    console.warn(`  WARN softlocks in ${s.name}: ${rep.softlocks}`);
  }
  if (typeof rep.maxShotSeconds === 'number' && rep.maxShotSeconds > 5.05) {
    console.error(`  FAIL VECTOR maxShotSeconds exceeded cap: ${rep.maxShotSeconds}`);
    hardFailed = true;
  }
  if (typeof rep.unreachableRooms === 'number' && rep.unreachableRooms > 0) {
    console.error(`  FAIL GLIDE unreachableRooms: ${rep.unreachableRooms}`);
    hardFailed = true;
  }
  if (typeof rep.previewParityErrors === 'number' && rep.previewParityErrors > 0) {
    console.error(`  FAIL GLIDE previewParityErrors: ${rep.previewParityErrors}`);
    hardFailed = true;
  }
  if (rep.displacementBugFixed === false) {
    console.error(`  FAIL LOOP displacementBugFixed is false`);
    hardFailed = true;
  }
  if (rep.warnings && rep.warnings.length > 0) {
    console.warn(`  Warnings (${s.name}): ${rep.warnings.slice(0, 5).join(' | ')}`);
  }
}

console.log('\n=== UNIFIED ROGUELIKE LAB — SIMULATION SUMMARY ===\n');
console.log('| Game | Seeds | Random Win | Smart Win | Skill Delta | Avg Turns | Avg Stage | Mod Trig/Turn | Max Chain | Win Mods | Upgrades | Crashes/Soft |');
console.log('|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|');
for (const r of results) {
  const upg = upgradeChecks[r.game.toLowerCase()];
  console.log(
    `| ${r.game.toUpperCase()} | ${r.seeds} | ${(r.randomWinRate * 100).toFixed(1)}% | ${(r.smartWinRate * 100).toFixed(1)}% | ` +
      `+${(r.skillDelta * 100).toFixed(1)}% | ${r.avgTurnsSmart.toFixed(1)} | ${r.avgStageSmart.toFixed(2)} | ` +
      `${r.modTriggersPerTurn.toFixed(2)} | ${r.maxChain} | ${r.uniqueWinningMods}/${r.totalMods} | ` +
      `${upg.passed}/${upg.total} | ${r.crashes}/${r.softlocks} |`
  );
}

const outPath = resolve(process.cwd(), 'sim-results.json');
writeFileSync(
  outPath,
  JSON.stringify(
    {
      timestamp: new Date().toISOString(),
      seedsPerGame: seeds,
      upgradeChecks,
      results,
    },
    null,
    2
  ) + '\n',
  'utf8'
);
console.log(`\nSaved JSON telemetry to ${outPath}\n`);

if (hardFailed) {
  process.exit(1);
}
