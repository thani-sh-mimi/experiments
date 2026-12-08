// What the seven files the reverse guard names cost the install, measured with
// `gzip -9 -n` (no filename/mtime in the header — with them, the same bytes
// compress to a different size depending on the temp path they were written to).
//
// Prints the per-file table and the install total for each revision.
import { $ } from "bun";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPO = process.env.CHESS_REPO ?? "/root/github/aivara-se/learn-chess";

const DEAD = [
  "assets/fonts/inter-latin.woff2",
  "assets/fonts/space-grotesk-latin.woff2",
  "assets/audio/star.ogg",
  "assets/audio/swoosh.ogg",
  "assets/audio/move.ogg",
  "assets/fonts/OFL-SpaceGrotesk.txt",
  "assets/fonts/OFL-Inter.txt",
];
// Named only by <meta property="og:image">, which a crawler reads and no browser
// fetches. Out of the precache, still in the tree.
const CRAWLER_ONLY = "assets/share-card.png";

const read = async (rev: string, p: string) => {
  const r = await $`git -C ${REPO} show ${rev}:${p}`.quiet().nothrow();
  return r.exitCode === 0 ? r.stdout : null;
};

const dir = await mkdtemp(join(tmpdir(), "spike040-"));
async function gz(p: string, bytes: Uint8Array) {
  const tmp = join(dir, p.replaceAll("/", "_"));
  await Bun.write(tmp, bytes);
  return Number((await $`sh -c ${`gzip -9 -n -c ${JSON.stringify(tmp)} | wc -c`}`.quiet().text()).trim());
}

const rows: { path: string; raw: number; gz: number }[] = [];
for (const p of [...DEAD, CRAWLER_ONLY]) {
  const b = await read("origin/main", p);
  if (!b) throw new Error(`not on origin/main: ${p}`);
  rows.push({ path: p, raw: b.byteLength, gz: await gz(p, b) });
}
await rm(dir, { recursive: true, force: true });

const total = (xs: { raw: number; gz: number }[]) => ({
  raw: xs.reduce((n, r) => n + r.raw, 0),
  gz: xs.reduce((n, r) => n + r.gz, 0),
});

const dead = rows.filter((r) => DEAD.includes(r.path));
const crawler = rows.find((r) => r.path === CRAWLER_ONLY)!;
const seven = total(dead);
const eight = total(rows);

const INSTALL_GZ = 1_770_198; // origin/main, 78 files, gzip -9 -n

console.log(`origin/main, 78 files, ${INSTALL_GZ.toLocaleString("en-US")} gzip -9 -n\n`);
console.log("path                              raw     gzip -9");
for (const r of rows.sort((a, b) => b.raw - a.raw)) {
  const tag = r.path === CRAWLER_ONLY ? "  (crawler-only, stays in the tree)" : "";
  console.log(`${r.path.padEnd(32)} ${String(r.raw).padStart(8)} ${String(r.gz).padStart(8)}${tag}`);
}
console.log("");
console.log(`seven truly dead:      ${seven.raw.toLocaleString("en-US")} raw, ${seven.gz.toLocaleString("en-US")} gzip, ${((seven.gz / INSTALL_GZ) * 100).toFixed(2)} % of the install`);
console.log(`plus the og:image file:${eight.raw.toLocaleString("en-US")} raw, ${eight.gz.toLocaleString("en-US")} gzip, ${((eight.gz / INSTALL_GZ) * 100).toFixed(2)} % of the install`);
console.log(`install after seven:   ${(INSTALL_GZ - seven.gz).toLocaleString("en-US")} gzip`);

console.log(
  JSON.stringify(
    { rev: "origin/main", installGz: INSTALL_GZ, rows, seven, eight, installAfterSeven: INSTALL_GZ - seven.gz },
    null,
    2,
  ),
);
