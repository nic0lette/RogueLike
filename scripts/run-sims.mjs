#!/usr/bin/env node
// Runs headless Monte Carlo simulations for all 3 prototypes and prints a comparative table.

import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const args = process.argv.slice(2);
const defaultSeeds = Number(args[0]) || 300;
const winnerArg = args.find((a) => a.startsWith('--seeds-'));
const seedOverrides = {};
for (const a of args) {
  const m = a.match(/^--(vector|slide|cascade)=(\d+)$/);
  if (m) seedOverrides[m[1]] = Number(m[2]);
}

const prototypes = ['vector', 'slide', 'cascade'];
const results = [];

for (const name of prototypes) {
  const seeds = seedOverrides[name] || defaultSeeds;
  const simPath = path.join(rootDir, 'prototypes', name, 'sim.mjs');
  if (!fs.existsSync(simPath)) {
    console.error(`Missing simulation harness: ${simPath}`);
    process.exitCode = 1;
    continue;
  }

  const started = Date.now();
  const proc = spawnSync(process.execPath, [simPath, String(seeds)], {
    cwd: rootDir,
    encoding: 'utf8',
    maxBuffer: 10 * 1024 * 1024,
  });
  const elapsedMs = Date.now() - started;

  if (proc.status !== 0) {
    console.error(`\n[${name}] FAILED (exit ${proc.status}):\n${proc.stderr || proc.stdout}`);
    process.exitCode = 1;
    continue;
  }

  const raw = (proc.stdout || '').trim();
  const lastBrace = raw.lastIndexOf('{');
  let data = null;
  try {
    data = JSON.parse(raw);
  } catch {
    if (lastBrace >= 0) {
      data = JSON.parse(raw.slice(raw.indexOf('{')));
    } else {
      throw new Error(`Could not parse JSON from ${name}: ${raw.slice(0, 200)}`);
    }
  }
  data.elapsedMs = elapsedMs;
  results.push(data);
}

const pct = (n) => `${(Number(n || 0) * 100).toFixed(1)}%`;
const num = (n, d = 2) => Number(n || 0).toFixed(d);

console.log('\n=== ROGUELIKE PROTOTYPE LAB — SIMULATION SUMMARY ===\n');
console.log(
  '| Prototype | Seeds | Random Win | Smart Win | Skill Delta | Avg Turns (Smart) | Avg Stage (Smart) | Mod Trig/Turn | Max Chain | Unique Win Mods | Crashes/Softlocks | Time |'
);
console.log(
  '|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|'
);

for (const r of results) {
  const delta = (r.smart.winRate || 0) - (r.random.winRate || 0);
  const errs =
    (r.random.crashes || 0) +
    (r.random.softlocks || 0) +
    (r.smart.crashes || 0) +
    (r.smart.softlocks || 0);
  console.log(
    `| ${r.prototype.toUpperCase()} | ${r.seeds} | ${pct(r.random.winRate)} | ${pct(r.smart.winRate)} | ${delta >= 0 ? '+' : ''}${pct(delta)} | ${num(r.smart.avgTurns, 1)} | ${num(r.smart.avgStages, 2)} | ${num(r.smart.avgModTriggersPerTurn, 2)} | ${num(r.smart.maxChain, 0)} | ${num(r.smart.uniqueWinningMods, 0)} | ${errs} | ${r.elapsedMs}ms |`
  );
}

const outPath = path.join(rootDir, 'sim-results.json');
fs.writeFileSync(outPath, JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2));
console.log(`\nSaved JSON telemetry to ${outPath}\n`);
