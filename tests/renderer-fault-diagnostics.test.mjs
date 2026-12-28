import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createRendererDiagnostics,classifyRoomFrameFault} from '../src/rooms/renderer-diagnostics.ts';
const initial={native:true,hdr:false,apple:true,samples:4,width:662,height:1435,zone:'gallery',exposure:.9,lost:false,presented:false,validationErrors:2};
test('session-local snapshot separates actual Apple SDR, renderer generation and last fault',()=>{
 const d=createRendererDiagnostics();let r=d.read(initial);
 assert.deepEqual(r.rendererContext,{generation:1,backend:'webgpu',displayRange:'sdr',appleProtected:true,samples:4,bufferWidth:662,bufferHeight:1435,zone:'gallery',exposure:.9,state:'waiting',failureReason:null,validationErrors:2});
 assert.equal(r.lastRendererFailure,null);assert.equal(d.read({...initial,presented:true}).rendererContext.state,'live');
 d.capture({...initial,lost:true,presented:true,reason:'scene-failed',stack:'private stack',message:'private error',url:'https://private.invalid'},'scene-preparation',125);
 r=d.read({...initial,lost:true,reason:'scene-failed',presented:false});assert.equal(r.rendererContext.state,'lost');assert.equal(r.rendererContext.failureReason,'scene-failed');
 const f=r.lastRendererFailure;assert.equal(f.generation,1);assert.equal(f.backend,'webgpu');assert.equal(f.displayRange,'sdr');assert.equal(f.stage,'scene-preparation');assert.equal(f.presentedBeforeLoss,true);assert.equal(f.observedAtMs,125);
 assert(!JSON.stringify(r).includes('private'));f.zone='tampered';
 d.capture({...initial,lost:true,reason:'memory-pressure',zone:'street'},'draw-submission',999);
 assert.equal(d.read(initial).lastRendererFailure.zone,'gallery');assert.equal(d.read(initial).lastRendererFailure.failureReason,'scene-failed');
 d.installed();const next={...initial,native:false,samples:0,width:510,height:1100,zone:'elevator'};
 r=d.read(next);assert.equal(r.rendererContext.generation,2);assert.equal(r.rendererContext.backend,'webgl2');assert.equal(r.rendererContext.state,'waiting');assert.equal(r.lastRendererFailure.generation,1);
 r=d.read({...next,presented:true});assert.equal(r.rendererContext.state,'live');assert.equal(r.rendererContext.failureReason,null);
 d.capture({...next,lost:true,presented:true,reason:'queue-stalled'},null,1200);r=d.read({...next,lost:true,reason:'queue-stalled'});
 assert.equal(r.lastRendererFailure.generation,2);assert.equal(r.lastRendererFailure.stage,'queue');
});
test('failure stage classifies scene preparation, actual draw submission and post-draw distinctly',()=>{
 assert.equal(classifyRoomFrameFault('scene-preparation'),'scene-failed');assert.equal(classifyRoomFrameFault('draw-submission'),'draw-failed');assert.equal(classifyRoomFrameFault('post-draw'),'scene-failed');
 const d=createRendererDiagnostics();d.capture({...initial,lost:true,reason:'memory-pressure'},'draw-submission',20);
 assert.equal(d.read(initial).lastRendererFailure.failureReason,'memory-pressure');assert.equal(d.read(initial).lastRendererFailure.stage,'draw-submission');
 const e=createRendererDiagnostics();e.capture({...initial,lost:true,reason:'device-lost'},null,30);assert.equal(e.read(initial).lastRendererFailure.stage,'backend');
});
test('actual runtime marks only unconfirmed frame exceptions, freezes and captures first failure before recovery',()=>{
 const source=readFileSync(new URL('../src/rooms/runtime.ts',import.meta.url),'utf8');
 const pre=source.indexOf('frameStage="scene-preparation";'),draw=source.indexOf('frameStage="draw-submission";',pre),post=source.indexOf('frameStage="post-draw";',draw),caught=source.indexOf('if(!output.lost){output.lost=true;output.reason=classifyRoomFrameFault(frameStage);}',post);
 assert.ok(pre>=0&&draw>pre&&post>draw&&caught>post);
 const end=source.indexOf('\n  if(output.reason===',caught);assert.ok(end>caught);
 const mark=new Function('output','frameStage','classifyRoomFrameFault',source.slice(caught,end));
 for(const stage of ['scene-preparation','draw-submission','post-draw']){
  const o={lost:false,reason:'device-lost'};mark(o,stage,classifyRoomFrameFault);assert.equal(o.reason,classifyRoomFrameFault(stage));assert(o.lost);
  const actual={lost:true,reason:'memory-pressure'};mark(actual,stage,classifyRoomFrameFault);assert.equal(actual.reason,'memory-pressure');
 }
 assert.match(source,/if\(visiblePose\.lose\(now\)\)\{\s*try\{rendererFaults\.capture\(rendererContext\(wasPresented\),frameStage,now\)\}catch\{/);
 assert.match(source,/visiblePose\.install\(next\);rendererFaults\.installed\(\);/);
 assert.match(source,/\}finally\{frameStage=null;\}/);
 assert.match(source,/if\(output\.reason==="draw-failed"\|\|output\.reason==="memory-pressure"\)compatibilityEffects=true;/);
 assert.match(source,/\.\.\.rendererFaults\.read\(rendererContext\(\)\),/);
});
