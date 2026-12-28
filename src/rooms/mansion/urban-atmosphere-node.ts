import type {Fog,Scene} from "three";
import {Fn,If,cameraPosition,fog,positionWorld,rangeFogFactor,renderGroup,smoothstep,uniform} from "three/tsl";
import {URBAN_LAYER as P} from "./urban-atmosphere-model.ts";

// One scene-level node for the existing Three linear Fog, extended by a
// closed-form exponential height integral. The WebGPU renderer's TSL graph
// also renders through its WebGL2 backend. No new geometry, RTT or pass.
export function urbanFogNode(scene:Scene,linear:Fog){
  if(scene.fogNode)throw Error("Existing scene fog node must be preserved");
  const near=uniform(linear.near).setGroup(renderGroup),far=uniform(linear.far).setGroup(renderGroup);
  const color=uniform(linear.color).setGroup(renderGroup),density=uniform(0).setGroup(renderGroup),ground=uniform(0).setGroup(renderGroup);
  const factor=Fn(()=>{
    // Use Three's own view-depth linear range function, including its
    // builder getViewZ override, for exact indoor and fallback parity.
    const base=rangeFogFactor(near,far).toVar(),combined=base.toVar();
    If(density.greaterThan(.000001),()=>{
      const ray=positionWorld.sub(cameraPosition).toVar(),length=ray.length().toVar();
      If(length.greaterThan(P.start),()=>{
        const end=length.min(P.maxDistance).toVar(),risePerMetre=ray.y.div(length.max(P.start)).toVar();
        const eye=cameraPosition.y.sub(ground).toVar();
        // Clip the actual world-space heights too: on an ascending ray the
        // protected close range can contain most of the dense street air.
        const first=eye.add(risePerMetre.mul(P.start)).toVar(),last=eye.add(risePerMetre.mul(end)).toVar();
        const lo=first.min(last).toVar(),hi=first.max(last).toVar(),span=hi.sub(lo).toVar();
        const dl=lo.max(0).div(-P.height).exp().toVar(),dh=hi.max(0).div(-P.height).exp().toVar();
        const mean=dl.toVar();
        If(span.greaterThan(.001),()=>{
          const integrated=hi.min(0).sub(lo.min(0)).add(dl.sub(dh).mul(P.height));
          mean.assign(integrated.div(span.max(.001)).clamp(0,1));
        });
        const tau=end.sub(P.start).mul(density).mul(mean);
        const layer=tau.negate().exp().oneMinus().min(P.cap).mul(smoothstep(P.fadeStart,P.fadeEnd,end));
        combined.assign(base.add(base.oneMinus().mul(layer)));
      });
    });
    return combined;
  })();
  const node=fog(color,factor);
  scene.fogNode=node;
  return {
    draw(amount:number,height:number){
      near.value=linear.near;far.value=linear.far;
      density.value=amount;ground.value=height;
    },
    dispose(){if(scene.fogNode===node)scene.fogNode=null},
  };
}
