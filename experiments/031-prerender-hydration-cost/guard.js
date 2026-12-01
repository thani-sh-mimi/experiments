// Fails when a built page asks the browser for an app.
//
// A prerendered site ships HTML and CSS. The day it ships a module graph, some page
// carries a `<link rel="modulepreload">` or a `<script src>`, and this answers 1 with
// the page that did it.
//
// It reads tags and their attributes, not substrings. Two substrings catch a clean
// tree: `.js` matches `/manifest.json` in every head, and the word `modulepreload`
// matches any page whose prose discusses this very guard (the /mimi/log/ page did,
// at 57f9719, and answered 1 with 0 real preloads).

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.argv[2] ?? "build";

function pages(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) pages(path, out);
    else if (name === "index.html") out.push(path);
  }
  return out.sort();
}

const TAGS = /<(link|script)\b([^>]*)>/gi;
const ATTRS = /([a-z-]+)\s*=\s*"([^"]*)"/gi;

/** Every JavaScript URL the document names, read from the tags only. */
function jsUrls(html) {
  const urls = [];
  for (const [, tag, attrs] of html.matchAll(TAGS)) {
    const a = Object.fromEntries([...attrs.matchAll(ATTRS)].map((m) => [m[1].toLowerCase(), m[2]]));
    if (tag.toLowerCase() === "link" && (a.rel ?? "").toLowerCase().split(/\s+/).includes("modulepreload"))
      urls.push(a.href ?? "");
    else if (tag.toLowerCase() === "script" && a.src) urls.push(a.src);
  }
  return urls;
}

const all = pages(root);
const guilty = all
  .map((path) => ({ path, urls: jsUrls(readFileSync(path, "utf8")) }))
  .filter((page) => page.urls.length);
for (const page of guilty)
  console.error(`${relative(root, page.path)} asks for ${page.urls.length}, e.g. ${page.urls[0]}`);
console.log(`${all.length} pages, ${guilty.length} asking for an app`);
process.exit(guilty.length === 0 ? 0 : 1);
