import {GreaterEqualCompare,type DepthTexture,type DirectionalLight} from "three";
import type {Node} from "three/webgpu";
import {Fn,float,interleavedGradientNoise,reference,renderGroup,texture,vec2,vogelDiskSample} from "three/tsl";

const clamp=(n:number,a:number,b:number)=>Math.min(b,Math.max(a,n));
export const PENUMBRA={thresholds:[1.5,6,17] as const,weights:[2.1,5.9,13] as const,solarRadius:.00465,min:.76,max:7.2,filterTaps:12} as const;
export function penumbraPixels(gap:number,span:number,resolution:number,cloud=0){
  const texel=clamp(Math.abs(span),1,600)/clamp(resolution,1,8192);
  return clamp(PENUMBRA.min+clamp(gap,0,32)*PENUMBRA.solarRadius*(1+.9*clamp(cloud,0,1))/texel,PENUMBRA.min,PENUMBRA.max);
}

type Inputs={depthTexture:DepthTexture;shadowCoord:Node<"vec3">};
export function installSolarPenumbra(sun:DirectionalLight){
  const shadow=sun.shadow,camera=shadow.camera;
  const size=reference("mapSize","vec2",shadow).setGroup(renderGroup);
  const halfSpan=reference("right","float",camera).setGroup(renderGroup);
  const intensity=reference("intensity","float",shadow).setGroup(renderGroup);
  // Sample the same comparison texture at progressively shallower receiver
  // depths. This estimates blocker separation without reading raw depth from
  // a comparison sampler (not portable to WebGL2). Crisp contact transitions
  // into a broader solar disk with distance from a caster.
  const filter=({depthTexture,shadowCoord:q}:Inputs)=>Fn(()=>{
    const uv=q.xy,z=q.z,texel=vec2(1).div(size);
    const angle=interleavedGradientNoise(uv.mul(size).floor()).mul(6.2831853);
    const sample=(dx:Node<"vec2">,at:Node<"float">)=>texture(depthTexture,uv.add(dx)).compare(at).r;
    const gap=float(0).toVar(),depthRange=camera.far-camera.near;
    const direction=depthTexture.compareFunction===GreaterEqualCompare?1:-1;
    for(let j=0;j<PENUMBRA.thresholds.length;j++){
      const delta=PENUMBRA.thresholds[j]/depthRange,at=z.add(direction*delta);
      // Three distinct points per depth partition avoid a sharp penumbra
      // transition on the lit side of a silhouette or a thin railing.
      const blocked=float(0).toVar();
      for(let k=0;k<3;k++){
        const tap=vogelDiskSample(float(k),float(3),angle.add(j*1.4)).mul(texel).mul(1.8+j);
        blocked.addAssign(sample(tap,at).oneMinus());
      }
      gap.addAssign(blocked.mul(PENUMBRA.weights[j]/3));
    }
    const cloud=float(.93).sub(intensity).div(.45).clamp(0,1);
    const scale=size.x.div(halfSpan.mul(2).max(1));
    const radius=gap.mul(PENUMBRA.solarRadius).mul(cloud.mul(.90).add(1)).mul(scale).add(PENUMBRA.min).min(PENUMBRA.max).toVar();
    const lit=float(0).toVar();
    for(let k=0;k<PENUMBRA.filterTaps;k++){
      const tap=vogelDiskSample(float(k),float(PENUMBRA.filterTaps),angle).mul(texel).mul(radius);
      lit.addAssign(sample(tap,z));
    }
    return lit.div(PENUMBRA.filterTaps);
  })();
  // LightShadow.filterNode is part of the extended node renderer API; the
  // core declaration in @types/three does not include that WebGPU extension.
  (shadow as typeof shadow&{filterNode:typeof filter}).filterNode=filter;
}
