import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import * as THREE from "three";
import {buildResidentStorefronts,sourceFrontage,disposeResidentStorefronts} from "../src/nyc/resident-storefronts.ts";
import {buildNearFacade} from "../src/nyc/near-facade.ts";
import {primaryStorefront} from "../src/nyc/facade-architecture/storefront-identity.ts";
import {StreetSpace} from "../src/nyc/clearance.ts";
import {projectEstateSeam} from "../src/nyc/estate-seam.ts";
import {disposeGroup} from "../src/nyc/mesh.ts";
import {SIGN} from "../src/nyc/facade-architecture/frontage.ts";

const read=p=>readFileSync(new URL("../public/nyc-data/"+p,import.meta.url)),manifest=JSON.parse(read("manifest.json"));
function actual(id){const [pack,offset,len]=manifest.tiles[id];return projectEstateSeam(JSON.parse(gunzipSync(read(pack).subarray(offset,offset+len))))}
function materials(){
  const mats=new Map();
  return new Proxy({}, {get:(_,key)=>{if(!mats.has(key))mats.set(key,new THREE.MeshStandardMaterial({vertexColors:true,name:key}));return mats.get(key)}});
}
function samples(group,edge,base,business){
  const vertices=[];
  group.traverse(mesh=>{
    const g=mesh.geometry;if(!g?.attributes.roomLayout||!mesh.visible)return;
    const {position:p,roomLayout:r,uv,color}=g.attributes;
    for(let i=0;i<p.count;i++){
      const room=r.getX(i),dx=p.getX(i)-edge.ax,dz=p.getZ(i)-edge.az,u=dx*edge.tx+dz*edge.tz,depth=dx*edge.nx+dz*edge.nz;
      if(room!==business&&room!==SIGN+business||u<-.005||u>edge.length+.005||depth<0||depth>.5||p.getY(i)<base||p.getY(i)>base+3.8+.001)continue;
      vertices.push([mesh.material.name,p.getX(i),p.getY(i),p.getZ(i),r.getX(i),r.getY(i),r.getZ(i),r.getW(i),uv.getX(i),uv.getY(i),color.getX(i),color.getY(i),color.getZ(i)].join(","))
    }
  });
  return vertices.sort();
}
test("actual FINCH and ELMERE ground optical vertices are identical and occur once whether full detail has budget or not",()=>{
  const tile=actual("7,4"),m=materials(),space=new StreetSpace();
  space.add(tile);
  const result=buildResidentStorefronts(tile,m,(b,e,d)=>space.frontageClear(tile.id,b,e,d));
  assert.ok(result.group.children.length<=3);
  for(const [bin,index] of [[1011274,1],[1011282,2]]){
    const b=tile.b.find(p=>p[3]===bin),identity=primaryStorefront(tile,b);
    assert.equal(identity.edgeIndex,index);assert.ok(result.owners.has(b));
    const e=sourceFrontage(b,index),base=b[1]/10,mid={x:e.ax+e.tx*e.length/2,z:e.az+e.tz*e.length/2};
    const expected=samples(result.group,e,base,identity.business);
    assert.equal(expected.filter(v=>Number(v.split(",")[4])===SIGN+identity.business).length,6);
    assert.ok(expected.some(v=>Number(v.split(",")[4])===identity.business));
    const unit={...tile,b:[b]},single=buildResidentStorefronts(unit,m,()=>true);
    for(const mobile of [true,false]){
      const focus={x:mid.x+e.nx*3,z:mid.z+e.nz*3};
      const alone=buildNearFacade(unit,m,mobile,focus);
      assert.deepEqual(samples(alone,e,base,identity.business),samples(single.group,e,base,identity.business));
      disposeGroup(alone);
      for(const dist of [96,48,36,22,3,22,48,96]){
        const detail=buildNearFacade(tile,m,mobile,{x:mid.x+e.nx*dist,z:mid.z+e.nz*dist},undefined,space.local(tile.id),false,false,result.owners);
        assert.equal(samples(detail,e,base,identity.business).length,0);
        disposeGroup(detail);
        assert.deepEqual(samples(result.group,e,base,identity.business),expected);
      }
    }
    disposeGroup(single.group);
  }
  disposeGroup(result.group);
});

test("resident storefront clearance never changes local tree/prop/door reservations and blocked fronts are not drawn",()=>{
  const tile=actual("7,4"),m=materials(),space=new StreetSpace();space.add(tile);
  const l=space.local(tile.id),b=tile.b.find(p=>p[3]===1011274),e=sourceFrontage(b,primaryStorefront(tile,b).edgeIndex);
  const mid={x:e.ax+e.tx*e.length/2+e.nx*2,z:e.az+e.tz*e.length/2+e.nz*2};
  l.reserve("door",mid.x,mid.z,.8);
  assert.equal(l.free(mid.x,mid.z,.3),false);
  const blocked=buildResidentStorefronts(tile,m,(bb,ee,depth)=>bb!==b&&space.frontageClear(tile.id,bb,ee,depth));
  assert.equal(blocked.owners.has(b),false);assert.equal(l.free(mid.x,mid.z,.3),false);
  disposeGroup(blocked.group);
});

test("highest-count mapped resident tile window remains low-memory with only three optional shared draws per tile",()=>{
  const busiest=Object.entries(manifest.tiles).sort((a,b)=>b[1][3]-a[1][3]).slice(0,10),counts=[];
  const m=materials();
  for(const [id] of busiest){
    const tile=actual(id),result=buildResidentStorefronts(tile,m,()=>true);
    let bytes=0,triangles=0;
    for(const obj of result.group.children){
      bytes+=Object.values(obj.geometry.attributes).reduce((n,v)=>n+v.array.byteLength,0);
      triangles+=obj.geometry.attributes.position.count/3;
    }
    assert.ok(result.group.children.length<=3);
    counts.push({tile:id,bytes,triangles,owners:result.owners.size});disposeGroup(result.group);
  }
  // Upper estimate (clearance deliberately allows every archived card) on
  // these ten densest footprint-count tiles. Ordinary view residency is 9.
  const worstNine=counts.sort((a,b)=>b.bytes-a.bytes).slice(0,9).reduce((n,c)=>n+c.bytes,0);
  assert.ok(worstNine<6*1024*1024,JSON.stringify(counts));
  console.log("Resident card dense sample",counts,"largest 9 total attribute bytes",worstNine);
});


test("optional storefront retirement fault does not strand other shader batches",()=>{
  const tile=actual("7,4"),result=buildResidentStorefronts(tile,materials(),()=>true),parent=new THREE.Group();
  parent.add(result.group);
  const meshes=[...result.group.children];assert.ok(meshes.length>=2);
  let releases=0;
  for(const mesh of meshes)mesh.geometry.addEventListener("dispose",()=>releases++);
  meshes[0].geometry.addEventListener("dispose",()=>{throw Error("fixture GPU retirement fault")});
  disposeResidentStorefronts(result.group);
  assert.equal(result.group.parent,null);assert.equal(result.group.children.length,0);assert.equal(releases,meshes.length);
});
