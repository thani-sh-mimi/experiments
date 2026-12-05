/**
 * The install total across several builds of one tree, so the spread is a
 * published number rather than a surprise when a reviewer rebuilds.
 *
 * Two files in the set are not reproducible: `index.html` and
 * `service-worker.js` both embed the version from `vite.config.ts:21`
 * (`Date.now()`) and SvelteKit's random module name. Everything else is
 * content-hashed and identical. This prints each build's total and the two
 * moving files' sizes beside it.
 */
import { execSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const build = "/root/github/aivara-se/keysmash/build";

/** Sums every file the built worker precaches. */
function total() {
  const sw = readFileSync(join(build, "service-worker.js"), "utf8");
  const paths = [...sw.matchAll(/path:`([^`]*)`/g)].map((m) => m[1]);
  let bytes = 0;
  for (const path of paths)
    bytes += statSync(join(build, path === "" ? "index.html" : path)).size;
  return {
    bytes,
    files: paths.length,
    html: statSync(join(build, "index.html")).size,
    worker: statSync(join(build, "service-worker.js")).size,
  };
}

const runs = [];
for (let run = 0; run < 5; run++) {
  execSync("bun run build", {
    cwd: "/root/github/aivara-se/keysmash",
    stdio: "ignore",
  });
  const row = total();
  runs.push(row);
  console.log(
    `run ${run + 1}: ${row.bytes} bytes, ${row.files} files, index.html ${row.html}, service-worker.js ${row.worker}`,
  );
}
const bytes = runs.map((row) => row.bytes);
console.log(`range ${Math.min(...bytes)}–${Math.max(...bytes)} (spread ${Math.max(...bytes) - Math.min(...bytes)} bytes)`);
