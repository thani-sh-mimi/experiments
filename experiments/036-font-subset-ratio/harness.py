import re, html, pathlib, subprocess, json, sys
SITE = pathlib.Path('/root/github/aivara-se/.website/build')
OUT = pathlib.Path('out'); OUT.mkdir(exist_ok=True)

# 1. every codepoint the built site actually prints
texts = []
for p in sorted(SITE.rglob('*.html')):
    s = p.read_text()
    s = re.sub(r'<(script|style)[^>]*>.*?</\1>', '', s, flags=re.S)
    s = re.sub(r'<[^>]+>', ' ', s)
    texts.append(html.unescape(s))
body = re.sub(r'\s+', ' ', ''.join(texts)).strip()
used = sorted({ord(c) for c in body})
print('pages', len(list(SITE.rglob('*.html'))), 'chars', len(body), 'codepoints', len(used))

# 2. the safe set: anything a future entry in this language may need
safe = set(range(0x20, 0x7f)) | set(range(0xa0, 0x100))  # ASCII + Latin-1
safe |= {0x2013,0x2014,0x2018,0x2019,0x201c,0x201d,0x2026,0x2192,0x221a,0x2248,0x2318,0x00b7}
safe = sorted(safe)

def charset_file(cps, name):
    f = OUT/name
    f.write_text(','.join(f'U+{c:04X}' for c in cps))
    return f

def subset(src, cps, name):
    dst = OUT/name
    arg = charset_file(cps, name+'.txt')
    subprocess.run(['pyftsubset', str(src), f'--unicodes-file={arg}',
                    '--flavor=woff2', f'--output-file={dst}',
                    '--layout-features=*', '--no-hinting', '--desubroutinize'],
                   check=True)
    return dst.stat().st_size

fonts = {
 'inter':'/root/github/aivara-se/.website/static/fonts/inter-latin.woff2',
 'space-grotesk':'/root/github/aivara-se/.website/static/fonts/space-grotesk-latin.woff2',
}
res = {}
for name, path in fonts.items():
    base = pathlib.Path(path).stat().st_size
    exact = subset(path, used, f'{name}-used.woff2')
    safe_n = subset(path, safe, f'{name}-safe.woff2')
    res[name] = {'original': base, 'to_used_codepoints': exact, 'to_safe_set': safe_n}
    print(f'{name:14s} original {base:6d}  used({len(used)}) {exact:6d}  safe({len(safe)}) {safe_n:6d}')

tot = {k: sum(v[k] for v in res.values()) for k in ('original','to_used_codepoints','to_safe_set')}
print(json.dumps(tot))
print('saved pct used  %.1f' % (100*(1-tot['to_used_codepoints']/tot['original'])))
print('saved pct safe  %.1f' % (100*(1-tot['to_safe_set']/tot['original'])))
json.dump({'used_codepoints':[hex(c) for c in used],'used_count':len(used),
           'safe_count':len(safe),'fonts':res,'totals':tot}, open('results.json','w'), indent=2)
