import type {MeshStandardMaterial,Texture} from "three";
import {coarseOpenings,ATLAS_LOGICAL,type SkinKind} from "./coarse.ts";

export type CoarseOpening=ReturnType<typeof coarseOpenings>[number];
export const PBR_MASONRY_RESOLUTION=512,PBR_GLASS_RESOLUTION=256;
const clamp=(x:number,lo=0,hi=1)=>Math.min(hi,Math.max(lo,x));
const smooth=(a:number,b:number,x:number)=>{const t=clamp((x-a)/(b-a));return t*t*(3-2*t)};
const byte=(x:number)=>Math.round(clamp(x)*255);
// Identical dressing is drawn in albedo and the optical mask, and encoded
// in the local roughness data. Occupancy remains illustrative, not telemetry.
export function coarseDressing(kind:SkinKind,o:CoarseOpening){
  const blind=o.shade>.57?.24+.62*o.seed:0;
  const curtain=!blind&&kind!=="glass"&&o.seed<.23?.19+.14*o.seed:0;
  return {blind,curtain};
}
function margin(o:CoarseOpening,x:number,y:number){return Math.min(x-o.x,o.x+o.w-x,y-o.y,o.y+o.h-y)}
function barDistance(o:CoarseOpening,kind:SkinKind,variant:number,x:number,y:number){
  return kind==="glass"||!variant?Math.abs(x-o.x-o.w*.5):Math.abs(y-o.y-o.h*.58);
}
function sill(o:CoarseOpening,kind:SkinKind,x:number,y:number){
  if(kind==="glass")return 0;
  const d=Math.min(x-o.x+1.8,o.x+o.w+1.8-x,y-o.y-o.h-.5,o.y+o.h+2.4-y);
  return .032*smooth(-.35,.55,d);
}
// A physically sized moulded surround, bevelled reveal, recessed plane and
// raised mullion/sill. In a distant wall this encodes the surface gradient
// without creating another geometry layer or falsely claiming surveyed depth.
function profile(o:CoarseOpening,kind:SkinKind,variant:number,x:number,y:number){
  const m=margin(o,x,y),b=barDistance(o,kind,variant,x,y);
  let h=0;
  if(m>-2.1)h=.030*smooth(-2.1,-.65,m);
  if(m>0)h=.030-.075*smooth(0,1.65,m);
  if(m>.8)h+=.053*(1-smooth(.32,1.1,b))*smooth(.8,1.8,m);
  return h+sill(o,kind,x,y);
}

/** Mutate only the authored aperture region of two matching RGBA8 atlases.
 * Physical source sample channels elsewhere are untouched. Canvas rows run
 * down while UV v runs up: the GL normal's y derivative uses this reversal.
 */
export function bakeFacadePbr(normal:Uint8ClampedArray,arm:Uint8ClampedArray,size:number,kind:SkinKind,variant:number){
  if(![PBR_MASONRY_RESOLUTION,PBR_GLASS_RESOLUTION].includes(size)||normal.length!==size*size*4||arm.length!==normal.length)throw Error("Invalid facade PBR atlas buffers");
  const logicalStep=ATLAS_LOGICAL/size,metreX=2.3/64,metreY=3.3/64;
  let changed=0,panePixels=0,bevelPixels=0,sourcePixels=size*size;
  for(const o of coarseOpenings(kind,variant)){
    const dress=coarseDressing(kind,o);
    const startX=Math.max(0,Math.floor((o.x-2.8)/logicalStep)),endX=Math.min(size,Math.ceil((o.x+o.w+2.8)/logicalStep));
    const startY=Math.max(0,Math.floor((o.y-2.8)/logicalStep)),endY=Math.min(size,Math.ceil((o.y+o.h+3.1)/logicalStep));
    for(let py=startY;py<endY;py++)for(let px=startX;px<endX;px++){
      const x=(px+.5)*logicalStep,y=(py+.5)*logicalStep,m=margin(o,x,y),s=sill(o,kind,x,y);
      if(m< -2.3&&s<=0)continue;
      const at=(py*size+px)*4,bar=barDistance(o,kind,variant,x,y);
      // Convert finite differences to metres and encode tangent-space GL normals.
      // The surrounding photo normal is retained outside the authored relief.
      const gx=(profile(o,kind,variant,x+logicalStep,y)-profile(o,kind,variant,x-logicalStep,y))/(2*logicalStep*metreX);
      const gy=(profile(o,kind,variant,x,y+logicalStep)-profile(o,kind,variant,x,y-logicalStep))/(2*logicalStep*metreY);
      const length=Math.hypot(gx,gy,1);
      normal[at]=byte((-gx/length+1)/2);normal[at+1]=byte((gy/length+1)/2);normal[at+2]=byte((1/length+1)/2);normal[at+3]=255;
      if(Math.abs(gx)+Math.abs(gy)>.12)bevelPixels++;
      const pane=m>1.05&&bar>.72&&s===0;
      if(pane){
        const vx=(x-o.x)/o.w,vy=(y-o.y)/o.h,shade=(dress.blind>0&&vy<dress.blind)||(dress.curtain>0&&Math.min(vx,1-vx)<dress.curtain);
        // Local reveal occlusion only. AO remains soft and does not blacken
        // the transparent-looking carrier; direct sky reflection is dynamic.
        arm[at]=byte(.86+.14*smooth(1.05,4.5,m));
        arm[at+1]=byte(shade?.54+.09*o.seed:.10+.14*o.seed);panePixels++;
      }else{
        arm[at]=byte(.83+.13*smooth(-1.7,.85,m));arm[at+1]=byte(kind==="glass"?.41+.13*o.seed:.58+.16*o.seed);
      }
      // Painted architectural frame and dielectric glass are not bulk metal.
      arm[at+2]=0;arm[at+3]=255;changed++;sourcePixels--;
    }
  }
  return {changed,panePixels,bevelPixels,sourcePixels};
}

type PackedSurface=Pick<MeshStandardMaterial,"normalMap"|"roughnessMap"|"aoMap"|"aoMapIntensity"|"normalScale"|"roughness"|"bumpMap"|"needsUpdate">;
// One packed texture owns both the roughness and AO channels; do not add a
// second independently resident sampler image for occlusion.
export function installPackedMasonry(mat:PackedSurface,normal:Texture,arm:Texture,normalStrength:number,ao=.48){
  mat.normalMap=normal;mat.roughnessMap=mat.aoMap=arm;mat.aoMapIntensity=ao;
  mat.bumpMap=null;mat.normalScale.setScalar(normalStrength);mat.roughness=1;mat.needsUpdate=true;
}
