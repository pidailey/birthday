/**
 * Backend-initialization-only MSAA policy. WebGPU has single- and four-sample
 * render targets here, not a two-sample intermediate. Keep the established
 * desktop/Android path and high-quality Apple presets; reserve expensive
 * multisampling for explicit High/Ultra on native Apple hardware. The Apple
 * compatibility and temporary recovery backends use a single sample, even
 * on Ultra. A fresh normal entry reads the saved tier again.
 */
export function roomSampleCount(apple:boolean,forceWebGL:boolean,quality?:string,recovering=false):0|4 {
  return apple && (recovering || forceWebGL || (quality!=="high" && quality!=="ultra")) ? 0 : 4;
}
