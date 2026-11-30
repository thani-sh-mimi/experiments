// What does a prerendered site pay to boot an app it never uses?
//
// Builds one checkout twice — with SvelteKit's `csr` default (true) and with
// `csr = false` in the root layout — alternating the two so neither shape gets
// the warmer cache. Each shape is timed, then measured for the files it writes
// and for what a browser fetches before the first paint of each page: the HTML
// plus every `.js` and `.css` the HTML names, raw and gzipped.
//
// Run: bun bench.js <path to a checkout> [runs]
// Writes results.json beside this file and restores the checkout's layout file.

import { existsSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join, relative } from "node:path";

const repo = process.argv[2];
const runs = Number(process.argv[3] ?? 3);
if (!repo) throw new Error("usage: bun bench.js <checkout> [runs]");

const layout = join(repo, "src/routes/+layout.ts");
const original = readFileSync(layout, "utf8");
const zero = `

/** Nothing on this site changes after it is printed, so no page boots an app in the browser. */
export const csr = false;
`;
const gz = (bytes) => gzipSync(bytes, { level: 9 }).length;
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

function build() {
  const started = performance.now();
  const run = Bun.spawnSync(["bun", "run", "build"], { cwd: repo, stdout: "pipe", stderr: "pipe" });
  if (run.exitCode !== 0) throw new Error(run.stderr.toString().slice(0, 2000));
  return performance.now() - started;
}

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    const stat = statSync(path);
    if (stat.isDirectory()) walk(path, out);
    else out.push({ path: relative(join(repo, "build"), path), bytes: stat.size });
  }
  return out;
}

function pages(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) pages(path, out);
    else if (name === "index.html") out.push(path);
  }
  return out.sort();
}

/** What one page costs a browser before it paints: the HTML, then what the HTML names. */
function pageCost(htmlPath) {
  const html = readFileSync(htmlPath);
  const base = join(htmlPath, "..");
  let js = 0;
  let css = 0;
  let files = 0;
  let gzipped = gz(html);
  const refs = new Set(
    [...html.toString().matchAll(/(?:src|href)="([^"]+\.(?:js|css))"/g)].map((m) => m[1]),
  );
  for (const ref of refs) {
    const path = join(base, ref);
    if (!existsSync(path)) continue;
    const bytes = readFileSync(path);
    files += 1;
    if (ref.endsWith(".js")) js += bytes.length;
    else css += bytes.length;
    gzipped += gz(bytes);
  }
  return { page: relative(join(repo, "build"), htmlPath), html: html.length, js, css, files, gzipped };
}

function shape(label) {
  const root = join(repo, "build");
  const written = walk(root);
  const costs = pages(root).map(pageCost);
  return {
    label,
    pages: costs.length,
    jsFiles: written.filter((f) => f.path.endsWith(".js")).length,
    buildBytes: written.reduce((sum, f) => sum + f.bytes, 0),
    medianGzipped: median(costs.map((c) => c.gzipped)),
    maxGzipped: Math.max(...costs.map((c) => c.gzipped)),
    medianJs: median(costs.map((c) => c.js)),
    costs,
  };
}

const results = { repo: repo.split("/").slice(-1)[0] || repo, runs, timings: { default: [], zero: [] }, shapes: {} };
const set = (variant) => writeFileSync(layout, variant === "zero" ? original.trimEnd() + zero : original);
try {
  for (let i = 0; i < runs; i += 1) {
    set("default");
    results.timings.default.push(build());
    set("zero");
    results.timings.zero.push(build());
  }
  set("zero");
  build();
  results.shapes.zero = shape("csr = false");
  set("default");
  build();
  results.shapes.default = shape("csr default");
} finally {
  set("default");
}

results.medians = {
  buildMsDefault: median(results.timings.default),
  buildMsZero: median(results.timings.zero),
};
writeFileSync(join(import.meta.dir, "results.json"), JSON.stringify(results, null, 2) + "\n");
console.log(
  JSON.stringify(
    {
      medians: results.medians,
      default: { ...results.shapes.default, costs: undefined },
      zero: { ...results.shapes.zero, costs: undefined },
    },
    null,
    2,
  ),
);
