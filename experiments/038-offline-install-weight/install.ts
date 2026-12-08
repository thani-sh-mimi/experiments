// What a child downloads before the game opens, and which of those bytes nothing
// draws.
//
// The offline install is two lists in sw.js: SHELL (literal paths) and CONTENT
// (every path in assets/manifest.json). The worker's install handler fetches both,
// so the transfer is the sum, gzipped the way GitHub Pages serves it.
//
// Measured against aivara-se/learn-chess at origin/main b52d418, 2026-12-08.
import { $ } from "bun";

const REPO = process.env.CHESS_REPO ?? "/root/github/aivara-se/learn-chess";
const REV = process.env.CHESS_REV ?? "origin/main";

async function read(path) {
  const r = await $`git -C ${REPO} show ${REV}:${path}`.quiet().nothrow();
  return r.exitCode === 0 ? r.stdout : null;
}

const sw = (await read("sw.js")).toString("utf8");
const shell = [...sw.match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)]
  .map((m) => m[1])
  .filter((p) => p !== "./");
const manifest = JSON.parse((await read("assets/manifest.json")).toString("utf8"));
const content = manifest.assets.map((a) => a.path);

async function gzipped(path) {
  const raw = await read(path);
  if (!raw) return null;
  const tmp = `/tmp/spike038-${path.replaceAll("/", "_")}`;
  await Bun.write(tmp, raw);
  const gz = Number((await $`sh -c ${`gzip -9 -c ${tmp} | wc -c`}`.quiet().text()).trim());
  return { path, raw: raw.byteLength, gz };
}

const files = [];
for (const p of [...shell, ...content]) {
  const s = await gzipped(p);
  if (s) files.push(s);
}
const totalRaw = files.reduce((s, f) => s + f.raw, 0);
const totalGz = files.reduce((s, f) => s + f.gz, 0);
const world = files.find((f) => f.path === "assets/map/world.jpg");

console.log(`install: ${files.length} files, ${totalRaw.toLocaleString()} raw, ${totalGz.toLocaleString()} gzip`);
console.log(`  world.jpg ${world.gz.toLocaleString()} gzip = ${((world.gz / totalGz) * 100).toFixed(1)} % of the install`);

let runtime = "";
const srcFiles = (await $`git -C ${REPO} ls-tree -r --name-only ${REV} src/`.quiet().text()).trim().split("\n");
for (const p of srcFiles) {
  const b = await read(p);
  if (b) runtime += b.toString("utf8");
}
const html = (await read("index.html")).toString("utf8");
const webmanifest = (await read("manifest.webmanifest")).toString("utf8");
const pageRefs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);

const dead = [];
for (const f of files) {
  if (shell.includes(f.path)) continue;
  if (runtime.includes(f.path)) continue;
  if (f.path.startsWith("assets/pieces/") && runtime.includes("assets/pieces/")) continue;
  if (pageRefs.includes(f.path)) continue;
  if (webmanifest.includes(f.path)) continue;
  dead.push(f);
}
const deadGz = dead.reduce((s, f) => s + f.gz, 0);
console.log(`\nnamed by no module, no page ref and no webmanifest (${dead.length} files, ${deadGz.toLocaleString()} gzip, ${((deadGz / totalGz) * 100).toFixed(1)} %):`);
for (const f of dead.sort((a, b) => b.gz - a.gz)) console.log(`  ${String(f.gz).padStart(8)} gz  ${String(f.raw).padStart(8)} raw  ${f.path}`);
