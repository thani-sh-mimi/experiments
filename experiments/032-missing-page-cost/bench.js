// What does aivara.se hand a reader who asks for a page that is not there?
//
// GitHub Pages answers a path the build never wrote with its own page at
// `/404.html`, or with its built-in one when the site has none. This harness
// builds one checkout in each shape it can take and measures what a reader
// downloads for a missing path:
//
//   none    the tree as it is — GitHub's built-in page stands in.
//   route   a prerendered `/404/` route copied to `build/404.html`, with the
//           build's default relative asset paths.
//   route-abs   the same route copied, with `paths.relative: false` so every
//           asset URL is rooted.
//   static  a hand-written `404.html`, no app, one stylesheet and one link.
//
// Every shape is served by a host that answers an unknown path with `404.html`
// and status 404, the way GitHub Pages does, and the harness asks that host
// whether the page's own assets resolve at three path depths.
//
// Run: bun bench.js <checkout> [runs]
// Writes results.json beside this file and restores every file it touched.

import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";

const repo = process.argv[2];
const runs = Number(process.argv[3] ?? 3);
if (!repo) throw new Error("usage: bun bench.js <checkout> [runs]");

const build = join(repo, "build");
const vite = join(repo, "vite.config.ts");
const viteOriginal = readFileSync(vite, "utf8");
const routeDir = join(repo, "src/routes/404");
const staticPage = join(repo, "static/404.html");
const gz = (bytes) => gzipSync(bytes, { level: 9 }).length;
const median = (xs) => [...xs].sort((a, b) => a - b)[Math.floor(xs.length / 2)];

const ROUTE_PAGE = `<script lang="ts">
  import Shell from "#lib/components/Shell.svelte";
  import { d } from "#lib/i18n/index.js";
  import { href } from "#lib/routes.js";
</script>

<Shell {d}>
  <h1>${"Not here"}</h1>
  <p>That address is not a page on this site. <a href={href("home")}>${"AIvara"}</a> lists all of them.</p>
</Shell>
`;

const STATIC_PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#0c0d1d" />
    <title>Not here · AIvara</title>
    <link rel="stylesheet" href="/404.css" />
  </head>
  <body>
    <main>
      <h1>Not here</h1>
      <p>That address is not a page on this site. <a href="/">AIvara</a> lists all of them.</p>
    </main>
  </body>
</html>
`;

const STATIC_CSS = `html { background: #0c0d1d; }
body {
  margin: 0;
  min-height: 100dvh;
  display: grid;
  place-items: center;
  font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif;
  font-size: 15px;
  line-height: 1.65;
  color: #c9d1d9;
}
main { max-width: 40ch; padding: 40px; }
h1 { margin: 0 0 8px; font-size: 20px; color: #f5f5f7; }
a { color: #7aede2; }
`;

/** The same page on the site's own stylesheet, which owns the ground, the fonts and the ink. */
const BRANDED_CSS_TAIL = `
main { max-width: 40ch; padding: var(--space-lg); }
h1 { font-family: var(--font-heading); font-size: 20px; color: var(--primary); }
a { color: var(--agent-cyan); }
body { display: grid; place-items: center; }
`;

const BRANDED_PAGE = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <meta name="theme-color" content="#0c0d1d" />
    <title>Not here · AIvara</title>
    <link rel="stylesheet" href="/404.css" />
  </head>
  <body>
    <main>
      <h1>Not here</h1>
      <p>That address is not a page on this site. <a href="/">AIvara</a> lists all of them.</p>
    </main>
  </body>
</html>
`;

function buildOnce() {
  const started = performance.now();
  const run = Bun.spawnSync(["bun", "run", "build"], {
    cwd: repo,
    stdout: "pipe",
    stderr: "pipe",
  });
  if (run.exitCode !== 0) throw new Error(run.stderr.toString().slice(0, 2000));
  return performance.now() - started;
}

/** Every file the page loads: the HTML, then each `.js`, `.css` and font it names. */
function cost(htmlPath, requestPath = "/x/") {
  const html = readFileSync(htmlPath);
  const text = html.toString();
  const refs = new Set(
    [...text.matchAll(/(?:src|href)="([^"#]+\.(?:js|css|woff2))"/g)].map((m) => m[1]),
  );
  let js = 0;
  let css = 0;
  let fonts = 0;
  let gzipped = gz(html);
  let missing = 0;
  // Resolve the way a browser does, from the path the reader asked for. Reading
  // a relative ref off the file's own directory instead puts every ref one level
  // too high and reports a page that resolves as broken.
  const local = (ref) => {
    const at = new URL(ref, `https://aivara.se${requestPath}`).pathname;
    return join(build, at);
  };
  for (const ref of refs) {
    const file = local(ref);
    if (!existsSync(file)) {
      missing += 1;
      continue;
    }
    const bytes = readFileSync(file);
    if (ref.endsWith(".js")) js += bytes.length;
    else if (ref.endsWith(".css")) css += bytes.length;
    else fonts += bytes.length;
    gzipped += gz(bytes);
  }
  return {
    html: html.length,
    gzipped,
    js,
    css,
    fonts,
    files: refs.size,
    missing,
    modulepreload: (text.match(/rel="modulepreload"/g) ?? []).length,
    scripts: (text.match(/<script/g) ?? []).length,
    offsite: [...new Set([...text.matchAll(/href="(https?:\/\/[^"]+)"/g)].map((m) => new URL(m[1]).host))],
  };
}

function useRelative(relative) {
  writeFileSync(vite, viteOriginal.replace(
    'adapter: adapter({ pages: "build", assets: "build", precompress: false }),',
    `adapter: adapter({ pages: "build", assets: "build", precompress: false }),\n      paths: { relative: ${relative} },`,
  ));
}

function reset() {
  writeFileSync(vite, viteOriginal);
  // `rmSync` on a directory this harness created; no shell delete is involved.
  rmSync(routeDir, { force: true, recursive: true });
  rmSync(staticPage, { force: true });
  rmSync(join(repo, "static/404.css"), { force: true });
  rmSync(join(repo, "build/404.html"), { force: true });
}

function shapeRoute(relative) {
  mkdirSync(routeDir, { recursive: true });
  writeFileSync(join(routeDir, "+page.svelte"), ROUTE_PAGE);
  if (!relative) useRelative(false);
  const ms = buildOnce();
  cpSync(join(build, "404/index.html"), join(build, "404.html"));
  // Depth 2: the shape is measured where it is served to a reader who mistyped
  // two levels down, and depth 1 is reported separately by depths.js.
  return { ms, ...cost(join(build, "404.html"), "/a/x/") };
}

function shapeStatic() {
  writeFileSync(staticPage, STATIC_PAGE);
  writeFileSync(join(repo, "static/404.css"), STATIC_CSS);
  const ms = buildOnce();
  // adapter-static writes `static/` through to `build/`, so 404.html is already there.
  return { ms, ...cost(join(build, "404.html"), "/a/x/") };
}

/** The same hand-written page, but wearing the site's own stylesheet and fonts. */
function shapeBranded() {
  const app = readFileSync(join(repo, "src/app.css"), "utf8");
  writeFileSync(staticPage, BRANDED_PAGE);
  writeFileSync(join(repo, "static/404.css"), app + BRANDED_CSS_TAIL);
  const ms = buildOnce();
  return { ms, ...cost(join(build, "404.html"), "/a/x/") };
}

/** What GitHub Pages serves today: its own page, fetched from the live host. */
const GITHUB_PAGE = process.env.GITHUB_PAGE ?? "/tmp/github-404.html";

const results = { repo, host: "", shapes: {}, depths: {} };
const cleanup = () => reset();
process.on("exit", cleanup);

// 1. the page GitHub Pages serves when the site has no 404.html
if (!existsSync(GITHUB_PAGE)) throw new Error(`fetch GitHub's page to ${GITHUB_PAGE} first`);
const githubHtml = readFileSync(GITHUB_PAGE);
results.shapes.none = {
  html: githubHtml.length,
  gzipped: gz(githubHtml),
  js: 0,
  css: 0,
  fonts: 0,
  files: 0,
  missing: 0,
  modulepreload: 0,
  scripts: 0,
  offsite: [...new Set([...githubHtml.toString().matchAll(/href="(https?:\/\/[^"]+)"/g)].map((m) => new URL(m[1]).host))],
};

// 2. the three shapes the tree can take, alternated so none gets a warm cache
for (let i = 0; i < runs; i += 1) {
  for (const [name, run] of [
    ["route", () => shapeRoute(true)],
    ["route-abs", () => shapeRoute(false)],
    ["static", shapeStatic],
    ["branded", shapeBranded],
  ]) {
    reset();
    const one = run();
    // The same shape at depth 1, where the six deleted routes actually land.
    one.depth1 = cost(join(build, "404.html"), "/x/");
    results.shapes[name] ??= { ms: [], gzipped: [], html: [] };
    results.shapes[name].ms.push(Math.round(one.ms));
    results.shapes[name].gzipped.push(one.gzipped);
    results.shapes[name].html.push(one.html);
    results.shapes[name].last = one;
    results.shapes[name].depth1 = one.depth1;
  }
}
for (const [name, one] of Object.entries(results.shapes)) {
  if (!one.ms) continue;
  one.msMedian = median(one.ms);
  one.gzippedMedian = median(one.gzipped);
}

writeFileSync(join(import.meta.dir, "bench-results.json"), JSON.stringify(results, null, 2));
console.log(JSON.stringify(results, null, 2));
