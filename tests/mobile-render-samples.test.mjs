import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {WebGPURenderer} from "three/webgpu";
import {CustomToneMapping,HalfFloatType,LinearSRGBColorSpace} from "three";
import {roomSampleCount} from "../src/rooms/framebuffer-samples.ts";
import {attachmentBytesPerPixel,estimateAttachmentBytes,attachmentScale} from "../src/rooms/render-budget.ts";
import {appleRenderScale,isAppleTouchDevice} from "../src/video-render.ts";

test("only protected Apple automatic Low/Medium MSAA is reduced; High/Ultra and desktop/Android retain quality",()=>{
  const qualities=["low","med","high","ultra",undefined,"unknown"];
  for(const q of qualities){
    assert.equal(roomSampleCount(false,false,q),4);
    assert.equal(roomSampleCount(false,true,q),4);
    assert.equal(roomSampleCount(true,true,q),0);
    assert.equal(roomSampleCount(true,false,q,true),0);
    assert.equal(roomSampleCount(true,true,q,true),0);
    assert.equal(roomSampleCount(false,false,q,true),4);
    assert.equal(roomSampleCount(false,true,q,true),4);
    assert.equal(roomSampleCount(true,false,q),["high","ultra"].includes(q)?4:0);
  }
  assert(isAppleTouchDevice({userAgent:"Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X)",maxTouchPoints:5}));
  assert(isAppleTouchDevice({userAgent:"Mozilla/5.0 (Macintosh; Intel Mac OS X)",maxTouchPoints:5}));
  assert(!isAppleTouchDevice({userAgent:"Mozilla/5.0 (Macintosh; Intel Mac OS X)",maxTouchPoints:0}));
  assert(!isAppleTouchDevice({userAgent:"Mozilla/5.0 (Linux; Android 16)",maxTouchPoints:5}));
});

test("installed Three framebuffer descriptors have one sample and no extra MSAA color attachment for Apple Balanced",()=>{
  // No adapter/GPU requested: inspect real Three r187 render target allocation
  // descriptors and its native backend's own sample-selection method.
  for(const q of ["low","med","high","ultra"]){
    const samples=roomSampleCount(true,false,q);
    const renderer=new WebGPURenderer({canvas:{width:390,height:844,style:{}},antialias:samples>0,samples});
    renderer.outputColorSpace=LinearSRGBColorSpace;
    renderer.toneMapping=CustomToneMapping;
    const target=renderer._getFrameBufferTarget();
    assert.equal(renderer.samples,samples);
    assert.equal(target.samples,samples);
    assert.equal(target.texture.type,HalfFloatType);
    assert.equal(target.depthBuffer,true);
    assert.equal(target.texture.generateMipmaps,false);
    assert.deepEqual(renderer.backend.utils.getTextureSampleData(target.texture),{samples:samples||1,primarySamples:1,isMSAA:samples>1});
    // Tone-mapped fullscreen display remains single-sample in both paths.
    assert.equal(renderer.currentSamples,0);
    target.dispose();
  }
});

test("existing Apple drawing-buffer cap still applies; Balanced cuts nominal attachment bytes while High remains unchanged",()=>{
  const profile={mobile:true,hdr:false,effects:false,advanced:false};
  const balanced={...profile,samples:roomSampleCount(true,false,"med")};
  const high={...profile,samples:roomSampleCount(true,false,"high")};
  assert.equal(attachmentBytesPerPixel(balanced),16);
  assert.equal(attachmentBytesPerPixel(high),60);
  for(const [w,h] of [[393,852],[852,393],[1024,1366]]){
    const balancedRatio=appleRenderScale(w,h,attachmentScale(w,h,3,balanced));
    const highRatio=appleRenderScale(w,h,attachmentScale(w,h,3,high));
    assert.equal(balancedRatio,highRatio,"no new automatic resolution-quality reduction");
    const bytes=estimateAttachmentBytes(w,h,balancedRatio,balanced),before=estimateAttachmentBytes(w,h,highRatio,high);
    assert.ok(bytes<=950000*16);assert.ok(before<=950000*60);
    assert.equal(bytes*60,before*16);
  }
});

test("live renderer actually consumes tier MSAA policy with unchanged WebGPU-first fallback and actual sample readout",()=>{
  const s=readFileSync(new URL("../src/rooms/renderer.ts",import.meta.url),"utf8");
  assert.match(s,/const forceWebGL = Boolean\(display\.forceWebGL\) \|\| !navigator\.gpu;/);
  assert.match(s,/const samples=roomSampleCount\(apple,forceWebGL,apple\?loadGraphics\(true\)\.q:undefined,display\.recovering\);/);
  assert.match(s,/antialias: samples>0,\s*samples,/);
  assert.match(s,/canvas\.dataset\.msaaSamples = String\(renderer\.samples\);/);
  const runtime=readFileSync(new URL("../src/rooms/runtime.ts",import.meta.url),"utf8");
  assert.match(runtime,/core \|\|= openRoomRenderer\(glEl,\{mode:state\.mode,p3:!!window\.AV\?\.p3\}\)/,"normal fresh boot does not override saved quality");
  assert.match(runtime,/return openRoomRenderer\(nextCanvas,\{forceWebGL,mode:displayMode,p3:!!window\.AV\?\.p3,disableUrbanGrade:atmosphere\.status\(\)\.failed,recovering:true\}\);/,"only replacement creation opts into temporary recovery policy");
  assert.doesNotMatch(s,/samples:\s*renderer\.samples\s*=/);
});
