import type {Fog,Scene} from "three";
import {Fn,If,cameraPosition,float,fog,positionWorld,rangeFogFactor,renderGroup,smoothstep,uniform} from "three/tsl";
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
      const distance=positionWorld.sub(cameraPosition).length().min(P.maxDistance).toVar();
      const lo=positionWorld.y.min(cameraPosition.y).sub(ground).toVar();
      const hi=positionWorld.y.max(cameraPosition.y).sub(ground).toVar();
      const span=hi.sub(lo).toVar();
      const dl=lo.max(0).div(-P.height).exp().toVar(),dh=hi.max(0).div(-P.height).exp().toVar();
      const mean=dl.toVar();
      If(span.greaterThan(.001),()=>{
        const integrated=hi.min(0).sub(lo.min(0)).add(dl.sub(dh).mul(P.height));
        mean.assign(integrated.div(span.max(.001)).clamp(0,1));
      });
      const tau=distance.sub(P.start).max(0).mul(density).mul(mean);
      const layer=tau.negate().exp().oneMinus().min(P.cap).mul(smoothstep(P.fadeStart,P.fadeEnd,distance));
      combined.assign(float(1).sub(base.oneMinus().mul(layer.oneMinus())));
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
