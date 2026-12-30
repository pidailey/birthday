import {finishBuild} from "../rooms/build-steps.ts";
import {collectDeferredSurfaceFallbacks,releaseReplacedSurface,surfaceFallback} from "./texture-lifecycle.ts";
import {turfMaterial} from "./park-grass.ts";
import {activateBrickRelief,brickWalls} from "./brick-relief.ts";
import {createOctagonalSurfaceMaterials} from "./street-furniture/octagonal-lamp.ts";
import {alloyMaterial} from "./alloy-finish.ts";
import {finishStreet} from "./street-materials.ts";
import {paving,buildingSkin} from "./pavement.ts";
import {riverSurface} from "./river-surface.ts";
import {glazing} from "./facade-glazing.ts";
import * as THREE from "three";
import {createTreeDetailMaterials} from "./tree-detail.ts";
import {nearPbrMaterial} from "./near-pbr.ts";
import {installPackedMasonry} from "./facade-architecture/pbr-atlas.ts";
import {facade,facadeLights,facadeRelief,facadePbrMaps,facadeMask,poolTexture,surfaceRelief,surface,masonry,waterTexture} from "./material-textures.ts";
import {MATERIAL_SPAN_METRES} from "./material-scale.ts";
import {MeshStandardNodeMaterial} from "three/webgpu";
import {createFacadeWeather,installExteriorFilm,registerFacadeWeather} from "./city-wet-material-node.ts";
const cc0Base=()=>import.meta.env.BASE_URL+"nyc-data/textures/";
function exactImage(file:string):Promise<HTMLImageElement>{
  return new Promise((resolve,reject)=>{const i=new Image();i.onload=()=>resolve(i);i.onerror=()=>reject(Error("CC0 texture unavailable"));i.src=cc0Base()+file;});
}
const imageAsset=(path:string)=>exactImage(path+".jpg");
async function masonryArm(asset:string,roughFile:string){
  try{return {image:await exactImage("masonry/"+asset+"_arm.webp"),packed:true}}catch{
    return {image:await exactImage(roughFile),packed:false};
  }
}
function cc0Texture(i:HTMLImageElement,color:boolean){
  const t=new THREE.Texture(i);t.colorSpace=color?THREE.SRGBColorSpace:THREE.NoColorSpace;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=4;t.needsUpdate=true;return t;
}
async function applySurfaceMaterial(mat:THREE.MeshStandardMaterial|ReturnType<ReturnType<typeof paving>>,asset:string,sharedBump:boolean,packed=false){
  try{const [diff,nor,rough]=await Promise.all([imageAsset(asset+"_diff"),imageAsset(asset+"_nor_gl"),packed?masonryArm(asset,asset+"_rough.jpg"):imageAsset(asset+"_rough").then(image=>({image,packed:false}))]);
    if(mat.userData.cityDisposed)return;
    const map=cc0Texture(diff,true),normalMap=cc0Texture(nor,false),roughnessMap=cc0Texture(rough.image,false),prior=surfaceFallback(mat);
    mat.map=map;mat.normalMap=normalMap;mat.roughnessMap=roughnessMap;
    // Three's materialNormal uses a normal map in preference to bump. The
    // old procedural bump is no longer sampled once all three maps arrive.
    mat.normalScale.set(.75,.75);
    if(rough.packed){installPackedMasonry(mat,normalMap,roughnessMap,.65);mat.userData.packedMasonry=true}
    mat.bumpMap=null;mat.userData.cc0Source=asset;mat.needsUpdate=true;
    releaseReplacedSurface(mat,prior,sharedBump?"shared-bump":"exclusive");
    void activateBrickRelief(mat);
  }catch{/* Authored local procedural fallback remains. */}
}
async function applyFacadeMaterial(mat:ReturnType<typeof buildingSkin>,asset:string,kind:"brick"|"stone",variant:number,span:number){
  try{
    const suffix=kind==="stone"?"_512":"",ext=kind==="stone"?".png":".jpg";
    const [diff,nor,armImage]=await Promise.all([exactImage(asset+"_diff"+suffix+".jpg"),exactImage(asset+"_nor_gl"+suffix+ext),masonryArm(asset,asset+"_rough"+suffix+ext)]);
    if(mat.userData.cityDisposed)return;
    // Keep source systems atomic: after all three maps have decoded, retire
    // the original procedural fallback and publish the aligned PBR carriers.
    const replacement=facade(kind,variant,diff,span),{normal,arm}=facadePbrMaps(kind,variant,span,nor,armImage.image,!armImage.packed),prior=surfaceFallback(mat);
    mat.map=replacement;installPackedMasonry(mat,normal,arm,.68);mat.userData.cc0Source=asset;mat.userData.packedMasonry=armImage.packed;
    releaseReplacedSurface(mat,prior,"exclusive");
  }catch{/* Authored local procedural fallback remains. */}
}
export function createCityMaterials(){return finishBuild(cityMaterialSteps())}

// Prepare the same material inventory in order, yielding between independent
// canvas batches. No partial material set is exposed to CityWorld.
export function* cityMaterialSteps(){
  const pavement=paving(),weather=createFacadeWeather();
  const standard=(map:THREE.Texture,color=0xffffff,roughness=.83,metalness=0,vertexColors=false)=>new THREE.MeshStandardMaterial({map,color,roughness,metalness,vertexColors,side:THREE.DoubleSide});
  const facadeMaterial=(kind:"brick"|"stone"|"glass",variant:number)=>{
    const map=facade(kind,variant),mat=buildingSkin(map,kind==="glass",facadeMask(kind,variant),weather,kind==="brick"?"masonry":kind==="stone"&&variant===1?"concrete":kind);
    if(kind==="glass"){
      // Two 256px data maps replace the previous 512px fallback bump map;
      // metal-framed façades gain real bevel normals with lower residency.
      const {normal,arm}=facadePbrMaps(kind,variant,1);installPackedMasonry(mat,normal,arm,.65,.35);
      mat.userData.packedFacadePbr=true;
    }else{mat.bumpMap=facadeRelief(kind,variant);mat.bumpScale=.045}
    mat.emissiveMap=facadeLights(kind,variant);mat.emissive.setHex(0xffffff);mat.emissiveIntensity=0;return mat;
  };
  const closeStandard=(color:number,roughness=.8,metalness=0)=>new THREE.MeshStandardMaterial({color,roughness,metalness,vertexColors:true,side:THREE.DoubleSide});
  const solid=(color:string,seed:number)=>standard(masonry(color,seed),0xffffff,.86,0,true);
  // Node standard uses the same authored standard material fields, including
  // the optional demand-loaded PBR maps shared with the existing adapter.
  const wetSolid=(color:string,seed:number)=>new MeshStandardNodeMaterial({map:masonry(color,seed),color:0xffffff,roughness:.86,metalness:0,vertexColors:true,side:THREE.DoubleSide}) as unknown as THREE.MeshStandardMaterial & MeshStandardNodeMaterial;
  const makeBrick=brickWalls();
  const nearBrick=(id:Parameters<typeof makeBrick>[0],color:string,seed:number)=>makeBrick(id,{map:masonry(color,seed),color:0xffffff,roughness:.86,metalness:0,vertexColors:true,side:THREE.DoubleSide});
  const streetLamp=createOctagonalSurfaceMaterials();
  yield;
  const lampsAndTrees={
    streetLampGalvanized:streetLamp.galvanized,streetLampHousing:streetLamp.housing,streetLampOptic:streetLamp.optic,
    ...createTreeDetailMaterials(),
  };
  yield;
  const brickSet={
    closeFactory:nearBrick("factory_brick","#a2644d",417),closeBuff:nearBrick("brick_wall_10","#b5987b",419),
    closeBrick:nearBrick("red_brick","#9a6652",422),closeBrick2:nearBrick("brown_brick_02","#9b7661",423),closeStone:wetSolid("#b6aea0",424),
  };
  yield;
  const trimSet={
    closeTrim:solid("#c7bfb0",425),closeMetal:alloyMaterial("rolled"),
    closePlaster:solid("#bcb6a9",430),closeShutter:solid("#8d9292",431),
    closeGlass:glazing(false,weather),closeLit:glazing(true,weather),
    closeRecess:closeStandard(0x383532,.95),closeWood:solid("#70513d",429),
  };
  yield;
  const brickFronts={
    brick:facadeMaterial("brick",0),brick2:facadeMaterial("brick",1),
  };
  yield;
  const stoneFronts={
    stone:facadeMaterial("stone",0),stone2:facadeMaterial("stone",1),
  };
  yield;
  const glassFronts={
    glass:facadeMaterial("glass",0),glass2:facadeMaterial("glass",1),
  };
  yield;
  const roofSet={
    roof:new MeshStandardNodeMaterial({map:surface("#73746e",42),color:0xffffff,roughness:.88,metalness:0,vertexColors:true,side:THREE.DoubleSide}) as unknown as THREE.MeshStandardMaterial & MeshStandardNodeMaterial,
    ground:standard(surface("#a5a39b",135),0xffffff,.95),
    park:standard(surface("#527c42",29),0xffffff,.95),
  };
  yield;
  const pavementSet={
    road:pavement(surface("#3b4146",83),true),
    walkway:pavement(surface("#b5b3a7",239,true)),
    driveway:pavement(surface("#a4a69b",245,true)),
  };
  yield;
  const furniture={
    contact:new THREE.MeshBasicMaterial({color:0x41382e,transparent:true,opacity:.72,vertexColors:true,depthWrite:false,side:THREE.DoubleSide}),
    stripe:new THREE.MeshStandardMaterial({color:0xece6ce,roughness:.9,side:THREE.DoubleSide}),
    streetLampGlow:new THREE.MeshBasicMaterial({color:0xffd8a2,visible:false}),
    streetLightPool:new THREE.MeshBasicMaterial({map:poolTexture(),transparent:true,opacity:.55,depthWrite:false,side:THREE.DoubleSide,visible:false}),
    parkTurf:turfMaterial(),streetIron:alloyMaterial("cast"),
    streetDetail:new THREE.MeshStandardMaterial({color:0xffffff,roughness:.88,metalness:0,vertexColors:true,side:THREE.DoubleSide}),
    rockTrim:new THREE.MeshStandardMaterial({color:0xa9a397,roughness:.88}),
    darkTrim:new THREE.MeshStandardMaterial({color:0x414a4f,roughness:.57,metalness:.12}),
    curb:new THREE.MeshStandardMaterial({color:0xb9b7a9,roughness:.9,side:THREE.DoubleSide}),
    bridge:new THREE.MeshStandardMaterial({color:0x66717a,roughness:.64,side:THREE.DoubleSide}),
    railing:new THREE.MeshStandardMaterial({color:0x505558,roughness:.36,metalness:.69,side:THREE.DoubleSide}),
    trunk:new THREE.MeshStandardMaterial({color:0x665645,roughness:1}),
    foliage:new THREE.MeshStandardMaterial({color:0xffffff,roughness:.95,vertexColors:false}),
    far:new THREE.MeshStandardMaterial({color:0xffffff,roughness:.94,vertexColors:false}),
    water:riverSurface(waterTexture()),
  };
  yield;
  const m={...lampsAndTrees,...brickSet,...trimSet,...brickFronts,...stoneFronts,...glassFronts,...roofSet,...pavementSet,...furniture};
  m.closeBrick.bumpMap=surfaceRelief(422);m.closeBrick.bumpScale=.04;
  m.closeBrick2.bumpMap=surfaceRelief(423);m.closeBrick2.bumpScale=.04;
  m.closeStone.bumpMap=surfaceRelief(424);m.closeStone.bumpScale=.028;
  m.closeTrim.bumpMap=surfaceRelief(425);m.closeTrim.bumpScale=.014;
  m.closeLit.emissive.setHex(0xffd3a0);m.closeLit.emissiveIntensity=0;
  for(const land of [m.ground,m.park,m.road,m.walkway,m.driveway,m.bridge])land.userData.planarLand=true;
  m.water.map!.repeat.set(120,120);
  yield;
  m.road.bumpMap=surfaceRelief(83);m.road.bumpScale=.032;
  m.walkway.bumpMap=surfaceRelief(239,true);m.walkway.bumpScale=.018;
  m.driveway.bumpMap=m.walkway.bumpMap;m.driveway.bumpScale=.018;
  m.rockTrim.bumpMap=surfaceRelief(42);m.rockTrim.bumpScale=.028;
  // Genuine CC0 physical maps enhance the authored facades and street
  // surfaces without any remote runtime requests. The window layouts remain
  // original procedural designs, not real photographed NYC elevations.
  void applySurfaceMaterial(m.road,"asphalt_floor",false);
  void applySurfaceMaterial(m.walkway,"concrete_pavement_02",true);
  void applyFacadeMaterial(m.brick,"red_brick","brick",0,MATERIAL_SPAN_METRES.redBrick);
  void applyFacadeMaterial(m.brick2,"brown_brick_02","brick",1,MATERIAL_SPAN_METRES.brownBrick);
  void applyFacadeMaterial(m.stone,"sandstone_blocks_04","stone",0,3);
  void applyFacadeMaterial(m.stone2,"concrete_wall_008","stone",1,2.7100000381469727);
  const closeAshlar=nearPbrMaterial(m.closeStone),closeConcrete=nearPbrMaterial(m.closeStone);
  for(const material of [m.closeBrick,m.closeBrick2,m.closeFactory,m.closeBuff])installExteriorFilm(material,weather,"masonry");
  installExteriorFilm(m.closeStone,weather,"stone");installExteriorFilm(m.roof,weather,"roof");
  if(closeAshlar instanceof MeshStandardNodeMaterial)installExteriorFilm(closeAshlar,weather,"stone");
  if(closeConcrete instanceof MeshStandardNodeMaterial)installExteriorFilm(closeConcrete,weather,"concrete");
  registerFacadeWeather(m.brick,weather);
  return {...m,closeAshlar,closeConcrete};
}
export type CityMaterials=ReturnType<typeof createCityMaterials>;
const realisticPrepared=new WeakSet<CityMaterials>();
export function prepareRealismMaterials(m:CityMaterials,mobile=false){
  if(realisticPrepared.has(m))return;realisticPrepared.add(m);finishStreet(m,mobile);
  // Reuse the same verified local CC0 brick sources. Their original maps
  // are loaded after startup, with a procedural fallback.
  void applySurfaceMaterial(m.closeBrick,"red_brick",false,true);
  void applySurfaceMaterial(m.closeBrick2,"brown_brick_02",false,true);
}
export function disposeMaterials(materials:CityMaterials){
  const textures=new Set<THREE.Texture>();
  for(const m of Object.values(materials)){m.userData.cityDisposed=true;collectDeferredSurfaceFallbacks(m,textures);if("map" in m&&m.map)textures.add(m.map);if("bumpMap" in m&&m.bumpMap)textures.add(m.bumpMap);if("emissiveMap" in m&&m.emissiveMap)textures.add(m.emissiveMap);if("alphaMap" in m&&m.alphaMap)textures.add(m.alphaMap);if("normalMap" in m&&m.normalMap)textures.add(m.normalMap);if("roughnessMap" in m&&m.roughnessMap)textures.add(m.roughnessMap);m.dispose()}
  for(const t of textures)t.dispose();
}
