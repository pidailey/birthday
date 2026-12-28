// Direct-light subsurface approximation for thin dielectrics, not a
// diffusion simulation. It adds no emission, unshadowed sun or new light.
import {scatterProfile} from "./scatter-profile.ts";
import type { Group, Material, Mesh, MeshStandardMaterial } from "three";
import {EnvironmentNode,MeshSSSNodeMaterial,type NodeBuilder} from "three/webgpu";
import {float,materialColor,vec3} from "three/tsl";

export class SpecularEnvironment extends EnvironmentNode {
  setup(builder:NodeBuilder){
    const context=builder.context as {iblIrradiance:unknown},saved=context.iblIrradiance;
    context.iblIrradiance=vec3(0).toVar();
    try{return super.setup(builder)}finally{context.iblIrradiance=saved}
  }
}
class ThinScatter extends MeshSSSNodeMaterial{
  setupEnvironment(builder:NodeBuilder){
    const node=super.setupEnvironment(builder);
    return node instanceof EnvironmentNode?new SpecularEnvironment(node.envNode):node;
  }
}
export function scatterMaterial(source:MeshStandardMaterial){
  const p=scatterProfile(source.userData.thinScatter);
  if(!p)return null;
  const m=new ThinScatter();
  m.copy(source as unknown as ThinScatter);
  m.thicknessColorNode=materialColor.rgb.mul(vec3(p.tint[0],p.tint[1],p.tint[2]));
  m.thicknessDistortionNode=float(p.distortion);
  m.thicknessPowerNode=float(p.power);m.thicknessAttenuationNode=float(p.gain);
  m.thicknessScaleNode=float(1);m.thicknessAmbientNode=float(0);
  return m;
}
// Original L1 loads after fixture installation. Convert marked fabrics and
// wax only; live bulb, film, private device and rug handles stay untouched.
export function installDeferredScatter(root:Group){
  const cache=new Map<Material,Material>();
  const convert=(src:Material)=>{
    if(!src.userData.thinScatter||!(src as MeshStandardMaterial).isMeshStandardMaterial)return src;
    let mat=cache.get(src);
    if(!mat){mat=scatterMaterial(src as MeshStandardMaterial)??src;cache.set(src,mat)}
    return mat;
  };
  root.traverse(o=>{const mesh=o as Mesh;if(mesh.isMesh)
    mesh.material=Array.isArray(mesh.material)?mesh.material.map(convert):convert(mesh.material);
  });
}
