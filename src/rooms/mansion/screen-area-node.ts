import type {Node} from "three/webgpu";
import {Fn,If,float,mix,positionWorld,reflectVector,roughness,smoothstep,vec3} from "three/tsl";
import {SCREEN_PATCHES} from "./screen-area-light.ts";

// Representative-point area specular with solid-angle weighting. This is
// lighting from the playing image, not mirrored video or a new reflection map.
export function screenAreaRadiance(bands:Node<"color">[],average:Node<"color">,active:Node<"float">,hall:Node<"float">){
 return Fn(()=>{
  const energy=vec3(0).toVar();
  If(hall.greaterThan(.0001).and(average.r.add(average.g).add(average.b).greaterThan(.00001)),()=>{
   const weight=float(0).toVar();
  for(const [index,patch] of SCREEN_PATCHES.entries()){
   const center=vec3(patch.p.x,patch.p.y,patch.p.z),n=vec3(...patch.normal),u=vec3(...patch.tangent);
   const offset=positionWorld.sub(center),face=offset.dot(n);
   const t=face.div(reflectVector.dot(n).negate().max(.015)).clamp(0,160);
   const hit=offset.add(reflectVector.mul(t));
   const nearest=center.add(u.mul(hit.dot(u).clamp(-patch.halfWidth,patch.halfWidth)))
     .add(vec3(0,hit.y.clamp(-patch.halfHeight,patch.halfHeight),0));
   const light=nearest.sub(positionWorld).toVar(),r=light.length().max(.03);
   const area=4*patch.halfWidth*patch.halfHeight,range=offset.length().max(.1);
   const omega=smoothstep(0,.22,face).mul(face.div(range).clamp(0,1)).mul(area).div(range.mul(range).add(area*.55));
   const lobe=reflectVector.dot(light.div(r)).clamp(0,1).pow(mix(74,6,roughness.clamp(0,1)));
   energy.addAssign(mix(average,bands[index],active).mul(lobe).mul(omega));
   weight.addAssign(omega);
  }
  // Bound overlapping lobes while retaining inverse-square far-field falloff.
   energy.divAssign(weight.max(1));
  });
  return energy;
 })();
}
