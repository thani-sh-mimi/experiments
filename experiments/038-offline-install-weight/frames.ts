// What the first screen needs, against what the install prefetches.
//
// src/scenes/path.js awaits loadChrome() and loadMap() at module top level, so the
// screen the game opens on needs the shell, the chrome sprites and the map's art.
// sw.js's install handler then fetches SHELL and every path in the manifest in the
// background. So there are two numbers: what blocks the first frame, and what the
// child's connection pays in total.
import { $ } from "bun";

const REPO = process.env.CHESS_REPO ?? "/root/github/aivara-se/learn-chess";
const REV = process.env.CHESS_REV ?? "origin/main";
const WORK = process.env.SPIKE038_WORK ?? "/root/tmp/spike038";

const gitRead = async (p) => {
  const r = await $`git -C ${REPO} show ${REV}:${p}`.quiet().nothrow();
  return r.exitCode === 0 ? r.stdout : null;
};
const gzBytes = async (bytes, tag) => {
  const tmp = `${WORK}/g-${tag}`;
  await Bun.write(tmp, bytes);
  const n = Number((await $`sh -c ${`gzip -9 -c ${tmp} | wc -c`}`.quiet().text()).trim());
  await $`rm -f ${tmp}`.quiet();
  return n;
};

const sw = (await gitRead("sw.js")).toString("utf8");
const shell = [...sw.match(/const SHELL = \[([\s\S]*?)\];/)[1].matchAll(/'([^']+)'/g)].map((m) => m[1]).filter((p) => p !== "./");
const chrome = (await gitRead("src/ui/assets.js")).toString("utf8");
const chromePaths = [...chrome.matchAll(/(\w+):\s*'(assets\/[^']+)'/g)].map((m) => m[2]).filter((p) => !p.startsWith("assets/map/"));
const manifest = JSON.parse((await gitRead("assets/manifest.json")).toString("utf8"));

const sizeOf = async (paths, label) => {
  let raw = 0;
  let gz = 0;
  const missing = [];
  for (const p of paths) {
    const b = await gitRead(p);
    if (!b) { missing.push(p); continue; }
    raw += b.byteLength;
    gz += await gzBytes(b, p.replaceAll("/", "_"));
  }
  console.log(`${label.padEnd(34)} ${String(paths.length).padStart(3)} files  ${String(raw).padStart(9)} raw  ${String(gz).padStart(9)} gzip${missing.length ? `  (missing ${missing.length})` : ""}`);
  return { raw, gz };
};

console.log("");
const shellS = await sizeOf(shell, "SHELL (sw.js literal list)");
const chromeS = await sizeOf(chromePaths, "chrome sprites (loadChrome)");
const mapS = await sizeOf(manifest.assets.map((a) => a.path).filter((p) => p.startsWith("assets/map/")), "map art (loadMap)");
const allS = await sizeOf([...shell, ...manifest.assets.map((a) => a.path)], "install prefetch (SHELL + manifest)");

const firstFrame = shellS.gz + chromeS.gz + mapS.gz;
console.log(`\nthe first frame blocks on shell + chrome + map = ${firstFrame.toLocaleString()} gzip`);
console.log(`the install prefetches ${allS.gz.toLocaleString()} gzip = ${((firstFrame / allS.gz) * 100).toFixed(0)} % of the install, so ${(allS.gz - firstFrame).toLocaleString()} gzip is fetched for screens the child has not opened`);
