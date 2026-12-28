export type TraceMode="ray"|"path";
export const TRACE_BUDGET_MESSAGE="This scene exceeds the device’s tracing budget. Select Rendered, then Capture PNG.";
export function traceProfile(mode:TraceMode,width:number,height:number,mobile=false,quality:"standard"|"maximum"="standard"){
 if(![width,height].every(v=>Number.isSafeInteger(v)&&v>0))throw Error("Invalid capture size.");
 const maximum=mode==="path"&&quality==="maximum";
 const edge=mobile?960:maximum?3840:1920,pixels=mobile?518400:maximum?8294400:2073600;
 const scale=Math.min(1,edge/Math.max(width,height),Math.sqrt(pixels/(width*height)));
 return {width:Math.max(1,Math.floor(width*scale)),height:Math.max(1,Math.floor(height*scale)),
   bounces:mode==="path"?(maximum?12:8):2,samples:mode==="path"?(maximum?(mobile?128:1024):mobile?32:96):8,transparent:mode==="path"?(maximum?18:12):6,
   maxBytes:(mobile?80:256)*1024*1024,maxTriangles:mobile?750000:3200000,maxInstances:mobile?50000:220000};
}
