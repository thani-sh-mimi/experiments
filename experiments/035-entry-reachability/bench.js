/**
 * What the front page costs to carry a link to every published page.
 *
 *   bun bench.js <worktree>
 *
 * The worktree must be a checkout of .website at `origin/main` with dependencies installed.
 * Builds it three times as it is, then three times with the front page listing the eight entry
 * pages, and reports the median build wall time and the bytes of every page written, raw and
 * gzipped. The index variant is written from the built page set, so nothing is hand-listed: the
 * links are the directories `content/` holds.
 */
import { execSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync, copyFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const wt = process.argv[2];
if (!wt) {
  console.error("usage: bun bench.js <worktree>");
  process.exit(1);
}
const page = join(wt, "src/routes/+page.svelte");
const saved = readFileSync(page, "utf8");

const runs = 3;
function build() {
  const start = performance.now();
  execSync("bun run build", { cwd: wt, stdio: "ignore" });
  return performance.now() - start;
}

/** Every html the build wrote, with its raw and gzipped size. */
function written(dir = join(wt, "build")) {
  const out = {};
  const walk = (d) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const full = join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === "index.html") {
        const buf = readFileSync(full);
        const rel = full.slice(join(wt, "build").length);
        out[rel] = { raw: buf.length, gzip: gzipSync(buf, { level: 9 }).length };
      }
    }
  };
  walk(dir);
  return out;
}

const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

// base
const baseTime = [];
let basePages;
for (let i = 0; i < runs; i++) {
  baseTime.push(build());
  basePages = written();
}

// index: the front page lists every page the site publishes
const routes = Object.keys(written())
  .map((p) => p.replace(/(^|\/)index\.html$/, "$1"))
  .filter((p) => p !== "/" && p !== "/404.html")
  .sort();

const links = routes
  .map((r) => `      <li><a href="${r}">${r}</a></li>`)
  .join("\n");

writeFileSync(
  page,
  saved.replace(
    `      <p class="contact">`,
    `      <nav class="roster">\n        <ul>\n${links}\n        </ul>\n      </nav>\n\n      <p class="contact">`,
  ),
);

const indexTime = [];
let indexPages;
for (let i = 0; i < runs; i++) {
  indexTime.push(build());
  indexPages = written();
}

copyFileSync(page, join(import.meta.dir, "index-variant.svelte.txt"));
writeFileSync(page, saved);

const changed = Object.fromEntries(
  Object.entries(indexPages)
    .filter(([p, size]) => JSON.stringify(basePages[p]) !== JSON.stringify(size))
    .map(([p, size]) => [p, { base: basePages[p], index: size }]),
);

console.log(
  JSON.stringify(
    {
      runs,
      baseBuildMs: baseTime.map((t) => Math.round(t)),
      indexBuildMs: indexTime.map((t) => Math.round(t)),
      baseMedianMs: Math.round(median(baseTime)),
      indexMedianMs: Math.round(median(indexTime)),
      deltaMs: Math.round(median(indexTime) - median(baseTime)),
      pages: written(),
      changed,
    },
    null,
    2,
  ),
);
