import {supportedStamp} from "./street-surface-support.ts";
// Near-field, illustrative street-surface details positioned against the
// existing mapped road and derived sidewalk polygons. No collision shapes,
// no extra materials or meshes, and no implication of measured utility lids.
export type XZ={x:number;z:number};
type Point=[number,number,number];
export type SurfaceSegment={kind:number;half:number;ax:number;az:number;dx:number;dz:number;length:number;seed:number};
type SurfaceKind="road"|"walk";
type FeatureKind="joint"|"patch"|"cover"|"paint";
export type SurfaceDetailStats={triangles:number;joint:number;patch:number;cover:number;paint:number;patchTriangles:number;paintTriangles:number};
type Pen={room(triangles:number):boolean;tri(a:Point,b:Point,c:Point,hex:number):void;top(a:Point,b:Point,c:Point,d:Point,hex:number):void};
type SurfaceContext={cover?:(p:XZ,radius:number,seed:number)=>boolean;mobile:boolean;segments:readonly SurfaceSegment[];focus:XZ;height:(x:number,z:number)=>number;ground?:(kind:SurfaceKind,x:number,z:number)=>number;eligible:(kind:SurfaceKind,x:number,z:number)=>boolean;footprint?:(kind:SurfaceKind,poly:readonly XZ[])=>boolean;pen:Pen};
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
/** Original worn repair perimeter, in curb-aligned metric coordinates.
 * The middle is intentionally empty: do not hide the real road PBR under a
 * flat solid-colour quad. Narrow tar seams are broken and vary in width. */
export function repairOutline(length:number,width:number,seed:number,mobile:boolean){
  const count=mobile?8:12,outer:XZ[]=[],inner:XZ[]=[],angle=jitter(seed+718)*.24;
  for(let i=0;i<count;i++){
    const a=angle+i*2*Math.PI/count+(jitter(seed+i*871)-.5)*.13,c=Math.cos(a),s=Math.sin(a);
    const radius=.92+jitter(seed+i*397+19)*.14;
    const x=Math.sign(c)*Math.pow(Math.abs(c),.53)*length*radius,z=Math.sign(s)*Math.pow(Math.abs(s),.53)*width*radius;
    const d=Math.hypot(x,z)||1,thickness=.017+jitter(seed+i*727+82)*.029;
    outer.push({x,z});inner.push({x:x-x/d*thickness,z:z-z/d*thickness});
  }
  const edges:XZ[][]=[];for(let i=0;i<count;i++){
    if((seed+i*13)%7===0)continue;
    const j=(i+1)%count;edges.push([outer[i],outer[j],inner[j],inner[i]]);
  }
  return {outer,edges};
}
/** Skip geometry on uncertain curvature: the existing tessellated pavement
 * is sampled from the same grid, but its larger triangles can interpolate
 * differently near grid creases. The physical material remains visible. */
export function repairTerrainSafe(height:(x:number,z:number)=>number,x:number,z:number){
  const h=height(x,z),sx=(height(x+2,z)-height(x-2,z))/4,sz=(height(x,z+2)-height(x,z-2))/4;
  if(![h,sx,sz].every(Number.isFinite))return false;
  for(const r of [4,8])for(const [u,v] of [[r,0],[-r,0],[0,r],[0,-r],[r,r],[-r,r],[r,-r],[-r,-r]]){
    const y=height(x+u,z+v);if(!Number.isFinite(y)||Math.abs(y-(h+sx*u+sz*v))>.013)return false;
  }
  return true;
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
  const caps=surfaceDetailBudget(c.mobile),stats:SurfaceDetailStats={triangles:0,joint:0,patch:0,cover:0,paint:0,patchTriangles:0,paintTriangles:0};
  const room=(n:number)=>stats.triangles+n<=caps.triangles&&c.pen.room(n);
  function stamp(kind:SurfaceKind,poly:XZ[],color:number,offset:number,slabJoint=false){
    if(!room(slabJoint?6:poly.length-2))return false;
    const fit=(q:readonly XZ[])=>c.footprint?c.footprint(kind,q):surfacePolygonFits(q,(x,z)=>c.eligible(kind,x,z));
    const base=kind==="walk"?.22:.15;
    const q=c.ground?supportedStamp(poly,(x,z)=>c.ground!(kind,x,z),offset-base,fit):
      fit(poly)?poly.map(v=>[v.x,c.height(v.x,v.z)+offset,v.z] as Point):null;
    if(!q||q.some(v=>!Number.isFinite(v[1])))return false;
    // Ensure up-facing triangles regardless of whether caller used the left
    // or right side of the actual centerline. Mesh stays exactly terrain-relative.
    const triangle=(a:Point,b:Point,d:Point,tone:number)=>{
      const cross=(b[0]-a[0])*(d[2]-a[2])-(b[2]-a[2])*(d[0]-a[0]);
      if(Math.abs(cross)<1e-10)return;
      if(cross>0)c.pen.tri(a,d,b,tone);else c.pen.tri(a,b,d,tone);stats.triangles++;
    };
    if(slabJoint&&q.length===4){
      // Concrete arrises descend to a narrow sealant bed. The base road
      // mesh stays continuous underneath; no overlap with the old flat mark.
      const at=(a:Point,b:Point,k:number,elev:number):Point=>{
        const x=a[0]+(b[0]-a[0])*k,z=a[2]+(b[2]-a[2])*k;return [x,c.ground!("walk",x,z)+offset-base+elev,z];
      };
      const fractions=[0,.29,.71,1],levels=[.0038,0,0,.0038];
      const near=fractions.map((k,i)=>at(q[0],q[1],k,levels[i])),far=fractions.map((k,i)=>at(q[3],q[2],k,levels[i]));
      if([...near,...far].some(p=>!Number.isFinite(p[1])))return false;
      for(let i=0;i<3;i++){const tone=i===1?color:0xa2a093;triangle(near[i],near[i+1],far[i+1],tone);triangle(near[i],far[i+1],far[i],tone)}
    }else for(let i=1;i<q.length-1;i++)triangle(q[0],q[i],q[i+1],color);
    return true;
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
      const shaped=!!c.ground&&a.dist<(c.mobile?9:18)&&stats.joint<(c.mobile?10:22)&&room(6);
      const seam=shaped?.024+jitter(seed)*.007:.008+jitter(seed)*.008;
      for(const reach of [2.25,1.66,1.08,.77,.46]){
        const r=rect(s,p,-seam/2,seam/2,side>0?-.61:-reach,side>0?reach:.61);
        if(stamp("walk",r,seed%3===0?0x696760:0x817e72,shaped?.2243:.226,shaped)){ok=true;break}
      }
    }else if(a.kind==="patch"){
      const width=.42+jitter(seed+1)*.44,len=.58+jitter(seed+2)*.88;
      if(!c.ground&&!repairTerrainSafe(c.height,p.x,p.z))continue;
      const plan=repairOutline(len,width,seed,c.mobile),toWorld=(q:XZ):XZ=>({x:p.x+s.dx*q.x-s.dz*q.z,z:p.z+s.dz*q.x+s.dx*q.z});
      // Give the irregular edge a conservative 60mm sampling margin away
      // from sidewalk/building/water boundaries. No exact survey claim.
      const onRoad=(x:number,z:number)=>c.eligible("road",x,z)&&c.eligible("road",x-.06,z)&&c.eligible("road",x+.06,z)&&c.eligible("road",x,z-.06)&&c.eligible("road",x,z+.06);
      if(!room(plan.edges.length*2)||!surfacePolygonFits(plan.outer.map(toWorld),onRoad)||c.footprint?.("road",plan.outer.map(toWorld))===false)continue;
      const before=stats.triangles;
      for(let i=0;i<plan.edges.length;i++){
        const edge=plan.edges[i].map(toWorld),tone=[0x323536,0x393c3c,0x2e3233,0x3c3f40][(seed+i)%4];
        stamp("road",edge,tone,.163);
      }
      stats.patchTriangles+=stats.triangles-before;ok=stats.triangles>before;
      // Short tapering fractures radiate from some repairs. Preserve small
      // patches of the underlying aggregate between narrow tar stitches.
      if(ok&&seed%3&&room(10)){
        const initial=plan.outer[seed%plan.outer.length];
        let start=initial;
        for(let j=0;j<5;j++){
          const end={x:start.x+Math.sign(initial.x)*(.08+jitter(seed+j*5)*.16),z:start.z+(jitter(seed+j*13)-.44)*.22};
          const w=.012-j*.0019;
          const fracture=[{x:start.x,z:start.z-w},{x:start.x,z:start.z+w},{x:end.x,z:end.z+w*.8},{x:end.x,z:end.z-w*.8}];
          if(!stamp("road",fracture.map(toWorld),j%2?0x363535:0x302f2d,.159))break;
          start=end;
        }
      }
    }else if(a.kind==="cover"){
      if(!room(54))continue;
      const radius=.31+jitter(seed+5)*.065,steps=c.mobile?12:16;
      const circle=(r:number)=>Array.from({length:steps},(_,i)=>({x:p.x+r*Math.cos(i*2*Math.PI/steps),z:p.z+r*Math.sin(i*2*Math.PI/steps)}));
      const rim=circle(radius+.028),lid=circle(radius-.045);
      if(c.cover?.(p,radius+.028,seed)){ok=true}
      else if(stamp("road",rim,0x292c2c,.158)){
        stamp("road",lid,seed%2?0x575953:0x4d514e,.162);
        // Recessed slots and fine interrupted chevrons in cast iron.
        for(let side of [-1,1]){
          stamp("road",rect(s,p,-.044,.044,side*radius*.70-.014,side*radius*.70+.014),0x202324,.165);
          for(let i=-2;i<=2;i++){
            const bar=rect(s,p,side<0?-.157:.012,side<0?-.012:.157,i*.056-.007,i*.056+.007);
            const tooth=bar.map((q,j)=>j===(side<0?0:1)||j===(side<0?3:2)?{x:q.x-s.dz*.048,z:q.z+s.dx*.048}:q);
            stamp("road",tooth,side===1?0x363839:0x414443,.165);
          }
        }
        ok=true;
      }
    }else{
      const w=.060+jitter(seed)*.017,fade=.12+jitter(seed+21)*.08;
      // A chipped parking tick, not a continuous pristine stripe. Original
      // road paint still shows between pieces and through the worn gap.
      const before=stats.triangles,paint=[0xa9aa9d,0xb5b5a7,0xc2c0ae][seed%3];
      if(room(6)){
        const trim=.018+jitter(seed+5)*.023;
        stamp("road",rect(s,p,-.62,-fade,-w/2,w/2-trim*.3),paint,.158);
        stamp("road",rect(s,p,-fade+.075,.45-trim,-w/2+trim*.35,w/2),paint,.158);
        const v=side>0?-0.48:0.48;
        stamp("road",rect(s,p,-.62,-.62+w,Math.min(v,0)+.025,Math.max(v,0)-.025),paint,.158);
        ok=stats.triangles>before;
      }
      stats.paintTriangles+=stats.triangles-before;
    }
    if(ok){stats[a.kind]++;placed.push({p,kind:a.kind})}
  }
  return stats;
}
