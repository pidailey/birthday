import * as THREE from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import {spec,wheelAnchors,type Kind,type LOD} from './recipes.ts';
/** Original higher-fidelity generic parked vehicles. No identifiable models,
 * license plates, logos, survey of occupancy, or private interiors. Six existing
 * material slots, unchanged metric recipes, wheel anchors and collider bounds. */
export const slots=['paint','rubber','metal','glass','trim','lamp'] as const;
export type Slot=typeof slots[number];export type Parts=Partial<Record<Slot,THREE.BufferGeometry>>;
type V=[number,number,number];
const tone:Record<Slot,number>={paint:0xffffff,rubber:0x26292a,metal:0xb7babc,glass:0x25343e,trim:0x282c30,lamp:0xd0d6d8};
const lerp=(a:V,b:V,t:number):V=>a.map((v,i)=>v+(b[i]-v)*t) as V;
const clamp=(v:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,v));
function flatTriangles(points:V[]){const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(points.flat(),3));g.computeVertexNormals();return g;}
function prepared(g:THREE.BufferGeometry,color:number){const out=g.index?g.toNonIndexed():g;if(out!==g)g.dispose();out.deleteAttribute('uv');const c=new THREE.Color(color),attr=new Float32Array(out.attributes.position.count*3);for(let i=0;i<attr.length;i+=3){attr[i]=c.r;attr[i+1]=c.g;attr[i+2]=c.b;}out.setAttribute('color',new THREE.BufferAttribute(attr,3));return out;}
/** Shared indexed cross-sections produce continuous curved surface normals;
 * independent flat cap normals preserve the bumper/cargo end boundary. */
function softLoft(rings:V[][],capSegments=1){const n=rings[0].length,positions=rings.flat(2),indices:number[]=[];
 for(let i=1;i<rings.length;i++)for(let k=0;k<n;k++){const a=(i-1)*n+k,b=(i-1)*n+(k+1)%n,c=i*n+(k+1)%n,d=i*n+k;indices.push(a,b,c,a,c,d);}
 // Caps triangulated against convex/monotone end profile with separate vertices.
 for(const [i,r] of [rings[0],rings.at(-1)!].entries()){
  for(const [a,b,c] of THREE.ShapeUtils.triangulateShape(r.map(v=>new THREE.Vector2(v[0],v[1])),[])){
   const p0=r[a],p1=r[b],p2=r[c],area=(p1[0]-p0[0])*(p2[1]-p0[1])-(p1[1]-p0[1])*(p2[0]-p0[0]);if(Math.abs(area)<1e-10)continue;
   const flip=i===0?area>0:area<0,B=flip?p2:p1,C=flip?p1:p2,N=capSegments;
   const point=(u:number,v:number):V=>p0.map((x,k)=>x+(B[k]-x)*u/N+(C[k]-x)*v/N) as V;
   const add=(p:V,q:V,r:V)=>{const base=positions.length/3;positions.push(...p,...q,...r);indices.push(base,base+1,base+2);};
   for(let u=0;u<N;u++)for(let v=0;v<N-u;v++){
    add(point(u,v),point(u+1,v),point(u,v+1));if(u+v<N-1)add(point(u+1,v),point(u+1,v+1),point(u,v+1));
   }
  }
 }
 const g=new THREE.BufferGeometry();g.setAttribute('position',new THREE.Float32BufferAttribute(positions,3));g.setIndex(indices);g.computeVertexNormals();return g;
}
function polygon(vertices:V[],direction:V){const pts:V[]=[],outward=new THREE.Vector3(...direction);for(let i=1;i<vertices.length-1;i++){const a=new THREE.Vector3(...vertices[0]),b=new THREE.Vector3(...vertices[i]),c=new THREE.Vector3(...vertices[i+1]),n=new THREE.Vector3().crossVectors(b.sub(a),c.sub(a));if(n.lengthSq()<1e-14)continue;const reverse=n.dot(outward)<0;pts.push(vertices[0],vertices[reverse?i+1:i],vertices[reverse?i:i+1]);}return flatTriangles(pts);}
export function vehicleGeometry(kind:Kind,lod:LOD):Parts{
 const d=spec(kind),near=lod==='near',commercial=kind==='van'||kind==='delivery',delivery=kind==='delivery',h=d.length/2,w=d.width/2;
 const chunks=new Map<Slot,THREE.BufferGeometry[]>();
 // Wrap the ends around their fender corners using one continuous shape
 // for all material slots (bumper, lens, paint and trim). Transform the
 // tangent normals with the inverse transpose of the Jacobian, retaining
 // the smooth normals of sculpted tires and paint instead of flattening.
 function roundedEnds(g:THREE.BufferGeometry){
  const p=g.attributes.position,n=g.attributes.normal;
  for(let i=0;i<p.count;i++){
   const x=p.getX(i),z=p.getZ(i),t=clamp((Math.abs(z)-h+.53)/.53,0,1),
    edge=t*t*(3-2*t),edgeDerivative=6*t*(1-t)/.53;
   const a=clamp((Math.abs(x)/w-.43)/.57,0,1),curvature=a*a,
    dc=a===1?0:2*a*Math.sign(x)/(.57*w),round=commercial?.115:.21;
   const X=-Math.sign(z)*round*edge*dc,Z=1-round*curvature*edgeDerivative;
   p.setZ(i,z-Math.sign(z)*round*edge*curvature);
   const nz=n.getZ(i)/Z,nx=n.getX(i)-X*nz,ny=n.getY(i),len=Math.hypot(nx,ny,nz)||1;
   n.setXYZ(i,nx/len,ny/len,nz/len);
  }
 }
 let rounding=true;const put=(slot:Slot,g:THREE.BufferGeometry,color=tone[slot])=>{if(!g.attributes.position.count){g.dispose();return;}
  if(near&&rounding)roundedEnds(g);const list=chunks.get(slot)??[];list.push(prepared(g,color));chunks.set(slot,list);};
 const face=(slot:Slot,vs:V[],dir:V,color?:number)=>put(slot,polygon(vs,dir),color);
 const quad=(slot:Slot,a:V,b:V,c:V,e:V,dir:V,color?:number)=>face(slot,[a,b,c,e],dir,color);
 const box=(slot:Slot,x:number,y:number,z:number,X:number,Y:number,Z:number,color?:number)=>{const g=new THREE.BoxGeometry(X,Y,Z);g.translate(x,y,z);put(slot,g,color);};
 const widthAt=(z:number)=>w*(.86+.14*clamp((h-Math.abs(z))/.40,0,1));
 const deckAt=(z:number)=>d.deck-(z>h*.35?.10*clamp((z-h*.35)/(h*.65),0,1):.04*clamp((-z-h*.52)/(h*.48),0,1));
 const archAt=(z:number)=>{const R=d.radius+.058,u=Math.min(Math.abs(z-d.wheelbase/2),Math.abs(z+d.wheelbase/2));return u<R?Math.max(.23,d.radius+Math.sqrt(Math.max(0,R*R-u*u))+.018):.23;};
 // A shaped lower central floor leaves real wheel recesses only at the flanks.
 const archSamples=near?10:4,zs=new Set([-h,-h+.23,h-.23,h]);
 if(near)for(const end of [-1,1])for(const offset of [.055,.115,.36,.53])zs.add(end*(h-offset));for(const z of [-d.wheelbase/2,d.wheelbase/2])for(let i=0;i<=archSamples;i++)zs.add(z+Math.cos(i*Math.PI/archSamples)*(d.radius+.058));
 const ring=(z:number):V[]=>{const ww=widthAt(z),deck=deckAt(z),a=Math.min(archAt(z),deck-.17);
 if(near){
  // Rounded sill, wheel lip, slightly convex door and shoulder, broad
  // crowned hood. The outboard wheel opening still follows the wheel plane.
  const right:V[]=[[ww*.62,.23,z],[ww*.88,Math.max(.231,a-.03),z],[ww*.967,a,z],[ww,a+.036,z],
   [ww*.998,a+.070,z],[ww*.997,(a+.07+deck-.07)*.5,z],[ww*.982,deck-.065,z],
   [ww*.945,deck-.024,z],[ww*.86,deck+.002,z],[ww*.62,deck+.020,z],
   [ww*.30,deck+.033,z],[0,deck+.037,z]];
  return [[-ww*.62,.23,z],...right,...right.slice(1,-1).reverse().map(([x,y,z]):V=>[-x,y,z])];
 }
 return [
 [-ww*.62,.23,z],[ww*.62,.23,z],[ww*.94,a,z],[ww,a+.065,z],[ww*.985,deck-.065,z],[ww*.88,deck,z],[0,deck+.028,z],[-ww*.88,deck,z],[-ww*.985,deck-.065,z],[-ww,a+.065,z],[-ww*.94,a,z]];};
 const body=[...zs].filter(z=>z>=-h&&z<=h).sort((a,b)=>a-b),bodyMesh=softLoft(body.map(ring),near?4:1);
 // Sample the actual emitted body side/top triangles. Detail strips follow
 // true panel intersections rather than floating at a nominal half-width.
 const positions=near?bodyMesh.attributes.position.clone():bodyMesh.attributes.position,indices=bodyMesh.index!;
 function sampleSurface(u:number,v:number,side:boolean){let max=-Infinity;const coords=(i:number):V=>side?[positions.getY(i),positions.getZ(i),positions.getX(i)]:[positions.getX(i),positions.getZ(i),positions.getY(i)];
  for(let i=0;i<indices.count;i+=3){const a=coords(indices.getX(i)),b=coords(indices.getX(i+1)),c=coords(indices.getX(i+2)),dx=b[0]-a[0],dy=b[1]-a[1],ex=c[0]-a[0],ey=c[1]-a[1],det=dx*ey-dy*ex;if(Math.abs(det)<1e-10)continue;const x=((u-a[0])*ey-(v-a[1])*ex)/det,y=(dx*(v-a[1])-dy*(u-a[0]))/det;if(x>=-1e-6&&y>=-1e-6&&x+y<=1+1e-6)max=Math.max(max,a[2]+x*(b[2]-a[2])+y*(c[2]-a[2]));}return Number.isFinite(max)?max:null;
 }
 put('paint',bodyMesh);
 // Angled side and glass frames are real opaque panels, not a glass box.
 const panelVan=kind==='van',rear=delivery?h*.09:panelVan?-h*.05:-h*(kind==='suv'?.86:kind==='compact'?.78:.62),front=h*(commercial?.68:.44),roof=delivery?Math.min(2.18,d.height-.55):d.height-(kind==='taxi'?.18:panelVan?.015:.035),low=d.deck-.018,top=roof-.035,span=front-rear;
 const cabinBottom=w*(panelVan?.90:.87),cabinTop=w*(panelVan?.85:.725);
 const rearTop=rear+span*(panelVan?.05:delivery?.10:kind==='suv'?.10:kind==='compact'?.15:.25),frontTop=front-span*(panelVan?.17:delivery?.27:kind==='suv'?.20:.25);
 const prof=(z:number)=>{const t=z<rearTop?(panelVan?1:clamp((z-rear)/(rearTop-rear),0,1)):z>frontTop?clamp((front-z)/(front-frontTop),0,1):1;return {y:low+Math.max(0,(top-low)*t),x:cabinBottom+(cabinTop-cabinBottom)*t};};
 const split=rearTop+(frontTop-rearTop)*(commercial?.25:.52),pillar=near?.035:.026;
 const station=[rear,rearTop,split-pillar,split+pillar,frontTop,front].filter((z,i,a)=>i===0||z>a[i-1]+.007);
 for(const side of [-1,1]){
  const dir:V=[side,0,0],edge=(z:number,t:number):V=>{const p=prof(z);return [side*(cabinBottom+(p.x-cabinBottom)*t),low+(p.y-low)*t,z];};
  for(let i=1;i<station.length;i++){const a=station[i-1],b=station[i],solid=b-a<.10||Math.max(prof(a).y,prof(b).y)-low<.18;
   const ba=edge(a,0),bb=edge(b,0),tb=edge(b,1),ta=edge(a,1);
   if(solid){quad('paint',ba,bb,tb,ta,dir);continue;}
   // Surround the recessed window with actual lower/upper painted bands and dark edge strips.
   const t0=.15,t1=.85,oa=a+Math.min(.03,(b-a)*.14),ob=b-Math.min(.03,(b-a)*.14);
   const v00=edge(oa,t0),v01=edge(ob,t0),v11=edge(ob,t1),v10=edge(oa,t1);
   // All patch corners lie in the same ruled side panel; use thin dark window surround.
   quad('paint',ba,bb,edge(b,t0),edge(a,t0),dir);quad('paint',edge(a,t1),edge(b,t1),tb,ta,dir);
   quad('trim',edge(a,t0),v00,v10,edge(a,t1),dir);quad('trim',v01,edge(b,t0),edge(b,t1),v11,dir);
   quad('glass',v00,v01,v11,v10,dir);
  }
 }
 // Roof and sloping windshield/rear window have continuous real surfaces.
 const cross=(z:number,xside:number):V=>{const p=prof(z),roofT=clamp((z-rearTop)/(frontTop-rearTop),0,1),
   crown=near?(.026+.028*Math.sin(Math.PI*roofT))*(1-xside*xside):.025*(1-Math.abs(xside));return [p.x*xside,p.y+crown,z];};
 // Indexed parametric surfaces share vertex normals inside each panel.
 // They expose curved glass highlights rather than six flat bright stripes.
 function patch(slot:Slot,u0:number,u1:number,v0:number,v1:number,cols:number,rows:number,point:(u:number,v:number)=>V,dir:V){
  const a:V[]=[],idx:number[]=[];
  for(let j=0;j<=rows;j++)for(let i=0;i<=cols;i++)a.push(point(u0+(u1-u0)*i/cols,v0+(v1-v0)*j/rows));
  for(let j=0;j<rows;j++)for(let i=0;i<cols;i++){
   const k=j*(cols+1)+i,q=k+cols+1;for(const tri of [[k,k+1,q],[k+1,q+1,q]]){
    const p0=new THREE.Vector3(...a[tri[0]]),p1=new THREE.Vector3(...a[tri[1]]),p2=new THREE.Vector3(...a[tri[2]]);
    const n=p1.sub(p0).cross(p2.sub(p0));if(n.lengthSq()<1e-16)continue;
    idx.push(...(n.dot(new THREE.Vector3(...dir))>0?tri:[tri[0],tri[2],tri[1]]));
   }
  }
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(a.flat(),3));g.setIndex(idx);g.computeVertexNormals();put(slot,g);
 }
 const roofStart=panelVan?rear:rearTop;
 if(near)patch('paint',-1,1,0,1,12,8,(u,v)=>cross(roofStart+(frontTop-roofStart)*v,u),[0,1,0]);
 else for(const side of [-1,1])quad('paint',cross(roofStart,0),cross(roofStart,side),cross(frontTop,side),cross(frontTop,0),[0,1,0]);
 for(const frontFace of panelVan?[true]:[false,true]){
  const a=frontFace?frontTop:rear,b=frontFace?front:rearTop,dir:V=[0,.4,frontFace?1:-1];
  // Curved windshield or rear screen. The perimeter follows the same
  // cross profile as the roof, not a single rectangular glass plate.
  if(near){
   const screen=(u:number,v:number):V=>{
    const p=lerp(cross(a,u),cross(b,u),v),bulge=Math.sin(Math.PI*v)*(1-u*u);
    p[1]+=.035*bulge;p[2]+=dir[2]*.019*bulge;return p;
   };
   patch('paint',-1,1,0,.13,12,2,screen,dir);patch('paint',-1,1,.87,1,12,2,screen,dir);
   patch('trim',-1,-.915,.13,.87,2,7,screen,dir);patch('trim',.915,1,.13,.87,2,7,screen,dir);
   patch('glass',-.915,.915,.13,.87,12,10,screen,dir);continue;
  }
  const xs=[-1,-.915,0,.915,1];
  for(let i=1;i<xs.length;i++){
   const l=xs[i-1],r=xs[i],p00=cross(a,l),p01=cross(a,r),p10=cross(b,l),p11=cross(b,r);
   const r0=lerp(p00,p10,.13),r1=lerp(p01,p11,.13),r2=lerp(p00,p10,.87),r3=lerp(p01,p11,.87);
   quad('paint',p00,p01,r1,r0,dir);quad('paint',r2,r3,p11,p10,dir);
   quad(i===1||i===xs.length-1?'trim':'glass',r0,r1,r3,r2,dir);
  }
 }
 // Commercial cargo is separately shaped; the delivery cab is lower than its cargo roof.
 if(commercial){const z0=-h+.085,z1=rear+(panelVan?.006:-.025),hh=d.height-.025,ww=w*.94,round=delivery?.065:.11;
  const cargo=(z:number,k:number):V[]=>{const W=ww*k,H=hh-.025*(1-k);return [[-W+round,low,z],[W-round,low,z],[W,low+round,z],[W,H-round,z],[W-round,H,z],[-W+round,H,z],[-W,H-round,z],[-W,low+round,z]];};
  put('paint',softLoft([cargo(z0,.97),cargo(z0+.13,1),cargo(z1,1)]));
  const rearZ=z0-.004;quad('trim',[-.011,low+.09,rearZ],[.011,low+.09,rearZ],[.011,hh-.09,rearZ],[-.011,hh-.09,rearZ],[0,0,-1]);
  for(const sx of [-1,1]){const x=sx*(ww+.004);if(near)quad('trim',[x,low+.10,z1-.19],[x,low+.10,z1-.177],[x,hh-.11,z1-.177],[x,hh-.11,z1-.19],[sx,0,0]);}
 }
 // Rounded tire tread and sidewall profile uses the same true wheel contact.
 // Extend the sidewalls behind the rim to close oblique sightlines.
 rounding=false;const segments=near?24:8;
 for(const a of wheelAnchors(d)){
  const sign=Math.sign(a.x),verts:number[]=[],idx:number[]=[],rings=near?[
   [-d.tire/2,d.radius*.57],[-d.tire/2,d.radius*.84],[-d.tire*.44,d.radius*.955],[-d.tire*.29,d.radius],
   [d.tire*.29,d.radius],[d.tire*.44,d.radius*.955],[d.tire/2,d.radius*.84],[d.tire/2,d.radius*.57]
  ]:[[-d.tire/2,d.radius*.57],[-d.tire*.32,d.radius],[d.tire*.32,d.radius],[d.tire/2,d.radius*.57]];
  for(const [x,R] of rings)for(let i=0;i<segments;i++){const ang=2*Math.PI*i/segments;verts.push(a.x+x,d.radius+Math.cos(ang)*R,a.z+Math.sin(ang)*R);}
  // Winding outward from axle.
  for(let j=1;j<rings.length;j++)for(let k=0;k<segments;k++){const A=(j-1)*segments+k,B=(j-1)*segments+(k+1)%segments,C=j*segments+(k+1)%segments,D=j*segments+k;idx.push(A,B,C,A,C,D);}
  const tire=new THREE.BufferGeometry();tire.setAttribute('position',new THREE.Float32BufferAttribute(verts,3));tire.setIndex(idx);tire.computeVertexNormals();put('rubber',tire);
  // Dark inner face with separate metallic outer ring and wheel spoke cues;
  // all surfaces are capped, no exterior brand or tire text.
  for(const side of [-1,1]){
   const x=a.x+side*(d.tire/2+.001),ring=(r:number,i:number):V=>[x,d.radius+Math.cos(i*2*Math.PI/segments)*r,a.z+Math.sin(i*2*Math.PI/segments)*r];
   if(side!==sign){const pts=Array.from({length:segments},(_,i)=>ring(d.radius*.65,i));face('trim',pts,[side,0,0]);continue;}
   const outer=d.radius*.65,inner=d.radius*.51;
   for(let i=0;i<segments;i++){quad('metal',ring(outer,i),ring(outer,i+1),ring(inner,i+1),ring(inner,i),[side,0,0]);}
   const center:V=[x-side*.002,d.radius,a.z];for(let i=0;i<segments;i++){const aa=ring(inner,i),bb=ring(inner,i+1);aa[0]=bb[0]=center[0];face('trim',[center,aa,bb],[side,0,0]);}
   if(near){for(let i=0;i<7;i++){const angle=2*Math.PI*i/7,cos=Math.cos(angle),sin=Math.sin(angle),A:V=[x+side*.003,d.radius+cos*d.radius*.12-sin*d.radius*.035,a.z+sin*d.radius*.12+cos*d.radius*.035],B:V=[A[0],d.radius+cos*d.radius*.12+sin*d.radius*.035,a.z+sin*d.radius*.12-cos*d.radius*.035],C:V=[A[0],d.radius+cos*inner+sin*d.radius*.040,a.z+sin*inner-cos*d.radius*.040],D:V=[A[0],d.radius+cos*inner-sin*d.radius*.040,a.z+sin*inner+cos*d.radius*.040];quad('metal',A,B,C,D,[side,0,0]);}}
   const hub:V[]=Array.from({length:near?8:6},(_,i)=>[x+side*.005,d.radius+Math.cos(i*2*Math.PI/(near?8:6))*d.radius*.13,a.z+Math.sin(i*2*Math.PI/(near?8:6))*d.radius*.13]);face('metal',hub,[side,0,0]);
   if(near)for(let bolt=0;bolt<5;bolt++){
    const a0=bolt*2*Math.PI/5,Y=d.radius+Math.cos(a0)*d.radius*.085,Z=a.z+Math.sin(a0)*d.radius*.085,r=d.radius*.018;
    face('trim',Array.from({length:6},(_,i):V=>[x+side*.007,Y+Math.cos(i*Math.PI/3)*r,Z+Math.sin(i*Math.PI/3)*r]),[side,0,0],0x65676a);
   }
  }
 }
 rounding=true;
 // Profile-following, very thin door seams and horizontal handles. Preserve the
 // body envelope and avoid exterior decals/plates; paint shell remains solid.
 for(const side of [-1,1]){
  const dir:V=[side,0,0];
  const skin=(y:number,z:number,offset=.003):V|null=>{const x=sampleSurface(y,z,true);return x===null?null:[side*(x+offset),y,z];};
  function sideStrip(slot:Slot,corners:readonly [number,number][],offset=.003){const vs=corners.map(([y,z])=>skin(y,z,offset));if(vs.every(v=>v!==null))face(slot,vs as V[],dir);}
  const zList=near?[-d.wheelbase*.34,.02,d.wheelbase*.34]:[.02];
  for(const z of zList){const y=Math.min(deckAt(z)-.15,.35);if(near)sideStrip('trim',[[y,z-.004],[y,z+.004],[deckAt(z)-.035,z+.004],[deckAt(z)-.035,z-.004]]);}
  for(const z of near?[-d.wheelbase*.16,d.wheelbase*.21]:[d.wheelbase*.16]){const y=deckAt(z)-.12;sideStrip('metal',[[y-.012,z-.07],[y-.012,z+.07],[y+.012,z+.07],[y+.012,z-.07]],.006);}
  if(near){const z=front-.16,y=low+.17,p=prof(z),t=clamp((y-low)/(p.y-low||1),0,1),inside=cabinBottom+(p.x-cabinBottom)*t-.008,outside=w+.030;const shell=new THREE.SphereGeometry(1,16,10);
   shell.scale((outside-inside)/2,.042,.091);shell.translate(side*(inside+outside)/2,y,z);put('paint',shell);
   const reflector=new THREE.SphereGeometry(1,14,8);reflector.scale((outside-inside)*.42,.032,.009);
   reflector.translate(side*(inside+outside)/2,y,z-.078);put('glass',reflector,0x87939a);}
 }
 if(near){
  function topStrip(corners:readonly [number,number][]){const vs=corners.map(([x,z])=>{const y=sampleSurface(x,z,false);return y===null?null:[x,y+.0025,z] as V;});if(vs.every(v=>v!==null))face('trim',vs as V[],[0,1,0],0x34393a);}
  const z=h-.16;
  topStrip([[-w*.68,z-.006],[w*.68,z-.006],[w*.68,z+.006],[-w*.68,z+.006]]);
  for(const side of [-1,1]){const x=side*w*.70;topStrip([[x-.006,front+.06],[x+.006,front+.06],[x+.006,z],[x-.006,z]]);}
  if(!commercial){const z=-h+.22;topStrip([[-w*.68,z-.006],[w*.68,z-.006],[w*.68,z+.006],[-w*.68,z+.006]]);}
 }
 // Recess-like front grille, curved light clusters, bumper bands; no license plate geometry.
 for(const end of [-1,1]){
  const z=end*(h+.003),yy=deckAt(end*h),ww=widthAt(end*h),dir:V=[0,0,end];
  const strip=(slot:Slot,l:V,r:V,rt:V,lt:V,color?:number)=>{
   const N=near?12:1;for(let i=0;i<N;i++)quad(slot,lerp(l,r,i/N),lerp(l,r,(i+1)/N),lerp(lt,rt,(i+1)/N),lerp(lt,rt,i/N),dir,color);
  };
  strip('trim',[-ww*.82,.31,z],[ww*.82,.31,z],[ww*.85,.42,z],[-ww*.85,.42,z]);
  if(end===1){strip('trim',[-ww*.41,yy-.27,z],[ww*.41,yy-.27,z],[ww*.47,yy-.15,z],[-ww*.47,yy-.15,z]);if(near)for(const yy0 of [yy-.23,yy-.19])strip('metal',[-ww*.37,yy0,z+.002],[ww*.37,yy0,z+.002],[ww*.37,yy0+.009,z+.002],[-ww*.37,yy0+.009,z+.002],0x585e60);}
  for(const side of [-1,1]){const left=side*ww*.51,right=side*ww*.79;face('lamp',[[left,yy-.18,z],[right,yy-.21,z],[side*ww*.83,yy-.105,z],[left,yy-.09,z]],dir,end===1?0xc6d2d8:0x9b302a);if(near){
   // Small curved lens, opaque but separately shaded and protruding
   // by millimetres rather than a flat texture: preserve the nominal envelope.
   const lens=new THREE.SphereGeometry(1,14,8);lens.scale(ww*.127,.041,.016);
   lens.rotateZ(-side*.14);lens.translate(side*ww*.665,yy-.155,z+end*.003);
   put('lamp',lens,end===1?0xe3e5df:0xa53c31);
   for(let i=0;i<2;i++){const optic=new THREE.SphereGeometry(1,10,6);
    optic.scale(.027,.022,.012);optic.translate(side*ww*(.609+i*.114),yy-.155-i*.008,z+end*.017);put('lamp',optic,end===1?0xfff0ce:0xd26b57);}
  }}
 }
 if(kind==='taxi'){const base=top+.025,signBottom=d.height-.134;box('trim',0,(base+signBottom)/2,0,.23,signBottom-base,.13);if(near){const g=new THREE.SphereGeometry(1,16,10);g.scale(.167,.067,.10);g.translate(0,(signBottom+d.height)/2,0);put('lamp',g,0xe9dcae);}
 else box('lamp',0,(signBottom+d.height)/2,0,.31,.134,.19,0xe9dcae);}
 const out:Parts={};for(const [slot,parts] of chunks){const g=mergeGeometries(parts,false);if(!g)throw Error('Refined vehicle incompatible attributes');out[slot]=g;for(const p of parts)p.dispose();}return out;
}
