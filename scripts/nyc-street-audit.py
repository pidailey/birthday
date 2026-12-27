"""Offline audit and census enrichment. Requires Python, pyproj and Shapely 2.
Run from the repo root with the census CSV path. No base pack is rewritten."""
from pathlib import Path
from collections import defaultdict, Counter
import csv, gzip, hashlib, json, math, sys
import numpy as np
from pyproj import Transformer
from shapely import Polygon, STRtree, intersection, area, is_valid, make_valid, points, normalize, to_wkb


root=Path("public/nyc-data")
manifest=json.loads((root/"manifest.json").read_text())
tr=Transformer.from_crs(4326,32618,always_xy=True)
# Match the decimetre encoding of build-nyc-data.py, never match on name.
families={"Platanus":"P","Quercus":"Q","Gleditsia":"L","Robinia":"L","Styphnolobium":"L","Ginkgo":"G","Acer":"M","Liquidambar":"M","Ulmus":"U","Zelkova":"U","Tilia":"T","Pyrus":"T","Pinus":"C","Picea":"C","Juniperus":"C"}
lookup=defaultdict(list)
source=Path(sys.argv[1])
with source.open() as f:
    for r in csv.DictReader(f):
        if not r["longitude"] or not r["latitude"]: continue
        e,n=tr.transform(float(r["longitude"]),float(r["latitude"]))
        genus=(r["spc_latin"] or "-").split()[0]
        lookup[round((e-580000)*10),round((4512000-n)*10),int(r["tree_dbh"] or 10)].append(families.get(genus,"-"))
glyphs={}
count=Counter()
data=Counter()
shapes=[]
stems=[]
rows=[]
ground=[]
bounds=[]
pack=""
for key,(file,off,length,*_) in sorted(manifest["tiles"].items()):
    if file!=pack: blob=(root/file).read_bytes();pack=file
    tile=json.loads(gzip.decompress(blob[off:off+length]))
    ox,oz=[int(c)*5120 for c in key.split(",")]
    h=2166136261
    codes=[]
    for x,z,d in tile["trees"]:
        for value in (x,z,d): h=((h^value)*16777619)&0xffffffff
        stems.append(((x+ox)/10,(z+oz)/10))
        rows.append((key,len(codes)))
        u,v=min(16,max(0,x/320)),min(16,max(0,z/320))
        i,j=min(15,int(u)),min(15,int(v))
        dx,dz=u-i,v-j
        a,b,c,e=[tile["grid"][j*17+i+k]/10 for k in (0,1,18,17)]
        ground.append(a+(b-a)*dx+(c-b)*dz if dx>=dz else a+(c-e)*dx+(e-a)*dz)
        found=lookup[x+ox,z+oz,d]
        char=found[0] if len(found)==1 else "-"
        codes.append(char)
        count[char]+=1
        data["unambiguous" if len(found)==1 else "ambiguous" if found else "missing"]+=1
    if codes: glyphs[key]=[h,"".join(codes)]
    def ring(r):return [((x+ox)/10,(z+oz)/10) for x,z in zip(r[::2],r[1::2])]
    for height,base,year,identifier,approx,poly in tile["b"]:
        p=Polygon(ring(poly[0]),[ring(r) for r in poly[1:]])
        shapes.append(p)
        bounds.append([base/10,(base+height)/10])
print("census",count,data,flush=True)
out=Path("src/nyc/tree-habits.json")

# Vertical intervals are indicative only. Shared edges have zero intersection
# area. Repair invalid rings only in this temporary analysis.
p=np.asarray(shapes,dtype=object)
bad=~is_valid(p)
p[bad]=make_valid(p[bad])
index=STRtree(p)
i,j=index.query(p,predicate="intersects")
pair=i<j
i,j=i[pair],j[pair]
a=area(intersection(p[i],p[j]))
y=np.array(bounds)
penetration=np.minimum(y[i,1],y[j,1])-np.maximum(y[i,0],y[j,0])
duplicate=(to_wkb(normalize(p[i]))==to_wkb(normalize(p[j]))) & (y[i]==y[j]).all(axis=1)
q=points(stems)
trees,owners=index.query(q,predicate="within")
# Ignore elevated projections that clear the base of the stem, and parts
# below the terrain. Retain the surveyed tuple and keep the join verifiable.
inside=set()
for stem,part in zip(trees,owners):
    if y[part,0]<ground[stem]+2.4 and y[part,1]>ground[stem]+.25:
        inside.add(stem)
blocked=defaultdict(list)
for stem in sorted(inside):
    key,row=rows[stem]
    blocked[key].append(row)
for key,mask in blocked.items():glyphs[key].append(mask)
out.write_text(json.dumps({"source":"NYC 2015 Street Tree Census uvpi-gqnh","sha256":hashlib.sha256(source.read_bytes()).hexdigest(),"tiles":glyphs},separators=(',',':'))+"\n")
def site(x,z):
    angle=math.atan2(24,112)
    c,s=math.cos(angle),math.sin(angle)
    return 3778+(x-18)*c+(z-5)*s,2241-(x-18)*s+(z-5)*c
core=Polygon([site(x,z) for x,z in [(3.65,-10.35),(32.35,-10.35),(32.35,20.35),(3.65,20.35)]])
report=dict(tiles=len(manifest["tiles"]),parts=len(p),invalid=int(bad.sum()),trees=len(stems),stemsInsideFootprints=len(set(trees)),stemsAtGroundLevel=len(inside),exactDuplicateVolumes=int(duplicate.sum()),touchOrUnder1cm2=int((a<.0001).sum()),positiveAreaAbove1m2AndHeightOverlap=int(((a>1)&(penetration>.1)).sum()),separatedVertically=int(((a>1)&(penetration<=.1)).sum()),coreInteriorOverlaps=int((area(intersection(p[index.query(core)],core))>.01).sum()))
print(json.dumps(report,indent=2))
