import * as THREE from "three";
import {MeshStandardNodeMaterial} from "three/webgpu";
import {attribute,int,mix,normalGeometry,texture,uniform,uv,varying,vec2,vec3} from "three/tsl";
import type {CityMaterials} from "./materials.ts";

const kinds=["brick","brick2","stone","stone2","glass","glass2"] as const;
export const OVERVIEW_LAYER_SIZE=128;
export type OverviewSkinSource=Pick<CityMaterials,typeof kinds[number]>;
type Atlas={map:THREE.DataArrayTexture;refresh:()=>void;stale:()=>boolean};
/** Small raster mips of the actual resident atlas artwork, not an independent
 * window generator. Two array samplers and one wall material for the whole
 * city, without 6× material batches per visible tile. Layer isolation avoids
 * adjacent-rectangle mip bleed, including true WebGPU and GL2 array sampling. */
function atlas(sources:OverviewSkinSource,field:"map"|"emissiveMap"):Atlas{
 const n=OVERVIEW_LAYER_SIZE,plane=n*n*4,data=new Uint8Array(plane*kinds.length);
 const map=new THREE.DataArrayTexture(data,n,n,kinds.length);
 map.colorSpace=THREE.SRGBColorSpace;map.wrapS=map.wrapT=THREE.RepeatWrapping;map.magFilter=THREE.LinearFilter;map.minFilter=THREE.LinearMipmapLinearFilter;map.generateMipmaps=true;
 const canvas=document.createElement("canvas");canvas.width=canvas.height=n;
 const ctx=canvas.getContext("2d",{willReadFrequently:true});if(!ctx)throw Error("Distant facade canvas unavailable.");
 const last:(THREE.Texture|null|undefined)[]=[],failed=new Set<number>();let initialized=false;
 function refresh(){
  let dirty=false;
  for(let i=0;i<kinds.length;i++){
   const source=sources[kinds[i]][field];if(!source||last[i]===source)continue;
   // Resident diffuse/emission canvases are authored locally, including
   // qualified CC0 hydration; never fetch or read an unrelated image.
   const image=source.image as CanvasImageSource;
   last[i]=source;
   try{
    ctx!.setTransform(1,0,0,-1,0,n);ctx!.clearRect(0,0,n,n);ctx!.drawImage(image,0,0,n,n);
    data.set(ctx!.getImageData(0,0,n,n).data,i*plane);failed.delete(i);
    if(initialized)map.addLayerUpdate(i);dirty=true;
   }catch(error){
    // Never enter a renderer reset loop for a failed optional bitmap read.
    // After startup retain the previous verified artwork for that layer.
    if(!initialized)throw error;failed.add(i);
   }
  }
  if(dirty){map.needsUpdate=true;initialized=true}
 }
 try{refresh();if(last.filter(Boolean).length!==kinds.length)throw Error("Distant facade source unavailable.")}catch(error){map.dispose();throw error}
 return {map,refresh,stale:()=>!!failed.size};
}
export function createOverviewSkins(sources:OverviewSkinSource){
 const base=atlas(sources,"map");let glow:Atlas;
 try{glow=atlas(sources,"emissiveMap")}catch(error){base.map.dispose();throw error}
 let lastFrame:number|undefined,lastRenderer:unknown;
 const refresh=(renderer?:unknown)=>{const frame=(renderer as {info?:{frame?:number}}|undefined)?.info?.frame;
   if(frame!==undefined&&frame===lastFrame&&lastRenderer===renderer)return;lastFrame=frame;lastRenderer=renderer;base.refresh();glow.refresh()};
 const strength=uniform(0).onObjectUpdate(()=>sources.brick.emissiveIntensity);
 const raw=attribute("overviewFrame","vec2"),v=varying(vec2(raw.x.mod(4),raw.y.div(1024).sub(1)),"footprintBays");
 // Alpha is a flat integer descriptor, never exposure/transparency.
 const meta=varying(vec3(raw.x.div(4).floor().mod(256),raw.x.div(1024).floor(),attribute("color","vec4").a.mul(255).round()),"footprintChart").setInterpolation("flat");
 const phase=meta.z.mod(4),dir=meta.z.div(4).floor().mod(6),a=dir.div(2).floor(),alt=dir.mod(2),b=alt.greaterThanEqual(a).select(alt.add(1),alt);
 const coord=vec2(v.x.sub(a).div(b.sub(a)).mul(meta.x).add(phase).mul(.25),v.y);
 const layer=int(meta.z.div(24).floor()),tone=meta.y.div(8).floor().mul(.045).add(.75),warmth=meta.y.mod(8).div(7).mul(30).sub(15).div(140);
 const tint=vec3(tone.mul(warmth.add(1)),tone,tone.mul(warmth.oneMinus()));
 const wall=new MeshStandardNodeMaterial({flatShading:true,roughness:.94,side:THREE.FrontSide});
 wall.colorNode=texture(base.map,coord).depth(layer).rgb.mul(tint);
 wall.emissiveNode=texture(glow.map,coord).depth(layer).rgb.mul(strength);
 wall.name="Mapped far facades: resident skin and occupied-window atlas";
 // Conventional trace fallback remains opaque vertex-tinted footprint geometry.
 wall.userData.overviewTraceTint=true;
 const p=attribute("overviewProxy","vec4"),boxUV=uv(),isSide=normalGeometry.y.abs().lessThan(.5);
 const u=normalGeometry.x.abs().greaterThan(.5).select(p.y,p.x);
 const boxCoords=vec2(boxUV.x.mul(u),boxUV.y.mul(p.z)).mul(.25);
 const boxLayer=int(p.w);const proxy=new MeshStandardNodeMaterial({roughness:.94});
 proxy.colorNode=mix(vec3(.75),texture(base.map,boxCoords).depth(boxLayer).rgb,isSide.select(1,0));
 proxy.emissiveNode=texture(glow.map,boxCoords).depth(boxLayer).rgb.mul(strength).mul(isSide.select(1,0));
 proxy.name="Temporary skyline with mapped resident window family";
 return {wall,proxy,refresh,state:()=>base.stale()||glow.stale()?"cached":"ready",dispose(){base.map.dispose();glow.map.dispose();wall.dispose();proxy.dispose()}};
}
export type OverviewSkins=ReturnType<typeof createOverviewSkins>;

/** A browser that cannot read authored canvas pixels still receives the
 * existing footprint/extent fallback and never loses its city or gameplay. */
export function tryCreateOverviewSkins(sources:OverviewSkinSource):OverviewSkins|undefined{
 try{return createOverviewSkins(sources)}catch{return undefined}
}
