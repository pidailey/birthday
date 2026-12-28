import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import * as THREE from "three";
import {MERCHANT_TILE,MERCHANT_PART,MERCHANT_MEMBER_SHA,MERCHANT_BYTES,MERCHANT_SHA,MERCHANT_ASSET,MERCHANT_OBSTRUCTIONS,merchantPart,hasMerchantPart,prepareMerchantIdentity,merchantVerified,merchantPoint,tagMerchantFallback,merchantFallbackVisible} from "../src/nyc/merchant-identity.ts";
import {MerchantLandmark,validateMerchantGlb} from "../src/nyc/merchant-model.ts";
import {buildTileGeometry} from "../src/nyc/mesh.ts";
import {buildNearFacade} from "../src/nyc/near-facade.ts";
import {buildFacadeDetail} from "../src/nyc/facade-detail.ts";
import {StreetSpace} from "../src/nyc/clearance.ts";
import {buildResidentCollision,residentCollisionHit} from "../src/nyc/resident-collision.ts";
import {validateTileDetail,validateTemplates,validateIndex} from "../src/nyc/detail-sidecars.ts";
const url=p=>new URL(p,import.meta.url),read=p=>readFileSync(url(p)),sha=b=>createHash("sha256").update(b).digest("hex"),buf=b=>Uint8Array.from(b).buffer;
const m=JSON.parse(read("../public/nyc-data/manifest.json")),[pack,off,len]=m.tiles[MERCHANT_TILE],member=read("../public/nyc-data/"+pack).subarray(off,off+len);
const tile=JSON.parse(gunzipSync(member)),target=tile.b[MERCHANT_PART],f={x:480,z:438};
const droot="../offline/nyc-building-detail/",idx=validateIndex(JSON.parse(read(droot+"coverage-manifest.json")),m),r=idx.tiles[MERCHANT_TILE];
const detail=await validateTileDetail(JSON.parse(gunzipSync(read(droot+r.pack).subarray(r.offset,r.offset+r.length))),tile,validateTemplates(JSON.parse(read(droot+"facade-templates.json"))));
const materials=new Map(),mats=new Proxy({}, {get:(_,k)=>{if(!materials.has(k)){let mat=new THREE.MeshStandardMaterial({vertexColors:true});mat.name=k;materials.set(k,mat)}return materials.get(k)}});
const tagged=g=>g.children.filter(o=>o.userData.merchantFallback===true);
const hashGeometry=g=>sha(JSON.stringify(g.children.filter(x=>!x.userData.merchantFallback&&x.isMesh).map(o=>[o.name,Array.from(o.geometry.attributes.position?.array??[]),o.isInstancedMesh?Array.from(o.instanceMatrix.array):null])));
test("exact city member, unique tuple and bounded local GLB verify; mutation fails closed",async()=>{
 assert.equal(sha(member),MERCHANT_MEMBER_SHA);assert.ok(merchantPart(tile,target));assert.ok(hasMerchantPart(tile));
 assert.ok(await prepareMerchantIdentity(tile,buf(member)));assert.ok(merchantVerified(tile));
 const changed=structuredClone(tile);changed.b[MERCHANT_PART][0]++;assert.ok(!hasMerchantPart(changed));assert.ok(!await prepareMerchantIdentity(changed,buf(member)));
 const dup=structuredClone(tile);dup.b.push(target);assert.ok(!hasMerchantPart(dup));
 const wrong=structuredClone(tile),bytes=Uint8Array.from(member);bytes[0]^=1;assert.ok(!await prepareMerchantIdentity(wrong,bytes.buffer));assert.ok(!merchantVerified(wrong));
 const glb=read("../public/"+MERCHANT_ASSET);assert.equal(glb.length,MERCHANT_BYTES);assert.equal(sha(glb),MERCHANT_SHA);validateMerchantGlb(buf(glb));
 assert.throws(()=>validateMerchantGlb(buf(glb.subarray(20))));
});
test("coarse fallback isolates all and only the exact property's emitted walls, cornice and cap",()=>{
 const coarse=buildTileGeometry(tile,mats,false,tile);const tags=tagged(coarse);assert.equal(tags.length,3);
 const before=hashGeometry(coarse);assert.ok(tags.every(o=>o.visible));assert.equal(merchantFallbackVisible(coarse,false),3);
 for(const o of tags){assert.equal(o.visible,false);o.geometry.computeBoundingBox();const b=o.geometry.boundingBox;assert.ok(b.min.x>477.7&&b.max.x<494&&b.min.z>416&&b.max.z<435.2)}
 assert.equal(hashGeometry(coarse),before);assert.equal(merchantFallbackVisible(coarse,true),3);assert.ok(tags.every(o=>o.visible));
 assert.ok(coarse.getObjectByName("Recorded streets").visible);assert.ok(coarse.getObjectByName("Illustrative sidewalk strips").visible);
 const unrelated={...tile,b:tile.b.map((b,i)=>i===MERCHANT_PART?[...b.slice(0,4),1,b[5]]:b)};
 assert.equal(tagged(buildTileGeometry(unrelated,mats,false,unrelated)).length,0);
});
test("both close facade tiers retain non-landmark geometry and budget on activation",()=>{
 const n=buildNearFacade(tile,mats,false,f,detail),a=buildNearFacade(tile,mats,false,f,detail,undefined,true);
 assert.ok(tagged(n).length>0);assert.equal(tagged(a).length,tagged(n).length);
 assert.ok(tagged(n).every(o=>o.visible)&&tagged(a).every(o=>!o.visible));
 assert.equal(hashGeometry(n),hashGeometry(a));assert.equal(a.userData.triangles,n.userData.triangles);
 const l=buildFacadeDetail(tile,mats,false,f),la=buildFacadeDetail(tile,mats,false,f,undefined,true);
 assert.ok(tagged(l).length);assert.ok(tagged(la).every(o=>!o.visible));assert.equal(hashGeometry(l),hashGeometry(la));
});
test("physical stoop+fence obstruct only after visible commit; exact original collision and 1.2m path bypass stay usable",()=>{
 const s=new StreetSpace();s.add(tile);const res=buildResidentCollision(tile);
 const inside=merchantPoint(6.13,2.19),fence=merchantPoint(2.1,1.47),bypassA=merchantPoint(5.04,3.05),bypassB=merchantPoint(7.32,3.05),start=merchantPoint(2.1,.80),end=merchantPoint(2.1,2.0);
 assert.ok(!residentCollisionHit(res,inside.x,inside.z));assert.ok(!s.landmarkBlocked(inside.x,inside.z));assert.ok(s.segmentFree(start,end,.32));
 const rev=s.revision(tile.id);s.setLandmarkObstructions(tile.id,MERCHANT_OBSTRUCTIONS);assert.ok(s.revision(tile.id)>rev);
 assert.ok(s.landmarkBlocked(inside.x,inside.z)&&s.landmarkBlocked(fence.x,fence.z));assert.ok(s.landmarkSweep(start,end,.32));assert.ok(!s.segmentFree(start,end,.32));
 assert.ok(s.segmentFree(bypassA,bypassB,.32));assert.ok(!s.landmarkSweep(bypassA,bypassB));assert.ok(!residentCollisionHit(res,inside.x,inside.z));
 s.clearLandmarkObstructions(tile.id);assert.ok(s.segmentFree(start,end,.32));assert.ok(!s.landmarkBlocked(inside.x,inside.z));
 assert.throws(()=>s.setLandmarkObstructions("unloaded",MERCHANT_OBSTRUCTIONS));s.drop(tile.id);
});
const tick=()=>new Promise(r=>setImmediate(r));
function fixture(){let group=new THREE.Group(),mesh=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial()),fallback=new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial());
 tagMerchantFallback(fallback);let base=new THREE.Group(),parent=new THREE.Group();parent.add(base);base.add(fallback);group.add(mesh);
 return {entry:{tile,projected:tile,mesh:base},group,mesh,fallback}}
test("visible fallback -> real model -> eviction is atomic, with canceled/late decode disposal and no duplicate failed requests",async()=>{
 const {entry,group,mesh,fallback}=fixture();let free=false,commits=0,rolls=0,releases=0,loads=0;
 mesh.geometry.addEventListener("dispose",()=>releases++);
 let finish;const l=new MerchantLandmark(()=>{loads++;return new Promise(r=>finish=r)},()=>true),player=merchantPoint(3,10);
 const sync=()=>l.sync(entry,player,()=>free,()=>commits++,()=>rolls++);
 sync();sync();assert.equal(loads,1);assert.ok(fallback.visible);assert.equal(commits,0);
 finish(group);await tick();sync();assert.ok(fallback.visible);assert.ok(!group.parent);free=true;sync();assert.equal(commits,1);assert.ok(l.active(entry));assert.ok(!fallback.visible);assert.equal(group.parent,entry.mesh);
 l.evict(entry,()=>rolls++);assert.equal(rolls,1);assert.equal(releases,1);assert.ok(!l.active(entry));assert.ok(fallback.visible);assert.ok(!group.parent);
 const late=fixture();let done;let lateDisposals=0;late.mesh.geometry.addEventListener("dispose",()=>lateDisposals++);
 const ll=new MerchantLandmark(()=>new Promise(r=>done=r),()=>true);ll.sync(late.entry,player,()=>true,()=>assert.fail("unexpected commit"),()=>{});ll.evict(late.entry,()=>{});done(late.group);await tick();assert.equal(lateDisposals,1);assert.ok(late.fallback.visible);
 const failed=new MerchantLandmark(async()=>{loads++;throw Error("invalid")},()=>true);failed.sync(entry,player,()=>true,()=>assert.fail(),()=>{});await tick();failed.sync(entry,player,()=>true,()=>assert.fail(),()=>{});assert.equal(loads,2);assert.equal(failed.status().state,"failed");
});

test("actual Three GLTFLoader parses shipped GLB into 11 owned meshes with exact pose, embedded image dimensions and resource disposal (Node image metadata fixture, no browser rendering)",async()=>{
 const {GLTFLoader}=await import("three/addons/loaders/GLTFLoader.js");
 const {validateMerchantScene,disposeMerchantModel}=await import("../src/nyc/merchant-model.ts");
 const old={self:globalThis.self,createImageBitmap:globalThis.createImageBitmap,ImageBitmap:globalThis.ImageBitmap};
 let closed=0,decoded=0;
 class FixtureBitmap{constructor(width,height){this.width=width;this.height=height}close(){closed++}}
 function dimensions(bytes){
   const b=Buffer.from(bytes);
   if(b.subarray(0,8).toString("hex")==="89504e470d0a1a0a")return [b.readUInt32BE(16),b.readUInt32BE(20)];
   assert.equal(b.readUInt16BE(0),0xffd8);
   for(let p=2;p<b.length-8;){
    assert.equal(b[p],255);const mark=b[p+1];if([0xc0,0xc1,0xc2,0xc3].includes(mark))return [b.readUInt16BE(p+7),b.readUInt16BE(p+5)];
    p+=2+b.readUInt16BE(p+2);
   }
   throw Error("Unknown embedded texture header.");
 }
 globalThis.self=globalThis;globalThis.ImageBitmap=FixtureBitmap;
 // Only the ImageBitmap pixel decoder is replaced: Three parses all actual
 // glTF nodes, material bindings, index/position/normal/UV buffers and textures.
 globalThis.createImageBitmap=async blob=>{const [w,h]=dimensions(await blob.arrayBuffer());decoded++;assert.equal(w,512);assert.equal(h,512);return new FixtureBitmap(w,h)};
 let scene;
 try{
   const manager=new THREE.LoadingManager(),urls=[];manager.setURLModifier(url=>{urls.push(url);assert.ok(url.startsWith("blob:"));return url});
   const gltf=await new GLTFLoader(manager).parseAsync(buf(read("../public/"+MERCHANT_ASSET)),"");scene=gltf.scene;validateMerchantScene(scene);
   assert.equal(decoded,3);assert.equal(urls.length,3);assert.deepEqual(scene.position.toArray(),[478,13.1,430.8]);
   let meshes=0,triangles=0,disposed=0;scene.traverse(o=>{if(o.isMesh){meshes++;triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3;o.geometry.addEventListener("dispose",()=>disposed++)}});
   assert.equal(meshes,11);assert.equal(triangles,33664);const tileBase=new THREE.Group();tileBase.position.set(4608,0,2560);tileBase.add(scene);
   const wp=scene.localToWorld(new THREE.Vector3(0,0,0));assert.deepEqual(wp.toArray(),[5086,13.1,2990.8]);
   const q=scene.localToWorld(new THREE.Vector3(6.13,0,2.19)),expected=merchantPoint(6.13,2.19);assert.ok(Math.hypot(q.x-expected.x,q.z-expected.z)<1e-6);
   disposeMerchantModel(scene);scene=undefined;assert.equal(closed,3);assert.equal(disposed,11);assert.equal(tileBase.children.length,0);
 }finally{if(scene)disposeMerchantModel(scene);for(const [k,v] of Object.entries(old)){if(v===undefined)delete globalThis[k];else globalThis[k]=v}}
});
