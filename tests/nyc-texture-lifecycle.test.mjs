import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {disposeMaterials} from "../src/nyc/materials.ts";
import {nearPbrMaterial,prepareNearPbr} from "../src/nyc/near-pbr.ts";
import {releaseReplacedSurface,streetFallbackOwnership,surfaceFallback} from "../src/nyc/texture-lifecycle.ts";

function tracked(){
 const texture=new THREE.Texture();
 let count=0;
 texture.addEventListener("dispose",()=>count++);
 return {texture,count:()=>count};
}
function replace(material,ownership){
 const prior=surfaceFallback(material),next=[tracked(),tracked(),tracked()];
 [material.map,material.normalMap,material.roughnessMap]=next.map(t=>t.texture);
 material.bumpMap=null;material.needsUpdate=true;
 releaseReplacedSurface(material,prior,ownership);
 return next;
}
test("fully replaced exclusive fallback channels dispose once immediately, not again at world teardown",()=>{
 for(const key of ["closeBark","closeFactory","closeBuff","closeTrim","roof","ground","park","closePlaster","closeWood","closeShutter"]){
  const old=[tracked(),tracked(),tracked()];
  const material=new THREE.MeshStandardMaterial({map:old[0].texture,normalMap:old[1].texture,bumpMap:old[2].texture});
  const next=replace(material,streetFallbackOwnership(key));
  assert.deepEqual(old.map(t=>t.count()),[1,1,1]);
  assert.deepEqual(next.map(t=>t.count()),[0,0,0]);
  disposeMaterials({material});
  assert.deepEqual(old.map(t=>t.count()),[1,1,1]);
  assert.deepEqual(next.map(t=>t.count()),[1,1,1]);
 }
});
test("closeStone replacements keep nearPBR borrowed fallbacks alive until world teardown, deduplicated",async()=>{
 const map=tracked(),bump=tracked(),stone=new THREE.MeshStandardMaterial({map:map.texture,bumpMap:bump.texture});
 const ashlar=nearPbrMaterial(stone),concrete=nearPbrMaterial(stone),next=replace(stone,streetFallbackOwnership("closeStone"));
 assert.equal(ashlar.map,map.texture);assert.equal(concrete.bumpMap,bump.texture);
 assert.equal(map.count(),0);assert.equal(bump.count(),0);
 // One clone upgrades successfully while the other still borrows the same
 // old fallback. Neither the main replacement nor the clone may destroy it.
 assert.equal(await prepareNearPbr(ashlar,"closeAshlar",async()=>({naturalWidth:512,naturalHeight:512})),true);
 assert.equal(map.count(),0);assert.equal(bump.count(),0);
 assert.equal(concrete.map,map.texture);assert.equal(concrete.bumpMap,bump.texture);
 disposeMaterials({stone,ashlar,concrete});
 assert.equal(map.count(),1);assert.equal(bump.count(),1);
 assert.deepEqual(next.map(t=>t.count()),[1,1,1]);
});
test("walkway and driveway share one bump until both replacements and world teardown; unique diffuse can retire",()=>{
 const bump=tracked(),walkMap=tracked(),driveMap=tracked();
 const walkway=new THREE.MeshStandardMaterial({map:walkMap.texture,bumpMap:bump.texture});
 const driveway=new THREE.MeshStandardMaterial({map:driveMap.texture,bumpMap:bump.texture});
 replace(walkway,"shared-bump");
 assert.equal(walkMap.count(),1);assert.equal(bump.count(),0);assert.equal(driveway.bumpMap,bump.texture);
 replace(driveway,streetFallbackOwnership("driveway"));
 assert.equal(driveMap.count(),1);assert.equal(bump.count(),0);
 disposeMaterials({walkway,driveway});
 assert.equal(bump.count(),1);
});
test("currently referenced and multiply slotted textures are never released prematurely; unknown owner is shared",()=>{
 const active=tracked(),shared=tracked(),m=new THREE.MeshStandardMaterial({map:active.texture,bumpMap:shared.texture});
 const prior=surfaceFallback(m);
 m.bumpMap=null;m.roughnessMap=active.texture;
 releaseReplacedSurface(m,prior,streetFallbackOwnership("future-unknown"));
 assert.equal(active.count(),0);assert.equal(shared.count(),0);
 disposeMaterials({m});
 assert.equal(active.count(),1);assert.equal(shared.count(),1);
 const same=tracked(),v=new THREE.MeshStandardMaterial({map:same.texture,bumpMap:same.texture});
 replace(v,"shared-bump");assert.equal(same.count(),0);
 disposeMaterials({v});assert.equal(same.count(),1);
});
