import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gunzipSync} from 'node:zlib';
import * as THREE from 'three';
import {buildTileGeometry,disposeGroup} from '../src/nyc/mesh.ts';
import {buildNearFacade} from '../src/nyc/near-facade.ts';
import {buildFacadeDetail} from '../src/nyc/facade-detail.ts';
import {originalRoofWallTop,residentOriginalRoof} from '../src/nyc/facade-architecture/original-roof-owner.ts';
import {cityBuildingProfile} from '../src/nyc/facade-architecture/city-building-profile.ts';
import {planOriginalFacade} from '../src/nyc/facade-architecture/regenerated-building.ts';
const read=n=>readFileSync(new URL('../public/nyc-data/'+n,import.meta.url)),manifest=JSON.parse(read('manifest.json'));
const actual=[['15,-3',1044716,'parapet'],['17,-16',1061976,'hip'],['5,14',1086292,'sawtooth'],['7,9',1001244,'setback']];
const material=new THREE.MeshBasicMaterial({vertexColors:true}),mats=new Proxy({}, {get:()=>material});
const key=t=>t.map(p=>p.map(Math.fround).join(',')).sort().join('|');
const triangles=mesh=>{const p=mesh.geometry.attributes.position,keys=[];for(let i=0;i<p.count;i+=3)keys.push(key([i,i+1,i+2].map(k=>[p.getX(k),p.getY(k),p.getZ(k)])));return keys};
function tile(id,bin){
  const [file,off,len]=manifest.tiles[id],t=JSON.parse(gunzipSync(read(file).subarray(off,off+len))),b=t.b.find(b=>b[3]===bin);assert.ok(b);
  return {...t,b:[b],land:[],coast:[],roads:[],walk:[],path:[],parks:[],centers:[],bridges:[],trees:[]};
}
test('actual original cap fully replaces old flat cap, lower wall and cornice meet exact seam',()=>{
  for(const [id,bin,kind] of actual){
    const t=tile(id,bin),b=t.b[0],before=JSON.stringify(t),r=residentOriginalRoof(b,'unmatched');
    assert.equal(r.kind,kind);
    for(const mobile of [true,false]){
      const g=buildTileGeometry(t,mats,mobile);assert.deepEqual(g.userData.originalRoof,{parts:1,triangles:r.near.length,generated:true});
      const upper=g.children.filter(m=>m.name==='Measured-height building massing tops'||m.name.startsWith('Original generated roof'));
      const actualKeys=upper.flatMap(triangles).sort(),expectedKeys=r.near.map(t=>key(t.p)).sort();
      assert.deepEqual(actualKeys,expectedKeys,'one complete mutually exclusive roof family');
      for(const mesh of g.children.filter(m=>m.name==='Original building cornice bands'||m.name.startsWith('Original ')&&m.name.endsWith(' building facades'))){
        const ys=mesh.geometry.attributes.position.array.filter((_,i)=>i%3===1);assert.ok(Math.max(...ys)<=Math.fround(r.wallTop)+.0001);
      }
      const lower=planOriginalFacade(b,cityBuildingProfile(b),{wallTopM:originalRoofWallTop(b)});
      assert.equal(lower.rows.top,r.wallTop);
      assert.equal(JSON.stringify(t),before);
      disposeGroup(g);
    }
  }
});
test('legacy detailed path clips only generated building walls, trims & near detail at seam',()=>{
  for(const [id,bin] of actual){
    const t=tile(id,bin),b=t.b[0],r=residentOriginalRoof(b,'unmatched'),[x,z]=b[5][0],focus={x:x/10-2,z:z/10-2};
    for(const mobile of [true,false]){
      const near=buildNearFacade(t,mats,mobile,focus);
      for(const mesh of near.children){
        const p=mesh.geometry.attributes.position;
        for(let i=0;i<p.count;i++)assert.ok(p.getY(i)<=r.wallTop+.0002,'near above roof seam');
      }
      const relief=buildFacadeDetail(t,mats,mobile,focus);
      for(const mesh of relief.children)for(let i=0;i<mesh.count;i++){
        const mat=new THREE.Matrix4();mesh.getMatrixAt(i,mat);
        const pt=new THREE.Vector3(),q=new THREE.Quaternion(),scale=new THREE.Vector3();mat.decompose(pt,q,scale);
        assert.ok(pt.y+scale.y*.5<=r.wallTop+.0002,'legacy trim above roof seam');
      }
      near.traverse(m=>m.geometry?.dispose());relief.traverse(m=>m.geometry?.dispose());
    }
  }
});
test('source-owned exact BINs remain outside generated fallback, including newly pinned Empire',()=>{
  for(const [id,bin] of [['10,1',1015862],['10,2',1016278],['8,4',1082668],['7,4',1011753],['15,-7',1046980]]){
    const t=tile(id,bin),b=t.b[0];assert.equal(residentOriginalRoof(b,'unmatched'),null);assert.equal(originalRoofWallTop(b),undefined);
    const g=buildTileGeometry(t,mats,false);assert.equal(g.userData.originalRoof,undefined);assert.ok(!g.children.some(m=>m.name.startsWith('Original generated roof')));disposeGroup(g);
  }
});
