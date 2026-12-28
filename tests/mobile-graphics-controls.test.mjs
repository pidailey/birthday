import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {readFileSync} from "node:fs";
import {graphicsDevice} from "../src/device-graphics-profile.ts";
import {isMobileScreen,isAppleTouchDevice,createRoomDrawGate} from "../src/video-render.ts";
import {GRAPHICS_KEY,GRAPHICS_PRESETS,loadGraphics,presetForDevice,wantsRoomPostFX,compactRoomPostFX,validMobileGraphicsSelection,MOBILE_GRAPHICS_REQUEST_EVENT,saveMobileLowRetryPreferences} from "../src/graphics-settings.ts";
import {isGraphicsNoop,graphicsStatusLines} from "../src/graphics-live-status.ts";
import {gfxPage} from "../src/rooms/runtime-hub-markup.ts";
import {mobileGraphicsControls} from "../src/phone-graphics-settings.ts";
const IOS={userAgent:"Mozilla/5.0 (iPhone; CPU iPhone OS 18_0)",maxTouchPoints:5,platform:"iPhone"};
const AND={userAgent:"Mozilla/5.0 (Linux; Android 16) AppleWebKit/537.36 Chrome/140 Mobile",maxTouchPoints:5,platform:"Linux armv8l"};
const PC={userAgent:"Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/140",maxTouchPoints:10,platform:"Win32",userAgentData:{platform:"Windows"}};
const Q=["low","med","high","ultra"],R=["off","baked","high"];
function storage(t,initial={}){
 const original=Object.getOwnPropertyDescriptor(globalThis,"localStorage"),db=new Map(Object.entries(initial)),writes=[];
 const backing={getItem:k=>db.get(k)??null,setItem:(k,v)=>{writes.push([k,v]);db.set(k,v)}};
 Object.defineProperty(globalThis,"localStorage",{value:backing,configurable:true});
 t.after(()=>{if(original)Object.defineProperty(globalThis,"localStorage",original);else delete globalThis.localStorage});
 return {db,writes,backing};
}

test("actual iOS, iPad desktop mode, Android desktop-site Client Hints and touchscreen PCs remain distinct",()=>{
 assert.deepEqual(graphicsDevice(IOS),{mobile:true,apple:true,android:false,platform:"ios"});
 assert.deepEqual(graphicsDevice(AND),{mobile:true,apple:false,android:true,platform:"and"});
 const ipad={userAgent:"Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)",maxTouchPoints:5,platform:"MacIntel"};
 assert(isAppleTouchDevice(ipad));assert(isMobileScreen(ipad));
 assert(isAppleTouchDevice({...ipad,userAgent:"Reduced Safari",platform:"MacIntel"}));
 const androidDesktop={userAgent:"Mozilla/5.0 (X11; Linux x86_64) Chrome/140",maxTouchPoints:5,userAgentData:{platform:"Android"}};
 assert(isMobileScreen(androidDesktop));assert.equal(isAppleTouchDevice(androidDesktop),false);
 assert.deepEqual(graphicsDevice(PC),{mobile:false,apple:false,android:false,platform:"pc"});
 assert.equal(isMobileScreen({...ipad,maxTouchPoints:0}),false);
 assert(isMobileScreen({userAgent:"Other Mobile Browser",maxTouchPoints:5}));
});

test("new mobile starts balanced at 30 FPS, old valid explicit settings and desktop exact defaults survive",t=>{
 const {db}=storage(t);
 assert.deepEqual(loadGraphics(false),{scaleVersion:1,...GRAPHICS_PRESETS.ultra,fps:"0",meter:0,drs:1});
 const mobile=loadGraphics(true);assert.equal(mobile.q,"med");assert.equal(mobile.fps,"30");assert.equal(mobile.postfx,"off");assert.equal(mobile.reflections,"baked");
 for(const q of Q){assert.deepEqual(presetForDevice(q,false),GRAPHICS_PRESETS[q]);assert.equal(Object.hasOwn(presetForDevice(q,true),"fps"),false)}
 assert.deepEqual(Q.map(q=>presetForDevice(q,true).postfx),["off","off","bloom","auto"]);
 for(const fps of ["0","60","30"]){
  db.set(GRAPHICS_KEY,JSON.stringify({scaleVersion:1,q:"ultra",res:"1",an:"8",fps,reflections:"high",drs:0,postfx:"bloom"}));
  const saved=loadGraphics(true);assert.equal(saved.fps,fps);assert.equal(saved.res,"1");assert.equal(saved.drs,0);assert.equal(saved.postfx,"bloom");
 }
 db.set(GRAPHICS_KEY,JSON.stringify({q:"ultra",reflections:"high",res:"1.5",an:"16"}));
 assert.equal(loadGraphics(true).res,"auto");assert.equal(loadGraphics(true).fps,"30");assert.equal(loadGraphics(true).postfx,"auto");
 db.set(GRAPHICS_KEY,JSON.stringify({q:"high",an:"invalid",fps:"1000",postfx:"unsupported"}));
 assert.equal(loadGraphics(true).an,"4");assert.equal(loadGraphics(true).fps,"30");assert.equal(loadGraphics(true).postfx,"auto");
 // Desktop legacy load path exactly retained, including existing explicit
 // valid preference behavior and no mobile-only field in its stored shape.
 assert.equal(loadGraphics(false).fps,"1000");assert.equal(loadGraphics(false).an,"invalid");assert(!Object.hasOwn(loadGraphics(false),"postfx"));
});

test("explicit Low startup retry changes graphics only, preserves ordinary Retry and fails honestly if storage inaccessible",t=>{
 const {db,writes,backing}=storage(t,{[GRAPHICS_KEY]:JSON.stringify({q:"ultra",fps:"0",res:"2",meter:1,drs:0}),"birthday-save1":"room-save-fixture","birthday-party":"party-fixture"});
 assert.equal(writes.length,0);assert(saveMobileLowRetryPreferences());
 assert.equal(writes.length,1);assert.equal(writes[0][0],GRAPHICS_KEY);
 const saved=loadGraphics(true);assert.equal(saved.q,"low");assert.equal(saved.fps,"30");assert.equal(saved.drs,1);assert.equal(saved.reflections,"off");assert.equal(saved.postfx,"off");assert.equal(saved.meter,1);
 assert.equal(db.get("birthday-save1"),"room-save-fixture");assert.equal(db.get("birthday-party"),"party-fixture");
 backing.setItem=()=>{throw Error("Storage denied")};assert.equal(saveMobileLowRetryPreferences(),false);
 const src=readFileSync(new URL("../src/setup.ts",import.meta.url),"utf8");
 assert(src.includes("retry.onclick = () => location.reload()"));assert(src.includes('if(graphicsDevice(navigator).mobile)'));assert(src.includes("Retry with Low graphics"));
 assert.match(src,/low\.onclick=async\(\)=>\{[\s\S]*if\(!saveMobileLowRetryPreferences\(\)\)throw[\s\S]*location\.reload\(\)/);
});

test("actual mobile postFX controls select existing off/bloom/contact graph; desktop and Apple policy unchanged",()=>{
 for(const q of Q)for(const r of R)for(const apple of [true,false]){
  const expected=!apple&&(r==="high"||q!=="low");
  for(const fx of [undefined,"off","bloom","auto"])assert.equal(wantsRoomPostFX(q,r,false,apple,fx),expected);
  assert.equal(compactRoomPostFX(q,r,false,"bloom"),q==="med"&&r!=="high");
  assert.equal(wantsRoomPostFX(q,r,true,true,"bloom"),false);
 }
 assert.equal(wantsRoomPostFX("ultra","high",true,false,"off"),false);
 assert.equal(wantsRoomPostFX("med","baked",true,false,"bloom"),true);
 assert.equal(compactRoomPostFX("ultra","high",true,"bloom"),true);
 assert.equal(compactRoomPostFX("ultra","high",true,"auto"),false);
 assert.equal(wantsRoomPostFX("high","baked",true,false,"auto"),false);
 assert.equal(wantsRoomPostFX("high","high",true,false,"auto"),true);
 assert(validMobileGraphicsSelection("fps","0"));assert(validMobileGraphicsSelection("fps","60"));assert(!validMobileGraphicsSelection("fps","240"));
 assert(!validMobileGraphicsSelection("postfx","bloom",true));
 assert(!validMobileGraphicsSelection("__proto__","x"));
 assert(!isGraphicsNoop({...presetForDevice("high",true),drs:1},"postfx","bloom",true,true));
});

test("balanced cap schedules fewer draw opportunities but preserves explicit 60/Max (not hardware FPS measurements)",()=>{
 const count=limit=>{const gate=createRoomDrawGate();return Array.from({length:60},(_,i)=>i*1000/60).filter(t=>gate(t,limit)).length};
 assert.equal(count(0),60);assert.equal(count(60),60);assert.equal(count(30),30);
});

class Element{
 constructor(tag){this.tagName=tag;this.children=[];this.attributes={};this.value="";this.disabled=false;this.className=""}
 append(...nodes){this.children.push(...nodes)}
 setAttribute(k,v){this.attributes[k]=String(v)}
 addEventListener(k,fn){this[k]=fn}
}
const doc={createElement:tag=>new Element(tag)};
function walk(el){return [el,...el.children.flatMap(walk)]}
const runtime=readFileSync(new URL("../src/rooms/runtime.ts",import.meta.url),"utf8");
const gfxHandler=runtime.slice(runtime.indexOf("function setGfx(k,v){"),runtime.indexOf("function updateGraphicsStatus(){"));
function simulatedRuntime(t,apple=false){
 storage(t);
 const target=new EventTarget(),G=loadGraphics(true),calls={resets:0,clears:0,effects:0,aniso:0,detail:0,reflection:0,shadows:0};
 const context=vm.createContext({window:target,G,output:{apple,lost:false,native:true,hdr:false},glEl:{width:900,height:400,dataset:{postEffects:"off"}},renderer:{getPixelRatio:()=>1.2,samples:apple?0:4},mobileVideoBudget:true,compatibilityEffects:false,poseReady:()=>true,performance,localStorage,GRAPHICS_KEY,MOBILE_GRAPHICS_REQUEST_EVENT,validMobileGraphicsSelection,isGraphicsNoop,presetForDevice,
 resolution:{reset:()=>calls.resets++,clearSamples:()=>calls.clears++},applyAniso:()=>calls.aniso++,applyDetail:()=>calls.detail++,applySunShadows:()=>calls.shadows++,roomReflections:{setMode:()=>calls.reflection++},setGalleryReflections:()=>{},effects:{dispose:()=>calls.effects++},fpsEl:{style:{}},runtimeSignal:new AbortController().signal});
 vm.runInContext(gfxHandler,context);return{target,G,calls,context}
}
test("virtual phone controls exercise the actual runtime handler and change only selected real settings",t=>{
 const {target,G,calls,context}=simulatedRuntime(t),root=new Element("div");
 const section=mobileGraphicsControls(root,AND,target,doc);
 const all=walk(section),get=k=>all.find(n=>n.attributes["aria-label"]===k);
 const post=get("Post-processing"),fps=get("Frame rate limit"),scale=get("Render scale");
 assert(post&&!post.disabled);assert.equal(fps.value,"30");
 post.value="bloom";post.onchange();assert.equal(G.postfx,"bloom");assert.equal(calls.effects,0,"Graph lifetime stays inside guarded render draw");assert.equal(calls.reflection,0);assert.equal(calls.resets,1);
 fps.value="60";fps.onchange();assert.equal(G.fps,"60");scale.value="0.75";scale.onchange();assert.equal(G.res,"0.75");assert.equal(calls.resets,2);
 const q=get("Quality preset");q.value="ultra";q.onchange();assert.equal(G.q,"ultra");assert.equal(G.fps,"60","Preset never silently changes manually selected FPS");
 assert.equal(JSON.parse(localStorage.getItem(GRAPHICS_KEY)).q,"ultra");
 const event=new CustomEvent(MOBILE_GRAPHICS_REQUEST_EVENT,{detail:{key:"fps",value:"900"}});target.dispatchEvent(event);assert.equal(G.fps,"60");assert.equal(event.detail.settings,undefined);
 assert(all.some(n=>n.attributes.role==="status"&&n.textContent.includes("MSAA 4×")&&n.textContent.includes("SDR active")));
 const reflectionCalls=calls.reflection;context.output.lost=true;context.poseReady=()=>false;
 q.value="low";q.onchange();assert.equal(G.q,"low");assert.equal(calls.reflection,reflectionCalls,"No lost graph reflection reallocation");assert.equal(calls.effects,0);assert.equal(JSON.parse(localStorage.getItem(GRAPHICS_KEY)).q,"low");
 context.output.lost=false;get("Frame rate limit").value="30";get("Frame rate limit").onchange();
 assert(all.some(n=>n.attributes.role==="status"&&n.textContent.includes("waiting for the first rendered frame")));

 const pcRoot=new Element("div");assert.equal(mobileGraphicsControls(pcRoot,PC,target,doc),null);assert.equal(pcRoot.children.length,0);
});
test("Apple UI never exposes unsupported effects switch, reports live AA configuration and startup requirement",t=>{
 const {target,G}=simulatedRuntime(t,true),root=new Element("div"),section=mobileGraphicsControls(root,IOS,target,doc);
 const all=walk(section);
 assert(!all.some(n=>n.attributes["aria-label"]==="Post-processing"));
 assert(all.some(n=>n.textContent?.includes("Reload for the selected tier")));
 assert(all.some(n=>n.attributes.role==="status"&&n.textContent.includes("MSAA Off")&&n.textContent.includes("SDR active")));
 const event=new CustomEvent(MOBILE_GRAPHICS_REQUEST_EVENT,{detail:{key:"postfx",value:"bloom"}});target.dispatchEvent(event);assert.equal(G.postfx,"off");
 const android=gfxPage({...loadGraphics(true)},true,false),apple=gfxPage({...loadGraphics(true)},true,true);
 assert(android.includes('data-a="g:postfx:bloom"'));assert(!apple.includes('data-a="g:postfx:'));assert(apple.includes("Reload for the selected tier"));
 const status=graphicsStatusLines({preferences:{q:"med",res:"auto",reflections:"baked",fps:"30",postfx:"off"},mobile:true,apple:true,samples:0,native:true,hdr:false,hdrRequested:false,lost:false,width:900,height:400,ratio:1.2,effects:"off",effectsRequested:false,advancedRequested:false});
 assert(status[0].includes("30 FPS limit"));assert(status[1].includes("MSAA Off"));
 const phoneSource=readFileSync(new URL("../src/phoneos.ts",import.meta.url),"utf8");
 assert(phoneSource.includes('mobileGameGraphics?[row("#0a84ff","sun","Game graphics","","graphics")]'));assert(phoneSource.includes("if(mobileGameGraphics)mobileGraphicsControls(b)"));
 assert(runtime.includes('var limit=videoBudget?30:(+G.fps||0)'));
 assert(runtime.includes('compactRoomPostFX(G.q,G.reflections,mobileVideoBudget,G.postfx)'));
});
