import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import * as THREE from "three";
import {TREE_TEXTURE_SIZE,treeLeafPixels,treeBarkPixels} from "../src/nyc/tree-appearance.ts";
import {createTreeDetailMaterials,buildTreeDetail,realisticTreeBudget,treeDetailBudget} from "../src/nyc/tree-detail.ts";
import {tileHeight,tileOrigin,tileID} from "../src/nyc/model.ts";
import {cityStart,cityToEstate} from "../src/nyc/site.ts";
import {GATE_APPROACH} from "../src/nyc/approach.ts";

test("original branching leaf coverage is deterministic, perforated and not a solid billboard",()=>{
 const data=treeLeafPixels(),n=TREE_TEXTURE_SIZE*TREE_TEXTURE_SIZE;
 assert.equal(data.length,n*4);assert.deepEqual(data,treeLeafPixels());
 let opaque=0,empty=0,partial=0;const quadrants=[0,0,0,0];
 for(let i=0;i<n;i++){
  const a=data[i*4+3];opaque+=Number(a>=97);empty+=Number(!a);partial+=Number(a>0&&a<255);
  const x=i%TREE_TEXTURE_SIZE,y=Math.floor(i/TREE_TEXTURE_SIZE);
  if(a>=97)quadrants[Number(x>=TREE_TEXTURE_SIZE/2)+2*Number(y>=TREE_TEXTURE_SIZE/2)]++;
 }
 assert.ok(opaque/n>.18&&opaque/n<.34);assert.ok(empty/n>.62&&partial>100);
 assert.ok(quadrants.every(q=>q>1000));
});
test("bark-aligned periodic height, shaded color and encoded tangent normals are deterministic",()=>{
 const a=treeBarkPixels(),b=treeBarkPixels();assert.deepEqual(a,b);
 const n=TREE_TEXTURE_SIZE*TREE_TEXTURE_SIZE;assert.equal(a.color.length,n*4);assert.equal(a.normal.length,n*4);assert.equal(a.height.length,n);
 let sum=0,hs=0,cross=0,nonFlat=0;
 for(let i=0;i<n;i++){
  const c=a.color[i*4],h=a.height[i],x=a.normal[i*4]/255*2-1,y=a.normal[i*4+1]/255*2-1,z=a.normal[i*4+2]/255*2-1;
  sum+=c;hs+=h;cross+=c*h;
  assert.ok(Math.abs(Math.hypot(x,y,z)-1)<.014&&z>0);assert.equal(a.normal[i*4+3],255);
  nonFlat+=Number(Math.abs(x)+Math.abs(y)>.15);
 }
 assert.ok(cross/n-sum/n*hs/n>1);assert.ok(nonFlat/n>.5);
 const m=createTreeDetailMaterials();assert.equal(m.closeBark.normalMap.colorSpace,THREE.NoColorSpace);
 assert.equal(m.closeBark.map.wrapS,THREE.RepeatWrapping);assert.deepEqual(m.closeBark.normalMap.repeat.toArray(),m.closeBark.map.repeat.toArray());
 assert.equal(m.closeFoliage.transparent,false);assert.ok(m.closeFoliage.alphaTest>0&&m.closeFoliage.depthWrite);
});

const read=name=>readFileSync(new URL("../public/nyc-data/"+name,import.meta.url));
const manifest=JSON.parse(read("manifest.json")),id=tileID(cityStart.x,cityStart.z),[pack,off,len]=manifest.tiles[id],tile=JSON.parse(gunzipSync(read(pack).subarray(off,off+len))),origin=tileOrigin(id),focus={x:cityStart.x-origin.x,z:cityStart.z-origin.z};
test("actual census anchors, base radii, seam clearance and bounded close detail remain exact",()=>{
 const before=JSON.stringify(tile.trees),material=new THREE.MeshStandardMaterial(),materials={trunk:material,foliage:material,...createTreeDetailMaterials()},matrix=new THREE.Matrix4(),v=new THREE.Vector3();
 for(const mobile of [true,false]){
  const b=realisticTreeBudget(mobile),budget=treeDetailBudget(mobile),dist=([x,z])=>(x/10-focus.x)**2+(z/10-focus.z)**2;
  const expected=tile.trees.map((r,i)=>({r,i,d:dist(r)})).sort((a,b)=>a.d-b.d||a.i-b.i).slice(0,budget.trees).filter(x=>x.d<=b.radius**2).slice(0,b.trees);
  const group=buildTreeDetail(tile,materials,mobile,(x,z)=>tileHeight(tile,x,z),focus,true),wood=group.getObjectByName("Nearby textured woody limbs"),leaves=group.getObjectByName("Nearby alpha-tested leaf sprays");
  assert.equal(wood.count,expected.length*(3+b.branches*(1+b.twigs)));assert.equal(leaves.geometry.index.count/6,expected.length*b.cards);assert.equal(leaves.geometry.attributes.position.count/4,expected.length*b.cards);
  for(let i=0;i<expected.length;i++){
   const [px,pz,dbh]=expected[i].r,x=px/10,z=pz/10,r=Math.min(.48,Math.max(.055,dbh*.0127));
   wood.getMatrixAt(i*(3+b.branches*(1+b.twigs)),matrix);
   v.set(0,-.5,0).applyMatrix4(matrix);assert.ok(Math.hypot(v.x-x,v.y-tileHeight(tile,x,z),v.z-z)<.0001);
   assert.ok(Math.abs(new THREE.Vector3().setFromMatrixColumn(matrix,0).length()-r)<1e-6);
   const loc=cityToEstate(origin.x+x,origin.z+z),a=GATE_APPROACH,dx=Math.max(a.x1-loc.x,0,loc.x-a.x2),dz=Math.max(a.z1-loc.z,0,loc.z-a.levelEnd);
   assert.ok(Math.hypot(dx,dz)>r,"tree stem radius intrudes into the gate apron");
  }
  let triangles=0;
  for(const m of group.children){
   if(m.isInstancedMesh)assert.ok(m.instanceMatrix.array.every(Number.isFinite));
   else assert.ok(m.geometry.getAttribute("position").array.every(Number.isFinite));
   triangles+=(m.geometry.index?.count??m.geometry.getAttribute("position").count)/3*(m.isInstancedMesh?m.count:1);
  }
  assert.ok(group.children.length<=6&&triangles<=(mobile?30000:100000));
 }
 assert.equal(JSON.stringify(tile.trees),before);
});
