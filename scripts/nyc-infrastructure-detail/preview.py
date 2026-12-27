"""Original source-evidence diagrams; diagram simplification is not atlas geometry."""
import argparse,gzip,json,html
from pathlib import Path
from geometry import undelta
from collect import PILOT,LAYERS
from shapely.geometry import Polygon,LineString
COLORS={'hydro':('#b8dce6','#5b9cb7'),'roadbed':('#abb3bc','#858c94'),'sidewalk':('#e9ca88','#bb9650'),'curb':('none','#8b3b22'),'open_space':('#a9d29d','#6c9f55'),'park_property':('none','#26813d'),'cscl':('none','#583c9e'),'bridge_outline':('none','#da4b6a'),'access_area':('#bc81e2','#8339af'),'access_point':('#8c29c5','#432764')}
ORDER=list(COLORS)
def path(points,close):
    if len(points)<2:return ''
    return 'M'+' '.join(f'{x/2:.1f},{z/2:.1f}' for x,z in points)+('Z' if close else '')
def row_paths(g):
    tag,parts=g
    if tag=='P':return [('point',x/20,z/20) for x,z in parts]
    out=[]
    for scale,p in parts:
        geom=lambda d:[(x/scale,z/scale) for x,z in undelta(d,scale)]
        if tag=='L':
            line=LineString(geom(p)).simplify(.9,preserve_topology=True);out.append(('path',path(line.coords,False)))
        else:
            poly=Polygon(geom(p[0]),[geom(r) for r in p[1:]]).simplify(.9,preserve_topology=True)
            out.append(('path',path(poly.exterior.coords,True)+''.join(path(r.coords,True) for r in poly.interiors)))
    return out
def main():
    p=argparse.ArgumentParser();p.add_argument('out');a=p.parse_args();root=Path(a.out);ix=json.loads((root/'index.json').read_text());cv=json.loads((root/'coverage.json').read_text())
    packs=[(root/r['file']).read_bytes() for r in ix['packs']]
    def rows(tile,layer):
        for q in ix['tiles'][tile].get(layer,[]):yield from json.loads(gzip.decompress(packs[q['pack']][q['offset']:q['offset']+q['length']]))['rows']
    s=['<svg xmlns="http://www.w3.org/2000/svg" width="1110" height="995" viewBox="0 0 1110 995">','<rect width="1110" height="995" fill="#f7f7f2"/><g font-family="sans-serif" fill="#253444">','<text x="20" y="25" font-size="19" font-weight="bold">Manhattan infrastructure — 12 source-evidence tiles</text>','<text x="20" y="46" font-size="12">512 m each · diagram geometry simplified 0.9 m only · overlap is not a road connection · shaded background is not surveyed land</text>'];examples=[]
    for j,(tile,label) in enumerate(PILOT.items()):
        x=20+(j%4)*274;y=62+(j//4)*290
        s.append(f'<g transform="translate({x},{y})"><text y="12" font-size="11" font-weight="bold">{html.escape(tile+" · "+label)}</text><g transform="translate(0,18)"><rect width="256" height="256" fill="#f5f2e6" stroke="#9aa1a9"/>')
        for k in ORDER:
            rr=list(rows(tile,k));fill,stroke=COLORS[k]
            s.append(f'<g fill="{fill}" fill-rule="evenodd" stroke="{stroke}" stroke-width="{0.65 if k in ("curb","cscl","bridge_outline") else .38}" opacity=".83">')
            for r in rr:
                for q in row_paths(r[3]):
                    if q[0]=='point':s.append(f'<circle cx="{q[1]:.2f}" cy="{q[2]:.2f}" r="1.5"/>')
                    elif q[1]:s.append(f'<path d="{q[1]}"/>')
            s.append('</g>')
        s.append('</g></g>')
        preferred=['roadbed','curb','sidewalk','cscl','open_space','hydro','bridge_outline','park_property']
        for k in (preferred[j%len(preferred):]+preferred[:j%len(preferred)]):
            r=next(rows(tile,k),None)
            if r:
                ds=LAYERS[k][0] if k in LAYERS else 'inkn-q76z' if k=='cscl' else 'prior archive'
                examples.append({'tile':tile,'location':label,'layer':k,'sourceId':r[0],'source':('https://data.cityofnewyork.us/d/'+ds) if ds!='prior archive' else 'offline/nyc-infrastructure/sources.json#structure','flags':r[2],'coverage':cv['tiles'][tile]['layers'][k]['status']});break
    for k in ('access_point','access_area'):
        for tile in ix['tiles']:
            r=next(rows(tile,k),None)
            if r:
                examples.append({'tile':tile,'layer':k,'sourceId':r[0],'source':'https://data.cityofnewyork.us/d/'+LAYERS[k][0],'flags':r[2],'coverage':cv['tiles'][tile]['layers'][k]['status'],'attributes':r[1]});break
    for j,(k,(fill,stroke)) in enumerate(COLORS.items()):
        x=20+(j%5)*215;y=940+(j//5)*20;s.append(f'<rect x="{x}" y="{y}" width="18" height="10" fill="{fill}" stroke="{stroke}"/><text x="{x+24}" y="{y+10}" font-size="11">{k.replace("_"," ")}</text>')
    s.append('</g></svg>');(root/'pilot-diagrams.svg').write_text('\n'.join(s)+'\n');(root/'examples.json').write_text(json.dumps(examples,sort_keys=True,indent=1)+'\n')
if __name__=='__main__':main()
