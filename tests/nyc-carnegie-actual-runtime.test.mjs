import test from 'node:test';import * as THREE from 'three';
import {buildTileGeometry,disposeGroup} from '../src/nyc/mesh.ts';
import {buildNearFacade} from '../src/nyc/near-facade.ts';
import {buildFacadeDetail} from '../src/nyc/facade-detail.ts';
import {prepareCarnegieIdentity,carnegieVerified,carnegieFallbackVisible,CARNEGIE_CENTER,loadCarnegieBytes,CARNEGIE_MODEL_PARTS} from '../src/nyc/landmarks/carnegie-identity.ts';
import {buildCarnegieCandidate,disposeCarnegieCandidate} from '../src/nyc/landmarks/carnegie-stage.ts';
import {CarnegieLandmark} from '../src/nyc/landmarks/carnegie-owner.ts';
import {StreetSpace} from '../src/nyc/clearance.ts';
import {buildResidentCollision,residentCollisionHit} from '../src/nyc/resident-collision.ts';import assert from 'node:assert/strict';import fs from 'node:fs';import {gunzipSync} from 'node:zlib';import {parseCarnegieActual,disposeCarnegieActual,actualCarnegieTextures} from '../src/nyc/landmarks/carnegie-model.ts';import {prepareCarnegieResidualPlan} from '../src/nyc/landmarks/carnegie-residual.ts';
const bytes=b=>Uint8Array.from(b).buffer,read=n=>fs.readFileSync(n),map=JSON.parse(read('public/nyc-data/manifest.json')),[f,o,l]=map.tiles['15,-7'],member=read('public/nyc-data/'+f).subarray(o,o+l),tile=JSON.parse(gunzipSync(member)),plan=await prepareCarnegieResidualPlan(tile,map,bytes(member),bytes(read('public/nyc-landmarks/carnegie-admission-69918534c491d7ad.json')),bytes(read('public/nyc-landmarks/carnegie-residual-8bdc8dd4f3babd0b.json')));
assert.ok(plan);
const matsMap=new Map(),mats=new Proxy({}, {get:(_,k)=>{if(!matsMap.has(k)){let m=new THREE.MeshStandardMaterial({vertexColors:true});m.name=k;matsMap.set(k,m)}return matsMap.get(k)}});
const tagged=root=>{const a=[];root.traverse(o=>{if(o.userData.carnegieFallback)a.push(o)});return a};
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(){const mesh=buildTileGeometry(tile,mats,false),parent=new THREE.Group();parent.add(mesh);mesh.position.set(15*512,0,-7*512);return {tile,projected:tile,mesh}}

test('native actual GLTFLoader, all 298 primitives, bounded embedded image decode, exact source pose and disposal (metadata image fixture, no browser)',async()=>{
 const old={self:globalThis.self,createImageBitmap:globalThis.createImageBitmap,ImageBitmap:globalThis.ImageBitmap};let decoded=0,closed=0,inflight=0,max=0;
 class FixtureBitmap{constructor(width,height){this.width=width;this.height=height;this.closed=false}close(){assert.equal(this.closed,false);this.closed=true;closed++}}
 function dims(b){assert.equal(b.readUInt16BE(0),0xffd8);for(let p=2;p<b.length-8;){assert.equal(b[p],255);const mark=b[p+1];if([0xc0,0xc1,0xc2,0xc3].includes(mark))return [b.readUInt16BE(p+7),b.readUInt16BE(p+5)];p+=2+b.readUInt16BE(p+2)}throw Error('jpeg')}
 globalThis.self=globalThis;globalThis.ImageBitmap=FixtureBitmap;globalThis.createImageBitmap=async blob=>{inflight++;max=Math.max(max,inflight);const [w,h]=dims(Buffer.from(await blob.arrayBuffer()));await new Promise(r=>setImmediate(r));decoded++;inflight--;return new FixtureBitmap(w,h)};
 let scene;try{
  const ctrl=new AbortController(),reads=[];
  const assembled=await loadCarnegieBytes(ctrl.signal,async(file,n,signal)=>{assert.equal(signal,ctrl.signal);const raw=read('public/'+file);assert.equal(raw.length,n);reads.push(file);return bytes(raw)});
  assert.deepEqual(reads,CARNEGIE_MODEL_PARTS.map(p=>p.file));
  scene=await parseCarnegieActual(assembled,plan,ctrl.signal);
  assert.equal(decoded,55);assert.ok(max<=2);assert.deepEqual(scene.position.toArray(),plan.pose.tilePositionM);assert.equal(scene.rotation.y,plan.pose.rotationYThreeRad);
  assert.equal(actualCarnegieTextures(scene).length,55);assert.equal(scene.userData.carnegieActual.triangles,203807);console.log(scene.userData.carnegieActual,{maxImageDecodes:max});
  let geo=0;scene.traverse(o=>{if(o.isMesh)o.geometry.addEventListener("dispose",()=>geo++)});
  const entry=fixture();await prepareCarnegieIdentity(tile,bytes(member),map);assert.ok(carnegieVerified(tile));assert.equal(tagged(entry.mesh).length,3);
  let uploads=0,compiled=0,fences=0;const ctx={key:{},limit:8192,valid:()=>true,ready:()=>true,frame:async()=>{},upload:t=>{assert.ok(t.isTexture);uploads++},compile:async root=>{assert.equal(root.parent,null);assert.ok(tagged(entry.mesh).every(o=>o.visible));compiled++},fence:async()=>{fences++}};
  const candidate=await buildCarnegieCandidate(plan,entry,mats,ctx,new AbortController().signal,async()=>scene);
  scene=undefined;assert.equal(uploads,55);assert.equal(compiled,1);assert.equal(fences,14);
  assert.equal(candidate.children.length,3);const residual=candidate.userData.carnegieResidual;
  assert.equal(residual.footings,22);assert.ok(residual.townhouse.cells>200&&residual.townhouse.triangles>10000);assert.equal(candidate.parent,null);
  const space=new StreetSpace();space.add(tile);let commits=0,rollbacks=0,calls=0,allow=false;
  const owner=new CarnegieLandmark(mats,async()=>plan,async()=>{calls++;return candidate});
  const sync=()=>owner.sync(entry,CARNEGIE_CENTER,ctx,{safe:()=>allow,commit:p=>{commits++;space.setLandmarkPolygonObstructions(tile.id,p.obstruction)},rollback:()=>{rollbacks++;space.clearLandmarkObstructions(tile.id)}});
  sync();sync();await tick();assert.equal(calls,1);sync();assert.ok(tagged(entry.mesh).every(o=>o.visible));assert.equal(candidate.parent,null);
  allow=true;sync();assert.equal(commits,1);assert.ok(owner.active(entry));assert.ok(tagged(entry.mesh).every(o=>!o.visible));assert.equal(candidate.parent,entry.mesh);
  owner.rendererRetired();assert.equal(rollbacks,1);assert.ok(tagged(entry.mesh).every(o=>o.visible));assert.ok(!candidate.parent);assert.equal(closed,55);assert.equal(geo,298);
  owner.dispose();space.drop(tile.id);disposeGroup(entry.mesh);
 }finally{if(scene)disposeCarnegieActual(scene);for(const [k,v] of Object.entries(old)){if(v===undefined)delete globalThis[k];else globalThis[k]=v}}
});

test("exact full original fallback isolation and resident polygon collision without mutating mapped tile",async()=>{
 const snapshot=JSON.stringify(tile),e=fixture(),tags=tagged(e.mesh),others=e.mesh.children.filter(x=>!x.userData.carnegieFallback).map(x=>x.uuid);
 assert.equal(tags.length,3);assert.equal(carnegieFallbackVisible(e.mesh,false),3);assert.ok(tags.every(o=>!o.visible));assert.deepEqual(e.mesh.children.filter(x=>!x.userData.carnegieFallback).map(x=>x.uuid),others);
 assert.equal(carnegieFallbackVisible(e.mesh,true),3);assert.ok(tags.every(o=>o.visible));
 const f={x:277,z:260},n=buildNearFacade(tile,mats,false,f),l=buildFacadeDetail(tile,mats,false,f);
 const na=buildNearFacade(tile,mats,false,f,undefined,undefined,false,undefined,true),la=buildFacadeDetail(tile,mats,false,f,undefined,false,undefined,true);
 const hash=g=>JSON.stringify(g.children.filter(x=>!x.userData.carnegieFallback).map(x=>[x.name,Array.from(x.geometry.attributes.position?.array??[]),x.isInstancedMesh?Array.from(x.instanceMatrix.array):null]));
 assert.equal(hash(n),hash(na));assert.equal(hash(l),hash(la));assert.ok(tagged(la).length+tagged(na).length>0);assert.ok([...tagged(la),...tagged(na)].every(o=>!o.visible));
 const street=new StreetSpace();street.add(tile);const resident=buildResidentCollision(tile),p=plan.obstruction;
 // Test a real previously unblocked, certified added position, using the
 // exact old building collision and partition query (not a guessed box).
 let found;for(let u=220;u<290&&!found;u+=.25)for(let v=200;v<290;v+=.25){const x=15*512+u,z=-7*512+v;if(p.blocked(x,z,.32)&&!residentCollisionHit(resident,x,z)){found={x,z};break}}
 assert.ok(found);assert.equal(street.landmarkBlocked(found.x,found.z),false);street.setLandmarkPolygonObstructions(tile.id,p);
 assert.equal(street.landmarkBlocked(found.x,found.z),true);assert.equal(street.landmarkSweep(found,found,.32),true);
 assert.equal(residentCollisionHit(resident,found.x,found.z),false);street.clearLandmarkObstructions(tile.id);assert.equal(street.landmarkBlocked(found.x,found.z),false);
 assert.equal(JSON.stringify(tile),snapshot);street.drop(tile.id);for(const g of [e.mesh,n,l,na,la])disposeGroup(g);
});

test("unavailable full source texture dimension, canceled late model and renderer change retain exact mapped fallback",async()=>{
 await prepareCarnegieIdentity(tile,bytes(member),map);assert.ok(carnegieVerified(tile));const e=fixture(),ctx={key:{},limit:4096,valid:()=>true,ready:()=>true,frame:async()=>{},upload:()=>assert.fail(),compile:async()=>assert.fail(),fence:async()=>assert.fail()};
 let plans=0,load=0,disposed=0,finish;
 const owner=new CarnegieLandmark(mats,async()=>{plans++;return plan},()=>{load++;return new Promise(r=>finish=r)});
 const hooks={safe:()=>true,commit:()=>assert.fail("Canceled owner committed"),rollback:()=>{}};
 owner.sync(e,CARNEGIE_CENTER,ctx,hooks);await tick();assert.equal(plans,0);
 const supported={...ctx,key:{},limit:8192};owner.sync(e,CARNEGIE_CENTER,supported,hooks);await tick();assert.equal(plans,1);assert.equal(load,1);
 owner.rendererRetired(true);
 const late=new THREE.Group(),actual=new THREE.Group(),g=new THREE.BoxGeometry(),mat=new THREE.MeshStandardMaterial();g.addEventListener('dispose',()=>disposed++);actual.userData.carnegieActual=true;actual.add(new THREE.Mesh(g,mat));late.add(actual);finish(late);await tick();await tick();
 assert.equal(disposed,1);assert.ok(!owner.active(e));assert.ok(tagged(e.mesh).every(o=>o.visible));assert.equal(owner.status().state,"renderer-reset-fallback");owner.sync(e,CARNEGIE_CENTER,{...supported,key:{}},hooks);await tick();assert.equal(load,1);owner.dispose();disposeGroup(e.mesh);
});
