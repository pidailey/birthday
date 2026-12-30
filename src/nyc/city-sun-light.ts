import {DataTexture,LinearFilter,Vector2,Vector3,type Material} from "three";
import type {Node} from "three/webgpu";
import {Fn,If,float,mix,normalWorld,positionWorld,renderGroup,smoothstep,texture,uniform,vec3} from "three/tsl";
import {CITY_SHADOW_SIZE,CITY_SHADOW_SPAN,cityShadowWindow,cityShadowSteps,type ShadowWindow} from "./city-shadow-field.ts";
import type {SkyDiffuse} from "./sky-dome.ts";
import type {Tile} from "./model.ts";

// One local world atlas, stable binding. Resampling only attenuates the
// actual directional light on city materials below, never ambient/fixture
// light, emissive windows or the Mansion's private baked interiors.
const pixels=new Uint8Array(CITY_SHADOW_SIZE*CITY_SHADOW_SIZE*4);
const mask=new DataTexture(pixels,CITY_SHADOW_SIZE,CITY_SHADOW_SIZE);
mask.magFilter=mask.minFilter=LinearFilter;mask.generateMipmaps=false;mask.needsUpdate=true;
const origin=uniform(new Vector2()).setGroup(renderGroup);
const ground=uniform(0).setGroup(renderGroup);
const enabled=uniform(0).setGroup(renderGroup);
export const cityAirSunVisibility=Fn(([point]:[Node<"vec3">])=>{
  const result=float(1).toVar();
  If(enabled.greaterThan(.001),()=>{
    const uv=point.xz.sub(origin).div(CITY_SHADOW_SPAN),shadow=texture(mask,uv),h=point.y.sub(ground);
    const a=mix(shadow.r,shadow.g,smoothstep(0,6,h));
    const b=mix(shadow.g,shadow.b,smoothstep(6,16,h));
    const c=mix(shadow.b,shadow.a,smoothstep(16,34,h));
    const visibility=mix(mix(a,b,smoothstep(5.75,6.25,h)),c,smoothstep(15.75,16.25,h));
    const edge=uv.min(float(1).sub(uv));
    const fade=smoothstep(0,.12,edge.x.min(edge.y)).mul(smoothstep(34,52,h).oneMinus());
    // Leave a small conservative direct component because a 0.875m texel
    // and planar receiver approximation cannot resolve fine penumbrae.
    result.assign(float(1).sub(visibility.mul(fade).mul(enabled).mul(.86)));
  });
  return result;
});
export const citySunTransmission=cityAirSunVisibility(positionWorld);
const skyTint=uniform(new Vector3(1,1,1)).setGroup(renderGroup);
const skySideX=uniform(new Vector3()).setGroup(renderGroup),skySideZ=uniform(new Vector3()).setGroup(renderGroup);
// Reuse the existing city-only diffuse receiver. Two normal dot terms
// reconstruct a bounded low-order horizontal irradiance gradient, with
// neither another light nor a new material texture/sample.
export const citySkyTint=skyTint.mul(vec3(1).add(skySideX.mul(normalWorld.x)).add(skySideZ.mul(normalWorld.z)).clamp(.72,1.28));
export function setCitySkyTint(rgb:{x:number;y:number;z:number},diffuse?:SkyDiffuse){
  skyTint.value.set(rgb.x,rgb.y,rgb.z);
  if(diffuse){
    // Updates already run on the existing 120 ms weather clock; ease
    // captures appearing after asynchronous load instead of flash-tinting
    // every facade. No per-update Vector3 allocation.
    const settle=(a:Vector3,b:{x:number;y:number;z:number})=>a.set(a.x+(b.x-a.x)*.30,a.y+(b.y-a.y)*.30,a.z+(b.z-a.z)*.30);
    settle(skySideX.value,diffuse.x);settle(skySideZ.value,diffuse.z);
  }
  else{skySideX.value.set(0,0,0);skySideZ.value.set(0,0,0)}
}
const markedReceivers=new WeakSet<Material>();
export function markCitySunReceiver(material:Material){
  if(markedReceivers.has(material))return;
  markedReceivers.add(material);
  material.userData.citySunReceiver=true;
  // Three's common renderer deliberately excludes userData from the
  // program key. Isolate the city-only direct/diffuse branch from otherwise
  // identical private PBR materials, without splitting each city material
  // into a unique pipeline. Preserve an authored key if present.
  const previous=material.customProgramCacheKey;
  material.customProgramCacheKey=function(){return previous.call(this)+"|city-sun-receiver"};
  material.needsUpdate=true;
}
export function bindCitySunReceivers(materials:Record<string,Material>){
  for(const [key,material] of Object.entries(materials)){
    // Water and distant impostors retain their existing appearance. The
    // marked instances are private city materials, not estate finishes.
    if(key==="water"||key==="far"||!(material as Material&{isMeshStandardMaterial?:boolean}).isMeshStandardMaterial)continue;
    markCitySunReceiver(material);
  }
}
export function citySunReceives(material:Material|Material[]|undefined){
  return !Array.isArray(material)&&material?.userData.citySunReceiver===true;
}
type XYZ={x:number;y:number;z:number};
type Sample={now:number;center:XYZ;ground:number|null;direction:XYZ;sunIntensity:number;realShadows:boolean;visible:boolean;tiles:Iterable<Tile>;tileRevision?:number};
export function needsCityShadowField(visible:boolean,realShadows:boolean,sunIntensity:number,sunHeight:number){
  return visible&&!realShadows&&sunIntensity>=.15&&sunHeight>=.10;
}
let generation=0;
export class CitySunOcclusion{
  private generation=++generation;
  private key="";
  private pending?:{key:string;window:ShadowWindow;steps:ReturnType<typeof cityShadowSteps>;cpu:number};
  private tileRevision:number|undefined;
  private tileIdentity="";
  private last=-Infinity;
  private window:ShadowWindow|null=null;
  private buildings=0;
  private vertices=0;
  private omitted=0;
  private builds=0;
  private cpuMs=0;
  private reason="not ready";
  private active=false;
  private readonly mobile:boolean;
  constructor(mobile:boolean){this.mobile=mobile;enabled.value=0}
  private deactivate(reason:string){
    this.pending=undefined;
    this.reason=reason;this.active=false;
    if(this.generation===generation)enabled.value=0;
  }
  update(s:Sample){
    if(this.generation!==generation)return;
    if(s.realShadows){this.deactivate("real map");return}
    if(!needsCityShadowField(s.visible,s.realShadows,s.sunIntensity,s.direction.y)||s.ground===null||!Number.isFinite(s.ground)){this.deactivate("no daylight/ground view");return}
    const tiles=Array.isArray(s.tiles)?s.tiles:[...s.tiles];if(!tiles.length){this.deactivate("no loaded street geometry");return}
    const w=cityShadowWindow(s.center.x,s.center.z,s.ground);
    const az=Math.atan2(s.direction.z,s.direction.x),alt=Math.asin(Math.max(-1,Math.min(1,s.direction.y)));
    // The world supplies one immutable projection per residency revision.
    // Other callers keep the original exact key behavior.
    if(s.tileRevision===undefined||this.tileRevision!==s.tileRevision){
      this.tileIdentity=tiles.map(t=>t.id).sort().join(";");this.tileRevision=s.tileRevision;
    }
    const k=[w.x1,w.z1,w.ground,Math.round(az/.042),Math.round(alt/.025),this.tileIdentity].join("|");
    // Freeze the sun with each job. Never upload a partially filled field.
    // A new tile revision is picked up on the next refresh, so a stream of
    // arriving neighbors cannot continually restart the current raster.
    if(this.pending&&(this.key===k||Math.abs(this.pending.window.x1-w.x1)>32||
      Math.abs(this.pending.window.z1-w.z1)>32))this.pending=undefined;
    if(!this.pending&&this.key!==k&&s.now-this.last>=(this.mobile?650:400)){
      const {x,y,z}=s.direction;
      this.pending={key:k,window:w,steps:cityShadowSteps(tiles,{x,y,z},w),cpu:0};
    }
    const job=this.pending;
    if(job){
      const start=performance.now(),budget=this.mobile?1:1.5;
      do{
        const result=job.steps.next();
        if(!result.done)continue;
        const r=result.value,area=job.window;
        pixels.set(r.pixels);mask.needsUpdate=true;origin.value.set(area.x1,area.z1);ground.value=area.ground;
        this.key=job.key;this.window=area;this.last=s.now;this.buildings=r.buildings;this.vertices=r.vertices;this.omitted=r.omitted;
        this.builds++;this.pending=undefined;
        break;
      }while(performance.now()-start<budget);
      job.cpu+=performance.now()-start;
      if(!this.pending)this.cpuMs=job.cpu;
    }
    if(!this.window||s.center.x<this.window.x1+10||s.center.x>this.window.x2-10||
      s.center.z<this.window.z1+10||s.center.z>this.window.z2-10){
      this.reason="waiting for bounded field";this.active=false;enabled.value=0;return;
    }
    this.active=this.buildings>0;enabled.value=this.active?1:0;
    this.reason=this.active?"surveyed massing projection":"no projected massing";
  }
  status(){return {active:this.active,reason:this.reason,builds:this.builds,buildings:this.buildings,vertices:this.vertices,
    omitted:this.omitted,lastCpuMs:this.cpuMs,textureBytes:pixels.byteLength,resolution:CITY_SHADOW_SIZE,
    spanMetres:CITY_SHADOW_SPAN,receiverLevels:[0,6,16,34]}}
  dispose(){if(this.generation===generation){this.deactivate("disposed");mask.dispose();pixels.fill(0);mask.needsUpdate=true;setCitySkyTint({x:1,y:1,z:1})}}
}
