/**
 * How much of a prerendered build a reader can reach by following links from the front page.
 *
 *   bun reach.js <build-dir>
 *
 * Reads every `index.html` under the directory, parses the `href`s each page carries, resolves
 * each one the way a browser resolves it from that page, and walks breadth-first from
 * `index.html`. Same-origin links only: a link that leaves the site is followed by a reader but
 * is not part of this site's reach. Prints one JSON object so a second run can be diffed against
 * the first.
 */
import { readdirSync, readFileSync, existsSync } from "node:fs";
import { join, relative, posix } from "node:path";

const root = process.argv[2];
if (!root || !existsSync(join(root, "index.html"))) {
  console.error("usage: bun reach.js <build-dir with index.html>");
  process.exit(1);
}

/** Every page the build wrote, as a URL path: `index.html` -> `/`, `mimi/log/index.html` -> `/mimi/log/`. */
function pages(dir = root) {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) return pages(full);
    if (entry.name !== "index.html") return [];
    const rel = relative(root, dir);
    return [rel === "" ? "/" : `/${rel.split("\\").join("/")}/`];
  });
}

const written = pages().sort();

/** The hrefs one page carries, in document order. */
const hrefs = (path) =>
  [...readFileSync(join(root, path.slice(1), "index.html"), "utf8").matchAll(/href\s*=\s*"([^"]*)"/g)].map(
    (m) => m[1],
  );

/**
 * Resolve an href against the page that carries it, the way a browser does. A relative reference
 * resolves against the page's own directory; an absolute one stays absolute. A reference that
 * leaves the origin, or that carries a query or a fragment only, is not a page here.
 */
function resolve(from, href) {
  if (/^[a-z][a-z0-9+.-]*:/i.test(href) || href.startsWith("//")) return null;
  if (href.startsWith("#") || href === "") return null;
  const base = new URL(`https://site${from}`);
  const url = new URL(href, base);
  if (url.origin !== base.origin) return null;
  let path = url.pathname;
  if (!path.endsWith("/")) path = posix.dirname(path) + "/";
  return path;
}

/** Breadth-first over same-origin links, recording the depth each page was first reached at. */
const depth = new Map([["/", 0]]);
const queue = ["/"];
while (queue.length) {
  const page = queue.shift();
  for (const href of hrefs(page)) {
    const target = resolve(page, href);
    if (!target || depth.has(target) || !written.includes(target)) continue;
    depth.set(target, depth.get(page) + 1);
    queue.push(target);
  }
}

const articles = (path) =>
  readFileSync(join(root, path.slice(1), "index.html"), "utf8").split("<article").length - 1;

const total = written.reduce((n, page) => n + articles(page), 0);
const reached = [...depth.keys()].reduce((n, page) => n + articles(page), 0);

console.log(
  JSON.stringify(
    {
      pagesWritten: written.length,
      pagesReached: depth.size,
      entriesWritten: total,
      entriesReached: reached,
      unreached: written.filter((page) => !depth.has(page)),
      depth: Object.fromEntries([...depth].sort()),
    },
    null,
    2,
  ),
);
