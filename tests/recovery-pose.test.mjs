import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createRenderBacklog} from "../src/video-render.ts";
import {createRendererDiagnostics} from "../src/rooms/renderer-diagnostics.ts";

const runtime=readFileSync(new URL("../src/rooms/runtime.ts",import.meta.url),"utf8");

// Exercise the exact pagehide registrations, in their runtime order, with real
// EventTarget/AbortSignal semantics. A backgrounded BFCache page must survive.
function hide(persisted){
  const session=new AbortController(), target=new EventTarget();
  const saved=[];
  const before=runtime.split("function schedule(")[0].split("\n").filter(s=>s.includes('addEventListener("pagehide"')).join("\n");
  const after=runtime.split("function startSaver(){")[1].split("async function resumeRoom")[0].split("\n").filter(s=>s.includes('addEventListener("pagehide"')||s.includes('saveBeforePagehide=saveRoom')).join("\n");
  assert.ok(before.includes("pagehide"));
  new Function("addEventListener","runtimeSignal","runtimeSession","startingSession","saveRoom",
    "let saveBeforePagehide;"+before+"\n"+after)(target.addEventListener.bind(target),session.signal,session,session,()=>saved.push(session.signal.aborted));
  const e=new Event("pagehide");Object.defineProperty(e,"persisted",{value:persisted});target.dispatchEvent(e);
  return {saved,aborted:session.signal.aborted};
}
test("pagehide saves the last stable pose before non-persisted unload aborts the room",()=>{
  assert.deepEqual(hide(false),{saved:[false],aborted:true});
  assert.deepEqual(hide(true),{saved:[false],aborted:false});
});

// Exercise the production saver with isolated in-memory browser storage, not a
// string search for its guard. The valid last pose must outlive a bad frame.
function savedWith(overrides={}){
  const ctx={awake:true,cupBusy:false,sitting:null,echoOpen:false,photoMode:null,tw:null,studioFocus:null,window:{},PHN:{held:false},fallen:false,
    camera:{position:{x:31,z:32}},floorHeight:()=>0,houseZone:()=>"foyer",L:{},yaw:.5,home:{inWing:false,onStreet:false},holdStreetSave:null,streetSave:()=>false,
    poseReady:()=>true,...overrides};
  const key="birthday-save1",original=JSON.stringify({v:1,room:{version:5,x:5,z:6,floor:0,yaw:0},unrelated:{keep:true}});
  let record=original;
  ctx.localStorage={getItem:k=>k===key?record:null,setItem:(k,v)=>{assert.equal(k,key);record=v;}};
  const body=runtime.slice(runtime.indexOf("function rememberStanding("),runtime.indexOf("function startSaver(){"));
  new Function(...Object.keys(ctx),'let lastRoomSave="",lastStoredSave="",lastStanding,standingDirty=false;'+body+';saveRoom()')(...Object.values(ctx));
  return {record:JSON.parse(record),changed:record!==original};
}
test("autosave and final save cannot replace a valid save with a reset, tween, overlay or non-finite pose",()=>{
  assert.equal(savedWith().changed,true);
  for(const state of [{poseReady:()=>false},{tw:{}},{studioFocus:{}},{window:{WINFULL:true}},{photoMode:{active:true}},{camera:{position:{x:NaN,z:1}}},{floorHeight:()=>Infinity},{yaw:NaN},{houseZone:()=>"elevator"},{houseZone:()=>"speaker-gallery"}])
    assert.equal(savedWith(state).changed,false);
  assert.deepEqual(savedWith().record.unrelated,{keep:true});
});
test("retired fences cannot resume control; replacement needs its own visible completed frame",async()=>{
  const {createVisiblePoseGate}=await import("../src/rooms/visible-pose.ts");
  const fake=()=>{const fences=[]; const backlog=createRenderBacklog({onSubmittedWorkDone:()=>new Promise((yes,no)=>fences.push({yes,no}))});return {backlog,fences};};
  const a=fake(),b=fake(),c=fake(),gate=createVisiblePoseGate(a);
  assert.equal(gate.live,false);
  a.backlog.submitted(0);assert.equal(gate.observe(a,true,a.backlog.completed,4),false);
  a.fences[0].yes();await Promise.resolve();assert.equal(gate.observe(a,true,a.backlog.completed,16),true);
  assert.equal(gate.lose(50),true);assert.equal(gate.lose(55),false);assert.equal(gate.time(6000),50);
  gate.install(b);b.backlog.submitted(70);b.backlog.retire();b.fences[0].yes();await Promise.resolve();
  assert.equal(b.backlog.completed,0);assert.equal(gate.observe(b,true,b.backlog.completed,4000),false);
  assert.equal(gate.observe(a,true,100,4000),false);
  gate.lose(4011);gate.install(c);c.backlog.submitted(5000);c.fences[0].yes();await Promise.resolve();
  assert.equal(gate.observe(c,false,c.backlog.completed,5100),false);assert.equal(gate.time(5900),50);
  assert.equal(gate.observe(c,true,c.backlog.completed,6000),true);
  assert.equal(gate.time(6000),50);assert.equal(gate.time(6032),82);
  assert.equal(gate.observe(c,true,9,6500),false);
});
test("WebGL first successful draw acknowledges its own generation; a failed native fence does not",async()=>{
  const gl=createRenderBacklog();assert.equal(gl.completed,0);gl.submitted(1);assert.equal(gl.completed,1);gl.retire();gl.submitted(3);assert.equal(gl.completed,1);
  const bad=createRenderBacklog({onSubmittedWorkDone:()=>Promise.reject(Error("device lost"))});bad.submitted(1);await Promise.resolve();assert.equal(bad.failed,true);assert.equal(bad.completed,0);
});

test("the real tick freezes a running transition until its replacement frame, with no invisible jump",async()=>{
  const {createVisiblePoseGate}=await import("../src/rooms/visible-pose.ts");
  const faults=createRendererDiagnostics();
  // Run the actual first half of tick; stop before the large visual/audio
  // scene graph. Stubs record input/tween integration, not pixels or hardware.
  const tick=runtime.slice(runtime.indexOf("function tick(now){"),runtime.indexOf("var roomPowered=housePower.on",runtime.indexOf("function tick(now){")))+"}";
  const suspend=runtime.slice(runtime.indexOf("function suspendGraphics(now){"),runtime.indexOf("function tick(now){"));
  const pauseStart=runtime.indexOf("function pauseRestoredMobileCity(){");
  const pause=runtime.slice(pauseStart,runtime.indexOf('document.addEventListener("visibilitychange"',pauseStart));
  const first={native:true,backlog:createRenderBacklog(),lost:false,setUrbanGrade(){}},next={...first,backlog:createRenderBacklog()};
  const visiblePose=createVisiblePoseGate(first),events=[];
  const env={visiblePose,saveBeforePagehide:undefined,runtimeSignal:{aborted:false},requestAnimationFrame(){},document:{hidden:false,pointerLockElement:null},
    window:{WINFULL:false},housePower:{updateLighting(){}},mobileVideoBudget:false,G:{fps:60},studioFocus:null,tw:{t:{rz:0}},
    awake:false,sitting:null,echoOpen:false,photoMode:null,stage:{},camera:{position:{}},stalled:()=>false,gesture:{drag:()=>null},frameMeter:{reset(){}},
    resolution:{clearSamples(){}},releaseMovement:()=>events.push("released"),dropSunShadows(){},atmosphere:{disableEnhanced(){}},
    recovery:{presented(){}},rendererFaults:faults,rendererContext:presented=>({native:first.native,hdr:false,apple:false,samples:4,width:800,height:600,zone:"gallery",exposure:.9,lost:first.lost,presented,reason:"device-lost"}),frameStage:null,recoverRenderer:()=>events.push("requested"),twStep:t=>events.push(["tween",t]),home:{step:()=>events.push("stepped")}};
  const runner=new Function("first",...Object.keys(env),'let output=first,last=0,photoRequested=0,restoredHintPending=false;function poseReady(){return visiblePose.live&&!output.lost&&!output.backlog.failed;}'+pause+suspend+tick+'return {tick,install(x){output=x;visiblePose.install(x)}}')(first,...Object.values(env));
  first.backlog.submitted(0);runner.tick(10);assert.ok(events.includes("stepped"));events.length=0;
  first.lost=true;runner.tick(50);runner.tick(1000);
  assert.deepEqual(events,["released","requested","requested"]);const captured=faults.read(env.rendererContext(false)).lastRendererFailure;assert.equal(captured.generation,1);assert.equal(captured.failureReason,"device-lost");assert.equal(captured.stage,"backend");assert.equal(captured.presentedBeforeLoss,true);assert.equal(captured.observedAtMs,50);events.length=0;
  runner.install(next);runner.tick(3500);assert.deepEqual(events,[]);
  next.backlog.submitted(3600);env.document.hidden=true;runner.tick(3650);assert.deepEqual(events,[]);
  env.document.hidden=false;runner.tick(4000);
  assert.deepEqual(events,["released",["tween",50],"stepped"]);
  events.length=0;runner.tick(4032);assert.deepEqual(events,[["tween",82],"stepped"]);
  faults.capture=()=>{throw Error("synthetic diagnostics fault")};next.lost=true;events.length=0;runner.tick(4100);assert.deepEqual(events,["released","requested"]);
});
