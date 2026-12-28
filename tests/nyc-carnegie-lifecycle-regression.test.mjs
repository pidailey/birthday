import test from 'node:test';import assert from 'node:assert/strict';import * as THREE from 'three';
import {readFileSync} from 'node:fs';import {gunzipSync} from 'node:zlib';import {pathToFileURL} from 'node:url';
const repo=process.env.HOUSE_CARNEGIE_ROOT??new URL('../',import.meta.url).pathname;
const load=p=>import(pathToFileURL(repo+'/src/nyc/'+p));
const {LandmarkOwner}=await load('landmark-owner.ts');
const {buildCarnegieCandidate,disposeCarnegieCandidate,carnegieRendererFence}=await load('landmarks/carnegie-stage.ts');
const {disposeCarnegieActual}=await load('landmarks/carnegie-model.ts');
const {prepareCarnegieResidualPlan}=await load('landmarks/carnegie-residual.ts');
const {markCityExterior,isCityExterior}=await load('lighting-scope.ts');
const {CARNEGIE_CENTER,prepareCarnegieIdentity,carnegieVerified}=await load('landmarks/carnegie-identity.ts');
const {CarnegieLandmark}=await load('landmarks/carnegie-owner.ts');
const tick=()=>new Promise(r=>setImmediate(r));
function ownerFixture(){
 const scene=new THREE.Group(),entryMesh=new THREE.Group(),fallback=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial()),model=new THREE.Group(),tile={id:'native'};
 scene.add(entryMesh);entryMesh.add(fallback);fallback.userData.testFallback=true;
 const entry={tile,projected:tile,mesh:entryMesh},state={loads:0,commits:0,rollback:0,releases:0,obstruction:false};
 const owner=new LandmarkOwner({assetBytes:1,triangleBudget:1,textureBudget:1,center:{x:0,z:0},loadRadius:100,verified:()=>true,matches:()=>true,
  load:async()=>{state.loads++;return model},release:g=>{state.releases++;g.removeFromParent()},
  fallback:(root,visible)=>{fallback.visible=visible;return 1}});
 const rollback=()=>{state.rollback++;state.obstruction=false},commit=()=>{state.commits++;state.obstruction=true};
 const sync=(c=commit,r=rollback)=>owner.sync(entry,{x:0,z:0},()=>true,c,r);
 return {owner,entry,fallback,model,state,sync,rollback,commit,close(){owner.dispose(rollback);fallback.geometry.dispose();fallback.material.dispose()}};
}
test('native childadded disposal during landmark handoff cannot publish stale obstruction or resurrect active ownership',async()=>{
 const f=ownerFixture();f.sync();await tick();
 f.entry.mesh.addEventListener('childadded',e=>{if(e.child===f.model)f.owner.dispose(f.rollback)});
 f.sync();assert.equal(f.state.commits,0);assert.equal(f.state.obstruction,false);assert.equal(f.state.releases,1);
 assert.ok(f.fallback.visible);assert.equal(f.model.parent,null);assert.equal(f.owner.active(f.entry),false);f.close();
});
test('native childadded same-owner sync cannot recursively mount or publish twice',async()=>{
 const f=ownerFixture();f.sync();await tick();let calls=0;
 f.entry.mesh.addEventListener('childadded',e=>{if(e.child===f.model&&++calls===1)f.sync()});
 f.sync();assert.equal(calls,1);assert.equal(f.state.commits,1);assert.equal(f.state.releases,0);
 assert.equal(f.owner.active(f.entry),true);assert.equal(f.model.parent,f.entry.mesh);f.close();
});
test('reentry during commit itself cannot leave late published obstruction or hidden fallback after eviction',async()=>{
 const f=ownerFixture();f.sync();await tick();
 f.sync(()=>{f.owner.evict(f.entry,f.rollback);f.fallback.visible=false;f.commit()});
 assert.equal(f.state.obstruction,false);assert.ok(f.fallback.visible);assert.equal(f.state.releases,1);assert.equal(f.model.parent,null);assert.equal(f.owner.active(f.entry),false);f.close();
});
test('native actual model retirement is independent across source geometry, material, bitmap and residual groups',()=>{
 const actual=new THREE.Group(),candidate=new THREE.Group(),residual=new THREE.Group(),scene=new THREE.Group(),g=[],m=[],t=[],images=[],retired=[];
 class Bitmap{constructor(){this.width=16;this.height=16;this.closed=0}close(){this.closed++}}
 const old=globalThis.ImageBitmap;globalThis.ImageBitmap=Bitmap;actual.userData.carnegieActual=true;
 try{
  for(let i=0;i<3;i++){const image=new Bitmap(),tex=new THREE.Texture(image),mat=new THREE.MeshStandardMaterial({map:tex}),geom=new THREE.BoxGeometry();
   images.push(image);g.push(geom);m.push(mat);t.push(tex);actual.add(new THREE.Mesh(geom,mat));
   for(const [label,r] of [['g'+i,geom],['m'+i,mat],['t'+i,tex]])r.addEventListener('dispose',()=>{retired.push(label);if(label==='g0'||label==='t1')throw Error(label+' native retire fault')});
  }
  const shared=new THREE.MeshStandardMaterial(),a=new THREE.BoxGeometry(),b=new THREE.BoxGeometry();residual.add(new THREE.Mesh(a,shared),new THREE.Mesh(b,shared));
  let sharedRetire=0;shared.addEventListener('dispose',()=>sharedRetire++);
  a.addEventListener('dispose',()=>{retired.push('r0');throw Error('residual fault')});b.addEventListener('dispose',()=>retired.push('r1'));
  candidate.add(actual,residual);scene.add(candidate);
  const errors=[];try{disposeCarnegieCandidate(candidate)}catch(e){errors.push(e)}
  assert.equal(candidate.parent,null);assert.ok(errors.length);
  assert.deepEqual([...retired].sort(),['g0','g1','g2','m0','m1','m2','r0','r1','t0','t1','t2'].sort());
  assert.deepEqual(images.map(i=>i.closed),[1,1,1]);assert.equal(sharedRetire,0);
  assert.equal(candidate.children.length,0);assert.equal(actual.children.length,0);assert.equal(residual.children.length,0);
  disposeCarnegieCandidate(candidate);assert.equal(retired.length,11);shared.dispose();
 }finally{if(old===undefined)delete globalThis.ImageBitmap;else globalThis.ImageBitmap=old}
});
function bytes(b){return Uint8Array.from(b).buffer}
async function residualPlan(){
 const read=n=>readFileSync(repo+'/'+n),map=JSON.parse(read('public/nyc-data/manifest.json')),[f,o,l]=map.tiles['15,-7'],member=read('public/nyc-data/'+f).subarray(o,o+l);
 const tile=JSON.parse(gunzipSync(member)),plan=await prepareCarnegieResidualPlan(tile,map,bytes(member),bytes(read('public/nyc-landmarks/carnegie-admission-69918534c491d7ad.json')),bytes(read('public/nyc-landmarks/carnegie-residual-8bdc8dd4f3babd0b.json')));
 assert.ok(plan);return {tile,plan,map,member:bytes(member)};
}
function candidateFixture(tile){
 const world=new THREE.Group(),mesh=new THREE.Group(),actual=new THREE.Group(),geo=new THREE.BoxGeometry(),mat=new THREE.MeshStandardMaterial(),native=new THREE.Mesh(geo,mat);
 actual.userData.carnegieActual=true;actual.add(native);markCityExterior(world);world.add(mesh);mesh.position.set(15*512,0,-7*512);world.updateMatrixWorld(true);
 const matsMap=new Map(),mats=new Proxy({}, {get:(_,k)=>{if(!matsMap.has(k)){const m=new THREE.MeshStandardMaterial({vertexColors:true});m.name=k;matsMap.set(k,m)}return matsMap.get(k)}});
 return {entry:{tile,projected:tile,mesh},actual,native,geo,mat,mats,close(){for(const m of matsMap.values())m.dispose()}};
}
test('detached exact Carnegie source+residual sees city receiver scope at actual stage compile, while native fallback stays resident',async()=>{
 const {tile,plan}=await residualPlan(),f=candidateFixture(tile),signal=new AbortController().signal;
 let scoped=false;
 const ctx={key:{},limit:8192,valid:()=>true,ready:()=>true,frame:async()=>{},upload:()=>{},compile:async root=>{
  assert.equal(root.parent,null);assert.deepEqual(root.matrixWorld.elements,f.entry.mesh.matrixWorld.elements);
  scoped=isCityExterior(f.native);assert.ok(root.children.length===3);
 },fence:async()=>{}};
 const candidate=await buildCarnegieCandidate(plan,f.entry,f.mats,ctx,signal,async()=>f.actual);
 try{assert.equal(scoped,true,'detached node shader setup must recognize validated city-only ancestry');assert.equal(candidate.parent,null)}
 finally{disposeCarnegieCandidate(candidate);f.close()}
});
test('abort while waiting for a hidden-frame staging continuation retires actual source without waiting for RAF to resolve',async()=>{
 const {tile,plan}=await residualPlan(),f=candidateFixture(tile),controller=new AbortController();
 let retired=0,entered;f.geo.addEventListener('dispose',()=>retired++);const wait=new Promise(r=>entered=r);
 const never=new Promise(()=>{}),ctx={key:{},limit:8192,valid:()=>true,ready:()=>true,frame:()=>{entered();return never},upload:()=>assert.fail(),compile:async()=>assert.fail(),fence:async()=>assert.fail()};
 const work=buildCarnegieCandidate(plan,f.entry,f.mats,ctx,controller.signal,async()=>f.actual);
 await wait;controller.abort();
 const completed=await Promise.race([work.then(()=>false,()=>true),new Promise(r=>setTimeout(()=>r(false),80))]);
 assert.equal(completed,true);assert.equal(retired,1);f.close();
});

test('rechecking an exact Carnegie tile revokes stale proof before a bad manifest or overlapping digest can preserve authorization',async()=>{
 const {tile,map,member}=await residualPlan();await prepareCarnegieIdentity(tile,member,map);assert.equal(carnegieVerified(tile),true);
 const wrong={...map,tiles:{...map.tiles,[tile.id]:['row-+00-00.bin',...map.tiles[tile.id].slice(1)]}};
 await prepareCarnegieIdentity(tile,member,wrong);assert.equal(carnegieVerified(tile),false);
 const missing={...map,tiles:{...map.tiles}};delete missing.tiles[tile.id];
 const oldest=prepareCarnegieIdentity(tile,member,map),latest=prepareCarnegieIdentity(tile,member,missing);
 await Promise.all([oldest,latest]);assert.equal(carnegieVerified(tile),false);
 await prepareCarnegieIdentity(tile,member,map);assert.equal(carnegieVerified(tile),true);
});
test('active Carnegie owner loses actual collision and restores exact fallback when current mapped owner is invalidated',async()=>{
 const {tile,plan,map,member}=await residualPlan(),f=candidateFixture(tile);
 await prepareCarnegieIdentity(tile,member,map);assert.equal(carnegieVerified(tile),true);
 const fallback=new THREE.Group();fallback.userData.carnegieFallback=true;f.entry.mesh.add(fallback);
 const candidate=new THREE.Group();candidate.add(f.actual);
 const ctx={key:{},limit:8192,valid:()=>true,ready:()=>true,frame:async()=>{},upload:()=>{},compile:async()=>{},fence:async()=>{}};
 let blocked=false,retired=0;f.geo.addEventListener('dispose',()=>retired++);
 const owner=new CarnegieLandmark(f.mats,async()=>plan,async()=>candidate),hooks={safe:()=>true,commit:()=>{blocked=true},rollback:()=>{blocked=false}};
 const sync=()=>owner.sync(f.entry,CARNEGIE_CENTER,ctx,hooks);sync();await tick();sync();assert.ok(owner.active(f.entry));assert.ok(blocked);assert.equal(fallback.visible,false);
 // Use the exact native tile object with its source tuple unchanged except
 // the originally admitted owner's known height, as an invalidation fixture.
 tile.b[8][0]++;sync();assert.equal(owner.active(f.entry),false);
 assert.equal(blocked,false);assert.equal(fallback.visible,true);assert.equal(candidate.parent,null);assert.equal(retired,1);
 owner.dispose();f.close();
});

test('native childadded changed physical admission retains staged model detached until safety returns',async()=>{
 const f=ownerFixture();let safe=true;
 const sync=()=>f.owner.sync(f.entry,{x:0,z:0},()=>safe,f.commit,f.rollback);
 sync();await tick();
 f.entry.mesh.addEventListener('childadded',()=>{safe=false});
 sync();assert.equal(f.state.commits,0);assert.ok(f.fallback.visible);assert.equal(f.model.parent,null);assert.equal(f.state.releases,0);assert.equal(f.owner.status().state,'ready');f.close();
});
test('independent fallback and native release still run after an active landmark rollback fault; diagnostics retained',async()=>{
 const f=ownerFixture(),error=Error('native rollback failure');f.sync();await tick();f.sync();assert.ok(f.owner.active(f.entry));
 f.owner.evict(f.entry,()=>{f.rollback();throw error});assert.ok(f.fallback.visible);assert.equal(f.model.parent,null);assert.equal(f.state.releases,1);assert.equal(f.owner.active(f.entry),false);assert.equal(f.owner.diagnosticError,error);f.close();
});
test('actual GL fence API adapter deletes the sync even if a hidden animation-frame continuation never delivers after abort',async()=>{
 const old=globalThis.requestAnimationFrame;globalThis.requestAnimationFrame=()=>1;
 const controller=new AbortController(),fence={},seen=[];let polled;
 const first=new Promise(r=>polled=r);
 const gl={SYNC_GPU_COMMANDS_COMPLETE:37143,ALREADY_SIGNALED:37146,CONDITION_SATISFIED:37148,WAIT_FAILED:37149,TIMEOUT_EXPIRED:37147,
  isContextLost:()=>false,fenceSync:(condition,flags)=>{assert.equal(condition,37143);assert.equal(flags,0);seen.push('fence');return fence},
  flush:()=>seen.push('flush'),clientWaitSync:(token,flags,timeout)=>{assert.equal(token,fence);assert.equal(timeout,0);seen.push('poll');polled();return 37147},
  deleteSync:token=>{assert.equal(token,fence);seen.push('delete')}};
 try{
  const work=carnegieRendererFence({coordinateSystem:THREE.WebGLCoordinateSystem,getContext:()=>gl},controller.signal);
  await first;controller.abort();
  const stopped=await Promise.race([work.then(()=>false,()=>true),new Promise(r=>setTimeout(()=>r(false),100))]);
  assert.equal(stopped,true);assert.deepEqual(seen,['fence','flush','poll','delete']);
 }finally{if(old===undefined)delete globalThis.requestAnimationFrame;else globalThis.requestAnimationFrame=old}
});
test('native WebGPU fence API adapter waits for exact queue and rejects aborted wait without claiming device execution',async()=>{
 const controller=new AbortController(),queue={onSubmittedWorkDone(){seen++;return new Promise(()=>{})}};let seen=0;
 const work=carnegieRendererFence({coordinateSystem:THREE.WebGPUCoordinateSystem,getContext:()=>({getConfiguration:()=>({device:{queue}})})},controller.signal);
 controller.abort();await assert.rejects(work,/canceled/);assert.equal(seen,1);
});
