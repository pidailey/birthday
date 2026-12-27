import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {architecturePlan} from '../src/nyc/facade-architecture/plan.ts';
import {apertureProfile} from '../src/nyc/facade-architecture/openings.ts';
import {coarseFacadeLayout,coarseOpenings,ATLAS_BAYS} from '../src/nyc/facade-architecture/coarse.ts';
import {apertureShell,Batch,box} from '../src/nyc/facade-architecture/batch.ts';
import {buildNearFacade,nearFacadeBudget} from '../src/nyc/near-facade.ts';

const make=(height=125,year=1910,id=1)=>[height,48,year,id,0,[[0,0,160,0,160,140,0,140]]];
const recipe=(profile)=>({qualified:true,profile,bands:3,bays:[7,6,7,6],floorHint:4,window:{left:.17,right:.83,bottom:.20,top:.79}});
const sha=bytes=>createHash('sha256').update(bytes).digest('hex');

test('family-specific aperture proportions are deterministic, distinct, and bounded within surveyed floor/edge',()=>{
 const seen=new Set(),widths=new Set();
 for(const year of [0,1890,1928,1962,1984,2012])for(const profile of ['residential','walkup','elevator','mixed','commercial','industrial','civic'])for(const id of [1,3,5,17,29]){
  const b=make(year>=1980?900:125,year,id),r=recipe(profile),a=architecturePlan(b,0,r),other=architecturePlan(b,2,r);
  assert.equal(a.style,other.style);assert.deepEqual(a.frameTint,other.frameTint);assert.equal(a.depth,other.depth);
  seen.add(a.style);
  for(const use of ['window','storefront','residential','lobby','entrance']){
   const p=apertureProfile(a,use,2.15,3.15,.42,use==='window'?r.window:undefined);
   assert.ok(p.jamb>=.09&&p.sill>=.04&&p.lintel>=.08&&p.width>0&&p.height>0);
   assert.ok(Math.abs(p.width+2*p.jamb-2.15)<1e-9);
   assert.ok(Math.abs(p.sill+p.height+p.lintel-3.15)<1e-9);
   if(use==='window')widths.add([p.width,p.height,p.sill].map(v=>v.toFixed(2)).join(","));
  }
 }
 assert.ok(seen.size>=8);assert.ok(widths.size>=8);
});

test('open masonry shell retains four visible reveals and metric faces without closed-box internal duplicates',()=>{
 const e={ax:0,az:0,tx:1,tz:0,nx:0,nz:-1,length:2.5,clip:{bottom:0,top:3.3}};
 const color=new THREE.Color(0xffffff),b=new Batch(1),legacy=new Batch(1),j=.4,s=.7,l=.5,w=2.5,h=3.3,d=.26,back=.04;
 apertureShell(b,e,0,0,w,h,j,s,l,d,back,color,{left:true,right:true,bottom:true,top:true});
 for(const [x,y,width,height] of [[0,0,j,h],[w-j,0,j,h],[j,0,w-2*j,s],[j,h-l,w-2*j,l]])box(legacy,e,x,y,width,height,d,back,color);
 assert.equal(legacy.pos.length/9,40);assert.equal(b.pos.length/9,24);
 assert.ok(b.pos.some(v=>Math.abs(v+back)<1e-8));assert.ok(b.pos.some(v=>Math.abs(v+d)<1e-8));
 const m=b.mesh(new THREE.MeshStandardMaterial(),'shell');
 for(const attr of Object.values(m.geometry.attributes))assert.ok(attr.array.every(Number.isFinite));
 // Every opening interior point is uncovered at the front plane; only the
 // perimeter walls, reveals and mapped wall behind it provide opacity.
 const a=m.geometry.attributes.position;
 for(let i=0;i<a.count;i+=3){
  if([i,i+1,i+2].every(k=>Math.abs(a.getZ(k)+d)<1e-6)){
   const x=(a.getX(i)+a.getX(i+1)+a.getX(i+2))/3,y=(a.getY(i)+a.getY(i+1)+a.getY(i+2))/3;
   assert.ok(x<=j||x>=w-j||y<=s||y>=h-l);
  }
 }
 m.geometry.dispose();m.material.dispose();
});

test('coarse atlas batches fit complete bays and floors without partial window clipping or vertical resets',()=>{
 for(const year of [0,1890,1960,2003])for(const length of [1.4,3.2,17.3,31.9,70]){
  const b=make(427,year,991),q=coarseFacadeLayout(b,length,1);
  assert.deepEqual(q,coarseFacadeLayout(b,length,1));assert.ok(q.columns>=1&&q.floors>=1);
  assert.ok(Math.abs(length/q.repeatX*ATLAS_BAYS-q.columns)<1e-9);
  assert.ok(Math.abs(42.7/q.repeatY*ATLAS_BAYS-q.floors)<1e-9);
  assert.ok(Number.isInteger(q.phaseU*ATLAS_BAYS)&&Number.isInteger(q.phaseV*ATLAS_BAYS));
 }
 for(const kind of ['brick','stone','glass'])for(const variant of [0,1]){
  const windows=coarseOpenings(kind,variant);assert.equal(windows.length,16);
  for(const [i,w] of windows.entries()){
   const row=Math.floor(i/4),col=i%4;
   assert.ok(w.x>=col*64&&w.x+w.w<=(col+1)*64&&w.y>=row*64&&w.y+w.h<=(row+1)*64);
  }
  assert.ok(new Set(windows.map(w=>w.shade.toFixed(2))).size>=12);
 }
});

test('new photographic CC0 finishes have verified local hashes, bounded transfer/texture sizes and correct channel color space',()=>{
 const root=new URL('../public/nyc-data/textures/facade/',import.meta.url),manifest=JSON.parse(readFileSync(new URL('sources.json',root)));
 assert.equal(manifest.license,'https://polyhaven.com/license');assert.equal(manifest.families.length,3);
 let bytes=0,gpu=0;
 for(const f of manifest.families){
  assert.equal(f.license,'CC0-1.0');assert.ok(f.sourceSpanMetres>=1.19&&f.sourceSpanMetres<=2.01);assert.ok(Object.keys(f.authors).length);
  assert.deepEqual(f.maps.map(m=>m.channel),['diff','nor_gl','arm']);
  for(const m of f.maps){
   const file=readFileSync(new URL(m.file,root));assert.equal(sha(file),m.sha256);assert.equal(file.length,m.bytes);
   assert.equal(file.subarray(0,4).toString(),'RIFF');assert.equal(file.subarray(8,12).toString(),'WEBP');
   assert.ok(m.source.url.startsWith('https://dl.polyhaven.org/file/ph-assets/Textures/'));assert.match(m.source.md5,/^[a-f0-9]{32}$/);
   assert.equal(m.colorSpace,m.channel==='diff'?'sRGB':'linear');assert.ok([256,512].includes(m.size));
   bytes+=m.bytes;gpu+=Math.round(m.size*m.size*4*4/3);
  }
 }
 assert.equal(bytes,manifest.totalBytes);assert.equal(gpu,manifest.maxRGBA8TextureBytesWithMips);
 assert.ok(bytes<1024*1024&&gpu<=6*1024*1024);
});

test('mobile now retains building style and real aperture depth within the pre-existing geometry cap',()=>{
 const mat=new THREE.MeshStandardMaterial(),m=Object.fromEntries(['closeBrick','closeBrick2','closeStone','closeTrim','closeMetal','closeGlass','closeLit','closeRecess','closeWood'].map(k=>[k,mat]));
 const b=make(),r=recipe('walkup'),g=buildNearFacade({b:[b]},m,true,{x:8,z:-3},{recipes:new Map([[b,r]])});
 assert.ok(g.userData.architectureStyles.includes('walkup'));assert.ok(g.userData.cells>0);
 assert.equal(g.userData.reliefBoxes,0);assert.ok(g.userData.triangles<nearFacadeBudget(true).triangles);
 g.children.forEach(o=>o.geometry.dispose());mat.dispose();
});
