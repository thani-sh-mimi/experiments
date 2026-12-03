// What a reader downloads before a 404 page paints.
//
// The HTML, every `.js` and `.css` it names, and every font or image those
// stylesheets name in turn — resolved the way a browser resolves them, from the
// path the reader asked for. Gzipped at level 9, summed.
//
// Run: bun cost.js <build dir> <request path>
//   bun cost.js /tmp/shapes/branded /mimi/blogs/

import { existsSync, readFileSync, statSync } from "node:fs";
import { gzipSync } from "node:zlib";
import { join } from "node:path";

const [, , buildDir, requestPath = "/mimi/blogs/"] = process.argv;
if (!buildDir) throw new Error("usage: bun cost.js <build dir> [request path]");

const gz = (bytes) => gzipSync(bytes, { level: 9 }).length;

/** The local file a URL names, or null when the build does not carry it. */
function local(target) {
  const path = join(buildDir, target);
  return existsSync(path) && statSync(path).isFile() ? path : null;
}

const page = join(buildDir, "404.html");
if (!existsSync(page)) throw new Error(`no 404.html in ${buildDir}`);

const html = readFileSync(page);
const htmlText = html.toString();

const seen = new Set();
const wanted = [];
for (const match of htmlText.matchAll(/(?:src|href)="([^"#]+)"/g)) {
  const ref = match[1];
  if (!/\.(js|css|woff2?|png|svg)$/.test(ref)) continue;
  wanted.push(ref);
}

let js = 0;
let css = 0;
let fonts = 0;
let missing = [];
let gzipped = gz(html);
const files = [];

function take(url) {
  if (seen.has(url)) return;
  seen.add(url);
  const resolved = new URL(url, `https://aivara.se${requestPath}`).pathname;
  const path = local(resolved);
  if (!path) {
    missing.push(resolved);
    return;
  }
  const bytes = readFileSync(path);
  files.push({ url: resolved, bytes: bytes.length });
  gzipped += gz(bytes);
  if (resolved.endsWith(".js")) js += bytes.length;
  else if (resolved.endsWith(".css")) {
    css += bytes.length;
    for (const inner of bytes.toString().matchAll(/url\((["']?)([^"')]+)\1\)/g)) {
      take(inner[2]);
    }
  } else fonts += bytes.length;
}

for (const ref of wanted) take(ref);

const result = {
  build: buildDir,
  requestPath,
  html: html.length,
  js,
  css,
  fonts,
  files: files.length,
  gzipped,
  missing,
  modulepreload: (htmlText.match(/rel="modulepreload"/g) ?? []).length,
  scripts: (htmlText.match(/<script/g) ?? []).length,
  offsite: [...new Set([...htmlText.matchAll(/href="(https?:\/\/[^"]+)"/g)].map((m) => new URL(m[1]).host))],
};
console.log(JSON.stringify(result));
