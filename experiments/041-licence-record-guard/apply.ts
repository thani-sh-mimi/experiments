#!/usr/bin/env bun
/* Insert check.ts.snippet into a worktree's scripts/verify-site.ts, before the
 * line that prints the checks. Refuses a tree that already carries it. */
import { readFileSync, writeFileSync } from 'node:fs';

const tree = process.argv[2];
if (!tree) throw new Error('usage: bun run apply.ts <tree>');
const target = `${tree}/scripts/verify-site.ts`;
const snippet = readFileSync('/root/work/attrib-spike/check.ts.snippet', 'utf8');
const source = readFileSync(target, 'utf8');
if (source.includes('the licence record')) throw new Error(`${target} already carries the check`);
const anchor = 'for (const c of checks) console.log(';
const at = source.indexOf(anchor);
if (at < 0) throw new Error(`no anchor in ${target}`);
writeFileSync(target, source.slice(0, at) + snippet.trimStart() + '\n' + source.slice(at));
console.log(`inserted ${snippet.trim().split('\n').length} lines into ${target}`);
