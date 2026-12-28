import assert from "node:assert/strict";
import test from "node:test";
import {BoxGeometry,Color,Group,Mesh,MeshPhysicalMaterial,PerspectiveCamera,Scene,Vector3} from "three";
import {MeshPhysicalNodeMaterial,MeshSSSNodeMaterial,WebGPURenderer} from "three/webgpu";
import {lights} from "three/tsl";
import {CORE,SUITES,UPPER} from "../src/rooms/mansion/layout.ts";
import {ORIGINAL_ORIGIN,ORIGINAL_ROOM} from "../src/rooms/mansion/legacy-room/layout.ts";
import {markCityExterior} from "../src/nyc/lighting-scope.ts";
import {readFileSync} from "node:fs";
import {stripTypeScriptTypes} from "node:module";
// The unchanged production owner has Vite-only extensionless imports.
// Exercise its exact standalone proxy function, not a mocked clone path.
const lighting=readFileSync(new URL("../src/rooms/mansion/lighting.ts",import.meta.url),"utf8");
const keepFixtureLights=new Function(stripTypeScriptTypes(lighting.slice(lighting.indexOf("export function keepFixtureLights(")).replace(/^export /gm,""),{mode:"strip"})+"\nreturn keepFixtureLights;")();
import {HOUSE_PRACTICAL,HOUSE_ROOM_CCT,photopic,authoredLinearRGB,housePracticalWhite,housePracticalColor,housePracticalTemperature,housePracticalPower,houseShadeParams,houseShadeGain,housePracticalIncident,housePracticalReceiverBounds,houseReceiverGain,housePracticalEmission} from "../src/rooms/mansion/house-practical-photometry-model.ts";
import {HousePracticalPointLight,HousePracticalPointLightNode,createHousePracticalLight,setHousePracticalRoom,setHousePracticalPower,makeHousePracticalShade,setHousePracticalShadeEmission} from "../src/rooms/mansion/house-practical-photometry.ts";
const near=(a,b,t=1e-8)=>assert.ok(Math.abs(a-b)<t,`${a} vs ${b}`);
test("per-room desk and bedside CCT are original distinct chromaticities with preserved authored photopic intensity",()=>{
 const values=Object.keys(HOUSE_ROOM_CCT);
 assert.equal(values.length,5);
 for(const role of ["desk","bed"]){
  const original=new Color(HOUSE_PRACTICAL[role].oldHex);
  const y=photopic([original.r,original.g,original.b]);
  near(photopic(authoredLinearRGB(HOUSE_PRACTICAL[role].oldHex)),y,1e-7);
  assert.equal(new Set(values.map(room=>housePracticalTemperature(role,room))).size,5);
  for(const room of values){
   const t=housePracticalTemperature(role,room),rgb=housePracticalColor(role,room);
   near(photopic(housePracticalWhite(t)),1);near(photopic(rgb),y,1e-7);
   assert.ok(rgb.every(x=>Number.isFinite(x)&&x>=0));
  }
 }
 for(const room of values){const a=housePracticalColor("desk",room),b=housePracticalColor("bed",room);
  assert.ok(a[0]/a[2]<b[0]/b[2],"bedside warmer than desk");
 }
});
test("actual shade opening angle, diffuse linen and native inverse-square preserve outgoing luminous flux",()=>{
 for(const role of ["desk","bed"]){
  const p=houseShadeParams(role);assert.ok(p.bottomCos<p.topCos);
  assert.ok(houseShadeGain(role,0)<1);assert.ok(houseShadeGain(role,-1)>1&&houseShadeGain(role,1)>1);
  let integrated=0;for(let i=0;i<20000;i++)integrated+=houseShadeGain(role,-1+(i+.5)*2/20000)/20000;
  near(integrated,1,1e-7);
  const r=HOUSE_PRACTICAL[role].range;
  const expected=4*((1-(.65/r)**4)/(1-(1.3/r)**4))**2;
  near(housePracticalIncident(role,.65,-1)/housePracticalIncident(role,1.3,-1),expected,1e-8);
  assert.equal(housePracticalIncident(role,r,-1),0);assert.equal(housePracticalIncident(role,.5,1,0,1),0);
  const light=createHousePracticalLight(role);assert.equal(light.decay,2);assert.equal(light.distance,r);
  assert.equal(light.castShadow,false);assert.equal(light.intensity,0);
  setHousePracticalPower(light,.4,.8);near(light.intensity,HOUSE_PRACTICAL[role].sceneCd*.4*.9);
  setHousePracticalPower(light,true,1);assert.equal(light.intensity,HOUSE_PRACTICAL[role].sceneCd);
  setHousePracticalPower(light,false,1);assert.equal(light.intensity,0);light.dispose();
 }
});
test("all five actual bedroom regions receive only their movable fixture; walls and adjacent floors do not leak",()=>{
 const original=[ORIGINAL_ORIGIN.x,1.2,ORIGINAL_ORIGIN.z],bounds=housePracticalReceiverBounds(original);
 assert.equal(bounds.room,"L1");assert.equal(houseReceiverGain(bounds,original),1);
 assert.equal(houseReceiverGain(bounds,[ORIGINAL_ROOM.x2+.3,1.2,ORIGINAL_ORIGIN.z]),0);
 for(const s of SUITES){
  const pos=[(s.x1+s.x2)/2,UPPER+1.2,(s.z1+s.z2)/2],b=housePracticalReceiverBounds(pos);
  assert.equal(b.room,s.id);assert.equal(houseReceiverGain(b,pos),1);
  assert.equal(houseReceiverGain(b,[s.x1,pos[1],pos[2]]),1);
  assert.equal(houseReceiverGain(b,[s.x1-.4,pos[1],pos[2]]),0);
  assert.equal(houseReceiverGain(b,[pos[0],0,pos[2]]),0);
 }
 assert.equal(housePracticalReceiverBounds([CORE.x1-50,1,CORE.z1-30]),null);
 assert.equal(housePracticalReceiverBounds([NaN,2,0]),null);
});
test("existing keepFixtureLights proxy clones retain custom node, update color/power with room movement and disappear with hidden rig",()=>{
 const scene=new Scene(),rig=new Group();scene.add(rig);
 const lamp=createHousePracticalLight("desk","L1");lamp.position.set(0,1.15,0);rig.add(lamp);
 rig.position.set(ORIGINAL_ORIGIN.x,0,ORIGINAL_ORIGIN.z);setHousePracticalPower(lamp,1,.8);
 const update=keepFixtureLights(scene,[],[rig]);update();
 const proxy=scene.children.find(o=>o!==rig&&o.isPointLight);
 assert.ok(proxy instanceof HousePracticalPointLight);assert.equal(proxy._lightNode,HousePracticalPointLightNode);
 assert.equal(proxy.userData.housePracticalRole,"desk");near(proxy.intensity,lamp.intensity);
 assert.deepEqual(proxy.color.toArray(),lamp.color.toArray());
 const oldColor=proxy.color.toArray(),s=SUITES[0];rig.position.set((s.x1+s.x2)/2,UPPER,(s.z1+s.z2)/2);
 setHousePracticalRoom(lamp,s.id);update();assert.notDeepEqual(proxy.color.toArray(),oldColor);
 assert.deepEqual(proxy.position.toArray(),lamp.getWorldPosition(new Vector3()).toArray());
 assert.equal(housePracticalReceiverBounds(proxy.position.toArray()).room,s.id);
 assert.equal(scene.children.filter(o=>o.isPointLight).length,1);
 rig.visible=false;update();assert.equal(proxy.intensity,0);
 proxy.dispose();lamp.dispose();
 const city=new Group();markCityExterior(city);const node=new HousePracticalPointLightNode(createHousePracticalLight("bed"));
 assert.equal(node.setupDirect({object:city}),undefined);
});
test("runtime-only linen shade, visible fixture tint and glow remain energy-calibrated, with no baked material mutation",()=>{
 const source=new MeshPhysicalMaterial({color:0xffffff,emissive:0xffffff,emissiveIntensity:0,roughness:.93});
 const shade=makeHousePracticalShade(source,"desk",0xffffff,"L2");
 assert.ok(shade instanceof MeshSSSNodeMaterial&&shade.thicknessColorNode);assert.equal(shade.userData.thinScatter,"linen");
 assert.equal(shade.emissiveIntensity,0);near(photopic(shade.emissive.toArray()),1);
 const before=shade.emissive.toArray();setHousePracticalShadeEmission(shade,"desk",0xffffff,"L3");
 assert.notDeepEqual(shade.emissive.toArray(),before);near(photopic(shade.emissive.toArray()),1);
 const base=[1,.89,.69];assert.deepEqual(housePracticalEmission("bed",base,1,0,"L2"),base);
 near(photopic(housePracticalEmission("bed",base,2,1,"L3")),photopic(base)*2);
 shade.dispose();
});
test("actual custom native direct point receiver and existing linen SSS build for GLSL and WGSL",()=>{
 for(const forceWebGL of [true,false]){
  const renderer=new WebGPURenderer({forceWebGL,canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){}}});
  renderer._bindings={getSharedBindGroup:group=>group};renderer.hasFeature=()=>false;
  const lamp=createHousePracticalLight("desk","L2");setHousePracticalPower(lamp,1,1);
  const room=SUITES[0];lamp.position.set((room.x1+room.x2)/2,UPPER+1.15,(room.z1+room.z2)/2);
  const linen=makeHousePracticalShade(new MeshPhysicalMaterial({color:0xffffff,roughness:.93}),"desk",0xffffff,"L2");
  for(const material of [new MeshPhysicalNodeMaterial(),linen]){
   material.lightsNode=lights([lamp]);
   const scene=new Scene(),geometry=new BoxGeometry(),mesh=new Mesh(geometry,material);scene.add(mesh,lamp);
   try{
    const b=renderer.backend.createNodeBuilder(mesh,renderer);b.camera=new PerspectiveCamera();b.scene=scene;b.build();
    const fs=b.fragmentShader;
    assert.match(fs,/0\.62/);assert.match(fs,/0\.18/);assert.match(fs,/0\.02/);assert.match(fs,/smoothstep\(/);
    assert.match(fs,/pow\(/);assert.match(fs,/cameraViewMatrix/);
    if(material===linen){
      // r187 inlines the actual direct-light scattering lobe. Its linen
      // power 3.5, tint (.95,.94,.88), distortion .13 and gain .11
      // survive into the generated fragment shader rather than a fake glow.
      assert.match(fs,/3\.5/);assert.match(fs,/0\.95.*0\.94.*0\.88/);assert.match(fs,/0\.13/);assert.match(fs,/0\.11/);
    }
   }finally{geometry.dispose();material.dispose()}
  }
  lamp.dispose();
 }
});
