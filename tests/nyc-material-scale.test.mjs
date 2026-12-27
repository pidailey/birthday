import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as THREE from 'three';
import {MATERIAL_SPAN_METRES,concretePavementUV,applyConcreteApproachUV} from '../src/nyc/material-scale.ts';
import {buildTileGeometry} from '../src/nyc/mesh.ts';
import {buildNearFacade} from '../src/nyc/near-facade.ts';
import {projectEstateSeam} from '../src/nyc/estate-seam.ts';
import {tileOrigin} from '../src/nyc/model.ts';
import {estateToCity} from '../src/nyc/site.ts';
import {createGateApproachMesh} from '../src/nyc/gate-approach-mesh.ts';
import {validateIndex,validateTemplates,validateTileDetail} from '../src/nyc/detail-sidecars.ts';

const close=(a,b,eps=1e-3)=>assert.ok(Math.abs(a-b)<eps,`${a} != ${b}`);
const read=p=>readFileSync(new URL('../public/nyc-data/'+p,import.meta.url)),off=p=>readFileSync(new URL('../offline/nyc-building-detail/'+p,import.meta.url));
const manifest=JSON.parse(read('manifest.json'));
const rawAt=id=>{const [name,offset,len]=manifest.tiles[id];return JSON.parse(gunzipSync(read(name).subarray(offset,offset+len)))};
const mat=new THREE.MeshStandardMaterial({vertexColors:true,side:THREE.DoubleSide}),materials=new Proxy({},{get:()=>mat});
test('verified existing CC0 source spans are metric, with no tile boundary phase change',()=>{
 assert.deepEqual(MATERIAL_SPAN_METRES,{redBrick:1.4,brownBrick:1,concretePavement:1.8});
 const a=tileOrigin('7,4'),b=tileOrigin('8,4'),z=a.z+128.7;
 assert.deepEqual(concretePavementUV(a.x+512,z),concretePavementUV(b.x,z));
 const p=concretePavementUV(3834.2,2280.5),q=concretePavementUV(3836,2282.3);
 close(q[0]-p[0],1,1e-10);close(q[1]-p[1],1,1e-10);
});
test('actual adjacent Manhattan sidewalk/path meshes have continuous world-phase concrete UVs; road stays at original 5m',()=>{
 let paths=0,sidewalks=0,edges=0;
 for(const id of ['7,4','7,3','8,4','8,3']){
  const raw=rawAt(id),tile=projectEstateSeam(raw),o=tileOrigin(id),g=buildTileGeometry(tile,materials,false,raw);
  for(const name of ['Mapped paths','Illustrative sidewalk strips','Recorded streets']){
   const m=g.getObjectByName(name);if(!m)continue;
   if(name==='Mapped paths')paths++;if(name==='Illustrative sidewalk strips')sidewalks++;
   const p=m.geometry.attributes.position,u=m.geometry.attributes.uv;assert.equal(p.count,u.count);
   for(let i=0;i<p.count;i++){
    const x=p.getX(i),z=p.getZ(i);
    const [a,b]=name==='Recorded streets'?[x/5,z/5]:concretePavementUV(o.x+x,o.z+z);
    close(u.getX(i),a);close(u.getY(i),b);
    if(name==='Illustrative sidewalk strips'&&(Math.abs(x)<.001||Math.abs(x-512)<.001||Math.abs(z)<.001||Math.abs(z-512)<.001))edges++;
   }
  }g.traverse(o=>{if(o.isMesh)o.geometry.dispose()})
 }
 assert.ok(paths>0&&sidewalks===4&&edges>0);console.log('actual adjacent sidewalk edge vertices',edges);
});
test('actual fictional gate approach geometry gets city concrete texture phase without changing its shape',()=>{
 const m=createGateApproachMesh(mat),p=m.geometry.attributes.position,u=m.geometry.attributes.uv;
 const oldPositions=Float32Array.from(p.array),oldTransform=m.position.toArray();
 applyConcreteApproachUV(m);
 for(let i=0;i<p.count;i++){
   const city=estateToCity(18+p.getX(i)+m.position.x,5+p.getZ(i)+m.position.z),expected=concretePavementUV(city.x,city.z);
   close(u.getX(i),expected[0]);close(u.getY(i),expected[1]);
 }
 assert.deepEqual(p.array,oldPositions);assert.deepEqual(m.position.toArray(),oldTransform);m.geometry.dispose();
});
test('actual qualified near red and brown brick faces match independent source spans at both tiers',async()=>{
 const id='7,4',raw=rawAt(id),tile=projectEstateSeam(raw),idx=validateIndex(JSON.parse(off('coverage-manifest.json')),manifest),r=idx.tiles[id],detail=await validateTileDetail(JSON.parse(gunzipSync(off(r.pack).subarray(r.offset,r.offset+r.length))),raw,validateTemplates(JSON.parse(off('facade-templates.json')))),o=tileOrigin(id);
 const foci=[[3786.428137,2271.548686],[3778.878531,2273.134186],[3780.026018,2199.351775],[3832.633094,2278.007929],[3820,2330],[3800,2340]];
 for(const mobile of [false,true]){
  const count=[0,0];
  for(const [x,z] of foci){
   const g=buildNearFacade(tile,materials,mobile,{x:x-o.x,z:z-o.z},detail);
   for(const [j,key,scale] of [[0,'closeBrick',1.4],[1,'closeBrick2',1]]){
    const mesh=g.getObjectByName('Recessed original facade '+key);if(!mesh)continue;
    const p=mesh.geometry.attributes.position,uv=mesh.geometry.attributes.uv;
    for(let i=0;i<p.count;i+=3)for(const [a,b] of [[0,1],[1,2],[0,2]]){
     const d=Math.hypot(p.getX(i+a)-p.getX(i+b),p.getY(i+a)-p.getY(i+b),p.getZ(i+a)-p.getZ(i+b));
     const u=Math.hypot(uv.getX(i+a)-uv.getX(i+b),uv.getY(i+a)-uv.getY(i+b))*scale;
     close(d,u,.00015);count[j]++;
    }
   }g.traverse(o=>{if(o.isMesh)o.geometry.dispose()})
  }
  assert.ok(count.every(n=>n>0));console.log('source-spanned brick face edges',mobile?'mobile':'desktop',count);
 }
});
