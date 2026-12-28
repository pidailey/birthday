import test from 'node:test';
import assert from 'node:assert/strict';
import {createFrameMeter} from '../src/video-render.ts';
import {createDrawMetrics} from '../src/rooms/draw-metrics.ts';

test('frame meter clears published stats at recovery/visibility reset without idle allocation',()=>{
 const meter=createFrameMeter(),zero={fps:0,worstMs:0,queueMs:0,simulationMs:0,submissionMs:0};
 const first=meter.stats;meter.reset();assert.equal(meter.stats,first);
 function windowAt(start,simulation,submission,queue){
  meter.record(start);
  for(let i=1;i<=50;i++){
   meter.observePhases(simulation,submission);meter.observeQueue(queue);meter.record(start+i*16);
  }
 }
 windowAt(0,4,7,55);assert.equal(meter.stats.fps,63);assert.equal(meter.stats.queueMs,55);
 const prior=meter.stats;meter.reset();assert.deepEqual(meter.stats,zero);assert.notEqual(meter.stats,prior);
 const cleared=meter.stats;for(let i=0;i<100;i++)meter.reset();assert.equal(meter.stats,cleared);
 windowAt(10000,2,3,12);
 assert.equal(meter.stats.fps,63);assert.equal(meter.stats.queueMs,12);assert.equal(meter.stats.simulationMs,2);assert.equal(meter.stats.submissionMs,3);
});
test('draw metrics reports actually drawn bloom mode, while unrecognized states remain unavailable',()=>{
 const info={frame:1,render:{calls:0,frameCalls:0,drawCalls:0,triangles:0}},meter=createDrawMetrics(info);
 function draw(){info.render.calls++;info.render.frameCalls++;info.render.drawCalls++;info.render.triangles+=2}
 for(const type of ['bloom','off','contact','ssao-fxaa','unrecognized']){
  meter.draw(draw,()=>type);const actual=meter.read();
  assert.equal(actual.drawMode,type==='unrecognized'?null:type);assert.equal(actual.drawCalls,1);assert.equal(actual.triangles,2);
 }
});
