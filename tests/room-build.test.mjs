import test from "node:test";
import assert from "node:assert/strict";
import {finishBuild,runBuild,waitForFirstFrame,yieldBuild} from "../src/rooms/build-steps.ts";
import {prepareSurfaces} from "../src/rooms/mansion/surface-preparation.ts";

test("interactive and offline builds publish identical ordered output, with time for input",async()=>{
  const log=[];
  let time=0;
  function* build(){
    for(let i=0;i<5;i++){log.push(i);time+=4;yield}
    return "ready";
  }
  assert.equal(finishBuild(build()),"ready");
  const expected=log.splice(0);
  const frames=[];
  assert.equal(await runBuild(build(),new AbortController().signal,async()=>{frames.push(log.length)},()=>time),"ready");
  assert.deepEqual(log,expected);
  assert.deepEqual(frames,[2,4]);
});

test("aborting during a build closes the generator without running later installations",async()=>{
  const ac=new AbortController();
  let closed=false,installed=false,n=0;
  function* build(){try{yield;installed=true}finally{closed=true}}
  await assert.rejects(runBuild(build(),ac.signal,async()=>ac.abort(),()=>n+=10),{name:"AbortError"});
  assert.ok(closed&&!installed);
});

test("first frame wait exits on readiness or deadline and supports cancellation",async()=>{
  const ac=new AbortController();
  let n=0;
  const pause=async()=>{n++};
  await waitForFirstFrame(()=>n===2,ac.signal,pause,()=>n);
  assert.equal(n,2);
  await waitForFirstFrame(()=>false,ac.signal,pause,()=>n*1000);
  assert.equal(n,10);
  ac.abort();
  assert.throws(()=>yieldBuild(ac.signal),{name:"AbortError"});
});

test("surface worker is single use and rejects no startup on unsupported platforms or abort",async()=>{
  const ac=new AbortController();
  let retired=0;
  const worker={terminate(){retired++},postMessage(mobile){assert.equal(mobile,true)}};
  const p=prepareSurfaces(true,ac.signal,()=>worker);
  const maps={tile:{pixels:new Uint8ClampedArray(4)}};
  worker.onmessage({data:maps});
  assert.equal(await p,maps);
  const canceled=prepareSurfaces(true,ac.signal,()=>worker);
  ac.abort();
  assert.equal(await canceled,undefined);
  assert.equal(retired,2);
  assert.equal(await prepareSurfaces(false,undefined,()=>{throw Error("blocked")}),undefined);
  assert.equal(await prepareSurfaces(false,ac.signal,assert.fail),undefined);
});
