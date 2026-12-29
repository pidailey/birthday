import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import * as T from "three";
import {FrameWorkQueue,drainSteps} from "../src/nyc/stream-budget.ts";
import {buildTileGeometry,tileGeometrySteps,disposeGroup} from "../src/nyc/mesh.ts";
import {buildResidentCollision,residentCollisionSteps} from "../src/nyc/resident-collision.ts";
import {buildNearFacade,nearFacadeSteps} from "../src/nyc/near-facade.ts";
import {StreetSpace} from "../src/nyc/clearance.ts";
import {tileOrigin} from "../src/nyc/model.ts";

test("shared streamer advances one bounded slice per animation frame and cancels invalid unpublished work",async()=>{
 const priorRaf=globalThis.requestAnimationFrame,priorCancel=globalThis.cancelAnimationFrame;
 let seq=0,frames=new Map(),steps=0,closed=0,published=0;
 globalThis.requestAnimationFrame=cb=>{frames.set(++seq,cb);return seq};
 globalThis.cancelAnimationFrame=id=>frames.delete(id);
 const tick=()=>{assert.equal(frames.size,1);const [id,cb]=frames.entries().next().value;frames.delete(id);cb(id*16)};
 const q=new FrameWorkQueue(true);
 try{
  let live=true;
  function* work(){try{for(let i=0;i<900;i++){steps++;yield}published++}finally{closed++}}
  const first=q.run(work(),()=>live);
  const second=q.run(work(),()=>true);
  tick();assert.ok(steps>0&&steps<=512);assert.equal(published,0);
  live=false;q.cancelInvalid();assert.equal(await first,false);assert.equal(closed,1);
  let count=0;while(q.busy&&count++<100)tick();
  assert.equal(await second,true);assert.equal(published,1);assert.equal(closed,2);assert.equal(frames.size,0);
 }finally{globalThis.requestAnimationFrame=priorRaf;globalThis.cancelAnimationFrame=priorCancel}
});
const root=new URL("../public/nyc-data/",import.meta.url);
function tile(id){const m=JSON.parse(readFileSync(new URL("manifest.json",root)));const [pack,off,len]=m.tiles[id];return JSON.parse(gunzipSync(readFileSync(new URL(pack,root)).subarray(off,off+len)))}
const mat=new T.MeshStandardMaterial({vertexColors:true}),mats=new Proxy({},{get:()=>mat});
function compare(a,b){
 assert.deepEqual(a.userData,b.userData);
 assert.deepEqual(a.children.map(c=>c.name),b.children.map(c=>c.name));
 for(let i=0;i<a.children.length;i++){
  const x=a.children[i],y=b.children[i];assert.equal(x.material,y.material);assert.deepEqual(x.userData,y.userData);
  for(const k of Object.keys(x.geometry.attributes))assert.deepEqual(x.geometry.attributes[k].array,y.geometry.attributes[k].array);
  if(x.geometry.index)assert.deepEqual(x.geometry.index.array,y.geometry.index.array);
  if(x.instanceMatrix)assert.deepEqual(x.instanceMatrix.array,y.instanceMatrix.array);
  if(x.instanceColor)assert.deepEqual(x.instanceColor.array,y.instanceColor.array);
 }
}
test("cooperative real tile geometry and collider match the drained same-source renderer",()=>{
 const t=tile("7,4"),immediate=buildTileGeometry(t,mats,true),job=tileGeometrySteps(t,mats,true);
 for(let i=0;i<173;i++)assert.equal(job.next().done,false);
 const resumed=drainSteps(job);compare(immediate,resumed);disposeGroup(immediate);disposeGroup(resumed);
 const collision=residentCollisionSteps(t);for(let i=0;i<20;i++)assert.equal(collision.next().done,false);
 assert.deepEqual(drainSteps(collision),buildResidentCollision(t));
});
test("near-facade ownership and all emitted vertex data survive suspension",()=>{
 const t=tile("7,4"),focus={x:250,z:250},immediate=buildNearFacade(t,mats,true,focus),job=nearFacadeSteps(t,mats,true,focus);
 assert.equal(job.next().done,false);const resumed=drainSteps(job);compare(immediate,resumed);disposeGroup(immediate);disposeGroup(resumed);
});
test("staged reservations remain invisible until commit and respect late landmarks and vehicles",()=>{
 const t={id:"0,0",b:[]},world=new StreetSpace(),o=tileOrigin(t.id);world.add(t);
 const old=world.local(t.id);assert.equal(old.reserve("prop",50,50,.5),true);
 let vehicleFree=true;
 const stage=world.stageDetail(t.id,()=>vehicleFree);assert.equal(stage.space.reserve("prop",60,60,.5),true);
 assert.equal(world.free(o.x+50,o.z+50,.4),false);
 assert.equal(world.free(o.x+60,o.z+60,.4),true);
 vehicleFree=false;assert.equal(stage.commit(),false);
 vehicleFree=true;assert.equal(stage.commit(),true);assert.equal(world.free(o.x+60,o.z+60,.4),false);
 const stale=world.stageDetail(t.id);assert.equal(stale.space.reserve("prop",70,70,.5),true);
 world.setLandmarkObstructions(t.id,[{x:o.x+70,z:o.z+70,dx:1,dz:0,halfWidth:1,halfLength:1}]);
 assert.equal(stale.commit(),false);assert.equal(world.free(o.x+60,o.z+60,.4),false);
});
