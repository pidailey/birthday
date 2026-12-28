import {DataTexture,Matrix4,NearestFilter,Texture,Vector4} from "three";
import type {MeshStandardNodeMaterial,Node} from "three/webgpu";
import {Fn,If,float,mix,normalView,normalViewGeometry,normalWorldGeometry,output,positionViewDirection,positionWorld,smoothstep,texture,uniform,vec2,vec4} from "three/tsl";
import type {PlanarKind} from "./planar-policy.ts";

// The placeholder always has valid complete RGBA pixels, including before the
// first capture, during the mirror pass, and after device loss/recovery.
const empty=new DataTexture(new Uint8Array([0,0,0,255]),1,1);
empty.minFilter=empty.magFilter=NearestFilter;empty.needsUpdate=true;
const tap=texture(empty as Texture),projection=uniform(new Matrix4()),surface=uniform(new Vector4(0,1,0,0)),active=uniform(0);
export function clearPlanarSurface(){active.value=0;tap.value=empty}
export function bindPlanarSurface(map:Texture,viewProjection:Matrix4,equation:Vector4){
 projection.value.copy(viewProjection);surface.value.copy(equation);tap.value=map;active.value=1;
}
const gates=new WeakMap<MeshStandardNodeMaterial,()=>boolean>();
export function installPlanarSurface(m:MeshStandardNodeMaterial,kind:PlanarKind,mask:Node<"float">=float(1),ready?:()=>boolean){
 if(m.userData.planarReceiver)return;
 m.userData.planarReceiver=kind;
 if(ready)gates.set(m,ready);
 const previous=m.outputNode??output,base=previous as Node<"vec4">;
 m.outputNode=Fn(()=>{
   const result=base.toVar();
   If(active.greaterThan(.5),()=>{
     const clip=projection.mul(vec4(positionWorld,1)),eq=surface.xyz.dot(positionWorld).add(surface.w).abs();
     const angle=normalWorldGeometry.dot(surface.xyz).abs();
     const cp=clip.xy.div(clip.w.max(.001)),uv=vec2(cp.x.mul(.5).add(.5),cp.y.mul(-.5).add(.5));
     const tolerance=kind==="puddle"?.16:kind==="river"?.12:.058;
     If(clip.w.greaterThan(.05).and(eq.lessThan(tolerance)).and(angle.greaterThan(.96)).and(mask.greaterThan(.004)),()=>{
       // Water normals perturb the projective lookup, not the physical plane.
       // Weaker far-plane slopes and a smooth border retain the room/sky IBL
       // wherever the reflection camera has no trustworthy sample.
       const slope=normalView.sub(normalViewGeometry);
       const bend=kind==="river"?.028:kind==="water"?.019:kind==="puddle"?.012:.0011;
       const st=uv.add(slope.xy.mul(vec2(bend,-bend)));
       const edge=st.x.min(st.y).min(st.x.oneMinus()).min(st.y.oneMinus());
       const confidence=smoothstep(.012,.068,edge).mul(smoothstep(tolerance*.35,tolerance,eq).oneMinus()).mul(smoothstep(.96,.988,angle)).mul(mask);
       const f0=kind==="glass"?.042:.0204;
       const fresnel=normalView.dot(positionViewDirection).abs().clamp(0,1).oneMinus().pow(5).mul(1-f0).add(f0);
       const radiance=tap.sample(st.clamp(.001,.999)).level(float(0)).rgb;
       // Transparent architectural glass already encodes slab attenuation in
       // its alpha; keep that alpha and blend reflected radiance, not haze.
       if(kind==="glass"&&m.transparent){
         result.assign(vec4(mix(base.rgb,radiance.mul(fresnel.mul(2).div(fresnel.add(1))),confidence.mul(.77)),base.a));
       }else{
         result.assign(vec4(mix(base.rgb,radiance,confidence.mul(fresnel).mul(kind==="puddle"?.86:.92)),base.a));
       }
     });
   });
   return result;
 })();
}
export function planarKind(m:MeshStandardNodeMaterial):PlanarKind|undefined{
 return (!m.visible||gates.get(m)?.()===false)?undefined:m.userData.planarReceiver;
}
