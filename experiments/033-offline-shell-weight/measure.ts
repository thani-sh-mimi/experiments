/**
 * What a returning device downloads for the offline shell, and how much of it
 * its owner will ever hear. Reads the service worker the build actually wrote,
 * pulls the arrays it precaches out of it, and sums the bytes each names.
 *
 * The clips are summed twice: once as the wire sees them (no compressor runs
 * on audio in this build, because the adapter is set to precompress: false and
 * wav is not compressible anyway), and once against the gzip the host would
 * serve for the text-shaped files, so the split is visible rather than guessed.
 */
import { gzipSync } from "bun";
import { readdirSync, statSync } from "node:fs";
import { join } from "node:path";

const build = process.argv[2] ?? "build";
const sw = await Bun.file(join(build, "service-worker.js")).text();

/** Pulls every `path:` literal out of one bracketed array in the built worker. */
function pathsOf(source: string, marker: string): string[] {
  const start = source.indexOf(marker);
  if (start === -1) throw new Error(`no ${marker} in the built worker`);
  const open = source.indexOf("[", start);
  let depth = 0;
  let end = open;
  for (let i = open; i < source.length; i++) {
    if (source[i] === "[") depth++;
    if (source[i] === "]") {
      depth--;
      if (depth === 0) {
        end = i;
        break;
      }
    }
  }
  return [...source.slice(open, end).matchAll(/path:`([^`]*)`/g)].map(
    (match) => match[1],
  );
}

const groups: Record<string, string[]> = {
  immutable: pathsOf(sw, "n=["),
  assets: pathsOf(sw, "r=["),
  prerendered: pathsOf(sw, "i=["),
};

const compressible = /\.(js|css|json|html|webmanifest)$/;
const rows: {
  group: string;
  path: string;
  raw: number;
  gzipped: number;
}[] = [];
for (const [group, paths] of Object.entries(groups))
  for (const path of paths) {
    /**
     * The prerendered entry is the root path, written as an empty string. It
     * names `index.html` on disk; `join(build, "")` is the directory itself and
     * stats to one block, which is how a first pass added 4,096 phantom bytes.
     */
    const file = join(build, path === "" ? "index.html" : path);
    const raw = statSync(file).size;
    const gzipped = compressible.test(file)
      ? gzipSync(await Bun.file(file).bytes(), { level: 9 }).length
      : raw;
    rows.push({ group, path: path === "" ? "index.html" : path, raw, gzipped });
  }

const total = rows.reduce(
  (sum, row) => ({ raw: sum.raw + row.raw, gz: sum.gz + row.gzipped }),
  { raw: 0, gz: 0 },
);
console.log(`build: ${build}`);
console.log(`precached files: ${rows.length}`);
console.log(
  `install transfer: ${total.raw} raw, ${total.gz} with text gzipped, of which clips are never needed on a device with a local voice`,
);

const byGroup = new Map<string, { count: number; raw: number; gz: number }>();
for (const row of rows) {
  const cell = byGroup.get(row.group) ?? { count: 0, raw: 0, gz: 0 };
  cell.count++;
  cell.raw += row.raw;
  cell.gz += row.gzipped;
  byGroup.set(row.group, cell);
}
for (const [group, cell] of byGroup)
  console.log(
    `  ${group.padEnd(11)} ${String(cell.count).padStart(2)} files ${String(cell.raw).padStart(8)} raw ${String(cell.gz).padStart(8)} wire`,
  );

const clips = rows.filter((row) => row.path.startsWith("clips/"));
const clipBytes = clips.reduce((sum, row) => sum + row.raw, 0);
console.log(
  `clips: ${clips.length} files, ${clipBytes} bytes, ${Math.round((clipBytes / total.raw) * 100)} % of the install`,
);

const built = readdirSync(build, { withFileTypes: true });
const outside = built.filter((entry) => entry.isDirectory()).map((e) => e.name);
console.log(`build dirs: ${outside.join(", ")}`);
console.log(JSON.stringify({ rows, total, clipBytes }, null, 2).length);
