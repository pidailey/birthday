import {activateBrickRelief} from "./brick-relief.ts";
import * as THREE from "three";
import type {CityMaterials} from "./materials.ts";
import {releaseReplacedSurface,streetFallbackOwnership,surfaceFallback} from "./texture-lifecycle.ts";

// Surface, repeat distance of the source in metres, and the UV period of
// the target geometry. ARM stores occlusion in R and roughness in G.
const surfaces={
  closeBark:["bark_platanus",1.5,1.5],
  closeFactory:["factory_brick",1.5,1.5],
  closeBuff:["brick_wall_10",1.9,1.9],
  closeStone:["granite_wall",1.9,1.35],
  closeTrim:["clay_plaster",2,1],
  roof:["gravel",2,5],
  driveway:["concrete_pavement_03",2.1,1.8],
  ground:["asphalt_02",3,5],
  park:["brown_mud_leaves_01",1.3,6],
  closePlaster:["painted_plaster_wall",2,2],
  closeWood:["oak_wood_planks",1.2,1.2],
  closeShutter:["painted_metal_shutter",2,2],
} as const;
type Finish=keyof typeof surfaces;
const loading=new WeakSet<THREE.MeshStandardMaterial|CityMaterials["driveway"]>();
export function finishMaterial(material:THREE.MeshStandardMaterial|CityMaterials["driveway"],key:Finish){
  if(!material||typeof Image==="undefined"||loading.has(material))return;
  loading.add(material);
  const [id,span,period]=surfaces[key];
  const load=(channel:string)=>new Promise<HTMLImageElement>((resolve,reject)=>{
    // The procedural material remains active while decoding. A wall-clock
    // deadline can fire ahead of already downloaded images after a GPU stall.
    const img=new Image();
    img.onload=()=>resolve(img);
    img.onerror=()=>reject(Error("Missing surface"));
    const folder=key==="closePlaster"||key==="closeWood"||key==="closeShutter"?"facade":"street";
    img.src=import.meta.env.BASE_URL+"nyc-data/textures/"+folder+"/"+id+"_"+channel+".webp";
  });
  void Promise.all(["diff","nor_gl","arm"].map(load)).then(images=>{
    if(material.userData.cityDisposed)return;
    if(images.some(i=>!i.naturalWidth||i.naturalWidth!==i.naturalHeight||i.naturalWidth!==images[0].naturalHeight))throw Error("Invalid surface");
    const [diff,normal,arm]=images.map((img,i)=>{
      const t=new THREE.Texture(img);
      t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.setScalar(period/span);t.anisotropy=4;
      t.colorSpace=i?THREE.NoColorSpace:THREE.SRGBColorSpace;t.needsUpdate=true;
      return t;
    });
    const prior=surfaceFallback(material);
    material.map=diff;material.normalMap=normal;material.bumpMap=null;
    material.roughnessMap=material.aoMap=arm;material.aoMapIntensity=.48;
    if(key==="closeShutter"){material.metalnessMap=arm;material.metalness=.75}
    material.normalScale.setScalar(key==="closeBark"?.8:.46);material.roughness=1;
    material.userData.cc0Source=id;material.needsUpdate=true;
    void activateBrickRelief(material);
    releaseReplacedSurface(material,prior,streetFallbackOwnership(key));
  }).catch(()=>{material.userData.surfaceFailed=true});
}

export function finishStreet(m:CityMaterials,mobile:boolean){
  finishMaterial(m.closeBark,"closeBark");
  finishMaterial(m.ground,"ground");
  if(mobile)return;
  for(const key of ["roof","driveway","park","closeTrim"] as const)finishMaterial(m[key],key);
}
