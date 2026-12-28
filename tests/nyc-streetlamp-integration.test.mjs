import {test} from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'fs';import {gunzipSync} from 'zlib';import * as T from 'three';
import {buildStreetDetail} from '../src/nyc/street-detail.ts';
import {tileOrigin,tileHeight} from '../src/nyc/model.ts';
import {projectEstateSeam} from '../src/nyc/estate-seam.ts';import {estateToCity} from '../src/nyc/site.ts';
import {createOctagonalSurfaceMaterials,admitOctagonalLamps,octagonalPlacement} from '../src/nyc/street-furniture/octagonal-lamp.ts';
import {OCTAGONAL_DIMENSIONS,octagonalEmitterCells} from '../src/nyc/street-furniture/octagonal-lamp-geometry.ts';
import {replaceStreetLamps} from '../src/nyc/street-furniture/lamp-replacement.ts';
import {worldPoint,createFurniturePlacement} from '../src/nyc/street-furniture/placement.ts';
import {reflectCitySurfaces} from '../src/nyc/weather.ts';
import {StreetSpace} from '../src/nyc/clearance.ts';import {buildTileGeometry,disposeGroup} from '../src/nyc/mesh.ts';
const read=f=>readFileSync(new URL('../public/nyc-data/'+f,import.meta.url)),map=JSON.parse(read('manifest.json')).tiles;
const raw=id=>{const [p,s,n]=map[id];return JSON.parse(gunzipSync(read(p).subarray(s,s+n)))};
const near=(a,b,lim=.0001)=>assert.ok(Math.abs(a-b)<lim,a+' vs '+b);
function count(g){let tris=0,draws=0;g.traverse(x=>{if(x.isMesh){const geom=x.geometry;assert.ok(geom.attributes.position.array.every(Number.isFinite));tris+=(geom.index?.count??geom.attributes.position.count)/3*(x.isInstancedMesh?x.count:1);draws++}});return{tris,draws}}
function mkMats(){const day=new T.MeshStandardMaterial({vertexColors:true}),glow=new T.MeshBasicMaterial({visible:false}),pool=new T.MeshBasicMaterial({visible:false,transparent:true}),s=createOctagonalSurfaceMaterials();
  return {plain:{streetLampGlow:glow,streetLightPool:pool,streetDetail:day},upgrade:{streetLampGlow:glow,streetLightPool:pool,streetDetail:day,streetLampGalvanized:s.galvanized,streetLampHousing:s.housing,streetLampOptic:s.optic}};
}
function fixture(id){
  const r=raw(id),tile=projectEstateSeam(r),before=JSON.stringify(tile),origin=tileOrigin(id),space=new StreetSpace(),[ix,iz]=id.split(',').map(Number),st=new T.MeshStandardMaterial();
  for(let x=-1;x<=1;x++)for(let z=-1;z<=1;z++){const a=(ix+x)+','+(iz+z);if(map[a])space.add(projectEstateSeam(raw(a)))}
  const base=buildTileGeometry(tile,new Proxy({},{get:()=>st}),false,r);
  const h=(x,z)=>tileHeight(tile,x,z),gate=estateToCity(18,37);
  return{tile,before,space,base,h,gate:{x:gate.x-origin.x,z:gate.z-origin.z},close(){assert.equal(JSON.stringify(tile),before);disposeGroup(base);st.dispose()}};
}

test('replace only proved spans atomically, rejecting conflicting envelopes, missing materials and triangle overflow',()=>{
  const m=mkMats(),old=new T.Vector3(),p={x:1,z:1,dx:1,dz:0},shape=octagonalPlacement();
  const glow={x:1,y:8,z:1,angle:0,width:.16,length:.23};
  const [admitted]=admitOctagonalLamps([{kind:'streetlight',pose:p}],{site:()=>true,neighbors:()=>true,groundAt:()=>0});
  const span={recordIndex:0,lampIndex:0,start:90,end:90+120*9,legacyLOD:'medium',admitted};
  const records=[{kind:'streetlight',pose:p,placement:shape}];
  const mk=cap=>({positions:Array.from({length:140*9},(_,i)=>i*.0001),colors:Array.from({length:140*9},(_,i)=>i*.0002),cap});
  for(const [pen,mats,rs] of [[mk(140),m.upgrade,records],[mk(500),m.plain,records],[mk(500),m.upgrade,[...records,{kind:'sign',pose:{...p,z:3},placement:shape}]]]){
    const pos=pen.positions.slice(),col=pen.colors.slice(),result=replaceStreetLamps(pen,[span],rs,[glow],mats);
    assert.equal(result.plans.length,0);assert.deepEqual(pos,pen.positions);assert.deepEqual(col,pen.colors);assert.deepEqual(result.pools,[glow]);
  }
  const pen=mk(500),p0=pen.positions.slice(),c0=pen.colors.slice(),result=replaceStreetLamps(pen,[span],records,[glow],m.upgrade);
  assert.equal(result.plans.length,1);assert.equal(result.plans[0].lod,'medium');assert.equal(result.glows.length,2);assert.equal(result.pools.length,1);
  assert.deepEqual(pen.positions,[...p0.slice(0,span.start),...p0.slice(span.end)]);
  assert.deepEqual(pen.colors,[...c0.slice(0,span.start),...c0.slice(span.end)]);
  old.setFromMatrixPosition(admitted.matrix);near(old.x,1);
  assert.equal(count(result.lamps).tris,352);disposeGroup(result.lamps);for(const mat of new Set(Object.values(m.upgrade)))mat.dispose();
});

test('all canonical anchors and other emitted tile vertices/colours exact; replacement within old triangle allowance',()=>{
  const m=mkMats();let offered=0,adopted=0,detailed=0,reduced=0,fallback=0,dmax=0,mmax=0;
  const buffers=g=>g.getObjectByName('Original curb and street furniture, illustrative').geometry.attributes;
  let sibling;
  for(const [id,focus]of [['7,4',null],['7,4',{x:250,z:260}],['8,3',{x:260,z:250}],['10,1',{x:260,z:250}]]){
    const q=fixture(id);
    for(const mobile of [false,true]){
      const at=focus??q.gate,localOld=q.space.local(id);
      const base=buildStreetDetail(q.tile,m.plain,mobile,q.h,at,localOld,q.base),ref=base.userData.streetFurniture,oldReservations=q.space.report(),localNew=q.space.local(id);
      const result=buildStreetDetail(q.tile,m.upgrade,mobile,q.h,at,localNew,q.base),info=result.userData.streetFurniture,plans=result.userData.octagonalStreetlights??[];
      assert.deepEqual(info,ref,'original records, positions, reservations, order and counts unchanged');
      // The number of rejected/accepted reservations is also unchanged.
      assert.deepEqual(q.space.report(),oldReservations);
      const a=buffers(base),b=buffers(result),p=a.position.array,c=a.color.array;
      // Proven exact removal, not a coincidental total triangle count.
      const keep=(arr)=>{const out=[];let i=0;for(const s of [...plans].sort((a,b)=>a.start-b.start)){out.push(...arr.slice(i,s.start));i=s.end}out.push(...arr.slice(i));return new Float32Array(out)};
      assert.deepEqual(b.position.array,keep(p));assert.deepEqual(b.color.array,keep(c));
      for(const other of ['treeBases','streetSurface','surfaceClearance','crossings'])assert.deepEqual(result.userData[other],base.userData[other]);
      const fit=createFurniturePlacement(q.tile,tileOrigin(id),q.h),glow=result.getObjectByName('Illustrative street lamp glow'),pools=result.getObjectByName('Illustrative near-street lamp pools'),oldPools=base.getObjectByName('Illustrative near-street lamp pools');
      const expectedCells=info.lamps+plans.reduce((n,v)=>n+v.nightCells-1,0);
      assert.equal(glow.count,expectedCells);assert.equal(pools.count,ref.lamps);
      assert.equal(glow.material,m.plain.streetLampGlow);assert.equal(pools.material,m.plain.streetLightPool);
      const matrix=new T.Matrix4(),prior=new T.Matrix4(),position=new T.Vector3();
      for(let i=0;i<pools.count;i++){
        const plan=plans.find(p=>p.lampIndex===i);pools.getMatrixAt(i,matrix);oldPools.getMatrixAt(i,prior);
        if(!plan){assert.deepEqual(matrix.elements,prior.elements);continue}
        const record=info.records[plan.recordIndex];assert.equal(record.kind,'streetlight');assert.ok(fit(record.pose,plan.placement));
        assert.deepEqual(record.placement.ground,plan.placement.ground,'same physical reservation');
        const center=worldPoint(record.pose,0,OCTAGONAL_DIMENSIONS.armZ+.286);position.setFromMatrixPosition(matrix);
        near(position.x,center.x);near(position.z,center.z);assert.equal(plan.nightCells,octagonalEmitterCells(plan.lod).length);
        if(plan.lod==='near')detailed++;else reduced++;
      }
      const stats=count(result);if(mobile)mmax=Math.max(mmax,stats.tris);else dmax=Math.max(dmax,stats.tris);
      assert.ok(stats.tris<=(mobile?5400:10800)&&stats.draws<=6);
      const batch=result.getObjectByName('Illustrative NYC octagonal streetlights');
      if(plans.length){
        assert.equal(batch.children.length,3);assert.equal(count(batch).tris,plans.reduce((n,v)=>n+v.triangles,0));
        assert.equal(batch.children[0].material,m.upgrade.streetLampGalvanized);assert.equal(batch.children[2].material,m.upgrade.streetLampOptic);
        let disposed=0;for(const x of batch.children)x.geometry.addEventListener('dispose',()=>disposed++);
        let matDisposals=0;const fm=()=>matDisposals++;m.upgrade.streetLampGalvanized.addEventListener('dispose',fm);
        if(sibling)for(const [i,x] of batch.children.entries())assert.notEqual(x.geometry,sibling[i]);
        sibling=batch.children.map(v=>v.geometry);
        disposeGroup(result);assert.equal(disposed,3);assert.equal(matDisposals,0);m.upgrade.streetLampGalvanized.removeEventListener('dispose',fm);
      }else disposeGroup(result);
      offered+=ref.lamps;adopted+=plans.length;fallback+=ref.lamps-plans.length;disposeGroup(base);
    }
    q.close();
  }
  for(const mat of new Set(Object.values(m.upgrade)))mat.dispose();
  assert.ok(adopted>15&&detailed>0&&reduced>0&&fallback>0&&adopted+fallback===offered);
  console.log('integrated fixture observations:',{offered,adopted,detailed,reduced,fallback,desktopTrianglesMax:dmax,mobileTrianglesMax:mmax,drawsMax:6});
});

test('new alloys and dielectric lens use the existing shared weather sky probe',()=>{
  const m=mkMats().upgrade,material=new T.MeshStandardMaterial(),tex=new T.Texture();
  const mats={...m,...Object.fromEntries('brick brick2 stone stone2 glass glass2 closeGlass closeLit water road walkway driveway'.split(' ').map(key=>[key,material]))};
  reflectCitySurfaces(mats,tex,.84,.72,.5);
  for(const key of ['streetLampGalvanized','streetLampHousing','streetLampOptic']){
    assert.equal(m[key].envMap,tex);near(m[key].envMapRotation.y,.72);near(m[key].envMapIntensity,.84*.75);
  }
  reflectCitySurfaces(mats,null,.13,0,0);
  for(const key of ['streetLampGalvanized','streetLampHousing','streetLampOptic']){
    assert.equal(m[key].envMap,tex);near(m[key].envMapRotation.y,0);near(m[key].envMapIntensity,.13*.75);
  }
  assert.equal(m.streetLampGlow.visible,false);assert.equal(m.streetLightPool.visible,false);
  for(const ma of new Set(Object.values(mats)))ma.dispose();tex.dispose();
});

test('expanded-arm clearance rejects eligible legacy anchors on an occupied-area callback without changing original placements',()=>{
  // Model the existing fleet query accepting small original reservations
  // but rejecting the larger overhang disk. The small original props should
  // still be emitted, rather than silently displaced to a new anchor.
  const q=fixture('7,4'),m=mkMats(),allowSmall=(_x,_z,r)=>r<.85;
  const before=buildStreetDetail(q.tile,m.plain,false,q.h,q.gate,q.space.local('7,4',allowSmall),q.base);
  const after=buildStreetDetail(q.tile,m.upgrade,false,q.h,q.gate,q.space.local('7,4',allowSmall),q.base);
  assert.ok(before.userData.streetFurniture.lamps>0);assert.deepEqual(after.userData.streetFurniture,before.userData.streetFurniture);
  assert.equal(after.userData.octagonalStreetlights,undefined);assert.deepEqual(count(after),count(before));
  disposeGroup(before);disposeGroup(after);q.close();for(const mat of new Set(Object.values(m.upgrade)))mat.dispose();
});
