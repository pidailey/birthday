// Near-field, illustrative street-surface details positioned against the
// existing mapped road and derived sidewalk polygons. No collision shapes,
// no extra materials or meshes, and no implication of measured utility lids.
export type XZ={x:number;z:number};
type Point=[number,number,number];
export type SurfaceSegment={kind:number;half:number;ax:number;az:number;dx:number;dz:number;length:number;seed:number};
type SurfaceKind="road"|"walk";
type FeatureKind="joint"|"patch"|"cover"|"paint";
export type SurfaceDetailStats={triangles:number;joint:number;patch:number;cover:number;paint:number};
type Pen={room(triangles:number):boolean;tri(a:Point,b:Point,c:Point,hex:number):void;top(a:Point,b:Point,c:Point,d:Point,hex:number):void};
type SurfaceContext={mobile:boolean;segments:readonly SurfaceSegment[];focus:XZ;height:(x:number,z:number)=>number;eligible:(kind:SurfaceKind,x:number,z:number)=>boolean;pen:Pen};
type Candidate={p:XZ;s:SurfaceSegment;side:number;at:number;kind:FeatureKind;dist:number;seed:number};
export function surfaceDetailBudget(mobile:boolean){return {radius:mobile?28:44,triangles:mobile?940:2050,joints:mobile?36:76,patches:mobile?8:18,covers:mobile?4:8,paint:mobile?8:16}}
const jitter=(s:number)=>((Math.imul(s^0x9e3779b9,1597334677)>>>0)%4096)/4096;
const distance=(a:XZ,b:XZ)=>Math.hypot(a.x-b.x,a.z-b.z);
function along(s:SurfaceSegment,at:number,offset=0):XZ{return {x:s.ax+s.dx*at-s.dz*offset,z:s.az+s.dz*at+s.dx*offset}}
const blend=(a:XZ,b:XZ,k:number)=>({x:a.x+(b.x-a.x)*k,z:a.z+(b.z-a.z)*k});
function rect(s:SurfaceSegment,p:XZ,u1:number,u2:number,v1:number,v2:number):XZ[]{
  const q=(u:number,v:number)=>({x:p.x+s.dx*u-s.dz*v,z:p.z+s.dz*u+s.dx*v});
  return [q(u1,v1),q(u2,v1),q(u2,v2),q(u1,v2)];
}
// Check all perimeter samples plus interior fan spokes so narrow cracks,
// pavement gaps, mapped holes and building edges do not receive paint.
export function surfacePolygonFits(poly:readonly XZ[],eligible:(x:number,z:number)=>boolean){
  if(poly.length<3||poly.some(p=>!Number.isFinite(p.x)||!Number.isFinite(p.z)))return false;
  const center=poly.reduce((a,p)=>({x:a.x+p.x/poly.length,z:a.z+p.z/poly.length}),{x:0,z:0});
  if(!eligible(center.x,center.z))return false;
  function edge(a:XZ,b:XZ){const count=Math.max(1,Math.ceil(distance(a,b)/.32));for(let k=1;k<count;k++){const p=blend(a,b,k/count);if(!eligible(p.x,p.z))return false}return true}
  for(let i=0;i<poly.length;i++){const a=poly[i],b=poly[(i+1)%poly.length],mid=blend(a,b,.5);if(!eligible(a.x,a.z)||!eligible(mid.x,mid.z)||!edge(a,b)||!edge(center,a)||!edge(center,mid))return false;}
  return true;
}
export function emitStreetSurfaceDetails(c:SurfaceContext):SurfaceDetailStats{
  const caps=surfaceDetailBudget(c.mobile),stats:SurfaceDetailStats={triangles:0,joint:0,patch:0,cover:0,paint:0};
  const room=(n:number)=>stats.triangles+n<=caps.triangles&&c.pen.room(n);
  function stamp(kind:SurfaceKind,poly:XZ[],color:number,offset:number){
    if(!room(poly.length-2)||!surfacePolygonFits(poly,(x,z)=>c.eligible(kind,x,z)))return false;
    const q=poly.map(v=>[v.x,c.height(v.x,v.z)+offset,v.z] as Point);if(q.some(v=>!Number.isFinite(v[1])))return false;
    // Ensure up-facing triangles regardless of whether caller used the left
    // or right side of the actual centerline. Mesh stays exactly terrain-relative.
    for(let i=1;i<q.length-1;i++){
      const a=q[0],b=q[i],d=q[i+1],cross=(b[0]-a[0])*(d[2]-a[2])-(b[2]-a[2])*(d[0]-a[0]);
      if(Math.abs(cross)<1e-10)continue;
      if(cross>0)c.pen.tri(a,d,b,color);else c.pen.tri(a,b,d,color);stats.triangles++;
    }return true;
  }
  const candidates:Candidate[]=[];
  const add=(s:SurfaceSegment,side:number,at:number,off:number,kind:FeatureKind)=>{
    const p=along(s,at,off),dist=distance(p,c.focus);if(dist>caps.radius)return;
    const seed=(s.seed+Math.imul(Math.round(at*10),8191)+Math.imul(side,9337))>>>0;
    candidates.push({p,s,side,at,kind,dist,seed});
  };
  for(const s of c.segments){
    if(s.kind!==1||s.half<2.7||s.half>14||s.length<6)continue;
    // Stable seed phases, independent of camera; sort by proximity later.
    for(const side of [-1,1]){
      const jointStep=1.65+jitter(s.seed)*.48,jointPhase=1.4+jitter(s.seed+3)*1.5;
      for(let at=jointPhase;at<s.length-1.2;at+=jointStep)add(s,side,at,side*(s.half+.9),"joint");
      for(let at=7+jitter(s.seed+29)*6;at<s.length-5;at+=12.5+jitter(s.seed+4)*5)add(s,side,at,side*Math.max(1.25,s.half*.46),"patch");
      // Only a conservative isolated curb-side parking tick; not an inferred
      // lane count or actual parking rule, and not placed near intersections.
      if(s.half>=4.8)for(let at=9+jitter(s.seed+15)*4;at<s.length-8;at+=11.7)add(s,side,at,side*(s.half-1.08),"paint");
    }
    for(let at=6+jitter(s.seed+6)*8;at<s.length-5;at+=24+jitter(s.seed+9)*11)add(s,1,at,Math.max(1.1,s.half*.33)*(s.seed%2?1:-1),"cover");
  }
  candidates.sort((a,b)=>a.dist-b.dist||a.seed-b.seed||a.kind.localeCompare(b.kind));
  const placed:{p:XZ;kind:FeatureKind}[]=[];
  const limit={joint:caps.joints,patch:caps.patches,cover:caps.covers,paint:caps.paint},attempts={joint:0,patch:0,cover:0,paint:0};
  for(const a of candidates){
    if(!room(2))break;if(stats[a.kind]>=limit[a.kind]||attempts[a.kind]>=limit[a.kind]*3)continue;
    const min=a.kind==="joint"?.72:a.kind==="paint"?3.8:a.kind==="cover"?7:2.7;
    if(placed.some(b=>b.kind===a.kind&&distance(a.p,b.p)<min))continue;attempts[a.kind]++;
    const {s,p,side,seed}=a;let ok=false;
    if(a.kind==="joint"){
      // Align slab divisions to the real centerline, not a world-axis grid.
      // Narrow chamfer shadow and irregular joints only on contained walkway.
      const seam=.014+jitter(seed)*.012;
      for(const reach of [1.08,.77,.46]){
        const r=rect(s,p,-seam/2,seam/2,side>0?-.61:-reach,side>0?reach:.61);
        if(stamp("walk",r,seed%3===0?0x696760:0x817e72,.226)){ok=true;break}
      }
    }else if(a.kind==="patch"){
      const width=.42+jitter(seed+1)*.44,len=.58+jitter(seed+2)*.88;
      // Slightly irregular convex resurfaced patch with a softened dark seam,
      // far enough from the existing center paint to avoid drawing over it.
      const outer=rect(s,p,-len,len,-width,width),inner=rect(s,p,-len+.045,len-.04,-width+.045,width-.038);
      if(stamp("road",outer,0x303234,.155)){
        stamp("road",inner,seed%2?0x45494a:0x404446,.158);ok=true;
      }
    }else if(a.kind==="cover"){
      if(!room(54))continue;
      const radius=.31+jitter(seed+5)*.065,steps=c.mobile?12:16;
      const circle=(r:number)=>Array.from({length:steps},(_,i)=>({x:p.x+r*Math.cos(i*2*Math.PI/steps),z:p.z+r*Math.sin(i*2*Math.PI/steps)}));
      const rim=circle(radius+.028),lid=circle(radius-.045);
      if(stamp("road",rim,0x292c2c,.158)){
        stamp("road",lid,seed%2?0x575953:0x4d514e,.162);
        // Embossed crossbars on cast iron, bounded close to the road level.
        for(let i=-1;i<=1;i++)stamp("road",rect(s,p,-radius*.62,radius*.62,i*.105-.010,i*.105+.010),0x393d3a,.165);
        ok=true;
      }
    }else{
      const w=.060+jitter(seed)*.017;
      // Thin original curb paint; isolated L tick only on broad mapped road.
      if(stamp("road",rect(s,p,-.62,.45,-w/2,w/2),0xbab9aa,.158)){
        const v=side>0?-0.48:0.48;
        stamp("road",rect(s,p,-.62,-.62+w,Math.min(v,0),Math.max(v,0)),0xbab9aa,.158);ok=true;
      }
    }
    if(ok){stats[a.kind]++;placed.push({p,kind:a.kind})}
  }
  return stats;
}
