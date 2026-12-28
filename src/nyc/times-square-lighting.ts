import {Group,Object3D,RectAreaLight} from "three";
import {RectAreaLightNode,type NodeBuilder} from "three/webgpu";
import {positionView,smoothstep} from "three/tsl";
import {RectAreaLightTexturesLib} from "three/addons/lights/RectAreaLightTexturesLib.js";
import {isCityExterior} from "./lighting-scope.ts";
import {distanceToSegment} from "./model.ts";
import {screenPlateRadiance} from "./times-square-art.ts";
import type {DisplayPin} from "./times-square-displays.ts";

// The LED emissive colors and game exposure are not calibrated in cd/m².
// Use the authored plate's scene-linear approximate mean radiance, not a
// fabricated real sign power or duplicate projected texture. One actual
// planar slice per admitted curved/wrapped display; no chords across corners.
export const LED_DIRECT_SCENE_SCALE=.85;
export const LED_DIRECT_NEAR_M=100,LED_DIRECT_FAR_M=150;
const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const smooth=(v:number)=>{const k=clamp(v);return k*k*(3-2*k)};
export function ledReceiverFade(distance:number){return Number.isFinite(distance)?1-smooth((distance-LED_DIRECT_NEAR_M)/(LED_DIRECT_FAR_M-LED_DIRECT_NEAR_M)):0}

type RGB=readonly[number,number,number];
export type LedDirectSource={readonly pin:DisplayPin;readonly mesh:Object3D;readonly plate0:number;readonly plate1:number;readonly blend:number;readonly brightness:number;readonly current:()=>boolean};
export type LedRect={readonly id:string;readonly segment:number;readonly width:number;readonly height:number;readonly center:readonly[number,number,number];readonly normal:readonly[number,number];readonly distance:number;readonly score:number;readonly amount:number};
export function ledRectCandidates(pin:DisplayPin,focus:{x:number;z:number}):LedRect[]{
 if(![focus.x,focus.z,pin.bottom,pin.top].every(Number.isFinite)||pin.top<=pin.bottom)return [];
 const height=pin.top-pin.bottom,y=(pin.top+pin.bottom)*.5,out:LedRect[]=[];
 for(let i=1;i<pin.path.length;i++){
   const a=pin.path[i-1],b=pin.path[i],dx=b[0]-a[0],dz=b[1]-a[1],width=Math.hypot(dx,dz);if(!Number.isFinite(width)||width<=.1)continue;
   const x=(a[0]+b[0])*.5,z=(a[1]+b[1])*.5,nx=dz/width,nz=-dx/width,front=(focus.x-x)*nx+(focus.z-z)*nz;
   if(front<=.02)continue;
   const distance=distanceToSegment(focus.x,focus.z,a[0],a[1],b[0],b[1]).distance;
   if(distance>=LED_DIRECT_FAR_M)continue;
   // Ground-level apparent solid angle proxy only for choosing a rectangular
   // slice, not the actual shading. It favors a substantial facing slice
   // over a centimetre curve segment. Native LTC evaluates actual rectangle.
   const r=Math.hypot(focus.x-x,focus.z-z,height*.5+3),score=width*height*front/(r*r*r);
   const amount=ledReceiverFade(distance)*smooth(front/2);
   if(score>0&&amount>0)out.push({id:pin.id,segment:i-1,width,height,center:[x,y,z],normal:[nx,nz],distance,score,amount});
 }
 return out.sort((a,b)=>b.score-a.score||a.distance-b.distance||a.segment-b.segment);
}
export function ledPlatePhotometry(source:Pick<LedDirectSource,"plate0"|"plate1"|"blend"|"brightness">):{color:RGB;intensity:number}|null{
 const a=screenPlateRadiance(source.plate0),b=screenPlateRadiance(source.plate1);
 if(!a||!b||!Number.isFinite(source.blend)||!Number.isFinite(source.brightness)||source.brightness<=0)return null;
 const t=clamp(source.blend),v:RGB=[a[0]+(b[0]-a[0])*t,a[1]+(b[1]-a[1])*t,a[2]+(b[2]-a[2])*t],m=Math.max(...v);
 return m>0?{color:[v[0]/m,v[1]/m,v[2]/m],intensity:m*source.brightness*LED_DIRECT_SCENE_SCALE}:null;
}

// Native r187 LTC works for both WebGPURenderer backends. The static lookup
// data is renderer-independent and shared once, never disposed underneath a
// second renderer/world. No custom shadow maps or offscreen captures.
let ltcReady=false;
export function initializeLedLTC(){if(!ltcReady){const lib=RectAreaLightTexturesLib.init();RectAreaLightNode.setLTC(lib);ltcReady=true}}
export class CityLedRectAreaLight extends RectAreaLight{}
export class CityLedRectAreaLightNode extends RectAreaLightNode{
 override setupDirectRectArea(builder:NodeBuilder){
   // Scope is the actual scene graph, not player location or floor height.
   // LED art itself remains emissive, avoiding self-illumination.
   if(!isCityExterior(builder.object)||builder.material?.userData.cityOriginalLed===true)return undefined;
   const p=super.setupDirectRectArea(builder);if(!p)return undefined;
   const distance=positionView.sub(p.lightPosition as typeof positionView).length(),fade=smoothstep(LED_DIRECT_NEAR_M,LED_DIRECT_FAR_M,distance).oneMinus();
   return {...p,lightColor:(p.lightColor as typeof positionView).mul(fade)};
 }
}
CityLedRectAreaLight.registerNode(CityLedRectAreaLightNode);

type Candidate={source:LedDirectSource;rect:LedRect;photometry:NonNullable<ReturnType<typeof ledPlatePhotometry>>};
type Slot={light:CityLedRectAreaLight;candidate:Candidate|null};
function idle(l:CityLedRectAreaLight){l.intensity=0;l.position.set(0,10000,0);l.rotation.set(0,0,0);l.width=1;l.height=1}
export class TimesSquareDirectLighting{
 readonly group=new Group();private slots:Slot[]=[];private disposed=false;private updating=false;private broken=false;private faults=0;private lastError:string|null=null;
 private readonly limit:number;private readonly root:Object3D;
 constructor(root:Object3D,limit:number){this.root=root;this.limit=Math.max(1,Math.min(3,Math.floor(Number.isFinite(limit)?limit:1)));this.group.name="Bounded original LED LTC receiver lights"}
 private fault(stage:string,e:unknown){this.faults++;this.lastError=`${stage}: ${e instanceof Error?e.message:String(e)}`.slice(0,180)}
 private valid(s:LedDirectSource){return !this.disposed&&s.mesh.parent===this.root&&s.mesh.visible&&s.current()}
 private release(s:Slot){s.candidate=null;idle(s.light)}
 private detach(){try{this.group.removeFromParent()}catch(e){this.fault("light group detach",e)}}
 private ensure(){
   if(this.disposed||this.broken)return false;
   try{
     if(!this.slots.length){
       initializeLedLTC();
       for(let i=0;i<this.limit;i++){
         const light=new CityLedRectAreaLight(0xffffff,0,1,1);light.name=`City LED rect receiver slot ${i+1}`;
         // The same explicit city-only raster marker excludes unsafe global
         // lights from the CPU path-tracer clone; separate diagnostic kind.
         light.userData.cityStreetReceiverOnly=true;light.userData.cityLedReceiverOnly=true;light.castShadow=false;idle(light);
         this.slots.push({light,candidate:null});this.group.add(light);
       }
     }
     if(!this.group.parent)this.root.add(this.group);
     return !this.disposed&&this.group.parent===this.root;
   }catch(e){this.fault("LTC/source allocation",e);this.broken=true;for(const slot of this.slots)this.release(slot);this.detach();return false}
 }
 invalidate(id:string){for(const s of this.slots)if(s.candidate?.source.pin.id===id)this.release(s);if(!this.slots.some(s=>s.candidate))this.detach()}
 private candidates(sources:readonly LedDirectSource[],focus:{x:number;z:number}){
   const out:Candidate[]=[],ids=new Set<string>();
   for(const source of sources){
     if(!this.valid(source)||ids.has(source.pin.id))continue;
     const photometry=ledPlatePhotometry(source),rects=ledRectCandidates(source.pin,focus);if(!photometry||!rects.length)continue;
     const incumbent=this.slots.find(s=>s.candidate?.source.pin.id===source.pin.id&&s.candidate.source.mesh===source.mesh)?.candidate?.rect.segment;
     const old=rects.find(r=>r.segment===incumbent),rect=old&&old.score>=rects[0].score*.85?old:rects[0];
     ids.add(source.pin.id);out.push({source,rect,photometry});
   }
   return out.sort((a,b)=>a.rect.distance-b.rect.distance||b.rect.score-a.rect.score||a.rect.id.localeCompare(b.rect.id));
 }
 update(sources:readonly LedDirectSource[],focus:{x:number;z:number}){
   if(this.disposed||this.updating||this.broken)return;
   this.updating=true;
   try{
     const available=this.candidates(sources,focus),byKey=new Map(available.map(c=>[c.rect.id,c])),nearest=available.slice(0,this.limit),edge=nearest.at(-1)?.rect.distance??0,selected=new Map<string,Candidate>();
     // Avoid repeatedly swapping shader slots while walking across a rank
     // boundary. Never retain a stale, hidden or back-facing actual source.
     for(const s of this.slots){const c=s.candidate,valid=c&&byKey.get(c.rect.id);if(valid&&valid.source.mesh===c?.source.mesh&&valid.rect.distance<=edge+3&&selected.size<this.limit)selected.set(valid.rect.id,valid)}
     for(const c of nearest)if(selected.size<this.limit)selected.set(c.rect.id,c);
     if(!selected.size){for(const s of this.slots)this.release(s);this.detach();return}
     if(!this.ensure())return;
     // Synchronous scene childadded may revoke a screen or dispose the world.
     for(const s of this.slots){const old=s.candidate,c=old&&selected.get(old.rect.id);if(c&&this.valid(c.source)&&old?.source.mesh===c.source.mesh){s.candidate=c;selected.delete(c.rect.id)}else this.release(s)}
     for(const c of selected.values())if(this.valid(c.source)){const s=this.slots.find(s=>!s.candidate);if(s)s.candidate=c}
     for(const s of this.slots){const c=s.candidate;if(!c||!this.valid(c.source)){this.release(s);continue}
       const {rect,photometry}=c,l=s.light,[nx,nz]=rect.normal;l.position.set(...rect.center);
       // Three RectAreaLight emits along local negative Z. This local yaw
       // remains exact under the existing estate/world coordinate rotation.
       l.rotation.set(0,Math.atan2(-nx,-nz),0);l.width=rect.width;l.height=rect.height;l.color.setRGB(...photometry.color);l.intensity=photometry.intensity*rect.amount;
     }
     if(!this.slots.some(s=>s.candidate))this.detach();
   }catch(e){this.fault("LTC update",e);for(const s of this.slots)this.release(s);this.detach();this.broken=true}
   finally{this.updating=false}
 }
 status(){return {slots:this.slots.length,active:this.slots.filter(s=>!!s.candidate&&s.light.intensity>0).length,faults:this.faults,lastError:this.lastError,lights:this.slots.map(s=>({id:s.candidate?.rect.id??null,segment:s.candidate?.rect.segment??null,intensity:s.light.intensity,width:s.light.width,height:s.light.height}))}}
 dispose(){if(this.disposed)return;this.disposed=true;const slots=this.slots.splice(0);for(const s of slots){this.release(s);try{s.light.removeFromParent()}catch(e){this.fault("light detach",e)}try{s.light.dispose()}catch(e){this.fault("light dispose",e)}}this.detach()}
}
