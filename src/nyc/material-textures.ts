import * as THREE from "three";
import {coarseOpenings,coarseMasonryTiling,ATLAS_BAYS,type SkinKind} from "./facade-architecture/coarse.ts";
import {bakeFacadePbr,coarseDressing,PBR_MASONRY_RESOLUTION,PBR_GLASS_RESOLUTION} from "./facade-architecture/pbr-atlas.ts";

// Deterministic procedural texture painting only. Material assignment,
// asynchronous CC0 publication, shader ownership and retirement live in materials.ts.
type Painter=(ctx:CanvasRenderingContext2D,w:number,h:number)=>void;
function texture(w:number,h:number,paint:Painter,repeat=true){
  const canvas=document.createElement("canvas");canvas.width=w;canvas.height=h;
  // PBR baking and overview mips read these pixels back. A GPU canvas
  // can otherwise block on unrelated draws queued by the room renderer.
  const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)throw Error("Canvas texture unavailable.");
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
function tileMasonry(ctx:CanvasRenderingContext2D,image:HTMLImageElement,w:number,h:number,span:number,kind:SkinKind){
  const {columns,rows,phase}=coarseMasonryTiling(kind,span),dx=w/columns,dy=h/rows;
  for(let y=0;y<=rows;y++)for(let x=0;x<=columns;x++)ctx.drawImage(image,(x-phase)*dx,(y-phase)*dy,dx,dy);
}
export function facade(kind:"brick"|"stone"|"glass",variant=0,baseImage?:HTMLImageElement,span=1.4){
  return texture(768,768,(ctx,w,h)=>{
    ctx.scale(3,3);w/=3;h/=3;
    const isGlass=kind==="glass",isBrick=kind==="brick";
    const rng=random((isGlass?88:isBrick?172:109)+variant*39);
    ctx.fillStyle=isGlass?(variant?"#869699":"#467083"):isBrick?(variant?"#aa795e":"#915c46"):(variant?"#aaa69a":"#b5ab91");ctx.fillRect(0,0,w,h);
    if(!isGlass&&baseImage){
      tileMasonry(ctx,baseImage,w,h,span,kind);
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
export function facadeLights(kind:"brick"|"stone"|"glass",variant:number){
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
export function poolTexture(){
  return texture(128,128,(ctx,w,h)=>{
    const gr=ctx.createRadialGradient(w/2,h/2,0,w/2,h/2,w*.5);
    gr.addColorStop(0,"rgba(255,210,147,.55)");gr.addColorStop(.36,"rgba(255,193,120,.22)");gr.addColorStop(1,"rgba(255,190,100,0)");
    ctx.fillStyle=gr;ctx.fillRect(0,0,w,h);
  },false);
}
export function facadeRelief(kind:"brick"|"stone",variant:number){
  return dataTexture(512,512,(ctx,w,h)=>{
    ctx.scale(2,2);w/=2;h/=2;ctx.fillStyle="#8a8a8a";ctx.fillRect(0,0,w,h);
    if(kind==="brick"){ctx.fillStyle="#575757";for(let y=0;y<h;y+=8){ctx.fillRect(0,y,w,.9);for(let x=-16;x<w;x+=32)ctx.fillRect(x+(y%16?16:0),y,.8,8)}}
    else{ctx.fillStyle="#737373";for(let y=0;y<h;y+=32)ctx.fillRect(0,y,w,.8);for(let x=0;x<w;x+=64)ctx.fillRect(x,0,.8,h)}
    grain(ctx,w,h,392+variant,6500,.09);
    for(const {x:xx,y:yy,w:ww,h:hh} of coarseOpenings(kind,variant)){
      ctx.fillStyle="#bdbdbd";ctx.fillRect(xx-1.5,yy-1.5,ww+3,hh+3);
      ctx.fillStyle="#383838";ctx.fillRect(xx,yy,ww,hh);
      ctx.fillStyle="#a5a5a5";if(!variant)ctx.fillRect(xx+ww*.5-.65,yy,1.3,hh);
      if(variant)ctx.fillRect(xx,yy+hh*.58,ww,1.3);
      ctx.fillRect(xx-1.8,yy+hh+.5,ww+3.6,1.9);
    }
  });
}
export function facadePbrMaps(kind:SkinKind,variant:number,span:number,photoNormal?:HTMLImageElement,photoArm?:HTMLImageElement,roughOnly=false){
  const size=kind==="glass"?PBR_GLASS_RESOLUTION:PBR_MASONRY_RESOLUTION;
  const base=(photo:HTMLImageElement|undefined,fill:string)=>dataTexture(size,size,(ctx,w,h)=>{
    if(photo)tileMasonry(ctx,photo,w,h,span,kind);else{ctx.fillStyle=fill;ctx.fillRect(0,0,w,h)}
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
export function facadeMask(kind:SkinKind,variant:number){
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
export function surfaceRelief(seed:number,lines=false){
  return dataTexture(256,256,(ctx,w,h)=>{
    ctx.fillStyle="#888888";ctx.fillRect(0,0,w,h);grain(ctx,w,h,seed,18000,.14);
    if(lines){ctx.strokeStyle="#363636";ctx.lineWidth=1.2;ctx.strokeRect(0,0,w,h);ctx.strokeRect(w/2,0,w/2,h)}
  });
}
export function surface(color:string,seed:number,lines=false){
  return texture(256,256,(ctx,w,h)=>{
    ctx.fillStyle=color;ctx.fillRect(0,0,w,h);grain(ctx,w,h,seed,22000,.065);
    if(lines){ctx.strokeStyle="#333c4150";ctx.lineWidth=2;ctx.strokeRect(0,0,w,h);ctx.strokeRect(w/2,0,w/2,h)}
  });
}
export function masonry(color:string,seed:number){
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
export function waterTexture(){
  return texture(256,256,(ctx,w,h)=>{
    ctx.fillStyle="#468694";ctx.fillRect(0,0,w,h);const rng=random(219);
    for(let i=0;i<1400;i++){ctx.strokeStyle=i%3===0?"#a2c3cc25":"#244a5b35";ctx.lineWidth=.7+rng();const x=rng()*w,y=rng()*h;ctx.beginPath();ctx.moveTo(x,y);ctx.lineTo(x+4+rng()*22,y+(rng()-.5)*1.8);ctx.stroke()}
  });
}
