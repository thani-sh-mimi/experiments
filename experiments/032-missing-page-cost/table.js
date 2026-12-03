// Assemble the cost table from the built shapes and write results.json.
//
// Run: bun table.js [shapes dir]

import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const shapesDir = process.argv[2] ?? "/tmp/shapes";
const here = import.meta.dir;
const names = ["route", "route-abs", "static", "branded", "hybrid", "inline"];

const rows = {};
for (const name of names) {
  const run = Bun.spawnSync(["bun", join(here, "cost.js"), join(shapesDir, name), "/mimi/blogs/"], {
    stdout: "pipe",
  });
  if (run.exitCode !== 0) throw new Error(run.stderr.toString());
  rows[name] = JSON.parse(run.stdout.toString());
}

const github = readFileSync(process.env.GITHUB_PAGE ?? "/tmp/github-404.html");
const { gzipSync } = await import("node:zlib");
rows.none = {
  html: github.length,
  js: 0,
  css: 0,
  fonts: 0,
  files: 0,
  gzipped: gzipSync(github, { level: 9 }).length,
  missing: [],
  modulepreload: 0,
  scripts: 0,
  offsite: ["help.github.com", "githubstatus.com", "twitter.com"],
};

writeFileSync(join(here, "cost-results.json"), JSON.stringify(rows, null, 2));

const pad = (v, n) => String(v).padStart(n);
console.log(
  ["shape", "html", "js", "css", "fonts", "files", "gzip", "broken", "offsite"].join("\t"),
);
for (const [name, one] of Object.entries(rows)) {
  console.log(
    [
      name,
      pad(one.html, 6),
      pad(one.js, 7),
      pad(one.css, 5),
      pad(one.fonts, 7),
      pad(one.files, 3),
      pad(one.gzipped, 6),
      pad(one.missing.length, 3),
      one.offsite.join(",") || "-",
    ].join("\t"),
  );
}
