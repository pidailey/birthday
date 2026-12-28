import type {TextureNode,Node} from "three/webgpu";
import {Fn,If,float,vec2,vec4,mix,smoothstep,uv,screenSize,uniform,renderGroup,perspectiveDepthToViewZ} from "three/tsl";
import {PHOTO_DOF,photoBlurScalePerPixel,type PhotoDepthOfField} from "./photo-depth-of-field.ts";

// Stable symmetric disk: no temporal dither, no extra framebuffer or depth
// allocation. Reuse the already-resident post-effects color/depth pass.
// Conservative depth-aware gather keeps a focused silhouette crisp. This
// is a bounded raster lens approximation, not multi-layer refracted bokeh.
const TAPS=[
  [.43,0],[-.43,0],[0,.43],[0,-.43],
  [.89,0],[-.89,0],[0,.89],[0,-.89],
  [.63,.63],[-.63,.63],[.63,-.63],[-.63,-.63]
] as const;
export function createPhotoDepthNode(color:TextureNode,depth:TextureNode,near:number,far:number){
  const focusM=uniform(3.5).setGroup(renderGroup),scale=uniform(0).setGroup(renderGroup);
  const distance=(at:Node<"vec2">)=>perspectiveDepthToViewZ(depth.sample(at).r,float(near),float(far)).negate().max(.02);
  const node=Fn(()=>{
    const at=uv(),z=distance(at).toVar(),source=color.sample(at).toVar();
    const radius=scale.mul(screenSize.y).mul(z.sub(focusM).abs()).div(z).clamp(0,PHOTO_DOF.maxRadiusPx).toVar();
    const result=source.toVar();
    If(radius.greaterThan(PHOTO_DOF.subpixel),()=>{
      const total=source.mul(1.5).toVar(),weight=float(1.5).toVar();
      const pixel=radius.div(screenSize).toVar();
      for(const [x,y] of TAPS){
        const q=at.add(vec2(x,y).mul(pixel)).clamp(vec2(.001),vec2(.999)).toVar();
        const vz=distance(q).toVar();
        const relative=vz.sub(z).abs().div(z.max(.35));
        const sameSide=vz.sub(focusM).mul(z.sub(focusM)).greaterThanEqual(0);
        const overlap=smoothstep(PHOTO_DOF.depthOverlapFull,PHOTO_DOF.depthOverlapNone,relative).oneMinus();
        const accepted=sameSide.select(overlap,float(0));
        total.addAssign(color.sample(q).mul(accepted));weight.addAssign(accepted);
      }
      const blur=total.div(weight.max(1));
      result.assign(vec4(mix(source.rgb,blur.rgb,smoothstep(PHOTO_DOF.subpixel,PHOTO_DOF.fullBlend,radius)),source.a));
    });
    return result;
  })();
  return {node,update(p:PhotoDepthOfField,aspect:number){
    focusM.value=p.focusM;scale.value=photoBlurScalePerPixel(p,aspect);
  }};
}
