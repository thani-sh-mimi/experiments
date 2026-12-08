// Would a reverse check catch the dead files? verify-site.ts already holds one
// direction: every path src/ui/assets.js names must be in assets/manifest.json
// (line 324). The other direction is missing — every path the manifest lists must
// be named by a module, a page ref or the webmanifest, or the worker downloads it
// and nothing reads it. This runs that check on the tree as it ships.
//
// Measured against aivara-se/learn-chess at origin/main b52d418, 2026-12-08.
import { $ } from "bun";

const REPO = process.env.CHESS_REPO ?? "/root/github/aivara-se/learn-chess";
const REV = process.env.CHESS_REV ?? "origin/main";

const read = async (p) => {
  const r = await $`git -C ${REPO} show ${REV}:${p}`.quiet().nothrow();
  return r.exitCode === 0 ? r.stdout.toString("utf8") : null;
};

const manifest = JSON.parse(await read("assets/manifest.json"));
const listed = manifest.assets.map((a) => a.path);

let modules = "";
const srcFiles = (await $`git -C ${REPO} ls-tree -r --name-only ${REV} src/`.quiet().text()).trim().split("\n");
for (const p of srcFiles) modules += (await read(p)) ?? "";
const html = await read("index.html");
const webmanifest = await read("manifest.webmanifest");
const pageRefs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);

// A piece sprite is built from a template in src/board/art.js, so the directory is
// what a module asks for, not each file name.
const templated = listed.filter((p) => p.startsWith("assets/pieces/") && modules.includes("assets/pieces/"));

const named = (p) =>
  modules.includes(p) || pageRefs.includes(p) || webmanifest.includes(p) || templated.includes(p);

const dead = listed.filter((p) => !named(p));
const sizeOf = async (p) => Number((await $`git -C ${REPO} cat-file -s ${REV}:${p}`.quiet().text()).trim());

let total = 0;
console.log(`manifest lists ${listed.length} paths; ${dead.length} of them no module, page ref or webmanifest names:\n`);
for (const p of dead.sort()) {
  const s = await sizeOf(p);
  total += s;
  console.log(`  ${String(s).padStart(8)}  ${p}`);
}
console.log(`\n  ${total.toLocaleString()} bytes over ${dead.length} files`);
console.log(`\nThe same check, one direction only, is verify-site.ts:324 (module -> manifest).`);
console.log(`This is the reverse (manifest -> module), which the file does not hold.`);
console.log(`A guard asserting it fails on the tree as it ships, on these ${dead.length} paths.`);
