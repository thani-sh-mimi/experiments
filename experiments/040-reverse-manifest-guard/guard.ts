// SPIKE 040 — does the reverse-manifest guard redden on the tree as it ships, and
// green once the files it names are gone?
//
// The claim under test (DEV-70): "the guard fails on the tree as it ships, on
// exactly those eight paths". This runs the guard as a *check*, in two shapes, on
// two trees: `before` = origin/main b52d418, `after` = the same tree with the
// files the guard names deleted (and their manifest entries removed).
//
// Everything is measured off git objects, so neither tree needs a checkout and the
// `after` tree is a real commit rather than an imagined diff.
import { $ } from "bun";
import { gzipSync } from "node:zlib";

const REPO = process.env.CHESS_REPO ?? "/root/github/aivara-se/learn-chess";
const BEFORE = "origin/main";
const AFTER = process.argv[2] ?? "spike-040/after";

async function read(rev: string, p: string) {
  const r = await $`git -C ${REPO} show ${rev}:${p}`.quiet().nothrow();
  return r.exitCode === 0 ? r.stdout : null;
}
async function text(rev: string, p: string) {
  const b = await read(rev, p);
  return b ? b.toString("utf8") : null;
}
async function tree(rev: string, dir: string) {
  const out = await $`git -C ${REPO} ls-tree -r --name-only ${REV(rev)} ${dir}`.quiet().text();
  return out.trim().split("\n").filter(Boolean);
}
const REV = (r: string) => r;

async function measure(rev: string) {
  const sw = (await text(rev, "sw.js"))!;
  const shell = [...(sw.match(/const SHELL = \[([\s\S]*?)\];/)?.[1] ?? "").matchAll(/'([^']+)'/g)]
    .map((m) => m[1])
    .filter((p) => p !== "./");
  const manifest = JSON.parse((await text(rev, "assets/manifest.json"))!);
  const listed: { path: string; bytes: number }[] = manifest.assets;

  const files = [...new Set([...shell, ...listed.map((e) => e.path)])];
  let raw = 0;
  let gz = 0;
  for (const f of files) {
    const b = await read(rev, f);
    if (!b) continue;
    raw += b.byteLength;
    gz += gzipSync(b, { level: 9 }).byteLength;
  }

  const srcFiles = await tree(rev, "src/");
  let modules = "";
  for (const p of srcFiles) modules += (await text(rev, p)) ?? "";
  const html = (await text(rev, "index.html"))!;
  const webmanifest = (await text(rev, "manifest.webmanifest"))!;
  const anywhere = modules + html + webmanifest;

  const loads = [
    ...[...html.matchAll(/(?:src|href)\s*=\s*"([^"]+)"/g)].map((m) => m[1]),
    ...[...webmanifest.matchAll(/"src"\s*:\s*"([^"]+)"/g)].map((m) => m[1]),
    ...[...modules.matchAll(/['"`](assets\/[^'"`]+)['"`]/g)].map((m) => m[1]),
  ];
  const loadSet = new Set(loads);

  const isPiece = (p: string) => p.startsWith("assets/pieces/");
  const keep = (e: { path: string }) => !isPiece(e.path) && !shell.includes(e.path);

  const loose = listed.filter((e) => keep(e) && !anywhere.includes(e.path)).map((e) => e.path);
  const tight = listed.filter((e) => keep(e) && !loadSet.has(e.path)).map((e) => e.path);

  const size = (p: string) => listed.find((e) => e.path === p)?.bytes ?? 0;
  const sum = (ps: string[]) => ps.reduce((n, p) => n + size(p), 0);

  return { files: files.length, raw, gz, loose, tight, looseBytes: sum(loose), tightBytes: sum(tight), size };
}

const before = await measure(BEFORE);
const after = await measure(AFTER);

const fmt = (n: number) => n.toLocaleString("en-US");
console.log(`before ${BEFORE}: install ${before.files} files, ${fmt(before.raw)} raw, ${fmt(before.gz)} gzip-9`);
console.log(`after  ${AFTER}: install ${after.files} files, ${fmt(after.raw)} raw, ${fmt(after.gz)} gzip-9`);
console.log(`  delta: ${fmt(before.raw - after.raw)} raw, ${fmt(before.gz - after.gz)} gzip-9, ${((1 - after.gz / before.gz) * 100).toFixed(2)} % of the install`);
console.log("");
console.log(`A (substring)  before: ${before.loose.length} paths, ${fmt(before.looseBytes)} bytes   after: ${after.loose.length} paths, ${fmt(after.looseBytes)} bytes`);
if (before.loose.length) console.log(`   ${before.loose.join("\n   ")}`);
console.log(`B (load ref)   before: ${before.tight.length} paths, ${fmt(before.tightBytes)} bytes   after: ${after.tight.length} paths, ${fmt(after.tightBytes)} bytes`);
if (before.tight.length) console.log(`   ${before.tight.join("\n   ")}`);
console.log("");
const onlyB = before.tight.filter((p) => !before.loose.includes(p));
console.log(`only shape B catches: ${onlyB.length ? onlyB.join(", ") + " (" + fmt(onlyB.reduce((n, p) => n + before.size(p), 0)) + " bytes)" : "nothing"}`);
