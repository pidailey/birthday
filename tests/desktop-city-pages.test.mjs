import test from "node:test";
import assert from "node:assert/strict";
import {readFileSync} from "node:fs";
import {gunzipSync} from "node:zlib";
import * as THREE from "three";
import {WebGPURenderer} from "three/webgpu";
import {cityFinish} from "../src/nyc/city-finish.ts";
import {unpackPage,pageBytes,validPage} from "../src/nyc/city-page.ts";
import {selectPages,DesktopPages} from "../src/nyc/desktop-pages.ts";
import {bakeTile} from "../scripts/compile-city.mjs";
import {projectEstateSeam} from "../src/nyc/estate-seam.ts";
import {StreetSpace} from "../src/nyc/clearance.ts";
import {validateTemplates,validateTileDetail} from "../src/nyc/detail-sidecars.ts";
import {prepareRoofPatches} from "../src/nyc/roof-patches.ts";

function read(name){return readFileSync(new URL("../"+name,import.meta.url))}
const dir="offline/nyc-building-detail/";
const id="7,4",manifest=JSON.parse(read("public/nyc-data/manifest.json"));
const [file,offset,length]=manifest.tiles[id];
const packed=read("public/nyc-data/"+file).subarray(offset,offset+length);
const raw=JSON.parse(gunzipSync(packed));
await prepareRoofPatches(raw,Uint8Array.from(packed).buffer,manifest);
const tile=projectEstateSeam(raw),space=new StreetSpace();
space.add(tile);
const ref=JSON.parse(read(dir+"coverage-manifest.json")).tiles[id];
const {recipes}=await validateTileDetail(JSON.parse(gunzipSync(read(dir+ref.pack).subarray(ref.offset,ref.offset+ref.length))),raw,validateTemplates(JSON.parse(read(dir+"facade-templates.json"))));
const baked=bakeTile(tile,recipes,space),buffer=Uint8Array.from(baked.bytes).buffer;
const p={cells:baked.cells,fronts:baked.fronts,sha:"0".repeat(64),bytes:100};
test("West Village offline geometry is deterministic, indexed, outward-facing and bounded",()=>{
 assert.ok(baked.fronts>500&&baked.cells>14000);
 assert.deepEqual(bakeTile(tile,recipes,space).bytes,baked.bytes);
 assert.equal(buffer.byteLength,pageBytes(baked.cells));
 const g=unpackPage(buffer,p),pos=g.attributes.position,normal=g.attributes.normal;
 const v=i=>new THREE.Vector3().fromBufferAttribute(pos,g.index.getX(i));
 for(let i=0;i<g.index.count;i+=6){
  const a=v(i),b=v(i+1),c=v(i+2);
  assert.ok(b.sub(a).cross(c.sub(a)).normalize().dot(new THREE.Vector3().fromBufferAttribute(normal,g.index.getX(i)))>.999);
 }
 g.dispose();
});
test("bad headers, invalid indices and non-finite vertices fail before publication",()=>{
 assert.equal(validPage({...p,sha:"../tile"}),false);
 assert.throws(()=>unpackPage(buffer.slice(0,-4),p));
 const bad=buffer.slice(0);new Uint32Array(bad)[bad.byteLength/4-1]=0xffffffff;
 assert.throws(()=>unpackPage(bad,p),/bounds/);
 const nan=buffer.slice(0);new Float32Array(nan)[0]=NaN;
 assert.throws(()=>unpackPage(nan,p),/vertex/);
});
test("both Three shader backends build the actual baked street material",()=>{
 const finish=cityFinish(),geometry=unpackPage(buffer,p);
 for(const forceWebGL of [true,false]){
  const canvas={width:128,height:128,style:{},addEventListener(){},removeEventListener(){}};
  const renderer=new WebGPURenderer({forceWebGL,canvas});
  renderer._bindings={getSharedBindGroup:g=>g};renderer.hasFeature=()=>false;
  const scene=new THREE.Scene(),mesh=new THREE.Mesh(geometry,finish.material);scene.add(mesh);
  const builder=renderer.backend.createNodeBuilder(mesh,renderer);builder.camera=new THREE.PerspectiveCamera();builder.scene=scene;builder.build();
  assert.match(builder.vertexShader,/aperture/);assert.match(builder.fragmentShader,/fwidth/);
 }
 geometry.dispose();finish.dispose();
});
test("desktop pages respect direction, retention and quality demotion",()=>{
 const view={scale:1,x:1,z:0},c=(id,d,x)=>({id,d,focus:{x,z:256}});
 const active=[c("ahead",100,-100),c("behind",95,607),c("held",225,737),c("outside",275,787)];
 assert.deepEqual(selectPages(active,new Set(["held"]),view,1).map(v=>v.id),["ahead","behind","held"]);
 const stream=new DesktopPages(),parent=new THREE.Group(),mesh=new THREE.Mesh();
 parent.add(mesh);let disposed=false;mesh.geometry.addEventListener("dispose",()=>disposed=true);
 const controller=new AbortController();stream.slots.set("7,4",{parent,mesh,bytes:80,controller});
 stream.sync([],view,false);assert.ok(controller.signal.aborted&&disposed);assert.equal(parent.children.length,0);stream.dispose();
});
import {backgroundLanes,carPose,BackgroundTraffic} from "../src/nyc/traffic.ts";
test("ambient traffic follows verified road height, avoids bridges and releases all batches",()=>{
 const stub={id:"0,0",centers:[["Road",1,100,[100,500,1100,500]]],bridges:[]};
 const lanes=backgroundLanes(stub,()=>4.5);assert.equal(lanes.length,1);
 const l=lanes[0],t=(l.length+45-l.seed%(l.length+45))/(5+l.seed%4);
 const a=carPose(l,t+.1),b=carPose(l,t+.6);assert.equal(a.y,4.5);assert.ok(b.x>a.x);
 assert.equal(backgroundLanes(stub,()=>null).length,0);
 assert.equal(backgroundLanes({...stub,bridges:[["Bridge",80,0,0,[600,100,600,950]]]},()=>4.5).length,0);
 const parent=new THREE.Group(),flow=new BackgroundTraffic(parent);
 flow.sync(new Map(),{x:0,z:0});flow.draw(4,.3,{x:0,z:0},()=>true);assert.equal(flow.count(),0);
 flow.dispose();assert.equal(parent.children.length,0);
});
import {gzipSync} from "node:zlib";
import {createHash} from "node:crypto";
import {readCityBytes} from "../src/nyc/city-page-data.ts";
test("worker transport verifies compressed identity, bounds output and honors cancellation",async()=>{
 const saved=globalThis.fetch,compressed=gzipSync(new Uint8Array(pageBytes(1)));
 const page={fronts:1,cells:1,sha:createHash("sha256").update(compressed).digest("hex"),bytes:compressed.length};
 try{
  globalThis.fetch=async(url,{signal})=>{
   signal.throwIfAborted();assert.match(url,/\.bin$/);
   return new Response(compressed);
  };
  const data=await readCityBytes("https://example.invalid/",page);
  assert.equal(data.byteLength,pageBytes(1));
  await assert.rejects(readCityBytes("",{...page,sha:"0".repeat(64)}),/mismatch/);
  await assert.rejects(readCityBytes("",page,AbortSignal.abort()),{name:"AbortError"});
 }finally{globalThis.fetch=saved}
});
