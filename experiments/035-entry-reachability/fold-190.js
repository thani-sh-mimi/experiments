/**
 * Fold today's re-run against a later origin/main into results.json, keeping the first run intact.
 *
 *   bun fold-190.js <build-dir-after-plain-build>
 *
 * The 187-entry run stays under `reach`/`build`; the re-run lands under `rerun` so a reader can
 * diff the two without losing either. Reads bench-190.txt and verify-190.txt, which the harness
 * wrote, and writes reach-base-190.json from a plain build of the worktree.
 */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const build = process.argv[2];
const dir = import.meta.dir;
const results = JSON.parse(readFileSync(join(dir, "results.json"), "utf8"));

const reachBase = JSON.parse(
  execSync(`bun ${join(dir, "reach.js")} ${build}`, { encoding: "utf8" }),
);
writeFileSync(join(dir, "reach-base-190.json"), JSON.stringify(reachBase, null, 2) + "\n");

const bench = JSON.parse(readFileSync(join(dir, "bench-190.txt"), "utf8"));
const verify = JSON.parse(readFileSync(join(dir, "verify-190.txt"), "utf8"));
writeFileSync(join(dir, "reach-index-190.json"), JSON.stringify(verify, null, 2) + "\n");

const head = execSync("git rev-parse HEAD", { cwd: build.replace(/\/build$/, ""), encoding: "utf8" }).trim();

results.rerun = {
  tree: `aivara-se/.website origin/main ${head.slice(0, 7)}`,
  reach: { base: reachBase, withIndex: verify },
  build: {
    runs: bench.runs,
    baseMs: bench.baseBuildMs,
    indexMs: bench.indexBuildMs,
    baseMedianMs: bench.baseMedianMs,
    indexMedianMs: bench.indexMedianMs,
    deltaMs: bench.deltaMs,
    changedPages: bench.changed,
  },
  indexVariantGate: "format:check, build, bun test all pass on the index variant: 10 pass 0 fail, 0 .js files",
  raw: ["bench-190.txt", "verify-190.txt", "gate-190.txt", "reach-base-190.json", "reach-index-190.json"],
};

writeFileSync(join(dir, "results.json"), JSON.stringify(results, null, 2) + "\n");
console.log(JSON.stringify({ head: head.slice(0, 7), entries: reachBase.entriesWritten, rerunWritten: true }));
