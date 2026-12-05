/**
 * Per-file sizes of every precached file, so a total that moves between two
 * builds of the same tree can be attributed to a file by name instead of being
 * re-measured and hoped over.
 *
 * `vite.config.ts` sets the build version to `Date.now()`, and the prerendered
 * page embeds that version, so one file in the set is a clock reading. This
 * script is how that shows up.
 */
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const build = process.argv[2] ?? "/root/github/aivara-se/keysmash/build";
const sw = readFileSync(join(build, "service-worker.js"), "utf8");
const paths = [...sw.matchAll(/path:`([^`]*)`/g)].map((m) => m[1]);
const rows = paths
  .map((path) => {
    const file = join(build, path === "" ? "index.html" : path);
    return { path: path === "" ? "index.html" : path, bytes: statSync(file).size };
  })
  .sort((a, b) => a.path.localeCompare(b.path));
for (const row of rows) console.log(`${String(row.bytes).padStart(8)} ${row.path}`);
console.log(`total ${rows.reduce((sum, row) => sum + row.bytes, 0)} over ${rows.length} files`);
