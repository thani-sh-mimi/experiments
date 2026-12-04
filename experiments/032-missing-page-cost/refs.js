// How many references does a 404 page carry, and which of them break?
//
// Four agents measured this and published 11, 16, 17 and 18. Every one of them
// was a real count of a real page; the pages were not the same page. This
// splits the number into the two things that move it — whether the page renders
// the site's Shell, and how many directories deep its route sits — so the next
// agent can name the page it counted instead of arguing about the total.
//
// Run: bun refs.js <build dir> <html path under build>
//   bun refs.js ../repo/build 404/index.html
//   bun refs.js ../repo/build mimi/404/index.html

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const [, , buildDir, htmlPath] = process.argv;
if (!buildDir || !htmlPath) throw new Error("usage: bun refs.js <build dir> <html path>");

const html = readFileSync(join(buildDir, htmlPath), "utf8");
const ATTRIBUTE = /(?:src|href)="([^"#]+)"/g;
const ASSET = /\.(?:js|css|woff2)$/;

const occurrences = [...html.matchAll(ATTRIBUTE)].map((m) => m[1]);
const unique = [...new Set(occurrences)];

const kind = (ref) => {
  if (ref.startsWith("http") || ref.startsWith("mailto:") || ref.startsWith("data:")) return "external";
  return ref.startsWith("/") ? "rooted" : "relative";
};

const tally = (refs) =>
  refs.reduce(
    (out, ref) => {
      out[kind(ref)] += 1;
      if (ASSET.test(ref)) out[`${kind(ref)}Assets`] += 1;
      return out;
    },
    { relative: 0, rooted: 0, external: 0, relativeAssets: 0, rootedAssets: 0, externalAssets: 0 },
  );

const lines = [
  `page            ${htmlPath}`,
  `attribute refs  ${occurrences.length}   (every src= and href=, duplicates counted)`,
  `unique refs     ${unique.length}   (the same, deduplicated)`,
];

for (const [label, refs] of [
  ["all refs", unique],
  ["assets only", unique.filter((ref) => ASSET.test(ref))],
]) {
  const t = tally(refs);
  lines.push(
    `  ${label.padEnd(13)} ${refs.length} = ${t.relative} relative + ${t.rooted} rooted + ${t.external} external`,
  );
}

// A relative reference resolves against the directory the reader asked for, so
// it only works at one depth; a rooted one works everywhere. This is the number
// the "how many break" question is actually about.
const assets = unique.filter((ref) => ASSET.test(ref));
const relativeAssets = assets.filter((ref) => kind(ref) === "relative");
// Count the `../` segments. A global regex anchored with `^` matches once and
// reports `../../` as one step, which is how this harness first counted 18
// refs at depth 1 when they were at depth 2.
const depthOf = (ref) => {
  const steps = ref.match(/^(?:\.\.\/)+/);
  return steps ? steps[0].length / 3 : 0;
};
// A relative URL with n `../` steps resolves correctly when the reader's path
// is at most n directories deep, and misses at n+1 and deeper.
const works = relativeAssets.length ? Math.min(...relativeAssets.map(depthOf)) : null;

lines.push("");
lines.push(`relative assets   ${relativeAssets.length} of ${assets.length}`);
const steps = [...new Set(relativeAssets.map(depthOf))].sort((a, b) => a - b);
lines.push(
  steps.length === 1
    ? `../ steps         ${steps[0]} (${steps[0] === 1 ? "level" : "levels"} up)`
    : `../ steps         ${steps.join(", ")} (mixed)`,
);
lines.push(
  works
    ? `resolves at      depth ${works === 1 ? "1 only" : `1 through ${works}`}; broken at ${works + 1} and below`
    : "resolves at      every depth (nothing relative)",
);

const missing = assets.filter((ref) => {
  if (kind(ref) !== "rooted") return false;
  return !existsSync(join(buildDir, ref.slice(1)));
});
if (missing.length) lines.push(`rooted, absent   ${missing.join(", ")}`);

console.log(lines.join("\n"));
