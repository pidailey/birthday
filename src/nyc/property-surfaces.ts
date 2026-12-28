import { CORE_BOUNDS } from "../rooms/mansion/core-bounds.ts";
import { GATE_APPROACH } from "./approach.ts";
import { MANSION_LOT } from "./site.ts";

export type SurfaceRect = {x1:number;x2:number;z1:number;z2:number};

// Rectangles are half-open at shared edges; no two horizontal faces cover
// the same area. Keep the original exterior levels and extents.
export function subtractSurface(rect:SurfaceRect,cut:SurfaceRect):SurfaceRect[]{
  const x1=Math.max(rect.x1,cut.x1),x2=Math.min(rect.x2,cut.x2);
  const z1=Math.max(rect.z1,cut.z1),z2=Math.min(rect.z2,cut.z2);
  if(x2<=x1||z2<=z1)return [rect];
  return [
    {x1:rect.x1,x2:x1,z1:rect.z1,z2:rect.z2},
    {x1:x2,x2:rect.x2,z1:rect.z1,z2:rect.z2},
    {x1,x2,z1:rect.z1,z2:z1},
    {x1,x2,z1:z2,z2:rect.z2},
  ].filter(r=>r.x2>r.x1&&r.z2>r.z1);
}
export const PARCEL_SURFACE={x1:MANSION_LOT.x1-.11,x2:MANSION_LOT.x2+.11,z1:MANSION_LOT.z1-.11,z2:MANSION_LOT.z2+.11};
export const FOUNDATION_SURFACE={x1:-5,x2:41,z1:-19.5,z2:34.5};
export function propertyPavingRects(){
  return subtractSurface(PARCEL_SURFACE,CORE_BOUNDS).flatMap(r=>subtractSurface(r,GATE_APPROACH));
}
export function propertyFoundationRects(){
  return subtractSurface(FOUNDATION_SURFACE,CORE_BOUNDS);
}
