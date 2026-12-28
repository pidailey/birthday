import {Vector4} from "three";
import type {Node} from "three/webgpu";
import {Fn,If,float,vec3,smoothstep,uniform,renderGroup} from "three/tsl";
import {PRACTICAL_AIR as P,selectPracticalAir,type PracticalAirSource,type PracticalAirPoint} from "./practical-air-model.ts";

/** Fixed small native uniform packets. They own no texture, render target,
 * scene light or geometry; never retain a disposed or reassigned lamp object.
 * Zero-count branches preserve the existing solar/sky path across day and
 * protected rooms without compiling a separate day/night fog graph.
 */
export function createPracticalAirNode(){
  const active=uniform(0).setGroup(renderGroup);
  const slot=()=>({
    position:uniform(new Vector4(0,0,0,0)).setGroup(renderGroup),
    direction:uniform(new Vector4(0,-1,0,0)).setGroup(renderGroup),
    color:uniform(new Vector4(0,0,0,1)).setGroup(renderGroup),
    range:uniform(1).setGroup(renderGroup),
  });
  const slots=Array.from({length:P.slots},slot);
  const sample=Fn(([point,ray]:[Node<"vec3">,Node<"vec3">])=>{
    const result=vec3(0).toVar();
    If(active.greaterThan(0),()=>{
      for(const s of slots){
        If(s.position.w.greaterThan(0),()=>{
          const delta=point.sub(s.position.xyz).toVar(),d=delta.length().toVar();
          If(d.greaterThan(.000001).and(d.lessThan(s.range)),()=>{
            const incoming=delta.div(d.max(.000001)).toVar();
            // Same authored spot profile, penumbra, inverse-square and
            // finite distance cutoff as its live direct receiver.
            const cone=smoothstep(s.direction.w,s.color.w.max(s.direction.w.add(.000001)),incoming.dot(s.direction.xyz));
            const edge=d.div(s.range).pow(4).oneMinus().pow(2);
            const incident=s.position.w.mul(cone).mul(edge).div(d.mul(d).max(P.nearEmitterM**2)).min(P.maxSampleIrradiance);
            const c=incoming.dot(ray).negate().clamp(-1,1);
            const phase=float((1-P.phaseG**2)/(4*Math.PI))
              .div(float(1+P.phaseG**2).sub(c.mul(2*P.phaseG)).pow(1.5));
            result.addAssign(s.color.rgb.mul(incident.mul(phase).mul(P.albedo)));
          });
        });
      }
    });return result;
  });
  function update(sources:readonly PracticalAirSource[]|undefined,eye:PracticalAirPoint|undefined,exterior:boolean){
    const selected=selectPracticalAir(sources,eye,exterior);
    for(let i=0;i<slots.length;i++){
      const s=slots[i],p=selected[i];
      if(p){
        s.position.value.set(...p.position,p.intensity);s.direction.value.set(...p.direction,p.cosOuter);
        s.color.value.set(...p.color,p.cosInner);s.range.value=p.range;
      }else s.position.value.w=0;
    }
    active.value=selected.length;
  }
  return {sample,update,clear:()=>update(undefined,undefined,false),count:()=>active.value};
}
