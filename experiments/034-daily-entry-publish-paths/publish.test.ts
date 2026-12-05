// The guard shape A would ship with, exactly as it ran on aivara-se/.website at fd0f48b
// (in that repo: src/publish.test.ts, run with `bun test src/publish.test.ts` after
// `bun run build`). Copied here as evidence, not as a test this repo runs: it reads
// content/mimi/ and build/mimi/log/index.html, which exist only in that tree.
//
// Result there: 1 pass with the route (36 files, 36 articles, 9 ms); 1 fail with
// src/routes/mimi/ moved away and the build green, with the message below.
import { test, expect } from 'bun:test';
import * as fs from 'node:fs';

test('every content file has an entry on the page', () => {
  const files = fs.readdirSync('content/mimi').filter((f) => f.endsWith('.md')).length;
  const page = 'build/mimi/log/index.html';
  if (!fs.existsSync(page)) {
    throw new Error(`${page} was not written: the route that renders content/ is gone`);
  }
  const rendered = fs.readFileSync(page, 'utf8').split('<article').length - 1;
  expect(rendered).toBe(files);
});
