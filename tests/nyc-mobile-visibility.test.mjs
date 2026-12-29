
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import * as THREE from 'three';
import {FrameWorkQueue} from '../src/nyc/stream-budget.ts';
import {MobileExteriorFrame,cityVisibleFromHouse,warmCityVisible} from '../src/nyc/mobile-visibility.ts';
import {resumeStreet,streetStep} from '../src/nyc/continuous-ground.ts';
import {CITY_SITE,estateToCity} from '../src/nyc/site.ts';

test('mobile hides only exact existing sealed views, preserving all window views, outside and desktop prewarm',()=>{
 for(const zone of ['L1','archive','elevator','auditorium','speaker-gallery']){
   assert.equal(cityVisibleFromHouse(false,zone),false);
   assert.equal(warmCityVisible(true,false,zone),false);
   assert.equal(warmCityVisible(false,false,zone),true);
   assert.equal(warmCityVisible(true,true,zone),true);
 }
 for(const zone of ['foyer','gallery','L2','L3','L4','L5','grounds',null,undefined]){
   assert.equal(cityVisibleFromHouse(false,zone),true);
   assert.equal(warmCityVisible(true,false,zone),true);
   assert.equal(warmCityVisible(false,false,zone),true);
 }
});
test('real invisible Three exterior skips descendants and forces exact transforms on first restored visible draw',()=>{
 const scene=new THREE.Scene(),mobile=new MobileExteriorFrame(),desktop=new THREE.Group(),a=new THREE.Group(),b=new THREE.Group();
 let mobileVisits=0,desktopVisits=0;
 for(const [node,fn] of [[a,()=>mobileVisits++],[b,()=>desktopVisits++]]){
   const original=node.updateMatrixWorld;node.updateMatrixWorld=function(force){fn();return original.call(this,force)}
 }
 mobile.add(a);desktop.add(b);scene.add(mobile,desktop);
 mobile.position.set(2,3,4);a.position.set(1,1,1);scene.updateMatrixWorld(true);
 assert.deepEqual(a.matrixWorld.elements.slice(12,15),[3,4,5]);
 mobile.visible=false;desktop.visible=false;mobileVisits=desktopVisits=0;a.position.set(5,6,7);
 for(let i=0;i<120;i++)scene.updateMatrixWorld(true);
 assert.equal(mobileVisits,0);assert.equal(desktopVisits,120);
 assert.deepEqual(a.matrixWorld.elements.slice(12,15),[3,4,5]);
 mobile.visible=true;scene.updateMatrixWorld(false);
 assert.equal(mobileVisits,1);assert.deepEqual(a.matrixWorld.elements.slice(12,15),[7,9,11]);
});
test('street save still activates exactly saved tile and accepts both physical gate directions',async()=>{
 const saved={version:5,city:true,x:18,z:35,yaw:.4},target=estateToCity(18,35);
 let loaded=false,requests=0;
 const surface={height:()=>loaded?CITY_SITE.y+1.25:null,walkable:()=>loaded,vehicleSweep:()=>loaded};
 assert.equal(await resumeStreet({...saved,city:false},assert.fail,surface),null);
 const pose=await resumeStreet(saved,async(x,z)=>{requests++;assert.deepEqual({x,z},target);loaded=true;return true},surface);
 assert.equal(requests,1);assert.deepEqual({x:pose.x,z:pose.z,floor:pose.floor}, {x:18,z:35,floor:1.25});
 assert(streetStep(surface,18,28.05,{x:18,z:28},.28));
 assert(streetStep(surface,18,28,{x:18,z:28.05},.28));
});
test('live entry suppresses initial guessed camera city work but permits verified saved street restore and resumes without a collision drop',()=>{
 const runtime=readFileSync(new URL('../src/rooms/runtime.ts',import.meta.url),'utf8');
 const exterior=readFileSync(new URL('../src/nyc/estate-exterior.ts',import.meta.url),'utf8');
 const world=readFileSync(new URL('../src/nyc/world.ts',import.meta.url),'utf8');
 assert.match(runtime,/let mobileCityBootReady=false/);
 assert.match(runtime,/if\(!mobileVideoBudget\|\|mobileCityBootReady\)home\.city\.update\(camera,now,rawDt/);
 assert.match(runtime,/if\(!await resumeRoom\(state\?\.resume\|\|\{\}\)\)return;\s*mobileCityBootReady=true/);
 assert.match(exterior,/if\(mobileResidency\)world\.setRenderActive\(true\);\s*await begin\(\)/);
 assert.match(exterior,/if\(!mobileResidency\|\|visible\)begin\(\)/);
 assert.match(exterior,/mobileResidency\?new MobileExteriorFrame\(\):new THREE.Group\(\)/);
 const toggle=world.slice(world.indexOf('  setRenderActive('),world.indexOf('  update(x:number,z:number'));
 assert.match(toggle,/buildingOverview\?\.setActive\(active\)/);
 assert.doesNotMatch(toggle,/this\.remove\(|this\.space\.|dispose\(/);
 assert.match(world,/if\(!this\.manifest\|\|this\.disposed\|\|!this\.renderActive\)return/);
 // Fetch completion and every cooperative geometry step share the same
 // exact visibility/lifetime/residency predicate.
 const load=world.slice(world.indexOf('  private async load('),world.indexOf('  async waitAt('));
 assert.match(load,/const valid=\(\)=>!this\.disposed&&this\.renderActive&&this\.wanted\.has\(id\)/);
 assert.match(load,/if\(!valid\(\)\|\|!await this\.streamWork\.run\(this\.prepareTile\(id,tile\),valid\)\)evictTile\(id\)/);
 assert.match(load,/finally\{\s*this\.pending\.delete\(id\)/);
 assert.match(toggle,/if\(active\)this\.lastUpdate=-Infinity;else this\.streamWork\.cancelInvalid\(\)/);
 assert.match(world,/this\.wanted=new Set\(ids\);this\.streamWork\.cancelInvalid\(\)/);
 assert.match(world,/this\.disposed=true;this\.streamWork\.cancelInvalid\(\)/);
});

test('hidden mobile streaming cancels before publication, preserves admitted owners and restarts the requested tile on return',async()=>{
 const source=readFileSync(new URL('../src/nyc/world.ts',import.meta.url),'utf8');
 // Execute the actual pure lifecycle method and tile predicate against a
 // small state fixture (no WebGPU/browser-dependent CityWorld constructor).
 const toggle=source.slice(source.indexOf('  setRenderActive('),source.indexOf('  update(x:number,z:number'));
 const body=toggle.slice(toggle.indexOf('{')+1,toggle.lastIndexOf('}'));
 const setActive=new Function('active',body);
 const predicate=source.match(/const valid=\(\)=>(!this\.disposed&&this\.renderActive&&this\.wanted\.has\(id\))/);
 assert(predicate);
 const validFor=new Function('id','return ()=>'+predicate[1]);
 const priorRAF=globalThis.requestAnimationFrame,priorCancel=globalThis.cancelAnimationFrame;
 const frames=new Map();let serial=0,closed=0,steps=0,published=0;
 globalThis.requestAnimationFrame=cb=>{frames.set(++serial,cb);return serial};
 globalThis.cancelAnimationFrame=id=>frames.delete(id);
 const tick=()=>{assert.equal(frames.size,1);const [id,cb]=frames.entries().next().value;frames.delete(id);cb(id*16)};
 const streamWork=new FrameWorkQueue(true),owner={},entries=new Map([['already-loaded',owner]]),tiles=new Map([['already-loaded',owner]]);
 const state={disposed:false,renderActive:true,wanted:new Set(['already-loaded','next']),entries,tiles,streamWork,lastUpdate:123,
   buildingOverview:{setActive(value){assert.equal(value,state.renderActive)}}};
 const valid=validFor.call(state,'next');
 function* prepare(){try{for(let i=0;i<900;i++){steps++;yield}published++;entries.set('next',{});tiles.set('next',{})}finally{closed++}}
 try{
  assert.equal(valid(),true);
  const pending=streamWork.run(prepare(),valid);tick();
  assert.ok(steps>0&&steps<=512);assert.equal(published,0);
  setActive.call(state,false);
  assert.equal(valid(),false);
  assert.equal(await pending,false);assert.equal(closed,1);assert.equal(frames.size,0);
  assert.equal(entries.get('already-loaded'),owner);assert.equal(tiles.get('already-loaded'),owner);
  assert.equal(entries.has('next'),false);assert.equal(tiles.has('next'),false);
  setActive.call(state,true);assert.equal(valid(),true);assert.equal(state.lastUpdate,-Infinity);
  const resumed=streamWork.run(prepare(),valid);
  let iterations=0;while(streamWork.busy&&iterations++<100)tick();
  assert.equal(await resumed,true);assert.equal(published,1);assert.equal(closed,2);
  assert.ok(entries.has('next')&&tiles.has('next'));
  state.wanted.delete('next');assert.equal(valid(),false);
  state.wanted.add('next');state.disposed=true;assert.equal(valid(),false);
 }finally{globalThis.requestAnimationFrame=priorRAF;globalThis.cancelAnimationFrame=priorCancel}
});

test('post-restore hidden/lost pause does not interrupt an in-progress saved street load or alter desktop',()=>{
 const runtime=readFileSync(new URL('../src/rooms/runtime.ts',import.meta.url),'utf8');
 const helper=runtime.match(/function pauseRestoredMobileCity\(\)\{[^}]*\}/)?.[0];
 assert(helper);
 const execute=new Function('mobileVideoBudget','mobileCityBootReady','home',helper+';pauseRestoredMobileCity();');
 for(const mobile of [false,true])for(const ready of [false,true]){
   let pauses=0;execute(mobile,ready,{city:{suspendForRestore(){pauses++}}});
   assert.equal(pauses,mobile&&ready?1:0);
 }
 assert.match(runtime,/visibilitychange",function\(\)\{\s*if\(document.hidden\)pauseRestoredMobileCity\(\)/);
 assert.match(runtime,/if\(document.hidden\)\{pauseRestoredMobileCity\(\);photoRequested=0;/);
 assert.match(runtime,/function suspendGraphics\(now\)\{\s*pauseRestoredMobileCity\(\)/);
 assert.match(runtime,/mobileCityBootReady=true;\s*state.progress\?\.\("warmup"\);\s*if\(mobileVideoBudget&&\(document.hidden\|\|output.lost\)\)pauseRestoredMobileCity\(\);/);
 const draw=runtime.slice(runtime.indexOf('if(drawRoom){'),runtime.indexOf('output.backlog.submitted(now)'));
 assert.ok(draw.indexOf('home.city.update(camera,now,rawDt')>=0&&draw.indexOf('home.city.update(camera,now,rawDt')<draw.indexOf('effects.draw('));
});
