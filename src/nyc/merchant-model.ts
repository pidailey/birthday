import {LandmarkOwner} from "./landmark-owner.ts";
import * as THREE from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {readLimited} from "./pack-cache.ts";
import {MERCHANT_ASSET,MERCHANT_BYTES,MERCHANT_SHA,MERCHANT_TRIANGLES,MERCHANT_TEXTURE_BUDGET,MERCHANT_POSE,merchantDigest,merchantVerified,merchantFallbackVisible,hasMerchantPart} from "./merchant-identity.ts";
import type {Tile} from "./model.ts";
type Load=(signal:AbortSignal)=>Promise<THREE.Group>;

// Only the private GLB's own resources are disposed, never shared city materials.
export function disposeMerchantModel(model:THREE.Group){
  const geometries=new Set<THREE.BufferGeometry>(),materials=new Set<THREE.Material>(),textures=new Set<THREE.Texture>(),images=new Set<ImageBitmap>();
  model.removeFromParent();
  model.traverse(o=>{if(!(o instanceof THREE.Mesh))return;geometries.add(o.geometry);
    for(const m of Array.isArray(o.material)?o.material:[o.material]){materials.add(m);
      for(const v of Object.values(m))if(v instanceof THREE.Texture){textures.add(v);const image=v.source.data;
        if(typeof ImageBitmap!=="undefined"&&image instanceof ImageBitmap)images.add(image)}
    }
  });
  for(const g of geometries)g.dispose();for(const m of materials)m.dispose();for(const t of textures)t.dispose();
  for(const image of images)image.close();model.clear();
}
export function validateMerchantGlb(bytes:ArrayBuffer){
  const view=new DataView(bytes);
  if(bytes.byteLength!==MERCHANT_BYTES||view.getUint32(0,true)!==0x46546c67||view.getUint32(4,true)!==2||view.getUint32(8,true)!==bytes.byteLength)throw Error("Landmark GLB envelope mismatch.");
  const size=view.getUint32(12,true);
  if(size>128000||20+size+8>bytes.byteLength||view.getUint32(16,true)!==0x4e4f534a)throw Error("Landmark GLB metadata mismatch.");
  const j=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(new Uint8Array(bytes,20,size)));
  if(!Array.isArray(j.buffers)||j.buffers.length!==1||j.buffers.some((b:{uri?:string})=>b.uri!==undefined)||
    !Array.isArray(j.images)||j.images.length!==3||j.images.some((i:{uri?:string;bufferView?:number})=>i.uri!==undefined||!Number.isInteger(i.bufferView))||
    j.animations?.length||j.skins?.length||j.extensionsRequired?.length||j.meshes?.length!==11||j.materials?.length!==11)
    throw Error("Landmark is not the bounded embedded asset.");
  if(view.getUint32(20+size+4,true)!==0x004e4942||20+size+8+view.getUint32(20+size,true)!==bytes.byteLength)throw Error("Landmark GLB binary chunk mismatch.");
}
export function validateMerchantScene(scene:THREE.Group){
  let meshes=0,triangles=0;const textures=new Set<THREE.Texture>();
  scene.updateMatrixWorld(true);
  scene.traverse(o=>{
    if(!(o instanceof THREE.Mesh))return;
    if(o instanceof THREE.SkinnedMesh||o instanceof THREE.InstancedMesh||Array.isArray(o.material)||!(o.material instanceof THREE.MeshStandardMaterial))throw Error("Unexpected landmark mesh type.");
    const p=o.geometry.getAttribute("position");if(!p||p.itemSize!==3)throw Error("Invalid landmark vertex carrier.");
    const count=o.geometry.index?.count??p.count;if(count%3!==0)throw Error("Invalid landmark index carrier.");
    triangles+=count/3;meshes++;for(const v of Object.values(o.material))if(v instanceof THREE.Texture)textures.add(v);
  });
  let textureBytes=0;for(const texture of textures){const image=texture.source.data as {width?:number;height?:number}|null;if(!image||image.width!==512||image.height!==512)throw Error("Landmark texture outside budget.");textureBytes+=image.width*image.height*4*4/3}
  // The glTF PBR roughness map may be reused as metallic/roughness by Three.
  if(textures.size!==3||textureBytes>MERCHANT_TEXTURE_BUDGET+.01)throw Error("Landmark texture budget mismatch.");
  const b=new THREE.Box3().setFromObject(scene,true);
  const want=[-.012,-.45,-17.034377,7.6970505,19.1,2.455],got=[...b.min.toArray(),...b.max.toArray()];
  if(meshes!==11||triangles!==MERCHANT_TRIANGLES||got.some((v,i)=>!Number.isFinite(v)||Math.abs(v-want[i])>.005))throw Error("Landmark scene differs from checked geometry.");
  scene.name="Merchant's House Museum — measured historic exterior reconstruction";
  scene.traverse(o=>{if(o instanceof THREE.Mesh){o.castShadow=true;o.receiveShadow=true}});
  scene.position.set(MERCHANT_POSE.x,MERCHANT_POSE.y,MERCHANT_POSE.z);
  scene.rotation.y=MERCHANT_POSE.yaw;scene.updateMatrixWorld(true);
  return scene;
}
export async function loadMerchantModel(signal:AbortSignal):Promise<THREE.Group>{
  const fetcher=new AbortController();
  const stop=()=>fetcher.abort();signal.addEventListener("abort",stop,{once:true});if(signal.aborted)stop();
  let expired=false,timer:ReturnType<typeof setTimeout>|undefined;
  // Browser image decoders can settle late. A late parse result is retired
  // even after eviction/time budget. Never repeat a failed download in this world.
  const work=(async()=>{
    const url=new URL(import.meta.env.BASE_URL+MERCHANT_ASSET,location.href);
    if(url.origin!==location.origin||url.username||url.password||url.search||url.hash)throw Error("Landmark must be a local immutable asset.");
    const response=await fetch(url.href,{signal:fetcher.signal,cache:"force-cache",credentials:"omit",redirect:"error"});
    if(!response.ok)throw Error("Landmark unavailable.");
    const bytes=await readLimited(response,MERCHANT_BYTES);
    if(await merchantDigest(bytes)!==MERCHANT_SHA)throw Error("Landmark asset checksum mismatch.");
    validateMerchantGlb(bytes);
    if(fetcher.signal.aborted)throw Error("Landmark request canceled.");
    const manager=new THREE.LoadingManager();
    manager.setURLModifier(url=>{if(!url.startsWith("blob:")&&!url.startsWith("data:"))throw Error("External landmark resource refused.");return url});
    const parsed=await new GLTFLoader(manager).parseAsync(bytes,"");
    try{
      if(expired||fetcher.signal.aborted)throw Error("Landmark request expired.");
      return validateMerchantScene(parsed.scene);
    }catch(e){disposeMerchantModel(parsed.scene);throw e}
  })();
  const timeout=new Promise<never>((_,reject)=>{
    timer=setTimeout(()=>{expired=true;fetcher.abort();reject(Error("Landmark request deadline."))},18000);
    const abort=()=>{expired=true;reject(Error("Landmark request canceled."))};fetcher.signal.addEventListener("abort",abort,{once:true});
    if(fetcher.signal.aborted)abort();
  });
  try{return await Promise.race([work,timeout])}finally{clearTimeout(timer);signal.removeEventListener("abort",stop)}
}

export class MerchantLandmark extends LandmarkOwner{
  constructor(loader:Load=loadMerchantModel,verified:(tile:Tile)=>boolean=merchantVerified){
    super({assetBytes:MERCHANT_BYTES,triangleBudget:MERCHANT_TRIANGLES,textureBudget:MERCHANT_TEXTURE_BUDGET,center:{x:MERCHANT_POSE.worldX,z:MERCHANT_POSE.worldZ},loadRadius:115,
      load:loader,verified,matches:hasMerchantPart,release:disposeMerchantModel,fallback:merchantFallbackVisible});
  }
  override status(){return super.status()}
}
