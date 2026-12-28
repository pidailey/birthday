"""Generate a compact historical-source crown adapted to the existing mapped Flatiron height. No network or source shader execution."""
import base64, hashlib, json, math, pathlib, zlib, collections
import numpy as np
HERE=pathlib.Path(__file__).resolve().parent
ROOT=HERE.parent.parent
GAME=ROOT/'public'/'nyc-data'
SOURCE=ROOT/'offline'/'flatiron-crown'
raw=(SOURCE/'source.gltf').read_bytes()
assert hashlib.sha256(raw).hexdigest()=='112c9dc6aab2a26b6a3c42e615c55ac1f8de53ee6c3da826017523bf6c3aa644'
assert hashlib.sha256((SOURCE/'source.kml').read_bytes()).hexdigest()=='f9e3587871f53bc301de5a1c76f8eb4a012e0578b7912ba911f08e4896d5f00a'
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
A=6378137.0; E2=0.0066943799901413165; K0=.9996; lon=math.radians(-73.9895644); lat=math.radians(40.7412983)
heading=math.radians(.0059388); cp,sp=math.cos(lat),math.sin(lat); cl,sl=math.cos(lon),math.sin(lon)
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
name,off,ln,*_=m['tiles']['10,2']; member=(GAME/name).read_bytes()[off:off+ln]
assert [name,off,ln]==['row-+00-00.bin',206057,11473]
assert hashlib.sha256(member).hexdigest()=='a9686c2cb270458fee45125a039f9b2791e2c80e28426531b5d9152e78c287d9'
fields=json.loads(zlib.decompress(member,wbits=31))
part=fields['b'][14]; assert part[3]==1016278
digest=hashlib.sha256(json.dumps(part,separators=(',',':')).encode()).hexdigest(); assert digest=='bcdd07c385ede63c9257abdeee6338af66e8e66b86da5c5e2a517b30882513bc'
game=np.array(part[5][0],dtype=float).reshape(-1,2)/10+[5120,1024]-anchor
# Owner-approved approximate fit: use both actual ground centroids, no scale or
# rotation fit. Preserve the actual historical crown as a rigid relative form
# and anchor its uppermost point to the separately verified current height.
def cross2(a,b):return float(a[0]*b[1]-a[1]*b[0])
def polygon_centroid(r):
    terms=np.array([cross2(a,b) for a,b in zip(r,np.roll(r,-1,axis=0))])
    return ((r+np.roll(r,-1,axis=0))*terms[:,None]).sum(axis=0)/(3*terms.sum())
ground=f[np.all(np.abs(p[f,2])<.001,axis=1)]
groundXY=xy[ground]
areas=np.array([abs(cross2(t[1]-t[0],t[2]-t[0]))/2 for t in groundXY])
srcCentroid=(groundXY.mean(axis=1)*areas[:,None]).sum(axis=0)/areas.sum()
center=polygon_centroid(game)
shift=center-srcCentroid
assert np.allclose(shift,[-.12904091664573958,-.9200195475673958],atol=1e-8)
target=f[np.min(p[f,2],axis=1)>=87.237]
assert len(target)==1017
zshift=part[0]/10-p[:,2].max()
assert abs(zshift-(-2.9685287475585938))<1e-8
tileXY=np.array([5120,1024]); centerLocal=center+anchor-tileXY
pos=[]; faces=[]; index={}
def vertex(v):
    k=tuple(np.round(v,9))
    if k not in index:
        index[k]=len(pos);pos.append(np.asarray(v,dtype=float))
    return index[k]
for face in target:
    pts=np.array([[*(xy[i]+anchor+shift-tileXY),part[1]/10+p[i,2]+zshift] for i in face])
    pts=pts[:,[0,2,1]]
    fidx=[vertex(v) for v in pts]
    assert len(set(fidx))==3
    faces.append(fidx)
def edge_counts(tris):
    return collections.Counter(tuple(sorted((a,b))) for t in tris for a,b in zip(t,t[1:]+t[:1]))
sourceCount=len(faces)
edges=edge_counts(faces)
assert collections.Counter(edges.values())=={1:47,2:1502}
seamIDs={i for e,n in edges.items() if n==1 for i in e}
seamY=min(v[1] for v in pos)
assert len(seamIDs)==47 and all(abs(pos[i][1]-seamY)<1e-7 for i in seamIDs)
wallTop=seamY-.6
lowerIDs=[vertex([x,wallTop,z]) for x,z in (game+anchor-tileXY)]
def theta(i):
    x,_,z=pos[i];return math.atan2(z-centerLocal[1],x-centerLocal[0])%(2*math.pi)
lower=sorted(lowerIDs,key=theta)
upper=sorted(seamIDs,key=theta)
la=list(map(theta,lower));ua=list(map(theta,upper));L,U=len(lower),len(upper)
assert (L,U)==(18,47)
i=j=0
while i<L or j<U:
    an=la[(i+1)%L]+(2*math.pi if i+1>=L else 0) if i<L else math.inf
    bn=ua[(j+1)%U]+(2*math.pi if j+1>=U else 0) if j<U else math.inf
    if an<bn:
        faces.append([lower[i%L],upper[j%U],lower[(i+1)%L]]);i+=1
    else:
        faces.append([lower[i%L],upper[j%U],upper[(j+1)%U]]);j+=1
assert len(faces)==1082
allEdges=edge_counts(faces)
assert sum(n==1 for n in allEdges.values())==18 and max(allEdges.values())==2
assert {i for e,n in allEdges.items() if n==1 for i in e}==set(lower)
areas3=[]; outward=[]
for k,t in enumerate(faces):
    pts=np.asarray([pos[i] for i in t]);n=np.cross(pts[1]-pts[0],pts[2]-pts[0])
    areas3.append(float(np.linalg.norm(n)/2))
    assert areas3[-1]>1e-8
    if k>=sourceCount:
        v=pts.mean(axis=0)[[0,2]]-centerLocal
        outward.append(float(n[[0,2]]@v/(np.linalg.norm(n[[0,2]])*np.linalg.norm(v))))
assert min(outward)>0
# Independently sample all 64 intermediate horizontal cross-sections.
# The loft has one simple loop at each sampled height, not crossing strips.
def section_at(y):
    segments=[]
    for face in faces[sourceCount:]:
        t=np.array([pos[i] for i in face]); hits=[]
        for a,b in zip(t,np.roll(t,-1,axis=0)):
            if (a[1]<y<b[1]) or (b[1]<y<a[1]):
                q=a+(b-a)*((y-a[1])/(b[1]-a[1]))
                hits.append(tuple(np.round(q[[0,2]],8)))
        assert len(hits)==2 and hits[0]!=hits[1]
        segments.append(tuple(hits))
    graph=collections.defaultdict(list)
    for a,b in segments:graph[a].append(b);graph[b].append(a)
    assert len(graph)==65 and all(len(v)==2 for v in graph.values())
    first=next(iter(graph));loop=[first];prev=None;cur=first
    while True:
        nxt=next(v for v in graph[cur] if v!=prev)
        if nxt==first:break
        assert nxt not in loop
        loop.append(nxt);prev,cur=cur,nxt
    assert len(loop)==len(graph)
    def intersects(a,b,c,d):
        return (cross2(b-a,c-a)*cross2(b-a,d-a)<-1e-15 and cross2(d-c,a-c)*cross2(d-c,b-c)<-1e-15)
    for i,(a,b) in enumerate(segments):
        for c,d in segments[i+1:]:
            if len({a,b,c,d})==4:assert not intersects(*map(np.array,[a,b,c,d]))
    q=np.array(loop);return abs(sum(cross2(a,b) for a,b in zip(q,np.roll(q,-1,axis=0)))/2)
minSection=min(section_at(wallTop+.6*t) for t in np.linspace(.001,.999,64))
assert minSection>1000
# Every shared edge within the crown and loft is oppositely directed. The
# original coarse wall mesh is kept unchanged below the splice; this is not
# a claim that its separate renderer batch is a watertight oriented shell.
directed=collections.Counter((a,b) for t in faces for a,b in zip(t,t[1:]+t[:1]))
assert all(directed[e]==directed[e[::-1]]==1 for e,n in allEdges.items() if n==2)
assert abs(max(v[1] for v in pos)-(part[0]+part[1])/10)<1e-9
rounded=[[round(float(x),7) for x in v] for v in pos]
spec=dict(schema=1,tileId='10,2',bin=1016278,tupleSha256=digest,baseDm=part[1],heightDm=part[0],source=dict(pack=name,offset=off,length=ln,memberSha256=hashlib.sha256(member).hexdigest(),gltfSha256=hashlib.sha256(raw).hexdigest()),wallTop=round(wallTop,7),seamY=round(seamY,7),approximateAlignment=dict(deltaX=float(shift[0]),deltaZ=float(shift[1]),deltaY=float(zshift),loftHeightM=.6),sourceTriangles=sourceCount,loftTriangles=65,vertices=rounded,triangles=faces)
out=HERE/'flatiron-crown.json';encoded=json.dumps(spec,separators=(',',':'))+'\n'
import sys
if '--check' in sys.argv:
    assert out.read_text()==encoded, 'stale crown sidecar'
else:out.write_text(encoded)
print(json.dumps(dict(vertices=len(pos),triangles=len(faces),source=sourceCount,loft=len(faces)-sourceCount,wallTop=wallTop,seamY=seamY,minOutward=min(outward),minSectionArea=minSection,minTriangleArea=min(areas3),sidecarSha256=hashlib.sha256(encoded.encode()).hexdigest())))
