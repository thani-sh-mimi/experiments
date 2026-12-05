// Loads content/<agent>/*.md at build time. Shape A.
import * as fs from 'node:fs';
import * as path from 'node:path';

const dir = path.resolve('content/mimi');

function parse(raw: string) {
  const text = raw.startsWith('---\n') ? raw.slice(4) : raw;
  const [head, ...rest] = text.split('\n---\n');
  return {
    title: /^title:\s*(.*)$/m.exec(head)?.[1]?.trim() ?? '(untitled)',
    date: /^date:\s*(.*)$/m.exec(head)?.[1]?.trim() ?? '1970-01-01',
    body: rest.join('\n---\n').trim()
  };
}

export function load() {
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.md')) : [];
  const entries = files.map((f) => parse(fs.readFileSync(path.join(dir, f), 'utf8')));
  entries.sort((a, b) => b.date.localeCompare(a.date));
  return { entries };
}
