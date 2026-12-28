import test from 'node:test';
import assert from 'node:assert/strict';
import {createAcousticProfileCache,roomAcousticProfile,sameListenerNumber,footstepProfile} from '../src/audio-model.ts';
import {createLazyRoom} from '../src/rooms/lazy-room.ts';
test('same room exactly reuses one acoustic profile without suppressing changes',()=>{
  const read=createAcousticProfileCache();
  const initial=read('L3',.2,false);
  assert.deepEqual(initial,roomAcousticProfile('L3',.2,false));
  for(let i=0;i<10000;i++) assert.equal(read('L3',.2,false),initial);
  for(const arg of [['L3',.25,false],['foyer',.25,false],['foyer',.25,true],['L3',.2,false]]) {
    assert.deepEqual(read(...arg),roomAcousticProfile(...arg));assert.notEqual(read(...arg),initial);
  }
  assert.ok(Object.isFrozen(initial));
});
test('listener coordinate equality preserves former numeric string equality',()=>{
  const values=[0,-0,1,-1,.195,Math.PI,NaN,Infinity,-Infinity];
  for(const a of values)for(const b of values)assert.equal(sameListenerNumber(a,b),String(a)===String(b));
});
test('unknown footsteps fall back to wood, including inherited property names',()=>{
  const wood=footstepProfile('wood',.2);
  for(const key of ['unknown','constructor','__proto__','toString'])assert.deepEqual(footstepProfile(key,.2),wood);
  const mutated=footstepProfile('wood',.2);mutated.body=0;
  assert.deepEqual(footstepProfile('wood',.2),wood);
});
test('stable hidden and attached room ticks do not consult clock; re-entry still attaches',async()=>{
  let clock=0,attached=0,detached=0,load=0;
  const room=createLazyRoom({now:()=>++clock,load:async()=>{load++;return {}},attach:()=>attached++,detach:()=>detached++,status(){}});
  for(let i=0;i<10000;i++)room.setOccupied(false);assert.equal(clock,0);
  room.setOccupied(true);await room.warm();assert.equal(attached,1);const n=clock;
  for(let i=0;i<10000;i++)room.setOccupied(true);assert.equal(clock,n);
  room.setOccupied(false);assert.equal(detached,1);room.setOccupied(true);assert.equal(attached,2);assert.equal(load,1);
});
