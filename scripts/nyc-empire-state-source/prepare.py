"""Generate a compact historical-source crown adapted to the existing mapped Empire State Building body and antenna. No network or source shader execution."""
import base64, hashlib, json, math, pathlib, zlib, collections
import numpy as np
HERE=pathlib.Path(__file__).resolve().parent
ROOT=HERE.parent.parent
GAME=ROOT/'public'/'nyc-data'
SOURCE=ROOT/'offline'/'empire-state-source'
raw=(SOURCE/'source.gltf').read_bytes()
assert hashlib.sha256(raw).hexdigest()=='29f1328c2d2ab82314b16bb10471e8f6d1f277afb6624da5087c036e03cf5333'
assert hashlib.sha256((SOURCE/'source.kml').read_bytes()).hexdigest()=='734f9ab1a8fd4aba10031e2e1ae4e6b768720be869b36834ae569d6b4847dc8e'
j=json.loads(raw)
assert j['asset']['version']=='1.0'
assert not j.get('images') and not j.get('textures')
assert len(j['buffers'])==1
buffer=next(iter(j['buffers'].values()))
prefix='data:application/octet-stream;base64,'
assert buffer['uri'].startswith(prefix)
data=base64.b64decode(buffer['uri'][len(prefix):],validate=True)
assert len(data)==buffer['byteLength']
def accessor(name):
 a=j['accessors'][name]; v=j['bufferViews'][a['bufferView']]
 assert v['buffer'] in j['buffers'] and 0<=v.get('byteOffset',0)<=len(data)-v['byteLength']
 types={5123:np.dtype('<u2'),5126:np.dtype('<f4')}
 d=types[a['componentType']]; c={'SCALAR':1,'VEC3':3}[a['type']]
 stride=a.get('byteStride',0) or c*d.itemsize
 assert stride==c*d.itemsize
 size=a['count']*stride; offset=a.get('byteOffset',0)
 assert 0<=offset<=v['byteLength']-size
 return np.frombuffer(data,dtype=d,offset=v.get('byteOffset',0)+offset,count=a['count']*c).reshape((-1,c))
prim=j['meshes']['geometry0']['primitives']
assert all(x['mode']==4 and x['attributes']==prim[0]['attributes'] for x in prim)
p=accessor(prim[0]['attributes']['POSITION']).astype(float); normals=accessor(prim[0]['attributes']['NORMAL'])
f=np.concatenate([accessor(x['indices']).reshape(-1,3) for x in prim],axis=0)
assert np.isfinite(p).all() and np.isfinite(normals).all() and (f.max()<len(p))
assert np.max(np.abs(np.linalg.norm(normals,axis=1)-1))<.01
assert j['nodes']['node_0']['matrix']==[1,0,0,0,0,1,0,0,0,0,1,0,0,0,0,1]
assert j['nodes']['node_1']['matrix']==[1,0,0,0,0,0,-1,0,0,1,0,0,0,0,0,1]

# KML model relative-to-ground georeference; no vertical coordinate claim. WGS84
# tangent ENU local model position, published KML heading, ECEF inverse, UTM18N
# forward. No empirical fit or shift, and no scale/stretched dimensions.
A=6378137.0; E2=0.0066943799901413165; K0=.9996; lon=math.radians(-73.9863111); lat=math.radians(40.7487242)
heading=math.radians(.0136058); cp,sp=math.cos(lat),math.sin(lat); cl,sl=math.cos(lon),math.sin(lon)
enu_e=np.array([-sl,cl,0]); enu_n=np.array([-sp*cl,-sp*sl,cp]); N=A/math.sqrt(1-E2*sp*sp)
ecef0=np.array([N*cp*cl,N*cp*sl,N*(1-E2)*sp])
def xyz_to_latlon(x,y,z):
 ll=math.atan2(y,x); rho=math.hypot(x,y); phi=math.atan2(z,rho*(1-E2))
 for _ in range(8):
  n=A/math.sqrt(1-E2*math.sin(phi)**2)
  phi=math.atan2(z+E2*n*math.sin(phi),rho)
 return phi,ll
def utm(phi,ll):
 ep2=E2/(1-E2); s=math.sin(phi); c=math.cos(phi); t=math.tan(phi)**2
 n=A/math.sqrt(1-E2*s*s); C=ep2*c*c; aa=c*(ll-math.radians(-75))
 m=A*((1-E2/4-3*E2**2/64-5*E2**3/256)*phi-(3*E2/8+3*E2**2/32+45*E2**3/1024)*math.sin(2*phi)+(15*E2**2/256+45*E2**3/1024)*math.sin(4*phi)-(35*E2**3/3072)*math.sin(6*phi))
 x=500000+K0*n*(aa+(1-t+C)*aa**3/6+(5-18*t+t*t+72*C-58*ep2)*aa**5/120)
 y=K0*(m+n*math.tan(phi)*(aa**2/2+(5-t+9*C+4*C*C)*aa**4/24+(61-58*t+t*t+600*C-330*ep2)*aa**6/720))
 return np.array([x-580000,4512000-y])
def project(x,y):
 east=x*math.cos(heading)+y*math.sin(heading); north=-x*math.sin(heading)+y*math.cos(heading)
 return utm(*xyz_to_latlon(*(ecef0+east*enu_e+north*enu_n)))
xy=np.array([project(v[0],v[1]) for v in p])
# translate to local numerical comparison frame only after world projection
anchor=project(0,0); xy-=anchor
m=json.loads((GAME/'manifest.json').read_bytes())
name,off,ln,*_=m['tiles']['10,1']; member=(GAME/name).read_bytes()[off:off+ln]
assert [name,off,ln]==['row-+00-00.bin',193509,12548]
assert hashlib.sha256(member).hexdigest()=='8dfb9c1335967e83765c29633626b815ecdaffb1451ebe63de4b17251b6681f9'
fields=json.loads(zlib.decompress(member,wbits=31))
part=fields['b'][159]; assert part[3]==1015862
digest=hashlib.sha256(json.dumps(part,separators=(',',':')).encode()).hexdigest(); assert digest=='fc81fc2b81501c210610a08b5ff291c0545889eaa94d86870f0d6e6727a46d06'
game=np.array(part[5][0],dtype=float).reshape(-1,2)/10+[5120,512]-anchor
def cross2(a,b):return float(a[0]*b[1]-a[1]*b[0])
def poly_centroid(r):
    k=np.array([cross2(a,b) for a,b in zip(r,np.roll(r,-1,axis=0))])
    return ((r+np.roll(r,-1,axis=0))*k[:,None]).sum(axis=0)/(3*k.sum())
ground=f[np.all(np.abs(p[f,2])<.001,axis=1)];g=xy[ground]
areas=np.array([abs(cross2(t[1]-t[0],t[2]-t[0]))/2 for t in g])
center=poly_centroid(game);shift=center-(g.mean(axis=1)*areas[:,None]).sum(axis=0)/areas.sum()
assert np.allclose(shift,[-.1322377800510,-.9220820736200],atol=1e-8)
# A measured 3.899cm adjustment ensures 1cm no-contact with the adjacent
# mapped footprint, after the independent source centroid registration.
shift=np.array([-.0979171420523286,-.9035800012832321])
zshift=0.0 # genuine historical visual spire, current body/collision datum unchanged
tileXY=np.array([5120,512]);rawFaces=[list(map(tuple,t)) for t in p[f]]
# Remove only the exact two redundant inward faces coincident with the
# upward source cap, then split source T-junctions at the existing vertices.
assert len(rawFaces)==1854
assert set(rawFaces[992])==set(rawFaces[969]) or set(rawFaces[992])==set(rawFaces[970])
assert set(rawFaces[993])==set(rawFaces[969]) or set(rawFaces[993])==set(rawFaces[970])
rawFaces=[t for i,t in enumerate(rawFaces) if i not in (992,993)]
def edges(tris):return collections.Counter(tuple(sorted((a,b))) for t in tris for a,b in zip(t,t[1:]+t[:1]))
counts=edges(rawFaces);vertices=np.unique(p,axis=0);splits={}
for (a,b),n in counts.items():
    if n!=1:continue
    va,vb=np.array(a),np.array(b);d=vb-va;l2=d@d
    t=(vertices-va)@d/l2
    q=va+t[:,None]*d
    mask=(t>1e-8)&(t<1-1e-8)&(np.linalg.norm(vertices-q,axis=1)<1e-8)
    hits=vertices[mask]
    if len(hits)==1:splits[tuple(sorted((a,b)))]=tuple(hits[0])
assert len(splits)==72
out=[]
for f in rawFaces:
    matches=[(k,splits[tuple(sorted((a,b)))]) for k,(a,b) in enumerate(zip(f,f[1:]+f[:1])) if tuple(sorted((a,b))) in splits]
    if not matches:out.append(f);continue
    assert len(matches)==1
    k,mid=matches[0];a,b,c=f[k],f[(k+1)%3],f[(k+2)%3]
    out.extend([[a,mid,c],[mid,b,c]])
rawFaces=out
assert len(rawFaces)==1924 and collections.Counter(edges(rawFaces).values())=={2:2886}
# Exact canonical edge-plane intersection avoids adjacent-face cracks.
cut=15.;edgePoints={}
def hit(a,b):
    key=tuple(sorted([a,b]))
    if key not in edgePoints:
        u,v=map(np.array,key);q=u+(v-u)*((cut-u[2])/(v[2]-u[2]));q[2]=cut;edgePoints[key]=tuple(q)
    return edgePoints[key]
clipped=[]
for t in rawFaces:
    poly=[]
    for a,b in zip(t,t[1:]+t[:1]):
        if a[2]>=cut:poly.append(a)
        if (a[2]<cut<b[2]) or (b[2]<cut<a[2]):poly.append(hit(a,b))
    for k in range(1,len(poly)-1):clipped.append([poly[0],poly[k],poly[k+1]])
assert len(clipped)==1928
counts=edges(clipped)
assert collections.Counter(counts.values())=={1:36,2:2874}
seam=collections.defaultdict(list)
for (a,b),n in counts.items():
    if n==1:
        assert a[2]==b[2]==cut
        seam[a].append(b);seam[b].append(a)
assert all(len(v)==2 for v in seam.values())
first=next(iter(seam));ring=[first];prev=None;cur=first
while True:
    nxt=next(v for v in seam[cur] if v!=prev)
    if nxt==first:break
    assert nxt not in ring
    ring.append(nxt);prev,cur=cur,nxt
assert len(ring)==36
positions=[];faces=[];keys={}
def vid(v):
    key=tuple(np.round(v,9))
    if key not in keys:keys[key]=len(positions);positions.append(np.array(v,dtype=float))
    return keys[key]
def convert(v):
    x,z=project(v[0],v[1])+shift-tileXY
    return [x,part[1]/10+v[2]+zshift,z]
for t in clipped:faces.append([vid(convert(v)) for v in t])
upper=[vid(convert(v)) for v in ring];seamY=part[1]/10+cut+zshift;wallTop=seamY-.6
lower=[vid([x,wallTop,z]) for x,z in (game+anchor-tileXY)]
def ccw(r):
    q=np.array([positions[i][[0,2]] for i in r])
    return r if sum(cross2(a,b) for a,b in zip(q,np.roll(q,-1,axis=0)))>0 else r[::-1]
lower,upper=ccw(lower),ccw(upper)
dist,i,j=min((float(np.linalg.norm(positions[a][[0,2]]-positions[b][[0,2]])),i,j) for i,a in enumerate(lower) for j,b in enumerate(upper))
assert abs(dist-.006159603)<1e-5
lower=lower[i:]+lower[:i];upper=upper[j:]+upper[:j]
def progress(r):
    q=np.array([positions[i][[0,2]] for i in r]);d=np.linalg.norm(np.roll(q,-1,axis=0)-q,axis=1);return np.r_[0,np.cumsum(d)[:-1]]/d.sum(),float(d.sum())
la,lp=progress(lower);ua,up=progress(upper);L,U=len(lower),len(upper)
assert (L,U)==(10,36)
assert abs(lp-414.25587)<1e-4 and abs(up-414.37405)<1e-4
i=j=0;outward=[]
while i<L or j<U:
    an=la[(i+1)%L]+(1 if i+1>=L else 0) if i<L else math.inf
    bn=ua[(j+1)%U]+(1 if j+1>=U else 0) if j<U else math.inf
    if an<bn:
        a,b=lower[i%L],lower[(i+1)%L];t=[a,upper[j%U],b];i+=1
    else:
        a,b=upper[j%U],upper[(j+1)%U];t=[lower[i%L],a,b];j+=1
    v=np.array([positions[k] for k in t]);normal=np.cross(v[1]-v[0],v[2]-v[0])
    d=positions[b][[0,2]]-positions[a][[0,2]]
    outward.append(float(normal[[0,2]]@np.array([d[1],-d[0]])))
    faces.append(t)
assert len(faces)==1974 and min(outward)>0
allEdges=edges(faces);assert sum(n==1 for n in allEdges.values())==10 and max(allEdges.values())==2
directed=collections.Counter((a,b) for t in faces for a,b in zip(t,t[1:]+t[:1]))
assert all(directed[e]==directed[e[::-1]]==1 for e,n in allEdges.items() if n==2)
assert abs(max(v[1] for v in positions)-(part[1]/10+p[:,2].max()))<1e-9
def section_at(y):
    segments=[]
    for face in faces[1928:]:
        t=np.array([positions[i] for i in face]);hits=[]
        for a,b in zip(t,np.roll(t,-1,axis=0)):
            if (a[1]<y<b[1]) or (b[1]<y<a[1]):
                q=a+(b-a)*((y-a[1])/(b[1]-a[1]));hits.append(tuple(np.round(q[[0,2]],8)))
        assert len(hits)==2 and hits[0]!=hits[1];segments.append(tuple(hits))
    graph=collections.defaultdict(list)
    for a,b in segments:graph[a].append(b);graph[b].append(a)
    assert len(graph)==46 and all(len(v)==2 for v in graph.values())
    first=next(iter(graph));loop=[first];prev=None;cur=first
    while True:
        nxt=next(v for v in graph[cur] if v!=prev)
        if nxt==first:break
        assert nxt not in loop;loop.append(nxt);prev,cur=cur,nxt
    assert len(loop)==len(graph)
    for i,(a,b) in enumerate(segments):
        a,b=np.array(a),np.array(b)
        for c,d in segments[i+1:]:
            if len({tuple(a),tuple(b),c,d})==4:
                c,d=np.array(c),np.array(d)
                assert not (cross2(b-a,c-a)*cross2(b-a,d-a)<-1e-15 and cross2(d-c,a-c)*cross2(d-c,b-c)<-1e-15)
    q=np.array(loop);return abs(sum(cross2(a,b) for a,b in zip(q,np.roll(q,-1,axis=0)))/2)
minArea=min(section_at(wallTop+.6*t) for t in np.linspace(.001,.999,64));assert minArea>7935
spec=dict(schema=1,tileId='10,1',bin=1015862,tupleSha256=digest,baseDm=part[1],heightDm=part[0],source=dict(pack=name,offset=off,length=ln,memberSha256=hashlib.sha256(member).hexdigest(),gltfSha256=hashlib.sha256(raw).hexdigest()),wallTop=round(wallTop,7),seamY=round(seamY,7),approximateAlignment=dict(deltaX=float(shift[0]),deltaZ=float(shift[1]),deltaY=float(zshift),loftHeightM=.6),sourceTriangles=1928,loftTriangles=46,visualTop=round(part[1]/10+p[:,2].max(),7),originalRing=part[5][0],vertices=[[round(float(x),7) for x in v] for v in positions],triangles=faces)
out=HERE/'empire-state-source.json';encoded=json.dumps(spec,separators=(',',':'))+'\n'
import sys
if '--check' in sys.argv:assert out.read_text()==encoded
else:out.write_text(encoded)
print(json.dumps(dict(vertices=len(positions),triangles=len(faces),source=1928,loft=46,wallTop=wallTop,minOutward=min(outward),minSectionArea=minArea,sha=hashlib.sha256(encoded.encode()).hexdigest())))
