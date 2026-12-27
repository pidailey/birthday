import {moveWithCollision} from "../model.ts";
// Horizontal projection of the existing pedestrian capsule.
export type Point={x:number;z:number};
export type VehicleBox={x:number;z:number;dx:number;dz:number;halfWidth:number;halfLength:number};
export const PLAYER_RADIUS=.32;
const EPS=1e-9;
export const toLocal=(b:VehicleBox,p:Point):Point=>({x:(p.x-b.x)*b.dz-(p.z-b.z)*b.dx,z:(p.x-b.x)*b.dx+(p.z-b.z)*b.dz});
export const toWorld=(b:VehicleBox,p:Point):Point=>({x:b.x+p.x*b.dz+p.z*b.dx,z:b.z-p.x*b.dx+p.z*b.dz});
export function boxCorners(b:VehicleBox){return [{x:-b.halfWidth,z:-b.halfLength},{x:b.halfWidth,z:-b.halfLength},{x:b.halfWidth,z:b.halfLength},{x:-b.halfWidth,z:b.halfLength}].map(p=>toWorld(b,p))}
export function pointSegmentDistance(p:Point,a:Point,b:Point){
 const dx=b.x-a.x,dz=b.z-a.z,q=dx*dx+dz*dz,t=q?Math.max(0,Math.min(1,((p.x-a.x)*dx+(p.z-a.z)*dz)/q)):0;
 return Math.hypot(p.x-a.x-t*dx,p.z-a.z-t*dz);
}
export function segmentHitsRect(a:Point,b:Point,w:number,l:number){
 let lo=0,hi=1;
 for(const [p,d,h] of [[a.x,b.x-a.x,w],[a.z,b.z-a.z,l]]){
  if(Math.abs(d)<EPS){if(Math.abs(p)>h+EPS)return false;continue}
  const v=(-h-p)/d,q=(h-p)/d;lo=Math.max(lo,Math.min(v,q)-EPS);hi=Math.min(hi,Math.max(v,q)+EPS);if(lo>hi)return false;
 }return true;
}
const outside=(p:Point,w:number,l:number)=>Math.hypot(Math.max(0,Math.abs(p.x)-w),Math.max(0,Math.abs(p.z)-l));
export function capsuleHitsBox(b:VehicleBox,p:Point,r=PLAYER_RADIUS){return outside(toLocal(b,p),b.halfWidth,b.halfLength)<=r+EPS}
/** Exact continuous segment against the rounded rectangle, including tangent.
 * If the segment misses the rectangle, the nearest pair must be at a segment
 * endpoint or box vertex. The caller only supplies admitted finite OBBs. */
export function sweepCapsule(b:VehicleBox,from:Point,to:Point,r=PLAYER_RADIUS){
 const a=toLocal(b,from),c=toLocal(b,to),w=b.halfWidth,l=b.halfLength;
 return segmentHitsRect(a,c,w,l)||outside(a,w,l)<=r+EPS||outside(c,w,l)<=r+EPS||
 [-w,w].some(x=>[-l,l].some(z=>pointSegmentDistance({x,z},a,c)<=r+EPS));
}

/** Preserve the pinned geospatial movement controller. Every successful
 * allowed() callback is immediately committed by that controller; tracking
 * only successful probes lets the vehicle sweep see the real preceding
 * position, including independent axis slides. No duplicated step logic. */
export function moveWithVehicleCollision(pos:Point,dx:number,dz:number,allowed:(x:number,z:number)=>boolean,sweep:(from:Point,to:Point)=>boolean){
 let previous=pos;
 return moveWithCollision(pos,dx,dz,(x,z)=>{
  const next={x,z};if(!allowed(x,z)||!sweep(previous,next))return false;
  previous=next;return true;
 });
}
