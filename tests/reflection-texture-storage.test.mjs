import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {CubeTexture,SRGBColorSpace,CanvasTexture,LinearFilter,RGBAFormat} from 'three';
import Textures from 'three/src/renderers/common/Textures.js';
import DataMap from 'three/src/renderers/common/DataMap.js';
import WebGPUTextureUtils from 'three/src/renderers/webgpu/utils/WebGPUTextureUtils.js';
import WebGLTextureUtils from 'three/src/renderers/webgl-fallback/utils/WebGLTextureUtils.js';
import {publishReflectionFaces} from '../src/rooms/reflection-texture.ts';
import {createStudioFeedBacking} from '../src/rooms/auditorium/studio/feed-backing.ts';

// These are real Three r187 common/back-end texture paths. Only GPU/GL
// commands are recorded instead of running on physical graphics hardware.
class Canvas {constructor(width=1,height=width){this.width=width;this.height=height;}}
globalThis.HTMLCanvasElement=Canvas;
globalThis.GPUTextureUsage={TEXTURE_BINDING:4,COPY_SRC:1,COPY_DST:2,RENDER_ATTACHMENT:16,STORAGE_BINDING:8};
const faces=n=>Array.from({length:6},()=>new Canvas(n));
function fixture(native){
 const backend=new DataMap(),alloc=[],retire=[],copy=[];
 backend.set=(key,value)=>backend.data.set(key,value);
 let bound;
 const make=(w,h,d,m,format)=>{
  const item={w,h,d,m,format};
  alloc.push(item);return item;
 };
 let utils;
 if(native){
  backend.utils={getTextureSampleData:()=>({primarySamples:1,samples:1,isMSAA:false})};
  backend.device={
   features:new Set(),
   createTexture(desc){
    const {width,height,depthOrArrayLayers}=desc.size;
    const item=make(width,height,depthOrArrayLayers,desc.mipLevelCount,desc.format);
    return {...item,destroy(){retire.push(item);}};
   },
   queue:{copyExternalImageToTexture(src,dst,extent){
    const {width,height}=extent;
    copy.push({w:width,h:height,sw:src.source.width,sh:src.source.height,tw:dst.texture.w,th:dst.texture.h});
   }}
  };
  utils=new WebGPUTextureUtils(backend);
 }else{
  const enums=new Map();let next=100;
  const gl=new Proxy({
   createTexture:()=>({}),
   texStorage2D(_target,m,format,w,h){Object.assign(bound,make(w,h,6,m,format));},
   texParameteri(){},generateMipmap(){},
   texSubImage2D(_target,_m,_x,_y,w,h,_f,_type,image){
    copy.push({w,h,sw:image.width,sh:image.height,tw:bound.w,th:bound.h});
   },
   deleteTexture(item){retire.push(item);},
  },{get(target,key){if(key in target)return target[key];if(!enums.has(key))enums.set(key,next++);return enums.get(key);}});
  backend.gl=gl;
  backend.state={bindTexture(_t,item){bound=item;},pixelStorei(){}};
  backend.utils={convert:type=>type===RGBAFormat?gl.RGBA:gl.UNSIGNED_BYTE};
  backend.extensions={has:()=>false,get:()=>null};
  backend.capabilities={getMaxAnisotropy:()=>1};
  utils=new WebGLTextureUtils(backend);
 }
 for(const fn of ['createTexture','updateTexture','destroyTexture','createDefaultTexture'])backend[fn]=utils[fn].bind(utils);
 // The test concerns immutable creation/copy bounds, not physical mip draws.
 backend.generateMipmaps=()=>{};
 const manager=new Textures({},backend,{createTexture(){},destroyTexture(){}});
 return {manager,alloc,retire,copy};
}
for(const native of [true,false]){
 const label=native?'native WebGPU':'WebGL2 fallback';
 test(label+' reproduces old size-update bug, then correctly re-creates room cube storage without changing identity',()=>{
  const control=fixture(native),bad=new CubeTexture(faces(1));bad.colorSpace=SRGBColorSpace;bad.needsUpdate=true;
  control.manager.updateTexture(bad);bad.images=faces(128);bad.needsUpdate=true;
  control.manager.updateTexture(bad);
  assert.equal(control.alloc.length,1);
  const badCopy=control.copy.at(-1);
  assert.equal(badCopy.tw,1);assert.equal(badCopy.sw,128);
  if(native)assert.equal(badCopy.w,1);else assert.equal(badCopy.w,128);
  bad.dispose();

  const good=fixture(native),map=new CubeTexture(faces(1));map.colorSpace=SRGBColorSpace;map.needsUpdate=true;
  const identity=map.uuid;
  const pmremStart=map.pmremVersion;
  good.manager.updateTexture(map);
  publishReflectionFaces(map,faces(128),128);good.manager.updateTexture(map);
  assert.equal(map.uuid,identity);
  assert.equal(map.userData.reflectionResolution,128);
  assert.equal(map.pmremVersion,pmremStart+1);
  assert.equal(good.retire.length,1);
  assert.deepEqual(good.alloc.map(({w,h})=>[w,h]),[[1,1],[128,128]]);
  assert.deepEqual(good.copy.slice(-6).map(({w,h,tw,th,sw,sh})=>[w,h,tw,th,sw,sh]),Array.from({length:6},()=>Array(6).fill(128)));
  publishReflectionFaces(map,faces(128),128);good.manager.updateTexture(map);
  assert.equal(good.retire.length,1);assert.equal(good.alloc.length,2);assert.equal(map.pmremVersion,pmremStart+2);
  // Real desktop compact→HD then the explicit LRU retirement→compact.
  publishReflectionFaces(map,faces(256),256);good.manager.updateTexture(map);
  map.dispose();publishReflectionFaces(map,faces(128),128,true);good.manager.updateTexture(map);
  assert.equal(good.retire.length,3);
  assert.deepEqual(good.alloc.map(x=>x.w),[1,128,256,128]);
  assert.equal(map.pmremVersion,pmremStart+4);assert.equal(map.uuid,identity);
  map.dispose();
 });

 test(label+' shrinks hidden studio canvas only after native consumer retirement and restores full visible size',()=>{
  const f=fixture(native);
  const backing=createStudioFeedBacking(true,()=>new Canvas(),()=>{});
  backing.ensureFeed();
  const tex=new CanvasTexture(backing.feed);tex.minFilter=LinearFilter;tex.generateMipmaps=false;
  f.manager.updateTexture(tex);
  assert.equal(f.alloc[0].w,1152);
  let hidden=false;
  backing.hide(()=>{
   assert.equal(backing.feed.width,1152);
   tex.dispose();tex.image=null;hidden=true;
  });
  assert.ok(hidden);assert.equal(f.retire.length,1);assert.equal(backing.feed.width,1);
  backing.ensureFeed();tex.image=backing.feed;tex.needsUpdate=true;f.manager.updateTexture(tex);
  assert.deepEqual(f.alloc.map(({w,h})=>[w,h]),[[1152,512],[1152,512]]);
  assert.deepEqual(f.copy.map(({w,h,sw,sh})=>[w,h,sw,sh]),[[1152,512,1152,512],[1152,512,1152,512]]);
  tex.dispose();
 });
}
test('actual room/gallery and studio call sites preserve local pixel and retirement contracts',()=>{
 const source=path=>readFileSync(new URL('../src/rooms/'+path,import.meta.url),'utf8');
 assert.match(source('mansion/baked-reflections.ts'),/publishReflectionFaces\(map,faces,size\)/);
 assert.match(source('auditorium/plant-reflection.ts'),/publishReflectionFaces\(map,faces,size\)/);
 assert.match(source('auditorium/studio/index.ts'),/backing\.hide\(\(\)=>os\.feed\(null,true\)\)/);
 assert.match(source('auditorium/movie.ts'),/if\(retireBacking\)\{[\s\S]*?clearTimeout\(feedIdle\);feedIdle=undefined;releaseFeed\(\);/);
 const desktop=createStudioFeedBacking(false,()=>new Canvas(),()=>{});
 let called=false;assert.equal(desktop.hide(()=>called=true),false);assert.equal(called,false);
 assert.equal(desktop.feed.width,1152);assert.equal(desktop.standby.width,1152);
});
