import {collectDeferredSurfaceFallbacks,releaseReplacedSurface,surfaceFallback} from "./texture-lifecycle.ts";
import {turfMaterial} from "./park-grass.ts";
import {activateBrickRelief,brickWalls} from "./brick-relief.ts";
import {alloyMaterial} from "./alloy-finish.ts";
import {finishStreet} from "./street-materials.ts";
import {paving,buildingSkin} from "./pavement.ts";
import {riverSurface} from "./river-surface.ts";
import {glazing} from "./facade-glazing.ts";
import * as THREE from "three";
import {createTreeDetailMaterials} from "./tree-detail.ts";
import {nearPbrMaterial} from "./near-pbr.ts";
import {coarseOpenings,ATLAS_BAYS,type SkinKind} from "./facade-architecture/coarse.ts";
import {bakeFacadePbr,coarseDressing,installPackedMasonry,PBR_MASONRY_RESOLUTION,PBR_GLASS_RESOLUTION} from "./facade-architecture/pbr-atlas.ts";
import {MATERIAL_SPAN_METRES} from "./material-scale.ts";
type Painter=(ctx:CanvasRenderingContext2D,w:number,h:number)=>void;
function texture(w:number,h:number,paint:Painter,repeat=true){
  const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
  const ctx=canvas.getContext("2d");if(!ctx)throw Error("Canvas texture unavailable.");
  paint(ctx,w,h);
  const t=new THREE.CanvasTexture(canvas);t.userData.traceSafeProcedural=true;t.colorSpace=THREE.SRGBColorSpace;
  if(repeat){t.wrapS=THREE.RepeatWrapping;t.wrapT=THREE.RepeatWrapping}
  t.anisotropy=4;return t;
}
function random(seed:number){let t=seed>>>0;return()=>{t=(Math.imul(t,1664525)+1013904223)>>>0;return t/4294967296};}
function grain(ctx:CanvasRenderingContext2D,w:number,h:number,seed:number,density:number,alpha:number){
  const rng=random(seed);
  for(let i=0;i<density;i++){
    ctx.fillStyle=rng()>.5?"rgba(255,255,255,"+alpha+")":"rgba(0,0,0,"+alpha+")";
    ctx.fillRect(Math.floor(rng()*w),Math.floor(rng()*h),1+rng()*2,1+rng()*3);
  }
}
function tileMasonry(ctx:CanvasRenderingContext2D,image:HTMLImageElement,w:number,h:number,span:number){
  // Four illustrative bays/floors per atlas; the photo texture retains its
  // approximate documented metres rather than painting giant mortar joints.
  const dx=w*span/(ATLAS_BAYS*2.3),dy=h*span/(ATLAS_BAYS*3.3);
  for(let y=0;y<h;y+=dy)for(let x=0;x<w;x+=dx)ctx.drawImage(image,x,y,dx,dy);
}
function facade(kind:"brick"|"stone"|"glass",variant=0,baseImage?:HTMLImageElement,span=1.4){
  return texture(768,768,(ctx,w,h)=>{
    ctx.scale(3,3);w/=3;h/=3;
    const isGlass=kind==="glass",isBrick=kind==="brick";
    const rng=random((isGlass?88:isBrick?172:109)+variant*39);
    ctx.fillStyle=isGlass?(variant?"#869699":"#467083"):isBrick?(variant?"#aa795e":"#915c46"):(variant?"#aaa69a":"#b5ab91");ctx.fillRect(0,0,w,h);
    if(!isGlass&&baseImage){
      tileMasonry(ctx,baseImage,w,h,span);
    }else if(isBrick){
      for(let y=0;y<h;y+=8){
        for(let x=-16;x<w;x+=32){
          const v=.8+rng()*.25;ctx.fillStyle="rgb("+Math.floor((variant?168:153)*v)+","+Math.floor((variant?115:94)*v)+","+Math.floor((variant?92:71)*v)+")";
          ctx.fillRect(x+(y%16?16:0)+.5,y+.5,31,7);
        }
      }
    }else if(!isGlass){
      for(let y=0;y<h;y+=32){ctx.strokeStyle="#716b6144";ctx.lineWidth=1;ctx.beginPath();ctx.moveTo(0,y);ctx.lineTo(w,y);ctx.stroke()}
      for(let x=0;x<w;x+=64){ctx.strokeStyle="#8a857755";ctx.strokeRect(x,0,64,h)}
    }
    // A licensed photo already carries real surface texture; only the fallback
    // needs the original authored grain. Do not overlay synthetic noise.
    if(!baseImage&&!isGlass)grain(ctx,w,h,75+variant*11,10000,.06);
    for(const opening of coarseOpenings(kind,variant)){
      const {x:xx,y:yy,w:ww,h:hh,seed}=opening,{blind,curtain}=coarseDressing(kind,opening);
      const tone=isGlass?"#59676e":kind==="brick"?"#8a7d6c":"#a6a093",frame=isGlass?"#3d4b52":kind==="brick"?"#675d52":"#777972";
      // Local runoff below sills, not uniformly repeated noise or a fog filter.
      if(!isGlass&&seed>.56){
        const drip=ctx.createLinearGradient(xx,yy+hh,xx,yy+hh+9+seed*3);drip.addColorStop(0,"#4b41351f");drip.addColorStop(1,"#4b413500");
        ctx.fillStyle=drip;ctx.fillRect(xx-.8,yy+hh,ww+1.6,9+seed*3);
      }
      ctx.fillStyle=tone;ctx.fillRect(xx-1.7,yy-1.7,ww+3.4,hh+3.4);
      ctx.fillStyle=frame;ctx.fillRect(xx-.7,yy-.7,ww+1.4,hh+1.4);
      // Neutral interior carrier, not a painted fake reflection of a street.
      // The actual shared sky probe now supplies environment highlights.
      const grad=ctx.createLinearGradient(xx,yy,xx+ww*.15,yy+hh),light=seed>.46;
      grad.addColorStop(0,light?"#a2b2bd":"#8699a8");grad.addColorStop(.46,light?"#99aab8":"#7c909e");
      grad.addColorStop(1,light?"#8196a4":"#647b89");ctx.fillStyle=grad;ctx.fillRect(xx,yy,ww,hh);
      if(blind>0){
        const drop=hh*blind;
        ctx.fillStyle=seed>.6?"#e1ded3e8":seed>.25?"#d2d2c8df":"#c5c8c2b5";ctx.fillRect(xx+.8,yy+.8,ww-1.6,drop);
        ctx.fillStyle="#686c6955";for(let k=3;k<drop;k+=2.5)ctx.fillRect(xx+1,yy+k,ww-2,.45);
        ctx.fillStyle="#c9c6b7";ctx.fillRect(xx+1,yy+drop-.4,ww-2,.75);
      }else if(curtain>0){
        ctx.fillStyle="#cfc3afbb";ctx.fillRect(xx+.8,yy+.8,ww*curtain,hh-1.6);ctx.fillRect(xx+ww*(1-curtain)-.8,yy+.8,ww*curtain,hh-1.6);
        ctx.fillStyle="#716c6155";for(let i=2;i<ww*curtain;i+=2.3){ctx.fillRect(xx+i,yy+1,.5,hh-2);ctx.fillRect(xx+ww-i,yy+1,.5,hh-2)}
      }
      // The normal/AO atlas supplies directional bevel shading. Keep these
      // albedo lines subtle, instead of baking thick black shadow borders.
      ctx.strokeStyle="#d3d6d15a";ctx.lineWidth=.42;ctx.strokeRect(xx+.52,yy+.52,ww-1.04,hh-1.04);
      ctx.fillStyle=frame;if(isGlass||variant===0)ctx.fillRect(xx+ww*.50-.65,yy,1.3,hh);
      if(!isGlass&&variant)ctx.fillRect(xx,yy+hh*.58,ww,1.3);
      if(!isGlass){ctx.fillStyle=kind==="stone"?"#beb6a7":"#c4b39d";ctx.fillRect(xx-1.8,yy+hh+.5,ww+3.6,1.9)}
    }
    if(isGlass)for(let i=0;i<ATLAS_BAYS;i++){ctx.fillStyle="#48585cee";ctx.fillRect(0,(i+1)*h/ATLAS_BAYS-1.5,w,2)}
  });
}
function dataTexture(w:number,h:number,paint:Painter){
  const t=texture(w,h,paint);t.colorSpace=THREE.NoColorSpace;return t;
}
function facadeLights(kind:"brick"|"stone"|"glass",variant:number){
  return texture(512,512,(ctx,w,h)=>{
    ctx.scale(2,2);w/=2;h/=2;ctx.fillStyle="#000000";ctx.fillRect(0,0,w,h);
    const r=random(1302+variant*17+(kind==="glass"?41:kind==="stone"?25:0));const glass=kind==="glass";
    for(const {x:xx,y:yy,w:ww,h:hh,shade,seed} of coarseOpenings(kind,variant)){
      if(r()<.20||shade>.76)continue;
      const warm=seed>.23,g=ctx.createLinearGradient(xx,yy,xx,yy+hh);
      g.addColorStop(0,warm?"#ffd19a":"#c4d9ed");g.addColorStop(.6,warm?"#8c673a":"#6e899e");g.addColorStop(1,"#27251f");
      ctx.fillStyle=g;ctx.fillRect(xx+.7,yy+.7,ww-1.4,hh-1.4);
      ctx.fillStyle="#171614";if(glass||!variant)ctx.fillRect(xx+ww*.5-.65,yy,1.3,hh);
      if(r()>.55){ctx.fillStyle="#1a1715";ctx.fillRect(xx+ww*.65,yy+hh*.43,ww*.23,hh*.56)}
    }
  });
}
function poolTexture(){
  return texture(128,128,(ctx,w,h)=>{
    const gr=ctx.createRadialGradient(w/2,h/2,0,w/2,h/2,w*.5);
    gr.addColorStop(0,"rgba(255,210,147,.55)");gr.addColorStop(.36,"rgba(255,193,120,.22)");gr.addColorStop(1,"rgba(255,190,100,0)");
    ctx.fillStyle=gr;ctx.fillRect(0,0,w,h);
  },false);
}
function facadeRelief(kind:"brick"|"stone"|"glass",variant:number){
  return dataTexture(512,512,(ctx,w,h)=>{
    ctx.scale(2,2);w/=2;h/=2;ctx.fillStyle="#8a8a8a";ctx.fillRect(0,0,w,h);
    if(kind==="brick"){ctx.fillStyle="#575757";for(let y=0;y<h;y+=8){ctx.fillRect(0,y,w,.9);for(let x=-16;x<w;x+=32)ctx.fillRect(x+(y%16?16:0),y,.8,8)}}
    else if(kind==="stone"){ctx.fillStyle="#737373";for(let y=0;y<h;y+=32)ctx.fillRect(0,y,w,.8);for(let x=0;x<w;x+=64)ctx.fillRect(x,0,.8,h)}
    grain(ctx,w,h,392+variant,6500,.09);
    for(const {x:xx,y:yy,w:ww,h:hh} of coarseOpenings(kind,variant)){
      ctx.fillStyle="#bdbdbd";ctx.fillRect(xx-1.5,yy-1.5,ww+3,hh+3);
      ctx.fillStyle="#383838";ctx.fillRect(xx,yy,ww,hh);
      ctx.fillStyle="#a5a5a5";if(!variant||kind==="glass")ctx.fillRect(xx+ww*.5-.65,yy,1.3,hh);
      if(kind!=="glass"&&variant)ctx.fillRect(xx,yy+hh*.58,ww,1.3);
      if(kind!=="glass")ctx.fillRect(xx-1.8,yy+hh+.5,ww+3.6,1.9);
    }
  });
}
function facadePbrMaps(kind:SkinKind,variant:number,span:number,photoNormal?:HTMLImageElement,photoArm?:HTMLImageElement,roughOnly=false){
  const size=kind==="glass"?PBR_GLASS_RESOLUTION:PBR_MASONRY_RESOLUTION;
  const base=(photo:HTMLImageElement|undefined,fill:string)=>dataTexture(size,size,(ctx,w,h)=>{
    if(photo)tileMasonry(ctx,photo,w,h,span);else{ctx.fillStyle=fill;ctx.fillRect(0,0,w,h)}
  });
  const normal=base(photoNormal,"rgb(128,128,255)"),arm=base(photoArm,"rgb(255,145,0)");
  const nc=(normal.image as HTMLCanvasElement).getContext("2d")!,ac=(arm.image as HTMLCanvasElement).getContext("2d")!;
  const n=nc.getImageData(0,0,size,size),a=ac.getImageData(0,0,size,size);
  // If only the previous grayscale roughness file is available, preserve it
  // without mistaking roughness for photographed occlusion or metallic data.
  if(roughOnly)for(let i=0;i<a.data.length;i+=4){a.data[i]=255;a.data[i+2]=0}
  bakeFacadePbr(n.data,a.data,size,kind,variant);nc.putImageData(n,0,0);ac.putImageData(a,0,0);
  normal.needsUpdate=arm.needsUpdate=true;
  return {normal,arm};
}
function facadeMask(kind:SkinKind,variant:number){
  return dataTexture(256,256,(ctx,w,h)=>{
    ctx.fillStyle="#000000";ctx.fillRect(0,0,w,h);
    for(const o of coarseOpenings(kind,variant)){
      const {x,y,w,h}=o,{blind,curtain}=coarseDressing(kind,o);
      ctx.fillStyle="#ffffff";ctx.fillRect(x+.65,y+.65,w-1.3,h-1.3);
      // Only the covered portions lower the reflection carrier weight.
      ctx.fillStyle="#aaffaa";
      if(blind>0)ctx.fillRect(x+.8,y+.8,w-1.6,h*blind);
      else if(curtain>0){ctx.fillRect(x+.8,y+.8,w*curtain,h-1.6);ctx.fillRect(x+w*(1-curtain)-.8,y+.8,w*curtain,h-1.6)}
      ctx.fillStyle="#000000";
      if(kind==="glass"||!variant)ctx.fillRect(x+w*.5-.65,y,1.3,h);
      if(kind!=="glass"&&variant)ctx.fillRect(x,y+h*.58,w,1.3);
    }
  });
}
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
function surfaceRelief(seed:number,lines=false){
  return dataTexture(256,256,(ctx,w,h)=>{
    ctx.fillStyle="#888888";ctx.fillRect(0,0,w,h);grain(ctx,w,h,seed,18000,.14);
    if(lines){ctx.strokeStyle="#363636";ctx.lineWidth=1.2;ctx.strokeRect(0,0,w,h);ctx.strokeRect(w/2,0,w/2,h)}
  });
}
function surface(color:string,seed:number,lines=false){
  return texture(256,256,(ctx,w,h)=>{
    ctx.fillStyle=color;ctx.fillRect(0,0,w,h);grain(ctx,w,h,seed,22000,.065);
    if(lines){ctx.strokeStyle="#333c4150";ctx.lineWidth=2;ctx.strokeRect(0,0,w,h);ctx.strokeRect(w/2,0,w/2,h)}
  });
}
function masonry(color:string,seed:number){
  return texture(256,256,(ctx,w,h)=>{
    const rng=random(seed);
    ctx.fillStyle=color;ctx.fillRect(0,0,w,h);
    grain(ctx,w,h,seed,17000,.08);
    if(seed===429){
      for(let i=0;i<190;i++){
        ctx.fillStyle=i%3?"#27160f2a":"#cc9a692b";
        ctx.fillRect(w*rng(),h*rng(),.25+rng(),15+112*rng());
      }
      return;
    }
    if(seed!==424)return;
    // Staggered cut-stone joints and faint runoff below each bed.
    for(let row=0;row<4;row++){
      const y=row*64;
      for(let x=(row%2)*64-128;x<w;x+=128){
        ctx.fillStyle="rgba(45,37,29,"+rng()*.11+")";ctx.fillRect(x,y,128,64);
        ctx.fillStyle="#413a3255";ctx.fillRect(x,y,128,1.4);ctx.fillRect(x,y,1.5,64);
        ctx.fillStyle="#fffae147";ctx.fillRect(x+1.5,y+1.5,126,1);
        for(let j=0;j<12;j++){ctx.fillStyle="#352c2112";ctx.fillRect(x+rng()*10,y,1+rng()*3,rng()*32)}
      }
    }
  });
}
function waterTexture(){
  return texture(256,256,(ctx,w,h)=>{
    ctx.fillStyle="#468694";ctx.fillRect(0,0,w,h);const rng=random(219);
    for(let i=0;i<1400;i++){ctx.strokeStyle=i%3===0?"#a2c3cc25":"#244a5b35";ctx.lineWidth=.7+rng();const x=rng()*w,y=rng()*h;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+4+rng()*22,y+(rng()-.5)*1.8);ctx.stroke()}
  });
}
export function createCityMaterials(){
  const pavement=paving();
  const standard=(map:THREE.Texture,color=0xffffff,roughness=.83,metalness=0,vertexColors=false)=>new THREE.MeshStandardMaterial({map,color,roughness,metalness,vertexColors,side:THREE.DoubleSide});
  const facadeMaterial=(kind:"brick"|"stone"|"glass",variant:number)=>{
    const map=facade(kind,variant),mat=buildingSkin(map,kind==="glass",facadeMask(kind,variant));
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
  const makeBrick=brickWalls();
  const nearBrick=(id:Parameters<typeof makeBrick>[0],color:string,seed:number)=>makeBrick(id,{map:masonry(color,seed),color:0xffffff,roughness:.86,metalness:0,vertexColors:true,side:THREE.DoubleSide});
  const m={
    ...createTreeDetailMaterials(),
    closeFactory:nearBrick("factory_brick","#a2644d",417),closeBuff:nearBrick("brick_wall_10","#b5987b",419),
    closeBrick:nearBrick("red_brick","#9a6652",422),closeBrick2:nearBrick("brown_brick_02","#9b7661",423),closeStone:solid("#b6aea0",424),
    closeTrim:solid("#c7bfb0",425),closeMetal:alloyMaterial("rolled"),
    closePlaster:solid("#bcb6a9",430),closeShutter:solid("#8d9292",431),
    closeGlass:glazing(false),closeLit:glazing(true),
    closeRecess:closeStandard(0x383532,.95),closeWood:solid("#70513d",429),
    brick:facadeMaterial("brick",0),brick2:facadeMaterial("brick",1),
    stone:facadeMaterial("stone",0),stone2:facadeMaterial("stone",1),
    glass:facadeMaterial("glass",0),glass2:facadeMaterial("glass",1),
    roof:standard(surface("#73746e",42),0xffffff,.88,0,true),
    ground:standard(surface("#a5a39b",135),0xffffff,.95),
    park:standard(surface("#527c42",29),0xffffff,.95),
    road:pavement(surface("#3b4146",83),true),
    walkway:pavement(surface("#b5b3a7",239,true)),
    driveway:pavement(surface("#a4a69b",245,true)),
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
  m.closeBrick.bumpMap=surfaceRelief(422);m.closeBrick.bumpScale=.04;
  m.closeBrick2.bumpMap=surfaceRelief(423);m.closeBrick2.bumpScale=.04;
  m.closeStone.bumpMap=surfaceRelief(424);m.closeStone.bumpScale=.028;
  m.closeTrim.bumpMap=surfaceRelief(425);m.closeTrim.bumpScale=.014;
  m.closeLit.emissive.setHex(0xffd3a0);m.closeLit.emissiveIntensity=0;
  for(const land of [m.ground,m.park,m.road,m.walkway,m.driveway,m.bridge])land.userData.planarLand=true;
  m.water.map!.repeat.set(120,120);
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
  return {...m,closeAshlar:nearPbrMaterial(m.closeStone),closeConcrete:nearPbrMaterial(m.closeStone)};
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
