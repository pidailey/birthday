import test from 'node:test';import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';import {gunzipSync} from 'node:zlib';
import * as T from 'three';import {MeshPhysicalNodeMaterial,WebGPURenderer} from 'three/webgpu';import {lights} from 'three/tsl';
import {RectAreaLightTexturesLib} from "three/addons/lights/RectAreaLightTexturesLib.js";
import {snapshotTraceScene} from "../src/rooms/photo-trace-scene.ts";
import {displayPins,TimesSquareDisplays,prepareTimesSquareDisplays} from '../src/nyc/times-square-displays.ts';
import {screenPlateRadiance,screenBrightness} from '../src/nyc/times-square-art.ts';
import {markCityExterior} from '../src/nyc/lighting-scope.ts';
import {CityLedRectAreaLight,CityLedRectAreaLightNode,initializeLedLTC,TimesSquareDirectLighting,ledRectCandidates,ledPlatePhotometry,ledReceiverFade} from '../src/nyc/times-square-lighting.ts';
import {paving,setWetness} from '../src/nyc/pavement.ts';
import {createFacadeWeather} from '../src/nyc/city-wet-material-node.ts';import {glazing} from '../src/nyc/facade-glazing.ts';
const read=n=>readFileSync(new URL('../public/nyc-data/'+n,import.meta.url)),manifest=JSON.parse(read('manifest.json'));
const tile=async id=>{const [pack,off,len]=manifest.tiles[id],b=read(pack).subarray(off,off+len),t=JSON.parse(gunzipSync(b));assert.ok(await prepareTimesSquareDisplays(t,b.buffer.slice(b.byteOffset,b.byteOffset+b.length),manifest));return t};
const close=(a,b,tol=1e-7)=>assert.ok(Math.abs(a-b)<tol,`${a} vs ${b}`);
const front=(p,seg=0,d=25)=>{const a=p.path[seg],b=p.path[seg+1],dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz);return {x:(a[0]+b[0])/2+d*dz/l,z:(a[1]+b[1])/2-d*dx/l}};
const canvas=()=>{const grad={addColorStop(){}};const ctx=new Proxy({createLinearGradient:()=>grad,createRadialGradient:()=>grad,measureText:t=>({width:t.length*48})},{get:(a,k)=>a[k]??(()=>{}),set:(a,k,v)=>{a[k]=v;return true}});return {width:0,height:0,getContext:()=>ctx}};
function lamps(root){return root.getObjectByName('Bounded original LED LTC receiver lights')?.children??[]}
function emitted(light){return [light.color.r*light.intensity,light.color.g*light.intensity,light.color.b*light.intensity]}

test('actual source segments use exact dimensions, local outward direction and authored palette only (no curved-chord geometry)',()=>{
 for(const pin of displayPins){for(let segment=0;segment<pin.path.length-1;segment++){
  const chosen=ledRectCandidates(pin,front(pin,segment)).find(c=>c.segment===segment);assert.ok(chosen);
  const a=pin.path[segment],b=pin.path[segment+1],dx=b[0]-a[0],dz=b[1]-a[1],n=Math.hypot(dx,dz);
  close(chosen.width,n);close(chosen.height,pin.top-pin.bottom);close(chosen.center[0],(a[0]+b[0])/2);close(chosen.center[1],(pin.top+pin.bottom)/2);close(chosen.center[2],(a[1]+b[1])/2);close(chosen.normal[0],dz/n);close(chosen.normal[1],-dx/n);
  assert.equal(ledRectCandidates(pin,front(pin,segment,-25)).some(c=>c.segment===segment),false);
  assert.equal(ledRectCandidates(pin,front(pin,segment,300)).some(c=>c.segment===segment),false);
 }}
 assert.equal(ledReceiverFade(0),1);assert.equal(ledReceiverFade(125),.5);assert.equal(ledReceiverFade(150),0);
 const a=ledPlatePhotometry({plate0:0,plate1:1,blend:0,brightness:screenBrightness(0)}),b=ledPlatePhotometry({plate0:0,plate1:1,blend:1,brightness:screenBrightness(0)}),c=ledPlatePhotometry({plate0:0,plate1:1,blend:.5,brightness:screenBrightness(0)});
 assert.notDeepEqual(a.color,b.color);assert.ok(a.color[0]>a.color[2]);assert.ok(b.color[1]>b.color[0]);for(let i=0;i<3;i++)close(c.color[i]*c.intensity,(a.color[i]*a.intensity+b.color[i]*b.intensity)*.5);
 assert.ok([0,1,2,3].every(i=>screenPlateRadiance(i).every(v=>v>0&&v<1)));assert.equal(screenPlateRadiance(99),null);assert.equal(ledPlatePhotometry({plate0:0,plate1:99,blend:0,brightness:1}),null);
});

test('actual five admitted LED mesh owners feed fixed local area-light slots, source transforms follow rotated estate and exact retirement',async()=>{
 const a=await tile('10,-1'),b=await tile('11,-1');
 for(const limit of [2,3]){
   const root=new T.Group();markCityExterior(root);root.position.set(18,3,-11);root.rotation.y=.42;
   const d=new TimesSquareDisplays(root,false,canvas,()=>1000,limit),focus=front(displayPins[0]);d.observe(a);d.observe(b);
   for(let i=0;i<5;i++)d.animate(.5,focus,0);
   assert.equal(d.status().active,5);const initial=lamps(root).slice();assert.equal(initial.length,limit);
   assert.ok(d.status().directLights.active>0&&d.status().directLights.active<=limit);
   root.updateMatrixWorld(true);
   for(const l of initial.filter(l=>l.intensity>0)){
     const record=d.status().directLights.lights[initial.indexOf(l)],p=displayPins.find(p=>p.id===record.id),c=ledRectCandidates(p,focus).find(c=>c.segment===record.segment);
     assert.ok(l instanceof CityLedRectAreaLight);assert.equal(l.castShadow,false);assert.equal(l.shadow,undefined);assert.equal(l.userData.cityStreetReceiverOnly,true);assert.equal(l.userData.cityLedReceiverOnly,true);
     close(l.width,c.width);close(l.height,c.height);for(let i=0;i<3;i++)close(l.position.toArray()[i],c.center[i]);
     const n=new T.Vector3(0,0,-1).applyQuaternion(l.getWorldQuaternion(new T.Quaternion())),want=new T.Vector3(c.normal[0],0,c.normal[1]).applyQuaternion(root.quaternion);assert.ok(n.distanceTo(want)<1e-6);
   }
   const colors=initial.map(emitted);d.animate(11.8,focus,1);assert.ok(initial.some((l,i)=>emitted(l).some((v,k)=>Math.abs(v-colors[i][k])>1e-4)));assert.deepEqual(lamps(root),initial);
   d.forget('10,-1');assert.ok(d.status().directLights.lights.every(l=>l.id===null||displayPins.find(p=>p.id===l.id).tile==='11,-1'));
   d.forget('11,-1');assert.equal(d.status().directLights.active,0);assert.ok(initial.every(l=>l.intensity===0));assert.equal(lamps(root).length,0);
   d.observe(a);d.observe(b);d.animate(13,focus,0);assert.deepEqual(lamps(root),initial);const retired=[];initial.forEach(l=>l.addEventListener('dispose',()=>retired.push(l)));d.dispose();assert.deepEqual(retired,initial);assert.equal(lamps(root).length,0);
 }
});

test('scope and failed/revoked source lifecycle: no stale light after native childadded, no repeated allocation fault',()=>{
 const root=new T.Group();markCityExterior(root);const mesh=new T.Group();root.add(mesh);let valid=true;const p=displayPins[0],focus=front(p),source={pin:p,mesh,plate0:0,plate1:1,blend:0,brightness:1,current:()=>valid};
 const owner=new TimesSquareDirectLighting(root,3);
 root.addEventListener('childadded',e=>{if(e.child===owner.group)valid=false});owner.update([source],focus);assert.equal(owner.status().active,0);assert.equal(owner.group.parent,null);
 valid=true;owner.update([source],focus);assert.equal(owner.status().active,0);assert.equal(owner.group.parent,null);owner.dispose();
 const second=new TimesSquareDirectLighting(root,2);valid=true;const bad=e=>{if(e.child===second.group)throw Error('native add fault')};root.addEventListener('childadded',bad);second.update([source],focus);assert.equal(second.status().faults,1);assert.equal(second.status().active,0);assert.equal(second.group.parent,null);
 root.removeEventListener('childadded',bad);second.update([source],focus);assert.equal(second.status().faults,1);assert.equal(second.group.parent,null);second.dispose();
});

test('one native LTC table lifetime and exact scoped-photo omission preserve ordinary lights',()=>{
 initializeLedLTC();const table=[RectAreaLightTexturesLib.LTC_HALF_1,RectAreaLightTexturesLib.LTC_HALF_2,RectAreaLightTexturesLib.LTC_FLOAT_1,RectAreaLightTexturesLib.LTC_FLOAT_2];
 assert.deepEqual(table.map(t=>t.image.data.byteLength),[32768,32768,65536,65536]);assert.ok(table.every(t=>t.image.width===64&&t.image.height===64&&!t.generateMipmaps));initializeLedLTC();assert.deepEqual(table,[RectAreaLightTexturesLib.LTC_HALF_1,RectAreaLightTexturesLib.LTC_HALF_2,RectAreaLightTexturesLib.LTC_FLOAT_1,RectAreaLightTexturesLib.LTC_FLOAT_2]);
 const scene=new T.Scene(),root=new T.Group(),g=new T.BoxGeometry(),m=new T.MeshStandardMaterial(),mesh=new T.Mesh(g,m),pin=displayPins[0];scene.add(root);markCityExterior(root);root.add(mesh);
 const scoped=new TimesSquareDirectLighting(root,1),source={pin,mesh,plate0:0,plate1:1,blend:.5,brightness:1,current:()=>true};scoped.update([source],front(pin));const actual=lamps(root)[0];assert.ok(actual.intensity>0);
 const ordinary=new T.RectAreaLight(0xffeeab,2,3,4),spot=new T.SpotLight(0xffffff,5);ordinary.name='original ordinary area';spot.name='original ordinary spot';scene.add(ordinary,spot,spot.target);
 const shot=snapshotTraceScene(scene,new T.PerspectiveCamera(),{maxBytes:500000,maxTriangles:100,maxInstances:10});
 try{const areas=shot.world.children.filter(o=>o.isRectAreaLight),spots=shot.world.children.filter(o=>o.isSpotLight);assert.deepEqual(areas.map(o=>o.name),['original ordinary area']);assert.equal(areas[0].intensity,2);assert.deepEqual(spots.map(o=>o.name),['original ordinary spot']);assert.equal(spots[0].intensity,5);assert.ok(actual.intensity>0&&actual.parent===scoped.group)}
 finally{shot.dispose();scoped.dispose();g.dispose();m.dispose();ordinary.dispose();spot.dispose()}
});

test('actual native Three LTC builds diffuse/specular on wet pavement and actual near glass in WebGL and WGSL; House/LED receivers omitted',()=>{
 initializeLedLTC();
 for(const forceWebGL of [true,false]){
  const renderer=new WebGPURenderer({forceWebGL,canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){}}});renderer._bindings={getSharedBindGroup:g=>g};renderer.hasFeature=()=>false;
  if(forceWebGL)renderer.backend.extensions={has:()=>false};
  const scene=new T.Scene(),city=new T.Group(),house=new T.Group();markCityExterior(city);scene.add(city,house);const l=new CityLedRectAreaLight(0xffb56b,2,8,12);l.position.set(2,9,4);city.add(l);
  const weather=createFacadeWeather();weather.wet.value=1;weather.rain.value=.8;
  const roadMap=new T.DataTexture(new Uint8Array([128,128,128,255]),1,1),road=paving()(roadMap,true),glass=glazing(true,weather);setWetness(road,1,.8);
  for(const [material,parent] of [[road,city],[glass,city],[new MeshPhysicalNodeMaterial(),house],[Object.assign(new MeshPhysicalNodeMaterial(),{userData:{cityOriginalLed:true}}),city]]){
   const g=new T.BoxGeometry(),count=g.attributes.position.count;g.setAttribute('color',new T.BufferAttribute(new Float32Array(count*3).fill(.75),3));g.setAttribute('roomLayout',new T.BufferAttribute(new Float32Array(count*4).fill(.5),4));
   const mesh=new T.Mesh(g,material);parent.add(mesh);const builder=renderer.backend.createNodeBuilder(mesh,renderer);builder.camera=new T.PerspectiveCamera();builder.scene=scene;builder.lightsNode=lights([l]);
   try{
     assert.ok(l._lightNode===CityLedRectAreaLightNode);builder.build();const fs=builder.fragmentShader;
     if(material===road||material===glass){const native=new CityLedRectAreaLightNode(l).setupDirectRectArea(builder);assert.equal(native.ltc_1.value,RectAreaLightTexturesLib.LTC_HALF_1);assert.equal(native.ltc_2.value,RectAreaLightTexturesLib.LTC_HALF_2);assert.match(fs,/100\.0/);assert.match(fs,/150\.0/);assert.ok((fs.match(/texture(?:Sample|Load|Lod)?\s*\(/g)??[]).length>=2);assert.match(fs,/directSpecular/);assert.match(fs,/directDiffuse/);console.log(forceWebGL?'GLSL':'WGSL',material===road?'wet road':'wet glass',fs.length)}
     else{assert.doesNotMatch(fs,/smoothstep\(\s*100\.0\s*,\s*150\.0/);assert.equal(new CityLedRectAreaLightNode(l).setupDirectRectArea(builder),undefined)}
   }finally{mesh.removeFromParent();g.dispose();material.dispose()}
  }
  roadMap.dispose();l.dispose();
 }
});
