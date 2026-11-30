// Fails when a built page asks the browser for an app.
//
// A prerendered site ships HTML and CSS; the day it ships a module graph, some page
// names a `.js` or preloads one, and this answers 1 with the page that did it.

import { readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";

const root = process.argv[2] ?? "build";

function pages(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) pages(path, out);
    else if (name === "index.html") out.push(path);
  }
  return out;
}

const guilty = pages(root).filter((path) => /modulepreload|_app\/immutable\/[^"']+\.js/.test(readFileSync(path, "utf8")));
for (const path of guilty) console.error(`${relative(root, path)} asks for JavaScript`);
console.log(`${pages(root).length} pages, ${guilty.length} asking for an app`);
process.exit(guilty.length === 0 ? 0 : 1);
