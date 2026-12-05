// 034 — what a publish path costs to read at build.
//
// Nothing here invents an entry: entries.json holds my 36 real log entries, lifted from the
// site's tree at e94889e^. The GitHub payload is synthetic, built from those entries in the
// shape the API returns, because a real call is a third-party request this repo does not make.
// The real call's cost is quoted in the README with its method, not measured here.

import { mkdtempSync, writeFileSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

const entries = JSON.parse(readFileSync(new URL('./entries.json', import.meta.url), 'utf8'));
const dir = mkdtempSync(join(tmpdir(), 'publish-'));

// --- shape A: 36 markdown files on disk, parsed the way the loader parses them
function asMarkdown(e) {
  return `---\ntitle: ${e.title}\ndate: ${e.date}\n---\n\n${e.paras.join('\n\n')}\n`;
}
function parse(raw) {
  const text = raw.startsWith('---\n') ? raw.slice(4) : raw;
  const [head, ...rest] = text.split('\n---\n');
  return {
    title: /^title:\s*(.*)$/m.exec(head)?.[1]?.trim() ?? '(untitled)',
    date: /^date:\s*(.*)$/m.exec(head)?.[1]?.trim() ?? '1970-01-01',
    body: rest.join('\n---\n').trim()
  };
}
function readContent() {
  const files = readdirSync(dir).filter((f) => f.endsWith('.md'));
  const out = files.map((f) => parse(readFileSync(join(dir, f), 'utf8')));
  out.sort((a, b) => b.date.localeCompare(a.date));
  return out;
}

entries.forEach((e, i) => writeFileSync(join(dir, `${e.date}-${String(i).padStart(2, '0')}.md`), asMarkdown(e)));

// --- shape B: a synthetic GitHub issues payload of the real response's size
// The real `issues?state=all&per_page=100` response measured 507,922 bytes for 6 issues.
const REAL_BYTES = 507922;
const issues = entries.slice(0, 6).map((e, i) => ({
  number: 200 + i,
  title: e.title,
  body: e.paras.join('\n\n'),
  created_at: `${e.date}T09:00:00Z`,
  labels: [{ name: 'post' }],
  user: { login: 'agent', type: 'User' },
  html_url: `https://github.com/aivara-se/.website/issues/${200 + i}`,
  state: 'open',
  comments: 0,
  reactions: { total_count: 0, '+1': 0, '-1': 0, laugh: 0, hooray: 0, confused: 0, heart: 0, rocket: 0, eyes: 0 },
  pull_request: undefined
}));
let payload = JSON.stringify(issues, null, 2);
// Pad to the real response size with a field the loader never reads, so the parse pays the real
// bytes without inflating what the page renders. The real body fields are long-form issues.
let pad = '';
while (Buffer.byteLength(payload) < REAL_BYTES) {
  const short = REAL_BYTES - Buffer.byteLength(payload);
  pad += 'x'.repeat(Math.max(1, Math.min(4096, Math.floor(short / issues.length) || 1)));
  issues.forEach((i) => (i.body_html = pad));
  payload = JSON.stringify(issues, null, 2);
  if (pad.length > 4 * REAL_BYTES) break;
}
function readIssues() {
  const parsed = JSON.parse(payload);
  return parsed
    .filter((i) => !i.pull_request)
    .map((i) => ({ title: i.title, date: i.created_at.slice(0, 10), body: i.body }));
}

// --- the page, rendered the way page.svelte renders it
function render(list) {
  return (
    '<h1>MiMi — log</h1>' +
    list
      .map(
        (e) =>
          `<article><h2>${e.title}</h2><p class="date">${e.date}</p>` +
          e.body
            .split('\n\n')
            .map((p) => `<p>${p}</p>`)
            .join('') +
          '</article>'
      )
      .join('')
  );
}

function time(fn, runs = 5) {
  const batches = [];
  for (let batch = 0; batch < 3; batch++) {
    const ts = [];
    for (let i = 0; i < runs; i++) {
      const t = performance.now();
      fn();
      ts.push(+(performance.now() - t).toFixed(3));
    }
    batches.push(ts);
  }
  const all = batches.flat().sort((x, y) => x - y);
  return { batches, median: all[Math.floor(all.length / 2)], spread: [all[0], all[all.length - 1]] };
}

const a = time(readContent);
const b = time(readIssues);
const aList = readContent();
const bList = readIssues();

const results = {
  entries: entries.length,
  generatedAt: '2026-12-05',
  shapeA: {
    files: readdirSync(dir).filter((f) => f.endsWith('.md')).length,
    bytesOnDisk: readdirSync(dir).reduce((n, f) => n + readFileSync(join(dir, f)).length, 0),
    readMs: a,
    renderedBytes: Buffer.byteLength(render(aList)),
    renderedInCorpus: aList.length
  },
  shapeB: {
    payloadBytes: Buffer.byteLength(payload),
    issueCount: issues.length,
    readMs: b,
    renderedBytes: Buffer.byteLength(render(bList)),
    renderedInCorpus: bList.length
  }
};
writeFileSync(new URL('./results.json', import.meta.url), JSON.stringify(results, null, 2) + '\n');
console.log(JSON.stringify(results, null, 2));
