import {insidePolygon,tileHeight,tileIsLand,tileOrigin,TILE,type Poly,type Tile} from "../model.ts";
import {estateToCity,MANSION_LOT,cityStart,CITY_SITE} from "../site.ts";
import {GATE_APPROACH} from "../approach.ts";
import {boxCorners,pointSegmentDistance,segmentHitsRect,toLocal,toWorld,type Point,type VehicleBox} from "./collision.ts";
import {recipe,spec,wheelAnchors,type Kind} from "./recipes.ts";
export type ParkingPose={id:string;kind:Kind;color:number;box:VehicleBox};
const PAD=.25,EDGE=2,JUNCTION=12;
const p=(r:number[],i:number):Point=>({x:r[i]/10,z:r[i+1]/10});
const valid=(poly:Poly)=>poly.length>0&&poly.every(r=>r.length>=6&&r.length%2===0&&r.every(Number.isFinite));
function ringTouches(b:VehicleBox,poly:Poly){return poly.some(r=>{for(let i=0,j=r.length-2;i<r.length;j=i,i+=2)if(segmentHitsRect(toLocal(b,p(r,j)),toLocal(b,p(r,i)),b.halfWidth,b.halfLength))return true;return false})}
const inside=(poly:Poly,q:Point)=>insidePolygon(poly,q.x,q.z);
const contains=(poly:Poly,b:VehicleBox)=>boxCorners(b).every(q=>inside(poly,q))&&!ringTouches(b,poly);
const overlap=(poly:Poly,b:VehicleBox)=>inside(poly,b)||boxCorners(b).some(q=>inside(poly,q))||ringTouches(b,poly);
export function protectedEstate(tile:Tile):Poly{
 const o=tileOrigin(tile.id);
 // Authored lot and entire known entrance approach, plus ≥25m clearance.
 const x1=MANSION_LOT.x1-25,x2=MANSION_LOT.x2+25,z1=MANSION_LOT.z1-25,z2=Math.max(MANSION_LOT.z2,GATE_APPROACH.levelEnd)+25;
 return [[[x1,z1],[x2,z1],[x2,z2],[x1,z2]].flatMap(([x,z])=>{const q=estateToCity(x,z);return [(q.x-o.x)*10,(q.z-o.z)*10]})]
}
export function parkingFits(tile:Tile,box:VehicleBox){
 if(![box.x,box.z,box.dx,box.dz,box.halfLength,box.halfWidth].every(Number.isFinite)||Math.abs(Math.hypot(box.dx,box.dz)-1)>1e-9||box.halfWidth<=0||box.halfLength<=0)return false;
 const b={...box,halfWidth:box.halfWidth+PAD,halfLength:box.halfLength+PAD};
 if(boxCorners(b).some(q=>q.x<=EDGE||q.z<=EDGE||q.x>=TILE-EDGE||q.z>=TILE-EDGE))return false;
 if(!tile.roads.some(poly=>valid(poly)&&contains(poly,b)))return false;
 if([...tile.walk,...tile.path,...tile.parks,...tile.b.map(q=>q[5]),protectedEstate(tile)].some(poly=>!valid(poly)||overlap(poly,b)))return false;
 // Bridge classes lack surveyed deck height: exclude all bridge corridors.
 for(const [,w,,,r] of tile.bridges){
  if(!Number.isFinite(w)||w<=0||r.length<4||r.length%2||!r.every(Number.isFinite))return false;
  for(let i=2;i<r.length;i+=2)if(pointSegmentDistance(b,p(r,i-2),p(r,i))<=Math.hypot(b.halfWidth,b.halfLength)+w/20+2)return false;
 }
 for(const t of tile.trees){const q=toLocal(b,p(t,0));if(Math.hypot(Math.max(0,Math.abs(q.x)-b.halfWidth),Math.max(0,Math.abs(q.z)-b.halfLength))<=Math.max(.25,t[2]*.0127)+.35)return false}
 const nx=Math.ceil(b.halfWidth*4),nz=Math.ceil(b.halfLength*4),sx=2*b.halfWidth/nx,sz=2*b.halfLength/nz,ys:number[][]=[],h=tileHeight(tile,b.x,b.z);
 for(let j=0;j<=nz;j++){const row:number[]=[];for(let i=0;i<=nx;i++){const q=toWorld(b,{x:-b.halfWidth+i*sx,z:-b.halfLength+j*sz}),y=tileHeight(tile,q.x,q.z);
  if(!tileIsLand(tile,q.x,q.z)||!Number.isFinite(y)||Math.abs(y-h)>.12||i&&Math.abs(y-row[i-1])>.06*sx+1e-8||j&&Math.abs(y-ys[j-1][i])>.06*sz+1e-8)return false;row.push(y);
 }ys.push(row)}return true;
}
type Segment={a:Point;b:Point;width:number;key:string;kind:number};
const hash=(s:string)=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0};
export function selectParking(tile:Tile,accept:(pose:ParkingPose)=>boolean|"placed"=()=>true,spread?:readonly Point[],arrival?:Point):ParkingPose|null{
 const unique=new Map<string,Segment>();
 for(const [,kind,width,r] of tile.centers){
  if(!Number.isFinite(width)||width<=0||width>300||r.length<4||r.length%2||!r.every(Number.isFinite))continue;
  for(let i=2;i<r.length;i+=2){let a=p(r,i-2),b=p(r,i);if(a.x>b.x||a.x===b.x&&a.z>b.z)[a,b]=[b,a];
   if(a.x===b.x&&a.z===b.z||Math.hypot(b.x-a.x,b.z-a.z)>1000)continue;
   const key=[a.x,a.z,b.x,b.z,width,kind].join(":");unique.set(key,{a,b,width:width/10,key,kind});
  }
 }
 const all=[...unique.values()],candidates:{s:Segment;at:number;side:number;id:string;rank:number}[]=[];
 for(const s of all){const len=Math.hypot(s.b.x-s.a.x,s.b.z-s.a.z);
  if(s.kind!==1||s.width<6||len<2*JUNCTION+7)continue;
  for(let at=JUNCTION+4;at<=len-JUNCTION-4;at+=8)for(const side of [-1,1]){
   const id=tile.id+":"+s.key+":"+at+":"+side;candidates.push({s,at,side,id,rank:hash(id)})
  }
 }
 // Keep the entrance sightlines fixed. Other rich tiles sample the
 // arrival block once, in 8 m increments, before sector interleaving.
 const o=tileOrigin(tile.id),gate={x:cityStart.x-o.x,z:cityStart.z-o.z},nearGate=gate.x>=0&&gate.z>=0&&gate.x<TILE&&gate.z<TILE;
 const anchor=nearGate?gate:arrival?{x:8*Math.round((arrival.x-o.x)/8),z:8*Math.round((arrival.z-o.z)/8)}:{x:TILE/2,z:TILE/2};
 const point=(c:typeof candidates[number])=>{const len=Math.hypot(c.s.b.x-c.s.a.x,c.s.b.z-c.s.a.z),t=c.at/len;return{x:c.s.a.x+(c.s.b.x-c.s.a.x)*t,z:c.s.a.z+(c.s.b.z-c.s.a.z)*t}};
 const dist=(c:typeof candidates[number])=>{const p=point(c);return Math.hypot(p.x-anchor.x,p.z-anchor.z)};
 candidates.sort((a,b)=>(nearGate||arrival?dist(a)-dist(b):0)||a.rank-b.rank||(a.id<b.id?-1:a.id>b.id?1:0));
 const ordered=candidates.slice(0,160);
 let sectors:typeof ordered[]=[ordered];
 if(spread){
  // Preserve the exact bounded candidate set and all subsequent geometry
  // gates. Interleave geographic sectors around a fixed anchor before
  // testing them so the first valid bays don't all fill one block face.
  // The chosen coordinates never depend on camera motion or the view yaw.
  const sector=(p:Point)=>Math.floor(((Math.atan2(p.z-anchor.z,p.x-anchor.x)+CITY_SITE.theta+Math.PI/12+2*Math.PI)%(2*Math.PI))/(Math.PI/6));
  const prior=new Map<number,number>();
  for(const p of spread){const k=sector(p);prior.set(k,(prior.get(k)??0)+1)}
  const bins=new Map<number,typeof ordered>();
  for(const c of ordered){const k=sector(point(c)),b=bins.get(k)??[];b.push(c);bins.set(k,b)}
  // At the estate, the closest recorded street provides fixed geographic
  // sightline axes in both directions. Prefer those sectors over a nearby
  // perpendicular block hidden from the entrance; no camera-dependent cars.
  const facing=nearGate?all.filter(s=>s.kind===1).sort((a,b)=>pointSegmentDistance(anchor,a.a,a.b)-pointSegmentDistance(anchor,b.a,b.b)||a.key.localeCompare(b.key))[0]:undefined;
  const axis=facing?sector({x:anchor.x+facing.b.x-facing.a.x,z:anchor.z+facing.b.z-facing.a.z}):undefined;
  const axial=(k:number)=>axis===undefined?0:Math.min((k-axis+12)%6,(axis-k+12)%6);
  sectors=[...bins].sort((a,b)=>(prior.get(a[0])??0)-(prior.get(b[0])??0)||axial(a[0])-axial(b[0])).map(([,b])=>b);
 }
 const fit=(c:typeof candidates[number]):ParkingPose|null=>{const {s,at,side,id}=c,len=Math.hypot(s.b.x-s.a.x,s.b.z-s.a.z),dx=(s.b.x-s.a.x)/len,dz=(s.b.z-s.a.z)/len;
  const r=recipe(c.rank),d=spec(r.kind),halfWidth=d.width/2+.14,halfLength=d.length/2+.14,offset=s.width/2-halfWidth-PAD-.10;
  if(offset<1.2)return null;
  const box={x:s.a.x+dx*at+side*dz*offset,z:s.a.z+dz*at-side*dx*offset,dx:side*dx,dz:side*dz,halfWidth,halfLength};
  if(all.some(o=>o.key!==s.key&&pointSegmentDistance(box,o.a,o.b)<JUNCTION+Math.hypot(box.halfLength,box.halfWidth)+o.width/2))return null;
  const pose={id,...r,box};
  return parkingFits(tile,box)?pose:null;
 };
 // Exhaust failed candidates within each sector up to one successful bay,
 // then yield to the next. A rejected attempt never consumes a sector's
 // allocation. No candidate is tested more than once.
 while(sectors.some(b=>b.length))for(const b of sectors){
  while(b.length){const pose=fit(b.shift()!);if(!pose)continue;
   const result=accept(pose);if(result===true)return pose;
   if(result==="placed")break;
  }
 }
 return null;
}
/** Road heights from actual rendered triangles, not grid + guessed offset. */
export function wheelPlane(pose:ParkingPose,road:(x:number,z:number)=>number|null){
 const anchors=wheelAnchors(spec(pose.kind)),ys=anchors.map(q=>{const v=toWorld(pose.box,q);return road(v.x,v.z)});
 if(ys.some(y=>y===null||!Number.isFinite(y)))return null;
 const [a,b,c,d]=ys as number[],x=anchors[2].x-anchors[0].x,z=anchors[1].z-anchors[0].z;
 const sx=((c+d)-(a+b))/(2*x),sz=((b+d)-(a+c))/(2*z),y=(a+b+c+d)/4;
 const residual=Math.max(...anchors.map((q,i)=>Math.abs((ys[i] as number)-(y+q.x*sx+q.z*sz))));
 return Math.hypot(sx,sz)<=.06&&residual<=.018?{y,sx,sz,residual}:null;
}
