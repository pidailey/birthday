import type {Mesh} from "three";
import {estateToCity} from "./site.ts";
// Metric spans from the exact original Poly Haven CC0 asset pages.
// Original local textures are unchanged: only existing authored UVs use
// the source span; no claim that surveyed buildings have these finishes.
export const MATERIAL_SPAN_METRES={
  redBrick:1.4,
  brownBrick:1.0,
  concretePavement:1.8,
} as const;
export function concretePavementUV(x:number,z:number):[number,number]{
  // City coordinates are already projected metric coordinates. The same
  // global lattice crosses tile edges, and the authored gate apron can
  // use its city transform instead of resetting the pattern at its seam.
  return [x/MATERIAL_SPAN_METRES.concretePavement,z/MATERIAL_SPAN_METRES.concretePavement];
}

// The ramp retains its complete original geometry and transform. Only
// texture coordinates are changed; collision/shape code is independent.
export function applyConcreteApproachUV(ramp:Mesh){
  const {position,uv}=ramp.geometry.attributes;
  for(let i=0;i<position.count;i++){
    const p=estateToCity(18+position.getX(i)+ramp.position.x,5+position.getZ(i)+ramp.position.z);
    uv.setXY(i,...concretePavementUV(p.x,p.z));
  }
  uv.needsUpdate=true;
}
