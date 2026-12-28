import { simulateLoop, verifyLoopUpgrades } from '../src/games/loop/sim';
import { simulateSlide, verifySlideUpgrades } from '../src/games/slide/sim';
import { simulateSling, verifySlingUpgrades } from '../src/games/sling/sim';

const RUNS = 50;

function mean(vals: number[]): number {
  return vals.length === 0 ? 0 : vals.reduce((a, b) => a + b, 0) / vals.length;
}

function fmt(n: number, digits = 1): string {
  return n.toFixed(digits);
}

let failed = false;

console.log('=== Roguelike Lab Headless Simulation Suite ===\n');

// 1. SLING
{
  const results = [];
  for (let i = 1; i <= RUNS; i++) {
    results.push(simulateSling(i * 13 + 7));
  }
  const wins = results.filter((r) => r.won).length;
  const nan = results.filter((r) => r.nanFound).length;
  const soft = results.filter((r) => r.softlock).length;
  const errs = results.filter((r) => r.error).length;
  const maxShot = Math.max(...results.map((r) => r.maxShotSeconds));
  const avgRooms = mean(results.map((r) => r.roomsCleared));
  const avgTurns = mean(results.map((r) => r.turns));
  const avgDefeated = mean(results.map((r) => r.defeatedCount));
  const upg = verifySlingUpgrades();

  console.log(`[SLING] ${RUNS} runs`);
  console.log(`  Win rate:      ${wins}/${RUNS} (${fmt((wins / RUNS) * 100)}%)`);
  console.log(`  Avg rooms:     ${fmt(avgRooms, 2)} / 6`);
  console.log(`  Avg turns:     ${fmt(avgTurns, 1)}`);
  console.log(`  Avg popped:    ${fmt(avgDefeated, 1)}`);
  console.log(`  Max shot time: ${fmt(maxShot, 2)}s (cap 5.0s)`);
  console.log(`  NaN/Soft/Err:  ${nan} / ${soft} / ${errs}`);
  console.log(`  Upgrades ok:   ${upg.allOk ? 'PASS' : 'FAIL'} (12/12 tested)`);
  if (nan > 0 || soft > 0 || errs > 0 || !upg.allOk) {
    failed = true;
    if (!upg.allOk) console.log('  Upgrade failures:', upg);
  }
  console.log('');
}

// 2. LOOP
{
  const results = [];
  for (let i = 1; i <= RUNS; i++) {
    results.push(simulateLoop(i * 17 + 11));
  }
  const wins = results.filter((r) => r.won).length;
  const nan = results.filter((r) => r.nanFound).length;
  const soft = results.filter((r) => r.softlock).length;
  const errs = results.filter((r) => r.error).length;
  const avgRooms = mean(results.map((r) => r.roomsCleared));
  const avgTurns = mean(results.map((r) => r.turns));
  const avgDefeated = mean(results.map((r) => r.defeatedCount));
  const upg = verifyLoopUpgrades();

  console.log(`[LOOP] ${RUNS} runs`);
  console.log(`  Win rate:      ${wins}/${RUNS} (${fmt((wins / RUNS) * 100)}%)`);
  console.log(`  Avg rooms:     ${fmt(avgRooms, 2)} / 6`);
  console.log(`  Avg turns:     ${fmt(avgTurns, 1)}`);
  console.log(`  Avg popped:    ${fmt(avgDefeated, 1)}`);
  console.log(`  NaN/Soft/Err:  ${nan} / ${soft} / ${errs}`);
  console.log(`  Upgrades ok:   ${upg.allOk ? 'PASS' : 'FAIL'} (12/12 tested)`);
  if (nan > 0 || soft > 0 || errs > 0 || !upg.allOk) {
    failed = true;
    if (!upg.allOk) console.log('  Upgrade failures:', upg);
  }
  console.log('');
}

// 3. GLIDE (formerly SLIDE)
{
  const results = [];
  for (let i = 1; i <= RUNS; i++) {
    results.push(simulateSlide(i * 19 + 23));
  }
  const wins = results.filter((r) => r.won).length;
  const nan = results.filter((r) => r.nanFound).length;
  const soft = results.filter((r) => r.softlock).length;
  const errs = results.filter((r) => r.error).length;
  const unreach = results.reduce((a, r) => a + r.unreachableRooms, 0);
  const avgRooms = mean(results.map((r) => r.roomsCleared));
  const avgTurns = mean(results.map((r) => r.turns));
  const avgDefeated = mean(results.map((r) => r.defeatedCount));
  const upg = verifySlideUpgrades();

  console.log(`[GLIDE] ${RUNS} runs`);
  console.log(`  Win rate:      ${wins}/${RUNS} (${fmt((wins / RUNS) * 100)}%)`);
  console.log(`  Avg rooms:     ${fmt(avgRooms, 2)} / 6`);
  console.log(`  Avg turns:     ${fmt(avgTurns, 1)}`);
  console.log(`  Avg popped:    ${fmt(avgDefeated, 1)}`);
  console.log(`  Unreachable:   ${unreach}`);
  console.log(`  NaN/Soft/Err:  ${nan} / ${soft} / ${errs}`);
  console.log(`  Upgrades ok:   ${upg.ok ? 'PASS' : 'FAIL'} (12/12 tested, ${upg.seedsTested} seeds)`);
  if (nan > 0 || soft > 2 || errs > 0 || unreach > 0 || !upg.ok) {
    failed = true;
    if (!upg.ok) console.log('  Upgrade failures:', upg);
  }
  console.log('');
}

if (failed) {
  console.error('Simulation suite reported failures.');
  process.exit(1);
}
console.log('All simulation checks completed cleanly.');
