import {test} from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {createHash} from "node:crypto";
import {gunzipSync} from "node:zlib";
import * as THREE from "three";
import {prepareHistoricalCrown,historicalCrownFor} from "../src/nyc/historical-crown.ts";
import {buildTileGeometry,disposeGroup} from "../src/nyc/mesh.ts";
const read=p=>readFileSync(new URL("../public/nyc-data/"+p,import.meta.url));
const manifest=JSON.parse(read("manifest.json"));
const [pack,offset,length]=manifest.tiles["10,2"];
const full=read(pack),member=full.subarray(offset,offset+length);
const bytes=()=>member.buffer.slice(member.byteOffset,member.byteOffset+member.byteLength);
const tile=()=>JSON.parse(gunzipSync(member));
const target=t=>t.b.find(b=>b[3]===1016278);
const hash=b=>createHash("sha256").update(b).digest("hex");
const data=readFileSync(new URL("../scripts/nyc-flatiron-crown/flatiron-crown.json",import.meta.url));
const spec=JSON.parse(data);
const mat=new THREE.MeshBasicMaterial({vertexColors:true}),mats=new Proxy({},{get:()=>mat});
const find=(g,name)=>g.children.find(x=>x.name===name);
const roofName="Measured-height building massing tops";
const crownNames=["Historical source landmark roof","Historical source landmark crown stone"];
const wallMeshes=g=>g.children.filter(x=>x.name.startsWith("Original ")&&x.name.endsWith(" building facades"));
const pos=m=>m.geometry.attributes.position;
const verts=g=>g.flatMap(m=>Array.from({length:pos(m).count},(_,i)=>[pos(m).getX(i),pos(m).getY(i),pos(m).getZ(i)]));
const key=f=>f.map(v=>v.map(Math.fround).join(",")).sort().join("|");
function counts(meshes){const a=verts(meshes),c=new Map();for(let i=0;i<a.length;i+=3){const k=key(a.slice(i,i+3));c.set(k,(c.get(k)??0)+1)}return c}
test("pinned exact historical TUM geometry and game member are the derived source",()=>{
 assert.equal(hash(data),"8afb5fd7b2a63f91d71ddf3e523260cbe60684ba5d84e5da6691afb43c2aeff3");
 assert.equal(hash(member),spec.source.memberSha256);
 assert.equal(hash(readFileSync(new URL("../offline/flatiron-crown/source.gltf",import.meta.url))),spec.source.gltfSha256);
 assert.equal(hash(JSON.stringify(target(tile()))),spec.tupleSha256);
 assert.equal(spec.sourceTriangles,1017);assert.equal(spec.loftTriangles,65);
 const t=new Map();for(const f of spec.triangles)for(let j=0;j<3;j++){const e=[f[j],f[(j+1)%3]].sort((a,b)=>a-b).join(",");t.set(e,(t.get(e)??0)+1)}
 assert.equal([...t.values()].filter(n=>n===1).length,18);assert.ok([...t.values()].every(n=>n===1||n===2));
});
test("only exact Flatiron tuple gets optional adapted crown; no map mutation",async()=>{
 const t=tile(),original=JSON.stringify(t);await prepareHistoricalCrown(t,bytes(),manifest);
 assert.equal(JSON.stringify(t),original);assert.ok(historicalCrownFor(t,target(t)));
 assert.equal(t.b.filter(b=>historicalCrownFor(t,b)).length,1);
 assert.equal(historicalCrownFor(t,structuredClone(target(t))),undefined);
 target(t)[5][0][0]++;assert.equal(historicalCrownFor(t,target(t)),undefined);
});
test("wrong data, manifest, height, duplicate or member falls back safely",async()=>{
 for(const reason of ["bytes","manifest","height","duplicate","tile"]){
  const t=tile(),b=bytes(),m=structuredClone(manifest);
  if(reason==="bytes")new Uint8Array(b)[3]^=1;
  if(reason==="manifest")m.tiles["10,2"][1]++;
  if(reason==="height")target(t)[0]++;
  if(reason==="duplicate")t.b.push(structuredClone(target(t)));
  if(reason==="tile")t.id="10,3";
  await prepareHistoricalCrown(t,b,m);assert.equal(t.b.some(v=>historicalCrownFor(t,v)),false,reason);
 }
});
test("actual tile replacement changes only the intended owner; original shaft kept below splice",async()=>{
 const t=tile(),b=target(t),isolated={...t,b:[b]},other={...t,b:t.b.filter(x=>x!==b)};
 const a=buildTileGeometry(isolated,mats,false,t),rest=buildTileGeometry(other,mats,false,t);
 const oldAll=buildTileGeometry(t,mats,false,t);
 assert.ok(find(a,roofName));assert.ok(!find(a,crownNames[0]));
 await prepareHistoricalCrown(t,bytes(),manifest);
 const newer=buildTileGeometry(isolated,mats,false,t),all=buildTileGeometry(t,mats,false,t);
 assert.equal(find(newer,roofName),undefined);
 assert.deepEqual(newer.userData.historicalCrown,{sourceTriangles:1017,loftTriangles:65,approximate:true});
 const parts=crownNames.map(n=>find(newer,n));assert.ok(parts.every(Boolean));
 assert.equal(verts(parts).length/3,1082);
 assert.deepEqual(counts(parts),counts(crownNames.map(n=>find(all,n))));
 const expected=new Map();for(const f of spec.triangles){const k=key(f.map(i=>spec.vertices[i]));expected.set(k,(expected.get(k)??0)+1)}
 assert.deepEqual(counts(parts),expected);
 assert.equal(Math.max(...verts(parts).map(v=>v[1])),Math.fround(104.3));
 assert.equal(Math.max(...verts(wallMeshes(newer)).map(v=>v[1])),Math.fround(spec.wallTop));
 assert.ok(parts.every(p=>Array.from(p.geometry.attributes.normal.array).every(Number.isFinite)));
 // Lower plinth and all neighboring building walls remain exactly the same.
 const plinth=g=>verts(wallMeshes(g)).filter(v=>v[1]<=Math.fround(16.1));
 assert.deepEqual(plinth(newer),plinth(a));
 const oldOthers=counts(wallMeshes(rest)),allNew=counts(wallMeshes(all)),singleNew=counts(wallMeshes(newer));
 for(const [k,v] of singleNew)allNew.set(k,allNew.get(k)-v);
 for(const [k,v] of [...allNew])if(!v)allNew.delete(k);
 assert.deepEqual(allNew,oldOthers);
 for(const mesh of oldAll.children){
  if(mesh.name===roofName||mesh.name==="Original building cornice bands"||wallMeshes(oldAll).includes(mesh))continue;
  const bmesh=find(all,mesh.name);assert.ok(bmesh,mesh.name);
  assert.deepEqual(mesh.geometry.attributes.position.array,bmesh.geometry.attributes.position.array,mesh.name);
 }
 for(const g of [a,rest,oldAll,newer,all])disposeGroup(g);
});
test("ordinary relief retains lower geometry but removes admitted Flatiron's conflicting legacy crown",async()=>{
 const {buildFacadeDetail}=await import("../src/nyc/facade-detail.ts");
 const {buildingBounds}=await import("../src/nyc/model.ts");
 const t=tile(),b=target(t),bounds=buildingBounds(b[5]),focus={x:(bounds.x1+bounds.x2)/2,z:(bounds.z1+bounds.z2)/2};
 const near=(g)=>g.children.flatMap(o=>Array.from({length:o.count},(_,i)=>{
  const v=new THREE.Vector3(),mat=new THREE.Matrix4();o.getMatrixAt(i,mat);v.setFromMatrixPosition(mat);
  return {x:v.x,y:v.y,z:v.z,matrix:mat.toArray()};
 }));
 const prior=near(buildFacadeDetail(t,mats,false,focus));
 const owned=v=>v.x>=bounds.x1-.3&&v.x<=bounds.x2+.3&&v.z>=bounds.z1-.3&&v.z<=bounds.z2+.3;
 const raised=v=>owned(v)&&Math.abs(v.y-(b[0]+b[1])*.1+.18)<.001;
 assert.ok(prior.some(raised));
 await prepareHistoricalCrown(t,bytes(),manifest);assert.ok(historicalCrownFor(t,b));
 const now=near(buildFacadeDetail(t,mats,false,focus));
 assert.equal(now.filter(raised).length,0);
 // Ordered per-instance matrices for all lower or other-building relief stay.
 assert.deepEqual(now,prior.filter(v=>!raised(v)));
 const source=readFileSync(new URL("../src/nyc/world.ts",import.meta.url),"utf8");
 assert.ok(source.includes('mesh.name==="Historical source landmark roof"')&&source.includes('mesh.name==="Historical source landmark crown stone"'));
});
