import {graphicsDevice,type GraphicsDeviceInfo} from "./device-graphics-profile.ts";
import {loadGraphics,MOBILE_GRAPHICS_CONTROLS,MOBILE_GRAPHICS_REQUEST_EVENT,appleGraphicsHelp,mobilePostHelp,type MobileGraphicsRequest} from "./graphics-settings.ts";

const mobileHelp="Quality changes render scale, texture filtering, material detail and reflections. FPS remains an independent limit. Auto and Dynamic resolution stay within device buffer limits.";
/** In-game Settings, reachable without returning to the bedroom Echo. Uses
 * the live room preference handler, not a separate conflicting storage copy. */
export function mobileGraphicsControls(container:HTMLElement,info:GraphicsDeviceInfo=navigator,target:Window=window,doc:Document=document){
  const device=graphicsDevice(info);if(!device.mobile)return null;
  const section=doc.createElement("section");section.className="phone-input-options";
  const title=doc.createElement("h2");title.textContent="Game graphics";section.append(title);
  const help=doc.createElement("p");help.textContent=mobileHelp;section.append(help);
  const deviceHelp=doc.createElement("p");deviceHelp.textContent=device.apple?appleGraphicsHelp:mobilePostHelp;section.append(deviceHelp);
  const fpsHelp=doc.createElement("p");fpsHelp.textContent="30 FPS is the balanced starting limit. Select 60 or Max if your device sustains it. Phone and video playback can use a temporary 30 FPS guard.";section.append(fpsHelp);
  const controls=new Map<string,HTMLSelectElement>();
  const live=doc.createElement("p");live.setAttribute("role","status");live.setAttribute("aria-live","polite");
  const query=(key?:string,value?:string)=>{
    const detail:MobileGraphicsRequest=key===undefined?{}:{key,value};
    target.dispatchEvent(new CustomEvent(MOBILE_GRAPHICS_REQUEST_EVENT,{detail}));
    return detail;
  };
  function render(detail:MobileGraphicsRequest){
    const settings=detail.settings??loadGraphics(true),valid=!!detail.settings;
    for(const [key,select] of controls){const value=(settings as Record<string,unknown>)[key];select.value=String(value??"");select.disabled=!valid;}
    const status=detail.live;
    live.textContent=!valid?"Game graphics controls become available when the room renderer opens.":!status||status.lost?"Renderer recovering. Graphics preferences are retained.":status.presented&&status.width>0&&status.height>0?
      `Last rendered: ${status.native?"WebGPU":"WebGL 2"} · ${status.hdr?"HDR active":"SDR active"} · ${status.width} × ${status.height} · ${Math.round(status.ratio*100)}% CSS scale · MSAA ${status.samples>1?status.samples+"×":"Off"} · ${status.effects==="contact"?"Contact shading + bloom":status.effects==="bloom"?"Bloom":status.effects==="off"?"Post-processing off":"Effects pending"}`:
      "Settings applied; waiting for the first rendered frame.";
  }
  for(const [key,label,options] of MOBILE_GRAPHICS_CONTROLS){
    if(key==="postfx"&&device.apple)continue;
    const wrapper=doc.createElement("label"),select=doc.createElement("select");
    wrapper.textContent=label;
    select.setAttribute("aria-label",label);for(const [value,text] of options){const option=doc.createElement("option");option.value=value;option.textContent=text;select.append(option)}
    controls.set(key,select);wrapper.append(select);section.append(wrapper);
    select.onchange=()=>render(query(key,select.value));
  }
  section.append(live);section.addEventListener("focusin",()=>render(query()));container.append(section);render(query());
  return section;
}
