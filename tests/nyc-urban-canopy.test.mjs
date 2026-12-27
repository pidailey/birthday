import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import * as THREE from "three";
import {animateCanopy,buildTreeDetail,createTreeDetailMaterials} from "../src/nyc/tree-detail.ts";
import {crownGeometry,foldedSprigGeometry,flexSprig,leafTint,treeForm,treeSeed} from "../src/nyc/tree-clusters.ts";
import {StreetSpace} from "../src/nyc/clearance.ts";
import {buildTileGeometry} from "../src/nyc/mesh.ts";
import {buildStreetDetail} from "../src/nyc/street-detail.ts";
import {groundSampler} from "../src/nyc/street-dressing.ts";
import {tileHeight,tileOrigin} from "../src/nyc/model.ts";
import {cityStart} from "../src/nyc/site.ts";
import {projectEstateSeam} from "../src/nyc/estate-seam.ts";

test("coarse and medium canopy stay perforated and share seasonal colour across LOD",()=>{
 for(const mobile of [true,false]){
  const far=crownGeometry(false,mobile),near=crownGeometry(true,mobile);
  assert.ok(far.index.count<near.index.count&&near.index.count<=72*6);
  for(const g of [far,near]){
   const {position,uv}=g.attributes;
   assert.equal(position.count,uv.count);assert.ok(position.array.every(Number.isFinite));
   assert.ok(uv.array.every(n=>n===1||n===0));
   assert.ok(g.boundingSphere.radius<1.7);
  }
 }
 const palette=new Set();
 for(let i=0;i<32;i++){
  const seed=treeSeed(100*i,200,"7,4");
  const t=treeForm(14,seed);
  assert.ok(t.h>6&&t.h<8&&t.r>2&&t.r<3);
  palette.add(leafTint(new THREE.Color(),seed).toArray().join(","));
 }
 assert.ok(palette.size>=5);
});

test("accepted Charles Street stems own their soil and leaf litter, with no sliding anchors in wind",()=>{
 const read=p=>readFileSync(new URL("../public/nyc-data/"+p,import.meta.url));
 const manifest=JSON.parse(read("manifest.json")),id="7,4",[pack,off,len]=manifest.tiles[id];
 const tile=projectEstateSeam(JSON.parse(gunzipSync(read(pack).subarray(off,off+len))));
 const origin=tileOrigin(id),focus={x:cityStart.x-origin.x,z:cityStart.z-origin.z};
 const height=(x,z)=>tileHeight(tile,x,z),stub=new THREE.MeshStandardMaterial({side:THREE.DoubleSide});
 const materials=new Proxy(createTreeDetailMaterials(),{get:(o,k)=>o[k]??stub});
 const base=buildTileGeometry(tile,materials,false),sample=groundSampler(base,height);
 const space=new StreetSpace();space.add(tile);
 for(const mobile of [false,true]){
  const local=space.local(id);
  assert.ok(local.reserve("door",201.6,222.4,.37)); // Synthetic conflict on a genuine inventory point.
  const trees=buildTreeDetail(tile,materials,mobile,height,focus,true,local);
  const walk=buildStreetDetail(tile,materials,mobile,height,focus,local,base);
  assert.equal(local.isTree(201.6,222.4),false);
  assert.ok(trees.userData.census.close>0&&trees.userData.census.skipped>0);
  assert.ok(walk.userData.treeBases.pits>0&&walk.userData.treeBases.leaves>0);
  const [wood,leaves]=trees.children;
  const stems=wood.instanceMatrix.array.slice(),tips=leaves.geometry.attributes.position,root=leaves.geometry.userData.sprig.root,rest=tips.array.slice();
  animateCanopy(trees,1.37,.78);
  assert.equal(tips.getZ(root),0);assert.ok(tips.array.some((v,i)=>Math.abs(v-rest[i])>.0001));
  animateCanopy(trees,2.17,.78,true);
  assert.deepEqual(tips.array,rest);assert.deepEqual(wood.instanceMatrix.array,stems);
  const pos=walk.children[0].geometry.attributes.position;
  assert.ok(pos.array.every(Number.isFinite));
  const n=walk.userData.streetSurface.triangles*3;assert.ok(n>0);
  for(let i=0;i<n;i++){
   const x=pos.getX(i),z=pos.getZ(i),y=pos.getY(i);
   const supported=["walk","road"].some(kind=>{const d=y-sample(kind,x,z);return d>=.003&&d<=.016});
   assert.ok(supported,`unsupported detail at ${x},${z}`);
  }
 }
});


test("shared three-dimensional leaf spray has an exact fixed twig root, bent normals and bounded reversible wind",()=>{
 const g=foldedSprigGeometry(),p=g.attributes.position,n=g.attributes.normal,r=g.userData.sprig.root,base=p.array.slice();
 assert.equal(g.index.count,36);assert.equal(p.count,12);assert.ok(p.array.some((v,i)=>i%3===2&&Math.abs(v)>.02));
 assert.ok(n.array.every(Number.isFinite));assert.ok(Math.abs(p.getZ(r))<1e-6);
 flexSprig(g,.06);assert.equal(p.getZ(r),0);assert.notDeepEqual(p.array,base);
 flexSprig(g,0);assert.deepEqual(p.array,base);g.dispose();
});
