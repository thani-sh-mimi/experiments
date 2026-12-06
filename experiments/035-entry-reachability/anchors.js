/**
 * What a permanent anchor per entry costs, so one entry can be linked instead of a page.
 *
 *   bun anchors.js <worktree>
 *
 * Patches `src/lib/EntryPage.svelte` so each `<article>` carries `id="<date>-<n>"`, builds, and
 * compares every page's raw and gzipped size against the unpatched build. Restores the file and
 * rebuilds. The id is derived from the entry's own date and its position on the page, which the
 * component already has.
 */
import { execSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const wt = process.argv[2];
const file = join(wt, "src/lib/EntryPage.svelte");
const saved = readFileSync(file, "utf8");

function sizes(dir = join(wt, "build")) {
  const out = {};
  const walk = (d) => {
    for (const entry of readdirSync(d, { withFileTypes: true })) {
      const full = join(d, entry.name);
      if (entry.isDirectory()) walk(full);
      else if (entry.name === "index.html") {
        const buf = readFileSync(full);
        out[full.slice(join(wt, "build").length)] = {
          raw: buf.length,
          gzip: gzipSync(buf, { level: 9 }).length,
          articles: buf.toString().split("<article").length - 1,
        };
      }
    }
  };
  walk(dir);
  return out;
}

execSync("bun run build", { cwd: wt, stdio: "ignore" });
const before = sizes();

let after;
let sample = [];
try {
  // The each block already carries the index: use it, and the entry's date, as the anchor.
  writeFileSync(
    file,
    saved
      .replace(
        '{#each data.entries as entry}',
        '{#each data.entries as entry, i}',
      )
      .replace(
        '<article class="entry">',
        '<article class="entry" id={entry.date + (i === 0 ? "" : "-" + i)}>',
      ),
  );
  execSync("bun run build", { cwd: wt, stdio: "ignore" });
  after = sizes();
  sample = [
    ...new Set(
      [
        ...readFileSync(join(wt, "build/mimi/log/index.html"), "utf8").matchAll(
          /<article[^>]*id="([^"]+)"/g,
        ),
      ].map((m) => m[1]),
    ),
  ].slice(0, 4);
} finally {
  writeFileSync(file, saved);
  execSync("bun run build", { cwd: wt, stdio: "ignore" });
}

const rows = Object.keys(before)
  .filter((p) => before[p].articles > 0)
  .map((p) => ({
    page: p,
    entries: before[p].articles,
    rawBefore: before[p].raw,
    rawAfter: after[p].raw,
    gzipBefore: before[p].gzip,
    gzipAfter: after[p].gzip,
  }));

const total = (key) => rows.reduce((n, r) => n + r[key], 0);
console.log(
  JSON.stringify(
    {
      pages: rows.length,
      entries: rows.reduce((n, r) => n + r.entries, 0),
      rawDeltaTotal: total("rawAfter") - total("rawBefore"),
      gzipDeltaTotal: total("gzipAfter") - total("gzipBefore"),
      rawDeltaPerEntry: Math.round(
        (total("rawAfter") - total("rawBefore")) /
          rows.reduce((n, r) => n + r.entries, 0),
      ),
      perPage: rows,
      sampleIds: sample,
    },
    null,
    2,
  ),
);
