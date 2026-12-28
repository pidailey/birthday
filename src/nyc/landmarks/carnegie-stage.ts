import * as THREE from "three";
import type {WebGPURenderer} from "three/webgpu";
import {buildCarnegieResidualShell} from "../mesh.ts";
import {markCityExterior} from "../lighting-scope.ts";
import {cityBuildingProfile} from "../facade-architecture/city-building-profile.ts";
import {planOriginalFacade} from "../facade-architecture/regenerated-building.ts";
import {RegeneratedFacadeStage,retireRegeneratedGroup} from "../regenerated-facade-stage.ts";
import type {CityMaterials} from "../materials.ts";
import type {LandmarkEntry} from "../landmark-owner.ts";
import {CARNEGIE_MAX_TEXTURE_DIMENSION} from "./carnegie-identity.ts";
import {actualCarnegieTextures,disposeCarnegieActual,loadCarnegieActual} from "./carnegie-model.ts";
import type {CarnegieResidualPlan} from "./carnegie-residual.ts";

export type CarnegieGPUContext={
  key:object;limit:number;valid:()=>boolean;ready:()=>boolean;
  frame:()=>Promise<void>;upload:(t:THREE.Texture)=>void;
  compile:(model:THREE.Group)=>Promise<void>;fence:(signal:AbortSignal)=>Promise<void>;
};
const check=(ctx:CarnegieGPUContext,signal:AbortSignal)=>{if(signal.aborted||!ctx.valid())throw Error("Carnegie staging owner retired.")};
function cancelableFrame(frame:()=>Promise<void>,signal:AbortSignal,deadlineMs?:number){
  return new Promise<void>((resolve,reject)=>{
    let settled=false,timer:ReturnType<typeof setTimeout>|undefined;
    const finish=(failed:boolean,error?:unknown)=>{
      if(settled)return;settled=true;clearTimeout(timer);signal.removeEventListener("abort",stop);
      if(failed)reject(error);else resolve();
    };
    const stop=()=>finish(true,Error("Carnegie frame canceled."));
    signal.addEventListener("abort",stop,{once:true});
    if(signal.aborted){stop();return}
    if(deadlineMs!==undefined)timer=setTimeout(()=>finish(true,Error("Carnegie GL fence deadline.")),deadlineMs);
    try{void frame().then(()=>finish(false),e=>finish(true,e))}catch(e){finish(true,e)}
  });
}
async function next(ctx:CarnegieGPUContext,s:AbortSignal){check(ctx,s);await cancelableFrame(ctx.frame,s);check(ctx,s)}
async function wait(ctx:CarnegieGPUContext,s:AbortSignal){check(ctx,s);while(!ctx.ready())await next(ctx,s)}
export async function carnegieRendererFence(renderer:WebGPURenderer,signal:AbortSignal){
  const start=performance.now(),context=renderer.getContext();
  if(renderer.coordinateSystem===THREE.WebGPUCoordinateSystem){
    const queue=(context as GPUCanvasContext).getConfiguration?.()?.device.queue;
    if(!queue)throw Error("Carnegie GPU queue unavailable.");
    let timer:ReturnType<typeof setTimeout>|undefined,stop:()=>void=()=>{};
    try{
      await Promise.race([queue.onSubmittedWorkDone(),new Promise<never>((_,reject)=>{
        stop=()=>reject(Error("Carnegie GPU fence canceled."));signal.addEventListener("abort",stop,{once:true});
        if(signal.aborted)stop();timer=setTimeout(()=>reject(Error("Carnegie GPU fence deadline.")),5000);
      })]);
    }finally{clearTimeout(timer);signal.removeEventListener("abort",stop)}
    return;
  }
  const gl=context as WebGL2RenderingContext;
  if(gl.isContextLost())throw Error("Carnegie GL context lost.");
  const fence=gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE,0);if(!fence)throw Error("Carnegie GL fence unavailable.");
  try{
    gl.flush();
    for(;;){
      if(signal.aborted||gl.isContextLost()||performance.now()-start>5000)throw Error("Carnegie GL fence canceled.");
      const state=gl.clientWaitSync(fence,0,0);
      if(state===gl.ALREADY_SIGNALED||state===gl.CONDITION_SATISFIED)return;
      if(state===gl.WAIT_FAILED)throw Error("Carnegie GL fence failed.");
      await cancelableFrame(()=>new Promise<void>(r=>requestAnimationFrame(()=>r())),signal,Math.max(1,5000-(performance.now()-start)));
    }
  }finally{gl.deleteSync(fence)}
}
export function createCarnegieGPUContext(renderer:WebGPURenderer,scene:THREE.Scene,camera:THREE.Camera,limit:number,valid:()=>boolean,ready:()=>boolean):CarnegieGPUContext{
  return {key:renderer,limit,valid,ready,frame:()=>new Promise<void>(resolve=>requestAnimationFrame(()=>resolve())),upload:t=>renderer.initTexture(t),
    compile:g=>renderer.compileAsync(g,camera,scene),fence:s=>carnegieRendererFence(renderer,s)};
}
const retiredCandidates=new WeakSet<THREE.Group>();
export function disposeCarnegieCandidate(root:THREE.Group){
  if(retiredCandidates.has(root))return;retiredCandidates.add(root);
  const children=[...root.children],errors:unknown[]=[];
  const clean=(f:()=>void)=>{try{f()}catch(e){errors.push(e)}};
  clean(()=>root.removeFromParent());
  for(const child of children){
    if(child instanceof THREE.Group){
      if(child.userData.carnegieActual)clean(()=>disposeCarnegieActual(child));
      else clean(()=>retireRegeneratedGroup(child));
    }
    clean(()=>root.remove(child));
  }
  if(errors.length===1)throw errors[0];
  if(errors.length)throw new AggregateError(errors,"Carnegie candidate retirement failed.");
}
export async function buildCarnegieCandidate(plan:CarnegieResidualPlan,entry:LandmarkEntry,m:CityMaterials,ctx:CarnegieGPUContext,signal:AbortSignal,loadActual=loadCarnegieActual){
  if(ctx.limit<CARNEGIE_MAX_TEXTURE_DIMENSION)throw Error("Full-quality Carnegie texture size unsupported.");
  await wait(ctx,signal);
  const root=new THREE.Group();root.name="Actual Carnegie exterior plus exact original-compatible townhouse residual";
  // Detached shader precompile must use the same local city-only receiver
  // scope as the eventual city root; object ancestry is otherwise different.
  markCityExterior(root);
  let stage:RegeneratedFacadeStage|undefined;
  try{
    const actual=await loadActual(plan,signal);root.add(actual);check(ctx,signal);
    const townhouse=plan.townhouse.building,profile=cityBuildingProfile(townhouse),facade=planOriginalFacade(townhouse,profile);
    if(!facade||profile.wall!=="brown-brick"||facade.edges.length!==16)throw Error("Original townhouse architecture plan unavailable.");
    stage=new RegeneratedFacadeStage(townhouse,profile,facade,m);
    while(!stage.ready){await wait(ctx,signal);stage.step(256,3,3);await next(ctx,signal)}
    const complete=stage.take();stage=undefined;root.add(complete.group);
    const foundation=complete.group.getObjectByName("Mapped below-grade facade foundation");
    if(!(foundation instanceof THREE.Group))throw Error("Townhouse original foundation unavailable.");
    retireRegeneratedGroup(foundation); // exact source-edge UV foundation will replace it
    root.add(buildCarnegieResidualShell(plan,m));
    root.userData.carnegieResidual={generated:true,townhouse:complete.cost,footings:plan.footings.length,originalSourceOwner:plan.source[3]};
    // Upload only this actual source's textures, one per frame, without
    // reducing source resolution; fence every four operations to bound queue.
    const textures=actualCarnegieTextures(actual);
    for(let i=0;i<textures.length;i++){
      await wait(ctx,signal);ctx.upload(textures[i]);if(i%4===3)await ctx.fence(signal);await next(ctx,signal);
    }
    // Candidate remains detached (old fallback still visible). Use the true
    // world matrix and the actual scene illumination for material/geometry
    // preparation, then restore local transform before atomic owner attach.
    entry.mesh.updateWorldMatrix(true,false);root.matrixAutoUpdate=false;
    root.matrix.copy(entry.mesh.matrixWorld);root.updateMatrixWorld(true);
    const culls=new Map<THREE.Mesh,boolean>();root.traverse(o=>{if(o instanceof THREE.Mesh){culls.set(o,o.frustumCulled);o.frustumCulled=false}});
    await wait(ctx,signal);await ctx.compile(root);check(ctx,signal);await ctx.fence(signal);check(ctx,signal);
    for(const [mesh,value] of culls)mesh.frustumCulled=value;
    root.matrix.identity();root.matrixAutoUpdate=true;root.updateMatrixWorld(true);
    root.userData.carnegieStaged={textureUploads:textures.length,gpuFence:true,compiled:true};
    return root;
  }catch(e){
    const errors:unknown[]=[e];try{stage?.dispose()}catch(cleanup){errors.push(cleanup)}
    try{disposeCarnegieCandidate(root)}catch(cleanup){errors.push(cleanup)}
    if(errors.length>1)throw new AggregateError(errors,"Carnegie staging and retirement failed.");
    throw e;
  }
}
