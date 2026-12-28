// Original Grace Church Gothic detail on four exact admitted historical
// tower faces. Arch/rose/lancet dimensions are source-inspired design, not a
// surveyed aperture or copied stained-glass artwork. No outward projection.
import type {HistoricalCrown} from "../../historical-crown.ts";
import complement from "../../../../scripts/nyc-grace-tower-relief/complement.json" with {type:"json"};
export type GracePoint=[number,number,number];
type UV=[number,number];type Local=[number,number,number];type Triangle=[number,number,number];
export type GraceRole="stone"|"marble"|"wood"|"recess"|"pane"|"lead";
export type GraceFace={readonly vertices:readonly[GracePoint,GracePoint,GracePoint];readonly uv:readonly[UV,UV,UV];readonly role:GraceRole;readonly tint:readonly[number,number,number];readonly shell:boolean;readonly side:number;readonly feature:string};
export type GraceRelief={readonly replaced:ReadonlySet<number>;readonly faces:readonly GraceFace[];readonly openings:readonly {side:number;feature:string;depth:number}[];readonly shellTriangles:number;readonly ornamentTriangles:number;readonly maxDepth:number};
const BASE=13.4,MAX_DEPTH=.24,PI=Math.PI,EPS=1e-8;
const white=[1,1,1] as const,ivory=[1.03,1.04,1.06] as const,shadowStone=[.79,.80,.82] as const,dark=[.66,.70,.76] as const,oak=[.84,.74,.62] as const;
// Exact repaired source face groups and their single boundary loops. The
// top collinear source vertices on side1/3 MUST remain in the complement.
const specs=[
 {faces:[223,224],loop:[0,1,5,4],a:0,b:4},
 {faces:[117,118,271,272,438,459],loop:[4,5,21,36,35,34,20,19],a:4,b:34},
 {faces:[50,51],loop:[32,35,36,33],a:35,b:32},
 {faces:[203,204,243,244,449,454],loop:[0,1,14,33,32,31,13,12],a:32,b:0},
] as const;
const dot=(a:GracePoint,b:GracePoint)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
const sub=(a:GracePoint,b:GracePoint):GracePoint=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]];
const cross=(a:GracePoint,b:GracePoint):GracePoint=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const cross2=(a:UV,b:UV,c:UV)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const area2=(p:readonly UV[])=>p.reduce((n,a,i)=>{const b=p[(i+1)%p.length];return n+a[0]*b[1]-a[1]*b[0]},0)*.5;
const key=(a:number,b:number)=>a<b?`${a},${b}`:`${b},${a}`;
function fingerprint(s:string){let h=0xcbf29ce484222325n;for(let i=0;i<s.length;i++){h^=BigInt(s.charCodeAt(i));h=BigInt.asUintN(64,h*0x100000001b3n)}return h.toString(16)}
function sourceFingerprint(p:HistoricalCrown){return fingerprint(JSON.stringify([p.vertices,p.triangles,p.wallTop,p.visualTop]))}
// The original admission also checks exact member/tuple cryptographic pins.
// This geometry checksum is an additional non-cryptographic shape guard;
// if a later source edition changes geometry, keep its untouched shell.
function validSource(p:HistoricalCrown){return p.wholeSource===true&&p.wallTop===BASE&&p.visualTop===83.504&&p.sourceTriangles===460&&p.loftTriangles===54&&p.vertices.length===259&&p.triangles.length===514&&sourceFingerprint(p)==="106e84ec57c2c988"}
class Plane {
  readonly a:GracePoint;readonly tangent:GracePoint;readonly normal:GracePoint;readonly length:number;readonly flip:boolean;readonly outer:UV[];readonly original:GracePoint[];readonly sourceTriangles:{p:GracePoint[];uv:UV[]}[];
  readonly side:number;constructor(side:number,p:HistoricalCrown,spec:typeof specs[number]){
    this.side=side;this.a=p.vertices[spec.a];const end=p.vertices[spec.b],dx=end[0]-this.a[0],dz=end[2]-this.a[2];this.length=Math.hypot(dx,dz);
    this.tangent=[dx/this.length,0,dz/this.length];const upward:GracePoint=[0,1,0],basis=cross(this.tangent,upward),[q,r,t]=p.triangles[spec.faces[0]].map(i=>p.vertices[i]);
    this.flip=dot(basis,cross(sub(r,q),sub(t,q)))<0;this.normal=this.flip?[-basis[0],0,-basis[2]]:basis;
    this.original=spec.loop.map(i=>p.vertices[i]);this.outer=this.original.map(v=>this.project(v));
    const edgeCounts=new Map<string,number>();for(const i of spec.faces){const f=p.triangles[i];for(let j=0;j<3;j++){const k=key(f[j],f[(j+1)%3]);edgeCounts.set(k,(edgeCounts.get(k)??0)+1)}}
    const expected=new Set(spec.loop.map((v,i)=>key(v,spec.loop[(i+1)%spec.loop.length])));
    if([...edgeCounts.entries()].some(([k,n])=>n!==(expected.has(k)?1:2))||[...expected].some(k=>edgeCounts.get(k)!==1))throw Error("Grace source face boundary changed");
    this.sourceTriangles=spec.faces.map(i=>{const points=p.triangles[i].map(j=>p.vertices[j]);return {p:points,uv:points.map(v=>this.project(v))}});
  }
  project(v:GracePoint):UV{return [(v[0]-this.a[0])*this.tangent[0]+(v[2]-this.a[2])*this.tangent[2],v[1]-BASE]}
  world(l:Local):GracePoint{
    if(l[2]>EPS||l[2]<-MAX_DEPTH-EPS)throw Error("Grace recess extent outside source envelope");
    const uv:UV=[l[0],l[1]],boundary=this.outer.findIndex(v=>Math.hypot(v[0]-uv[0],v[1]-uv[1])<1e-9);
    if(boundary!==-1&&l[2]===0)return this.original[boundary];
    // Barycentric point on the actual selected source triangle, rather than
    // flattening the tiny (<=16um) historical source noncoplanarity.
    for(const s of this.sourceTriangles){const [a,b,c]=s.uv,den=cross2(a,b,c),x=cross2(a,uv,c)/den,y=cross2(a,b,uv)/den,z=1-x-y;
      if(Math.min(x,y,z)>=-1e-7){const p=[0,1,2].map(k=>s.p[0][k]*z+s.p[1][k]*x+s.p[2][k]*y+this.normal[k]*l[2]) as GracePoint;return p}
    }
    throw Error("Grace new detail outside exact source face");
  }
  wallUV(p:GracePoint):UV{return Math.abs(this.normal[0])>Math.abs(this.normal[2])?[p[2]/1.35,p[1]/1.35]:[p[0]/1.35,p[1]/1.35]}
}
const local=(p:UV,z:number):Local=>[p[0],p[1],z];
function pointed(c:number,width:number,bottom:number,apex:number,segments=16):UV[]{
  const r=width*.5,spring=apex-Math.sqrt(3)*r;if(spring<=bottom)throw Error("Invalid Grace pointed arch proportion");
  const out:UV[]=[[c-r,bottom],[c+r,bottom],[c+r,spring]];
  for(let i=1;i<=segments;i++){const t=i/segments*PI/3;out.push(i===segments?[c,apex]:[c-r+width*Math.cos(t),spring+width*Math.sin(t)])}
  for(let i=1;i<=segments;i++){const t=2*PI/3+i/segments*PI/3;out.push(i===segments?[c-r,spring]:[c+r+width*Math.cos(t),spring+width*Math.sin(t)])}
  return out;
}
const circle=(c:number,y:number,r:number,n=64):UV[]=>Array.from({length:n},(_,i)=>[c+r*Math.cos(i*2*PI/n),y+r*Math.sin(i*2*PI/n)]);
const rect=(a:number,b:number,c:number,d:number):UV[]=>[[a,b],[c,b],[c,d],[a,d]];
function inLoop(p:UV,loop:readonly UV[]){let inside=false;for(let i=0,j=loop.length-1;i<loop.length;j=i++)if((loop[i][1]>p[1])!==(loop[j][1]>p[1])&&p[0]<(loop[j][0]-loop[i][0])*(p[1]-loop[i][1])/(loop[j][1]-loop[i][1])+loop[i][0])inside=!inside;return inside}
function pinnedComplement(side:number,outer:UV[],holes:UV[][]){
  const record=complement.sides[side],loops=[outer,...holes],vertices=loops.flat();
  if(complement.schema!==1||complement.sourceSha256!=="821f2089cf1b5b1104e4b8962c7687c0deeff5c40c84545c693d01d06998dd6c"||!record||record.side!==side||record.vertexCount!==vertices.length||record.holes!==holes.length||record.fingerprint!==fingerprint(JSON.stringify([outer,holes]))||record.triangles.length!==vertices.length+2*holes.length-2)throw Error("Grace exact constrained complement pin mismatch");
  const expected=new Set<string>();let offset=0;for(const loop of loops){for(let i=0;i<loop.length;i++)expected.add(key(offset+i,offset+(i+1)%loop.length));offset+=loop.length}
  const edges=new Map<string,number>();let area=0;const tris:Triangle[]=[];
  for(const f of record.triangles){if(f.length!==3||new Set(f).size!==3||!f.every(i=>Number.isSafeInteger(i)&&i>=0&&i<vertices.length))throw Error("Grace constrained index invalid");
    const q=f as Triangle,a=cross2(vertices[q[0]],vertices[q[1]],vertices[q[2]])*.5;if(a<=EPS)throw Error("Grace constrained triangle winding/area invalid");area+=a;tris.push(q);
    for(let i=0;i<3;i++){const k=key(q[i],q[(i+1)%3]);edges.set(k,(edges.get(k)??0)+1)}
  }
  const want=Math.abs(area2(outer))-holes.reduce((n,h)=>n+Math.abs(area2(h)),0);
  if(Math.abs(area-want)>1e-6||Math.abs(area-record.area)>1e-6||[...expected].some(k=>edges.get(k)!==1)||[...edges].some(([k,n])=>n!==(expected.has(k)?1:2)))throw Error("Grace exact complement topology/area mismatch");
  return {vertices,triangles:tris};
}

class Writer {
  readonly faces:GraceFace[]=[];maxDepth=0;
  readonly plane:Plane;constructor(plane:Plane){this.plane=plane}
  tri(a:Local,b:Local,c:Local,role:GraceRole,tint:readonly[number,number,number],shell:boolean,feature:string){
    const loc:Local[]=[a,b,c],vs=loc.map(p=>this.plane.world(p)) as [GracePoint,GracePoint,GracePoint];
    const n=cross(sub(vs[1],vs[0]),sub(vs[2],vs[0]));if(Math.hypot(...n)<1e-10)throw Error("Grace degenerate triangle");
    if(this.plane.flip){[vs[1],vs[2]]=[vs[2],vs[1]];[loc[1],loc[2]]=[loc[2],loc[1]]}
    // Preserve existing source UV coordinates for complement stone. Cut
    // marble and wood use the dominant local metric surface projection.
    const normal=cross(sub(loc[1],loc[0]),sub(loc[2],loc[0])),axis=normal.map(Math.abs),u=axis[0]>axis[2]&&axis[0]>axis[1]?2:0,v=axis[1]>axis[0]&&axis[1]>axis[2]?2:1;
    const uv=role==="stone"?vs.map(p=>this.plane.wallUV(p)):loc.map(p=>[p[u]/1.35,p[v]/1.35] as UV);
    this.faces.push({vertices:vs,uv:uv as [UV,UV,UV],role,tint,shell,side:this.plane.side,feature});this.maxDepth=Math.max(this.maxDepth,-a[2],-b[2],-c[2]);
  }
  quad(a:Local,b:Local,c:Local,d:Local,role:GraceRole,tint:readonly[number,number,number],shell:boolean,feature:string){this.tri(a,b,c,role,tint,shell,feature);this.tri(a,c,d,role,tint,shell,feature)}
  cap(poly:UV[],depth:number,role:GraceRole,tint:readonly[number,number,number],shell:boolean,f:string,reverse=false){
    // Every generated cap is convex (rectangle, circle, pointed arch).
    // A checked interior fan preserves every boundary vertex without any
    // runtime general polygon triangulation or collinear-edge dropping.
    const center:UV=[poly.reduce((n,p)=>n+p[0],0)/poly.length,poly.reduce((n,p)=>n+p[1],0)/poly.length];
    const sign=Math.sign(area2(poly));if(!sign)throw Error("Grace cap area invalid");
    for(let i=0;i<poly.length;i++){let a=poly[i],b=poly[(i+1)%poly.length];if(cross2(center,a,b)*sign<=EPS)throw Error("Grace cap convexity invalid");if((sign>0)===reverse)[a,b]=[b,a];this.tri(local(center,depth),local(a,depth),local(b,depth),role,tint,shell,f)}
  }
  ring(a:UV[],b:UV[],az:number,bz:number,role:GraceRole,tint:readonly[number,number,number],shell:boolean,f:string,reverse=false){
    if(a.length!==b.length)throw Error("Grace ring samples mismatch");for(let i=0;i<a.length;i++){const j=(i+1)%a.length,points=[local(a[i],az),local(a[j],az),local(b[j],bz),local(b[i],bz)] as [Local,Local,Local,Local];if(reverse)this.quad(points[1],points[0],points[3],points[2],role,tint,shell,f);else this.quad(...points,role,tint,shell,f)}
  }
  solid(poly:UV[],front:number,back:number,role:GraceRole,tint:readonly[number,number,number],feature:string){
    if(area2(poly)<0)poly=[...poly].reverse();this.cap(poly,front,role,tint,false,feature);this.cap(poly,back,role,tint,false,feature,true);
    this.ring(poly,poly,front,back,role,tint,false,feature,true);
  }
  complement(holes:UV[][]){
    if(holes.some(h=>h.some(v=>!inLoop(v,this.plane.outer))))throw Error("Grace opening crosses exact source boundary");
    const t=pinnedComplement(this.plane.side,this.plane.outer,holes);for(const f of t.triangles){let [a,b,c]=f.map(i=>t.vertices[i]);if(cross2(a,b,c)<0)[b,c]=[c,b];this.tri(local(a,0),local(b,0),local(c,0),"stone",white,true,"source complement")}
  }
}
function archRing(w:Writer,profiles:UV[][],levels:number[],feature:string){
  for(let i=1;i<profiles.length;i++)w.ring(profiles[i-1],profiles[i],levels[i-1],levels[i],"marble",i%2?ivory:shadowStone,true,feature);
}
function beam(w:Writer,a:UV,b:UV,width:number,front:number,back:number,role:GraceRole,tint:readonly[number,number,number],feature:string){
  const dx=b[0]-a[0],dy=b[1]-a[1],n=Math.hypot(dx,dy);if(n<.02)return;
  const u=-dy/n*width*.5,v=dx/n*width*.5;w.solid([[a[0]-u,a[1]-v],[b[0]-u,b[1]-v],[b[0]+u,b[1]+v],[a[0]+u,a[1]+v]],front,back,role,tint,feature);
}
function roseAnnulus(w:Writer,c:number,y:number,inner:number,outer:number,front:number,back:number,feature:string){
  const a=circle(c,y,outer),b=circle(c,y,inner);
  w.ring(a,b,front,front,"marble",ivory,false,feature);w.ring(a,b,back,back,"marble",shadowStone,false,feature,true);
  w.ring(a,a,front,back,"marble",ivory,false,feature,true);w.ring(b,b,front,back,"marble",shadowStone,false,feature);
}
function rose(w:Writer,c:number,outer:UV[],depth=.23){
  const y=12.2,profiles=[outer,circle(c,y,2.065),circle(c,y,1.985),circle(c,y,1.88),circle(c,y,1.78)];
  archRing(w,profiles,[0,-.035,-.08,-.145,-depth],"rose carved surround");
  const inner=profiles.at(-1)!,palette=[[.065,.13,.25],[.21,.038,.052],[.24,.135,.040],[.049,.16,.105],[.085,.077,.21],[.19,.082,.044]] as const;
  // Original radial stained-color fields, no exact historical iconography or
  // copied glass art. Opaque PBR cap closes the historical source shell.
  for(let i=0;i<inner.length;i++){const j=(i+1)%inner.length,color=palette[Math.floor(i/4)%palette.length];w.tri(local([c,y],-depth),local(inner[i],-depth),local(inner[j],-depth),"pane",color,true,"rose opaque radial pane")}
  roseAnnulus(w,c,y,.27,.40,-.077,-.20,"rose central tracery ring");roseAnnulus(w,c,y,.96,1.045,-.104,-.205,"rose inner tracery ring");roseAnnulus(w,c,y,1.63,1.735,-.095,-.22,"rose perimeter tracery ring");
  const polar=(r:number,t:number):UV=>[c+r*Math.cos(t),y+r*Math.sin(t)];
  for(let i=0;i<12;i++){
    const a=2*PI*i/12;beam(w,polar(.40,a),polar(1.635,a),.09,-.06,-.20,"marble",ivory,"rose radial stone tracery");
    beam(w,polar(.97,a+PI/12),polar(1.36,a+PI/24),.065,-.085,-.19,"marble",shadowStone,"rose original forked tracery");
    beam(w,polar(1.36,a+PI/24),polar(1.63,a+PI/12),.065,-.077,-.20,"marble",ivory,"rose original forked tracery");
  }
}
function portal(w:Writer,c:number,outer:UV[]){
  const profiles=[outer,pointed(c,3.04,.23,7.16),pointed(c,2.85,.29,6.98),pointed(c,2.65,.34,6.76),pointed(c,2.47,.40,6.54)];
  archRing(w,profiles,[0,-.035,-.08,-.15,-.23],"portal carved stepped arch");
  const inner=profiles.at(-1)!;w.cap(inner,-.23,"wood",oak,true,"portal closed original timber doors");
  // Actual raised door joinery and panel recesses, not a door decal or a
  // claim of functional/surveyed access. All front surfaces stay recessed.
  const left=c-1.235,right=c+1.235;
  for(const [x0,x1] of [[left+.085,c-.075],[c+.075,right-.085]]){
    for(const [y0,y1] of [[.62,1.58],[1.82,2.77],[3.02,4.03]]){
      const a=x0+.095,b=x1-.095;if(b-a>.12){w.solid(rect(a,y0,b,y1),-.178,-.231,"wood",[.66,.54,.42],"portal original raised oak panel");
        w.solid(rect(a+.055,y0+.065,b-.055,y1-.065),-.158,-.177,"wood",oak,"portal inner oak panel bevel");}
    }
  }
  beam(w,[c,.43],[c,5.45],.065,-.11,-.231,"lead",dark,"portal central door meeting rail");
  for(const d of [-1,1]){beam(w,[c+d*.18,1.13],[c+d*.18,1.55],.055,-.075,-.158,"lead",[.86,.75,.55],"portal original metal pull")}
}
function lancet(w:Writer,c:number,width:number,outer:UV[]){
  const profiles=[outer,pointed(c,width-.11,22.56,35.29),pointed(c,width-.22,22.65,35.15),pointed(c,width-.35,22.75,35.02)];
  archRing(w,profiles,[0,-.05,-.115,-.23],"belfry pointed carved arch");
  const inner=profiles.at(-1)!,iw=width-.35,r=iw*.5,apex=35.02,bottom=22.75,spring=apex-Math.sqrt(3)*r;
  w.cap(inner,-.23,"recess",dark,true,"belfry closed dark backing");
  // Genuine individually inclined louver blades inside the closed source
  // recess. The arch width tapers at the tops of the final blades.
  const rows=23,spacing=(apex-.43-bottom)/rows;
  for(let i=0;i<rows;i++){
    const y=bottom+(i+.12)*spacing,hi=y+.15,half=hi<=spring?r:Math.max(0,Math.sqrt(Math.max(0,iw*iw-(hi-spring)**2))-r);
    const a=c-half+.045,b=c+half-.045;if(b-a<.12)continue;
    const p0:Local=[a,y,-.12],p1:Local=[b,y,-.12],p2:Local=[b,y+.035,-.12],p3:Local=[a,y+.035,-.12];
    const q0:Local=[a,y+.10,-.215],q1:Local=[b,y+.10,-.215],q2:Local=[b,y+.135,-.215],q3:Local=[a,y+.135,-.215];
    w.quad(p0,p1,p2,p3,"lead",dark,false,"belfry louver front");w.quad(q1,q0,q3,q2,"lead",dark,false,"belfry louver back");w.quad(p3,p2,q2,q3,"lead",[.78,.80,.82],false,"belfry inclined blade top");w.quad(p1,p0,q0,q1,"lead",dark,false,"belfry blade underside");w.quad(p0,p3,q3,q0,"lead",dark,false,"belfry louver end");w.quad(p2,p1,q1,q2,"lead",dark,false,"belfry louver end");
  }
  beam(w,[c,bottom+.16],[c,apex-.80],.14,-.055,-.20,"marble",ivory,"belfry pale vertical mullion");
  for(const d of [-1,1])beam(w,[c,spring+.80],[c+d*r*.73,spring-.05],.12,-.067,-.19,"marble",shadowStone,"belfry original forked lancet tracery");
}

/** Offline-only exact planar input for the constrained complement builder.
 * The same original arch/circle functions own runtime decorative holes. */
export function graceTowerComplementInput(source:HistoricalCrown){
  if(!validSource(source))throw Error("Grace exact source descriptor changed");
  return specs.map((spec,side)=>{const plane=new Plane(side,source,spec),holes:UV[][]=[];
    if(side===0)holes.push(pointed(plane.length*.5,3.2,.18,7.3),circle(plane.length*.5,12.2,2.15));
    for(const f of [.27,.73])holes.push(pointed(plane.length*f,plane.length*.30,22.5,35.4));
    return {side,outer:plane.outer,holes};
  });
}

const cached=new WeakMap<HistoricalCrown,GraceRelief>();
export function graceTowerRelief(source:HistoricalCrown):GraceRelief|undefined{
  if(!validSource(source))return;const prior=cached.get(source);if(prior)return prior;
  try{
    const faces:GraceFace[]=[],replaced=new Set<number>(),openings:{side:number;feature:string;depth:number}[]=[];let maxDepth=0;
    for(const [side,spec] of specs.entries()){
      const p=new Plane(side,source,spec),w=new Writer(p),holes:UV[][]=[],emitters:(()=>void)[]=[];
      if(side===0){const door=pointed(p.length*.5,3.2,.18,7.3),roseHole=circle(p.length*.5,12.2,2.15);holes.push(door,roseHole);emitters.push(()=>portal(w,p.length*.5,door),()=>rose(w,p.length*.5,roseHole));openings.push({side,feature:"portal",depth:.23},{side,feature:"rose",depth:.23})}
      const width=p.length*.30;for(const frac of [.27,.73]){const center=p.length*frac,hole=pointed(center,width,22.5,35.4);holes.push(hole);emitters.push(()=>lancet(w,center,width,hole));openings.push({side,feature:"belfry lancet",depth:.23})}
      w.complement(holes);for(const emit of emitters)emit();for(const f of spec.faces)replaced.add(f);faces.push(...w.faces);maxDepth=Math.max(maxDepth,w.maxDepth);
    }
    const shellTriangles=faces.filter(f=>f.shell).length,result={replaced,faces,openings,shellTriangles,ornamentTriangles:faces.length-shellTriangles,maxDepth};
    cached.set(source,result);return result;
  }catch{/* Fail closed: exact historical source remains entirely unchanged. */return undefined}
}
