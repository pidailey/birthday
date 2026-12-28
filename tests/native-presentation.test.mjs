import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
import {negotiateNativePresentation,NativeHDRPresentationError,retireAbandonedNativeDevice} from "../src/rooms/native-presentation.ts";
import {WebGPURenderer} from "three/webgpu";
import {UnsignedByteType,HalfFloatType,CustomToneMapping,LinearSRGBColorSpace} from "three";

function fixture({format="bgra8unorm",mode="standard",colorSpace="srgb",validation=[],throwP3=false,readback=true,unconfigure=false}={}){
 const events=[],device={
  pushErrorScope(x){events.push(["push",x])},
  popErrorScope(){events.push(["pop"]);const v=validation.shift();return v==="hung"?new Promise(()=>{}):Promise.resolve(v||null)}
 };
 let current={device,format,colorSpace,toneMapping:{mode},alphaMode:"opaque",usage:17,viewFormats:[]};
 const context={
  configure(c){events.push(["configure",c.colorSpace]);if(throwP3&&c.colorSpace==="display-p3"){if(unconfigure)current=null;throw Error("P3 rejected")}current={...c}},
  ...(readback?{getConfiguration:()=>current}:{}),
 };
 return {events,device,context,getContext:()=>{events.push(["get"]);return context}};
}

test("Apple explicit SDR never reconfigures saved P3; actual format and standard tone are verified",async()=>{
 const f=fixture();
 const out=await negotiateNativePresentation(f.device,f.getContext,{apple:true,hdr:false,p3:true});
 assert.equal(out.hdr,false);assert.equal(out.p3,false);assert.equal(out.format,"bgra8unorm");assert.equal(out.colorSpace,"srgb");assert.equal(out.verified,true);
 assert.deepEqual(f.events,[["push","validation"],["get"],["pop"]]);
 for(const options of [{format:"rgba16float",mode:"extended"},{mode:"extended"},{colorSpace:"display-p3"},{format:"rgba8unorm"}]){
  const bad=fixture(options);await assert.rejects(negotiateNativePresentation(bad.device,bad.getContext,{apple:true,hdr:false,p3:true}),/Protected Apple SDR/);
 }
 const old=fixture({readback:false});
 const unverified=await negotiateNativePresentation(old.device,old.getContext,{apple:true,hdr:false,p3:true});
 assert.equal(unverified.format,"bgra8unorm-requested");assert.equal(unverified.verified,false);assert.equal(unverified.p3,false);
});

test("desktop extended HDR remains verified and optional wide gamut is honored without lowering internal precision",async()=>{
 const f=fixture({format:"rgba16float",mode:"extended"});
 const hdr=await negotiateNativePresentation(f.device,f.getContext,{apple:false,hdr:true,p3:true});
 assert.equal(hdr.hdr,true);assert.equal(hdr.p3,true);assert.equal(hdr.format,"rgba16float");
 assert.deepEqual(f.events,[["push","validation"],["get"],["pop"],["push","validation"],["configure","display-p3"],["pop"]]);
 const renderer=new WebGPURenderer({canvas:{width:16,height:16,style:{}},outputType:UnsignedByteType});
 renderer.toneMapping=CustomToneMapping;renderer.outputColorSpace=LinearSRGBColorSpace;
 assert.equal(renderer.backend.utils.getPreferredCanvasFormat(),"bgra8unorm");
 const target=renderer._getFrameBufferTarget();assert.equal(target.texture.type,HalfFloatType,"Apple SDR presentation does not downgrade internal PBR precison");
 target.dispose();
});

test("actual unverified HDR or validation rejection is a distinct retryable native presentation error",async()=>{
 for(const opts of [{format:"rgba16float",mode:"standard"},{readback:false},{validation:[Error("validation")]}]){
  const f=fixture(opts);
  await assert.rejects(negotiateNativePresentation(f.device,f.getContext,{apple:false,hdr:true,p3:false}),NativeHDRPresentationError);
  assert.equal(f.events.filter(x=>x[0]==="push").length,f.events.filter(x=>x[0]==="pop").length);
 }
 const f=fixture({validation:["hung"]});
 await assert.rejects(negotiateNativePresentation(f.device,f.getContext,{apple:false,hdr:true,p3:false},10),NativeHDRPresentationError);
 assert.deepEqual(f.events,[["push","validation"],["get"],["pop"]]);
});

test("failed optional P3 retains original verified native color configuration and balanced scopes",async()=>{
 const f=fixture({format:"rgba16float",mode:"extended",throwP3:true});
 const hdr=await negotiateNativePresentation(f.device,f.getContext,{apple:false,hdr:true,p3:true});
 assert.equal(hdr.hdr,true);assert.equal(hdr.p3,false);
 assert.deepEqual(f.events,[["push","validation"],["get"],["pop"],["push","validation"],["configure","display-p3"],["pop"]]);
 const lost=fixture({format:"rgba16float",mode:"extended",throwP3:true,unconfigure:true});
 const restored=await negotiateNativePresentation(lost.device,lost.getContext,{apple:false,hdr:true,p3:true});
 assert.equal(restored.hdr,true);assert.equal(restored.p3,false);
 assert.deepEqual(lost.events.slice(-3),[["push","validation"],["configure","srgb"],["pop"]]);
});

test("actual renderer opening retries clean native SDR at most once before existing WebGL compatibility",async()=>{
 const src=readFileSync(new URL("../src/rooms/renderer.ts",import.meta.url),"utf8");
 const at=src.indexOf("export async function openRoomRenderer("),end=src.indexOf("\n// Include surface relief",at);
 assert(at>=0&&end>at);
 const fn=stripTypeScriptTypes(src.slice(at,end).replace("export async function","async function"),{mode:"strip"});
 for(const scenario of ["verified-sdr","sdr-failed","ordinary-error"]){
  const events=[];
  let id=0;
  const canvas=()=>({id:id++,cloneNode(){events.push("clone");return canvas();}});
  const open=new Function("createRoomRenderer","NativeHDRPresentationError","navigator","console",fn+";return openRoomRenderer;")(
   async(c,display)=>{events.push(["open",c.id,display.mode,!!display.forceWebGL]);
    if(c.id===0){events.push("retired-initial");throw scenario==="ordinary-error"?Error("native init failed"):new NativeHDRPresentationError("invalid HDR")}
    if(scenario==="sdr-failed"&&c.id===1){events.push("retired-sdr");throw Error("native SDR unavailable")}
    return {canvas:c};
   },NativeHDRPresentationError,{gpu:{}},{warn(){}});
  const result=await open(canvas(),{mode:1,p3:true});
  if(scenario==="verified-sdr"){
    assert.deepEqual(events,[["open",0,1,false],"retired-initial","clone",["open",1,0,false]]);
    assert.equal(result.canvas.id,1);
  }else if(scenario==="sdr-failed"){
    assert.deepEqual(events,[["open",0,1,false],"retired-initial","clone",["open",1,0,false],"retired-sdr","clone",["open",2,1,true]]);
  }else{
    assert.deepEqual(events,[["open",0,1,false],"retired-initial","clone",["open",1,1,true]]);
  }
 }
 assert.match(src,/if\(apple\)canvas\.dataset\.protectedSdr="true";/);
 assert.match(src,/apple \? \{ outputType: UnsignedByteType \} : canHDR \? \{ outputType: HalfFloatType \}/);
 assert.match(src,/return await configureRoomRenderer\(/);
});

test("owned abandoned native device is retired once; current and externally supplied devices are never destroyed",()=>{
 const events=[];
 const own={onuncapturederror:()=>{},destroy(){events.push("destroy")}};
 const shared={destroy(){events.push("shared destroyed")}};
 const external={destroy(){events.push("external destroyed")}};
 retireAbandonedNativeDevice({device:own,parameters:{}},{});
 assert.deepEqual(events,["destroy"]);assert.equal(own.onuncapturederror,null);
 const current={device:shared};
 retireAbandonedNativeDevice(current,current);
 retireAbandonedNativeDevice({device:shared},current);
 retireAbandonedNativeDevice({device:external,parameters:{device:external}},{});
 assert.deepEqual(events,["destroy"]);
});

test("the actual HDR startup rejects internal Three WebGL swap and retires the abandoned native candidate first",async()=>{
 const src=readFileSync(new URL("../src/rooms/renderer.ts",import.meta.url),"utf8");
 const at=src.indexOf("async function createRoomRenderer("),end=src.indexOf("\nasync function configureRoomRenderer(",at);
 const fn=stripTypeScriptTypes(src.slice(at,end),{mode:"strip"});
 const events=[];
 const owned={destroy(){events.push("abandoned-destroy")},onuncapturederror:()=>{}};
 class Renderer{
  backend={device:owned,parameters:{}};
  coordinateSystem=1;
  constructor(opts){events.push(["constructor",opts.outputType])}
  async init(){events.push("init");this.backend={};this.coordinateSystem=2}
 }
 const open=new Function("WebGPURenderer","navigator","isAppleTouchDevice","matchMedia","hdrEligibility","HalfFloatType","UnsignedByteType","trackRoomRendererLoss","retireAbandonedNativeDevice","NativeHDRPresentationError","WebGPUCoordinateSystem","configureRoomRenderer","disposeBackend","loadGraphics","roomSampleCount",fn+";return createRoomRenderer;")(
  Renderer,{gpu:{}},()=>false,()=>({matches:true}),()=>"checking",HalfFloatType,UnsignedByteType,
  ()=>({retire(){events.push("retire")}}),retireAbandonedNativeDevice,NativeHDRPresentationError,1,
  ()=>{events.push("unexpected configure")},async()=>{events.push("active-dispose")},()=>({q:"high"}),()=>4);
 await assert.rejects(open({dataset:{}},{mode:1}),NativeHDRPresentationError);
 assert.deepEqual(events,[["constructor",HalfFloatType],"init","abandoned-destroy","retire","active-dispose"]);
});
