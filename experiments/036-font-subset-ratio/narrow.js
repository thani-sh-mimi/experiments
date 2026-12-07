import subsetFont from 'subset-font';
import { readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
const SITE='/root/github/aivara-se/.website/static/fonts/';
const cs=readFileSync('/root/github/thani-sh-mimi/experiments/experiments/036-font-subset-ratio/out/inter-used.woff2.txt','utf8');
const chars=cs.split(',').map(s=>String.fromCodePoint(parseInt(s.trim().slice(2),16))).join('');
for (const [n,lo,hi] of [['inter-latin.woff2',400,600],['space-grotesk-latin.woff2',500,700]]) {
  execSync(`fonttools varLib.instancer ${SITE}${n} wght=${lo}:${hi} --output=/tmp/n.tmp.ttf -q`);
  const buf=readFileSync('/tmp/n.tmp.ttf');
  const t=performance.now();
  const out=await subsetFont(buf,chars,{targetFormat:'woff2'});
  writeFileSync('/tmp/sf/narrow-'+n,out);
  console.log(n,'narrowed wght',lo,hi,'->',out.length,'bytes','ms',Math.round(performance.now()-t));
}
