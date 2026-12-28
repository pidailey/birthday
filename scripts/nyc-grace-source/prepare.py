"""Generate source-backed Grace Church compound and original approximate documented spire. No network or source shader execution."""
import base64, hashlib, json, math, pathlib, zlib, collections
import numpy as np
HERE=pathlib.Path(__file__).resolve().parent
ROOT=HERE.parent.parent
GAME=ROOT/'public'/'nyc-data'
SOURCE=ROOT/'offline'/'grace-source'
raw=(SOURCE/'source.gltf').read_bytes()
assert hashlib.sha256(raw).hexdigest()=='e8d78a68e5529ce7c0c068410495fccd5bf9dd8b6f6e816203841617121bc910'
assert hashlib.sha256((SOURCE/'source.kml').read_bytes()).hexdigest()=='e8a6115c61146906c68669496a2bf06c19e2391a1b0a7c96c17c8d5e1e3f0ea4'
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
A=6378137.0; E2=0.0066943799901413165; K0=.9996; lon=math.radians(-73.990751); lat=math.radians(40.7321942)
heading=math.radians(.0135515); cp,sp=math.cos(lat),math.sin(lat); cl,sl=math.cos(lon),math.sin(lon)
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
# Exact source weld; T-junction repairs only use existing collinear vertices.
assert len(p)==702 and len(f)==428
v,inv=np.unique(p,axis=0,return_inverse=True);assert len(v)==234
faces=[tuple(map(int,t)) for t in inv[f]]
def edges(fs):return collections.Counter(tuple(sorted((a,b))) for t in fs for a,b in zip(t,t[1:]+t[:1]))
def oriented(fs):return collections.Counter((a,b) for t in fs for a,b in zip(t,t[1:]+t[:1]))
splits=0
while True:
 counts=edges(faces);changed=False
 for (a,b),n in counts.items():
  if n!=1:continue
  d=v[b]-v[a];t=(v-v[a])@d/(d@d);hits=np.where((t>1e-7)&(t<1-1e-7)&(np.linalg.norm(v-(v[a]+t[:,None]*d),axis=1)<1e-7))[0]
  if not len(hits):continue
  hits=list(map(int,hits[np.argsort(t[hits])]))
  for fi,face in enumerate(faces):
   for k in range(3):
    va,vb,vc=face[k],face[(k+1)%3],face[(k+2)%3]
    if {va,vb}!={a,b}:continue
    path=[va]+(hits if va==a else hits[::-1])+[vb];sub=[(l,r,vc) for l,r in zip(path,path[1:])];faces[fi]=sub[0];faces.extend(sub[1:]);splits+=len(hits);changed=True;break
   if changed:break
  if changed:break
 if not changed:break
assert splits==36 and len(faces)==464 and len(edges(faces))==696 and set(edges(faces).values())=={2}
# Explicit current mapped source identity; preserve canonical base and body/collision.
m=json.loads((GAME/'manifest.json').read_bytes());name,off,ln,*_=m['tiles']['10,4'];member=(GAME/name).read_bytes()[off:off+ln]
assert [name,off,ln]==['row-+01-00.bin',271413,15966] and hashlib.sha256(member).hexdigest()=='23073e92d4ed7aa009040a98fb3783006996eb36a7c47033075ca2e52114a5c8'
part=json.loads(zlib.decompress(member,wbits=31))['b'][216];assert part[:2]==[326,134] and part[3]==1008997
sha=hashlib.sha256(json.dumps(part,separators=(',',':')).encode()).hexdigest();assert sha=='81dbbf0e0311dac68a414b430940d586d58bb3a6bae87b412f0ac5026acb1978'
# Map horizontal projection without vertical stretch. source up is z; game up is y.
shift=np.array([-.11841400601770147,-.9042738915154587]);origin=np.array([5120,2048]);xy=np.array([project(x,y) for x,y,z in v])+shift-origin
world=np.column_stack([xy[:,0],13.4+v[:,2],xy[:,1]])
# KML ENU positive north converts to negative game z; swap vertical/north preserves winding.
assert abs(world[:,1].min()-13.4)<1e-7
seam=[1,5,21,36,33,14];cap=[393,394,395,396];assert set(x for i in cap for x in faces[i])==set(seam)
faces=[f for i,f in enumerate(faces) if i not in cap]
ring=world[seam][:,[0,2]];center=ring[[0,1,3,4]].mean(axis=0);top=float(world[seam[0],1]);assert abs(top-53.3818229675293)<1e-7
q=np.array([[5186.300517460493,2502.6321165719646],[5184.710012621026,2500.2081607251575],[5185.440611567459,2496.6888232752135],[5187.864491541484,2495.0983628208137],[5190.857556238581,2495.719799537233],[5192.44803715875,2498.143743897543],[5191.717389467128,2501.663093990572],[5189.293485573804,2503.253542958475]])-origin
new=[]
for scale,h in [(1,top+2),(.98,top+2.6),(.91,top+3.05)]:
 for x,z in center+(q-center)*scale:new.append([x,h,z])
new.append([center[0],83.504,center[1]])
world=np.concatenate([world,np.array(new)])
# 14-triangle zipper includes both omitted corner connections.
loft=[[0,6,7],[0,7,1],[1,7,8],[1,8,2],[2,8,9],[2,9,3],[3,9,10],[3,10,11],[3,11,4],[4,11,12],[4,12,13],[4,13,5],[5,13,6],[5,6,0]]
for k in range(2):
 for i in range(8):
  a=6+8*k+i;an=6+8*k+(i+1)%8;b=a+8;bn=an+8;loft.extend([[a,b,bn],[a,bn,an]])
for i in range(8):loft.append([22+i,30,22+(i+1)%8])
assert len(loft)==54
mapping=seam+list(range(234,259));faces.extend(tuple(mapping[i] for i in f) for f in loft)
assert len(world)==259 and len(faces)==514 and len(edges(faces))==771 and set(edges(faces).values())=={2}
directed=oriented(faces);assert all(directed[(a,b)]==directed[(b,a)]==1 for a,b in directed)
f=np.array(faces);a,b,c=world[f].transpose(1,0,2);cross=np.cross(b-a,c-a);assert np.min(np.linalg.norm(cross,axis=1))>1e-8
volume=np.einsum('ij,ij->i',a,np.cross(b,c)).sum()/6;assert abs(volume-35274.540953)<.02,volume
assert abs(world[:,1].max()-83.504)<1e-9
result={'schema':1,'tileId':'10,4','bin':1008997,'tupleSha256':sha,'source':{'pack':name,'offset':off,'length':ln,'memberSha256':hashlib.sha256(member).hexdigest(),'gltfSha256':hashlib.sha256(raw).hexdigest()},'wallTop':13.4,'seamY':53.381823,'visualTop':83.504,'wholeSource':True,'sourceTriangles':460,'loftTriangles':54,'originalRing':part[5][0],'vertices':np.round(world,7).tolist(),'triangles':f.tolist()}
output=(json.dumps(result,separators=(',',':'))+'\n').encode();dst=HERE/'grace-source.json'
import sys
if '--check' in sys.argv:assert dst.read_bytes()==output
else:dst.write_bytes(output)
print('Grace source',len(world),len(faces),volume,hashlib.sha256(output).hexdigest(),'bounds',world.min(axis=0),world.max(axis=0))
