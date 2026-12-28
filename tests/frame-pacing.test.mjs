import test from 'node:test';
import assert from 'node:assert/strict';
import {createRoomDrawGate} from '../src/video-render.ts';

test('frame cap retains phase under ordinary early/late RAF jitter, rather than locking to half refresh',()=>{
 for(const hz of [60,90,120,144])for(const cap of [30,60,90,120])for(const early of [0,1.8,2.4]){
  const gate=createRoomDrawGate(),duration=30,draws=[];
  for(let i=0;i<hz*duration;i++){
   const now=i*1000/hz-(i%2?early:0);
   if(gate(now,cap))draws.push(now);
  }
  const expected=Math.min(hz,cap)*duration;
  assert.ok(draws.length>=expected-2&&draws.length<=expected+1,`${hz} Hz, cap ${cap}, ${early}ms jitter: ${draws.length}, expected ${expected}`);
  const interval=1000/cap,tolerance=Math.min(3,interval*.15);
  for(let i=1;i<draws.length;i++)assert.ok(draws[i]-draws[i-1]>=interval*.5-tolerance-1e-8);
  if(draws.length>1)assert.ok(draws.length-1<=(draws.at(-1)-draws[0]+2*tolerance)/interval+1);
 }
});
test('frame cap reanchors after a long GPU or background gap without catch-up burst',()=>{
 for(const cap of [30,60,90,120]){
  const gate=createRoomDrawGate(),interval=1000/cap,tolerance=Math.min(3,interval*.15);
  assert.equal(gate(0,cap),true);assert.equal(gate(interval,cap),true);
  const t=15000;assert.equal(gate(t,cap),true);
  for(const offset of [.1,interval*.25,interval*.5,interval-tolerance-.01])assert.equal(gate(t+offset,cap),false);
  assert.equal(gate(t+interval,cap),true);assert.equal(gate(t+interval+.1,cap),false);
 }
});
test('explicit cap changes reset phase and uncapped Max remains unrestricted',()=>{
 const gate=createRoomDrawGate();assert(gate(0,0));assert(gate(.01,0));
 assert(gate(1,60));assert(!gate(2,60));assert(gate(17.667,60));
 assert(gate(20,30));assert(!gate(21,30));assert(gate(53.34,30));
 assert(gate(54,0));assert(gate(54.01,0));
});
