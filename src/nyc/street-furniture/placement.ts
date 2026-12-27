import {buildingBounds,insidePolygon,TILE,type Poly,type Tile} from "../model.ts";
import {CITY_SITE,cityToEstate,MANSION_LOT} from "../site.ts";
import {GATE_APPROACH} from "../gate-transition.ts";
import {furnitureEnvelope,type FurnitureRecipe} from "./recipes.ts";
/** Conservative placement checks for illustrative furniture only. In this
 * adapter, local +X is along the curb and +Z faces the roadway. Ground
 * footprints and the overhead envelope are separately checked; no collider. */
export type Pose={x:number;z:number;dx:number;dz:number};
export type Rect={x1:number;x2:number;z1:number;z2:number};
type XZ={x:number;z:number};
type Indexed={poly:Poly;bounds:Rect};
const EPS=1e-7;
export const PEDESTRIAN_LANE=.70;
const index=(polys:readonly Poly[]):Indexed[]=>polys.map(poly=>({poly,bounds:buildingBounds(poly)}));
const bounds=(points:XZ[]):Rect=>({x1:Math.min(...points.map(p=>p.x)),x2:Math.max(...points.map(p=>p.x)),z1:Math.min(...points.map(p=>p.z)),z2:Math.max(...points.map(p=>p.z))});
export const worldPoint=(p:Pose,x:number,z:number):XZ=>({x:p.x+p.dx*x-p.dz*z,z:p.z+p.dz*x+p.dx*z});
const localPoint=(p:Pose,x:number,z:number):XZ=>({x:(x-p.x)*p.dx+(z-p.z)*p.dz,z:-(x-p.x)*p.dz+(z-p.z)*p.dx});
export function rectCorners(p:Pose,r:Rect):XZ[]{return [worldPoint(p,r.x1,r.z1),worldPoint(p,r.x2,r.z1),worldPoint(p,r.x2,r.z2),worldPoint(p,r.x1,r.z2)]}
const intersects=(a:Rect,b:Rect)=>a.x1<=b.x2+EPS&&a.x2>=b.x1-EPS&&a.z1<=b.z2+EPS&&a.z2>=b.z1-EPS;
/** Segment intersection with a closed axis-aligned rectangle, including
 * touching edges and full containment. Used after exact metric transforms. */
export function segmentTouchesRect(a:XZ,b:XZ,r:Rect){
 let lo=0,hi=1;
 for(const [start,delta,min,max] of [[a.x,b.x-a.x,r.x1,r.x2],[a.z,b.z-a.z,r.z1,r.z2]]){
  if(Math.abs(delta)<EPS){if(start<min-EPS||start>max+EPS)return false;continue}
  const q=(min-start)/delta,v=(max-start)/delta;
  lo=Math.max(lo,Math.min(q,v)-EPS);hi=Math.min(hi,Math.max(q,v)+EPS);
  if(lo>hi)return false;
 }return true;
}
function ringTouchesRect(p:Pose,r:Rect,poly:Poly){
 for(const ring of poly)for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2){
   if(segmentTouchesRect(localPoint(p,ring[j]/10,ring[j+1]/10),localPoint(p,ring[i]/10,ring[i+1]/10),r))return true;
 }return false;
}
function containedByOne(p:Pose,r:Rect,polys:readonly Indexed[]){
 const corners=rectCorners(p,r),box=bounds(corners);
 return polys.some(({poly,bounds:b})=>b.x1<=box.x1&&b.x2>=box.x2&&b.z1<=box.z1&&b.z2>=box.z2&&corners.every(q=>insidePolygon(poly,q.x,q.z))&&!ringTouchesRect(p,r,poly));
}
function touchesAny(p:Pose,r:Rect,polys:readonly Indexed[]){
 const corners=rectCorners(p,r),box=bounds(corners),center=worldPoint(p,(r.x1+r.x2)/2,(r.z1+r.z2)/2);
 return polys.some(({poly,bounds:b})=>intersects(box,b)&&(insidePolygon(poly,center.x,center.z)||corners.some(q=>insidePolygon(poly,q.x,q.z))||ringTouchesRect(p,r,poly)));
}
const expanded=(r:Rect,m:number):Rect=>({x1:r.x1-m,x2:r.x2+m,z1:r.z1-m,z2:r.z2+m});
const dot=(a:XZ,b:XZ)=>a.x*b.x+a.z*b.z;
/** Exact rectangle overlap via separating axes, not only corner tests. */
function boxesOverlap(a:XZ[],b:XZ[]){
 for(const poly of [a,b])for(let i=0;i<2;i++){
  const v={x:poly[(i+1)%4].x-poly[i].x,z:poly[(i+1)%4].z-poly[i].z},axis={x:-v.z,z:v.x};
  const A=a.map(p=>dot(p,axis)),B=b.map(p=>dot(p,axis));
  if(Math.max(...A)<Math.min(...B)-EPS||Math.max(...B)<Math.min(...A)-EPS)return false;
 }return true;
}
const fromRect=(r:Rect):XZ[]=>[{x:r.x1,z:r.z1},{x:r.x2,z:r.z1},{x:r.x2,z:r.z2},{x:r.x1,z:r.z2}];
const estateBox=fromRect(expanded(MANSION_LOT,.45));
const apronBox=fromRect(expanded({x1:GATE_APPROACH.x1,x2:GATE_APPROACH.x2,z1:GATE_APPROACH.z1,z2:GATE_APPROACH.levelEnd},.42));
export type FurniturePlacement={ground:Rect;envelope:Rect;lane:Rect};
export function recipePlacement(recipe:FurnitureRecipe):FurniturePlacement{
 const envelope=recipe.envelope,low=furnitureEnvelope(recipe.parts.filter(part=>part.shape==="box"?part.center[1]-part.size[1]/2<2.4:Math.min(part.from[1],part.to[1])-Math.max(part.bottom,part.top)<2.4));
 const ground:Rect={x1:Math.min(low.min[0],-recipe.footprint.x/2),x2:Math.max(low.max[0],recipe.footprint.x/2),z1:Math.min(low.min[2],-recipe.footprint.z/2),z2:Math.max(low.max[2],recipe.footprint.z/2)};
 return placementBounds(ground,{x1:envelope.min[0],x2:envelope.max[0],z1:envelope.min[2],z2:envelope.max[2]});
}
export function placementBounds(ground:Rect,envelope:Rect):FurniturePlacement{
 return {ground:expanded(ground,.035),envelope:expanded(envelope,.035),lane:{x1:ground.x1-.32,x2:ground.x2+.32,z1:ground.z1-.09-PEDESTRIAN_LANE,z2:ground.z1-.09}};
}
const cachedIndices=new WeakMap<Tile,ReturnType<typeof placementIndex>>();
function placementIndex(tile:Tile){return {sidewalks:index(tile.walk),roads:index(tile.roads),buildings:index(tile.b.map(b=>b[5]))}}
export function createFurniturePlacement(tile:Tile,origin:XZ,height:(x:number,z:number)=>number){
 let data=cachedIndices.get(tile);if(!data){data=placementIndex(tile);cachedIndices.set(tile,data)}
 const {sidewalks,roads,buildings}=data;
 const nearEstate=CITY_SITE.x>=origin.x-100&&CITY_SITE.x<=origin.x+TILE+100&&CITY_SITE.z>=origin.z-100&&CITY_SITE.z<=origin.z+TILE+100;
 function treeOverlap(p:Pose,r:Rect){
  const b=bounds(rectCorners(p,r));
  for(const tree of tile.trees){const x=tree[0]/10,z=tree[1]/10,radius=Math.max(.25,tree[2]*.0127)+.35;
   if(x<b.x1-radius||x>b.x2+radius||z<b.z1-radius||z>b.z2+radius)continue;
   const q=localPoint(p,x,z);
   const dx=Math.max(0,r.x1-q.x,q.x-r.x2),dz=Math.max(0,r.z1-q.z,q.z-r.z2);if(dx*dx+dz*dz<=radius*radius)return true;
  }return false;
 }
 function forbidden(p:Pose,r:Rect){
  const corners=rectCorners(p,r);if(corners.some(q=>q.x<.22||q.x>TILE-.22||q.z<.22||q.z>TILE-.22))return true;
  if(nearEstate){const estate=corners.map(q=>cityToEstate(origin.x+q.x,origin.z+q.z));
   if(boxesOverlap(estate,estateBox)||boxesOverlap(estate,apronBox))return true}
  return touchesAny(p,r,buildings)||treeOverlap(p,r);
 }
 return (p:Pose,f:FurniturePlacement)=>{
  if(![p.x,p.z,p.dx,p.dz].every(Number.isFinite)||Math.abs(Math.hypot(p.dx,p.dz)-1)>EPS)return false;
  for(const r of [f.ground,f.envelope,f.lane])if(!Object.values(r).every(Number.isFinite)||r.x1>r.x2||r.z1>r.z2)return false;
  // Ground footprint and clear pedestrian strip must each fit one mapped
  // sidewalk. Reject road overlap, including at derived strip joins.
  for(const r of [f.ground,f.lane])if(!containedByOne(p,r,sidewalks)||touchesAny(p,r,roads))return false;
  for(const r of [f.ground,f.envelope,f.lane])if(forbidden(p,r))return false;
  const ys=rectCorners(p,f.ground).map(q=>height(q.x,q.z));if(!ys.every(Number.isFinite)||Math.max(...ys)-Math.min(...ys)>.085)return false;
  return true;
 };
}
