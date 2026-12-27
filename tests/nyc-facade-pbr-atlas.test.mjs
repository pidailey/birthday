import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import * as THREE from 'three';
import {coarseOpenings} from '../src/nyc/facade-architecture/coarse.ts';
import {bakeFacadePbr,coarseDressing,installPackedMasonry,PBR_MASONRY_RESOLUTION,PBR_GLASS_RESOLUTION} from '../src/nyc/facade-architecture/pbr-atlas.ts';
import {buildingSkin} from '../src/nyc/pavement.ts';

const buffers=size=>{
 const normal=new Uint8ClampedArray(size*size*4),arm=new Uint8ClampedArray(normal.length);
 for(let i=0;i<normal.length;i+=4){normal.set([112,137,252,255],i);arm.set([215,224,0,255],i)}
 return {normal,arm};
};
const sample=(pixels,size,x,y)=>Array.from(pixels.slice((Math.floor(y*size/256)*size+Math.floor(x*size/256))*4,(Math.floor(y*size/256)*size+Math.floor(x*size/256))*4+4));

test('photographic source pixels stay untouched outside local frame relief; window profile yields normalized positive-Z bevels, smooth glass and distinct cavity AO',()=>{
 for(const kind of ['brick','stone','glass'])for(const variant of [0,1]){
  const size=kind==='glass'?PBR_GLASS_RESOLUTION:PBR_MASONRY_RESOLUTION,{normal,arm}=buffers(size),a=bakeFacadePbr(normal,arm,size,kind,variant);
  assert.ok(a.changed>size*size*.2&&a.changed<size*size*.91,JSON.stringify({kind,variant,a}));
  assert.ok(a.bevelPixels>size*size*.04);assert.ok(a.panePixels>size*size*.13);assert.equal(a.changed+a.sourcePixels,size*size);
  assert.deepEqual(sample(normal,size,0,0),[112,137,252,255]);assert.deepEqual(sample(arm,size,0,0),[215,224,0,255]);
  let bevel=0,clear=0,shade=0,changed=0;
  for(let i=0;i<normal.length;i+=4){
   if(normal[i]===112&&normal[i+1]===137&&normal[i+2]===252)continue;
   changed++;
   assert.ok(normal[i+2]>127);
   const length=Math.hypot(normal[i]/127.5-1,normal[i+1]/127.5-1,normal[i+2]/127.5-1);
   assert.ok(Math.abs(length-1)<.009);
   if(Math.abs(normal[i]-128)>12||Math.abs(normal[i+1]-128)>12)bevel++;
   if(arm[i+1]<75)clear++;
   if(arm[i+1]>=137&&arm[i+1]<163)shade++;
   assert.equal(arm[i+2],0);assert.ok(arm[i]>=211&&arm[i]<=255);
  }
  assert.ok(bevel>0&&clear>0&&shade>0&&changed>0);
  // Exactly the same per-window blind/curtain treatment controls the PBR
  // roughness and painted optical mask. Sample clear/covered interior pixels.
  const open=coarseOpenings(kind,variant).find(o=>!coarseDressing(kind,o).blind&&!coarseDressing(kind,o).curtain),covered=coarseOpenings(kind,variant).find(o=>coarseDressing(kind,o).blind>.4);
  assert.ok(open&&covered);
  assert.ok(sample(arm,size,open.x+open.w*.28,open.y+open.h*.26)[1]<75);
  assert.ok(sample(arm,size,covered.x+covered.w*.28,covered.y+covered.h*.26)[1]>128);
  const second=buffers(size);assert.deepEqual(bakeFacadePbr(second.normal,second.arm,size,kind,variant),a);assert.deepEqual(second.normal,normal);assert.deepEqual(second.arm,arm);
 }
});

test('real coarse and near material factories bind one shared packed texture while retaining opaque geometry',()=>{
 const map=new THREE.Texture(),mask=new THREE.Texture(),normal=new THREE.Texture(),packed=new THREE.Texture();
 for(const material of [buildingSkin(map,false,mask),new THREE.MeshStandardMaterial({map,bumpMap:new THREE.Texture()})]){
  installPackedMasonry(material,normal,packed,.68);
  assert.equal(material.normalMap,normal);assert.equal(material.roughnessMap,packed);assert.equal(material.aoMap,packed);
  assert.equal(material.roughness,1);assert.equal(material.aoMapIntensity,.48);assert.equal(material.bumpMap,null);
  assert.deepEqual(material.normalScale.toArray(),[.68,.68]);assert.equal(material.transparent,false);assert.equal(material.depthWrite,true);
  material.dispose();
 }
 map.dispose();normal.dispose();packed.dispose();
 // For glass the new two 256px packed/normal maps fit within half of the
 // old 512px bump-map pixel residency, with equivalent mip overhead.
 assert.ok(2*PBR_GLASS_RESOLUTION**2<=PBR_MASONRY_RESOLUTION**2*.5);
});

test('independent original provider packed PBR data are licensed, exact, linear and below the small asset cap',()=>{
 const creditsRoot=new URL('../public/nyc-data/textures/',import.meta.url),credits=JSON.parse(readFileSync(new URL('credits.json',creditsRoot)));
 assert.equal(credits.packedMasonryPbr,'masonry/sources.json');
 const root=new URL('masonry/',creditsRoot),manifest=JSON.parse(readFileSync(new URL(credits.packedMasonryPbr,creditsRoot)));
 assert.equal(manifest.license,'https://polyhaven.com/license');assert.equal(manifest.families.length,4);assert.equal(manifest.colorSpace,'linear');
 assert.deepEqual(manifest.channels,['ambient occlusion','roughness','metalness']);
 let bytes=0;
 for(const f of manifest.families){
  assert.equal(f.license,'CC0-1.0');assert.equal(f.size,256);assert.ok(Object.keys(f.authors).length);
  assert.ok(f.source.url.startsWith('https://dl.polyhaven.org/file/ph-assets/Textures/'));
  assert.match(f.source.md5,/^[a-f0-9]{32}$/);assert.match(f.source.sha256,/^[a-f0-9]{64}$/);
  const content=readFileSync(new URL(f.file,root));assert.equal(content.length,f.bytes);assert.equal(createHash('sha256').update(content).digest('hex'),f.sha256);
  assert.equal(content.subarray(0,4).toString(),'RIFF');assert.equal(content.subarray(8,12).toString(),'WEBP');
  assert.ok(f.channelMin[0]<f.channelMax[0]&&f.channelMin[1]<f.channelMax[1]);assert.equal(f.channelMin[2],0);assert.equal(f.channelMax[2],0);
  bytes+=content.length;
 }
 assert.equal(bytes,manifest.totalBytes);assert.ok(bytes<300000);assert.ok(manifest.maxRGBA8TextureBytesWithMips<1.5*1024*1024);
});
