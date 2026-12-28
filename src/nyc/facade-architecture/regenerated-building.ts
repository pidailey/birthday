// Complete original façade planning on existing mapped geometry. This module
// owns no residency, source-asset admission, world or collision mutation.
import {insidePolygon,type Building} from "../model.ts";
import {profiledFacadeComponent,profiledFacadeTriangleCount,type FacadeEndMask,type GeneratedBand,type GeneratedFamily,type SharedFacadeComponent,type Vec3} from "./regenerated-components.ts";

// Structural interface supplied by cityBuildingProfile; the planner needs no
// further dataset fetch or private asset access. Unknowns remain original.
export type OriginalFacadeProfile={readonly kind:string;readonly wall:string;readonly opening:string;readonly roofEdge:string;readonly bayPitchM:number;readonly recessM:number;readonly floorCount:number;readonly floorSource:string;readonly floorPitchM:number;readonly seed:number;readonly glazingRatio?:number;readonly frameM?:number;readonly year?:number|null;readonly groundCourseM?:number};
export type FacadeOptions={readonly wallTopM?:number;readonly excludeEntire?:boolean};
type XY=readonly[number,number];
type Segment={readonly a:XY;readonly b:XY;readonly ring:number;readonly edgeIndex:number;readonly outward:XY};
export type OriginalFacadeEdge={readonly ring:number;readonly edgeIndex:number;readonly start:XY;readonly tangent:XY;readonly outward:XY;readonly length:number;readonly columns:number;readonly width:number;readonly depth:number;readonly flat:boolean;readonly variant:0|1;readonly entryColumn:number|null};
export type OriginalFacadeRows={readonly count:number;readonly base:number;readonly groundHeight:number;readonly upperHeight:number;readonly top:number;readonly basis:string};
export type OriginalFacadePlan={readonly id:number;readonly mappedHeight:number;readonly family:GeneratedFamily;readonly profile:OriginalFacadeProfile;readonly mappedApproximate:boolean;readonly edges:readonly OriginalFacadeEdge[];readonly rows:OriginalFacadeRows;readonly cost:{readonly instances:number;readonly triangles:number;readonly instanceBytes:number};readonly flatContactEdges:number;readonly correctedLocalWindingEdges:number};
export type OriginalFacadeInstance={readonly component:SharedFacadeComponent;readonly matrix:readonly number[];readonly dimensions:Vec3;readonly metricOrigin:Vec3;readonly edgeIndex:number;readonly ring:number;readonly row:number;readonly column:number;readonly band:GeneratedBand};
const EPS=1e-9,clamp=(n:number,a:number,b:number)=>Math.max(a,Math.min(b,n));
const magnitude=(a:XY,b:XY)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const cross2=(a:XY,b:XY,c:XY)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
// Sweep the central aperture strip inward against other polygon boundary
// segments. Unlike Euclidean distance, this does not falsely restrict a
// perpendicular building corner to the narrow jamb width.
function inwardClearance(start:XY,tangent:XY,outward:XY,m:number,length:number,s:Segment){
  const coord=(p:XY):XY=>{const dx=p[0]-start[0],dz=p[1]-start[1];return [dx*tangent[0]+dz*tangent[1],-dx*outward[0]-dz*outward[1]]};
  const a=coord(s.a),b=coord(s.b),du=b[0]-a[0],dd=b[1]-a[1];let lo=0,hi=1;
  const lower=(x:number,dx:number,limit:number)=>{if(Math.abs(dx)<EPS)return x>=limit-EPS;const t=(limit-x)/dx;if(dx>0)lo=Math.max(lo,t);else hi=Math.min(hi,t);return lo<=hi+EPS};
  if(!lower(a[0],du,m)||!lower(-a[0],-du,-(length-m))||!lower(a[1],dd,0))return Infinity;
  return Math.max(0,Math.min(a[1]+dd*lo,a[1]+dd*hi));
}
function segments(b:Building):Segment[]|null{
  const out:Segment[]=[];let edgeIndex=0;
  if(!b[5].length)return null;
  for(let ring=0;ring<b[5].length;ring++){
    const r=b[5][ring];if(r.length<6||r.length%2||!r.every(Number.isFinite))return null;
    let n=r.length/2;if(n>=4&&r[0]===r[r.length-2]&&r[1]===r[r.length-1])n--;
    if(n<3)return null;
    const p:XY[]=Array.from({length:n},(_,i)=>[r[i*2]/10,r[i*2+1]/10]);
    // Origin-relative signed area minimizes loss of precision in tile-relative
    // data and values outside the nominal tile extent.
    let area=0;for(let i=1;i<n-1;i++)area+=cross2(p[0],p[i],p[i+1]);
    if(!Number.isFinite(area)||Math.abs(area)<=EPS)return null;
    const sign=Math.sign(area)*(ring===0?1:-1);
    for(let i=0;i<n;i++,edgeIndex++){
      const a=p[i],c=p[(i+1)%n],dx=c[0]-a[0],dz=c[1]-a[1],length=Math.hypot(dx,dz);
      // Consecutive duplicate points are a zero-length source edge, not a
      // physical surface. Preserve source edge indexing for real edges.
      if(length<=EPS)continue;
      out.push({a,b:c,ring,edgeIndex,outward:[sign*dz/length,-sign*dx/length]});
    }
  }
  return out.length>=3?out:null;
}
export function originalFacadeFamily(p:OriginalFacadeProfile):GeneratedFamily {
  switch(p.kind){case "rowhouse":return "brownstone";case "walkup":return "prewar-masonry";case "apartment":return p.opening==="ribbon"||p.opening==="punched"?"postwar-residential":p.wall.includes("brick")?"prewar-masonry":"postwar-residential";case "mixed-streetwall":return "commercial";case "loft":case "warehouse":return "industrial";case "civic":return "civic";case "curtain-tower":return "curtain-wall";case "office":return p.wall==="glass"?"curtain-wall":"commercial";case "utility":return "service";default:return p.wall==="glass"?"curtain-wall":p.wall.includes("brick")?"prewar-masonry":"postwar-residential"}
}
function rows(height:number,base:number,top:number,p:OriginalFacadeProfile):OriginalFacadeRows{
  const h=top-base,partial=top<base+height-EPS;
  // A validated count is a floor-scale hint, not measured window or door
  // positions. A partial measured crown changes the represented wall height;
  // never claim the crown cut still has the same verified floor count.
  let count=Number.isSafeInteger(p.floorCount)&&p.floorCount>=1?p.floorCount:Math.max(1,Math.round(height/3.3));
  const pitch=Number.isFinite(p.floorPitchM)&&p.floorPitchM>0?p.floorPitchM:height/count;
  if(partial)count=Math.max(1,Math.round(h/pitch));
  if(h/count<1.65||h/count>7.5)count=Math.max(1,Math.round(h/clamp(pitch,2.3,5.5)));
  const average=h/count,more=p.kind==="mixed-streetwall"||p.kind==="office"||p.kind==="curtain-tower";
  const groundHeight=count===1?h:Math.min(h-(count-1)*Math.min(average,2.1),average+(more?.65:.18));
  const upperHeight=count===1?0:(h-groundHeight)/(count-1);
  return {count,base,groundHeight,upperHeight,top,basis:partial?"original-partial-wall":count===p.floorCount?p.floorSource:"original-derived"};
}
export function originalFacadeRow(plan:OriginalFacadePlan,row:number):{base:number;height:number;band:GeneratedBand}{
  const f=plan.rows;if(!Number.isSafeInteger(row)||row<0||row>=f.count)throw Error("Invalid original facade row");
  const base=row===0?f.base:f.base+f.groundHeight+(row-1)*f.upperHeight;
  const top=row===f.count-1?f.top:row===0?f.base+f.groundHeight:base+f.upperHeight;
  return {base,height:row===0?f.groundHeight:row===f.count-1?top-base:f.upperHeight,band:row===0?"ground":row===f.count-1?"crown":"upper"};
}
function bandFor(edge:OriginalFacadeEdge,band:GeneratedBand,family:GeneratedFamily,rowHeight:number,column:number):GeneratedBand{
  if(edge.flat)return "flat";
  if(family==="service"||edge.width<.95||rowHeight<2.05)return "solid";
  return band==="ground"&&edge.entryColumn===column&&rowHeight>=2.55?"entry":band;
}
const variantFor=(edge:OriginalFacadeEdge,column:number):0|1=>((edge.variant+(column%2))%2) as 0|1;
const endMask=(e:OriginalFacadeEdge,col:number):FacadeEndMask=>((col===0?1:0)|(col===e.columns-1?2:0)) as FacadeEndMask;
function componentFor(plan:OriginalFacadePlan,e:OriginalFacadeEdge,row:{band:GeneratedBand;height:number},col:number){
  const band=bandFor(e,row.band,plan.family,row.height,col),v=variantFor(e,col);
  return profiledFacadeComponent(plan.family,band,v,plan.profile,e.width,row.height,endMask(e,col));
}
function trianglesFor(plan:OriginalFacadePlan,e:OriginalFacadeEdge,row:{band:GeneratedBand;height:number},col:number){
  return profiledFacadeTriangleCount(plan.family,bandFor(e,row.band,plan.family,row.height,col),variantFor(e,col),plan.profile,e.width,row.height,endMask(e,col));
}
function countCost(plan:OriginalFacadePlan){
  let instances=0,triangles=0;
  // Each row family shares exact metric height. Evaluate only ground, upper
  // and crown bands and count interior parity in constant space. First/last
  // caps and the optional ground doorway are distinct component owners.
  for(const e of plan.edges){
    const strata=[{row:originalFacadeRow(plan,0),repeat:1}];
    if(plan.rows.count>2)strata.push({row:originalFacadeRow(plan,1),repeat:plan.rows.count-2});
    if(plan.rows.count>1)strata.push({row:originalFacadeRow(plan,plan.rows.count-1),repeat:1});
    for(const {row,repeat} of strata){
      let sum=trianglesFor(plan,e,row,0);
      if(e.columns>1)sum+=trianglesFor(plan,e,row,e.columns-1);
      if(e.columns>2){
        const entry=row.band==="ground"?e.entryColumn:null;
        // Count each interior parity using any interior representative,
        // making sure it isn't the special visual entry. If parity contains
        // only that entry, its own component is the entire parity.
        for(let first=1;first<=2;first++){
          const n=Math.max(0,Math.floor((e.columns-2-first)/2)+1);if(!n)continue;
          const hasEntry=entry!==null&&entry>=1&&entry<e.columns-1&&entry%2===first%2;
          if(hasEntry){sum+=trianglesFor(plan,e,row,entry!);if(n===1)continue}
          const sample=hasEntry&&first===entry?first+2:first;
          sum+=(n-Number(hasEntry))*trianglesFor(plan,e,row,sample);
        }
      }
      instances+=e.columns*repeat;triangles+=sum*repeat;
    }
  }
  return {instances,triangles,instanceBytes:instances*76};
}
export function planOriginalFacade(b:Building,profile:OriginalFacadeProfile,opt:FacadeOptions={}):OriginalFacadePlan|null{
  if(opt.excludeEntire)return null;
  const height=b[0]/10,base=b[1]/10,top=opt.wallTopM??base+height;
  if(![height,base,top,profile.bayPitchM,profile.recessM,profile.seed].every(Number.isFinite)||height<=0||top<=base||top>base+height+1e-7)return null;
  const source=segments(b);if(!source)return null;
  const family=originalFacadeFamily(profile),f=rows(height,base,Math.min(top,base+height),profile);
  // One original illustrative entry on the longest exterior face only;
  // no invented courtyard or actual door identity is claimed.
  const face=source.filter(s=>s.ring===0).reduce((a,s)=>magnitude(s.a,s.b)>magnitude(a.a,a.b)?s:a);
  const pitch=clamp(profile.bayPitchM,1.2,5.0),maxRecess=clamp(profile.recessM,.015,.45);
  const edges:OriginalFacadeEdge[]=[];let flatContactEdges=0,correctedLocalWindingEdges=0;
  for(const s of source){
    let a=s.a,c=s.b;const length=magnitude(a,c);
    let tx=(c[0]-a[0])/length,tz=(c[1]-a[1])/length,outward=s.outward;
    const columns=Math.max(1,Math.round(length/pitch)),width=length/columns;
    // A few exact mapped rings have local self-overlap; their signed area
    // alone can point at the wrong side of one original edge. Check the
    // physical even/odd filled polygon on both sides of the aperture strip.
    // The observed consistent reversal changes orientation only, not one
    // coordinate. Mixed/contact edges retain a plane rather than projecting
    // fictitious depth beyond the mapped fill.
    const margin=width*.05,epsilon=Math.min(1e-5,width*.001);
    const sides=[margin,length*.5,length-margin].map(u=>{
      const x=a[0]+tx*u,z=a[1]+tz*u;
      return Number(insidePolygon(b[5],x-outward[0]*epsilon,z-outward[1]*epsilon))-Number(insidePolygon(b[5],x+outward[0]*epsilon,z+outward[1]*epsilon));
    });
    const reversed=sides.every(v=>v===-1),ambiguous=!reversed&&!sides.every(v=>v===1);
    if(reversed){outward=[-outward[0],-outward[1]];correctedLocalWindingEdges++}
    // Normalize both winding conventions to a right-handed transform; no
    // mirrored frame or flipped glass normal on courtyards / rare rings.
    if(tx*outward[1]-tz*outward[0]<0){[a,c]=[c,a];tx=-tx;tz=-tz}
    // All recessed component vertices have x in [.055,.945] per bay;
    // conservatively check the longer central strip against EVERY other
    // perimeter segment, including holes. Negative local z stays inside
    // the source footprint even for acute corners and narrow courtyards.
    const m=width*.045;
    let clearance=Infinity;for(const q of source)if(q!==s)clearance=Math.min(clearance,inwardClearance(a,[tx,tz],outward,m,length,q));
    const depth=Math.min(maxRecess,clearance*.80),flat=ambiguous||!Number.isFinite(depth)||depth<1e-5;
    if(flat)flatContactEdges++;
    const entryColumn=s===face&&s.ring===0&&length>=2.3&&width>=1.15&&family!=="service"?Math.floor(columns/2):null;
    const variant=((Math.imul(profile.seed|0,0x9e3779b1)^Math.imul(s.edgeIndex+1,0x85ebca6b))&1) as 0|1;
    edges.push({ring:s.ring,edgeIndex:s.edgeIndex,start:a,tangent:[tx,tz],outward,length,columns,width,depth:flat?1:depth,flat,variant,entryColumn});
  }
  const plan:OriginalFacadePlan={id:b[3],mappedHeight:height,family,profile,mappedApproximate:!!b[4],edges,rows:f,flatContactEdges,correctedLocalWindingEdges,cost:{instances:0,triangles:0,instanceBytes:0}};
  const cost=countCost(plan);
  if(![cost.instances,cost.triangles,cost.instanceBytes].every(Number.isSafeInteger))return null;
  return {...plan,cost};
}
export function* iterOriginalFacadeInstances(plan:OriginalFacadePlan):IterableIterator<OriginalFacadeInstance>{
  for(const e of plan.edges)for(let row=0;row<plan.rows.count;row++){
    const r=originalFacadeRow(plan,row),[tx,tz]=e.tangent,[nx,nz]=e.outward;
    for(let col=0;col<e.columns;col++){
      const band=bandFor(e,r.band,plan.family,r.height,col),w=e.width,h=r.height,d=e.depth,x=e.start[0]+tx*w*col,z=e.start[1]+tz*w*col;
      yield {component:componentFor(plan,e,r,col),matrix:[tx*w,0,tz*w,0,0,h,0,0,nx*d,0,nz*d,0,x,r.base,z,1],dimensions:[w,h,d],metricOrigin:[col*w,r.base-plan.rows.base,0],edgeIndex:e.edgeIndex,ring:e.ring,row,column:col,band};
    }
  }
}

export function visitOriginalFacadeInstances(plan:OriginalFacadePlan,visit:(instance:OriginalFacadeInstance)=>void){for(const i of iterOriginalFacadeInstances(plan))visit(i)}
