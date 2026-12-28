import * as THREE from "three";
import type {MeshStandardNodeMaterial} from "three/webgpu";
import {distanceToSegment,type Tile} from "./model.ts";
import {drawScreenArtworkPlate,screenMotion,screenBrightness,screenTextureSize} from "./times-square-art.ts";
import {TimesSquareDirectLighting,type LedDirectSource} from "./times-square-lighting.ts";
import {displayPins,approvedPin,memberPins,type DisplayPin} from "./times-square/source.ts";
import {timesSquareScreenGeometry,timesSquareBackingGeometry} from "./times-square/screen-geometry.ts";
import {makeTimesSquareScreenMaterial} from "./times-square/screen-material.ts";

// Stable public surface: implementation ownership is now split by concern.
export {displayPins,prepareTimesSquareDisplays,approvedDisplayPins,type DisplayPin} from "./times-square/source.ts";
export {timesSquareScreenGeometry,timesSquareBackingGeometry,type DisplayAttachment} from "./times-square/screen-geometry.ts";
export {makeTimesSquareScreenMaterial} from "./times-square/screen-material.ts";

type Plate={canvas:HTMLCanvasElement;ctx:CanvasRenderingContext2D;texture:THREE.CanvasTexture;index:number};
type ScreenGraph=ReturnType<typeof makeTimesSquareScreenMaterial>;
interface Active{pin:DisplayPin;mesh:THREE.Mesh<THREE.BufferGeometry,MeshStandardNodeMaterial>;back:THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;plates:[Plate,Plate];graph:ScreenGraph;center:{x:number;z:number}}
type Observation={pin:DisplayPin;tile:Tile};
type Failure={attempts:number;retryAt:number};
const TAU=Math.PI*2;
function cleanup(resources:readonly {dispose:()=>void}[],canvases:readonly HTMLCanvasElement[]){
 const errors:unknown[]=[];for(const r of resources)try{r.dispose()}catch(e){errors.push(e)}
 for(const c of canvases)try{c.width=1;c.height=1}catch(e){errors.push(e)}
 if(errors.length)console.warn("LED resource disposal error",new AggregateError(errors));
}
/** Allocate only near source-verified city screens. No network download,
 * media audio, render target or light/shadow-map allocation. Two high-res
 * local still plates, not a continuous CPU Canvas movie. */
export class TimesSquareDisplays{
 private readonly verified=new Map<string,Observation>();private readonly active=new Map<string,Active>();private readonly failed=new Map<string,Failure>();private disposed=false;private creating=false;
 private readonly root:THREE.Object3D;private readonly reducedMotion:boolean;private readonly canvasFactory:()=>HTMLCanvasElement;private readonly clock:()=>number;
 private repaints=0;private readonly direct:TimesSquareDirectLighting|null;
 constructor(root:THREE.Object3D,reducedMotion:boolean,canvasFactory:()=>HTMLCanvasElement=()=>document.createElement("canvas"),clock:()=>number=()=>performance.now(),lightSlots=0){this.root=root;this.reducedMotion=reducedMotion;this.canvasFactory=canvasFactory;this.clock=clock;this.direct=lightSlots>0?new TimesSquareDirectLighting(root,lightSlots):null}
 observe(tile:Tile){
   if(this.disposed||!memberPins[tile.id])return;
   for(const p of displayPins.filter(p=>p.tile===tile.id)){
     if(!approvedPin(tile,p)){this.verified.delete(p.id);this.failed.delete(p.id);this.retire(p.id)}
     else this.verified.set(p.id,{pin:p,tile});
   }
 }
 forget(tileId:string){for(const p of displayPins)if(p.tile===tileId){this.verified.delete(p.id);this.failed.delete(p.id);this.retire(p.id)}}
 private fail(id:string,now:number){
   const attempts=Math.min(12,(this.failed.get(id)?.attempts??0)+1);
   this.failed.set(id,{attempts,retryAt:now+Math.min(60000,2000*2**(attempts-1))});
 }
 private draw(plate:Plate,index:number,seed:number){
   if(plate.index===index)return;
   drawScreenArtworkPlate(plate.ctx,plate.canvas.width,plate.canvas.height,index,seed);
   plate.index=index;plate.texture.needsUpdate=true;this.repaints++;
 }
 private updatePlates(a:Active,seconds:number){
   const motion=screenMotion(seconds,a.pin.seed,this.reducedMotion),p=a.plates;
   let current=p.findIndex(x=>x.index===motion.index),next=p.findIndex(x=>x.index===motion.next);
   // At a normal scene boundary the prior next becomes current; repaint
   // only the prior current slot. Scrubbing/time resets replace at most two.
   if(current<0&&next<0){current=0;next=1;this.draw(p[0],motion.index,a.pin.seed);this.draw(p[1],motion.next,a.pin.seed)}
   else if(current<0){current=1-next;this.draw(p[current],motion.index,a.pin.seed)}
   else if(next<0){next=1-current;this.draw(p[next],motion.next,a.pin.seed)}
   a.graph.phase.value=this.reducedMotion?0:motion.phase%TAU;
   a.graph.blend.value=current===0?motion.blend:1-motion.blend;
   const dominant=p[motion.blend>=.5?next:current].texture;
   // Only the frozen photo material reads these properties. The gameplay
   // texture nodes above remain the same two bound textures.
   a.mesh.material.map=dominant;a.mesh.material.emissiveMap=dominant;
 }
 private isCurrent(o:Observation){return !this.disposed&&this.verified.get(o.pin.id)===o&&approvedPin(o.tile,o.pin)}
 private create(observation:Observation,seconds:number,day:number,now:number){
   if(this.creating||!this.isCurrent(observation))return;
   this.creating=true;const pin=observation.pin;
   const canvases:HTMLCanvasElement[]=[],resources:{dispose:()=>void}[]=[];let mesh:Active["mesh"]|undefined;
   try{
     const {geometry,center}=timesSquareScreenGeometry(pin);resources.push(geometry);
     const backing=timesSquareBackingGeometry(pin);resources.push(backing.geometry);
     const motion=screenMotion(seconds,pin.seed,this.reducedMotion);
     const plate=(index:number):Plate=>{
       const canvas=this.canvasFactory();canvases.push(canvas);
       [canvas.width,canvas.height]=screenTextureSize(pin.width,pin.top-pin.bottom);
       const ctx=canvas.getContext("2d",{alpha:false});if(!ctx)throw Error("LED texture canvas unavailable.");
       drawScreenArtworkPlate(ctx,canvas.width,canvas.height,index,pin.seed);this.repaints++;
       const texture=new THREE.CanvasTexture(canvas);resources.push(texture);texture.colorSpace=THREE.SRGBColorSpace;texture.anisotropy=4;
       // Authored local canvas, but mutable while resident. Only the
       // dedicated photo snapshot hook may freeze it and approve the copy.
       texture.userData.traceFreezeCanvas=true;
       return {canvas,ctx,texture,index};
     };
     const plates:[Plate,Plate]=[plate(motion.index),plate(motion.next)],graph=makeTimesSquareScreenMaterial([plates[0].texture,plates[1].texture],pin.width,pin.top-pin.bottom,day);
     resources.push(graph.material);
     const backMaterial=new THREE.MeshStandardMaterial({color:0x24282e,roughness:.68,metalness:.42,side:THREE.DoubleSide});resources.push(backMaterial);
     const back=new THREE.Mesh(backing.geometry,backMaterial);back.name="Original inward LED casing and owner supports";back.castShadow=false;back.receiveShadow=true;
     mesh=new THREE.Mesh(geometry,graph.material);mesh.name=`Source-backed Times Square LED: ${pin.id}`;mesh.position.set(center.x,0,center.z);mesh.castShadow=false;mesh.receiveShadow=false;mesh.add(back);
     const a:Active={pin,mesh,back,plates,graph,center};this.updatePlates(a,seconds);
     // Three's childadded event and canvas callbacks are synchronous: an
     // observer may revoke/forget/dispose while this complete asset is staged.
     if(!this.isCurrent(observation))throw Error("LED owner revoked during staging.");
     this.root.add(mesh);
     if(!this.isCurrent(observation)||mesh.parent!==this.root)throw Error("LED owner revoked during attachment.");
     this.active.set(pin.id,a);this.failed.delete(pin.id);
   }catch{try{mesh?.removeFromParent()}catch(e){console.warn("LED detach error",e)}cleanup(resources,canvases);if(this.isCurrent(observation))this.fail(pin.id,now)}
   finally{this.creating=false}
 }
 animate(seconds:number,position:{x:number;z:number},day:number){
   if(this.disposed||this.creating)return;
   const now=this.clock();let candidate:{observation:Observation;distance:number}|undefined;
   for(const [id,o] of this.verified){
     const p=o.pin;
     // Revalidation first, including hidden/far or invalid frame time.
     if(!approvedPin(o.tile,p)){this.verified.delete(id);this.failed.delete(id);this.retire(id);continue}
     if(!Number.isFinite(seconds)||!Number.isFinite(position.x)||!Number.isFinite(position.z)||!Number.isFinite(now))continue;
     let distance=Infinity;
     for(let i=0;i<p.path.length-1;i++){const q=p.path[i],r=p.path[i+1];distance=Math.min(distance,distanceToSegment(position.x,position.z,q[0],q[1],r[0],r[1]).distance)}
     const a=this.active.get(id);
     if(distance>650){if(a)this.retire(id);continue}
     if(!a){
       if(distance<=550&&(this.failed.get(id)?.retryAt??-Infinity)<=now&&(!candidate||distance<candidate.distance))candidate={observation:o,distance};
       continue;
     }
     a.mesh.visible=distance<=600;a.graph.brightness.value=screenBrightness(day);a.mesh.material.emissiveIntensity=screenBrightness(day);
     try{if(a.mesh.visible&&!this.reducedMotion)this.updatePlates(a,seconds)}
     catch{this.retire(id);if(this.isCurrent(o))this.fail(id,now)}
   }
   // One closest eligible source owner per animation frame. Two 1536-class
   // plates allocate only after its complete geometry/canvas are ready;
   // entering Times Square cannot allocate all five 48MB base images in one frame.
   if(candidate&&this.isCurrent(candidate.observation)){
     this.create(candidate.observation,seconds,day,now);
   }
   if(this.direct){
     const sources:LedDirectSource[]=[];
     if([seconds,position.x,position.z,now].every(Number.isFinite))for(const a of this.active.values()){
       const current=()=>{const o=this.verified.get(a.pin.id);return !!o&&this.active.get(a.pin.id)===a&&this.isCurrent(o)};
       if(current())sources.push({pin:a.pin,mesh:a.mesh,plate0:a.plates[0].index,plate1:a.plates[1].index,blend:a.graph.blend.value,brightness:a.graph.brightness.value,current});
     }
     this.direct.update(sources,position);
   }
 }
 private retire(id:string){
   const a=this.active.get(id);if(!a){this.direct?.invalidate(id);return}this.active.delete(id);this.direct?.invalidate(id);
   try{a.mesh.removeFromParent()}catch(e){console.warn("LED detach error",e)}
   try{a.mesh.remove(a.back)}catch(e){console.warn("LED backing detach error",e)}
   cleanup([a.mesh.geometry,a.mesh.material,a.back.geometry,a.back.material,...a.plates.map(p=>p.texture)],a.plates.map(p=>p.canvas));
 }
 status(){
   let plateBytes=0;for(const a of this.active.values())for(const p of a.plates)plateBytes+=p.canvas.width*p.canvas.height*4;
   return {verified:this.verified.size,active:this.active.size,retrying:this.failed.size,plateRepaints:this.repaints,plateBytes,directLights:this.direct?.status()??null};
 }
 dispose(){if(this.disposed)return;this.disposed=true;this.direct?.dispose();for(const id of this.active.keys())this.retire(id);this.verified.clear();this.failed.clear()}
}
