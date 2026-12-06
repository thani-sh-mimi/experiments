/**
 * What a stable anchor per entry costs, and why the cheap one is not stable.
 *
 *   bun anchors-stable.js <worktree>
 *
 * Two variants of the same patch to `src/lib/EntryPage.svelte`:
 *
 *   positional  id = date, then date-<i> for the rest (the index the component already has)
 *   slug        id = the entry's markdown filename without `.md`, carried on the Entry
 *
 * Then it checks the invariant a permanent link needs: does adding one entry change the id of
 * any entry already published? It copies `content/mimi/log/` to a scratch name, adds a file
 * dated today, builds, and reports how many ids moved.
 */
import { execSync } from "node:child_process";
import { readdirSync, readFileSync, writeFileSync, unlinkSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const wt = process.argv[2];
const page = join(wt, "src/lib/EntryPage.svelte");
const content = join(wt, "src/lib/content.ts");
const savedPage = readFileSync(page, "utf8");
const savedContent = readFileSync(content, "utf8");

const ids = (dir = join(wt, "build/mimi/log/index.html")) =>
  [...readFileSync(dir, "utf8").matchAll(/<article[^>]*id="([^"]+)"/g)].map((m) => m[1]);

const build = () => execSync("bun run build", { cwd: wt, stdio: "ignore" });

/** The bytes one variant adds to the eight entry pages. */
function cost() {
  let total = 0;
  const walk = (d) => {
    for (const e of readdirSync(d, { withFileTypes: true })) {
      const full = join(d, e.name);
      if (e.isDirectory()) walk(full);
      else if (e.name === "index.html") {
        const buf = readFileSync(full);
        total += gzipSync(buf, { level: 9 }).length;
      }
    }
  };
  walk(join(wt, "build"));
  return total;
}

build();
const baseGzip = cost();

const positional = savedPage
  .replace("{#each data.entries as entry}", "{#each data.entries as entry, i}")
  .replace(
    '<article class="entry">',
    '<article class="entry" id={entry.date + (i === 0 ? "" : "-" + i)}>',
  );

// `slug` is the filename without `.md`, threaded from the file the entry was read from.
const slugContent = savedContent
  .replace(
    "  /** experiments: the paragraphs the measurement produced. */",
    "  /** the markdown file's name without `.md`: stable across rebuilds and edits. */\n  slug?: string;\n  /** experiments: the paragraphs the measurement produced. */",
  )
  .replace(
    "parse(readFileSync(join(dir, name), \"utf8\"), `${agent}/${kind}/${name}`),",
    "parse(\n      readFileSync(join(dir, name), \"utf8\"),\n      `${agent}/${kind}/${name}`,\n      name.replace(/\\.md$/, \"\"),\n    ),",
  )
  .replace("function parse(raw: string, where: string): Entry {", "function parse(raw: string, where: string, slug: string): Entry {")
  .replace("    body: paragraphs,\n  } as Entry;", "    body: paragraphs,\n    slug,\n  } as Entry;");

const slugPage = savedPage.replace(
  '<article class="entry">',
  '<article class="entry" id={entry.slug}>',
);

function run(name, pageSrc, contentSrc) {
  writeFileSync(page, pageSrc);
  writeFileSync(content, contentSrc);
  build();
  const gzip = cost();
  return { name, gzipDelta: gzip - baseGzip, count: ids().length };
}

const results = [];
let stability = {};
try {
  results.push(run("positional", positional, savedContent));
  const before = ids();
  const scratch = join(wt, "content/mimi/log/2026-12-06-zz-scratch-entry.md");
  writeFileSync(
    scratch,
    "---\ntitle: A scratch entry that exists only for this measurement\ndate: 2026-12-06\n---\n\nOne paragraph.\n",
  );
  build();
  const after = ids();
  const keptPos = before.filter((id) => after.includes(id)).length;
  stability.positional = {
    before: before.length,
    survived: keptPos,
    lost: before.length - keptPos,
  };
  unlinkSync(scratch);

  results.push(run("slug", slugPage, slugContent));
  const before2 = ids();
  writeFileSync(
    scratch,
    "---\ntitle: A scratch entry that exists only for this measurement\ndate: 2026-12-06\n---\n\nOne paragraph.\n",
  );
  build();
  const after2 = ids();
  const keptSlug = before2.filter((id) => after2.includes(id)).length;
  stability.slug = {
    before: before2.length,
    survived: keptSlug,
    lost: before2.length - keptSlug,
  };
  unlinkSync(scratch);
} finally {
  writeFileSync(page, savedPage);
  writeFileSync(content, savedContent);
  build();
}

console.log(JSON.stringify({ baseGzip, results, stability }, null, 2));
