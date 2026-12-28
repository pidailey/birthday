import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import * as THREE from "three";
import {buildTileGeometry,disposeGroup} from "../src/nyc/mesh.ts";
import {buildNearFacade,nearFacadeBudget} from "../src/nyc/near-facade.ts";
import {buildResidentCollision,residentCollisionHit} from "../src/nyc/resident-collision.ts";
import {tileOrigin,buildingBounds} from "../src/nyc/model.ts";
import {prepareHistoricalCrown,historicalCrownFor} from "../src/nyc/historical-crown.ts";
import {MerchantLandmark} from "../src/nyc/merchant-model.ts";
import {MERCHANT_POSE,prepareMerchantIdentity} from "../src/nyc/merchant-identity.ts";
import {prepareCarnegieResidualPlan} from "../src/nyc/landmarks/carnegie-residual.ts";
import {cityBuildingProfile} from "../src/nyc/facade-architecture/city-building-profile.ts";
import {planOriginalFacade} from "../src/nyc/facade-architecture/regenerated-building.ts";
import {RegeneratedFacadeStage,retireRegeneratedGroup} from "../src/nyc/regenerated-facade-stage.ts";

const bytes=b=>Uint8Array.from(b).buffer;
const asset=path=>readFileSync(new URL("../public/"+path,import.meta.url));
const manifest=JSON.parse(asset("nyc-data/manifest.json"));
function actual(id){
  const [pack,off,len]=manifest.tiles[id],member=asset("nyc-data/"+pack).subarray(off,off+len);
  return {tile:JSON.parse(gunzipSync(member)),bytes:bytes(member)};
}
function materials(){
  const map=new Map();
  return new Proxy({}, {get:(_,k)=>{if(!map.has(k))map.set(k,new THREE.MeshStandardMaterial({vertexColors:true,name:k}));return map.get(k)}});
}

test("canonical near façades use the existing bounded street geometry, even at a giant formerly eligible for 3.1 million triangles",()=>{
  const {tile}=actual("8,0"),b=tile.b[48],only={...tile,b:[b]},focus={x:162.5598245698908,z:156.67647147446564};
  assert.equal(b[3],1088961);
  const before=JSON.stringify(b),space=buildResidentCollision(tile),origin=tileOrigin(tile.id);
  assert.equal(residentCollisionHit(space,focus.x+origin.x,focus.z+origin.z),false,"known accessible street position");
  for(const mobile of [true,false]){
    const out=buildNearFacade(only,materials(),mobile,focus);
    assert.ok(out.userData.triangles>0 && out.userData.triangles<=nearFacadeBudget(mobile).triangles);
    assert.ok(out.children.every(mesh=>!mesh.isInstancedMesh && !mesh.userData.regeneratedFacade));
    assert.equal(JSON.stringify(b),before);
    disposeGroup(out);
  }
});

test("an admitted individual landmark still atomically takes only its tagged parcel and restores the mapped fallback",async()=>{
  const {tile,bytes:member}=actual("9,5");
  await prepareMerchantIdentity(tile,member);
  const m=materials(),base=buildTileGeometry(tile,m,false,tile),parent=new THREE.Group();parent.add(base);
  const entry={tile,projected:tile,mesh:base},p={x:MERCHANT_POSE.worldX,z:MERCHANT_POSE.worldZ};
  const source=new THREE.Group();source.add(new THREE.Mesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial()));
  const owner=new MerchantLandmark(async()=>source);
  const fallback=base.children.filter(mesh=>mesh.userData.merchantFallback),street=base.getObjectByName("Recorded streets");
  assert.ok(fallback.length>0 && street.visible);
  const unaffected=base.children.filter(mesh=>mesh.isMesh&&!mesh.userData.merchantFallback);
  const buffers=unaffected.map(mesh=>[mesh.visible,mesh.geometry.index,mesh.geometry.attributes.position]);
  const space=buildResidentCollision(tile),bounds=buildingBounds(tile.b[108][5]),origin=tileOrigin(tile.id);
  const inside=()=>residentCollisionHit(space,origin.x+(bounds.x1+bounds.x2)/2,origin.z+(bounds.z1+bounds.z2)/2);
  let commits=0,rollbacks=0;
  const update=(safe)=>owner.sync(entry,p,()=>safe,()=>commits++,()=>rollbacks++);
  assert.ok(inside());update(true);await new Promise(resolve=>setImmediate(resolve));update(false);
  assert.ok(fallback.every(mesh=>mesh.visible));assert.equal(source.parent,null);
  update(true);assert.ok(owner.active(entry));assert.equal(commits,1);assert.equal(source.parent,base);
  assert.ok(fallback.every(mesh=>!mesh.visible));assert.ok(inside());
  owner.evict(entry,()=>rollbacks++);assert.equal(rollbacks,1);assert.ok(fallback.every(mesh=>mesh.visible));
  unaffected.forEach((mesh,i)=>{assert.equal(mesh.visible,buffers[i][0]);assert.equal(mesh.geometry.index,buffers[i][1]);assert.equal(mesh.geometry.attributes.position,buffers[i][2])});
  assert.ok(street.visible&&inside());disposeGroup(base);
});

test("historical upper-source Flatiron and Jefferson geometry remains present above canonical street façades",async()=>{
  for(const [id,bin] of [["10,2",1016278],["8,4",1082668]]){
    const {tile,bytes:member}=actual(id);await prepareHistoricalCrown(tile,member,manifest);
    const b=tile.b.find(part=>part[3]===bin),crown=historicalCrownFor(tile,b);assert.ok(crown&&!crown.wholeSource);
    const only={...tile,b:[b]},m=materials(),base=buildTileGeometry(only,m,false,tile);
    const source=base.children.filter(mesh=>mesh.name.startsWith("Historical source landmark"));
    assert.ok(source.length>=2);const arrays=source.map(mesh=>mesh.geometry.attributes.position.array.slice());
    const f={x:b[5][0][0]/10,z:b[5][0][1]/10};
    for(const mobile of [true,false]){
      const detail=buildNearFacade(only,m,mobile,f);base.add(detail);
      source.forEach((mesh,i)=>{assert.ok(mesh.visible);assert.deepEqual(mesh.geometry.attributes.position.array,arrays[i])});
      detail.removeFromParent();disposeGroup(detail);
    }
    disposeGroup(base);
  }
});

async function townhouseStage(m=materials()){
  const {tile,bytes:member}=actual("15,-7");
  const residual=await prepareCarnegieResidualPlan(tile,manifest,member,
    bytes(asset("nyc-landmarks/carnegie-admission-69918534c491d7ad.json")),
    bytes(asset("nyc-landmarks/carnegie-residual-8bdc8dd4f3babd0b.json")));
  assert.ok(residual);
  const building=residual.townhouse.building,profile=cityBuildingProfile(building),plan=planOriginalFacade(building,profile);
  assert.ok(plan && plan.edges.length===16);
  return {stage:new RegeneratedFacadeStage(building,profile,plan,m),plan};
}
function finish(stage){
  for(let i=0;!stage.ready&&i<1000;i++)stage.step(1024,32,Infinity);
  assert.ok(stage.ready);return stage.take();
}
test("Carnegie's admitted adjoining townhouse retains detached, fully paged geometry and valid per-instance glazing",async()=>{
  const {stage,plan}=await townhouseStage();
  stage.step(1,1,Infinity);assert.ok(!stage.ready);assert.throws(()=>stage.take(),/not complete/);
  const {group,cost}=finish(stage);
  assert.equal(group.parent,null);assert.equal(cost.cells,plan.cost.instances);assert.equal(cost.triangles,plan.cost.triangles);
  assert.ok(group.getObjectByName("Mapped below-grade facade foundation"));
  const glazing=group.children.filter(mesh=>mesh.isInstancedMesh&&mesh.geometry.hasAttribute("roomLayout"));
  assert.ok(glazing.length);
  for(const mesh of glazing){
    const a=mesh.geometry.getAttribute("roomLayout");
    assert.ok(a.isInstancedBufferAttribute);assert.equal(a.count,mesh.count);
    assert.equal(mesh.geometry.attributes.color.count,mesh.geometry.attributes.position.count);
    assert.ok(a.array.every(Number.isFinite));
  }
  let releases=0,total=0;group.traverse(o=>{if(o.isMesh){total++;o.geometry.addEventListener("dispose",()=>releases++)}});
  retireRegeneratedGroup(group);assert.equal(releases,total);assert.equal(group.children.length,0);
});
test("landmark-stage cleanup still retires other pages after a geometry dispose listener fails",async()=>{
  const {stage}=await townhouseStage(),{group}=finish(stage);
  const parent=new THREE.Group();parent.add(group);
  let count=0,attempts=0,first;
  group.traverse(o=>{if(o.isMesh){count++;first??=o;o.geometry.addEventListener("dispose",()=>attempts++)}});
  assert.ok(count>1);
  first.geometry.addEventListener("dispose",()=>{throw Error("fixture driver dispose fault")});
  assert.throws(()=>retireRegeneratedGroup(group),e=>e instanceof AggregateError && String(e.errors[0]).includes("fixture driver dispose fault"));
  assert.equal(group.parent,null);assert.equal(group.children.length,0);assert.equal(attempts,count);
});
