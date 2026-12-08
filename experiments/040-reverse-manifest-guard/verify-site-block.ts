/* The reverse of rule 4: a path assets/manifest.json lists must be named by
 * something that runs. Rule 4 already checks module -> manifest (line 324 of
 * scripts/verify-site.ts); this is manifest -> module, page ref, webmanifest,
 * or the shell's own list.
 *
 * Exempt by directory: assets/pieces/** — src/board/art.js builds those from a
 * template (`piecePath()`), so no literal string for a single piece exists.
 */
{
  const SHELL_SRC = await read('sw.js');
  const shellList = [...(SHELL_SRC.match(/const SHELL = \[([\s\S]*?)\];/)?.[1] ?? '').matchAll(/'([^']+)'/g)]
    .map((match) => match[1])
    .filter((p) => p !== './');
  const runtime: string[] = [await read('index.html'), await read('manifest.webmanifest')];
  for (const file of await glob('src/**/*.js')) runtime.push(await read(file));
  const namedSomewhere = runtime.join('\n');

  const TEMPLATED = 'assets/pieces/';
  const unnamed: string[] = [];
  for (const path of named) {
    if (path.startsWith(TEMPLATED)) continue;
    if (shellList.includes(path)) continue;
    if (namedSomewhere.includes(path)) continue;
    unnamed.push(path);
  }
  if (unnamed.length) {
    const bytes = unnamed.reduce((sum, p) => sum + (listed.find((e) => e.path === p)?.bytes ?? 0), 0);
    problems.push(`${MANIFEST} lists ${unnamed.length} paths that no module, page ref, webmanifest or SHELL entry names (${bytes} bytes): the worker downloads them on install and nothing draws them — ${unnamed.join(', ')}`);
  }
  checks.push(`every one of the ${listed.length - unnamed.length} manifest paths a screen can name is named by something, the ${[...named].filter((p) => p.startsWith(TEMPLATED)).length} piece sprites excepted by directory`);
}
