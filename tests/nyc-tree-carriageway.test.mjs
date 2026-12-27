import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import * as THREE from "three";
import {buildTileGeometry} from "../src/nyc/mesh.ts";
import {buildTreeDetail,createTreeDetailMaterials} from "../src/nyc/tree-detail.ts";
import {carriagewayStems,verifiedCarriagewayStems} from "../src/nyc/tree-surface.ts";
import {flexSprig} from "../src/nyc/tree-clusters.ts";
import {StreetSpace} from "../src/nyc/clearance.ts";
import {surfaceIndexes} from "../src/nyc/street-surface-index.ts";
import {tileHeight,tileOrigin} from "../src/nyc/model.ts";
import {projectEstateSeam} from "../src/nyc/estate-seam.ts";
import {cityStart} from "../src/nyc/site.ts";
const material=new THREE.MeshStandardMaterial({side:THREE.DoubleSide,vertexColors:true});
const materials=new Proxy(createTreeDetailMaterials(),{get:(o,k)=>o[k]??material});
const rect=(x,z,X,Z)=>[[x,z,X,z,X,Z,x,Z].map(v=>v*10)];
const fixture={id:"0,0",grid:Array(289).fill(50),land:Array.from({length:289},(_,i)=>i),coast:[],b:[],bridges:[],centers:[],parks:[],path:[],roads:[rect(10,10,90,40)],walk:[rect(10,40,90,46)],
 trees:[[500,200,10],[500,398,10],[500,430,10],[600,200,10]]};

test("require actual emitted road support, a full positive margin and no sidewalk to omit a visual stem",()=>{
 const source=JSON.stringify(fixture.trees),mesh=buildTileGeometry(fixture,materials,true);
 assert.deepEqual([...carriagewayStems(fixture)],[0,3]);
 assert.equal(mesh.userData.treeCensus.carriagewayOmitted,2);
 // The first near-edge tree (20cm inside inferred road) and sidewalk tree
 // remain admitted, unlike the two positively supported carriageway stems.
 assert.equal(mesh.userData.treeCensus.drawn,2);
 const local=new StreetSpace();local.add(fixture);const s=local.local(fixture.id),g=buildTreeDetail(fixture,materials,true,()=>5,{x:50,z:39},true,s);
 assert.equal(g.userData.census.carriagewayOmitted,2);
 assert.equal(s.isTree(50,20),false);assert.equal(s.isTree(60,20),false);
 assert.equal(s.isTree(50,39.8),true);assert.equal(s.isTree(50,43),true);
 // Missing / inconsistent rendered sample cannot establish a conflict.
 assert.equal(verifiedCarriagewayStems({...fixture},()=>NaN).size,0);
 assert.equal(verifiedCarriagewayStems({...fixture},kind=>kind==="soil"?5:kind==="walk"?5.22:5.15).size,0);
 assert.equal(JSON.stringify(fixture.trees),source);
});

test("actual Charles Street focal tree no longer emerges from asphalt; raw survey unchanged and legitimate safe sidewalk stems remain",()=>{
 const read=name=>readFileSync(new URL("../public/nyc-data/"+name,import.meta.url)),id="7,4",[pack,off,len]=JSON.parse(read("manifest.json")).tiles[id];
 const raw=JSON.parse(gunzipSync(read(pack).subarray(off,off+len))),tile=projectEstateSeam(raw),all=JSON.stringify(tile.trees),origin=tileOrigin(id),focus={x:cityStart.x-origin.x,z:cityStart.z-origin.z};
 const row=tile.trees.findIndex(([x,z])=>x===1891&&z===2250);assert.ok(row>=0);
 const height=(x,z)=>tileHeight(tile,x,z),m=buildTileGeometry(tile,materials,true,raw),omitted=carriagewayStems(tile);
 assert.ok(omitted.has(row));assert.ok(m.userData.treeCensus.carriagewayOmitted>0);
 assert.ok(m.userData.treeCensus.drawn>450);
 for(const mobile of [true,false]){
  const sp=new StreetSpace();sp.add(tile);const local=sp.local(id),g=buildTreeDetail(tile,materials,mobile,height,focus,true,local),c=g.userData.census;
  assert.equal(local.isTree(189.1,225),false);assert.equal(c.carriagewayOmitted,m.userData.treeCensus.carriagewayOmitted);
  assert.ok(tile.trees.some(([x,z])=>surfaceIndexes(tile).walk(x/10,z/10)&&local.isTree(x/10,z/10)));
  assert.equal(c.close+c.near+c.far+c.background+c.skipped,tile.trees.length);
  const triangles=g.children.reduce((n,mesh)=>n+(mesh.geometry.index?.count??mesh.geometry.attributes.position.count)/3*mesh.count,0);
  assert.ok(c.elongated>0);
  // Validate the actual instanced branch/crown vertices against the same
  // structural clearance, including a conservative maximum wind bend.
  const matrix=new THREE.Matrix4(),v=new THREE.Vector3();
  for(const mesh of g.children){
   if(mesh.geometry.userData.sprig)flexSprig(mesh.geometry,.07);
   const p=mesh.geometry.attributes.position;
   for(let i=0;i<mesh.count;i++){
    mesh.getMatrixAt(i,matrix);
    for(let j=0;j<p.count;j++){
     v.fromBufferAttribute(p,j).applyMatrix4(matrix);
     assert.ok(local.overhead(v.x,v.z,.001),`structural conflict: ${mesh.name} at ${v.x},${v.z}`);
    }
   }
   if(mesh.geometry.userData.sprig)flexSprig(mesh.geometry,0);
  }
  assert.ok(g.children.length<=6&&triangles<=(mobile?30000:100000));
  console.log("actual carriageway/tree budget",{mobile,census:c,triangles,draws:g.children.length});
 }
 assert.equal(JSON.stringify(tile.trees),all);assert.ok(raw.trees.some(([x,z])=>x===1891&&z===2250));
});
