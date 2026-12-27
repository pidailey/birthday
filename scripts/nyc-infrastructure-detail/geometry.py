"""Source observation indexing, projected metric clipping and fixed-point encoding."""
from __future__ import annotations
import math,json,hashlib
from collections import defaultdict
from shapely import geometry as sg, transform, STRtree
from shapely.geometry import shape
from shapely.geometry.polygon import orient
from pyproj import Transformer
TR=Transformer.from_crs(4326,32618,always_xy=True)
SIZE=512;E0=580000;N0=4512000;Q=10
def canon(x):return json.dumps(x,sort_keys=True,separators=(",",":"),ensure_ascii=False,allow_nan=False).encode()
def sha(x):return hashlib.sha256(canon(x)).hexdigest()
def xy(tid):return tuple(map(int,tid.split(",")))
def origin(tid):a,b=xy(tid);return a*SIZE,b*SIZE
def bounds(tid):
    x,z=origin(tid);return sg.box(x,z,x+SIZE,z+SIZE)
def transform_geom(raw):
    g=shape(raw)
    if g.is_empty:raise ValueError("empty source geometry")
    lo,bot,hi,top=g.bounds
    if not(-74.3<lo<=hi<-73.6 and 40.4<bot<=top<41):raise ValueError("outside WGS84 NYC range")
    if not g.is_valid:raise ValueError("invalid source geometry")
    def project(x,y):
        e,n=TR.transform(x,y,errcheck=True);return e-E0,N0-n
    p=transform(g,project,interleaved=False)
    if p.is_empty or not p.is_valid:raise ValueError("invalid projection")
    return p
def parts(g,kind):
    if g.is_empty:return
    if g.geom_type==kind:yield g
    elif hasattr(g,"geoms"):
        for child in g.geoms:yield from parts(child,kind)
def qpoints(coords,tid,closed=False,scale=Q):
    x,z=origin(tid);out=[]
    for a,b,*rest in coords:
        p=(round(a*scale)-x*scale,round(b*scale)-z*scale)
        if not(0<=p[0]<=SIZE*scale and 0<=p[1]<=SIZE*scale):raise ValueError("quantization outside tile")
        if not out or p!=out[-1]:out.append(p)
    if closed and len(out)>1 and out[0]==out[-1]:out.pop()
    # Lossless at the chosen integer precision: retain the original anchor and
    # endpoints, only discard an exactly collinear forward interior vertex.
    compact=[]
    for c in out:
        while len(compact)>=2:
            a,b=compact[-2:];ux,uz=b[0]-a[0],b[1]-a[1];vx,vz=c[0]-b[0],c[1]-b[1]
            if ux*vz-uz*vx or ux*vx+uz*vz<0:break
            compact.pop()
        compact.append(c)
    if len(compact)<(3 if closed else 2):raise ValueError("collapsed ring/line")
    return compact
def delta(points):
    out=[];x=z=0
    for a,b in points:out.extend((a-x,b-z));x,z=a,b
    return out
def undelta(v,scale=Q):
    if len(v)<2 or len(v)%2 or not all(type(x) is int for x in v):raise ValueError("invalid delta")
    pts=[];a=b=0
    for x,z in zip(v[::2],v[1::2]):
        a+=x;b+=z
        if not (0<=a<=SIZE*scale and 0<=b<=SIZE*scale):raise ValueError("outside tile")
        pts.append((a,b))
    return pts
def encode(g,tid):
    """Project/clip original components, preserve source line direction and ring orientation.
    Quantized geometry is derived; collapsed or invalid rings are rejected, not repaired."""
    tile=bounds(tid);out=[];bad=0
    if g.geom_type in ("Polygon","MultiPolygon"):
        for src in parts(g,"Polygon"):
            for p in parts(src.intersection(tile),"Polygon"):
                try:
                    if p.area<=0:raise ValueError("zero-area clip")
                    p=orient(p,sign=1.0 if src.exterior.is_ccw else -1.0)
                    # Decimetres normally. Retry a failing (especially narrow
                    # or hole-rich) polygon at cm representation before
                    # quarantining it; this is encoding precision, not survey accuracy.
                    for scale in (10,100):
                        try:
                            rings=[qpoints(r.coords,tid,True,scale) for r in [p.exterior,*p.interiors]]
                            q=sg.Polygon(rings[0],rings[1:])
                            if not q.is_valid or q.area<=0 or len(q.interiors)!=len(p.interiors):raise ValueError("invalid quantized polygon")
                            out.append([scale,[delta(r) for r in rings]]);break
                        except ValueError:
                            if scale==100:raise
                except ValueError:bad+=1
        return ["A",out] if out else None,bad
    if g.geom_type in ("LineString","MultiLineString"):
        for src in parts(g,"LineString"):
            segs=[]
            for line in parts(src.intersection(tile),"LineString"):
                if line.length<=0:continue
                a=src.project(sg.Point(line.coords[0]));b=src.project(sg.Point(line.coords[-1]))
                coords=list(line.coords) if a<=b else list(reversed(line.coords))
                segs.append((min(a,b),coords))
            for _,coords in sorted(segs,key=lambda x:x[0]):
                try:
                    for scale in (10,100):
                        try:q=qpoints(coords,tid,scale=scale);out.append([scale,delta(q)]);break
                        except ValueError:
                            if scale==100:raise
                except ValueError:bad+=1
        return ["L",out] if out else None,bad
    if g.geom_type in ("Point","MultiPoint"):
        # A border point has one canonical tile owner, not a duplicated entrance.
        x,z=origin(tid)
        for p in parts(g,"Point"):
            if x<=p.x<x+SIZE and z<=p.y<z+SIZE:out.append([round(p.x*Q)-x*Q,round(p.y*Q)-z*Q])
        return ["P",out] if out else None,bad
    raise ValueError("unsupported geometry")
def validate_encoded(v):
    mode,parts0=v
    if not parts0 or mode not in ("P","L","A"):raise ValueError("geometry kind")
    for p in parts0:
        if mode=="P":
            if len(p)!=2 or not all(type(a) is int and 0<=a<=5120 for a in p):raise ValueError("point")
        elif mode=="L":
            scale,d=p
            if scale not in (10,100):raise ValueError("precision")
            pts=undelta(d,scale)
            if len(pts)<2 or len(set(pts))<2:raise ValueError("line")
        else:
            scale,rs=p
            if scale not in (10,100):raise ValueError("precision")
            rings=[undelta(r,scale) for r in rs]
            if not rings or any(len(r)<3 for r in rings):raise ValueError("ring")
            g=sg.Polygon(rings[0],rings[1:])
            if not g.is_valid or g.area<=0:raise ValueError("polygon")
    return True
def nodes(row):
    g=row.get("the_geom",{});coords=g.get("coordinates",[]);status=row.get("status")
    if g.get("type")=="LineString":coords=[coords]
    try:
        lo,hi=int(row["from_level_code"]),int(row["to_level_code"])
        if status!="2" or lo in (0,99) or hi in (0,99) or not coords or any(a[-1]!=b[0] for a,b in zip(coords,coords[1:])):return None
        return [list(coords[0][0][:2])+[lo],list(coords[-1][-1][:2])+[hi]]
    except (ValueError,KeyError,IndexError,TypeError):return None
def width_mm(row):
    # The pinned OTI CSCL data dictionary identifies streetwidth as paved ft.
    try:
        x=float(row["streetwidth"])
        return round(x*304.8) if math.isfinite(x) and 0<x<=500 else None
    except (KeyError,ValueError,TypeError):return None
def estate():
    theta=math.atan2(24,112);c=math.cos(theta);s=math.sin(theta)
    return sg.Polygon([(3778+(x-18)*c+(z-5)*s,2241-(x-18)*s+(z-5)*c) for x,z in [(0,-14),(36,-14),(36,28),(0,28)]])
