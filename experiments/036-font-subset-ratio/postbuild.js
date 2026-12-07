// The step a build would run after prerender: read every codepoint the built pages print,
// subset the two fonts to exactly that set, write them into build/fonts/.
import subsetFont from 'subset-font';
import { readFileSync, readdirSync, statSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
const ROOT = '/root/github/aivara-se/.website';
function htmlFiles(dir, out = []) {
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    if (e.isDirectory()) htmlFiles(p, out);
    else if (e.name.endsWith('.html')) out.push(p);
  }
  return out;
}
const t0 = performance.now();
const cps = new Set();
for (const f of htmlFiles(join(ROOT, 'build'))) {
  const s = readFileSync(f, 'utf8').replace(/<(script|style)[^>]*>[\s\S]*?<\/\1>/gi, '').replace(/<[^>]+>/g, ' ');
  const text = s
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/&amp;/g, '&')
    .replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
    .replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16)));
  for (const ch of text) {
    const c = ch.codePointAt(0);
    if (c >= 0x20) cps.add(c);
  }
}
const chars = [...cps].sort((a, b) => a - b).map((c) => String.fromCodePoint(c)).join('');
const tRead = performance.now();
mkdirSync(join(ROOT, 'build/fonts'), { recursive: true });
const sizes = {};
for (const name of ['inter-latin.woff2', 'space-grotesk-latin.woff2']) {
  const src = readFileSync(join(ROOT, 'static/fonts', name));
  const out = await subsetFont(src, chars, { targetFormat: 'woff2' });
  writeFileSync(join(ROOT, 'build/fonts', name), out);
  sizes[name] = { from: src.length, to: out.length };
}
console.log(JSON.stringify({ codepoints: cps.size, readMs: Math.round(tRead - t0), totalMs: Math.round(performance.now() - t0), sizes }));
