export type TraceMode="ray"|"path";
export const TRACE_BUDGET_MESSAGE="This scene exceeds the device’s tracing budget. Select Rendered, then Capture PNG.";
export function traceProfile(mode:TraceMode,width:number,height:number,mobile=false,quality:"standard"|"maximum"="standard"){
 if(![width,height].every(v=>Number.isSafeInteger(v)&&v>0))throw Error("Invalid capture size.");
 const maximum=mode==="path"&&quality==="maximum";
 const edge=mobile?960:maximum?3840:1920,pixels=mobile?518400:maximum?8294400:2073600;
 const scale=Math.min(1,edge/Math.max(width,height),Math.sqrt(pixels/(width*height)));
 const w=Math.max(1,Math.floor(width*scale)),h=Math.max(1,Math.floor(height*scale));
 // Retain output and resident-scene ceilings; opt-in Maximum buys integration time, not a bigger mobile snapshot.
 // A deeper path is split into smaller dispatches, not a larger GPU burst.
 const bounces=mode==="path"?(maximum?(mobile?14:16):(mobile?8:10)):(mobile?2:4);
 const samples=mode==="path"?(maximum?(mobile?256:1536):(mobile?32:192)):(mobile?8:16);
 const transparent=mode==="path"?(maximum?(mobile?22:24):(mobile?12:16)):(mobile?6:10);
 const subsurface=mode==="path"?(maximum?(mobile?8:12):(mobile?4:8)):(mobile?1:2);
 const workLimit=mobile?16384:65536;
 const baseline=mode==="path"?(maximum?34:24):9;
 const dispatch=Math.min(w*h,workLimit,Math.floor(workLimit*Math.min(1,baseline/(bounces+transparent+subsurface))));
 return {width:w,height:h,bounces,samples,transparent,subsurface,dispatch,
   glossyFilter:maximum?(mobile?.55:.25):mobile?1:.65,indirectClamp:maximum?(mobile?18:30):mobile?10:16,
   maxBytes:(mobile?80:256)*1024*1024,maxTriangles:mobile?750000:3200000,maxInstances:mobile?50000:220000};
}
