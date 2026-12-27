import * as THREE from "three";
import {CityWorld} from "./world.ts";
import {gameRouteURL,markEstateGateReturn,takeCityGatePose} from "./gate-route.ts";
import {openRoomRenderer,roomEffects} from "../rooms/renderer.ts";
import {createCityWeather} from "./weather.ts";
import {matches,weatherPresets} from "./weather-state.ts";
import {refreshCityGlass} from "./sky.ts";
import type {WebGPURenderer} from "three/webgpu";
import {CITY_SITE,MANSION_ENTRY,cityStart,cityGateReturn,cityToEstate,estateToCity} from "./site.ts";
import {estateYawToCity,cityYawToEstate,defaultGatePose,GATE_OUT_Z} from "./gate-transition.ts";
import {createMansionPreview} from "./property.ts";
import {CityStartupDetail,type CityQuality} from "./startup-detail.ts";
import {pixelRatioFor} from "./model.ts";
import {moveWithVehicleCollision} from "./streetscape-vehicles/collision.ts";
const el=<T extends HTMLElement>(id:string)=>document.getElementById(id) as T;
let canvas=el<HTMLCanvasElement>("city-canvas");
const status=el("city-status"),retry=el<HTMLButtonElement>("reload-city"),retryPanel=el("city-start");
const mobile=matchMedia("(pointer:coarse)").matches||navigator.maxTouchPoints>0;
document.body.classList.toggle("touch",mobile);
let effects:ReturnType<typeof roomEffects>|undefined;
let renderer:WebGPURenderer,world:CityWorld,output:Awaited<ReturnType<typeof openRoomRenderer>>["output"];
let quality:CityQuality="Auto",reduced=false,slowFrames=0;
const startupDetail=new CityStartupDetail();
const arrival=takeCityGatePose()??defaultGatePose("city");
let pos=estateToCity(arrival.x,arrival.z),returning=false,yaw=estateYawToCity(arrival.yaw),pitch=arrival.pitch,ready=false,walking=false,failed=false,preview:THREE.Group|null=null;
const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(66,1,.11,5500);
camera.rotation.order="YXZ";
scene.background=new THREE.Color(0xb8d5e2);
scene.fog=new THREE.FogExp2(0xb8d5e2,.00038);
const hemi=new THREE.HemisphereLight(0xe9f5ff,0x8b8a78,2);scene.add(hemi);
const sun=new THREE.DirectionalLight(0xffebcb,2);sun.position.set(-250,340,200);scene.add(sun,sun.target);
sun.shadow.mapSize.set(1024,1024);sun.shadow.camera.left=-50;sun.shadow.camera.right=50;sun.shadow.camera.top=50;sun.shadow.camera.bottom=-50;sun.shadow.camera.near=1;sun.shadow.camera.far=175;sun.shadow.normalBias=.08;sun.shadow.bias=-.00025;
let baseExposure=1;
let weather:ReturnType<typeof createCityWeather>|undefined;
function weatherLabel(){const p=weather?.profile;const q=p&&weatherPresets.find(([_,v])=>matches(v,p));el("weather-toggle").textContent="Sky: "+(q?.[0]??(p?.condition==="rain"?"Rain (local)":"Local sky"))}
el("weather-toggle").onclick=()=>{if(!weather)return;const p=weather.profile,i=weatherPresets.findIndex(([,v])=>matches(v,p));weather.set(weatherPresets[(i+1)%weatherPresets.length][1]);weatherLabel()};
const keys=new Set<string>();
let joy={x:0,z:0},fast=false,lastLook:{x:number;y:number}|null=null;
const estateURL=gameRouteURL(location.href,import.meta.env.BASE_URL,"return");
function resize(){if(!renderer)return;const w=innerWidth,h=innerHeight;renderer.setPixelRatio(pixelRatioFor(w,h,devicePixelRatio,mobile,reduced?.65:1));renderer.setSize(w,h,false);camera.aspect=w/h;camera.updateProjectionMatrix()}
function setStatus(s:string){status.textContent=s;status.hidden=!s}
function failScene(message:string){failed=true;walking=false;ready=false;document.body.dataset.cityWalking="false";document.body.dataset.cityReady="false";setStatus(message);retryPanel.hidden=false;retry.hidden=false}
function showArrival(){
  // Validate the exact crossing position against actual loaded collision.
  // The verified left lane is a bounded fallback only for a blocked seam;
  // never teleport to an arbitrary street or silently walk through a wall.
  const candidates=[arrival.x,17,18];
  for(const x of candidates)for(const z of [GATE_OUT_Z,GATE_OUT_Z+.18,GATE_OUT_Z+.40]){
    const p=estateToCity(x,z);if(world.walkable(p.x,p.z))return p;
  }
  throw Error("Gate approach unavailable.");
}
function applyDetailPolicy(){const p=startupDetail.policy(quality,reduced);world?.setDetailPolicy(p.low,p.realism,p.near)}
function qualityMode(low:boolean){
  reduced=low;applyDetailPolicy();resize();
  el("quality-toggle").textContent="Quality: "+quality+(quality==="Auto"&&low?" (low)":"");
}
el("quality-toggle").onclick=()=>{
  quality=quality==="Auto"?"Detail":quality==="Detail"?"Performance":"Auto";
  slowFrames=0;qualityMode(quality==="Performance");
};
function updateCamera(dt:number){const y=world.height(pos.x,pos.z);if(y!==null){const target=y+MANSION_ENTRY.y;camera.position.y+=Math.min(1,dt*12)*(target-camera.position.y)}camera.position.x=pos.x;camera.position.z=pos.z;camera.rotation.set(pitch,yaw,0)}
function look(dx:number,dy:number){yaw-=dx*.0032;pitch=Math.max(-1.35,Math.min(1.35,pitch-dy*.0032))}
function clear(){keys.clear();joy={x:0,z:0};fast=false;lastLook=null;const thumb=el("walk-stick").firstElementChild as HTMLElement;thumb.style.transform=""}
window.addEventListener("blur",clear);document.addEventListener("visibilitychange",clear);
window.addEventListener("keydown",e=>{if(e.target instanceof HTMLElement&&e.target.closest("input,textarea,select,[contenteditable]"))return;const key=e.key.toLowerCase();if(["w","a","s","d","arrowup","arrowdown","arrowleft","arrowright","shift"].includes(key)){e.preventDefault();keys.add(key)}});
window.addEventListener("keyup",e=>keys.delete(e.key.toLowerCase()));
function bindCanvas(){
canvas.addEventListener("pointerdown",e=>{if(!walking)return;canvas.focus({preventScroll:true});lastLook={x:e.clientX,y:e.clientY};canvas.setPointerCapture(e.pointerId);if(!mobile&&e.pointerType==="mouse"){try{void canvas.requestPointerLock()}catch{/* drag works */}}});
canvas.addEventListener("pointermove",e=>{if(document.pointerLockElement===canvas){look(e.movementX,e.movementY);return}if(lastLook){look(e.clientX-lastLook.x,e.clientY-lastLook.y);lastLook={x:e.clientX,y:e.clientY}}});
for(const event of ["pointerup","pointercancel","lostpointercapture"])canvas.addEventListener(event,()=>lastLook=null);
}
const stick=el("walk-stick"),thumb=stick.firstElementChild as HTMLElement;
function setJoy(e:PointerEvent){const r=stick.getBoundingClientRect(),dx=e.clientX-r.left-r.width/2,dz=e.clientY-r.top-r.height/2,len=Math.max(r.width*.31,Math.hypot(dx,dz));joy={x:dx/len,z:dz/len};thumb.style.transform="translate(calc(-50% + "+joy.x*32+"px),calc(-50% + "+joy.z*32+"px))"}
stick.onpointerdown=e=>{stick.setPointerCapture(e.pointerId);setJoy(e)};stick.onpointermove=e=>{if(stick.hasPointerCapture(e.pointerId))setJoy(e)};
stick.onpointerup=stick.onpointercancel=()=>{joy={x:0,z:0};thumb.style.transform=""};
const sprint=el("sprint");sprint.onpointerdown=e=>{sprint.setPointerCapture(e.pointerId);fast=true};sprint.onpointerup=sprint.onpointercancel=()=>fast=false;
retry.onclick=()=>location.reload();
let last=performance.now(),nextHUD=0,lastDraw=-Infinity,fallbackFence:WebGLSync|null=null;
function fallbackReady(){
  if(output.native||!fallbackFence)return true;
  try{
    const gl=renderer.getContext() as WebGL2RenderingContext,status=gl.clientWaitSync(fallbackFence,0,0);
    if(status===gl.TIMEOUT_EXPIRED)return false;
    gl.deleteSync(fallbackFence);fallbackFence=null;return true;
  }catch{fallbackFence=null;return true}
}
function markFallbackFrame(){
  if(output.native)return;
  try{const gl=renderer.getContext() as WebGL2RenderingContext;fallbackFence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);gl.flush()}catch{/* context loss handled by shared renderer */}
}
let closed=false;
function frame(now:number){
  if(closed||failed)return;
  requestAnimationFrame(frame);const elapsed=(now-last)/1000,dt=Math.min(.08,elapsed);last=now;
  if(walking&&quality==="Auto"&&!reduced){
    slowFrames=elapsed>.075?slowFrames+1:Math.max(0,slowFrames-1);
    if(slowFrames>=8)qualityMode(true);
  }
  if(walking&&!returning){const f=Number(keys.has("w")||keys.has("arrowup"))-Number(keys.has("s")||keys.has("arrowdown"))-joy.z,r=Number(keys.has("d")||keys.has("arrowright"))-Number(keys.has("a")||keys.has("arrowleft"))+joy.x;
    if(f||r){const s=(fast||keys.has("shift")?6:2.5)*dt/Math.max(1,Math.hypot(f,r)),before={...pos};
      pos=moveWithVehicleCollision(pos,(-Math.sin(yaw)*f+Math.cos(yaw)*r)*s,(-Math.cos(yaw)*f-Math.sin(yaw)*r)*s,(x,z)=>world.walkable(x,z),(a,b)=>world.vehicleSweep(a,b));
      if(!returning&&cityGateReturn(before,pos)){returning=true;const local=cityToEstate(pos.x,pos.z);markEstateGateReturn({...local,yaw:cityYawToEstate(yaw),pitch});location.assign(estateURL.href);return;}
    }
  }
  world.update(pos.x,pos.z);world.animate(now/1000);updateCamera(dt);weather?.update(now,dt,camera,reduced,startupDetail.policy(quality,reduced).realism&&!mobile);
  if(weather)renderer.toneMappingExposure=baseExposure*weather.exposure;
  if(ready&&!preview&&Math.hypot(pos.x-cityStart.x,pos.z-cityStart.z)<700){try{preview=createMansionPreview();world.root.add(preview)}catch(e){console.warn("Mansion preview unavailable",e);preview=new THREE.Group()}}
  if(preview){preview.visible=Math.hypot(pos.x-cityStart.x,pos.z-cityStart.z)<1200;if(preview.visible&&weather&&now>=nextHUD)refreshCityGlass(preview,weather.probe,weather.day,true,weather.direction)}
  if(output.lost||output.backlog.failed){failScene("Graphics interrupted.");return}
  // Present collision-safe base geometry before compiling either close-detail
  // mesh tier. Apply the active quality only after submitted frames and a clear
  // queue; manual selection and Auto fallback still take priority.
  if(startupDetail.tryRelease(output.drawMetrics.read().drawSerial,()=>output.backlog.ready&&fallbackReady()))applyDetailPolicy();
  const active=keys.size>0||Math.hypot(joy.x,joy.z)>.02||lastLook!==null||document.pointerLockElement===canvas;
  const drawEvery=active?(reduced?1000/30:1000/60):(reduced?1000/12:1000/20);
  if(output.backlog.ready&&now-lastDraw>=drawEvery&&fallbackReady()){lastDraw=now;output.drawMetrics.draw(()=>{if(effects)effects.draw(quality==="Detail"&&!mobile&&!reduced,output.native);else renderer.render(scene,camera)},()=>canvas.dataset.postEffects??"off");output.backlog.submitted(now);markFallbackFrame();}
  if(now>=nextHUD){nextHUD=now+650;document.body.dataset.cityLoaded=String(world.status().loaded)}

}
function closeCity(){
  if(closed)return;
  closed=true;
  if(fallbackFence)(renderer.getContext() as WebGL2RenderingContext).deleteSync(fallbackFence);
  const finishes=new Set<THREE.Material>(),textures=new Set<THREE.Texture>();
  preview?.traverse(o=>{
    if(!(o instanceof THREE.Mesh))return;
    o.geometry.dispose();
    for(const m of Array.isArray(o.material)?o.material:[o.material])finishes.add(m);
  });
  for(const m of finishes){
    for(const [key,value] of Object.entries(m))if(key!=="envMap"&&value instanceof THREE.Texture)textures.add(value);
    m.dispose();
  }
  for(const t of textures)t.dispose();
  effects?.dispose();world?.dispose();weather?.dispose();sun.shadow.dispose();renderer.dispose();
}
async function boot(){try{
  const opened=await openRoomRenderer(canvas,{});
  if(opened.canvas!==canvas){canvas.replaceWith(opened.canvas);canvas=opened.canvas}
  output=opened.output;renderer=output.renderer;baseExposure=renderer.toneMappingExposure;renderer.shadowMap.enabled=true;sun.shadow.autoUpdate=false;effects=roomEffects(renderer,scene,camera,mobile);window.addEventListener("pagehide",e=>{if(!e.persisted)closeCity()});bindCanvas();resize();window.addEventListener("resize",resize);
  world=new CityWorld(scene,mobile);weather=createCityWeather(scene,world.materials,sun,hemi,mobile);weatherLabel();camera.position.set(pos.x,CITY_SITE.y+MANSION_ENTRY.y,pos.z);
  applyDetailPolicy();await world.initialize();if(!await world.waitAt(pos.x,pos.z)||closed)return;
  pos=showArrival();camera.position.set(pos.x,(world.height(pos.x,pos.z)??CITY_SITE.y)+MANSION_ENTRY.y,pos.z);updateCamera(1);
  ready=true;walking=true;last=performance.now();document.body.dataset.cityReady="true";document.body.dataset.cityWalking="true";
  retryPanel.hidden=true;retry.hidden=true;setStatus("");requestAnimationFrame(frame);
  Object.defineProperty(window,"NYC",{value:Object.freeze({stats:()=>({...world.status(),position:{...pos},backend:output.native?"webgpu":"webgl2",drawSerial:output.drawMetrics.read().drawSerial,drawCalls:output.drawMetrics.read().drawCalls,triangles:output.drawMetrics.read().triangles,mansionPreview:!!preview?.parent,quality,reduced,walking,heading:{yaw,pitch},weather:weather?.profile,sky:scene.userData.urbanSkyKey,skyPhoto:scene.userData.urbanSkyPhoto,skyHDR:scene.userData.urbanSkyHDR,skyEnvironment:scene.userData.urbanSkyEnvironment,postEffects:canvas.dataset.postEffects??"off"})})});
}catch(e){if(!closed){console.warn("Gate scene startup failed",e);failScene("Could not load scene.")}}}
void boot();
