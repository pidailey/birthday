import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as THREE from 'three';
import {openingKind,openingKinds,openingUV,glazing} from '../src/nyc/facade-glazing.ts';
import {buildNearFacade,nearFacadeBudget} from '../src/nyc/near-facade.ts';
import {tileOrigin} from '../src/nyc/model.ts';
import {validateIndex,validateTemplates,validateTileDetail} from '../src/nyc/detail-sidecars.ts';
import {projectEstateSeam} from '../src/nyc/estate-seam.ts';
const read=p=>readFileSync(new URL('../public/nyc-data/'+p,import.meta.url)),detailRead=p=>readFileSync(new URL('../offline/nyc-building-detail/'+p,import.meta.url));
const base=JSON.parse(read('manifest.json')),id='7,4',[pack,offset,len]=base.tiles[id],tile=JSON.parse(gunzipSync(read(pack).subarray(offset,offset+len))),projected=projectEstateSeam(tile),o=tileOrigin(id);
const idx=validateIndex(JSON.parse(detailRead('coverage-manifest.json')),base),r=idx.tiles[id],raw=JSON.parse(gunzipSync(detailRead(r.pack).subarray(r.offset,r.offset+r.length)));
const detail=await validateTileDetail(raw,tile,validateTemplates(JSON.parse(detailRead('facade-templates.json'))));

test('stable window, storefront, lobby, door and transom UV channels are separate and framed in aperture metres',()=>{
 assert.equal(openingKind(false,'lobby'),'window');assert.equal(openingKind(true,'residential'),'window');
 assert.equal(openingKind(true,'storefront'),'storefront');assert.equal(openingKind(true,'lobby'),'lobby');
 assert.equal(openingKind(true,'storefront',true),'door');
 for(let i=0;i<openingKinds.length;i++)for(const u of [0,.19,.73,1])for(const v of [0,.37,1]){
  const q=openingUV(openingKinds[i],u,v);assert.equal(Math.floor(q[0]/2),i);assert.ok(Math.abs(q[0]-i*2-u)<1e-12);assert.equal(q[1],v);
 }
 assert.deepEqual(openingUV('transom',-2,9),[8,1]);
});
test('shared opaque lit and dark TSL glazing uses no texture or transparency and retains weather-controlled light',()=>{
 for(const lit of [false,true]){
  const m=glazing(lit);assert.ok(m.isNodeMaterial&&m.colorNode&&m.roughnessNode);assert.equal(Boolean(m.emissiveNode),lit);
  assert.equal(m.transparent,false);assert.equal(m.depthWrite,true);assert.equal(m.map,null);assert.equal(m.normalMap,null);assert.equal(m.roughnessMap,null);
  m.emissiveIntensity=.53;assert.equal(m.emissiveIntensity,.53);m.dispose();
 }
});
const palettes=['closeBrick','closeBrick2','closeStone','closeTrim','closeMetal','closeGlass','closeLit','closeRecess','closeWood','closeAshlar','closeConcrete'];
const materials=Object.fromEntries(palettes.map(k=>[k,new THREE.MeshStandardMaterial({vertexColors:true})]));
function paneStats(group){
 const n=Object.fromEntries(openingKinds.map(k=>[k,0]));
 for(const k of ['closeGlass','closeLit']){
  const mesh=group.children.find(m=>m.material===materials[k]);if(!mesh)continue;
  const pos=mesh.geometry.attributes.position,uv=mesh.geometry.attributes.uv;assert.equal(pos.count%3,0);assert.equal(pos.count,uv.count);
  for(let i=0;i<pos.count;i+=3){
   const code=Math.floor(uv.getX(i)/2);assert.ok(code>=0&&code<openingKinds.length);n[openingKinds[code]]++;
   for(let j=i;j<i+3;j++){assert.equal(Math.floor(uv.getX(j)/2),code);assert.ok(uv.getX(j)-code*2>=0&&uv.getX(j)-code*2<=1);assert.ok(uv.getY(j)>=0&&uv.getY(j)<=1)}
   assert.ok(pos.array.slice(i*3,i*3+9).every(Number.isFinite));
  }
 }
 return n;
}
test('actual validated Manhattan sidecar emits separate complete opaque opening profiles at bounded desktop and mobile costs',()=>{
 const foci=[[3786.428137,2271.548686],[3778.878531,2273.134186],[3780.026018,2199.351775],[3832.633094,2278.007929]];
 for(const mobile of [false,true]){
  const aggregate=Object.fromEntries(openingKinds.map(k=>[k,0]));
  for(const [x,z] of foci){
   const focus={x:x-o.x,z:z-o.z},f=buildNearFacade(projected,materials,mobile,focus,detail),again=buildNearFacade(projected,materials,mobile,focus,detail);
   assert.ok(f.userData.triangles<=nearFacadeBudget(mobile).triangles&&f.children.length<=11);
   if(mobile&&x===foci[0][0]&&z===foci[0][1]){
    // At this actual corner, the nearest qualified frontage is now a stable
    // illustrated shop, not a new administrative-use appearance. The compact
    // geometry may not change even after the sidecar becomes available.
    assert.equal(f.userData.sidecarQualifiedEdges,0);
    const cold=buildNearFacade(projected,materials,mobile,focus);
    try{
     assert.equal(cold.userData.shops,f.userData.shops);assert.ok(f.userData.shops>0);
     assert.equal(cold.userData.triangles,f.userData.triangles);
     assert.deepEqual(cold.children.map(m=>m.name),f.children.map(m=>m.name));
     assert.deepEqual(paneStats(cold),paneStats(f));
     for(let i=0;i<f.children.length;i++)for(const k of ['position','uv','roomLayout']){
      assert.deepEqual(cold.children[i].geometry.attributes[k]?.array,f.children[i].geometry.attributes[k]?.array);
     }
    }finally{cold.traverse(m=>m.geometry?.dispose())}
   }else assert.ok(f.userData.sidecarQualifiedEdges>0);
   const n=paneStats(f);assert.deepEqual(n,paneStats(again));for(const k of openingKinds)aggregate[k]+=n[k];
   assert.deepEqual(f.children.map(m=>m.geometry.attributes.position.array),again.children.map(m=>m.geometry.attributes.position.array));
   for(const g of [f,again])for(const m of g.children)m.geometry.dispose();
  }
  assert.ok(aggregate.window>0&&aggregate.storefront>0&&aggregate.door>0&&aggregate.transom>0,JSON.stringify(aggregate));
  console.log('actual opening triangles',mobile?'mobile':'desktop',aggregate);
 }
});
