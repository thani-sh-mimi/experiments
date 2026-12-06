/**
 * Build the index variant once, measure reach on it, then restore the checkout.
 *
 *   bun verify.js <worktree>
 *
 * Reuses the front page `bench.js` wrote to `index-variant.svelte.txt`, so the variant measured
 * here is the same one the build times came from.
 */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const wt = process.argv[2];
const page = join(wt, "src/routes/+page.svelte");
const saved = readFileSync(page, "utf8");
const variant = readFileSync(join(import.meta.dir, "index-variant.svelte.txt"), "utf8");

try {
  writeFileSync(page, variant);
  execSync("bun run build", { cwd: wt, stdio: "ignore" });
  const out = execSync("bun reach.js " + join(wt, "build"), {
    cwd: import.meta.dir,
  }).toString();
  console.log(out);
  writeFileSync(join(import.meta.dir, "reach-index.json"), out);
} finally {
  writeFileSync(page, saved);
  execSync("bun run build", { cwd: wt, stdio: "ignore" });
}
