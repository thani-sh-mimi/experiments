// Does the 404 page's own CSS and JavaScript resolve from a path nobody wrote?
//
// GitHub Pages serves the same `404.html` at every depth: `/x/`, `/a/x/`,
// `/a/b/x/`, `/a/b/c/x/`. A URL that starts with `/` resolves to the same file
// everywhere; a relative one resolves against the directory the reader asked
// for, so it is correct at one depth and broken at every other. Depth 1 is in
// the list because the six deleted routes are all one deep: omitting it would
// report the shape as broken everywhere when it is correct at exactly the
// depth a real stale link lands on.
//
// Run: bun depths.js <build dir> [request path]

import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

const build = process.argv[2];
if (!build) throw new Error("usage: bun depths.js <build dir> [request path]");
const requestPath = process.argv[3] ?? "/mimi/blogs/";

const html = readFileSync(join(build, "404.html"), "utf8");
const refs = [...html.matchAll(/(?:src|href)="([^"#]+)"/g)]
  .map((m) => m[1])
  .filter((ref) => /\.(js|css|woff2?)$/.test(ref));

const depths = ["/x/", "/a/x/", "/a/b/x/", "/a/b/c/x/"];

const table = depths.map((depth) => {
  const resolved = refs.map((ref) => ({
    ref,
    at: new URL(ref, `https://aivara.se${depth}`).pathname,
  }));
  const broken = resolved.filter((one) => !existsSync(join(build, one.at)));
  return {
    depth,
    refs: resolved.length,
    broken: broken.length,
    sample: resolved[0] ? `${resolved[0].ref} -> ${resolved[0].at}` : "no asset",
  };
});

// And the path a reader actually hits when they mistype an agent page.
const actual = refs.map((ref) => ({
  ref,
  at: new URL(ref, `https://aivara.se${requestPath}`).pathname,
}));
const actualBroken = actual.filter((one) => !existsSync(join(build, one.at)));

console.log(JSON.stringify({ build, requestPath, refs: refs.length, table, actualBroken: actualBroken.length }, null, 2));
