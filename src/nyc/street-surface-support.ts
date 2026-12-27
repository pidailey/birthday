import type {XZ} from "./spatial-geometry.ts";
type Point=[number,number,number];
type Ground=(x:number,z:number)=>number;
type Footprint=(poly:readonly XZ[])=>boolean;
export type CurbProfile={road:number;walk:number};
/** The two rendered triangles can have different interpolation slopes from
 * the coarse terrain. Read both surfaces and reject uncertain curb spans. */
export function supportedCurb(a:CurbProfile,b:CurbProfile,m:CurbProfile){
  for(const p of [a,b,m]) if(!Number.isFinite(p.road+p.walk)||p.walk-p.road<.018||p.walk-p.road>.22)return false;
  return Math.abs((a.road+b.road)/2-m.road)<.018&&Math.abs((a.walk+b.walk)/2-m.walk)<.018;
}
/** A decal sits on rendered pavement, not above or behind a slope break. */
export function supportedStamp(poly:readonly XZ[],ground:Ground,offset:number,fit:Footprint){
  if(!fit(poly))return null;
  const points=poly.map(({x,z}):Point=>[x,ground(x,z)+offset,z]);
  if(points.some(v=>!Number.isFinite(v[1])))return null;
  for(let i=1;i<points.length-1;i++){
    const [a,b,c]=[points[0],points[i],points[i+1]];
    for(const [u,v,w] of [[.5,.5,0],[.5,0,.5],[0,.5,.5],[1/3,1/3,1/3]]){
      const x=a[0]*u+b[0]*v+c[0]*w,z=a[2]*u+b[2]*v+c[2]*w,y=a[1]*u+b[1]*v+c[1]*w,h=ground(x,z);
      if(!Number.isFinite(h)||Math.abs(y-offset-h)>.004)return null;
    }
  }
  return points;
}
