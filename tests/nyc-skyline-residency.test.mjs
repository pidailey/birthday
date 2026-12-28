import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import * as THREE from "three";
import {SkylineResidency} from "../src/nyc/skyline.ts";
const skyline=JSON.parse(readFileSync(new URL("../public/nyc-data/manifest.json",import.meta.url))).skyline;
const count=Object.values(skyline).reduce((n,rows)=>n+rows.length,0);
const expected=(loaded)=>{
 const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),count);
 const obj=new THREE.Object3D();let i=0;
 for(const [id,rows] of Object.entries(skyline))for(const [row,[x,z,w,d,h,base]] of rows.entries()){
  obj.position.set(x/10,(base+h/2)/10,z/10);
  if(loaded.has(id)||id==="10,1"&&row===25)obj.scale.set(0,0,0);else obj.scale.set(w/10,h/10,d/10);
  obj.updateMatrix();mesh.setMatrixAt(i++,obj.matrix);
 }
 return mesh.instanceMatrix.array;
};
test("skyline residency updates only changed component spans, preserving all original matrices except the exact source-backed Empire replacement",()=>{
 const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),count),keys=Object.keys(skyline),loaded=new Set([keys[3]]),res=new SkylineResidency(mesh,skyline,loaded);
 assert.deepEqual(mesh.instanceMatrix.array,expected(loaded));
 assert.equal(mesh.instanceMatrix.updateRanges.length,0);
 const id=keys[5],id2=keys[12],range=id=>{const idx=keys.indexOf(id);return {start:keys.slice(0,idx).reduce((n,k)=>n+skyline[k].length,0)*16,count:skyline[id].length*16};};
 res.setLoaded(id,true);loaded.add(id);res.setLoaded(id2,true);loaded.add(id2);
 assert.deepEqual(mesh.instanceMatrix.updateRanges,[range(id),range(id2)]);
 assert.deepEqual(mesh.instanceMatrix.array,expected(loaded));
 const version=mesh.instanceMatrix.version;
 res.setLoaded(id2,true);res.setLoaded("unknown",false);assert.equal(mesh.instanceMatrix.version,version);
 mesh.instanceMatrix.clearUpdateRanges(); // simulated backend consumption
 res.setLoaded(id,false);loaded.delete(id);
 assert.deepEqual(mesh.instanceMatrix.updateRanges,[range(id)]);
 assert.deepEqual(mesh.instanceMatrix.array,expected(loaded));
 res.setLoaded(keys[3],false);loaded.delete(keys[3]);
 res.setLoaded(id2,false);loaded.delete(id2);
 assert.deepEqual(mesh.instanceMatrix.array,expected(loaded));
 assert.equal(loaded.size,0);
 const proxy=mesh.getObjectByName("Empire State historical silhouette fallback");assert.ok(proxy?.visible);
 assert.equal(proxy.geometry.attributes.position.count,1009+20);assert.equal(proxy.geometry.index.count,1974*3+60);
 proxy.geometry.computeBoundingBox();assert.ok(Math.abs(proxy.geometry.boundingBox.max.y-458.8754456)<.001);
 mesh.instanceMatrix.clearUpdateRanges();res.setLoaded("10,1",true);loaded.add("10,1");assert.equal(proxy.visible,false);assert.deepEqual(mesh.instanceMatrix.array,expected(loaded));
 res.setLoaded("10,1",false);loaded.delete("10,1");assert.equal(proxy.visible,true);assert.deepEqual(mesh.instanceMatrix.array,expected(loaded));
 let retired=0;proxy.geometry.addEventListener("dispose",()=>retired++);mesh.dispose();assert.equal(retired,1);assert.equal(proxy.parent,null);
});

test("stale Empire skyline row keeps the unmodified generic matrix without source duplication",()=>{
 const stale=structuredClone(skyline);stale["10,1"][25][0]++;const mesh=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshBasicMaterial(),count);new SkylineResidency(mesh,stale,new Set());assert.equal(mesh.children.length,0);const index=Object.entries(stale).slice(0,Object.keys(stale).indexOf("10,1")).reduce((n,[,rows])=>n+rows.length,0)+25,matrix=new THREE.Matrix4();mesh.getMatrixAt(index,matrix);assert.ok(matrix.elements[0]>0);mesh.dispose();
});
