import {BufferGeometry,CanvasTexture,Color,DoubleSide,InstancedBufferAttribute,InstancedMesh,Light,Mesh,MeshPhysicalMaterial,Scene,Vector3,
 type Camera,type Material,type Object3D,type SkinnedMesh,type Texture} from "three";
import {traceAmbientSky} from "./photo-trace-sky.ts";
import {TRACE_BUDGET_MESSAGE,type traceProfile} from "./photo-trace-policy.ts";
type Limits=Pick<ReturnType<typeof traceProfile>,"maxBytes"|"maxTriangles"|"maxInstances">;
type Pbr=MeshPhysicalMaterial&{isMeshBasicMaterial?:boolean;isShaderMaterial?:boolean};
// These are consumed by the installed GLTF WebGPU shading model. All copied maps
// share the same privacy and residency checks, including secondary BRDF lobes.
const traceTextureKeys=["map","emissiveMap","normalMap","roughnessMap","metalnessMap","alphaMap","transmissionMap","thicknessMap","clearcoatMap","clearcoatRoughnessMap",
 "clearcoatNormalMap","bumpMap","sheenColorMap","sheenRoughnessMap","iridescenceMap","iridescenceThicknessMap",
 "specularColorMap","specularIntensityMap","anisotropyMap"] as const;
type TraceImage={tagName?:string;currentSrc?:string;src?:string;width?:number;height?:number;data?:{byteLength?:number}};
// Do not admit mutable media, render targets, or opaque-origin device images into a still.
type CubeFace=TraceImage|(Texture&{isDataTexture?:boolean});
function textureFaces(t:Texture){
 const raw=t.source?.data as CubeFace|CubeFace[]|undefined;
 return Array.isArray(raw)?raw:[raw];
}
function faceImage(face:CubeFace|undefined):TraceImage|undefined{
 if(!face)return;
 const texture=face as Texture&{isDataTexture?:boolean};
 return texture.isTexture?texture.isDataTexture?texture.image as TraceImage:undefined:face as TraceImage;
}
function allowedFace(image:TraceImage|undefined,optIn:boolean){
 if(!image)return true;
 const tag=image.tagName?.toUpperCase();
 if(tag==="VIDEO")return false;
 if(tag==="CANVAS"||(typeof OffscreenCanvas!=="undefined"&&image instanceof OffscreenCanvas))return optIn;
 // ImageBitmap no longer exposes its source URL; its producer must opt in.
 if(typeof ImageBitmap!=="undefined"&&image instanceof ImageBitmap)return optIn;
 const raw=image.currentSrc||image.src;if(!raw)return true;
 try{
  const base=typeof location!=="undefined"?location.href:"https://trace.invalid/";
  const parsed=new URL(raw,base);
  return (parsed.protocol==="http:"||parsed.protocol==="https:")&&parsed.origin===new URL(base).origin;
 }catch{return false}
}
export function traceSafeTexture(t:Texture|null|undefined){
 if(!t?.isTexture||t.userData.traceFreezeCanvas===true)return false;
 const x=t as Texture&{isVideoTexture?:boolean;isExternalTexture?:boolean;isCanvasTexture?:boolean};
 if(x.isVideoTexture||x.isExternalTexture||x.isRenderTargetTexture)return false;
 const optIn=t.userData.traceSafeProcedural===true;
 return (!x.isCanvasTexture||optIn)&&textureFaces(t).every(face=>{
  if((face as Texture|undefined)?.isTexture&&!(face as {isDataTexture?:boolean}).isDataTexture)return false;
  return allowedFace(faceImage(face),optIn);
 });
}
function traceTextureBytes(t:Texture){
 return textureFaces(t).reduce((n,face)=>{
  const x=faceImage(face);
  return n+Math.max((x?.width??1)*(x?.height??1)*4,x?.data?.byteLength??0);
 },0);
}
function traceVisible(m:Material){return m.visible&&m.colorWrite!==false&&m.opacity>0&&m.userData.contactShadow!==true;}
type TraceMaps=Partial<Record<typeof traceTextureKeys[number],Texture>>;
function traceMaterial(source:Material,maps:TraceMaps){
 const s=source as Pbr,m=new MeshPhysicalMaterial();
 m.name=s.name;m.visible=traceVisible(s);
 if(!m.visible){m.transparent=true;m.opacity=0;return m;}
 if(s.color?.isColor)m.color.copy(s.color);
 if(s.emissive?.isColor)m.emissive.copy(s.emissive);
 if(s.attenuationColor?.isColor)m.attenuationColor.copy(s.attenuationColor);
 if(s.sheenColor?.isColor)m.sheenColor.copy(s.sheenColor);
 if(s.specularColor?.isColor)m.specularColor.copy(s.specularColor);
 for(const key of ["opacity","roughness","metalness","emissiveIntensity","alphaTest","ior","transmission","thickness","attenuationDistance","clearcoat","clearcoatRoughness",
 "bumpScale","sheen","sheenRoughness","specularIntensity","anisotropy","anisotropyRotation","iridescence","iridescenceIOR","dispersion"] as const){
   if(typeof s[key]==="number"&&!Number.isNaN(s[key]))m[key]=s[key];
 }
 for(const key of traceTextureKeys){
   const t=maps[key];
   // Only already-admitted source or detached authored LED maps enter here.
   // A live decoder/externally supplied device texture never reaches this map.
   if(t)m[key]=t;
 }
 m.transparent=s.transparent;m.side=s.side??DoubleSide;m.vertexColors=!!s.vertexColors||s.userData.overviewTraceTint===true;m.flatShading=!!s.flatShading;
 // The compute GLTF model consumes explicit thickness endpoints.
 type Film=MeshPhysicalMaterial&{iridescenceThicknessMinimum:number;iridescenceThicknessMaximum:number};
 const film=s as Film,extra=m as Film;
 if(Number.isFinite(film.iridescenceThicknessMinimum)&&Number.isFinite(film.iridescenceThicknessMaximum)){
  extra.iridescenceThicknessMinimum=film.iridescenceThicknessMinimum;
  extra.iridescenceThicknessMaximum=film.iridescenceThicknessMaximum;
 }
 // The raster uses view-dependent alpha in lieu of refraction. Only the
 // project’s explicitly tagged dielectric panes, crystal and water get
 // transmissive ray paths. Privacy panes remain opaque from every angle.
 if(s.userData.architecturalGlazing||s.userData.decorativeOptic||s.userData.waterSurface){
  const privacy=s.userData.glazing==="privacy";
  m.transmission=privacy?0:Math.max(m.transmission,s.userData.waterSurface ? .95 : Math.min(.98,1-s.opacity));
  m.thickness=privacy?0:Math.max(m.thickness,s.userData.waterSurface ? .30 : .006);
  m.opacity=1;m.transparent=false;
 }

 if(s.normalScale)m.normalScale.copy(s.normalScale);
 if(s.clearcoatNormalScale)m.clearcoatNormalScale.copy(s.clearcoatNormalScale);
 if(s.isMeshBasicMaterial){
   m.emissive.copy(m.color);m.emissiveIntensity=1;m.emissiveMap=m.map;m.color.setRGB(0,0,0);
  if(s.map&&!m.map)m.emissive.setRGB(0,0,0);
 }
 return m;
}
function place(source:Object3D,target:Object3D){
 target.matrixAutoUpdate=false;target.matrix.copy(source.matrixWorld);target.matrixWorld.copy(source.matrixWorld);
}
type TraceLight=Light&{isAmbientLight?:boolean;isHemisphereLight?:boolean;isDirectionalLight?:boolean;isPointLight?:boolean;isSpotLight?:boolean;isRectAreaLight?:boolean;target?:Object3D};
type TraceEntry={light:TraceLight}|{mesh:Mesh;src:Material[]};
const posedGeometry=(mesh:Mesh)=>!!((mesh as SkinnedMesh).isSkinnedMesh||mesh.morphTargetInfluences?.some(x=>x!==0));
const failBudget=()=>{throw Error(TRACE_BUDGET_MESSAGE)};
function geometryCost(g:BufferGeometry){
 const pos=g.getAttribute("position"),triangles=Math.ceil((g.index?.count??pos.count)/3);
 const bytes=Object.values(g.attributes).reduce((n,a)=>n+a.count*a.itemSize*a.array.BYTES_PER_ELEMENT,g.index?.array.byteLength??0);
 return {triangles,bytes};
}
// Admit the complete eligible scene before cloning any buffers. In
// particular the distant building overview is not safe to frustum-cull:
// off-camera massing can appear on secondary, shadow or reflected rays.
// Store only object references in this synchronous selection; retain the
// original traversal order, layer filtering and shared/posed geometry costs.
function planTraceScene(source:Scene,camera:Camera,limits:Limits){
 const entries:TraceEntry[]=[],shared=new Set<BufferGeometry>();
 let triangles=0,bytes=0,count=0;
 source.traverseVisible(o=>{
  if(!camera.layers.test(o.layers))return;
  const light=o as TraceLight;
  if(light.isLight){
   // The raster CityStreetSpotLight is receiver-scoped by its native node.
   // The tracer cannot honor that scope; never clone it as a global spot.
   if(light.userData.cityStreetReceiverOnly!==true)entries.push({light});
   return;
  }
  const mesh=o as Mesh;if(!mesh.isMesh||!mesh.geometry?.getAttribute("position"))return;
  const src=Array.isArray(mesh.material)?mesh.material:[mesh.material];if(!src.some(traceVisible))return;
  if((mesh as Mesh&{isBatchedMesh?:boolean}).isBatchedMesh)throw Error("This batch format is not supported for still capture.");
  const inst=mesh as InstancedMesh;if(inst.isInstancedMesh&&inst.count===0)return;
  count+=inst.isInstancedMesh?inst.count:1;
  if(count>limits.maxInstances)failBudget();
  // Only active transform and color prefixes are copied, but both consume snapshot memory.
  if(inst.isInstancedMesh){
   bytes+=inst.count*16*inst.instanceMatrix.array.BYTES_PER_ELEMENT;
   if(inst.instanceColor){const a=inst.instanceColor;bytes+=Math.ceil(inst.count/a.meshPerAttribute)*a.itemSize*a.array.BYTES_PER_ELEMENT}
   if(bytes>limits.maxBytes)failBudget();
  }
  const g=mesh.geometry,posed=posedGeometry(mesh);
  if(posed||!shared.has(g)){
   const cost=geometryCost(g);triangles+=cost.triangles;bytes+=cost.bytes;
   if(bytes>limits.maxBytes||triangles>limits.maxTriangles)failBudget();
   if(!posed)shared.add(g);
  }
  entries.push({mesh,src});
 });
 return entries;
}
// Freeze *resident, visible* mesh geometry and light transforms. Worker BVH builds
// may transfer/reorder typed arrays: never give them any live game's buffers.
export function snapshotTraceScene(source:Scene,camera:Camera,limits:Limits){
 source.updateMatrixWorld();
 const entries=planTraceScene(source,camera,limits);
 const world=new Scene(),geometries=new Map<BufferGeometry,BufferGeometry>(),materials=new Map<Material,MeshPhysicalMaterial>();
 const allGeometry=new Set<BufferGeometry>(),instances:InstancedMesh[]=[];
 let bytes=0,triangles=0,count=0,meshCount=0;
 const maps=new Set<Texture>();let textureBytes=0,sky:ReturnType<typeof traceAmbientSky>;
 const frozenTextures=new Map<Texture,CanvasTexture>(),frozenCanvases=new Set<HTMLCanvasElement>();
 const ambient:Parameters<typeof traceAmbientSky>[0]=[];
 function admitTexture(source:Texture,originalLED:boolean):Texture|undefined{
  // Only explicitly opted-in local authored LED canvases may be detached.
  // Never admit mutable plates by reference, including if accidentally
  // also marked traceSafeProcedural. Ordinary admitted maps stay borrowed.
  const freeze=source.userData.traceFreezeCanvas===true;
  if(!freeze&&!traceSafeTexture(source))return;
  if(freeze){
   if(!originalLED)return;
   const old=frozenTextures.get(source);if(old)return old;
   if(!(source as CanvasTexture).isCanvasTexture||typeof document==="undefined"||
      typeof HTMLCanvasElement==="undefined"||!(source.image instanceof HTMLCanvasElement))
    throw Error("Authored LED canvas cannot be frozen.");
   const input=source.image as HTMLCanvasElement,w=input.width,h=input.height;
   if(!Number.isSafeInteger(w)||!Number.isSafeInteger(h)||w<1||h<1||w>1536||h>1536)
    throw Error("Authored LED canvas dimensions are incompatible.");
   // Count the unique dominant map before allocating any detached backing.
   // Each LED uses this same texture for both color and emissive.
   textureBytes+=w*h*4;if(textureBytes>limits.maxBytes*1.5)fail();
   const canvas=document.createElement("canvas");frozenCanvases.add(canvas);
   canvas.width=w;canvas.height=h;
   const ctx=canvas.getContext("2d");if(!ctx)throw Error("Authored LED canvas cannot be frozen.");
   ctx.drawImage(input,0,0);
   const copy=new CanvasTexture(canvas);frozenTextures.set(source,copy);
   copy.mapping=source.mapping;copy.wrapS=source.wrapS;copy.wrapT=source.wrapT;copy.magFilter=source.magFilter;copy.minFilter=source.minFilter;
   copy.format=source.format;copy.type=source.type;copy.anisotropy=source.anisotropy;
   copy.colorSpace=source.colorSpace;copy.flipY=source.flipY;copy.premultiplyAlpha=source.premultiplyAlpha;copy.unpackAlignment=source.unpackAlignment;
   copy.generateMipmaps=source.generateMipmaps;copy.channel=source.channel;copy.matrixAutoUpdate=source.matrixAutoUpdate;
   copy.offset.copy(source.offset);copy.repeat.copy(source.repeat);copy.center.copy(source.center);copy.rotation=source.rotation;copy.matrix.copy(source.matrix);
   copy.userData.traceSafeProcedural=true;
   return copy;
  }
  if(!maps.has(source)){
   maps.add(source);
   textureBytes+=traceTextureBytes(source);
   if(textureBytes>limits.maxBytes*1.5)fail();
  }
  return source;
 }
 const asset=(m:Material)=>{let v=materials.get(m);if(!v){
   const accepted:TraceMaps={};
   if(traceVisible(m)){
    const s=m as Pbr;
    for(const key of traceTextureKeys){const t=s[key];if(t){const map=admitTexture(t,m.userData.cityOriginalLed===true&&(key==="map"||key==="emissiveMap"));if(map)accepted[key]=map}}
   }
   v=traceMaterial(m,accepted);materials.set(m,v);
  }return v;};
 let retired=false;
 const dispose=()=>{
  if(retired)return;retired=true;
  const failures:unknown[]=[];
  const clean=(f:()=>void)=>{try{f()}catch(e){failures.push(e)}};
  // Own only detached LED plate copies; never retire borrowed source maps.
  for(const t of frozenTextures.values())clean(()=>t.dispose());
  frozenTextures.clear();
  for(const canvas of frozenCanvases){clean(()=>{canvas.width=1});clean(()=>{canvas.height=1})}
  frozenCanvases.clear();
  clean(()=>sky?.dispose());clean(()=>world.clear());
  for(const i of instances)clean(()=>i.dispose());for(const g of allGeometry)clean(()=>g.dispose());for(const m of materials.values())clean(()=>m.dispose());
  if(failures.length===1)throw failures[0];
  if(failures.length)throw new AggregateError(failures,"Photo snapshot retirement failed.");
 };
 const fail=failBudget;
 function geometryOf(mesh:Mesh){
  const g=mesh.geometry,posed=posedGeometry(mesh);
  if(!posed&&geometries.has(g))return geometries.get(g)!;
  const cost=geometryCost(g);triangles+=cost.triangles;bytes+=cost.bytes;
  if(bytes>limits.maxBytes||triangles>limits.maxTriangles)fail();
  const frozen=g.clone();allGeometry.add(frozen);
  if(posed){
   const target=frozen.getAttribute("position"),v=new Vector3();
   for(let i=0;i<target.count;i++){mesh.getVertexPosition(i,v);target.setXYZ(i,v.x,v.y,v.z);}
   frozen.morphAttributes={};frozen.computeVertexNormals();frozen.computeBoundingBox();frozen.computeBoundingSphere();
  }else geometries.set(g,frozen);
  return frozen;
 }
 try{
  world.background=(source.background as Color)?.isColor?(source.background as Color).clone():source.background;
  if(world.background&&!(world.background as Color).isColor&&!traceSafeTexture(world.background as Texture))world.background=new Color(0);
  world.environment=traceSafeTexture(source.environment)?source.environment:null;world.environmentIntensity=source.environmentIntensity;
  // Sky and environment can be a shared cubemap or a higher-precision HDR image.
  if(world.background&&!(world.background as Color).isColor)admitTexture(world.background as Texture,false);
  if(world.environment)admitTexture(world.environment,false);
  world.environmentRotation.copy(source.environmentRotation);world.backgroundRotation.copy(source.backgroundRotation);
  world.backgroundIntensity=source.backgroundIntensity;
  for(const entry of entries){
   if("light" in entry){
    const {light}=entry;
    if(light.intensity>0&&(light.isAmbientLight||light.isHemisphereLight))ambient.push(light);
    if(light.intensity>0&&(light.isDirectionalLight||light.isPointLight||light.isSpotLight||light.isRectAreaLight)){
     const clone=light.clone(false);place(light,clone);world.add(clone);
     if(light.target&&clone.target){light.target.updateWorldMatrix(true,false);place(light.target,clone.target);world.add(clone.target);}
    }continue;
   }
   const {mesh,src}=entry,inst=mesh as InstancedMesh;
   count+=inst.isInstancedMesh?inst.count:1;if(count>limits.maxInstances)fail();
   const geometry=geometryOf(mesh),material=Array.isArray(mesh.material)?src.map(asset):asset(src[0]);
   let clone:Mesh;
   if(inst.isInstancedMesh){
    // Instanced meshes may reserve a large mutable pool: only the currently
    // rendered prefix belongs to this frozen shot. Avoid copying inactive
    // capacity or allocating geometry/material for an empty pool.
    const item=new InstancedMesh(geometry,material,inst.count);
    item.instanceMatrix.array.set(inst.instanceMatrix.array.subarray(0,inst.count*16));
    if(inst.instanceColor){
     const a=inst.instanceColor,n=Math.ceil(inst.count/a.meshPerAttribute)*a.itemSize;
     item.instanceColor=new InstancedBufferAttribute(a.array.slice(0,n),a.itemSize,a.normalized,a.meshPerAttribute);
    }
    instances.push(item);clone=item;
   }else clone=new Mesh(geometry,material);
   clone.name=mesh.name;place(mesh,clone);world.add(clone);meshCount++;
  }
  if(!meshCount)throw Error("No visible geometry to trace.");
  if(!world.environment&&(sky=traceAmbientSky(ambient))){
   world.environment=sky;world.environmentIntensity=1;
   if(!world.background)world.background=sky;
  }
  world.updateMatrixWorld(true);
  return {world,dispose,triangles,meshCount,instanceCount:count};
 }catch(e){try{dispose()}catch(cleanup){throw new AggregateError([e,cleanup],"Photo snapshot and retirement failed.")}throw e;}
}
