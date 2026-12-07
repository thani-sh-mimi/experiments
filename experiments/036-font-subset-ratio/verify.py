import pathlib, json
from fontTools.ttLib import TTFont
from fontTools.pens.recordingPen import DecomposingRecordingPen
SITE=pathlib.Path('/root/github/aivara-se/.website')
used={int(c,16) for c in json.load(open('results.json'))['used_codepoints']}
out={}
for name,src in [('inter','inter-latin.woff2'),('space-grotesk','space-grotesk-latin.woff2')]:
    orig=TTFont(SITE/'static/fonts'/src); sub=TTFont(pathlib.Path('out')/(name+'-used.woff2'))
    oc, sc = orig.getBestCmap(), sub.getBestCmap()
    missing=sorted(hex(c) for c in used if c not in oc)
    bad=[]
    for cp in sorted(used):
        if cp not in oc or cp not in sc: continue
        a,b=DecomposingRecordingPen(orig.getGlyphSet()),DecomposingRecordingPen(sub.getGlyphSet())
        orig.getGlyphSet()[oc[cp]].draw(a); sub.getGlyphSet()[sc[cp]].draw(b)
        if a.value!=b.value: bad.append(hex(cp))
    var = 'fvar' in orig and len(orig['fvar'].axes)
    print(f'{name}: axes={var} orig_cmap={len(oc)} sub_cmap={len(sc)} not_in_original={missing} outline_diffs={len(bad)} {bad[:8]}')
    # advance widths must match too
    aw=[(hex(cp), orig['hmtx'][oc[cp]], sub['hmtx'][sc[cp]]) for cp in sorted(used) if cp in oc and cp in sc and orig['hmtx'][oc[cp]][0]!=sub['hmtx'][sc[cp]][0]]
    print(f'   advance-width diffs: {len(aw)} {aw[:5]}')
    out[name]={'interpolated':bool(var),'not_in_original':missing,'outline_diffs':len(bad)}
# where are the four missing glyphs used?
import re, html
for cp in [0x2192,0x221a,0x2248,0x2318]:
    hits=[]
    for p in sorted(SITE.rglob('*.html')):
        s=p.read_text()
        if chr(cp) in html.unescape(s): hits.append(str(p.relative_to(SITE)))
    print(hex(cp), chr(cp), len(hits), hits[:3])
