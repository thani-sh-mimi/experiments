/**
 * Format the front-page variant the way `bun fmt` would, so the gate run measures the variant
 * rather than my hand-written indentation.
 *
 *   bun fmt-variant.js <worktree>
 *
 * Writes the variant into the tree, runs the repository's own formatter on that one file, copies
 * the formatted result back over index-variant.svelte.txt, then restores the tree.
 */
import { execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const wt = process.argv[2];
const page = join(wt, "src/routes/+page.svelte");
const variantPath = join(import.meta.dir, "index-variant.svelte.txt");
const saved = readFileSync(page, "utf8");
try {
  writeFileSync(page, readFileSync(variantPath, "utf8"));
  execSync("bun fmt src/routes/+page.svelte", { cwd: wt, stdio: "inherit" });
  writeFileSync(variantPath, readFileSync(page, "utf8"));
} finally {
  writeFileSync(page, saved);
}
console.log(JSON.stringify({ formatted: true, bytes: readFileSync(variantPath).length }));
