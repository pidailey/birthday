import { Scene,WebGPUCoordinateSystem,type PerspectiveCamera } from "three";
import type {WebGPURenderer} from "three/webgpu";
import { WebGPUPathTracer } from "three-gpu-pathtracer/webgpu";
import { GenerateMeshBVHWorker } from "three-mesh-bvh/worker";
import {traceProfile,type TraceMode} from "./photo-trace-policy.ts";
import {traceFence,TRACE_PROGRESS_TIMEOUT_MS} from "./photo-trace-fence.ts";
import {snapshotTraceScene} from "./photo-trace-scene.ts";
import {capturePhoto} from "./photo-capture.ts";
type Request={renderer:WebGPURenderer;scene:Scene;camera:PerspectiveCamera;exposure:number;mode:TraceMode;quality?:"standard"|"maximum";mobile:boolean;signal:AbortSignal;progress:(s:string)=>void};
function frame(signal:AbortSignal){
 signal.throwIfAborted();
 return new Promise<void>((resolve,reject)=>{
   const abort=()=>{cancelAnimationFrame(id);reject(new DOMException("Capture cancelled","AbortError"));};
   const id=requestAnimationFrame(()=>{signal.removeEventListener("abort",abort);resolve();});
   signal.addEventListener("abort",abort,{once:true});
 });
}
// Actual scene-ray integration on a WebGPU compute device. This is not a screen-
// space effect, nor a claim that fixed-function ray-tracing hardware is used.
const active=new WeakSet<WebGPURenderer>();
function gpuQueue(renderer:WebGPURenderer){
 const context=renderer.getContext() as GPUCanvasContext;
 return context.getConfiguration?.()?.device.queue??
   (renderer.backend as unknown as {device?:GPUDevice}).device?.queue;
}
export async function captureTracedPhoto(request:Request){
 const {renderer}=request;
 if(renderer.coordinateSystem!==WebGPUCoordinateSystem)throw Error("Tracing requires WebGPU.");
 if(active.has(renderer))throw Error("A traced capture is already running.");
 const queue=gpuQueue(renderer);if(!queue)throw Error("Tracing requires WebGPU.");
 active.add(renderer);
 try{return await runTrace(request,queue)}finally{active.delete(renderer)}
}
async function runTrace({renderer,scene,camera,exposure,mode,quality,mobile,signal,progress}:Request,queue:GPUQueue){
 const p=traceProfile(mode,renderer.domElement.width,renderer.domElement.height,mobile,quality);
 signal.throwIfAborted();progress("Preparing visible geometry…");
 // Finish the last gameplay draw before allocating the scene snapshot.
 await traceFence(queue,signal);await frame(signal);
 const shot=snapshotTraceScene(scene,camera,p);let tracer:WebGPUPathTracer|undefined;
 let lastProgress=performance.now(),previousSamples=0;
 try{
  signal.throwIfAborted();tracer=new WebGPUPathTracer(renderer);tracer.setBVHWorker(GenerateMeshBVHWorker);
  tracer.synchronizeRenderSize=false;tracer.setSize(p.width,p.height);tracer.renderToCanvas=false;
  tracer.minSamples=1;tracer.renderDelay=0;tracer.fadeDuration=0;tracer.dynamicLowRes=false;
  tracer.maxSamples=p.samples;tracer.maxBounces=p.bounces;tracer.maxTransparentBounces=p.transparent;
  tracer.maxSubsurfaceBounces=p.subsurface;tracer.multipleImportanceSampling=true;
  // Tighter glossy filtering and a higher indirect clamp expose highlights as explicit sample counts rise.
  tracer.filterGlossyFactor=p.glossyFilter;tracer.clampIndirect=p.indirectClamp;
  tracer.adaptiveFrameBudget=false;tracer.frameBudget=p.dispatch;
  tracer.addEventListener("progress",e=>{if(!signal.aborted&&!document.hidden){
   if(e.stage==="building")progress("Building geometry index…");
   if(e.stage==="compiling")progress("Preparing ray kernels…");
  }});
  // setScene replaces and aborts an in-flight BVH build using its public API.
  // Finish the replacement before disposing the tracer or its isolated arrays.
  let cancelling:Promise<void>|undefined;
  const cancelBuild=()=>{cancelling=tracer!.setScene(new Scene(),camera).catch(()=>{});};
  signal.addEventListener("abort",cancelBuild,{once:true});
  try{await tracer.setScene(shot.world,camera);}
  finally{signal.removeEventListener("abort",cancelBuild);if(cancelling)await cancelling;}
  signal.throwIfAborted();
  progress("Tracing samples…");let next=0;
  while(!tracer.complete){
   await frame(signal);signal.throwIfAborted();
   if(performance.now()-lastProgress>TRACE_PROGRESS_TIMEOUT_MS)throw Error("Trace timed out. Use Ray trace or Capture PNG.");
   if(document.hidden)throw new DOMException("Capture cancelled","AbortError");
   tracer.renderSample();
   await traceFence(queue,signal);
   if(!tracer.compiling&&performance.now()>next){
    const samples=await tracer.getSampleCountsAsync();next=performance.now()+1100;
    if(samples.avg>previousSamples){previousSamples=samples.avg;lastProgress=performance.now();}
    if(!signal.aborted)progress("Tracing · "+Math.floor(samples.avg)+" / "+p.samples+" samples");
   }
  }
  signal.throwIfAborted();
  const counts=await tracer.getSampleCountsAsync();
  if(counts.min<p.samples)throw Error("Trace did not converge.");
  signal.throwIfAborted();
  // Present the accumulated rays, not the rasterized preview. Preserve the
  // actual game's tone curve, photo exposure, and SDR screenshot conversion.
  const original=renderer.toneMappingExposure,prior=renderer.getRenderTarget();
  const scratch=document.createElement("canvas");scratch.width=p.width;scratch.height=p.height;
  try{
   renderer.toneMappingExposure=exposure;
   tracer.renderTo(null,{output:"accumulated"});
   const ctx=scratch.getContext("2d",{alpha:false,colorSpace:"srgb"});if(!ctx)throw Error("Photo export unavailable.");
   ctx.drawImage(renderer.domElement,0,0,p.width,p.height);
  }finally{renderer.toneMappingExposure=original;renderer.setRenderTarget(prior);}
  try{return await capturePhoto(scratch);}finally{scratch.width=scratch.height=1;}
 }finally{
  // Cancellation may occur with a command in flight. Give submitted work a
  // bounded completion window before disposing its transient resources.
  if(tracer)try{await traceFence(queue,new AbortController().signal,1200)}catch{/* device may be lost */}
  try{tracer?.dispose();}finally{shot.dispose();}
 }
}
