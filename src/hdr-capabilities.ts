// The display's dynamic-range media query is only a prerequisite. The
// browser must also accept an extended-range floating-point GPU canvas.
export type DisplayFormat="sdr"|"hdr10"|"dv";
export type HdrStatus = "checking" | "ready" | "display-sdr" | "webgpu-unavailable" | "apple-protected" | "canvas-sdr" | "unverified";

export function hdrEligibility({highDynamicRange,hasWebGPU,appleProtected}: {
  highDynamicRange:boolean;hasWebGPU:boolean;appleProtected:boolean;
}): HdrStatus {
  if(!highDynamicRange)return "display-sdr";
  if(appleProtected)return "apple-protected";
  if(!hasWebGPU)return "webgpu-unavailable";
  return "checking";
}

export function isExtendedHdrCanvas(configuration?: {
  format?:string; toneMapping?:{mode?:string};
} | null) {
  return configuration?.format === "rgba16float" && configuration.toneMapping?.mode === "extended";
}

// Mobile may request HDR only while a native capability verification is
// possible. Desktop preview preferences keep their established behavior.
export function canChooseHdrPreset(mobile:boolean,status:HdrStatus){
  return !mobile||status==="checking"||status==="ready";
}
export function effectiveDisplayPreset(requested:DisplayFormat,mobile:boolean,status:HdrStatus,requireConfirmed=false):DisplayFormat{
  if(requested==="sdr"||!mobile)return requested;
  return canChooseHdrPreset(true,status)&&(!requireConfirmed||status==="ready")?requested:"sdr";
}
// The room will perform its existing actual native-canvas verification.
// Do not discard saved preferences merely because the current display or
// browser cannot present them. The effective launch mode is SDR on that device.
export function effectiveGameDisplayMode(requested:DisplayFormat,mobile:boolean,status:HdrStatus){
  return Number(effectiveDisplayPreset(requested,mobile,status)!=="sdr");
}
// Unsupported and not-yet-verified mobile previews stay neutral SDR. The
// loading image is ordinary SDR even after a supported HDR GPU preview.
export function effectivePreviewMode(requested:number,mobile:boolean,status:HdrStatus){
  return mobile&&status!=="ready"?0:requested;
}

export function hdrStatusText(status: HdrStatus,mobile=false): string {
  if(mobile)switch(status){
    case "checking": return "Checking native HDR output. Standard (SDR) is available now.";
    case "display-sdr": return "This display reports standard dynamic range. Standard (SDR) is selected.";
    case "webgpu-unavailable": return "HDR requires native WebGPU. Standard (SDR) is selected.";
    case "apple-protected": return "HDR display detected. The protected iPhone/iPad graphics path uses SDR.";
    case "canvas-sdr": return "Extended HDR canvas output is unavailable. Standard (SDR) is selected.";
    case "unverified": return "Native HDR output could not be verified. Standard (SDR) is selected.";
  }

  switch(status){
    case "checking": return "Checking actual browser HDR output…";
    case "ready": return "Extended HDR canvas confirmed. The game checks again at launch.";
    case "display-sdr": return "This display reports standard dynamic range. HDR presets are previewed in SDR.";
    case "webgpu-unavailable": return "HDR display detected, but browser WebGPU is unavailable. The game uses SDR.";
    case "apple-protected": return "HDR display detected. The protected iPhone/iPad graphics path uses SDR.";
    case "canvas-sdr": return "HDR display detected, but extended WebGPU canvas output is unavailable. The game uses SDR.";
    case "unverified": return "HDR canvas could not be verified. The game retries the capability check at launch and falls back to SDR if needed.";
  }
}
