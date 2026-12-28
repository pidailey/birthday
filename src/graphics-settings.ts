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

export function presetForDevice(q: keyof typeof GRAPHICS_PRESETS, mobile: boolean) {
  const preset = GRAPHICS_PRESETS[q];
  return mobile && q === "ultra" ? { ...preset, res: "auto" } : preset;
}

// Medium desktop gets optical bloom without AO. High and Ultra add contact
// and ambient shadows. Mobile and Apple keep their protected paths.
export function wantsRoomPostFX(q: keyof typeof GRAPHICS_PRESETS, reflections: Reflections, mobile: boolean, apple: boolean) {
  return !apple && (reflections === "high" || (!mobile && q !== "low"));
}

export function wantsFineTreeDetail(q:keyof typeof GRAPHICS_PRESETS,mobile:boolean) {
  return !mobile&&(q==="high"||q==="ultra");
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
  const fresh = { scaleVersion: 1, ...presetForDevice(mobile?"med":"ultra",mobile), fps: "0", meter: 0, drs: 1 };
  // Keep existing explicit preferences and the legacy missing-field defaults.
  // New desktops prefer picture quality; mobile remains allocation-safe.
  const defaults = { ...fresh, ...GRAPHICS_PRESETS.med };
  try {
    const saved = JSON.parse(localStorage.getItem(GRAPHICS_KEY) ?? "null");
    if (!saved || typeof saved !== "object") return fresh;
    const { rt, pt, reflections, q, res, an, fps, meter, drs, md } = saved;
    // Upgrade the old phone Ultra preset once. Subsequent manual scale choices win.
    const oldUltra = mobile && !saved.scaleVersion && q === "ultra" && res === "1.5" &&
      an === "16" && reflections === "high";
    return {
      ...defaults,
      ...(Object.hasOwn(GRAPHICS_PRESETS, q) ? { q } : {}),
      res: !oldUltra && ["0.75", "1", "1.5", "2"].includes(res) ? res : "auto",
      ...(typeof an === "string" ? { an } : {}),
      ...(typeof fps === "string" ? { fps } : {}),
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
