// SPIKE probe: the reverse of the manifest check. Which paths the manifest lists
// are named by nothing that runs? Own scan, own glob, no dependency on the repo's
// helpers, so a bug in verify-site.ts cannot hide here.
import { readFile, readdir, stat } from 'node:fs/promises';
import { gzipSync } from 'node:zlib';
import { join, relative } from 'node:path';

const root = process.argv[2] ?? '.';

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const p = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(p)));
    else if (entry.isFile()) out.push(p);
  }
  return out;
}

const manifest = JSON.parse(await readFile(join(root, 'assets/manifest.json'), 'utf8'));
const listed: { path: string; bytes?: number; sha256?: string }[] = manifest.assets;

// Every string in the code and markup that could name a file.
const sources = [
  ...(await walk(join(root, 'src'))).map((p) => relative(root, p)),
  'index.html',
  'manifest.webmanifest',
  'sw.js',
];
const text: Record<string, string> = {};
for (const f of sources) text[f] = await readFile(join(root, f), 'utf8');

// A path is "named" if some source outside the manifest mentions its exact path.
// assets/pieces/** is exempt by directory: src/board/art.js builds those from a
// template (`assets/pieces/${colour}${kind}.png`), so no literal string exists.
const exemptDir = ['assets/pieces/'];

const dead: { path: string; raw: number; gzip: number; namedBy: string[] }[] = [];
for (const entry of listed) {
  const p = entry.path;
  if (exemptDir.some((d) => p.startsWith(d))) continue;
  const namedBy = sources.filter((f) => text[f].includes(p));
  if (namedBy.length === 0) {
    const buf = await readFile(join(root, p));
    const st = await stat(join(root, p));
    dead.push({ path: p, raw: st.size, gzip: gzipSync(buf, { level: 9 }).byteLength, namedBy });
  }
}

// The install: what sw.js precaches — SHELL plus the manifest's list.
const sw = text['sw.js'];
const shellBlock = sw.slice(sw.indexOf('const SHELL = ['), sw.indexOf('];', sw.indexOf('const SHELL = [')));
const shell = [...shellBlock.matchAll(/'([^']+)'/g)].map((m) => m[1]);
const shellFiles = shell.filter((s) => s !== './' && !s.endsWith('/'));

const all = [...new Set([...shellFiles, ...listed.map((e) => e.path)])];
let raw = 0;
let gz = 0;
for (const f of all) {
  try {
    const buf = await readFile(join(root, f));
    raw += buf.byteLength;
    gz += gzipSync(buf, { level: 6 }).byteLength;
  } catch {
    // a shell path that is not a file (a route, a directory) is not bytes
  }
}

console.log(`install: ${all.length} paths, ${raw} raw, ${gz} gzipped`);
console.log(`dead: ${dead.length} paths, ${dead.reduce((n, d) => n + d.raw, 0)} raw, ${dead.reduce((n, d) => n + d.gzip, 0)} gzip-9`);
for (const d of dead) console.log(`  DEAD ${d.path}  raw=${d.raw} gzip9=${d.gzip}  namedBy=[${d.namedBy.join(',')}]`);
