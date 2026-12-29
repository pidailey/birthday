import type {PerspectiveCamera,Scene} from "three";
import type {WebGPURenderer} from "three/webgpu";
import {TRACE_BUDGET_MESSAGE,type TraceMode} from "./photo-trace-policy.ts";
import {PhotoPose,PHOTO_FOCALS,photoFocalForFov,photoVerticalFov} from "./photo-pose.ts";
import type {GroundPoint} from "./navigation-model.ts";
import {createPhotoView} from "./photo-view.ts";
import {createPhotoTraceOwner} from "./photo-trace-owner.ts";
import {PHOTO_DOF,photoFocusForZone,photoPresentFocus,type PhotoDepthOfField} from "./photo-depth-of-field.ts";
import {capturePhoto,snapshotPhotoCanvas} from "./photo-capture.ts";
import {createPhotoAlbum,makeLocalPhoto,photoFilename,type LocalPhoto} from "../photo-album.ts";
import {nativeView,saveView} from "../exploration.ts";
import {houseDirectory} from "../house-map-data.ts";
import {photoBookmarkRoom} from "../exploration-model.ts";
import "../photo-mode.css";

type Hooks={
 signal:AbortSignal;camera:()=>PerspectiveCamera;floor:()=>number;zone:()=>string|null;
 canEnter:()=>boolean;canTravel:(zone:string|null,floor:number,from:GroundPoint,to:GroundPoint)=>boolean;
 tracing?:()=>{renderer:WebGPURenderer;scene:Scene;mobile:boolean}|null;
 focusEligible?:()=>boolean;
 request:()=>void;onEnter:()=>void;onExit:()=>void;
};
type Direction="forward"|"back"|"left"|"right"|"up"|"down";
const directions:Record<string,Direction>={KeyW:"forward",KeyS:"back",KeyA:"left",KeyD:"right",KeyE:"up",KeyQ:"down"};

// Optional local composition overlay. It is not a movement, seating, party
// or device-OS mode and never writes the selected photo pose to Room.camera.
export function createPhotoMode(hooks:Hooks){
 let pose:PhotoPose|undefined,anchorFloor=0,anchorZone:string|null=null,root:HTMLElement|undefined;
 let requested=false,busy=false,albumOpen=false,version=0;
 let album:ReturnType<typeof createPhotoAlbum>|undefined,photos:LocalPhoto[]=[],lastPhoto:LocalPhoto|undefined,unsaved:LocalPhoto|undefined;
 let selected:string|undefined,previewUrl:string|undefined,previousFocus:HTMLElement|null=null;
 let statusText="",traceMode:TraceMode|"frame"="frame",traceQuality:"standard"|"maximum"="standard";
 const traceOwner=createPhotoTraceOwner<WebGPURenderer>();
 let focusM=3.5,fNumber=0;
 const keys=new Set<string>(),held=new Map<number,Direction>();
 let look:{id:number;x:number;y:number}|undefined;
 const view=createPhotoView();
 const $=<T extends HTMLElement>(selector:string)=>root!.querySelector<T>(selector)!;
 const current=()=>!hooks.signal.aborted;
 function setStatus(text:string){
  if(text===statusText)return;
  statusText=text;
  if(root)$("#photo-status").textContent=text;
 }
 function clearMotion(){keys.clear();held.clear();look=undefined;}
 function releasePreview(){
  if(previewUrl){URL.revokeObjectURL(previewUrl);previewUrl=undefined;}
  if(root){$<HTMLImageElement>("#photo-preview").removeAttribute("src");$<HTMLAnchorElement>("#photo-download").removeAttribute("href");}
 }
 function photoStore(){
  if(!album){
   let factory:IDBFactory|undefined;
   try{factory=window.indexedDB;}catch{}
   album=createPhotoAlbum(factory);
  }
  return album;
 }
 function photoList(){
  return unsaved?[unsaved,...photos.filter(p=>p.id!==unsaved!.id)]:photos;
 }
 function renderAlbum(){
  if(!root)return;
  const list=$("#photo-list");list.replaceChildren();
  const items=photoList();
  $("#photo-storage").textContent=album?.persistent?"Stored on this device only":album?"Session-only album; durable local storage is unavailable.":"Opening local album…";
  $("#photo-empty").hidden=items.length>0;
  if(!items.some(item=>item.id===selected))selected=items[0]?.id;
  for(const photo of items){
   const button=document.createElement("button");
   button.type="button";button.className="photo-record";
   button.textContent=photo===unsaved?`Latest capture (not saved) · ${photo.width}×${photo.height}`:
     `${new Date(photo.createdAt).toLocaleString()} · ${photo.width}×${photo.height}`;
   button.setAttribute("aria-pressed",String(photo.id===selected));
   button.onclick=()=>{selected=photo.id;renderAlbum();};
   list.append(button);
  }
  releasePreview();
  const item=items.find(p=>p.id===selected);
  const preview=$<HTMLImageElement>("#photo-preview"),download=$<HTMLAnchorElement>("#photo-download"),remove=$<HTMLButtonElement>("#photo-delete");
  preview.hidden=download.hidden=remove.hidden=!item;
  remove.disabled=!item||item===unsaved;
  if(item){
   previewUrl=URL.createObjectURL(item.blob);
   preview.src=previewUrl;download.href=previewUrl;download.download=photoFilename(item);
  }
  $("#photo-count").textContent=`Album (${photos.length})`;
 }
 async function refreshAlbum(){
  const token=version;
  try{
   const result=await photoStore().list();
   if(!current()||token!==version)return;
   photos=result;
   if(albumOpen)renderAlbum();else $("#photo-count").textContent=`Album (${photos.length})`;
  }catch{
   if(current()&&token===version)setStatus("The local album could not be read. Captures can still be downloaded.");
  }
 }
 function toggleAlbum(){
  if(!pose)return;
  albumOpen=!albumOpen;clearMotion();
  $("#photo-album").hidden=!albumOpen;
  $("#photo-count").setAttribute("aria-expanded",String(albumOpen));
  if(albumOpen){renderAlbum();void refreshAlbum();}
  else releasePreview();
 }
 function requestCapture(){
  if(!pose||albumOpen||requested||busy)return;
  requested=true;setStatus("Capturing the rendered room…");
  $<HTMLButtonElement>("#photo-shutter").disabled=true;
 }
 async function saveCapture(pending:ReturnType<typeof capturePhoto>,token:number,traced=false){
  try{
   const {blob,width,height}=await pending;
   if(!current())return;
   const photo=makeLocalPhoto(blob,width,height);lastPhoto=photo;
   const result=await photoStore().add(photo);
   if(!current())return;
   if(result==="saved"){
    if(unsaved?.id===photo.id)unsaved=undefined;
    try{photos=await photoStore().list();}catch{/* image already saved; keep download available */}
    if(!photos.some(item=>item.id===photo.id))photos=[photo,...photos];
    if(token===version)setStatus(photoStore().persistent?`Saved locally · ${width}×${height} PNG.`:
      `Saved for this session · ${width}×${height} PNG. Download to keep after reload.`);
   }else{
    unsaved=photo;
    if(token===version)setStatus(result==="full"?"Album full. Download this capture from Album or delete a saved photo.":
      result==="too-large"?"This PNG is too large for the local album. Download it from Album.":
      "Local save unavailable. Download this capture from Album.");
   }
   selected=photo.id;
   if(root&&token===version&&pose){
    $("#photo-count").textContent=`Album (${photos.length})`;
    if(albumOpen)renderAlbum();
   }
  }catch(error){
   if(current()&&token===version){
    const message=error instanceof Error?error.message:"";
    const safe=["Tracing requires WebGPU.","A traced capture is already running.","No visible geometry to trace.","Trace did not converge.",TRACE_BUDGET_MESSAGE,"Trace timed out. Use Ray trace or Capture PNG."];
    setStatus(traced?(safe.includes(message)?message:"Traced capture unavailable. Select Rendered to capture the game view."):"Screenshot export unavailable. Try SDR display or lower render quality.");
   }
  }finally{
   busy=false;
   if(root&&pose)$<HTMLButtonElement>("#photo-shutter").disabled=false;
  }
 }
 function photoFocus(){
  if(!pose||!fNumber||traceMode!=="frame")return;
  return {focusM,focalMm:pose.value.focal,fNumber};
 }
 function updateFocusControls(){
  if(!root)return;
  const eligible=!!hooks.focusEligible?.()&&traceMode==="frame";
  const picker=$<HTMLSelectElement>("#photo-aperture"),input=$<HTMLInputElement>("#photo-focus");
  picker.disabled=!eligible;input.disabled=!eligible||!fNumber;
  $("#photo-focus-status").textContent=eligible?(fNumber?"Depth focus · Rendered":"Depth focus off"):"Depth focus unavailable in this capture mode";
 }
 function createUI(){
  if(root)return;
  root=document.createElement("section");root.id="mansion-photo-mode";root.hidden=true;
  root.setAttribute("aria-label","Photo mode");
  root.innerHTML=`
   <div id="photo-look" aria-hidden="true"></div>
   <div class="photo-top"><div><strong>Photo mode</strong><small>Drag to look · WASD/QE or buttons</small></div><button type="button" id="photo-exit" aria-label="Exit photo mode">Exit</button></div>
   <div class="photo-settings"><label>Renderer <select id="photo-renderer" aria-label="Capture renderer"><option value="frame">Rendered</option><option value="ray">Ray trace</option><option value="path">Path trace</option><option value="maximum">Path trace · Maximum</option></select></label><label>Lens <select id="photo-focal" aria-label="Photo focal length"></select></label>
   <label>Exposure <input id="photo-exposure" type="range" min="-2" max="2" step=".25" value="0"><output id="photo-ev">0.0 EV</output></label>
   <label>Aperture <select id="photo-aperture" aria-label="Photo aperture"><option value="0">Off</option>
   ${PHOTO_DOF.apertures.map(n=>`<option value="${n}">ƒ/${n}</option>`).join("")}</select></label>
   <label>Focus (m) <input type="number" id="photo-focus" aria-label="Focus distance in metres" min="0.3" max="300" step="0.1" value="3.5"></label>
   <small id="photo-focus-status">Depth focus off</small></div>
   <div class="photo-movement" aria-label="Photo camera movement">
    <button type="button" data-photo-move="forward" aria-label="Move camera forward">↑</button><button type="button" data-photo-move="up" aria-label="Raise camera">Rise</button>
    <button type="button" data-photo-move="left" aria-label="Move camera left">←</button><button type="button" data-photo-move="back" aria-label="Move camera backward">↓</button>
    <button type="button" data-photo-move="right" aria-label="Move camera right">→</button><button type="button" data-photo-move="down" aria-label="Lower camera">Lower</button>
   </div>
   <div class="photo-actions"><button type="button" id="photo-shutter">Capture PNG</button><button type="button" id="photo-bookmark">Save viewpoint</button><button type="button" id="photo-count" aria-expanded="false">Album</button><small id="photo-status" role="status"></small></div>
   <section id="photo-album" aria-label="Local photo album" hidden><h2>Local album</h2><p id="photo-storage"></p>
    <p id="photo-empty">No photographs saved yet.</p><div id="photo-list"></div><img id="photo-preview" alt="Selected local mansion photograph" hidden>
    <div class="photo-album-actions"><a id="photo-download" hidden>Download PNG</a><button type="button" id="photo-delete" hidden>Delete selected photo</button>
    <button type="button" id="photo-album-back">Back to camera</button></div>
   </section>`;
  document.body.append(root);
  $("#photo-exit").onclick=()=>close();
  $("#photo-shutter").onclick=requestCapture;
  $<HTMLSelectElement>("#photo-renderer").onchange=e=>{
   const value=(e.target as HTMLSelectElement).value;
   traceQuality=value==="maximum"?"maximum":"standard";
   traceMode=hooks.tracing?.()?(value==="ray"?"ray":value==="path"||value==="maximum"?"path":"frame"):"frame";
   updateFocusControls();
   setStatus(traceMode==="frame"?"Rendered game view.":"Traces the local scene. Rendering pauses during capture. Exit to cancel.");
  };
  $("#photo-bookmark").onclick=()=>{
   if(!pose)return;
   const native=nativeView(),p=pose.value;
   if(!native){setStatus("No mapped room available for this viewpoint.");return;}
   const room=photoBookmarkRoom(houseDirectory(),anchorZone,anchorFloor,p,native.room);
   const saved=saveView("photo",{room,x:p.x,y:p.y,z:p.z,floor:anchorFloor,yaw:p.yaw,pitch:p.pitch,fov:photoVerticalFov(p.focal,hooks.camera().aspect)});
   setStatus(saved?"Viewpoint saved in House Map → My mansion. No player movement.":"This viewpoint could not be saved.");
  };
   $<HTMLSelectElement>("#photo-aperture").onchange=e=>{
   const n=Number((e.target as HTMLSelectElement).value);
   fNumber=PHOTO_DOF.apertures.some(v=>v===n)?n:0;updateFocusControls();
  };
  const setFocus=(e:Event)=>{
   const input=e.target as HTMLInputElement,n=input.valueAsNumber;
   if(Number.isFinite(n))focusM=Math.min(PHOTO_DOF.maxFocusM,Math.max(PHOTO_DOF.minFocusM,n));
   input.value=String(focusM);
  };
  $<HTMLInputElement>("#photo-focus").onchange=setFocus;
  $("#photo-count").onclick=toggleAlbum;
  $("#photo-album-back").onclick=toggleAlbum;
  $<HTMLSelectElement>("#photo-focal").onchange=event=>pose?.setFocal(Number((event.target as HTMLSelectElement).value));
  $<HTMLInputElement>("#photo-exposure").oninput=event=>{
   if(!pose)return;pose.setExposure(Number((event.target as HTMLInputElement).value));
   $("#photo-ev").textContent=pose.value.exposure.toFixed(1)+" EV";
  };
  $("#photo-delete").onclick=async()=>{
   const item=photos.find(photo=>photo.id===selected);
   if(!item)return;
   try{await photoStore().remove(item.id);if(lastPhoto?.id===item.id)lastPhoto=undefined;selected=undefined;await refreshAlbum();}
   catch{setStatus("The selected local photo could not be deleted.");}
  };
  const surface=$("#photo-look");
  surface.addEventListener("pointerdown",e=>{
   if(!pose||albumOpen||look)return;
   look={id:e.pointerId,x:e.clientX,y:e.clientY};
   surface.setPointerCapture?.(e.pointerId);
  });
  surface.addEventListener("pointermove",e=>{
   if(!pose||!look||look.id!==e.pointerId)return;
   pose.aim(e.clientX-look.x,e.clientY-look.y);look.x=e.clientX;look.y=e.clientY;
  });
  const stopLook=(e:PointerEvent)=>{if(look?.id===e.pointerId)look=undefined;};
  for(const event of ["pointerup","pointercancel","lostpointercapture"])surface.addEventListener(event,stopLook as EventListener);
  for(const button of root.querySelectorAll<HTMLButtonElement>("[data-photo-move]")){
   button.addEventListener("pointerdown",e=>{
    if(!pose||albumOpen)return;e.preventDefault();held.set(e.pointerId,button.dataset.photoMove as Direction);
    button.setPointerCapture?.(e.pointerId);
   });
   const stop=(e:PointerEvent)=>{held.delete(e.pointerId);};
   for(const event of ["pointerup","pointercancel","lostpointercapture"])button.addEventListener(event,stop as EventListener);
   // Keyboard/screen-reader activation advances one short, bounded step.
   button.onclick=e=>{if(e.detail===0&&pose&&!albumOpen)nudge(button.dataset.photoMove as Direction);};
  }
 }
 function movement(dt:number,only?:Direction){
  if(!pose||albumOpen)return;
  const active=new Set<Direction>();
  if(only)active.add(only);
  else{for(const key of keys)if(directions[key])active.add(directions[key]);for(const direction of held.values())active.add(direction);}
  const flag=(direction:Direction)=>Number(active.has(direction));
  pose.move(flag("forward")-flag("back"),flag("right")-flag("left"),flag("up")-flag("down"),dt,
    (from,to)=>hooks.canTravel(anchorZone,anchorFloor,from,to));
 }
 function nudge(direction:Direction){for(let i=0;i<3;i++)movement(.055,direction);}
 function open(){
  if(pose)return true;
  if(!current()||!hooks.canEnter())return false;
  const camera=hooks.camera();anchorFloor=hooks.floor();anchorZone=hooks.zone();
  try{pose=new PhotoPose(camera.position,camera.rotation.y,camera.rotation.x,photoFocalForFov(camera.fov,camera.aspect),anchorFloor);}
  catch{return false;}
  version++;requested=false;albumOpen=false;clearMotion();createUI();
  traceMode="frame";traceQuality="standard";const picker=$<HTMLSelectElement>("#photo-renderer");picker.value=traceMode;
  for(const option of picker.options)if(option.value!=="frame"){
   option.disabled=!hooks.tracing?.();option.textContent=(option.value==="ray"?"Ray trace":option.value==="maximum"?"Path trace · Maximum":"Path trace")+(option.disabled?" · WebGPU required":"");
  }
  const lens=$<HTMLSelectElement>("#photo-focal");lens.replaceChildren();
  lens.add(new Option("Current view",String(pose.value.focal)));
  for(const value of PHOTO_FOCALS)lens.add(new Option(`${value} mm`,String(value)));
  lens.selectedIndex=0;
  focusM=photoFocusForZone(anchorZone);fNumber=0;
  $<HTMLSelectElement>("#photo-aperture").value="0";
  $<HTMLInputElement>("#photo-focus").value=String(focusM);updateFocusControls();
  $<HTMLInputElement>("#photo-exposure").value="0";$("#photo-ev").textContent="0.0 EV";
  $("#photo-album").hidden=true;$("#photo-count").setAttribute("aria-expanded","false");
  $<HTMLButtonElement>("#photo-shutter").disabled=busy;
  root!.hidden=false;document.documentElement.classList.add("mansion-photo-active");
  previousFocus=document.activeElement instanceof HTMLElement?document.activeElement:null;
  hooks.onEnter();
  setStatus("PNG of the game view only. No account, device UI or uploads.");
  if(lastPhoto&&!photos.length&&!unsaved)$("#photo-count").textContent="Album";
  $<HTMLButtonElement>("#photo-exit").focus();
  return true;
 }
 function close(){
  if(!pose)return;
  traceOwner.cancel();pose=undefined;version++;requested=false;albumOpen=false;clearMotion();releasePreview();
  if(root)root.hidden=true;
  document.documentElement.classList.remove("mansion-photo-active");
  hooks.onExit();
  if(previousFocus?.isConnected&&previousFocus.getClientRects().length&&getComputedStyle(previousFocus).visibility==="visible")previousFocus.focus();
  previousFocus=null;
 }
 window.addEventListener("keydown",e=>{
  if(e.code==="F8"&&!e.repeat&&!e.ctrlKey&&!e.altKey&&!e.metaKey){
   if((e.target as Element)?.closest?.("input,textarea,[contenteditable=true]")&&!pose)return;
   e.preventDefault();e.stopImmediatePropagation();if(pose)close();else hooks.request();return;
  }
  if(!pose)return;
  if(e.code==="Escape"){e.preventDefault();e.stopImmediatePropagation();if(albumOpen)toggleAlbum();else close();return;}
  const editing=(e.target as Element)?.closest?.("input,select,textarea,[contenteditable=true]");
  if(editing||e.ctrlKey||e.altKey||e.metaKey)return;
  if(e.code==="Tab"||e.code==="Enter")return;
  if(e.code==="Space"&&(e.target as Element)?.closest?.("button,a"))return;
  if(e.code==="Space"&&!e.repeat){e.preventDefault();e.stopImmediatePropagation();requestCapture();return;}
  if(directions[e.code]||e.code.startsWith("Arrow")){keys.add(e.code);e.preventDefault();}
  // Do not leak gameplay shortcuts (phone/chat/walk) while composing.
  e.stopImmediatePropagation();
 },{capture:true,signal:hooks.signal});
 window.addEventListener("keyup",e=>{if(pose&&keys.delete(e.code)){e.preventDefault();e.stopImmediatePropagation();}},{capture:true,signal:hooks.signal});
 window.addEventListener("blur",clearMotion,{signal:hooks.signal});
 document.addEventListener("visibilitychange",()=>{if(document.hidden)close();},{signal:hooks.signal});
 hooks.signal.addEventListener("abort",()=>{close();album?.close();root?.remove();root=undefined;},{once:true});
 return {
  get active(){return !!pose;},
  tracingFor(renderer:WebGPURenderer){return traceOwner.owns(renderer);},
  state:()=>({active:!!pose,pose:pose?{...pose.value}:null,focus:pose?photoFocus()??null:null,requested,busy,status:statusText,albumOpen,localCount:photos.length}),
  open,close,
  step(dt:number){
   if(!pose)return;
   if(!hooks.canEnter()||hooks.zone()!==anchorZone||Math.abs(hooks.floor()-anchorFloor)>.05){close();return;}
   movement(dt);
   const turn=Number(keys.has("ArrowRight"))-Number(keys.has("ArrowLeft"));
   const tilt=Number(keys.has("ArrowDown"))-Number(keys.has("ArrowUp"));
   if(turn||tilt)pose.aim(turn*dt*280,tilt*dt*280);
  },
  render<T>(renderer:{toneMappingExposure:number},canvas:HTMLCanvasElement,draw:(focus?:PhotoDepthOfField)=>T):T{
   if(!pose)return draw();
   return view(hooks.camera(),renderer,pose.value,()=>{
    const requestedFocus=photoFocus(),focus=photoPresentFocus(requestedFocus,!!hooks.focusEligible?.(),traceMode==="frame");
    const result=draw(focus);
    const state=$("#photo-focus-status"),message=requestedFocus?(canvas.dataset.photoFocus==="active"?"Depth focus active":"Depth focus unavailable · set Aperture Off"):hooks.focusEligible?.()&&traceMode==="frame"?"Depth focus off":"Depth focus unavailable in this capture mode";
    if(state.textContent!==message)state.textContent=message;
    if(requested&&!busy){
     if(requestedFocus&&canvas.dataset.photoFocus!=="active"){
      requested=false;setStatus("Depth focus unavailable. Set Aperture Off to capture a sharp view.");
      $<HTMLButtonElement>("#photo-shutter").disabled=false;return result;
     }
     requested=false;busy=true;
     const token=version;
     if(traceMode!=="frame"){
      const ctx=hooks.tracing?.(),mode=traceMode,quality=traceQuality;
      if(!ctx){busy=false;setStatus("Tracing requires WebGPU.");$<HTMLButtonElement>("#photo-shutter").disabled=false;return result;}
      // Clone the composition camera while the local pose and EV are active.
      const camera=hooks.camera().clone(),exposure=renderer.toneMappingExposure,job=new AbortController();
      traceOwner.begin(ctx.renderer,job);
      const pending=import("./photo-trace.ts").then(({captureTracedPhoto})=>captureTracedPhoto({...ctx,camera,exposure,mode,quality,
       signal:job.signal,progress:text=>{if(current()&&token===version)setStatus(text);}}))
       .then(photo=>{job.signal.throwIfAborted();return photo;})
       .finally(()=>traceOwner.finish(job));
      void saveCapture(pending,token,true);return result;
     }
     // Snapshot the actual submitted frame into one detached SDR sRGB
     // surface before the presentation buffer can be recycled. Encoding
     // then runs asynchronously without depending on later game frames.
     let copy:HTMLCanvasElement|undefined;
     try{
      copy=snapshotPhotoCanvas(canvas);
      const pending=capturePhoto(copy);
      const scratch=copy;void pending.finally(()=>{scratch.width=scratch.height=1;}).catch(()=>{});
      void saveCapture(pending,token);
     }catch{
      if(copy)copy.width=copy.height=1;
      busy=false;setStatus("Screenshot readback unavailable. Try a lower resolution or SDR display.");
      $<HTMLButtonElement>("#photo-shutter").disabled=false;
     }
    }
    return result;
   });
  },
 };
}
