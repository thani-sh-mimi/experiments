#!/usr/bin/env bun
/* 040 — what the ATTRIBUTION.md path check costs a verify-site run, and where it reddens.
 *
 * Shapes, each in its own worktree so no run answers for a tree another shape edited:
 *   main-clean  origin/main b52d418, untouched
 *   main-check  same tree, the check inserted
 *   dev70-clean PR #92 head 345ded5, untouched
 *   dev70-check same tree, the check inserted
 *
 * Rounds alternate the order so neither shape gets the warmer cache.
 * Prints results.json beside this file.
 */
import { appendFileSync } from 'node:fs';

const RUNS = Number(process.env.RUNS ?? 7);
const SHAPES: [string, string][] = [
  ['main-clean', '/root/tmp/lc-main'],
  ['main-check', '/root/tmp/lc-main-check'],
  ['dev70-clean', '/root/tmp/lc-dev70'],
  ['dev70-check', '/root/tmp/lc-dev70-check'],
];

type Row = { shape: string; round: number; ms: number; exit: number; checkLine: string };

function once(shape: string, round: number): Row {
  const tree = SHAPES.find(([name]) => name === shape)![1];
  const started = performance.now();
  const proc = Bun.spawnSync(['bun', 'run', 'scripts/verify-site.ts'], { cwd: tree });
  const ms = performance.now() - started;
  const out = proc.stdout.toString() + proc.stderr.toString();
  const checkLine = /the licence record: (.*)/.exec(out)?.[1] ?? '';
  return { shape, round, ms: Math.round(ms * 10) / 10, exit: proc.exitCode ?? -1, checkLine };
}

const rows: Row[] = [];
for (let round = 1; round <= RUNS; round += 1) {
  const order = round % 2 === 1 ? SHAPES.map(([name]) => name) : SHAPES.map(([name]) => name).reverse();
  for (const shape of order) rows.push(once(shape, round));
}

const median = (values: number[]): number => {
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
};

const summary = SHAPES.map(([shape]) => {
  const mine = rows.filter((row) => row.shape === shape);
  const times = mine.map((row) => row.ms);
  return {
    shape,
    runs: mine.length,
    median: Math.round(median(times) * 10) / 10,
    min: Math.min(...times),
    max: Math.max(...times),
    exits: [...new Set(mine.map((row) => row.exit))],
    checkLine: mine[0]?.checkLine ?? '',
  };
});

console.log('shape        runs  median    min     max   exits');
for (const row of summary) {
  console.log(
    `${row.shape.padEnd(12)} ${String(row.runs).padStart(4)}  ${String(row.median).padStart(6)}  ${String(row.min).padStart(6)}  ${String(row.max).padStart(6)}   ${row.exits.join(',')}`,
  );
  if (row.checkLine) console.log(`             check says: ${row.checkLine}`);
}

const byShape = (shape: string) => summary.find((row) => row.shape === shape)!;
const delta = (checkShape: string, cleanShape: string) => {
  const a = byShape(cleanShape);
  const b = byShape(checkShape);
  return {
    delta: Math.round((b.median - a.median) * 10) / 10,
    baselineSpread: Math.round((a.max - a.min) * 10) / 10,
  };
};

const results = {
  tree: 'thani-sh/learn-chess',
  main: 'b52d418',
  dev70: '345ded5',
  runs: RUNS,
  host: process.platform,
  bun: Bun.version,
  summary,
  deltas: { main: delta('main-check', 'main-clean'), dev70: delta('dev70-check', 'dev70-clean') },
  rows,
};
await Bun.write('/root/work/attrib-spike/results.json', JSON.stringify(results, null, 2));
console.log('\nwrote results.json');
