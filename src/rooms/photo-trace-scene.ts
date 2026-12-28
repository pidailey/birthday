import {BufferGeometry,Color,DoubleSide,InstancedBufferAttribute,InstancedMesh,Light,Mesh,MeshPhysicalMaterial,Scene,Vector3,
 type Camera,type Material,type Object3D,type SkinnedMesh,type Texture} from "three";
import {traceAmbientSky} from "./photo-trace-sky.ts";
import type {traceProfile} from "./photo-trace-policy.ts";
type Limits=Pick<ReturnType<typeof traceProfile>,"maxBytes"|"maxTriangles"|"maxInstances">;
type Pbr=MeshPhysicalMaterial&{isMeshBasicMaterial?:boolean;isShaderMaterial?:boolean};
const traceTextureKeys=["map","emissiveMap","normalMap","roughnessMap","metalnessMap","alphaMap","transmissionMap","thicknessMap","clearcoatMap","clearcoatRoughnessMap"] as const;
// Never sample a live/externally supplied device stream into a traced reflection.
// Canvas textures enter only when their procedural generator explicitly opts in.
export function traceSafeTexture(t:Texture|null|undefined){
 if(!t?.isTexture)return false;
 const x=t as Texture&{isVideoTexture?:boolean;isExternalTexture?:boolean;isCanvasTexture?:boolean};
 if(x.isVideoTexture||x.isExternalTexture||x.isRenderTargetTexture)return false;
 const image=t.source?.data as {tagName?:string;currentSrc?:string;src?:string}|null;
 if(image?.tagName==="VIDEO")return false;
 if(x.isCanvasTexture||image?.tagName==="CANVAS")return t.userData.traceSafeProcedural===true;
 return !/^(?:blob|file|data):/i.test(image?.currentSrc||image?.src||"");
}
function traceVisible(m:Material){return m.visible&&m.colorWrite!==false&&m.opacity>0&&m.userData.contactShadow!==true;}
function traceMaterial(source:Material){
 const s=source as Pbr,m=new MeshPhysicalMaterial();
 m.name=s.name;m.visible=traceVisible(s);
 if(!m.visible){m.transparent=true;m.opacity=0;return m;}
 if(s.color?.isColor)m.color.copy(s.color);
 if(s.emissive?.isColor)m.emissive.copy(s.emissive);
 if(s.attenuationColor?.isColor)m.attenuationColor.copy(s.attenuationColor);
 for(const key of ["opacity","roughness","metalness","emissiveIntensity","alphaTest","ior","transmission","thickness","attenuationDistance","clearcoat","clearcoatRoughness"] as const){
   if(typeof s[key]==="number"&&!Number.isNaN(s[key]))m[key]=s[key];
 }
 for(const key of traceTextureKeys){
   const t=s[key] as (Texture&{isVideoTexture?:boolean})|null;
   // A live decoder or another GPU pass is not a frozen texture. Never fetch
   // device media or try to reconstruct a private screen for a still.
   if(t&&traceSafeTexture(t))m[key]=t;
 }
 m.transparent=s.transparent;m.side=s.side??DoubleSide;m.vertexColors=!!s.vertexColors;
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
 if(s.isMeshBasicMaterial){
   m.emissive.copy(m.color);m.emissiveIntensity=1;m.emissiveMap=m.map;m.color.setRGB(0,0,0);
  if(s.map&&!m.map)m.emissive.setRGB(0,0,0);
 }
 return m;
}
function place(source:Object3D,target:Object3D){
 target.matrixAutoUpdate=false;target.matrix.copy(source.matrixWorld);target.matrixWorld.copy(source.matrixWorld);
}
// Freeze *resident, visible* mesh geometry and light transforms. Worker BVH builds
// may transfer/reorder typed arrays: never give them any live game's buffers.
export function snapshotTraceScene(source:Scene,camera:Camera,limits:Limits){
 const world=new Scene(),geometries=new Map<BufferGeometry,BufferGeometry>(),materials=new Map<Material,MeshPhysicalMaterial>();
 const allGeometry=new Set<BufferGeometry>(),instances:InstancedMesh[]=[];
 let bytes=0,triangles=0,count=0,meshCount=0;
 const maps=new Set<Texture>();let textureBytes=0,sky:ReturnType<typeof traceAmbientSky>;
 const ambient:Parameters<typeof traceAmbientSky>[0]=[];
 const asset=(m:Material)=>{let v=materials.get(m);if(!v){
   v=traceMaterial(m);materials.set(m,v);
   // Use the same texture inventory as the transfer. All copied PBR maps,
   // including thickness and clearcoat roughness, count toward the budget.
   for(const key of traceTextureKeys){
    const t=v[key];if(!t||maps.has(t))continue;maps.add(t);
    const data=t.image as {width?:number;height?:number}|null;
    textureBytes+=(data?.width??1)*(data?.height??1)*4;
    if(textureBytes>limits.maxBytes*1.5)fail();
   }
  }return v;};
 const dispose=()=>{sky?.dispose();world.clear();for(const i of instances)i.dispose();for(const g of allGeometry)g.dispose();for(const m of materials.values())m.dispose();};
 const fail=()=>{throw Error("This scene exceeds the device’s tracing budget. Use Capture PNG.");};
 function geometryOf(mesh:Mesh){
  const g=mesh.geometry,skinned=(mesh as SkinnedMesh).isSkinnedMesh,morphed=mesh.morphTargetInfluences?.some(x=>x!==0);
  const posed=skinned||morphed;
  if(!posed&&geometries.has(g))return geometries.get(g)!;
  const pos=g.getAttribute("position");triangles+=Math.ceil((g.index?.count??pos.count)/3);
  const attrs=Object.values(g.attributes);for(const a of attrs)bytes+=a.count*a.itemSize*a.array.BYTES_PER_ELEMENT;
  if(g.index)bytes+=g.index.array.byteLength;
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
  source.updateMatrixWorld();world.background=(source.background as Color)?.isColor?(source.background as Color).clone():source.background;
  if(world.background&&!(world.background as Color).isColor&&!traceSafeTexture(world.background as Texture))world.background=new Color(0);
  world.environment=traceSafeTexture(source.environment)?source.environment:null;world.environmentIntensity=source.environmentIntensity;
  world.environmentRotation.copy(source.environmentRotation);world.backgroundRotation.copy(source.backgroundRotation);
  world.backgroundIntensity=source.backgroundIntensity;
  source.traverseVisible(o=>{
   if(!camera.layers.test(o.layers))return;
   const light=o as Light & {isAmbientLight?:boolean;isHemisphereLight?:boolean;isDirectionalLight?:boolean;isPointLight?:boolean;isSpotLight?:boolean;isRectAreaLight?:boolean;target?:Object3D};
   if(light.isLight){
    if(light.intensity>0&&(light.isAmbientLight||light.isHemisphereLight))ambient.push(light);
    if(light.intensity>0&&(light.isDirectionalLight||light.isPointLight||light.isSpotLight||light.isRectAreaLight)){
     const clone=light.clone(false);place(light,clone);world.add(clone);
     if(light.target&&clone.target){light.target.updateWorldMatrix(true,false);place(light.target,clone.target);world.add(clone.target);}
    }return;
   }
   const mesh=o as Mesh;if(!mesh.isMesh||!mesh.geometry?.getAttribute("position"))return;
   const src=Array.isArray(mesh.material)?mesh.material:[mesh.material];if(!src.some(traceVisible))return;
   if((mesh as Mesh&{isBatchedMesh?:boolean}).isBatchedMesh)throw Error("This batch format is not supported for still capture.");
   const inst=mesh as InstancedMesh;
   if(inst.isInstancedMesh&&inst.count===0)return;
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
  });
  if(!meshCount)throw Error("No visible geometry to trace.");
  if(!world.environment&&(sky=traceAmbientSky(ambient))){
   world.environment=sky;world.environmentIntensity=1;
   if(!world.background)world.background=sky;
  }
  world.updateMatrixWorld(true);
  return {world,dispose,triangles,meshCount,instanceCount:count};
 }catch(e){dispose();throw e;}
}
