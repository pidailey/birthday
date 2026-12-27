// The original model.ts is an immutable historical offline infrastructure
// input. Keep its source pin intact and reuse its exact geometric primitives
// for this additive runtime query. Do not invent roads or change topology.
import {distanceToSegment,tileOrigin,type Tile} from "./model.ts";

export type StreetSegmentProjection={name:string;distance:number;x:number;z:number;kind:number;dx:number;dz:number;before:number;after:number};
export function nearestStreetSegment(tiles:Iterable<Tile>,x:number,z:number):StreetSegmentProjection|null{
  let best:StreetSegmentProjection|null=null;
  for(const t of tiles){
    const o=tileOrigin(t.id);
    for(const [name,kind,,r] of t.centers){
      if(!name)continue;
      for(let i=2;i<r.length;i+=2){
        const ax=o.x+r[i-2]/10,az=o.z+r[i-1]/10,bx=o.x+r[i]/10,bz=o.z+r[i+1]/10;
        const a=distanceToSegment(x,z,ax,az,bx,bz);
        if(!best||a.distance<best.distance){
          const length=Math.hypot(bx-ax,bz-az);
          best={name,kind,distance:a.distance,x:a.x,z:a.z,dx:length?(bx-ax)/length:0,dz:length?(bz-az)/length:0,
            before:length*a.t,after:length*(1-a.t)};
        }
      }
    }
  }
  return best;
}
