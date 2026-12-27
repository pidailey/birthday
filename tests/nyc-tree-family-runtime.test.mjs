import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {createHash} from 'node:crypto';import {gunzipSync} from 'node:zlib';import * as THREE from 'three';
import {leafAtlas,leafAtlasMipmaps,LEAF_CELL,LEAF_WIDTH,LEAF_HEIGHT} from '../src/nyc/tree-species/atlas.ts';
import {pilotHistoricalSpecies} from '../src/nyc/tree-species/pilot.ts';
import {chooseFamily,FAMILIES,treeRecipe,budgetFor,batchCards} from '../src/nyc/tree-species/recipe.ts';
import {createTreeDetailMaterials,buildTreeDetail,realisticTreeBudget,treeDetailBudget} from '../src/nyc/tree-detail.ts';
import {disposeMaterials} from '../src/nyc/materials.ts';import {disposeGroup} from '../src/nyc/mesh.ts';
import {tileHeight,tileOrigin} from '../src/nyc/model.ts';import {cityStart} from '../src/nyc/site.ts';
const sha=b=>createHash('sha256').update(b).digest('hex');
const read=p=>readFileSync(new URL('../public/nyc-data/'+p,import.meta.url)),manifest=JSON.parse(read('manifest.json'));
const packCache=new Map(),rawAt=id=>{const [p,o,l]=manifest.tiles[id];if(!packCache.has(p))packCache.set(p,read(p));return JSON.parse(gunzipSync(packCache.get(p).subarray(o,o+l)))};
const tile=rawAt('7,4'),origin=tileOrigin('7,4'),focus={x:cityStart.x-origin.x,z:cityStart.z-origin.z};
const signatures=g=>g.children.map(m=>[m.name,Object.fromEntries(Object.entries(m.geometry.attributes).map(([k,v])=>[k,sha(Buffer.from(v.array.buffer,v.array.byteOffset,v.array.byteLength))])),m.geometry.index?sha(Buffer.from(m.geometry.index.array.buffer)):null,m.isInstancedMesh?sha(Buffer.from(m.instanceMatrix.array.buffer)):null,m.instanceColor?sha(Buffer.from(m.instanceColor.array.buffer)):null]);
test('only the twelve exact historical pilot keys qualify across all 334 original tiles and 62,427 DBH triples',()=>{
 let total=0,known=0,other=0;const families={};
 for(const id of Object.keys(manifest.tiles))for(const row of rawAt(id).trees){
  assert.equal(row.length,3);const [x,z,dbh]=row,species=pilotHistoricalSpecies(id,x,z,dbh);total++;
  const f=chooseFamily({seed:((x*73856093)^z)>>>0,historicalSpecies:species});
  if(species){known++;families[f.family]=(families[f.family]??0)+1;assert.equal(f.basis,'historical_species');assert.equal(pilotHistoricalSpecies(id,x,z,dbh+999),null);assert.equal(pilotHistoricalSpecies('8,4',x,z,dbh),null)}
  else{other++;assert.equal(f.basis,'illustrative_borough_mix');assert.notEqual(f.family,'narrow')}
 }
 assert.equal(total,62427);assert.equal(known,12);assert.equal(other,62415);assert.deepEqual(families,{feather:3,upright:4,narrow:3,fan:1,lobed:1});
});
test('original top-down atlas explicitly reverses rows once; complete mip chain protects family cells and alpha coverage',()=>{
 const a=leafAtlas(),m=leafAtlasMipmaps();assert.equal(sha(a.data),'176983d3069cc15404c9d655ac280f9052b167e80fabbb3a5483454cbbb44a00');
 assert.equal(m.length,10);assert.equal(m.reduce((n,l)=>n+l.data.length,0),699052);
 const stride=LEAF_WIDTH*4;for(let y=0;y<LEAF_HEIGHT;y++)assert.deepEqual(m[0].data.subarray(y*stride,(y+1)*stride),a.data.subarray((LEAF_HEIGHT-y-1)*stride,(LEAF_HEIGHT-y)*stride));
 for(let l=0;l<m.length;l++){
  const v=m[l];assert.equal(v.width,Math.max(1,LEAF_WIDTH>>l));assert.equal(v.height,Math.max(1,LEAF_HEIGHT>>l));
  if(l>=6){for(let i=3;i<v.data.length;i+=4)assert.equal(v.data[i],0);continue}
  const n=LEAF_CELL>>l;
  for(let k=0;k<8;k++){let covered=0;const row=Math.floor(k/4),col=k%4;
   for(let y=0;y<n;y++)for(let x=0;x<n;x++){const alpha=v.data[((row*n+y)*v.width+col*n+x)*4+3];if(x===0||y===0||x===n-1||y===n-1)assert.equal(alpha,0);covered+=Number(alpha>=97)}
   if(l<5)assert.ok(Math.abs(covered/n/n-a.coverage[FAMILIES[k]])<.015);
  }
 }
 assert.deepEqual(m.map(l=>sha(l.data)),leafAtlasMipmaps().map(l=>sha(l.data)));
});
test('actual mapped family near group uses same two close draw batches and exact static indexed card geometry, both tiers',()=>{
 const shared=new THREE.MeshStandardMaterial(),m={trunk:shared,foliage:shared,...createTreeDetailMaterials()};assert.equal(m.closeFoliage.map,null);
 const h=(x,z)=>tileHeight(tile,x,z);
 for(const mobile of [false,true]){
  const original=JSON.stringify(tile.trees),b=realisticTreeBudget(mobile),g=buildTreeDetail(tile,m,mobile,h,focus,true);
  const leaves=g.getObjectByName('Nearby alpha-tested leaf sprays'),wood=g.getObjectByName('Nearby textured woody limbs'),n=g.userData.treeFamilyDetail.trees;
  assert.ok(n<=b.trees&&n>0&&leaves.isMesh&&!leaves.isInstancedMesh&&wood.isInstancedMesh);
  assert.equal(leaves.geometry.attributes.position.count,n*b.cards*4);assert.equal(leaves.geometry.index.count,n*b.cards*6);assert.equal(wood.count,n*(3+b.branches*(1+b.twigs)));
  assert.ok(g.children.length<=(mobile?5:6));const idx=leaves.geometry.index.array,p=leaves.geometry.attributes.position,uv=leaves.geometry.attributes.uv;
  for(let k=0;k<n*b.cards;k++){assert.deepEqual([...idx.slice(k*6,k*6+6)],[k*4,k*4+1,k*4+2,k*4,k*4+2,k*4+3]);
   const cell=[Math.floor(uv.getX(k*4)*4),Math.floor(uv.getY(k*4)*2)];
   for(let v=k*4;v<k*4+4;v++){assert.equal(Math.floor(uv.getX(v)*4),cell[0]);assert.equal(Math.floor(uv.getY(v)*2),cell[1]);assert.ok([p.getX(v),p.getY(v),p.getZ(v)].every(Number.isFinite))}
  }
  assert.equal(g.userData.treeFamilyDetail.historicalSamples+g.userData.treeFamilyDetail.illustrativeSamples,n);
  const g2=buildTreeDetail(tile,m,mobile,h,focus,true);assert.deepEqual(signatures(g),signatures(g2));assert.equal(JSON.stringify(tile.trees),original);
  assert.equal(m.closeFoliage.vertexColors,true);assert.equal(m.closeFoliage.transparent,false);assert.equal(m.closeFoliage.depthWrite,true);assert.equal(m.closeFoliage.alphaTest,.38);
  assert.ok(m.closeFoliage.map.isDataTexture);assert.equal(m.closeFoliage.map.flipY,false);assert.equal(m.closeFoliage.map.generateMipmaps,false);assert.equal(m.closeFoliage.map.mipmaps.length,10);
  assert.equal(sha(m.closeFoliage.map.image.data),sha(m.closeFoliage.map.mipmaps[0].data));
  const triangles=g.children.reduce((s,q)=>s+(q.geometry.index?.count??q.geometry.attributes.position.count)/3*(q.isInstancedMesh?q.count:1),0);assert.ok(triangles<=(mobile?30000:100000));
  console.log('actual family near',mobile?'mobile':'desktop',g.userData.treeFamilyDetail,triangles,g.children.length);
  const tex=m.closeFoliage.map;let disposed=0;const listener=()=>disposed++;tex.addEventListener('dispose',listener);disposeGroup(g);disposeGroup(g2);assert.equal(disposed,0);tex.removeEventListener('dispose',listener);
 }
 const tex=m.closeFoliage.map;let disposed=0;tex.addEventListener('dispose',()=>disposed++);disposeMaterials(m);assert.equal(disposed,1);
});
test('ordinary tier remains atlas-free and unavailable atlas falls back to identical existing geometry with no dropped trees',()=>{
 const shared=new THREE.MeshStandardMaterial(),m={trunk:shared,foliage:shared,...createTreeDetailMaterials()},h=(x,z)=>tileHeight(tile,x,z);
 for(const mobile of [false,true]){
  const a=buildTreeDetail(tile,m,mobile,h,focus,false);assert.equal(m.closeFoliage.map,null);m.closeFoliage.userData.treeFamilyUnavailable=true;
  const b=buildTreeDetail(tile,m,mobile,h,focus,true);assert.equal(b.userData.treeFamilyDetail,undefined);assert.equal(m.closeFoliage.map,null);
  assert.deepEqual(signatures(a),signatures(b));assert.ok(a.children.length>0);assert.ok(a.children.find(o=>o.name==='Surveyed trunks and tapered branches').count<=treeDetailBudget(mobile).trees*5);
  disposeGroup(a);disposeGroup(b);
 }
 disposeMaterials(m);
});
test('reviewed recipes deterministic, exact DBH stem anchors and strict close budgets',()=>{
 const species=['honeylocust','Callery pear','ginkgo','pin oak','Japanese zelkova','littleleaf linden',null,'willow oak'],base={x:13,z:21,ground:3.2,dbhIn:18,seed:44123};
 for(const tier of ['close','close-mobile','medium','medium-mobile','far','far-mobile']){
  const budget=budgetFor(tier);for(const historicalSpecies of species)for(const dbhIn of [0,1,8,19,70,120,318]){
   const t={...base,historicalSpecies,dbhIn},a=treeRecipe(t,tier);assert.deepEqual(a,treeRecipe(t,tier));assert.equal(a.tree,t);assert.deepEqual(a.wood[0].a,[t.x,t.ground,t.z]);assert.equal(a.trunkRadius,Math.max(.055,Math.min(.48,dbhIn*.0127)));
   assert.equal(a.wood.length,budget.wood);assert.equal(a.cards.length,budget.cards);assert.equal(a.lobes.length,budget.lobes);assert.ok(a.height>=3&&a.height<=12&&a.radius>=1.4&&a.radius<=5.3);
  }
 }
 const rs=species.map((historicalSpecies,i)=>treeRecipe({...base,x:base.x+i*12,historicalSpecies},'close')),b=batchCards(rs);
 assert.equal(b.cards,1056);assert.equal(b.triangles,2112);assert.equal(b.bytes,198528);assert.throws(()=>batchCards([...rs,rs[0]]),/budget/);
});
