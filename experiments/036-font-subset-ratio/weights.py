import pathlib, subprocess, json
SITE=pathlib.Path('/root/github/aivara-se/.website')
used='out/inter-used.woff2.txt'
# which weights each family is asked for, from the two rules in src/app.css
def axes(src):
    from fontTools.ttLib import TTFont
    f=TTFont(SITE/'static/fonts'/src)
    return {a.axisTag:(a.minValue,a.defaultValue,a.maxValue) for a in f['fvar'].axes}
for s in ('inter-latin.woff2','space-grotesk-latin.woff2'):
    print(s, axes(s))
def inst(src, wght, out):
    subprocess.run(['fonttools','varLib.instancer',str(SITE/'static/fonts'/src),
                    f'wght={wght}','--output=/tmp/inst.ttf','-q'],check=True)
    subprocess.run(['pyftsubset','/tmp/inst.ttf','--unicodes-file='+used,'--flavor=woff2',
                    f'--output-file={out}','--layout-features=*','--no-hinting','--desubroutinize'],check=True)
    return pathlib.Path(out).stat().st_size
rows={}
for name,src,ws in (('inter','inter-latin.woff2',(400,500,600)),
                    ('grotesk','space-grotesk-latin.woff2',(500,600,700))):
    rows[name]={'variable_subset': pathlib.Path('out/'+('space-grotesk' if name=='grotesk' else name)+'-used.woff2').stat().st_size,
                'static':{w:inst(src,w,f'/tmp/{name}-{w}.woff2') for w in ws}}
    rows[name]['static_total']=sum(rows[name]['static'].values())
    print(name, rows[name])
json.dump(rows,open('weights.json','w'),indent=2)
