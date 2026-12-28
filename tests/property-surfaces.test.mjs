import {test} from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {CORE_BOUNDS} from "../src/rooms/mansion/core-bounds.ts";
import {GATE_APPROACH} from "../src/nyc/approach.ts";
import {PARCEL_SURFACE,FOUNDATION_SURFACE,propertyPavingRects,propertyFoundationRects} from "../src/nyc/property-surfaces.ts";
import {createPropertySlabs} from "../src/nyc/property-slabs.ts";

const area=r=>(r.x2-r.x1)*(r.z2-r.z1);
const intersect=(a,b)=>Math.max(0,Math.min(a.x2,b.x2)-Math.max(a.x1,b.x1))*Math.max(0,Math.min(a.z2,b.z2)-Math.max(a.z1,b.z1));
test("parcel and foundation never overlap the marble floor or lift footprint",()=>{
  for(const [original,bands,cuts] of [
    [PARCEL_SURFACE,propertyPavingRects(),[CORE_BOUNDS,GATE_APPROACH]],
    [FOUNDATION_SURFACE,propertyFoundationRects(),[CORE_BOUNDS]],
  ]){
    for(let i=0;i<bands.length;i++){
      assert.ok(area(bands[i])>0);
      for(const cut of cuts)assert.equal(intersect(bands[i],cut),0);
      for(const b of bands.slice(i+1))assert.equal(intersect(bands[i],b),0);
    }
    assert.ok(Math.abs(bands.reduce((n,r)=>n+area(r),0)-(area(original)-cuts.reduce((n,r)=>n+intersect(original,r),0)))<1e-9);
  }
});
test("production parcel mesh has no horizontal face beneath the mansion; exterior stays at original height",()=>{
  const material=new THREE.MeshStandardMaterial(),{paving,foundations}=createPropertySlabs(material);
  assert.ok(paving.length>3);
  for(const mesh of paving){
    mesh.geometry.computeBoundingBox();
    const b=mesh.geometry.boundingBox.clone().translate(mesh.position);
    const rect={x1:b.min.x+18,x2:b.max.x+18,z1:b.min.z+5,z2:b.max.z+5};
    assert.ok(intersect(rect,CORE_BOUNDS)<.0001);
    assert.ok(Math.abs(b.max.y)<1e-8);
  }
  for(const mesh of foundations){
    mesh.geometry.computeBoundingBox();const b=mesh.geometry.boundingBox.clone().translate(mesh.position);
    assert.ok(intersect({x1:b.min.x+18,x2:b.max.x+18,z1:b.min.z+5,z2:b.max.z+5},CORE_BOUNDS)<.0001);
    assert.ok(Math.abs(b.max.y+.06)<1e-7);
  }
});
