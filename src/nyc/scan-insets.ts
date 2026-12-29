import {Box3,Group,LoadingManager,Mesh,Texture,type Material} from "three";
import {download} from "./pack-cache.ts";

// Local photogrammetry details are additive only. Author them in tile-local
// metres with the ground mesh removed. No second collision surface or map.
export type Scan={sha:string;credit:string;bytes:number};
export const scans:Readonly<Record<string,Scan>>={};
export function disposeScan(group:Group){
 group.removeFromParent();
 const materials=new Set<Material>(),textures=new Set<Texture>();
 group.traverse(o=>{
  if(o instanceof Mesh){
   o.geometry.dispose();o.dispose();
   for(const m of Array.isArray(o.material)?o.material:[o.material])materials.add(m);
  }
 });
 for(const m of materials){
  for(const v of Object.values(m))if(v instanceof Texture)textures.add(v);
  m.dispose();
 }
 for(const t of textures){t.dispose();if(typeof ImageBitmap!=="undefined"&&t.image instanceof ImageBitmap)t.image.close()}
}
export async function readScan(s:Scan,signal:AbortSignal){
 if(!/^[a-f0-9]{64}$/.test(s.sha)||!s.credit.trim()||!Number.isSafeInteger(s.bytes)||s.bytes<=0||s.bytes>12_000_000)throw Error("Invalid scan metadata");
 const {bytes}=await download(import.meta.env.BASE_URL+"nyc-scans/"+s.sha+".glb",s.bytes,undefined,
  (url,init)=>fetch(url,{...init,signal:AbortSignal.any([signal,init.signal!])}));
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),b=>b.toString(16).padStart(2,"0")).join("");
 if(hash!==s.sha||bytes.byteLength!==s.bytes)throw Error("Wrong city scan");
 signal.throwIfAborted();
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 const manager=new LoadingManager();
 manager.setURLModifier(url=>{if(!url.startsWith("blob:"))throw Error("Embed all scan images");return url});
 const {scene,animations}=await new GLTFLoader(manager).parseAsync(bytes,"");
 try{
  signal.throwIfAborted();
  let triangles=0;
  scene.traverse(o=>{
   if(o instanceof Mesh){
    triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;
    o.receiveShadow=true;
   }else if(o.type!=="Group"&&o.type!=="Object3D")throw Error("Expected static scan geometry");
  });
  const box=new Box3().setFromObject(scene);
  if(animations.length||!(triangles>0&&triangles<=250000)||box.isEmpty()||
   ![...box.min.toArray(),...box.max.toArray()].every(Number.isFinite)||
   Math.min(box.min.x,box.min.z)<0||Math.max(box.max.x,box.max.z)>512||box.min.y< -10||box.max.y>600)throw Error("Scan outside tile envelope");
  scene.name="Local scanned details";scene.userData.credit=s.credit;
  return scene;
 }catch(error){disposeScan(scene);throw error}
}
