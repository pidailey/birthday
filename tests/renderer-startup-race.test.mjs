import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";

const runtime=readFileSync(new URL("../src/rooms/runtime.ts",import.meta.url),"utf8");
const release=runtime.slice(runtime.indexOf("function releaseEffects(){"),runtime.indexOf("recovery=createRendererRecovery"));
const start=runtime.slice(runtime.indexOf("  async start(state){",runtime.indexOf("async function resumeRoom")),runtime.lastIndexOf("\n};"));

function fixture(mobile){
  const events=[];
  let resolve;
  const pending=new Promise(r=>resolve=r);
  const hint={textContent:"",style:{}};
  const setup=new Function("events","pending","hint","mobileVideoBudget",`
    const waitForFirstFrame=async()=>events.push("first-frame"),runtimeSignal={aborted:false},output={lost:false,native:true,backlog:{ready:true},renderer:{}},renderer=output.renderer;
    let awake=true,mobileCityBootReady=false,sitting=null,tw=null,lastPh=0,compatibilityEffects=false;
    let effects,planarReflections,roomReflections={update(){events.push("probe")},setMode(){},dispose(){}};
    const AU={init(){},amb(){}},camera={position:{x:0,y:2,z:0}},
      G={},day={strength:1},home={onStreet:true,city:{suspendForRestore(){events.push("suspend")},update(){events.push("city")},weather:{day}},view(){events.push("view")}},
      resumeRoom=()=>pending,streetSave=()=>true,document={hidden:false},warmCityVisible=()=>true,houseZone=()=>"grounds",
      pauseRestoredMobileCity=()=>home.city.suspendForRestore(),updateFixtures=()=>{},headBob=0,
      warmStartingView=async()=>{events.push("compile");return "ready"},resolution={reset(){}},
      stage={style:{}},black={style:{}},startSaver=()=>events.push("saver"),refresh=()=>{},mlOk=false,setTimeout=()=>{};
    ${release}
    return {start:({${start}}).start,lose(){
      output.lost=true;hint.textContent="Restoring the room…";hint.style.opacity=1;
      releaseEffects();
    },awake:()=>awake};
  `);
  return {f:setup(events,pending,hint,mobile),resolve,events,hint};
}

test("startup retains restored pose while a renderer and reflection controller are being replaced",async()=>{
  for(const mobile of [true,false]){
    const {f,resolve,events,hint}=fixture(mobile);
    const opening=f.start({});
    f.lose(); // Restore's tile request returns while recovery owns no effects.
    resolve(true);
    await opening;
    assert.equal(f.awake(),true);
    assert.ok(events.includes("saver"));
    for(const forbidden of ["probe","city","view","compile"])assert.ok(!events.includes(forbidden),forbidden);
    assert.equal(hint.textContent,"Restoring the room…");
  }
});

test("ordinary startup still starts room reflections and prepares the healthy renderer",async()=>{
  for(const mobile of [true,false]){
    const {f,resolve,events}=fixture(mobile);
    const opening=f.start({});
    resolve(true);
    await opening;
    assert.equal(f.awake(),true);
    assert.ok(events.includes("probe"));
    assert.ok(events.includes("city"));
    assert.ok(events.includes("compile"));
    assert.ok(events.indexOf("first-frame")>events.indexOf("compile"));
    assert.ok(events.includes("saver"));
  }
});
