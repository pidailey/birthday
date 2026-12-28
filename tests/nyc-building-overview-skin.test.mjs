import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import * as THREE from "three";
import {WebGPURenderer} from "three/webgpu";
import WebGPUAttributeUtils from "three/src/renderers/webgpu/utils/WebGPUAttributeUtils.js";
import {readFootprintPack,footprintGeometry} from "../src/nyc/building-overview-geometry.ts";
import {dressFootprint} from "../src/nyc/overview-skin-geometry.ts";
import {createOverviewSkins,tryCreateOverviewSkins,OVERVIEW_LAYER_SIZE} from "../src/nyc/overview-skin-material.ts";
import {setupSkylineSkin} from "../src/nyc/building-overview.ts";
import {coarseFacadeLayout} from "../src/nyc/facade-architecture/coarse.ts";
import {snapshotTraceScene} from "../src/rooms/photo-trace-scene.ts";
import {appearance} from "../src/nyc/model.ts";
import {projectEstateSeam} from "../src/nyc/estate-seam.ts";
import catalog from "../src/nyc/building-overview-index.json" with {type:"json"};
const read=s=>readFileSync(new URL("../public/"+s,import.meta.url)),manifest=JSON.parse(read("nyc-data/manifest.json"));
const nbuf=b=>b.buffer.slice(b.byteOffset,b.byteOffset+b.byteLength);
const q=(a,b,c,t)=>{const phase=c%4,d=Math.floor(c/4)%6,aa=Math.floor(d/2),alt=d%2,bb=alt>=aa?alt+1:alt;return ((a*(1-t)+b*t-aa)/(bb-aa)*q.columns+phase)/4};
test('all Manhattan footprint skins use the original resident atlas family, floor span and precise bay phase for both triangle provoking rules',()=>{
 let bytes=0,parts=0,edges=0,tiles=0,triangles=0,reverse=0,both=0,groups=0,vert=0;
 for(const [name,ref] of Object.entries(catalog.packs)){
  const raw=gunzipSync(read('nyc-hlod/'+ref.file)),base=read('nyc-data/'+name);
  for(const t of readFootprintPack(nbuf(raw),manifest,name)){
   const [,off,length]=manifest.tiles[t.id],source=projectEstateSeam(JSON.parse(gunzipSync(base.subarray(off,off+length))));
   const g=footprintGeometry(t),idx0=g.index.array.slice(),verts=g.getAttribute('position'),col=g.getAttribute('color'),original=col.array.slice();
   dressFootprint(g,t);
   const idx=g.index.array,frame=g.getAttribute('overviewFrame').array,wallN=g.groups[0].count;let vi=0,wi=0;
   assert.equal(idx.length,idx0.length);assert.equal(wallN,t.points*6);
   for(const building of source.b){let offset=0;const [,baseDm,year,bin,,poly]=building,mat=appearance(building).material,layer=(mat==='brick'?0:mat==='stone'?2:4)+Number(year>0&&year<1920||bin%3===0);parts++;
    for(const [k,r] of poly.entries()){
     const ring=[];for(let j=0;j<r.length;j+=2)ring.push([r[j],r[j+1]]);if(ring.length>3&&String(ring[0])===String(ring.at(-1)))ring.pop();
     const n=ring.length,area=ring.reduce((s,[x,z],i)=>s+x*ring[(i+1)%n][1]-z*ring[(i+1)%n][0],0),rev=(area<0)!==(k>0);if(rev){ring.reverse();reverse++}
     for(let j=0;j<n;j++){
      const k=(j+1)%n,lo=(vi+j)*2,hi=(vi+k)*2+1,edge=offset+(rev?(n-2-j+n)%n:j),length=Math.hypot(ring[k][0]-ring[j][0],ring[k][1]-ring[j][1])/10,layout=coarseFacadeLayout(building,length,edge),c=col.array[lo*4+3];
      assert.equal(col.array[hi*4+3],c);assert.equal(Math.floor(c/24),layer);q.columns=Math.floor(frame[lo*2]/4)%256;assert.equal(q.columns,layout.columns);
      assert.equal(q(frame[lo*2]%4,frame[hi*2]%4,c,0),layout.phaseU+(rev?layout.columns/4:0));
      assert.equal(q(frame[lo*2]%4,frame[hi*2]%4,c,1),layout.phaseU+(rev?0:layout.columns/4));
      for(const v of [lo,hi])assert.ok(Math.abs(frame[v*2+1]/1024-1-(layout.phaseV+(verts.getY(v)-baseDm/10)/layout.repeatY))<=.50001/1024);
      for(const vertex of [idx[wi],idx[wi+2],idx[wi+3],idx[wi+5]])assert.equal(col.array[vertex*4+3],c);
      assert.deepEqual([...idx.slice(wi,wi+6)],[hi,hi-1,lo,lo,lo+1,hi]);wi+=6;edges++;both+=2;
     }
     offset+=r.length/2;vi+=n;
    }
   }
   assert.equal(vi,t.points);assert.equal(wi,wallN);for(let i=0;i<col.count;i++)for(let c=0;c<3;c++)assert.equal(col.array[i*4+c],original[i*4+c]);
   groups+=g.groups.length;tiles++;triangles+=idx.length/3;vert+=verts.count;bytes+=idx.byteLength+Object.values(g.attributes).reduce((n,a)=>n+a.array.byteLength,0);g.dispose();
  }
 }
 assert.equal(tiles,279);assert.equal(parts,45168);assert.equal(triangles,1109197);assert.ok(reverse>0);assert.ok(bytes<22*1024**2);assert.ok(groups<=tiles*2);
 console.log({tiles,parts,edges,vert,triangles,bytes,groups,both,reverse});
});
test('pinned WebGPU upload retains the four-byte packed facade chart, not a widened uint32 buffer',t=>{
 const ref=catalog.packs[manifest.tiles['7,4'][0]],tile=readFootprintPack(nbuf(gunzipSync(read('nyc-hlod/'+ref.file))),manifest,manifest.tiles['7,4'][0]).find(v=>v.id==='7,4');
 const g=dressFootprint(footprintGeometry(tile),tile),frame=g.getAttribute('overviewFrame'),expected=frame.array.slice();
 t.after(()=>g.dispose());
 const previous=globalThis.GPUBufferUsage;
 if(!previous){globalThis.GPUBufferUsage={INDEX:16,VERTEX:32,STORAGE:128};t.after(()=>delete globalThis.GPUBufferUsage)}
 let mapped,bytes;const records=new WeakMap();
 // Exercise the actual Three byte coercion, GPU allocation size and vertex
 // layout; only the device's mapped destination is a plain local buffer.
 const uploader=new WebGPUAttributeUtils({
  getBufferAttribute:a=>a.isInterleavedBufferAttribute?a.data:a,
  get:a=>{if(!records.has(a))records.set(a,{});return records.get(a)},
  device:{createBuffer:d=>{bytes=d.size;mapped=new ArrayBuffer(bytes);return{getMappedRange:()=>mapped,unmap(){}}}}
 });
 uploader.createAttribute(frame,globalThis.GPUBufferUsage.VERTEX);
 const [layout]=uploader.getVertexBufferLayout({getAttributes:()=>[frame]});
 assert.equal(bytes,frame.count*4);assert.equal(layout.arrayStride,4);assert.equal(layout.attributes[0].format,'uint16x2');
 assert.deepEqual(new Uint16Array(mapped),expected);
});
function canvas(){return {width:128,height:128,style:{},addEventListener(){},removeEventListener(){},getContext:()=>({setTransform(){},clearRect(){},drawImage(){},getImageData(){return {data:new Uint8ClampedArray(OVERVIEW_LAYER_SIZE**2*4)}}})}}
test('actual Three GLSL and WGSL paint lit array-textured real footprints and transient extent walls; no driver or device claim',()=>{
 const old=globalThis.document;globalThis.document={createElement:()=>canvas()};const kinds=['brick','brick2','stone','stone2','glass','glass2'],m=Object.fromEntries(kinds.map(k=>[k,{map:new THREE.CanvasTexture(canvas()),emissiveMap:new THREE.CanvasTexture(canvas()),emissiveIntensity:.53}]));
 const skins=createOverviewSkins(m);try{
  for(const forceWebGL of [true,false]){
   const renderer=new WebGPURenderer({forceWebGL,canvas:canvas()});renderer._bindings={getSharedBindGroup:g=>g};renderer.hasFeature=()=>false;
   const ref=catalog.packs[manifest.tiles['7,4'][0]],tiles=readFootprintPack(nbuf(gunzipSync(read('nyc-hlod/'+ref.file))),manifest,manifest.tiles['7,4'][0]),t=tiles.find(x=>x.id==='7,4');
   const geo=dressFootprint(footprintGeometry(t),t),wall=new THREE.Mesh(geo,skins.wall),proxy=new THREE.InstancedMesh(new THREE.BoxGeometry(),new THREE.MeshStandardMaterial(),Object.values(manifest.skyline).reduce((a,r)=>a+r.length,0));
   assert.equal(setupSkylineSkin(proxy,manifest,skins),true);assert.equal(proxy.geometry.attributes.overviewProxy.count,2673);
   for(const [mesh,role] of [[wall,'wall'],[proxy,'extent']]){
    const scene=new THREE.Scene();scene.add(mesh);const builder=renderer.backend.createNodeBuilder(mesh,renderer);builder.camera=new THREE.PerspectiveCamera();builder.scene=scene;builder.build();
    const [vs,fs]=[builder.vertexShader,builder.fragmentShader];assert.match(fs,/texture_2d_array|sampler2DArray/i);
    assert.ok((fs.match(/textureSample\s*\(|texture\s*\(/g)??[]).length>=2);
    if(role==='wall'){assert.match(fs,/flat/);assert.match(vs,forceWebGL?/\bin vec2 overviewFrame\b/:/\boverviewFrame\s*:\s*vec2<u32>/)}else assert.match(vs,/overviewProxy/);
   }
   wall.geometry.dispose();proxy.geometry.dispose();proxy.dispose();
  }
 }finally{skins.dispose();globalThis.document=old}
});

test('city startup is safe without canvas readback; optional artwork refresh cannot throw during a GPU frame',()=>{
 const old=globalThis.document;try{
  const kinds=['brick','brick2','stone','stone2','glass','glass2'],m=Object.fromEntries(kinds.map(k=>[k,{map:new THREE.CanvasTexture(canvas()),emissiveMap:new THREE.CanvasTexture(canvas()),emissiveIntensity:.53}]));
  globalThis.document={createElement:()=>({getContext:()=>null})};assert.equal(tryCreateOverviewSkins(m),undefined);
  let blocked=false,reads=0;
  globalThis.document={createElement:()=>({getContext:()=>({setTransform(){},clearRect(){},drawImage(){},getImageData(){reads++;if(blocked)throw Error('Unavailable optional surface');return {data:new Uint8ClampedArray(OVERVIEW_LAYER_SIZE**2*4)}}})})};
  const skins=tryCreateOverviewSkins(m);assert.ok(skins);
  try{assert.equal(reads,12);const renderer={info:{frame:1}};skins.refresh(renderer);assert.equal(skins.state(),'ready');
   blocked=true;m.brick.map=new THREE.CanvasTexture(canvas());skins.refresh(renderer);assert.equal(reads,12);
   renderer.info.frame++;skins.refresh(renderer);assert.equal(skins.state(),'cached');assert.equal(reads,13);
   renderer.info.frame++;skins.refresh(renderer);assert.equal(reads,13);
   blocked=false;m.brick.map=new THREE.CanvasTexture(canvas());renderer.info.frame++;skins.refresh(renderer);assert.equal(skins.state(),'ready');assert.equal(reads,14);
   const ref=catalog.packs[manifest.tiles['7,4'][0]],t=readFootprintPack(nbuf(gunzipSync(read('nyc-hlod/'+ref.file))),manifest,manifest.tiles['7,4'][0]).find(x=>x.id==='7,4');
   const geo=dressFootprint(footprintGeometry(t),t),roof=new THREE.MeshStandardMaterial({vertexColors:true}),scene=new THREE.Scene();scene.add(new THREE.Mesh(geo,[skins.wall,roof]));
   const frozen=snapshotTraceScene(scene,new THREE.PerspectiveCamera(),{maxBytes:16*1024**2,maxTriangles:200000,maxInstances:10});try{
     const clone=frozen.world.children.find(x=>x.isMesh);assert.deepEqual(clone.geometry.groups,geo.groups);
     assert.ok(clone.material.every(m=>m.vertexColors&&!m.transparent&&m.opacity===1&&m.alphaTest===0));
   }finally{frozen.dispose();geo.dispose();roof.dispose()}
  }finally{skins.dispose()}
 }finally{globalThis.document=old}
});
