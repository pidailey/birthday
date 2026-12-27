import * as THREE from "three";
import type {FacadeFamily} from "./facade-architecture/plan.ts";

// Original illustrative masonry only. The qualified administrative records
// support an architectural profile, not surveyed material identification.
export const NEAR_PBR={
  closeAshlar:{asset:"sandstone_blocks_04",metres:3,normalStrength:.52},
  closeConcrete:{asset:"concrete_wall_008",metres:2.7100000381469727,normalStrength:.62},
} as const;
export type NearPbrKey=keyof typeof NEAR_PBR;
export function illustrativePbrWall(family:FacadeFamily,base:"closeStone"|string,qualified:boolean):NearPbrKey|undefined{
  if(!qualified||base!=="closeStone")return;
  return family==="prewar-stone"?"closeAshlar":family==="postwar-masonry"?"closeConcrete":undefined;
}
export function isNearPbrKey(k:string):k is NearPbrKey{return k==="closeAshlar"||k==="closeConcrete"}
export function nearPbrMaterial(fallback:THREE.MeshStandardMaterial){
  // Borrow the existing procedural texture/bump until all three maps load.
  // The world owns those shared textures; never dispose them during replacement.
  const m=fallback.clone();m.userData={...fallback.userData};return m;
}
type ImageLoader=(file:string)=>Promise<HTMLImageElement>;
const requests=new WeakMap<THREE.MeshStandardMaterial,Promise<boolean>>();
function localImage(file:string):Promise<HTMLImageElement>{
  return new Promise((resolve,reject)=>{
    const image=new Image();
    const finish=(ok:boolean)=>{
      clearTimeout(timer);image.onload=image.onerror=null;
      if(ok)resolve(image);else reject(Error("Near PBR texture unavailable"));
    };
    const timer=setTimeout(()=>finish(false),12000);
    image.onload=()=>finish(true);image.onerror=()=>finish(false);
    image.src=import.meta.env.BASE_URL+"nyc-data/textures/"+file;
  });
}
function texture(image:HTMLImageElement,color:boolean){
  const t=new THREE.Texture(image);
  t.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;
  t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;t.needsUpdate=true;return t;
}
// Called only for a nonempty qualified near-wall batch. One request set per
// family/world, no retry storm. No remote origins, names or path input.
export function prepareNearPbr(mat:THREE.MeshStandardMaterial,key:NearPbrKey,load:ImageLoader=localImage):Promise<boolean>{
  if(mat.userData.cityDisposed||load===localImage&&typeof Image==="undefined")return Promise.resolve(false);
  const prior=requests.get(mat);if(prior)return prior;
  const {asset,normalStrength}=NEAR_PBR[key];
  const pending=Promise.resolve().then(async()=>{
    if(mat.userData.cityDisposed)return false;
    const pictures=await Promise.all([load(asset+"_diff_512.jpg"),load(asset+"_nor_gl_512.png"),load(asset+"_rough_512.png")]);
    if(mat.userData.cityDisposed||pictures.some(i=>i.naturalWidth!==512||i.naturalHeight!==512))return false;
    const owned:THREE.Texture[]=[];
    try{
      for(let i=0;i<pictures.length;i++)owned.push(texture(pictures[i],i===0));
      // All-or-nothing: never replace the shared fallback with a partial set.
      [mat.map,mat.normalMap,mat.roughnessMap]=owned;
      mat.bumpMap=null;mat.bumpScale=0;mat.normalScale.setScalar(normalStrength);
      mat.normalMapType=THREE.TangentSpaceNormalMap;mat.roughness=1;mat.metalness=0;
      mat.userData.cc0Source=asset;mat.needsUpdate=true;return true;
    }catch{for(const t of owned)t.dispose();return false}
  }).catch(()=>false);
  requests.set(mat,pending);return pending;
}
