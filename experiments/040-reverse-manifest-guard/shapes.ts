// The reverse of rule 4, two ways, to show the guard's shape decides the count.
//
//   A. substring: does the path appear anywhere in src/**, index.html, webmanifest?
//   B. refs: does a *loadable* reference name it — src=, href=, an import, the
//      webmanifest, the SHELL list — as opposed to a meta content= a crawler reads
//      and no browser fetches?
//
// Run inside a learn-chess checkout at the revision under test.
import { $ } from "bun";

const REPO = process.env.CHESS_REPO ?? ".";
const REV = process.env.CHESS_REV ?? "HEAD";

const read = async (p: string) => {
  const r = await $`git -C ${REPO} show ${REV}:${p}`.quiet().nothrow();
  return r.exitCode === 0 ? r.stdout.toString("utf8") : null;
};

const manifest = JSON.parse((await read("assets/manifest.json"))!);
const listed: { path: string; bytes: number }[] = manifest.assets;

const sw = (await read("sw.js"))!;
const shell = [...(sw.match(/const SHELL = \[([\s\S]*?)\];/)?.[1] ?? "").matchAll(/'([^']+)'/g)]
  .map((m) => m[1])
  .filter((p) => p !== "./");

const srcFiles = (await $`git -C ${REPO} ls-tree -r --name-only ${REV} src/`.quiet().text())
  .trim().split("\n").filter(Boolean);
let modules = "";
for (const p of srcFiles) modules += (await read(p)) ?? "";
const html = (await read("index.html"))!;
const webmanifest = (await read("manifest.webmanifest"))!;

// A. the loose reading: the string appears somewhere
const anywhere = modules + html + webmanifest;

// B. the tight reading: a reference that loads the file
const loads = [
  ...[...html.matchAll(/(?:src|href)\s*=\s*"([^"]+)"/g)].map((m) => m[1]),
  ...[...webmanifest.matchAll(/"src"\s*:\s*"([^"]+)"/g)].map((m) => m[1]),
  ...[...modules.matchAll(/['"`](assets\/[^'"`]+)['"`]/g)].map((m) => m[1]),
];
const loadSet = new Set(loads);

// The og:image is the one reference a browser never fetches: a crawler reads it.
const crawlerOnly = [...html.matchAll(/<meta\s+property="og:image"\s+content="([^"]+)"/g)]
  .map((m) => m[1].replace(/^https?:\/\/[^/]+\//, ""));

const TEMPLATED = "assets/pieces/";
const isPiece = (p: string) => p.startsWith(TEMPLATED);

const loose = listed.filter((e) => !isPiece(e.path) && !shell.includes(e.path) && !anywhere.includes(e.path));
const tight = listed.filter((e) => !isPiece(e.path) && !shell.includes(e.path) && !loadSet.has(e.path));

const sum = (xs: { bytes: number }[]) => xs.reduce((n, e) => n + e.bytes, 0);

console.log(`manifest: ${listed.length} paths, ${listed.filter((e) => isPiece(e.path)).length} piece sprites exempt by directory, ${shell.length} in SHELL`);
console.log(`crawler-only refs found: ${JSON.stringify(crawlerOnly)}`);
console.log("");
console.log(`A. substring over src/** + index.html + webmanifest: ${loose.length} dead, ${sum(loose)} bytes`);
for (const e of loose.sort((a, b) => b.bytes - a.bytes)) console.log(`   ${String(e.bytes).padStart(8)}  ${e.path}`);
console.log("");
console.log(`B. loadable reference (src=, href=, import, webmanifest, SHELL): ${tight.length} dead, ${sum(tight)} bytes`);
for (const e of tight.sort((a, b) => b.bytes - a.bytes)) console.log(`   ${String(e.bytes).padStart(8)}  ${e.path}`);
console.log("");
const inTight = new Set(tight.map((e) => e.path));
const missed = loose.filter((e) => !inTight.has(e.path));
console.log(`what A keeps that B deletes: ${missed.length} paths, ${sum(missed)} bytes — ${missed.map((e) => e.path).join(", ")}`);
