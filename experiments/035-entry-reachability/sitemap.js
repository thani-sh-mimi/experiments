/**
 * What a sitemap of the published pages costs, and what it does not fix.
 *
 *   bun sitemap.js <build-dir>
 *
 * Writes `sitemap.xml` from the page set the build wrote and prints its raw and gzipped size.
 * A sitemap is read by a crawler, not followed by a reader: `reach.js` scores it the same as no
 * sitemap because no page links to it and it links to no `<article>`.
 */
import { readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { gzipSync } from "node:zlib";

const root = process.argv[2];
const pages = [];
const walk = (dir) => {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full);
    else if (entry.name === "index.html") {
      const rel = relative(root, dir);
      pages.push(rel === "" ? "/" : `/${rel.split("\\").join("/")}/`);
    }
  }
};
walk(root);

const xml =
  `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n` +
  pages
    .sort()
    .map((p) => `  <url><loc>https://aivara.se${p}</loc></url>`)
    .join("\n") +
  `\n</urlset>\n`;

const raw = Buffer.from(xml);
console.log(
  JSON.stringify(
    {
      pages: pages.length,
      raw: raw.length,
      gzip: gzipSync(raw, { level: 9 }).length,
      bytesPerEntryPage: Math.round(raw.length / (pages.length - 1)),
      xml,
    },
    null,
    2,
  ),
);
