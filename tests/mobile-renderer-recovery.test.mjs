import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import {createRendererRecovery} from "../src/rooms/renderer-recovery.ts";
import {trackRoomRendererLoss} from "../src/rooms/renderer-loss.ts";

const nextTurn=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(overrides={},timeout=100,mobile=true){
  const controller=new AbortController(),state={now:0,visible:true,native:true},events=[];
  const recovery=createRendererRecovery({
    now:()=>state.now,signal:controller.signal,visible:()=>state.visible,isNative:()=>state.native,
    retire:()=>events.push("retire"),starting:()=>events.push("start"),
    open:async(force)=>{events.push(force?"gl":"gpu");return {};},
    install:()=>events.push("install"),discard:()=>events.push("discard"),
    failed:()=>events.push("failed"),waiting:(s,d)=>events.push(["wait",s,d]),
    ...overrides,
  },timeout,mobile);
  return {controller,state,events,recovery};
}

test("mobile permits one uncancelable opening through asynchronous late retirement",async()=>{
  let finish,finishCleanup,opens=0,discards=0;
  const f=fixture({open:()=>{opens++;return new Promise(resolve=>finish=resolve)},discard:()=>{discards++;return new Promise(resolve=>finishCleanup=resolve)}},5);
  await f.recovery.request("device-lost");
  assert.equal(opens,1);assert.equal(f.recovery.stats.recoveryPendingOpen,1);
  assert.ok(f.events.some(e=>Array.isArray(e)&&e[1]==="pending"));
  f.state.now=60000;
  for(let i=0;i<100;i++)assert.equal(f.recovery.request("device-lost"),undefined);
  finish({});await nextTurn();
  assert.equal(discards,1);assert.equal(f.recovery.stats.recoveryPendingOpen,1);
  assert.equal(f.recovery.request("device-lost"),undefined);
  finishCleanup();await nextTurn();
  assert.equal(f.recovery.stats.recoveryPendingOpen,0);
  const second=f.recovery.request("device-lost");await nextTurn();assert.equal(opens,2);
  finish({});await second;assert.equal(f.recovery.stats.restored,0);
  f.recovery.presented(60016,true,1);assert.equal(f.recovery.stats.restored,1);
});

test("mobile only attempts one native per unhealthy episode then bounded fallback; three attempts stop the loop",async()=>{
  const f=fixture();
  await f.recovery.request("device-lost");
  assert.equal(f.recovery.stats.recoveryEpisodeAttempts,1);
  // A single successful frame is not proof of a stable replacement.
  f.recovery.presented(100,true,1);
  f.state.now=14999;assert.equal(f.recovery.request("device-lost"),undefined);
  f.state.now=15000;await f.recovery.request("device-lost");
  f.state.now=44999;assert.equal(f.recovery.request("device-lost"),undefined);
  f.state.now=45000;await f.recovery.request("device-lost");
  f.state.now=120000;
  assert.equal(f.recovery.request("device-lost"),undefined);
  assert.equal(f.recovery.request("device-lost"),undefined);
  assert.deepEqual(f.events.filter(e=>e==="gpu"||e==="gl"),["gpu","gl","gl"]);
  assert.equal(f.events.filter(e=>Array.isArray(e)&&e[1]==="exhausted").length,1);
  assert.equal(f.recovery.stats.recoveryExhausted,true);
});

test("sustained visible frames reset the mobile episode allowance, but a hidden or stalled interval cannot",async()=>{
  const f=fixture();
  await f.recovery.request("device-lost");
  for(let i=0;i<=40;i++)f.recovery.presented(i*100,true,i+1);
  f.recovery.presented(4500,false,0);
  f.recovery.presented(20000,true,100);
  assert.equal(f.recovery.stats.recoveryEpisodeAttempts,1);
  // A single giant time jump with no progress is not health evidence.
  f.recovery.presented(31000,true,100);
  assert.equal(f.recovery.stats.recoveryEpisodeAttempts,1);
  for(let i=0;i<=100;i++)f.recovery.presented(32000+i*100,true,101+i);
  assert.equal(f.recovery.stats.recoveryEpisodeAttempts,0);
  f.state.now=60001;await f.recovery.request("device-lost");
  assert.deepEqual(f.events.filter(e=>e==="gpu"||e==="gl"),["gpu","gpu"]);
});

test("memory-pressure on mobile opens compatibility directly; ordinary desktop cadence stays unchanged",async()=>{
  const mobile=fixture();await mobile.recovery.request("memory-pressure");
  assert.ok(mobile.events.includes("gl"));assert.ok(!mobile.events.includes("gpu"));
  const desktop=fixture({},100,false);await desktop.recovery.request("memory-pressure");
  desktop.state.now=4000;await desktop.recovery.request("queue-stalled");
  assert.deepEqual(desktop.events.filter(e=>e==="gpu"||e==="gl"),["gpu","gl"]);
  assert.equal(Object.hasOwn(desktop.recovery.stats,"recoveryEpisodeAttempts"),false);
});

test("rejected and timed-out candidates do not restart hidden/aborted mobile sessions",async()=>{
  const f=fixture({open:async()=>{throw Error("initialization failed")}});
  await f.recovery.request("device-lost");await nextTurn();
  f.state.now=15000;f.state.visible=false;
  assert.equal(f.recovery.request("device-lost"),undefined);
  f.state.visible=true;f.controller.abort();
  assert.equal(f.recovery.request("device-lost"),undefined);
  assert.equal(f.recovery.stats.attempts,1);
});

function monitorFixture(){
  const seen=[];
  const renderer={onDeviceLost:info=>seen.push(["native",info.api]),onError:info=>seen.push(["validation",info.type])};
  const monitor=trackRoomRendererLoss(renderer);
  return {monitor,renderer,seen};
}
test("early native device and WebGL context events are captured before owner attach, memory reason cannot be overwritten",()=>{
  const f=monitorFixture();
  f.renderer.onError({type:"GPUValidationError"});
  assert.equal(f.monitor.reason,null);
  f.renderer.onError({type:"GPUOutOfMemoryError"});
  f.renderer.onDeviceLost({api:"WebGPU"});
  f.monitor.attach(reason=>f.seen.push(["owner",reason]));
  assert.equal(f.monitor.reason,"memory-pressure");
  assert.deepEqual(f.seen,[["validation","GPUValidationError"],["native","WebGPU"],["owner","memory-pressure"]]);
  f.monitor.retire();
  f.renderer.onDeviceLost({api:"WebGL"});f.renderer.onError({type:"GPUInternalError"});
  assert.equal(f.seen.length,3);
});
test("WebGL context loss before delayed DOM event cannot be presented or overwrite an already-fatal reason",()=>{
  const f=monitorFixture();let lost=false;
  f.monitor.attach(reason=>f.seen.push(["owner",reason]));
  const gl={isContextLost:()=>lost};
  assert.equal(f.monitor.checkGL(gl),null);
  lost=true;assert.equal(f.monitor.checkGL(gl),"device-lost");
  f.renderer.onDeviceLost({api:"WebGL"});
  assert.deepEqual(f.seen,[["owner","device-lost"],["native","WebGL"]]);
});

const rendererSource=readFileSync(new URL("../src/rooms/renderer.ts",import.meta.url),"utf8");
const runtimeSource=readFileSync(new URL("../src/rooms/runtime.ts",import.meta.url),"utf8");
function realStartup({loss,configureFails=false}={}){
  const body=rendererSource.slice(rendererSource.indexOf("async function createRoomRenderer("),rendererSource.indexOf("\nasync function configureRoomRenderer("));
  const source=stripTypeScriptTypes(body,{mode:"strip"});
  const events=[];
  class FakeRenderer{
    onDeviceLost=info=>events.push(["default",info.api]);
    onError=()=>{};
    async init(){
      events.push("init");
      if(loss)this.onDeviceLost({api:loss});
    }
  }
  const fn=new Function("WebGPURenderer","navigator","isAppleTouchDevice","matchMedia","hdrEligibility","HalfFloatType","UnsignedByteType","trackRoomRendererLoss","retireAbandonedNativeDevice","NativeHDRPresentationError","WebGPUCoordinateSystem","configureRoomRenderer","disposeBackend","loadGraphics","roomSampleCount",source+";return createRoomRenderer")(
    FakeRenderer,{gpu:{}},()=>false,()=>({matches:false}),()=>false,{},{},trackRoomRendererLoss,()=>{},Error,2000,
    async()=>{events.push("configure");if(configureFails)throw Error("config error");return {healthy:true}},
    async()=>{events.push("dispose")},()=>({q:"high"}),()=>4
  );
  return {fn,events};
}
test("actual renderer startup rejects loss during WebGPU and WebGL init, retiring before fallback; healthy path unchanged",async()=>{
  for(const api of ["WebGPU","WebGL"]){
    const f=realStartup({loss:api});await assert.rejects(f.fn({},{}),/lost during initialization/);
    assert.deepEqual(f.events,["init",["default",api],"dispose"]);
  }
  const failed=realStartup({configureFails:true});await assert.rejects(failed.fn({},{}),/config error/);
  assert.deepEqual(failed.events,["init","configure","dispose"]);
  const healthy=realStartup();assert.deepEqual(await healthy.fn({},{}),{healthy:true});
  assert.deepEqual(healthy.events,["init","configure"]);
});

test("runtime checks live context both before pose save and after draw before acknowledging submission",()=>{
  const guard=runtimeSource.slice(runtimeSource.indexOf("function poseReady(){"),runtimeSource.indexOf("\n",runtimeSource.indexOf("function poseReady(){")));
  let lost=false;
  const output={lost:false,backlog:{failed:false},checkLoss:()=>lost};
  const pose=new Function("visiblePose","output",guard+";return poseReady")({live:true},output);
  assert.equal(pose(),true);lost=true;assert.equal(pose(),false);
  const start=runtimeSource.indexOf("  if(output.checkLoss?.()||output.lost){suspendGraphics(now);return;}");
  const end=runtimeSource.indexOf("\n  frameMeter.observePhases",start);
  assert.ok(start>0&&end>start);
  const events=[];
  output.backlog.submitted=()=>events.push("ack");
  const submit=new Function("output","suspendGraphics","now",runtimeSource.slice(start,end));
  submit(output,()=>events.push("suspend"),5);assert.deepEqual(events,["suspend"]);
  lost=false;submit(output,()=>events.push("suspend"),6);assert.deepEqual(events,["suspend","ack"]);
});
