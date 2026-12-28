import * as THREE from "three";
import {GLTFLoader} from "three/addons/loaders/GLTFLoader.js";
import {CARNEGIE_MODEL_BYTES,CARNEGIE_MODEL_SHA,CARNEGIE_TRIANGLES,CARNEGIE_TEXTURE_MIPS,loadCarnegieBytes} from "./carnegie-identity.ts";
import type {CarnegieResidualPlan} from "./carnegie-residual.ts";
const dims=[[2048,1024],[646,933],[1049,1158],[1024,512],[1024,2048],[2048,1024],[1024,1024],[1024,1024],[1024,1024],[1536,2531],[1024,512],[256,1024],[252,261],[3480,327],[512,256],[387,387],[512,512],[1024,1024],[1024,256],[1363,460],[1363,174],[2048,512],[2048,1024],[2048,1024],[256,256],[64,512],[2048,2018],[746,978],[1024,2048],[2048,512],[1024,1024],[256,1024],[256,256],[306,3041],[1024,512],[4572,440],[3576,141],[2048,1024],[1285,796],[1024,512],[512,1024],[64,512],[512,512],[512,1024],[205,836],[436,1526],[1024,2048],[2048,512],[1315,2048],[2048,64],[1024,1024],[256,256],[512,512],[684,854],[924,1024]];
const expectedDims=dims.map(d=>d.join("x")).sort().join(",");
const sha=async(b:ArrayBuffer)=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),u=>u.toString(16).padStart(2,"0")).join("");
export function validateCarnegieGlb(bytes:ArrayBuffer){
  const v=new DataView(bytes);
  if(bytes.byteLength!==CARNEGIE_MODEL_BYTES||v.getUint32(0,true)!==0x46546c67||v.getUint32(4,true)!==2||v.getUint32(8,true)!==bytes.byteLength)throw Error("Carnegie GLB envelope mismatch.");
  const n=v.getUint32(12,true);
  if(n!==286712||20+n+8>bytes.byteLength||v.getUint32(16,true)!==0x4e4f534a||v.getUint32(24+n,true)!==0x004e4942||28+n+v.getUint32(20+n,true)!==bytes.byteLength)throw Error("Carnegie GLB chunks mismatch.");
  const j=JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(new Uint8Array(bytes,20,n)));
  if(j.buffers?.length!==1||j.buffers[0].uri!==undefined||j.buffers[0].byteLength!==v.getUint32(20+n,true)||j.images?.length!==55||j.textures?.length!==56||j.nodes?.length!==298||j.meshes?.length!==297||j.materials?.length!==60||
     j.animations?.length||j.skins?.length||j.extensionsRequired?.length||j.extensionsUsed?.length||j.bufferViews?.length!==1247||
     j.images.some((i:{uri?:string;mimeType:string;bufferView:number})=>i.uri!==undefined||i.mimeType!=="image/jpeg"||!Number.isInteger(i.bufferView)||
       j.bufferViews[i.bufferView]?.buffer!==0))throw Error("Carnegie asset is not the verified embedded source derivative.");
  for(const b of j.bufferViews)if(b.buffer!==0||!Number.isSafeInteger(b.byteLength)||b.byteLength<=0||!Number.isSafeInteger(b.byteOffset??0)||(b.byteOffset??0)<0||(b.byteOffset??0)+b.byteLength>j.buffers[0].byteLength)throw Error("Carnegie asset buffer bounds invalid.");
}
export function actualCarnegieTextures(scene:THREE.Group){
  const textures=new Set<THREE.Texture>();
  scene.traverse(o=>{if(o instanceof THREE.Mesh)for(const m of Array.isArray(o.material)?o.material:[o.material])for(const v of Object.values(m))if(v instanceof THREE.Texture)textures.add(v)});
  return [...textures];
}
const releasedTextures=new WeakSet<THREE.Texture>(),releasedImages=new WeakSet<object>(),releasedScenes=new WeakSet<THREE.Group>();
function attempt(errors:unknown[],operation:()=>void){try{operation()}catch(error){errors.push(error)}}
function reportRetirement(errors:unknown[]){if(errors.length===1)throw errors[0];if(errors.length)throw new AggregateError(errors,"Carnegie source retirement failed.")}
function closeTextures(textures:Iterable<THREE.Texture>,failures?:unknown[]){
  const errors=failures??[];
  for(const t of textures){
    if(!releasedTextures.has(t)){releasedTextures.add(t);attempt(errors,()=>t.dispose())}
    attempt(errors,()=>{
      const image=t.source.data;
      if(typeof ImageBitmap!=="undefined"&&image instanceof ImageBitmap&&!releasedImages.has(image)){
        releasedImages.add(image);image.close();
      }
    });
  }
  if(!failures)reportRetirement(errors);
}
export function disposeCarnegieActual(scene:THREE.Group){
  if(releasedScenes.has(scene))return;releasedScenes.add(scene);
  const geo=new Set<THREE.BufferGeometry>(),mat=new Set<THREE.Material>(),textures=actualCarnegieTextures(scene),errors:unknown[]=[];
  const children=[...scene.children];
  scene.traverse(o=>{if(o instanceof THREE.Mesh){geo.add(o.geometry);for(const m of Array.isArray(o.material)?o.material:[o.material])mat.add(m)}});
  attempt(errors,()=>scene.removeFromParent());
  for(const g of geo)attempt(errors,()=>g.dispose());
  for(const m of mat)attempt(errors,()=>m.dispose());
  // Preserve independent bitmap closure even if a texture or earlier native
  // resource event throws. Actual source materials are not shared with city.
  closeTextures(textures,errors);
  for(const child of children)attempt(errors,()=>scene.remove(child));
  reportRetirement(errors);
}
function mipBytes(w:number,h:number){let n=0;for(;;){n+=w*h*4;if(w===1&&h===1)return n;w=Math.max(1,Math.floor(w/2));h=Math.max(1,Math.floor(h/2))}}
export function validateCarnegieScene(scene:THREE.Group,plan:CarnegieResidualPlan){
  scene.updateMatrixWorld(true);let count=0,triangles=0,vertices=0;
  const materials=new Set<THREE.Material>();
  scene.traverse(o=>{
    if(!(o instanceof THREE.Mesh))return;
    if(o instanceof THREE.SkinnedMesh||o instanceof THREE.InstancedMesh||Array.isArray(o.material)||!(o.material instanceof THREE.MeshStandardMaterial)||o.material.transparent)throw Error("Unexpected Carnegie mesh carrier.");
    const p=o.geometry.getAttribute("position"),n=o.geometry.getAttribute("normal"),uv=o.geometry.getAttribute("uv"),idx=o.geometry.index;
    if(!p||p.itemSize!==3||!n||n.itemSize!==3||!uv||uv.itemSize!==2||n.count!==p.count||uv.count!==p.count||!idx||idx.count%3)throw Error("Carnegie attribute mismatch.");
    for(const arr of [p.array,n.array,uv.array])for(const v of arr)if(!Number.isFinite(v))throw Error("Carnegie nonfinite attribute.");
    for(const i of idx.array)if(!Number.isInteger(i)||i<0||i>=p.count)throw Error("Carnegie index outside source geometry.");
    materials.add(o.material);triangles+=idx.count/3;vertices+=p.count;count++;
    o.castShadow=true;o.receiveShadow=true;
  });
  const textures=actualCarnegieTextures(scene),dimensions:string[]=[];let textureBytes=0;
  for(const t of textures){
    const image=t.source.data as {width?:number;height?:number}|null;
    if(!image||!Number.isInteger(image.width)||!Number.isInteger(image.height)||image.width!<=0||image.height!<=0)throw Error("Carnegie embedded image not decoded.");
    dimensions.push(image.width+"x"+image.height);textureBytes+=mipBytes(image.width!,image.height!);
  }
  const box=new THREE.Box3().setFromObject(scene,true),actual=[...box.min.toArray(),...box.max.toArray()];
  const expected=[-15.41998870928046,-12.634200817117572,-31.57261488505305,21.80100899392164,11.366475379182647,25.965158405384123];
  if(count!==298||triangles!==CARNEGIE_TRIANGLES||vertices!==347526||textures.length!==55||dimensions.sort().join(",")!==expectedDims||textureBytes!==CARNEGIE_TEXTURE_MIPS||
    materials.size!==60||[...materials].filter(m=>(m as THREE.MeshStandardMaterial).map).length!==56||
    actual.some((v,i)=>!Number.isFinite(v)||Math.abs(v-expected[i])>.006))throw Error("Carnegie decoded scene differs from the checked original source.");
  scene.name="Carnegie Mansion actual Smithsonian CC0 exterior (approximate placement)";
  scene.position.set(...plan.pose.tilePositionM as [number,number,number]);scene.rotation.y=plan.pose.rotationYThreeRad;scene.updateMatrixWorld(true);
  scene.userData.carnegieActual={meshes:count,triangles,vertices,textures:textures.length,textureBytes,originalSource:true,approximatePlacement:true};
  return scene;
}
/** Fixed, bounded two-image decode lane. Preserve every source pixel and
 * original material. If incomplete/aborted, dispose decoded owned images. */
export async function parseCarnegieActual(bytes:ArrayBuffer,plan:CarnegieResidualPlan,signal:AbortSignal){
  validateCarnegieGlb(bytes);
  if(await sha(bytes)!==CARNEGIE_MODEL_SHA||signal.aborted)throw Error("Carnegie source derivative checksum mismatch.");
  const manager=new THREE.LoadingManager();manager.setURLModifier(url=>{if(!url.startsWith("blob:"))throw Error("External Carnegie resource refused.");return url});
  const owned=new Set<THREE.Texture>();let active=0,stopped=false;
  const queue:(()=>void)[]=[];
  const pump=()=>{while(active<2&&queue.length){active++;queue.shift()!()}};
  const loader=new GLTFLoader(manager).register(parser=>({name:"HouseCarnegieBoundedEmbeddedDecode",loadTexture:i=>new Promise<THREE.Texture>((resolve,reject)=>{
    queue.push(()=>{
      const work=signal.aborted||stopped?Promise.reject(Error("Carnegie image decode canceled.")):parser.loadTexture(i);
      void work.then(t=>{
        if(!t)throw Error("Carnegie image decode failed.");
        if(stopped||signal.aborted){closeTextures([t]);throw Error("Carnegie image decode canceled.")}
        owned.add(t);resolve(t);
      }).catch(reject).finally(()=>{active--;pump()});
    });pump();
  })}));
  let scene:THREE.Group|undefined;
  try{
    scene=(await loader.parseAsync(bytes,"")).scene;
    if(signal.aborted)throw Error("Carnegie parse canceled.");
    return validateCarnegieScene(scene,plan);
  }catch(e){
    stopped=true;const errors:unknown[]=[e];
    if(scene)attempt(errors,()=>disposeCarnegieActual(scene!));
    closeTextures(owned,errors);owned.clear();
    if(errors.length>1)throw new AggregateError(errors,"Carnegie parse and retirement failed.");
    throw e;
  }
}
export async function loadCarnegieActual(plan:CarnegieResidualPlan,signal:AbortSignal){
  return parseCarnegieActual(await loadCarnegieBytes(signal),plan,signal);
}
