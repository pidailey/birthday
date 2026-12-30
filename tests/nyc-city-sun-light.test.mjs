import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {WebGPURenderer,MeshBasicNodeMaterial} from "three/webgpu";
import {vec3} from "three/tsl";
import {cityShadowWindow,projectedShadowOffset,rasterCityShadows,cityShadowSteps,sampleCityShadow,CITY_SHADOW_CAP,CITY_SHADOW_SIZE} from "../src/nyc/city-shadow-field.ts";
import {CitySunOcclusion,citySunTransmission,citySkyTint,bindCitySunReceivers,citySunReceives,markCitySunReceiver} from "../src/nyc/city-sun-light.ts";
import {estateToCity,CITY_SITE} from "../src/nyc/site.ts";
import {tileID,tileOrigin} from "../src/nyc/model.ts";
import {CitySkyDome,skyRadianceCalibration,skyDomeWeight} from "../src/nyc/sky-dome.ts";
import {installCityCumulus} from "../src/nyc/cumulus-sky.ts";
import {createDaylight} from "../src/rooms/mansion/daylight.ts";

const ring=(x1,z1,x2,z2)=>[[x1,z1],[x2,z1],[x2,z2],[x1,z2]];
function tile(shapes){
  const c=estateToCity(0,0),id=tileID(c.x,c.z),o=tileOrigin(id);
  return {id,b:shapes.map(({outer,holes=[],height=10,base=0},i)=>[height*10,(base+CITY_SITE.y)*10,1901,i,0,
    [outer,...holes].map(r=>r.flatMap(([x,z])=>{const p=estateToCity(x,z);return [Math.round((p.x-o.x)*10),Math.round((p.z-o.z)*10)]}))])};
}
const sun={x:Math.SQRT1_2,y:Math.SQRT1_2,z:0},window=cityShadowWindow(0,0,0);

test("directional shadow projection uses actual massing height and receiver elevation, not screen position",()=>{
  const source=tile([{outer:ring(0,-3,4,3),height:10}]),f=rasterCityShadows([source],sun,window);
  assert.equal(f.buildings,1);assert.equal(f.pixels.length,CITY_SHADOW_SIZE**2*4);
  assert.ok(sampleCityShadow(f,window,-6,0,0)>.95);
  assert.equal(sampleCityShadow(f,window,-6,0,1),0,"receiver 6m up misses the short projected shadow");
  assert.ok(sampleCityShadow(f,window,-2,0,1)>.95);
  assert.equal(sampleCityShadow(f,window,-2,0,2),0,"roof below receiver cannot shadow it");
  assert.equal(sampleCityShadow(f,window,8,0,0),0,"sun-facing side remains clear");
  assert.equal(sampleCityShadow(f,window,window.x1-1,0),0);
  assert.equal(sampleCityShadow(f,window,window.x2,0),0);
  assert.equal(projectedShadowOffset(sun,10,16),null);
  assert.equal(projectedShadowOffset({x:1,y:.01,z:0},100,0),null);
  const long=projectedShadowOffset({x:.99,y:.12,z:0},250,0);
  assert.ok(long&&Math.hypot(long.x,long.z)<=CITY_SHADOW_CAP.reach+1e-9);
  const duplicate=rasterCityShadows([source,source],sun,window);
  assert.deepEqual(duplicate.pixels,f.pixels,"duplicates and shared tile edges union, not stack");
});
test("courtyard holes remain open at vertical sun; bounds and quantization are deterministic",()=>{
  const source=tile([{outer:ring(-15,-10,15,10),holes:[ring(-5,-4,5,4)]}]);
  const f=rasterCityShadows([source],{x:0,y:1,z:0},window);
  assert.equal(sampleCityShadow(f,window,0,0),0);assert.ok(sampleCityShadow(f,window,10,0)>.9);
  assert.deepEqual(cityShadowWindow(.2,.4,.18),window);
  const farther=cityShadowWindow(7.2,0,.55);
  assert.equal(farther.x1-window.x1,7);assert.equal(farther.ground,.5);
  const many=tile(Array.from({length:CITY_SHADOW_CAP.buildings+16},()=>({outer:ring(0,-3,4,3)})));
  const capped=rasterCityShadows([many],sun,window);
  assert.ok(capped.buildings<=CITY_SHADOW_CAP.buildings&&capped.vertices<=CITY_SHADOW_CAP.vertices&&capped.omitted>0);
});
test("actual runtime shadow field has hard real-map exclusion, stable caching and bounded residency",()=>{
  const field=new CitySunOcclusion(true);
  const source=tile([{outer:ring(0,-3,4,3)}]);
  const sample={now:1000,center:{x:0,y:1.6,z:0},ground:0,direction:sun,sunIntensity:3,realShadows:false,visible:true,tiles:[source]};
  field.update(sample);const first=field.status();assert.equal(first.active,true);assert.equal(first.builds,1);
  field.update({...sample,now:1300});assert.equal(field.status().builds,1);
  field.update({...sample,now:1600,realShadows:true});assert.equal(field.status().active,false);assert.equal(field.status().reason,"real map");
  field.update({...sample,now:1800,sunIntensity:0});assert.equal(field.status().active,false);
  field.update({...sample,now:2000,visible:false});assert.equal(field.status().active,false);
  field.update({...sample,now:2300,tiles:[]});assert.equal(field.status().active,false);
  field.update({...sample,now:2500});assert.equal(field.status().active,true);assert.equal(field.status().builds,1);
  field.dispose();assert.equal(field.status().active,false);
  assert.equal(first.textureBytes,CITY_SHADOW_SIZE**2*4);
});
test("only private lit city materials participate, never the mansion or emissive-only markers",()=>{
  const road=new THREE.MeshStandardMaterial(),water=new THREE.MeshStandardMaterial(),far=new THREE.MeshStandardMaterial(),fixture=new THREE.MeshBasicMaterial(),mansion=new THREE.MeshStandardMaterial();
  bindCitySunReceivers({road,water,far,fixture});
  assert.ok(citySunReceives(road));assert.ok(!citySunReceives(water)&&!citySunReceives(far)&&!citySunReceives(fixture)&&!citySunReceives(mansion));
  assert.notEqual(road.customProgramCacheKey(),mansion.customProgramCacheKey());
  const previous=road.customProgramCacheKey(),version=road.version;markCitySunReceiver(road);
  assert.equal(road.customProgramCacheKey(),previous);assert.equal(road.version,version);
  const authored=new THREE.MeshStandardMaterial();authored.customProgramCacheKey=()=>"local-pattern";
  markCitySunReceiver(authored);assert.equal(authored.customProgramCacheKey(),"local-pattern|city-sun-receiver");
  for(const m of [road,water,far,fixture,mansion,authored])m.dispose();
});
function compile(node,forceWebGL){
  const renderer=new WebGPURenderer({canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){}},forceWebGL});
  renderer._bindings={getSharedBindGroup:group=>group};
  // Shader code generation only: no optional GPU device features are
  // advertised by this canvas-less fixture (textures are filterable RGBA8).
  renderer.hasFeature=()=>false;
  const geometry=new THREE.BoxGeometry(),material=new MeshBasicNodeMaterial();
  material.colorNode=vec3(node);
  const builder=renderer.backend.createNodeBuilder(new THREE.Mesh(geometry,material),renderer);
  builder.camera=new THREE.PerspectiveCamera();builder.scene=new THREE.Scene();
  try{builder.build();return builder.fragmentShader}finally{geometry.dispose();material.dispose()}
}
test("actual directional attenuation TSL code generation is spatial, bounded and single-sample in GLSL/WGSL",()=>{
  for(const webgl of [true,false]){
    const shader=compile(citySunTransmission,webgl);
    assert.match(shader,/v_positionWorld/);
    assert.match(shader,/smoothstep/);
    assert.match(shader,/if\s*\(/);
    const samples=shader.match(/\btexture(?:Sample(?:Level)?)?\s*\(/g)??[];
    assert.equal(samples.length,1,"one actual shadow texture evaluation");
  }
});
test("capture-derived horizontal diffuse irradiance compiles without extra texture sampling in either backend",()=>{
  for(const webgl of [true,false]){
    const code=compile(citySkyTint,webgl);
    assert.match(code,/normal/i);
    assert.doesNotMatch(code,/\btexture(?:Sample(?:Level)?)?\s*\(/);
  }
});
test("HDRI radiance sample excludes bright disk from diffuse energy, uses a stable texture and masks low elevation",()=>{
  const base=(x,y)=>[.32,.45,.70],withSun=(x,y)=>x===4&&y===3?[10000,10000,10000]:base(x,y);
  const a=skyRadianceCalibration(32,16,base),b=skyRadianceCalibration(32,16,withSun);
  assert.ok(Math.abs(a.scale-b.scale)<.08&&Math.abs(a.tint.x-b.tint.x)<.02);
  assert.ok(b.peak.y>0&&Math.abs(Math.hypot(b.peak.x,b.peak.y,b.peak.z)-1)<1e-9);
  assert.ok(skyDomeWeight(1,.43,0,.7)>.20);
  assert.ok(skyDomeWeight(1,.96,1,.7)>skyDomeWeight(1,.43,0,.7));
  assert.equal(skyDomeWeight(.035,.1,0,-.2),0);
  const source=new THREE.DataTexture(new Uint16Array(16*8*4).fill(THREE.DataUtils.toHalfFloat(.5)),16,8,THREE.RGBAFormat,THREE.HalfFloatType);
  for(const native of [false,true]){
    const dome=new CitySkyDome(true,native);
    assert.ok(dome.set({texture:source,key:"clear",source:"hdr"}));
    const s=dome.status();assert.equal(s.ready,true);assert.equal(s.source,"hdr");assert.equal(s.textureBytes,256*128*4*(native?2:1));
    assert.equal(dome.set({texture:source,key:"clear",source:"hdr"}),false);
    dome.dispose();assert.equal(dome.status().ready,false);
  }
  source.dispose();
});
test("actual blended sky TSL background compiles in offline GLSL and WGSL graphs",()=>{
  const scene=new THREE.Scene(),direction=new THREE.Vector3(.2,.8,.5).normalize();
  const sky=installCityCumulus(scene,direction,false);
  try{
    sky(createDaylight()(0),1000,.43,0,false);
    for(const webgl of [true,false]){
      const code=compile(scene.backgroundNode,webgl);
      assert.match(code,/smoothstep/);assert.match(code,/texture/);
    }
  }finally{sky.dispose()}
});

test("immutable residency revision avoids redundant tile identity reads, rebuilds on actual tile change",()=>{
 const field=new CitySunOcclusion(false);
 const source=tile([{outer:ring(0,-3,4,3)}]);
 const id=source.id;let reads=0;Object.defineProperty(source,"id",{get(){reads++;return id}});
 const stable=Object.freeze([source]),sample={now:1000,center:{x:0,y:1.6,z:0},ground:0,direction:sun,sunIntensity:3,realShadows:false,visible:true,tiles:stable,tileRevision:1};
 field.update(sample);const initial=reads;assert(initial>0);assert.equal(field.status().builds,1);
 for(let i=0;i<120;i++)field.update({...sample,now:2000+i*16});
 assert.equal(reads,initial,"unchanged residency does not re-read/sort tile identities");
 assert.equal(field.status().builds,1);
 field.update({...sample,now:5000,tileRevision:2});assert(reads>initial,"new residency revision revalidates actual tile IDs");assert.equal(field.status().builds,1,"same canonical IDs need no raster rebuild");
 field.dispose();
});

test("dense city shadow work can stop between buildings and produces the same complete four-channel field",()=>{
 const source=tile(Array.from({length:96},(_,i)=>({outer:ring(i%12*5-30,Math.floor(i/12)*6-23,i%12*5-26,Math.floor(i/12)*6-19)})));
 const window=cityShadowWindow(0,0,0),steps=cityShadowSteps([source],sun,window);
 let count=0,next=steps.next();
 while(!next.done){count++;next=steps.next()}
 assert.ok(count>=95);
 assert.deepEqual(next.value,rasterCityShadows([source],sun,window));
 assert.equal(next.value.buildings,96);
});
