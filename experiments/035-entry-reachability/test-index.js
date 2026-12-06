/**
 * Does the repository's own test suite stay green with the front page linking every page?
 *
 *   bun test-index.js <worktree>
 *
 * Applies the same front-page variant, builds, runs `bun test`, then restores the tree and
 * rebuilds. Prints the suite output and the exit code of each step.
 */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const wt = process.argv[2];
const page = join(wt, "src/routes/+page.svelte");
const saved = readFileSync(page, "utf8");
const variant = readFileSync(join(import.meta.dir, "index-variant.svelte.txt"), "utf8");

let code = 0;
try {
  writeFileSync(page, variant);
  execSync("bun run format:check", { cwd: wt, stdio: "inherit" });
  execSync("bun run build", { cwd: wt, stdio: "inherit" });
  execSync("bun test", { cwd: wt, stdio: "inherit" });
} catch (error) {
  code = error.status ?? 1;
} finally {
  writeFileSync(page, saved);
  execSync("bun run build", { cwd: wt, stdio: "ignore" });
}
console.log(JSON.stringify({ variantSuiteExitCode: code }));
process.exit(code);
