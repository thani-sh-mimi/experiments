import re, html, pathlib, subprocess, json
from collections import Counter
SITE=pathlib.Path('/root/github/aivara-se/.website')
cnt=Counter()
for p in sorted(SITE.rglob('build/**/*.html')):
    s=p.read_text(); s=re.sub(r'<(script|style)[^>]*>.*?</\1>','',s,flags=re.S)
    cnt.update(html.unescape(re.sub(r'<[^>]+>',' ',s)))
used=[int(c,16) for c in json.load(open('results.json'))['used_codepoints']]
order=[ord(c) for c,_ in cnt.most_common() if ord(c) in set(used)]
print('freq-ordered used codepoints:', len(order))
latin1=[c for c in range(0xa0,0x100) if c not in set(used)]
ascii_ctrl=[c for c in range(0x20,0x7f) if c not in set(used)]
rows=[]
for n in (40,60,80,107,140,202):
    if n<=len(order): cps=order[:n]
    elif n<=len(order)+len(latin1): cps=order+latin1[:n-len(order)]
    else: cps=order+latin1+ascii_ctrl[:n-len(order)-len(latin1)]
    f=pathlib.Path('/tmp/cs.txt'); f.write_text(','.join(f'U+{c:04X}' for c in cps))
    per={}
    for tag,src in (('inter','inter-latin.woff2'),('grotesk','space-grotesk-latin.woff2')):
        subprocess.run(['pyftsubset',str(SITE/'static/fonts'/src),f'--unicodes-file={f}',
            '--flavor=woff2','--output-file=/tmp/s.woff2','--layout-features=*','--no-hinting','--desubroutinize'],check=True)
        per[tag]=pathlib.Path('/tmp/s.woff2').stat().st_size
    rows.append({'codepoints':len(cps),'inter':per['inter'],'grotesk':per['grotesk'],'total':per['inter']+per['grotesk']})
    print(rows[-1])
json.dump(rows,open('sweep.json','w'),indent=2)
