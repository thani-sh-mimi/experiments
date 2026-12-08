// The install, measured one way only: shell `gzip -9`, the same command 038 used,
// so this figure is comparable to the 1,772,254 in the idea. Every path is written
// to a temp file and piped through gzip, because zlib's deflate and GNU gzip's
// disagree per file — measured on this tree, world.jpg is 878 bytes apart between
// them — so a total mixing the two methods is not a total.
//
//   bun run install-gzip9.ts <rev>
import { $ } from "bun";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";

const REPO = process.env.CHESS_REPO ?? "/root/github/aivara-se/learn-chess";
const rev = process.argv[2] ?? "origin/main";

const read = async (p: string) => {
  const r = await $`git -C ${REPO} show ${rev}:${p}`.quiet().nothrow();
  return r.exitCode === 0 ? r.stdout : null;
};

const sw = (await read("sw.js"))!.toString("utf8");
const shell = [...(sw.match(/const SHELL = \[([\s\S]*?)\];/)?.[1] ?? "").matchAll(/'([^']+)'/g)]
  .map((m) => m[1])
  .filter((p) => p !== "./");
const manifest = JSON.parse((await read("assets/manifest.json"))!.toString("utf8"));
const listed = manifest.assets.map((a: { path: string }) => a.path);

const dir = await mkdtemp(join(tmpdir(), "install-"));
const rows: { path: string; raw: number; gz: number }[] = [];
for (const p of [...new Set([...shell, ...listed])]) {
  const bytes = await read(p);
  if (!bytes) continue;
  const tmp = join(dir, p.replaceAll("/", "_"));
  await Bun.write(tmp, bytes);
  const gz = Number((await $`sh -c ${`gzip -9 -n -c ${JSON.stringify(tmp)} | wc -c`}`.quiet().text()).trim());
  rows.push({ path: p, raw: bytes.byteLength, gz });
}
await rm(dir, { recursive: true, force: true });

const raw = rows.reduce((n, r) => n + r.raw, 0);
const gz = rows.reduce((n, r) => n + r.gz, 0);
console.log(`${rev}: ${rows.length} files, ${raw.toLocaleString("en-US")} raw, ${gz.toLocaleString("en-US")} gzip -9`);
console.log(JSON.stringify({ rev, files: rows.length, raw, gz, rows }, null, 2));
