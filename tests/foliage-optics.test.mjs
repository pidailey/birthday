import test from "node:test";
import assert from "node:assert/strict";
import {Matrix4,Vector3,DoubleSide,NoColorSpace,SRGBColorSpace} from "three";
import {planterBladeMaps} from "../src/foliage/blade-optics.ts";
import {treeLeafMaps} from "../src/nyc/tree-appearance.ts";
import {createTreeDetailMaterials} from "../src/nyc/tree-detail.ts";
import {buildPlanterFoliage,L1_PLANTERS} from "../src/foliage/planter.ts";
test("city and estate leaves use co-registered cutouts, lighting normals and thin tissue",()=>{
 for(const make of [treeLeafMaps,planterBladeMaps]){
  const a=make(),b=make();assert.deepEqual(a,b);
  let tissue=0,bare=0,tilted=0,bright=0;
  for(let j=0;j<a.color.length;j+=4){
   const [r,g,bl,trans]=a.surface.subarray(j,j+4);
   if(!a.color[j+3]){assert.deepEqual([r,g,bl,trans],[128,128,255,0]);bare++;continue;}
   assert.ok(bl>127);assert.ok(Math.abs(Math.hypot(r/127.5-1,g/127.5-1,bl/127.5-1)-1)<.015);
   if(trans>90)tissue++;if(trans>170)bright++;
   if(Math.abs(r-128)+Math.abs(g-128)>8)tilted++;
  }
  assert.ok(bare>.17*a.size**2&&tissue>.15*a.size**2&&bright>0&&tilted>.008*a.size**2);
 }
 const {surface,size}=treeLeafMaps();assert.equal(surface[(219*size+30)*4+3],0,"anchoring twig is wood, not backlit leaf tissue");
});
test("both L1 collision anchors keep their 11 rooted leaves and one deterministic batch",()=>{
 let rolls=0;const leaves=buildPlanterFoliage(6,19,()=>++rolls/23);
 assert.equal(rolls,22);assert.ok(leaves.isInstancedMesh);assert.equal(leaves.count,22);
 assert.deepEqual(leaves.position.toArray(),[6,0,19]);const m=new Matrix4(),v=new Vector3();
 for(let i=0;i<22;i++){
  const [x,z]=L1_PLANTERS[Math.floor(i/11)];leaves.getMatrixAt(i,m);v.setFromMatrixPosition(m);
  assert.ok(Math.hypot(v.x-x,v.z-z)<.049&&v.y>=.297&&v.y<.32);
 }
 const city=createTreeDetailMaterials().closeFoliage;
 for(const mat of [leaves.material,city]){
  assert.equal(mat.useSSS,true);assert.equal(mat.side,DoubleSide);assert.equal(mat.transparent,false);
  assert.ok(mat.depthWrite&&mat.alphaTest>0);assert.equal(mat.map.colorSpace,SRGBColorSpace);
  assert.equal(mat.normalMap.colorSpace,NoColorSpace);assert.equal(mat.emissive.getHex(),0);
  assert.equal(mat.thicknessAmbientNode.value,0);assert.equal(mat.transmission,0,"no screen-space transmission pass");
 }
 assert.equal(city.userData.citySunReceiver,true);
});
