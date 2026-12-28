import test from "node:test";
import assert from "node:assert/strict";
import vm from "node:vm";
import {stripTypeScriptTypes} from "node:module";
import {readFileSync} from "node:fs";
import {hdrEligibility,isExtendedHdrCanvas,hdrStatusText,canChooseHdrPreset,effectiveDisplayPreset,effectiveGameDisplayMode,effectivePreviewMode} from "../src/hdr-capabilities.ts";
import {avPage} from "../src/rooms/runtime-hub-markup.ts";

const statuses=["checking","ready","display-sdr","webgpu-unavailable","apple-protected","canvas-sdr","unverified"];
test("mobile HDR admission requires eligible native canvas, desktop preferences remain exactly preserved",()=>{
 for(const status of statuses)for(const preset of ["sdr","hdr10","dv"]){
  const mobileAllowed=status==="checking"||status==="ready";
  assert.equal(canChooseHdrPreset(true,status),mobileAllowed);
  assert.equal(effectiveDisplayPreset(preset,true,status),mobileAllowed?preset:"sdr");
  assert.equal(effectiveDisplayPreset(preset,true,status,true),status==="ready"?preset:"sdr");
  assert.equal(effectiveGameDisplayMode(preset,true,status),Number(mobileAllowed&&preset!=="sdr"));
  assert.equal(effectiveDisplayPreset(preset,false,status,true),preset);
  assert.equal(effectiveGameDisplayMode(preset,false,status),Number(preset!=="sdr"));
  assert.equal(effectivePreviewMode(2,true,status),status==="ready"?2:0);
  assert.equal(effectivePreviewMode(2,false,status),2);
 }
 assert.match(hdrStatusText("display-sdr",true),/SDR.*selected/);
 assert.match(hdrStatusText("apple-protected",true),/protected.*SDR/);
 assert.match(hdrStatusText("checking",true),/Standard.*available now/);
});
const source=readFileSync(new URL("../src/av-onboarding.ts",import.meta.url),"utf8");
const fnSource=stripTypeScriptTypes(source.slice(source.indexOf("export async function chooseFormats")).replace("export async function","async function").replaceAll("import.meta.env.BASE_URL","'fixture/'"),{mode:"strip"});
function fixture({mobile,apple,rangeHigh,webGPU}){
 const elements=new Map(),actions=[],previewModes=[],states=[];
 const classes=()=>{const values=new Set();return {toggle(k,v){v?values.add(k):values.delete(k)},contains:k=>values.has(k),add:k=>values.add(k)}};
 function get(k){if(!elements.has(k)){const node={classList:classes(),attributes:{},setAttribute(n,v){this.attributes[n]=String(v)},hidden:false,disabled:false,value:"",dataset:{},textContent:""};Object.defineProperty(node,"selectedOptions",{get:()=>[{text:node.value||"Select HDR format"}]});elements.set(k,node)}return elements.get(k)}
 let audio,button,report,changeRange;
 const range={matches:rangeHigh,addEventListener(_e,fn){changeRange=fn},removeEventListener(){}};
 const preview={setMode:n=>previewModes.push(n),resume(){},pause(){},dispose(){actions.push("dispose-preview")},element:()=>get("#fb")};
 const ctx=vm.createContext({panel:{hidden:false},$:get,bowUrl:"fixture.png",DISPLAY_MODES:{sdr:0,hdr10:1,dv:2},navigator:{gpu:webGPU?{}:undefined},isAppleTouchDevice:()=>apple,isMobileScreen:()=>mobile,
  hdrEligibility,hdrStatusText,canChooseHdrPreset,effectiveDisplayPreset,effectivePreviewMode,matchMedia:q=>q.includes("dynamic-range")?range:{matches:true},setupAudio:cb=>audio=cb,show:screen=>states.push(screen),brand:()=>{},nextButton:fn=>{button=fn},createBowPreview:(_c,_i,cb)=>{report=cb;cb(hdrEligibility({highDynamicRange:range.matches,hasWebGPU:webGPU,appleProtected:apple}));return preview}});
 const choose=vm.runInContext(fnSource+"\nchooseFormats",ctx);const result=choose(()=>Promise.resolve());
 audio("stereo");assert(button);button();assert.equal(states.at(-1),"s4");
 return {get,report,range,changeRange,previewModes,actions,result,button:()=>button}
}
test("executed Apple onboarding disables unavailable HDR, auto-selects SDR and passes neutral mode",async()=>{
 const f=fixture({mobile:true,apple:true,rangeHigh:true,webGPU:true});
 assert(f.get("#cHd").classList.contains("hid"));assert.equal(f.get("#selH").disabled,true);assert(f.get("#cSd").classList.contains("sel"));
 f.get("#selH").value="dv";f.get("#selH").onchange();
 assert(f.previewModes.every(n=>n===0));assert(f.button());f.button()();
 const result=await f.result;assert.equal(result.st.d.k,"sdr");assert.deepEqual(f.actions,["dispose-preview"]);
});
test("executed Android onboarding holds unverified HDR then admits actual ready canvas, or safely returns to SDR",async()=>{
 const f=fixture({mobile:true,apple:false,rangeHigh:true,webGPU:true});
 assert(!f.get("#selH").disabled);assert.equal(f.button(),undefined);
 f.get("#selH").value="dv";f.get("#selH").onchange();assert.equal(f.button(),undefined);assert.equal(f.previewModes.at(-1),0);
 f.report("ready");assert.equal(f.previewModes.at(-1),2);assert(f.button());f.button()();assert.equal((await f.result).st.d.k,"dv");
 const g=fixture({mobile:true,apple:false,rangeHigh:true,webGPU:true});
 g.get("#selH").value="hdr10";g.get("#selH").onchange();g.report("canvas-sdr");
 assert(g.get("#selH").disabled);assert(g.get("#cSd").classList.contains("sel"));assert(g.previewModes.every(n=>n===0));g.button()();assert.equal((await g.result).st.d.k,"sdr");
 const h=fixture({mobile:true,apple:false,rangeHigh:false,webGPU:true});
 assert(h.get("#selH").disabled);h.button()();assert.equal((await h.result).st.d.k,"sdr");
});
test("desktop unsupported HDR remains explicit preview preference, not rewritten",async()=>{
 const f=fixture({mobile:false,apple:false,rangeHigh:false,webGPU:true});
 assert(!f.get("#selH").disabled);f.get("#selH").value="hdr10";f.get("#selH").onchange();assert(f.button());assert.equal(f.previewModes.at(-1),1);
 f.button()();assert.equal((await f.result).st.d.k,"hdr10");
});
test("actual mobile bow fallback avoids second GPU on known SDR and transfers neutral image",()=>{
 const bowSource=readFileSync(new URL("../src/bow-preview.ts",import.meta.url),"utf8");
 const fn=stripTypeScriptTypes(bowSource.slice(bowSource.indexOf("export function createBowPreview")).replace("export function","function"),{mode:"strip"});
 for(const apple of [true,false]){
  const canvas={hidden:true},image={hidden:false,dataset:{}},seen=[];let adapterCalls=0;
  const ctx=vm.createContext({navigator:{gpu:{requestAdapter(){adapterCalls++;throw Error("unexpected GPU allocation")}}},isMobileScreen:()=>true,isAppleTouchDevice:()=>apple,hdrEligibility,effectivePreviewMode,isExtendedHdrCanvas,matchMedia:q=>({matches:q.includes("dynamic-range")?apple:true,addEventListener(){},removeEventListener(){}}),window:{clearTimeout(){},setTimeout(){throw Error("known SDR must not probe")}},cancelAnimationFrame(){}});
  const make=vm.runInContext(fn+"\ncreateBowPreview",ctx),preview=make(canvas,image,s=>seen.push(s));
  preview.setMode(2);assert.equal(image.dataset.mode,"0");assert.equal(adapterCalls,0);
  assert.equal(preview.element(),image);assert.equal(image.dataset.mode,"0");preview.dispose();assert.equal(adapterCalls,0);
  assert.equal(seen[0],apple?"apple-protected":"display-sdr");
 }
});
test("protected Apple sRGB compositor/readback and inactive P3 setup are scoped only",()=>{
 const css=readFileSync(new URL("../src/style.css",import.meta.url),"utf8");
 assert(css.includes("canvas{dynamic-range-limit:no-limit}"));assert(css.includes('canvas[data-protected-sdr="true"]{dynamic-range-limit:standard}'));
 const apple=avPage({plat:"ios",p3:1}),android=avPage({plat:"and",p3:1});
 assert.match(apple,/<button class="rw dis" disabled data-a="av:p3:0"><span><b>Display P3 \(protected\)<\/b>/);assert.match(apple,/standard sRGB SDR\. Saved preference retained/);
 assert(android.includes("Vivid Colors (Display P3)"));assert(!android.includes("Display P3 (protected)"));
 const runtime=readFileSync(new URL("../src/rooms/runtime.ts",import.meta.url),"utf8");assert(runtime.includes('if(output.apple&&k==="p3")return;'));
 const main=readFileSync(new URL("../src/main.ts",import.meta.url),"utf8");
 assert(main.includes("effectiveGameDisplayMode(save.st.d.k,device.mobile,hdrEligibility"));assert(main.includes("await startWakeUp({ ...save, mode })"));
});
