import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import * as THREE from "three";
import {buildTileGeometry,disposeGroup} from "../src/nyc/mesh.ts";
import {facadeOwnerRanges,maskableFacadeOwner,setFacadeOwners,facadeOwners} from "../src/nyc/facade-owner-mask.ts";
import {RegeneratedFacadeOwner} from "../src/nyc/regenerated-facade-owner.ts";
import {RegeneratedFacadeStage} from "../src/nyc/regenerated-facade-stage.ts";
import {cityBuildingProfileFromTile} from "../src/nyc/facade-architecture/city-building-profile.ts";
import {planOriginalFacade} from "../src/nyc/facade-architecture/regenerated-building.ts";
import {buildNearFacade} from "../src/nyc/near-facade.ts";
import {buildFacadeDetail} from "../src/nyc/facade-detail.ts";
import {prepareHistoricalCrown,historicalCrownFor} from "../src/nyc/historical-crown.ts";
import {buildingBounds,tileOrigin,tileIsLand} from "../src/nyc/model.ts";
import {buildResidentCollision,residentCollisionHit} from "../src/nyc/resident-collision.ts";
import {projectEstateSeam,isRawEstateSeamPart,isRepairedEstateSeamPart} from "../src/nyc/estate-seam.ts";
import {MerchantLandmark} from "../src/nyc/merchant-model.ts";
import {merchantPart,merchantFallbackVisible} from "../src/nyc/merchant-identity.ts";

const read=p=>readFileSync(new URL("../public/nyc-data/"+p,import.meta.url));
const manifest=JSON.parse(read("manifest.json"));
function actual(id){const [pack,off,len]=manifest.tiles[id],member=read(pack).subarray(off,off+len);return {tile:JSON.parse(gunzipSync(member)),bytes:Uint8Array.from(member).buffer}}
function materials(){const maps=new Map();return new Proxy({}, {get:(_,k)=>{if(!maps.has(k))maps.set(k,new THREE.MeshStandardMaterial({vertexColors:true,name:k}));return maps.get(k)}})}
const sha=a=>createHash("sha256").update(Buffer.from(a.buffer,a.byteOffset,a.byteLength)).digest("hex");
const carriers=g=>g.children.filter(x=>x.isMesh&&facadeOwnerRanges(x).length);
const midpoint=(e,b)=>{const o=tileOrigin(e.projected.id),r=buildingBounds(b[5]);return {x:o.x+(r.x1+r.x2)/2,z:o.z+(r.z1+r.z2)/2}};
function resident(tile,parts,m=materials(),full=false){
 const projected=full?tile:{...tile,b:parts,land:[],coast:[],roads:[],walk:[],path:[],parks:[],centers:[],bridges:[],trees:[]};
 const mesh=buildTileGeometry(projected,m,false,tile),parent=new THREE.Group();parent.add(mesh);
 return {tile,projected,mesh,parent,m};
}
function pump(owner,e,max=2500){let n=0;while(!owner.hasPrepared(e)&&owner.status().regeneratedPending&&n++<max)owner.pump();assert.ok(owner.hasPrepared(e),"complete staged owner expected");return n}
function oldBuffers(g){return g.children.filter(x=>x.isMesh).map(x=>[x.name,sha(x.geometry.attributes.position.array),sha(x.geometry.attributes.uv?.array??new Float32Array())])}
function assertVisibleIndex(mesh,excluded){
 const a=mesh.geometry.index,all=mesh.geometry.attributes.position.count,ranges=facadeOwnerRanges(mesh).filter(r=>excluded.has(r.owner));let expected=all-ranges.reduce((n,r)=>n+r.count,0);
 assert.equal(a?.count??all,expected);
 if(a){
   assert.equal(mesh.geometry.drawRange.count,expected);
   const clone=mesh.geometry.clone();assert.equal(clone.index.count,expected);assert.equal(clone.drawRange.count,expected);clone.dispose();
   const out=a.array.subarray(0,a.count);assert.ok(out.every(v=>!ranges.some(r=>v>=r.start&&v<r.start+r.count)));
   assert.equal(mesh.visible,expected>0);
 }
}
test("exact full-tile mapped fallback buffers unchanged; true compact owner indices/clone and restoration preserve neighbors and roads",()=>{
 const {tile}=actual("9,5"),m=materials(),e=resident(tile,tile.b,m,true),target=tile.b[89],other=tile.b[111];
 assert.ok(maskableFacadeOwner(e.mesh,target)&&maskableFacadeOwner(e.mesh,other));const before=oldBuffers(e.mesh);
 assert.ok(carriers(e.mesh).every(o=>!o.geometry.index));
 const oldCollision=buildResidentCollision(tile),q=midpoint(e,target);assert.ok(residentCollisionHit(oldCollision,q.x,q.z));
 const raw=JSON.stringify(tile);setFacadeOwners(e.mesh,new Set([target]));
 for(const o of carriers(e.mesh))assertVisibleIndex(o,new Set([target]));
 assert.deepEqual(oldBuffers(e.mesh),before);assert.equal(JSON.stringify(tile),raw);
 assert.ok(residentCollisionHit(oldCollision,q.x,q.z));assert.ok(e.mesh.getObjectByName("Recorded streets").visible);
 setFacadeOwners(e.mesh,new Set([target,other]));for(const o of carriers(e.mesh))assertVisibleIndex(o,new Set([target,other]));
 setFacadeOwners(e.mesh,new Set());for(const o of carriers(e.mesh))assertVisibleIndex(o,new Set());assert.deepEqual(oldBuffers(e.mesh),before);
 // Exact owner object, not a cloned tuple or another BIN.
 assert.throws(()=>setFacadeOwners(e.mesh,new Set([structuredClone(target)])));assert.equal(facadeOwners(e.mesh).size,0);
 disposeGroup(e.mesh);
});
test("whole source-backed Merchant replaces a generated loading/failure fallback atomically; only exact prospective owner leaves legacy near/light",async()=>{
 const {tile}=actual("9,5"),m=materials(),target=tile.b[108],neighbor=tile.b[89],e=resident(tile,tile.b,m,true);
 const actualGroup=new THREE.Group();actualGroup.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial()));
 const landmark=new MerchantLandmark(async()=>actualGroup,()=>true);
 const own=new RegeneratedFacadeOwner(m,{excludeWhole:(entry,b)=>b!==target||landmark.active(entry)&&merchantPart(entry.projected,b)});
 const p0=midpoint(e,target);
 own.reconcile([e],p0,false);pump(own,e);assert.ok(own.commitPrepared(e));assert.ok(own.active(e).has(target));assert.ok(maskableFacadeOwner(e.mesh,target));
 landmark.sync(e,p0,()=>true,()=>assert.fail(),()=>{});await new Promise(r=>setImmediate(r));
 landmark.sync(e,p0,()=>true,()=>{own.withdraw(e,target);merchantFallbackVisible(e.mesh,false)},()=>{});
 assert.ok(landmark.active(e));assert.ok(!own.active(e).has(target));assert.ok(e.mesh.children.filter(x=>x.userData.merchantFallback).every(x=>!x.visible));assert.ok(actualGroup.parent===e.mesh);
 // Another unrelated owner mask/restore must not resurrect the hidden whole asset tags.
 setFacadeOwners(e.mesh,new Set([neighbor]));setFacadeOwners(e.mesh,new Set());assert.ok(e.mesh.children.filter(x=>x.userData.merchantFallback).every(x=>!x.visible));
 own.reconcile([e],p0,false);assert.equal(own.status().regeneratedPending,null);own.dispose();landmark.evict(e,()=>{});disposeGroup(e.mesh);
 const p={...tile,b:[neighbor]},focus={x:neighbor[5][0][0]/10,z:neighbor[5][0][1]/10+4};
 const orig=buildNearFacade(p,m,false,focus),next=buildNearFacade(p,m,false,focus,undefined,undefined,false,new Set([neighbor]));
 const light=buildFacadeDetail(p,m,false,focus),masked=buildFacadeDetail(p,m,false,focus,undefined,false,new Set([neighbor]));
 assert.ok(orig.children.length&&light.children.length);assert.equal(next.children.length,0);assert.equal(masked.children.length,0);
 for(const g of [orig,next,light,masked])disposeGroup(g);
});
test("late/failed preparation stays fully old; exact complete owner then atomic swap preserves foundation and releases on eviction",()=>{
 const {tile}=actual("9,5"),b=tile.b[111],e=resident(tile,[b]);
 const owner=new RegeneratedFacadeOwner(e.m),p=midpoint(e,b);owner.reconcile([e],p,false);
 owner.pump();assert.ok(!owner.active(e).size);assert.ok(carriers(e.mesh).every(x=>x.geometry.index===null));
 const pages=pump(owner,e);assert.ok(pages>=1);assert.ok(!owner.active(e).size&&owner.prospective(e).has(b));
 // No scene attachment or coarse mutation even after all generated buffers exist.
 assert.ok(carriers(e.mesh).every(x=>x.geometry.index===null));
 assert.ok(owner.commitPrepared(e));assert.ok(owner.active(e).has(b));const generated=e.mesh.children.find(o=>o.userData.regeneratedFacade?.bin===b[3]);assert.ok(generated);
 assert.ok(generated.getObjectByName("Mapped below-grade facade foundation"));assert.ok(generated.children.some(o=>o.isInstancedMesh));
 const glass=generated.children.filter(o=>o.isInstancedMesh&&o.geometry.hasAttribute("roomLayout"));
 assert.ok(glass.length>0);
 for(const pane of glass){const a=pane.geometry.getAttribute("roomLayout");assert.ok(a.isInstancedBufferAttribute);assert.equal(a.count,pane.count);assert.equal(pane.geometry.getAttribute("color").count,pane.geometry.getAttribute("position").count);assert.ok(Array.from(a.array).every(Number.isFinite))}
 for(const o of carriers(e.mesh)){assertVisibleIndex(o,new Set([b]));assert.equal(o.geometry.index.count,0);assert.equal(o.visible,false)}
 const plan=planOriginalFacade(b,cityBuildingProfileFromTile(b));assert.equal(owner.status().regeneratedCells,plan.cost.instances);assert.equal(owner.status().regeneratedTriangles,plan.cost.triangles);
 let releases=0,num=0;generated.traverse(o=>{if(o.isMesh){num++;o.geometry.addEventListener("dispose",()=>releases++)}});
 owner.evict(e);assert.equal(releases,num);assert.equal(owner.status().regeneratedOwners,0);for(const o of carriers(e.mesh))assertVisibleIndex(o,new Set());
 // Stale ready group cannot publish into a retired/unattached tile.
 owner.reconcile([e],p,false);pump(owner,e);e.mesh.removeFromParent();assert.equal(owner.commitPrepared(e),false);assert.equal(owner.active(e).size,0);
 e.parent.add(e.mesh);owner.reconcile([e],p,false);owner.evict(e);assert.equal(owner.status().regeneratedPending,null);owner.dispose();disposeGroup(e.mesh);
 // A failed role setup is never retried on every tick and does not mask anything.
 const fm=materials(),f=resident(tile,[b],fm),bad=new Proxy(fm,{get:(target,k)=>String(k).startsWith("close")?(()=>{throw Error("fixture absent material")})():target[k]});
 const failed=new RegeneratedFacadeOwner(bad);failed.reconcile([f],midpoint(f,b),false);
 for(let i=0;i<100&&failed.status().regeneratedPending;i++)failed.pump();
 assert.equal(failed.status().regeneratedPending,null);failed.reconcile([f],midpoint(f,b),false);assert.equal(failed.status().regeneratedPending,null);
 assert.ok(carriers(f.mesh).every(o=>o.geometry.index===null));failed.dispose();disposeGroup(f.mesh);
});
test("partial actual Flatiron and Jefferson source upper bodies remain unchanged; regenerate only to actual absolute wallTop",async()=>{
 for(const [id,bin] of [["10,2",1016278],["8,4",1082668]]){
  const {tile,bytes}=actual(id);await prepareHistoricalCrown(tile,bytes,manifest);
  const b=tile.b.find(x=>x[3]===bin),crown=historicalCrownFor(tile,b);assert.ok(crown);
  const e=resident(tile,[b]),o=new RegeneratedFacadeOwner(e.m,{wallTop:()=>b[1]/10+1}),sourceMeshes=e.mesh.children.filter(x=>x.name.startsWith("Historical source landmark"));
  assert.ok(sourceMeshes.length>=2);const hashes=sourceMeshes.map(x=>sha(x.geometry.attributes.position.array));
  o.reconcile([e],midpoint(e,b),false);pump(o,e);assert.ok(o.commitPrepared(e));
  const g=e.mesh.children.find(x=>x.userData.regeneratedFacade?.bin===bin);assert.equal(g.userData.regeneratedFacade.wallTop,crown.wallTop);
  for(const mesh of g.children.filter(x=>x.isInstancedMesh)){assert.ok(mesh.boundingBox.max.y<=crown.wallTop+.001);assert.ok(mesh.boundingBox.min.y>=b[1]/10-.001)}
  assert.deepEqual(sourceMeshes.map(x=>sha(x.geometry.attributes.position.array)),hashes);assert.ok(sourceMeshes.every(x=>x.visible&&!x.geometry.index));
  o.dispose();disposeGroup(e.mesh);
 }
});
test("largest actual Manhattan source owner stages all 41,202 bays and 3,122,726 tris despite soft cap, evicts lower-priority full owner",()=>{
 const {tile}=actual("8,0"),building=tile.b[48],small=tile.b[55],e=resident(tile,[small,building]);
 assert.equal(building[3],1088961);const plan=planOriginalFacade(building,cityBuildingProfileFromTile(building));assert.equal(plan.cost.instances,41202);assert.equal(plan.cost.triangles,3122726);
 const o=new RegeneratedFacadeOwner(e.m),origin=tileOrigin(tile.id),a={x:origin.x+156.8,z:origin.z+81.9},nearGiant={x:origin.x+162.5598245698908,z:origin.z+156.67647147446564};
 const residentCollision=buildResidentCollision(tile);
 for(const p of [a,nearGiant]){assert.ok(tileIsLand(tile,p.x-origin.x,p.z-origin.z));assert.ok(!residentCollisionHit(residentCollision,p.x,p.z))}
 o.reconcile([e],a,false);pump(o,e);assert.ok(o.commitPrepared(e));assert.ok(o.active(e).has(small));
 // Move closer to giant while neighboring small remains within retention:
 // nearest owner > soft desktop aggregate triangle capacity, so admit alone.
 o.reconcile([e],nearGiant,false);assert.ok(!o.active(e).has(small));assert.ok(o.status().regeneratedPending);
 assert.equal(o.status().regeneratedPending.total,41202);o.pump();assert.ok(!o.active(e).has(building));assert.ok(!facadeOwners(e.mesh).has(building));
 const frames=pump(o,e,4500);assert.ok(frames>1);assert.ok(!o.active(e).has(building));assert.ok(o.commitPrepared(e));
 const status=o.status();console.log("actual giant full stage frames / stats",frames,status);
 assert.equal(status.regeneratedOwners,1);assert.equal(status.regeneratedCells,41202);assert.equal(status.regeneratedTriangles,3122726);assert.ok(status.regeneratedDraws>0&&status.regeneratedBytes>0);
 assert.ok(o.active(e).has(building));o.dispose();disposeGroup(e.mesh);
});

test("exact repaired House gate projection is eligible with geometry-only profile; known malformed raw ring never regenerates",()=>{
 const {tile}=actual("7,4"),projected=projectEstateSeam(tile),fixed=projected.b.find(b=>isRepairedEstateSeamPart(tile,b)),raw=tile.b.find(b=>isRawEstateSeamPart(tile,b));
 assert.ok(fixed&&raw&&fixed!==raw);
 const e=resident(tile,[fixed]),o=new RegeneratedFacadeOwner(e.m);
 assert.equal(cityBuildingProfileFromTile(fixed).evidence,"geometry-only");o.reconcile([e],midpoint(e,fixed),false);pump(o,e);assert.ok(o.commitPrepared(e));assert.ok(o.active(e).has(fixed));
 const plan=planOriginalFacade(fixed,cityBuildingProfileFromTile(fixed));assert.equal(o.status().regeneratedCells,plan.cost.instances);assert.equal(o.status().regeneratedTriangles,plan.cost.triangles);o.dispose();disposeGroup(e.mesh);
 const bad=resident(tile,[raw]),never=new RegeneratedFacadeOwner(bad.m);never.reconcile([bad],midpoint(bad,raw),false);assert.equal(never.status().regeneratedPending,null);never.dispose();disposeGroup(bad.mesh);
});

test("retirement listener fault still releases every other generated owner resource and increments revision after restoring original",()=>{
 const {tile}=actual("9,5"),b=tile.b[111],e=resident(tile,[b]),o=new RegeneratedFacadeOwner(e.m);
 o.reconcile([e],midpoint(e,b),false);pump(o,e);assert.ok(o.commitPrepared(e));
 const g=e.mesh.children.find(x=>x.userData.regeneratedFacade?.bin===b[3]);let n=0,attempts=0,first;
 g.traverse(x=>{if(x.isMesh){n++;x.geometry.addEventListener("dispose",()=>attempts++);first??=x}});
 first.geometry.addEventListener("dispose",()=>{throw new Error("fixture driver dispose fault")});
 const rev=o.revision(e);o.evict(e);assert.equal(attempts,n);assert.ok(n>1);assert.ok(o.revision(e)>rev);
 assert.equal(o.active(e).size,0);assert.equal(facadeOwners(e.mesh).size,0);assert.equal(g.parent,null);assert.equal(o.status().regeneratedRetirementFaults,1);
 assert.ok(o.diagnosticError() instanceof AggregateError);assert.match(String(o.diagnosticError().errors[0]),/fixture driver dispose fault/);
 for(const mesh of carriers(e.mesh))assertVisibleIndex(mesh,new Set());o.dispose();disposeGroup(e.mesh);
});

test("pending nearest rank uses current true boundary distance; cancel both ways before giant publication without jitter churn",()=>{
 const {tile}=actual("8,0"),large=tile.b[48],small=tile.b[55],e=resident(tile,[small,large]),o=new RegeneratedFacadeOwner(e.m);
 const origin=tileOrigin(tile.id),smallPoint={x:origin.x+156.8,z:origin.z+81.9},largePoint={x:origin.x+162.5598245698908,z:origin.z+156.67647147446564};
 const smallPlan=planOriginalFacade(small,cityBuildingProfileFromTile(small));
 o.reconcile([e],smallPoint,false);assert.equal(o.status().regeneratedPending.total,smallPlan.cost.instances);
 o.pump();const before=o.status().regeneratedPending?.cells;assert.ok(before>0);
 o.reconcile([e],{x:smallPoint.x+.01,z:smallPoint.z+.01},false);assert.equal(o.status().regeneratedPending.cells,before);
 o.reconcile([e],largePoint,false);assert.equal(o.status().regeneratedPending.total,41202);assert.equal(o.status().regeneratedPending.cells,0);
 o.pump();assert.ok(o.status().regeneratedPending.cells>0);
 o.reconcile([e],smallPoint,false);assert.equal(o.status().regeneratedPending.total,smallPlan.cost.instances);
 assert.equal(o.status().regeneratedPending.cells,0);assert.equal(o.active(e).size,0);assert.ok(carriers(e.mesh).every(x=>x.geometry.index===null));
 o.dispose();disposeGroup(e.mesh);
});
