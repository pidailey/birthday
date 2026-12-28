import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {gunzipSync} from 'node:zlib';
import * as THREE from 'three';
import {BuildingOverview,readOverview} from '../src/nyc/building-overview.ts';
import {footprintGeometry,readFootprintPack} from '../src/nyc/building-overview-geometry.ts';
import {residentOriginalRoof} from '../src/nyc/facade-architecture/original-roof-owner.ts';
import {empireFarSource,graceFarSource} from '../src/nyc/historical-crown.ts';
import {stableTileResidency} from '../src/nyc/detail-priority.ts';
import {projectEstateSeam} from '../src/nyc/estate-seam.ts';
import {compileOverview} from '../scripts/build-nyc-building-overview.mjs';
import catalog from '../src/nyc/building-overview-index.json' with {type:'json'};
const url=s=>new URL('../'+s,import.meta.url),buf=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength),
  manifestBytes=readFileSync(url('public/nyc-data/manifest.json')),m=JSON.parse(manifestBytes),disk=n=>readFileSync(url('public/nyc-hlod/'+n)),
  digest=b=>createHash('sha256').update(b).digest('hex');
const view={x:1,z:0,scale:1.3,horizontalScale:.9};
test('all 45,168 building parts, including low roofs, courtyards and owner-crossing rings, have real plot-level far massing',()=>{
  let parts=0,points=0,holes=0,below=0,crossing=0,byteTotal=0,triangles=0,shapedCount=0,shapeVertices=0,shapeTriangles=0;const seen=new Set();
  for(const [name,r] of Object.entries(catalog.packs)){
    const raw=gunzipSync(disk(r.file)),basePack=readFileSync(url('public/nyc-data/'+name));
    for(const t of readFootprintPack(buf(raw),m,name)){
      assert.ok(!seen.has(t.id));seen.add(t.id);
      const [,off,len]=m.tiles[t.id],source=projectEstateSeam(JSON.parse(gunzipSync(basePack.subarray(off,off+len))));
      const geo=footprintGeometry(t),p=geo.attributes.position.array,idx=geo.index.array;
      byteTotal+=p.byteLength+geo.attributes.color.array.byteLength+idx.byteLength;triangles+=idx.length/3;
      const empire=t.id==='10,1'?empireFarSource():t.id==='10,4'?graceFarSource():undefined;
      const target=t.id==='10,1'?159:216,removed=t.id==='10,1'?24:90;
      let vi=0,partIndex=0,sv=0,ii=0;
      for(const b of source.b){
        const [height,base,,,,poly]=b,plan=residentOriginalRoof(b,"unmatched"),shape=plan?.far;
        const replaced=empire&&partIndex===target;partIndex++;
        parts++;if(height<550)below++;holes+=poly.length-1;
        const rings=[];
        for(const [k,ring] of poly.entries()){
          const pts=[];for(let i=0;i<ring.length;i+=2)pts.push([ring[i],ring[i+1]]);
          if(pts.length>3&&String(pts[0])===String(pts.at(-1)))pts.pop();
          const area=pts.reduce((n,[x,z],i)=>n+x*pts[(i+1)%pts.length][1]-z*pts[(i+1)%pts.length][0],0);
          if((area<0)!==(k>0))pts.reverse();
          rings.push(pts.map(([x,z])=>new THREE.Vector2(x,z)));
          for(const [x,z] of pts){
            const j=vi*6,y=replaced?empire.wallTop:shape?plan.wallTop:(base+height)/10;
            assert.deepEqual(Array.from(p.slice(j,j+6)),[x/10,(base-8)/10,z/10,x/10,y,z/10].map(Math.fround));
            if(x<0||x>5120||z<0||z>5120)crossing++;
            vi++;points++;
          }
          ii+=pts.length*6;
        }
        if(shape){
          shapedCount++;
          const verts=[],faces=[],map=new Map();
          for(const tri of shape)for(const q of tri.p){const k=q.join(',');if(!map.has(k)){map.set(k,verts.length);verts.push(q)}faces.push(map.get(k))}
          const start=t.points*2+sv;
          assert.deepEqual(Array.from(p.slice(start*3,(start+verts.length)*3)),verts.flat().map(Math.fround));
          assert.deepEqual(Array.from(idx.slice(ii,ii+faces.length)),faces.map(v=>v+start));
          sv+=verts.length;ii+=faces.length;shapeVertices+=verts.length;shapeTriangles+=faces.length/3;
        }else if(!replaced)ii+=THREE.ShapeUtils.triangulateShape(rings[0],rings.slice(1)).length*3;
      }
      assert.equal(vi,t.points);assert.equal(sv,t.shapeVertices);
      if(empire){
        assert.equal(geo.attributes.position.count,vi*2+sv+empire.vertices.length);
        assert.deepEqual(Array.from(p.slice((vi*2+sv)*3)),empire.vertices.flat().map(Math.fround));
        assert.deepEqual(Array.from(idx.slice(-empire.triangles.length*3)),empire.triangles.flat().map(i=>i+vi*2+sv));
        assert.equal(idx.length,t.points*6+t.roofIndices+t.shapeIndices-removed+empire.triangles.length*3);
      }else {assert.equal(geo.attributes.position.count,vi*2+sv);assert.equal(idx.length,ii)}
      for(let i=0;i<idx.length;i++)assert.ok(idx[i]<geo.attributes.position.count);
      geo.dispose();
    }
  }
  assert.equal(parts,m.stats.building_parts);assert.equal(parts,45168);assert.equal(seen.size,279);
  assert.equal(parts-Object.values(m.skyline).reduce((n,rows)=>n+rows.length,0),42495);
  // Four cut-off-adjacent source heights round to 55.0m in the decimetre packs.
  assert.equal(below,42491);assert.ok(holes>=1000&&crossing>0&&points>380000);
  assert.ok(byteTotal<22*1024*1024);assert.ok(triangles<1300000);assert.equal(shapedCount,1524);assert.equal(shapeTriangles,31758);console.log({parts,points,shapedCount,shapeVertices,shapeTriangles,byteTotal,triangles})
});
test('baked HLOD, layout bindings and all 15 bounded packs reproduce byte-for-byte without network',()=>{
  assert.equal(catalog.version,3);assert.equal(digest(manifestBytes),catalog.sourceManifestSha256);
  assert.equal(digest(JSON.stringify(m)),catalog.canonicalSha256);
  const files=compileOverview();for(const [f,b] of files)assert.deepEqual(readFileSync(url(f)),b);
  assert.equal(files.size,16);
  const refs=Object.values(catalog.packs);assert.ok(refs.every(r=>r.bytes<450000&&r.raw<=1500000));
  // NYH3 adds exact BIN/year and ring orientation to preserve resident windows;
  // +183,834 B versus NYH2 with no extra requests, no silhouette/mesh growth.
  assert.equal(refs.reduce((a,r)=>a+r.bytes,0),2253949);
  assert.ok(refs.reduce((a,r)=>a+r.bytes,0)<2.25*1024*1024);
});
test('stage correct footprints once, keep live owners hidden across swaps, and release all geometry',async()=>{
  const root=new THREE.Group(),far=new THREE.MeshStandardMaterial(),owned=new Set(['7,4']),seen=new Set(),requests=[],release=[];
  const state=new BuildingOverview(root,far,{position:()=>({x:3778,z:2241}),view:()=>view,resident:id=>owned.has(id),cover:id=>{assert.ok(!seen.has(id));seen.add(id)}});
  let yields=0;
  const opts={base:'https://fixture.invalid/',frame:async()=>{yields++},now:()=>0,request:async u=>{
    const name=new URL(u).pathname.slice(1);requests.push(name);return new Response(disk(name));
  }};
  assert.equal(state.start(m,opts),state.start(m,opts));await state.start(m,opts);
  const byId=id=>root.children[0].getObjectByName('Manhattan footprint HLOD '+id);
  assert.equal(requests[0],catalog.packs[m.tiles['7,4'][0]].file);assert.equal(new Set(requests).size,15);assert.equal(requests.length,15);
  assert.deepEqual(state.status(),{buildingOverview:'ready',overviewTiles:279,overviewParts:45168,overviewFailedPacks:0});
  assert.equal(seen.size,279);assert.ok(yields>=69);assert.equal(byId('7,4').visible,false);
  state.setLoaded('7,4',false);assert.equal(byId('7,4').visible,true);
  const owner='7,3',mesh=byId(owner),g=mesh.geometry;assert.equal(mesh.visible,true);
  for(let n=0;n<30;n++){state.setLoaded(owner,true);assert.equal(mesh.visible,false);state.setLoaded(owner,false);assert.equal(mesh.visible,true);assert.equal(mesh.geometry,g)}
  assert.ok(mesh.frustumCulled);assert.equal(mesh.castShadow,false);assert.equal(mesh.receiveShadow,false);
  root.traverse(o=>{if(o.isMesh)o.geometry.addEventListener('dispose',()=>release.push(o))});
  state.dispose();state.dispose();assert.equal(release.length,279);assert.equal(root.children.length,0);far.dispose();
});
test('bad revision or failed pack never displaces base fallback, retry capped & dispose cancels in flight',async()=>{
  const far=new THREE.MeshStandardMaterial(),hooks={position:()=>({x:0,z:0}),view:()=>view,resident:()=>false,cover:()=>assert.fail('bad data replaced fallback')};
  const create=()=>new BuildingOverview(new THREE.Group(),far,hooks);
  let count=0;const bad={request:async()=>{count++;return new Response('wrong')},base:'https://fixture.invalid/',frame:async()=>{}};
  const stale=create();await stale.start({...m,stats:{}},bad);assert.equal(count,0);assert.equal(stale.status().buildingOverview,'fallback');stale.dispose();
  const allbad=create();await allbad.start(m,bad);assert.equal(count,30);assert.equal(allbad.status().overviewFailedPacks,15);assert.equal(allbad.status().overviewTiles,0);allbad.dispose();
  const pending=create();let signal;const started=Promise.withResolvers();
  const job=pending.start(m,{...bad,request:(_url,init)=>{signal=init.signal;started.resolve();return new Promise((_,reject)=>signal.addEventListener('abort',()=>reject(Error('cancel')),{once:true}))}});
  await started.promise;pending.dispose();await job;assert.equal(signal.aborted,true);far.dispose();
});
test('malformed descriptor, excess decoded data, truncation or a bad roof index fail before admitting a slice',async()=>{
  const [name,ref]=Object.entries(catalog.packs)[0],raw=gunzipSync(disk(ref.file)),sig=new AbortController().signal;
  const request=async()=>new Response(disk(ref.file));
  await assert.rejects(readOverview({...ref,raw:ref.raw-1},'local',sig,request));
  await assert.rejects(readOverview({...ref,sha256:'0'.repeat(64)},'local',sig,request));
  assert.throws(()=>readFootprintPack(buf(raw.subarray(0,-1)),m,name));
  const wrong=Buffer.from(raw);wrong.writeInt16LE(30000,6);assert.throws(()=>readFootprintPack(buf(wrong),m,name));
  const body=Buffer.alloc(8+2+12+3);body.writeUInt16LE(60,2);body[5]=1;body.writeUInt16LE(3,6);body.writeUInt16LE(3,8);body[22]=3;
  assert.throws(()=>footprintGeometry({body:new DataView(buf(body)),parts:1,points:3,roofIndices:3}));
});
test('view-aware outer prefetch retains current/crossing priority, hysteresis and original residency limits',()=>{
  const fixture={tiles:Object.fromEntries(Array.from({length:81},(_,i)=>[(i%9-4)+','+(Math.floor(i/9)-4),[]]))};
  for(const lim of [5,7,9,16])for(const dir of [1,-1]){
    const ids=stableTileResidency(fixture,511.9,511.9,2,lim,new Set(),{...view,x:dir});
    assert.equal(ids[0],'0,0');assert.deepEqual(new Set(ids.slice(0,4)),new Set(['0,0','1,0','0,1','1,1']));assert.equal(ids.length,lim);
  }
  const front=stableTileResidency(fixture,256,256,2,2,new Set(),view),rear=stableTileResidency(fixture,256,256,2,2,new Set(),{...view,x:-1});
  assert.deepEqual(front,['0,0','1,0']);assert.deepEqual(rear,['0,0','-1,0']);
  let previous=new Set(front);
  for(let n=0;n<40;n++){const list=stableTileResidency(fixture,256+(n%2),256,2,2,previous,{...view,z:(n%2)*.02});assert.deepEqual(new Set(list),previous);previous=new Set(list)}
});

test('mobile sealed-view pause performs no new pack/mesh work, resumes exact complete HLOD, and disposes while paused',async()=>{
  const root=new THREE.Group(),far=new THREE.MeshStandardMaterial(),requests=[],seen=new Set(),first=Promise.withResolvers();
  let state;
  const hooks={position:()=>({x:3778,z:2241}),view:()=>view,resident:id=>id==='7,4',cover:id=>{
    assert.ok(!seen.has(id));seen.add(id);if(seen.size===1){state.setActive(false);first.resolve()}
  }};
  state=new BuildingOverview(root,far,hooks);
  const opts={base:'https://fixture.invalid/',frame:async()=>{},now:()=>0,request:async u=>{
    const name=new URL(u).pathname.slice(1);requests.push(name);return new Response(disk(name));
  }};
  state.setActive(false);const job=state.start(m,opts);
  await new Promise(resolve=>setTimeout(resolve,30));
  assert.equal(requests.length,0);assert.equal(state.status().overviewTiles,0);
  state.setActive(true);await first.promise;
  await new Promise(resolve=>setTimeout(resolve,20));
  assert.equal(requests.length,1);assert.equal(state.status().overviewTiles,1);
  const accepted=root.children[0].children[0],geometry=accepted.geometry;assert.equal(geometry.isBufferGeometry,true);
  state.setActive(true);await job;
  assert.equal(requests.length,15);assert.equal(seen.size,279);assert.deepEqual(state.status(),{buildingOverview:'ready',overviewTiles:279,overviewParts:45168,overviewFailedPacks:0});
  assert.equal(accepted.geometry,geometry);assert.equal(root.children[0].getObjectByName('Manhattan footprint HLOD 7,4').visible,false);
  state.dispose();assert.equal(root.children.length,0);
  const held=new BuildingOverview(root,far,{...hooks,cover:()=>assert.fail('disposed paused owner admitted a tile')});
  held.setActive(false);const heldJob=held.start(m,opts);await new Promise(resolve=>setTimeout(resolve,20));
  held.dispose();await heldJob;assert.equal(root.children.length,0);assert.equal(requests.length,15);far.dispose();
});
