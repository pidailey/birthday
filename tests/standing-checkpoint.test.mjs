import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {streetSave,streetRecoveryGuard} from "../src/nyc/continuous-ground.ts";

const runtime=readFileSync(new URL("../src/rooms/runtime.ts",import.meta.url),"utf8");
const checkpoint=runtime.slice(runtime.indexOf('var lastRoomSave='),runtime.indexOf('async function resumeRoom('));
const registration=runtime.split("function schedule(")[0].split("\n").filter(s=>s.includes('addEventListener("pagehide"')).join("\n");
const suspend=runtime.slice(runtime.indexOf("function suspendGraphics(now){"),runtime.indexOf("function tick(now){"));
const foyer={version:5,L:{room:1},x:18,z:18.25,floor:0,yaw:0,wing:false};
const street={...foyer,x:19,z:35,city:true};
function fixture(initial=foyer){
 const page=new EventTarget(),document=new EventTarget(),session=new AbortController(),ctx={live:true,x:18,z:18.25,zone:"foyer",floor:0,city:false,block:false,writes:0,reads:0};
 let raw=JSON.stringify({v:1,room:initial,party:{id:"keep"},st:{a:"keep"}});
 const storage={getItem(k){assert.equal(k,"birthday-save1");ctx.reads++;return raw},setItem(k,v){assert.equal(k,"birthday-save1");if(ctx.block)throw Error("storage blocked");ctx.writes++;raw=v;}};
 const run=new Function("ctx","initial","localStorage","streetRecoveryGuard","streetSave","addEventListener","document","startingSession",`
 const runtimeSignal=startingSession.signal,poseReady=()=>ctx.live,visiblePose={get live(){return ctx.live;},lose(){const was=ctx.live;ctx.live=false;return was;}};
 const camera={get position(){return ctx}},houseZone=()=>ctx.zone,floorHeight=()=>ctx.floor,canSaveCinemaStanding=()=>ctx.cinemaSafe!==false;
 const home={inWing:false,get onStreet(){return ctx.city}},L={room:1},yaw=0;
 const window={},PHN={held:false};let awake=true,tw=null,sitting=null,echoOpen=false,studioFocus=false,cupBusy=false,photoMode=null;
 let svT=0,saveBeforePagehide,timer;const schedule=(f,ms)=>{if(ms!==2500)throw Error("autosave changed");timer=f;return 1};
 ${registration}
 ${checkpoint}
 holdStreetSave=streetRecoveryGuard(initial,{x:ctx.x,z:ctx.z},false);startSaver();
 let photoRequested=0,frameStage=null;const pauseRestoredMobileCity=()=>{},rendererContext=()=>({}),rendererFaults={capture(){}},releaseMovement=()=>{},dropSunShadows=()=>{},atmosphere={disableEnhanced(){}},output={setUrbanGrade(){}},recoverRenderer=()=>{};
 ${suspend}
 return {draw(){rememberStanding(ctx.zone,ctx.floor);},timer(){timer();},loss(){suspendGraphics(100);},mode(m){sitting=m==="seat"?{}:null;tw=m==="transition"?{}:null;photoMode=m==="photo"?{active:true,close(){}}:null;PHN.held=m==="phone";}};
 `)(ctx,initial,storage,streetRecoveryGuard,streetSave,page.addEventListener.bind(page),document,session);
 return {ctx,run,get state(){return JSON.parse(raw)},hide(){page.dispatchEvent(new Event("pagehide"))},background(){document.hidden=true;document.dispatchEvent(new Event("visibilitychange"));}};
}

test("subinterval walk closes from a seat, device, photo, transition or lift at the last standing point",()=>{
 for(const mode of ["seat","phone","photo","transition","lift","gallery"]){
  const f=fixture();f.run.timer();const reads=f.ctx.reads;
  for(let i=1;i<=20;i++){f.ctx.z=18.25+i*.05;f.run.draw();}
  assert.equal(f.ctx.reads,reads,"no per-frame storage");assert.equal(f.ctx.writes,0);
  f.run.mode(mode);f.ctx.x=44;f.ctx.z=55;if(mode==="lift")f.ctx.zone="elevator";if(mode==="gallery")f.ctx.zone="speaker-gallery";
  f.run.draw();f.hide();
  assert.deepEqual(f.state,{v:1,room:{...foyer,z:19.25},party:{id:"keep"},st:{a:"keep"}},mode);
  assert.equal(f.ctx.writes,1);
 }
});
test("first loss flushes a genuine prior checkpoint once, not a temporary or invisible camera",()=>{
 const f=fixture();f.run.timer();f.ctx.z=19.35;f.run.draw();
 f.ctx.z=55;f.run.loss();assert.equal(f.state.room.z,19.35);assert.equal(f.ctx.writes,1);
 f.run.loss();f.run.draw();f.background();assert.equal(f.ctx.writes,1);
 f.ctx.live=true;f.ctx.z=20.2;f.run.draw();f.run.mode("phone");f.hide();assert.equal(f.state.room.z,20.2);
});
test("blocked storage retries while seated and an idle failed street restore keeps the original saved destination",()=>{
 const f=fixture();f.run.timer();f.ctx.z=19;f.run.draw();f.run.mode("seat");f.ctx.block=true;f.background();
 assert.deepEqual(f.state.room,foyer);f.ctx.block=false;f.hide();assert.equal(f.state.room.z,19);
 const s=fixture(street);s.run.draw();s.run.mode("photo");s.ctx.z=50;s.background();assert.deepEqual(s.state.room,street);
 s.run.mode("");s.ctx.z=18.5;s.run.draw();s.run.mode("seat");s.hide();assert.deepEqual(s.state.room,{...foyer,z:18.5});
});
test("rejected auditorium threshold leaves the preceding observed legal floor and yaw intact",()=>{
 const f=fixture();f.ctx.zone="auditorium";f.ctx.z=-37;f.ctx.floor=-6;f.run.draw();
 f.ctx.z=-38;f.ctx.cinemaSafe=false;f.run.draw();f.background();
 assert.deepEqual(f.state.room,{...foyer,z:-37,floor:-6});
});
test("frame wiring observes only after successful submission and a new resume discards prior-session candidates",()=>{
 assert.match(runtime,/if\(output\.checkLoss\?\.\(\)\|\|output\.lost\)\{suspendGraphics\(now\);return;\}\s*output\.backlog\.submitted\(now\);[\s\S]{0,180}rememberStanding\(zone,actualFloor,visiblePose.live&&!output.backlog.failed\)/);
 assert.match(runtime,/async function resumeRoom\(r\)\{\s*lastStanding=null;standingDirty=false;lastRoomSave=lastStoredSave=""/);
});
