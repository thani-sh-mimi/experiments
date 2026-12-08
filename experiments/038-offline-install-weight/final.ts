// The final numbers for experiment 038, in one run: the install, the painting's
// share of it, and the bytes nothing draws.
//
// Measured against aivara-se/learn-chess at origin/main b52d418, 2026-12-08.
import { $ } from "bun";

const REPO = process.env.CHESS_REPO ?? "/root/github/aivara-se/learn-chess";
const REV = process.env.CHESS_REV ?? "origin/main";
const WORK = process.env.SPIKE038_WORK ?? "/root/tmp/spike038";

const gitRead = async (p) => {
  const r = await $`git -C ${REPO} show ${REV}:${p}`.quiet().nothrow();
  return r.exitCode === 0 ? r.stdout : null;
};

const gzOf = async (bytes, tag) => {
  const tmp = `${WORK}/gz-${tag}`;
  await Bun.write(tmp, bytes);
  const n = Number((await $`sh -c ${`gzip -9 -c ${tmp} | wc -c`}`.quiet().text()).trim());
  await $`rm -f ${tmp}`.quiet();
  return n;
};

const sw = (await gitRead("sw.js")).toString("utf8");
const shell = [...sw.match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)]
  .map((m) => m[1])
  .filter((p) => p !== "./");
const manifest = JSON.parse((await gitRead("assets/manifest.json")).toString("utf8"));
const content = manifest.assets.map((a) => a.path);

const files = [];
for (const p of [...shell, ...content]) {
  const raw = await gitRead(p);
  if (!raw) continue;
  files.push({ path: p, raw: raw.byteLength, gz: await gzOf(raw, p.replaceAll("/", "_")) });
}

const sum = (rows, key) => rows.reduce((s, r) => s + r[key], 0);
const totalRaw = sum(files, "raw");
const totalGz = sum(files, "gz");
const world = files.find((f) => f.path === "assets/map/world.jpg");

console.log(`install   ${files.length} files  ${totalRaw.toLocaleString()} raw  ${totalGz.toLocaleString()} gzip`);
console.log(`  world.jpg  ${world.raw.toLocaleString()} raw  ${world.gz.toLocaleString()} gzip  = ${((world.gz / totalGz) * 100).toFixed(1)} % of the install`);

// Which files nothing draws.
let modules = "";
for (const p of (await $`git -C ${REPO} ls-tree -r --name-only ${REV} src/`.quiet().text()).trim().split("\n")) {
  const b = await gitRead(p);
  if (b) modules += b.toString("utf8");
}
const html = (await gitRead("index.html")).toString("utf8");
const webmanifest = (await gitRead("manifest.webmanifest")).toString("utf8");
const pageRefs = [...html.matchAll(/(?:src|href)="([^"]+)"/g)].map((m) => m[1]);
const templatedPieces = manifest.assets.filter((a) => a.path.startsWith("assets/pieces/") && modules.includes("assets/pieces/"));

const named = (p) => modules.includes(p) || pageRefs.includes(p) || webmanifest.includes(p) || templatedPieces.some((a) => a.path === p);
const dead = files.filter((f) => !shell.includes(f.path) && !named(f.path));

const deadRaw = sum(dead, "raw");
const deadGz = sum(dead, "gz");
console.log(`\nprecached, named by no module, page ref or webmanifest: ${dead.length} files`);
for (const f of dead.sort((a, b) => b.gz - a.gz)) console.log(`  ${String(f.raw).padStart(7)} raw ${String(f.gz).padStart(7)} gz  ${f.path}`);
console.log(`  total ${deadRaw.toLocaleString()} raw, ${deadGz.toLocaleString()} gzip = ${((deadGz / totalGz) * 100).toFixed(1)} % of the install`);

// The fixed install.
const kept = files.filter((f) => !dead.some((d) => d.path === f.path));
const keptRaw = sum(kept, "raw");
const keptGz = sum(kept, "gz");
console.log(`\nafter dropping them: ${kept.length} files, ${keptRaw.toLocaleString()} raw, ${keptGz.toLocaleString()} gzip`);
console.log(`  saves ${(totalGz - keptGz).toLocaleString()} gzip, ${(((totalGz - keptGz) / totalGz) * 100).toFixed(1)} % of the install`);

// The painting, if the operator ever allows a re-encode.
const q90 = `${WORK}/webp-webpq90.webp`;
const q90Bytes = (await Bun.file(q90).arrayBuffer()).byteLength;
const q90Gz = await gzOf(await Bun.file(q90).arrayBuffer(), "q90");
console.log(`\nif the painting were webp q90 (operator's call, not a build change):`);
console.log(`  ${q90Bytes.toLocaleString()} raw ${q90Gz.toLocaleString()} gzip, saves ${(world.gz - q90Gz).toLocaleString()} gzip`);
console.log(`  install would fall from ${keptGz.toLocaleString()} to ${(keptGz - world.gz + q90Gz).toLocaleString()} gzip`);

await Bun.write(`${WORK}/final.json`, JSON.stringify({ rev: REV, files: files.length, totalRaw, totalGz, world, dead, keptGz, q90Bytes, q90Gz }, null, 2));
