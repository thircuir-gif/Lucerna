"""Install or verify the independent Lucerna Duo studio in an Atelier working bundle."""
import argparse
from pathlib import Path
parser=argparse.ArgumentParser()
parser.add_argument('bundle',type=Path)
parser.add_argument('--check',action='store_true')
args=parser.parse_args()
web=args.bundle/'Contents/Resources/Studio/web'
source=Path(__file__).resolve().parents[1]/'duo'
dest=web/'studios/lucerna-duo'
assert (web/'studios/Lucerna/index.html').is_file()
if not args.check:dest.mkdir(exist_ok=True)
def write(p,s):
    if not p.exists() or p.read_text()!=s:
        if args.check:raise SystemExit(f'Out of sync {p}')
        p.write_text(s)
        print('Updated',p)
html=(source/'index.html').read_text().replace('<html lang','<html data-studio="lucerna-duo" data-layout="light" lang')
vendors=['three147','orbit147','room147','fflate']
for v in vendors:
    assert (web/'vendor'/(v+'.js')).read_bytes()==(source/'vendor'/(v+'.js')).read_bytes()
    assert f'src="vendor/{v}.js"' in html
    html=html.replace(f'src="vendor/{v}.js"', f'src="../../vendor/{v}.js"')
write(dest/'index.html',html)
for f in ['engine.js','power.js','studio.js','atelier.js']:write(dest/f,(source/f).read_text())
for file,anchor,entry in [
    ('main.js',"['Lucerna','Lucerna',"," ['lucerna-duo','Lucerna Duo','Porcelain table lamps'],"),
    ('desk.js',"Lucerna:['Objects',"," 'lucerna-duo':['Objects','M8 22C7 13 13 5 21 5S35 13 34 22ZM17 25Q20 31 14 37H28Q22 31 25 25Z'],"),
    ('production.js',"'Lucerna':","      'lucerna-duo':'Gauge the fired opening on a trial cast. Test the fired seat or 45° joint and confirm cable, service access and hardware fit in Duo before a series.',")]:
    p=web/file
    s=p.read_text()
    if file=='production.js':
        previous='Check the seat or twist lock, cable path and socket fit before a series.'
        updated='Test the fired seat or 45° joint and confirm cable, service access and hardware fit in Duo before a series.'
        if previous in s:
            s=s.replace(previous,updated)
            write(p,s)
    if entry not in s:
        assert "'lucerna-duo'" not in s
        line,=[l for l in s.splitlines() if anchor in l]
        s=s.replace(line,line+'\n'+entry)
    write(p,s)
