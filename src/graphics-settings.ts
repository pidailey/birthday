import {calibratedExposure} from "./rooms/display-photometry.ts";
export const GRAPHICS_KEY = "birthday-gfx5";
export type Reflections = "off" | "baked" | "high";

export const GRAPHICS_PRESETS = {
  low: { q: "low", res: "0.75", an: "2", reflections: "off", md: 0 },
  med: { q: "med", res: "auto", an: "4", reflections: "baked", md: 0 },
  high: { q: "high", res: "auto", an: "8", reflections: "baked", md: 1 },
  ultra: { q: "ultra", res: "1.5", an: "16", reflections: "high", md: 1 },
} as const;
export const REFLECTION_OPTIONS = [["off", "Off"], ["baked", "Baked"], ["high", "High"]] as const;
export type MobilePostFX="off"|"bloom"|"auto";
export const MOBILE_POST_OPTIONS=[["off","Off"],["bloom","Bloom"],["auto","Auto"]] as const;
export const MOBILE_QUALITY_OPTIONS=[["low","Low"],["med","Medium · Balanced"],["high","High"],["ultra","Ultra"]] as const;
export const MOBILE_SCALE_OPTIONS=[["auto","Auto"],["0.75","75%"],["1","100%"],["1.5","150%"],["2","200%"]] as const;
export const MOBILE_ANISO_OPTIONS=[["1","Off"],["2","2×"],["4","4×"],["8","8×"],["16","16×"]] as const;
export const MOBILE_FPS_OPTIONS=[["30","30 FPS"],["60","60 FPS"],["0","Max"]] as const;
const mobilePostPreset={low:"off",med:"off",high:"bloom",ultra:"auto"} as const;
export const appleGraphicsHelp="Apple WebGPU starts without MSAA on Low/Medium and requests 4× on High/Ultra. Reload for the selected tier; recovery and compatibility may use MSAA Off. Apple post-processing stays protected.";
export const mobilePostHelp="Bloom uses a lighter optical glow graph. Auto uses contact shading and bloom only with High reflections. Off keeps the base scene and selected reflections.";

const toggleOptions=[["0","Off"],["1","On"]] as const;
export const MOBILE_GRAPHICS_CONTROLS=[
  ["q","Quality preset",MOBILE_QUALITY_OPTIONS],
  ["res","Render scale",MOBILE_SCALE_OPTIONS],
  ["fps","Frame rate limit",MOBILE_FPS_OPTIONS],
  ["drs","Dynamic resolution",toggleOptions],
  ["an","Texture sharpness",MOBILE_ANISO_OPTIONS],
  ["md","Material detail",toggleOptions],
  ["reflections","Reflections",REFLECTION_OPTIONS],
  ["postfx","Post-processing",MOBILE_POST_OPTIONS],
  ["meter","FPS counter",toggleOptions],
] as const;
export function validMobileGraphicsSelection(key:string,value:string,apple=false){
  if(key==="postfx"&&apple)return false;
  return MOBILE_GRAPHICS_CONTROLS.some(([k,,options])=>k===key&&options.some(([v])=>v===value));
}


export function presetForDevice(q: keyof typeof GRAPHICS_PRESETS, mobile: boolean) {
  const preset = GRAPHICS_PRESETS[q];
  return mobile ? { ...preset, ...(q==="ultra"?{res:"auto"}:{}), postfx:mobilePostPreset[q] } : preset;
}

// Medium desktop gets optical bloom without AO. High and Ultra add contact
// and ambient shadows. Mobile and Apple keep their protected paths.
export function wantsRoomPostFX(q: keyof typeof GRAPHICS_PRESETS, reflections: Reflections, mobile: boolean, apple: boolean, postfx?:MobilePostFX) {
  if(apple)return false;
  if(mobile&&postfx==="off")return false;
  if(mobile&&postfx==="bloom")return true;
  return reflections === "high" || (!mobile && q !== "low");
}
// Android Bloom selects the existing compact optical graph rather than the
// contact-shading graph. Apple is still protected; desktop behavior unchanged.
export function compactRoomPostFX(q:keyof typeof GRAPHICS_PRESETS,reflections:Reflections,mobile:boolean,postfx?:MobilePostFX){
  return mobile&&postfx==="bloom"||q==="med"&&reflections!=="high";
}

export function wantsSunShadows(q: keyof typeof GRAPHICS_PRESETS, mobile: boolean, apple: boolean) {
  return q === "ultra" && !mobile && !apple;
}

// The street needs real directional occlusion in addition to baked contact
// shading. Keep the indoor and mobile recovery policies intact. Medium Auto
// may use it on the native desktop backend; WebGL2 opts in at High or Ultra.
export function wantsExteriorSunShadows(q: keyof typeof GRAPHICS_PRESETS, mobile: boolean, apple: boolean, native: boolean, detail=false) {
  // Explicit Manhattan Detail opts compatible desktop WebGL into the real
  // cached sun map even if the general graphics preset is Medium. Auto
  // can still recover to the bounded geometry-derived approximation.
  return !mobile && !apple && (q==="ultra" || q==="high" || q==="med" && (native||detail));
}

// Fixed, calibrated exposure keeps cinema scenes stable rather than
// allowing auto-exposure pumping. HDR retains the established calibration.
export function displayToneProfile(hdr: boolean) {
  return hdr ? {curve:"extended-filmic",exposure:calibratedExposure(true)} as const : {curve:"agx",exposure:calibratedExposure(false)} as const;
}

export function loadGraphics(mobile: boolean) {
  // A new handset favors sustained 30 FPS over an uncapped initial draw. A
  // saved explicit Max/60 choice is retained and the frame limit is independent
  // of reselecting a quality preset. Desktop remains byte-equivalent.
  const fresh = { scaleVersion: 1, ...presetForDevice(mobile?"med":"ultra",mobile), fps: mobile?"30":"0", meter: 0, drs: 1 };
  // Keep existing explicit preferences and the legacy missing-field defaults.
  // New desktops prefer picture quality; mobile remains allocation-safe.
  const defaults = { ...fresh, ...GRAPHICS_PRESETS.med };
  try {
    const saved = JSON.parse(localStorage.getItem(GRAPHICS_KEY) ?? "null");
    if (!saved || typeof saved !== "object") return fresh;
    const { rt, pt, reflections, q, res, an, fps, meter, drs, md, postfx } = saved;
    // Upgrade the old phone Ultra preset once. Subsequent manual scale choices win.
    const oldUltra = mobile && !saved.scaleVersion && q === "ultra" && res === "1.5" &&
      an === "16" && reflections === "high";
    return {
      ...defaults,
      ...(Object.hasOwn(GRAPHICS_PRESETS, q) ? { q } : {}),
      res: !oldUltra && ["0.75", "1", "1.5", "2"].includes(res) ? res : "auto",
      ...(typeof an === "string" && (!mobile||MOBILE_ANISO_OPTIONS.some(([v])=>v===an)) ? { an } : {}),
      ...(typeof fps === "string" && (!mobile||MOBILE_FPS_OPTIONS.some(([v])=>v===fps)) ? { fps } : {}),
      ...(mobile?{postfx:MOBILE_POST_OPTIONS.some(([v])=>v===postfx)?postfx as MobilePostFX:"auto" as const}:{}),
      meter: Number(Boolean(meter)),
      drs: drs === undefined ? defaults.drs : Number(Boolean(drs)),
      md: Number(Boolean(md ?? (q === "high" || q === "ultra"))),
      reflections: REFLECTION_OPTIONS.some(([value]) => value === reflections) ? reflections as Reflections :
        reflections === "live" ? "baked" : rt ? pt ? "high" : "baked" : (q === "low" ? "off" : defaults.reflections),
    };
  } catch {
    return fresh;
  }
}

export type GraphicsPreferences=ReturnType<typeof loadGraphics>;
export type MobileGraphicsRequest={key?:string;value?:string;settings?:GraphicsPreferences;live?:{
  lost:boolean;presented:boolean;native:boolean;hdr:boolean;width:number;height:number;ratio:number;samples:number;effects:string;
}};
export const MOBILE_GRAPHICS_REQUEST_EVENT="graphics:mobile-preferences";

// Explicit recovery choice only: never change a player's preset simply because
// startup failed. Ordinary Retry remains available with the chosen settings.
export function saveMobileLowRetryPreferences(){
  try {
    const next={...loadGraphics(true),...presetForDevice("low",true),fps:"30",drs:1};
    localStorage.setItem(GRAPHICS_KEY,JSON.stringify(next));
    return true;
  }catch{return false;}
}
