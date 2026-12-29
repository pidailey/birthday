import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createDrawWatchdog,MOBILE_QUEUE_STALL_MS,createRenderBacklog} from "../src/video-render.ts";
import {createRendererRecovery} from "../src/rooms/renderer-recovery.ts";
import {trackRoomRendererLoss} from "../src/rooms/renderer-loss.ts";

test("mobile watchdog does not declare a healthy native queue lost after one unobserved five-second RAF gap",()=>{
  const watch=createDrawWatchdog(true);
  assert.equal(watch(0,true,4),false);
  assert.equal(watch(5000,true,4),false);
  // The actual browser fence is delivered after this resumed poll.
  assert.equal(watch(5016,false,5),false);
  assert.equal(watch(5032,true,5),false);
  assert.equal(watch(7600,true,5),false);
  assert.equal(watch(7616,false,6),false);
  const desktop=createDrawWatchdog();
  assert.equal(desktop(0,true,4),false);
  assert.equal(desktop(2499,true,4),false);
  assert.equal(desktop(2500,true,4),true);
});

test("mobile watchdog requires eight seconds of observed no-progress; intermittent progress/visibility renews the window",()=>{
  const watch=createDrawWatchdog(true);
  for(let t=0;t<MOBILE_QUEUE_STALL_MS;t+=100)assert.equal(watch(t,true,7),false);
  assert.equal(watch(MOBILE_QUEUE_STALL_MS,true,7),true);
  assert.equal(watch(8100,true,8),false);
  for(let t=8200;t<=15000;t+=100)assert.equal(watch(t,true,8),false);
  assert.equal(watch(15100,false,8),false);
  assert.equal(watch(50000,true,8),false);
  assert.equal(watch(60000,true,8),false);
  for(let t=60100;t<67750;t+=100)assert.equal(watch(t,true,8),false);
  assert.equal(watch(67750,true,8),true);
});

test("actual queue rejection is immediately failed, not hidden by the mobile stall grace",async()=>{
  const queue=createRenderBacklog({onSubmittedWorkDone:()=>Promise.reject(Error("GPU device lost"))},4);
  const watch=createDrawWatchdog(true);
  queue.submitted(0);await Promise.resolve();
  assert.equal(queue.failed,true);assert.equal(queue.ready,false);
  assert.equal(watch(0,true,queue.completed),false);
  // Verify runtime handles actual fence failure separately and BEFORE the
  // watchdog, and polls actual context loss before either path.
  const src=readFileSync(new URL("../src/rooms/runtime.ts",import.meta.url),"utf8");
  const poll=src.indexOf("output.checkLoss?.();",src.indexOf("function tick(now){"));
  const failed=src.indexOf("if(canDraw&&output.native&&!output.lost&&output.backlog.failed){",poll);
  const mark=src.indexOf('output.reason="queue-failed"',failed);
  const guard=src.indexOf("if(stalled(now,roomSubmission&&output.native&&!output.lost&&!output.backlog.ready,output.backlog.completed))",mark);
  assert.ok(poll>0&&failed>poll&&mark>failed&&guard>mark);
  assert.match(src,/traceOwned=photoMode\?\.tracingFor\?\.\(renderer\)/);
  assert.match(src,/roomSubmission=canDraw&&!traceOwned/);
  assert.match(src,/var drawRoom=roomSubmission&&!output\.lost&&output\.backlog\.ready/);
  assert.match(src,/const stalled=createDrawWatchdog\(mobileVideoBudget\)/);
});

function fixture(){
  let now=0;
  const opens=[];
  const r=createRendererRecovery({now:()=>now,signal:new AbortController().signal,visible:()=>true,isNative:()=>true,
    retire(){},open:async force=>{opens.push(force?"webgl":"webgpu");return{}},install(){},discard(){},starting(){},failed(){}},100,true);
  return {r,opens,time:t=>now=t,stable:start=>{for(let i=0;i<=100;i++)r.presented(start+i*100,true,i+1);}};
}

test("a recovered native owner with 10s of actual completed frames can retry native again within a minute, never immediately fallback by old global cooldown",async()=>{
  const f=fixture();
  await f.r.request("device-lost");
  f.stable(1000);
  assert.equal(f.r.stats.recoveryEpisodeAttempts,0);
  f.time(16000);await f.r.request("queue-stalled");
  assert.deepEqual(f.opens,["webgpu","webgpu"]);
  // A repeat fault without that second generation presenting remains one
  // native attempt per unhealthy episode.
  f.time(31000);await f.r.request("device-lost");
  assert.deepEqual(f.opens,["webgpu","webgpu","webgl"]);
});

test("native attempts are still bounded across repeatedly stable episodes in a 120s rolling window",async()=>{
  const f=fixture();
  await f.r.request("device-lost");
  f.stable(1000);
  f.time(16000);await f.r.request("device-lost");
  f.stable(17000);
  f.time(32000);await f.r.request("device-lost");
  assert.deepEqual(f.opens,["webgpu","webgpu","webgl"]);
  // Fake fixture can report native again to prove the rolling budget itself
  // reopens only after the first historical native attempt expires. In real
  // runtime a GL owner stays GL until explicit fresh startup.
  f.stable(33000);
  f.time(120000);await f.r.request("device-lost");
  assert.deepEqual(f.opens,["webgpu","webgpu","webgl","webgpu"]);
});

test("non-draw scene errors keep the same native backend and pause rather than blindly choose WebGL on repeated failure",async()=>{
  const f=fixture();
  await f.r.request("scene-failed");
  f.time(15000);await f.r.request("scene-failed");
  f.time(45000);assert.equal(f.r.request("scene-failed"),undefined);
  f.time(300000);assert.equal(f.r.request("scene-failed"),undefined);
  assert.deepEqual(f.opens,["webgpu","webgpu"]);
  assert.equal(f.r.stats.recoveryExhausted,true);
});

test("desktop scene exception recovery is separately bounded on the same API without changing ordinary desktop loss policy",async()=>{
  let now=0;const opens=[],waits=[];
  const r=createRendererRecovery({now:()=>now,signal:new AbortController().signal,visible:()=>true,isNative:()=>true,
    retire(){},open:async force=>{opens.push(force?"webgl":"webgpu");return{}},install(){},discard(){},starting(){},failed(){},waiting:s=>waits.push(s)},100,false);
  await r.request("scene-failed");
  now=15000;await r.request("scene-failed");
  now=45000;await r.request("scene-failed");
  now=105000;assert.equal(r.request("scene-failed"),undefined);
  now=200000;assert.equal(r.request("scene-failed"),undefined);
  assert.deepEqual(opens,["webgpu","webgpu","webgpu"]);
  assert.equal(waits.filter(s=>s==="exhausted").length,1);

  // The budget of a fresh desktop scene episode renews only on actual
  // completed frames, so isolated scene issues do not permanently disable it.
  let time=0;const clean=[];
  const healthy=createRendererRecovery({now:()=>time,signal:new AbortController().signal,visible:()=>true,isNative:()=>true,
    retire(){},open:async force=>{clean.push(force?"webgl":"webgpu");return{}},install(){},discard(){},starting(){},failed(){}},100,false);
  for(let j=0;j<4;j++){
    time=j*16000;await healthy.request("scene-failed");
    for(let i=0;i<=100;i++)healthy.presented(time+1000+i*100,true,i+1);
  }
  assert.deepEqual(clean,["webgpu","webgpu","webgpu","webgpu"]);
});

test("actual replacement install recalibrates exposure from admitted renderer, restores previous owner baseline on failed installation",()=>{
  const src=readFileSync(new URL("../src/rooms/runtime.ts",import.meta.url),"utf8");
  const from=src.indexOf("  install({output:next,canvas}){"),to=src.indexOf("  discard:",from);
  assert(from>0&&to>from);
  const method=src.slice(from,to);
  function fixture(original,nextExposure,fail){
    const oldOutput={renderer:{toneMappingExposure:original},lost:true},oldCanvas={};
    const event={mounted:0,disposed:0,ready:0};
    const build=new Function("oldOutput","oldCanvas","event","fail",`
      let output=oldOutput,renderer=output.renderer,glEl=oldCanvas,baseExposure=renderer.toneMappingExposure;
      let restoredHintPending=false;
      const rendererFaults={installed(){}};
      const stage={},resolution={afterRecovery(){}},frameMeter={reset(){}},viewportTransaction={reset(){}},
      flushViewport=()=>{},applyAniso=()=>{},attachEffects=()=>{if(fail)throw Error("fixture install failure")},applySunShadows=()=>{},
      mountRoomCanvas=()=>event.mounted++,visiblePose={install(){event.ready++}},releaseEffects=()=>event.disposed++,
      ensureRoomCanvas=()=>{},document={createElement:()=>({})};
      const hooks={${method}};
      return {install:hooks.install,read:()=>({baseExposure,output,renderer,glEl,restoredHintPending})};
    `);
    const f=build(oldOutput,oldCanvas,event,fail);
    const output={renderer:{toneMappingExposure:nextExposure},lost:false,checkLoss:()=>false},canvas={};
    if(fail){
      assert.throws(()=>f.install({output,canvas}),/fixture install failure/);
      assert.equal(f.read().baseExposure,original);assert.equal(f.read().output,oldOutput);assert.equal(f.read().renderer,oldOutput.renderer);
      assert.equal(f.read().glEl,oldCanvas);assert.deepEqual(event,{mounted:0,disposed:1,ready:0});
    }else{
      f.install({output,canvas});assert.equal(f.read().baseExposure,nextExposure);assert.equal(f.read().output,output);
      assert.equal(f.read().restoredHintPending,true);assert.deepEqual(event,{mounted:1,disposed:0,ready:1});
    }
  }
  fixture(.7,.9,false);fixture(.9,.7,false);fixture(.7,.9,true);fixture(.9,.7,true);
});


test("native validation errors are counted without marking device loss or exposing raw error text",()=>{
  const delegated=[];
  const renderer={onDeviceLost(){},onError(info){delegated.push(info.type)}};
  const loss=trackRoomRendererLoss(renderer);
  renderer.onError({type:"GPUValidationError",message:"fixture private context"});
  renderer.onError({type:"GPUValidationError"});
  renderer.onError({type:"GPUError"});
  assert.equal(loss.validationErrors,2);
  assert.equal(loss.reason,null);
  assert.deepEqual(delegated,["GPUValidationError","GPUValidationError","GPUError"]);
  renderer.onError({type:"GPUOutOfMemoryError"});
  assert.equal(loss.reason,"memory-pressure");
  assert.equal(loss.validationErrors,2);
  loss.retire();
  renderer.onError({type:"GPUValidationError"});
  assert.equal(loss.validationErrors,2);
  const src=readFileSync(new URL("../src/rooms/renderer.ts",import.meta.url),"utf8");
  assert.match(src,/get validationErrors\(\)\{return loss\.validationErrors;\}/);
});
