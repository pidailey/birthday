import type {generateMarbleMaps} from "./marble-surface.ts";
type Pair=ReturnType<typeof generateMarbleMaps>;
export type SurfaceMaps=Record<"tile"|"stone"|"plaster"|"limestone",Pair>;

// Overlap the exact procedural pixels with renderer negotiation. Transfer
// ownership once. Restricted workers fall back to the synchronous bakers.
export function prepareSurfaces(mobile:boolean,signal?:AbortSignal,
  launch=()=>new Worker(new URL("./surface-worker.ts",import.meta.url),{type:"module"})){
  return new Promise<SurfaceMaps|undefined>(resolve=>{
    if(signal?.aborted){resolve(undefined);return}
    let worker:Worker|undefined;
    const cancel=()=>finish();
    const timer=setTimeout(cancel,4000);
    function finish(maps?:SurfaceMaps){
      clearTimeout(timer);
      signal?.removeEventListener("abort",cancel);
      worker?.terminate();
      worker=undefined;
      resolve(maps);
    }
    try{
      worker=launch();
      signal?.addEventListener("abort",cancel,{once:true});
      worker.onmessage=({data})=>finish(data);
      worker.onerror=event=>{event.preventDefault();cancel()};
      worker.onmessageerror=cancel;
      worker.postMessage(mobile);
    }catch{cancel()}
  });
}
