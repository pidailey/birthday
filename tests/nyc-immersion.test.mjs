import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {climateTarget,illumination,ClimateTrack} from "../src/nyc/solar.ts";
import {nearestStreet} from "../src/nyc/model.ts";
import {nearestStreetSegment} from "../src/nyc/street-query.ts";
import {weatherPresets,readWeather,matches} from "../src/nyc/weather-state.ts";
import {createCityWeather} from "../src/nyc/weather.ts";
import {cityFogRange,blendedFogRange,cityFogView} from "../src/rooms/mansion/atmosphere-model.ts";
import {estateAtmosphere} from "../src/rooms/mansion/atmosphere.ts";
import {ESTATE_SUN_DISTANCE,createEstateSunShadows} from "../src/rooms/mansion/sun-shadows.ts";
import {walkingContact,walkingFov,pointerTurnLean} from "../src/rooms/walking.ts";
import {StreetSoundscape} from "../src/nyc/soundscape.ts";
import {footstepProfile,streetFootstep} from "../src/audio-model.ts";

const now=new Date("2026-06-21T17:00:00Z");
const byName=name=>weatherPresets.find(([k])=>k===name)[1];

test("default late clear-daylight admits strong directional beam, wet and night scenarios remain distinct",()=>{
  assert.ok(matches(readWeather(),byName("Partly cloudy")));
  const daylight=illumination(climateTarget(byName("Partly cloudy"),0,now));
  const clear=illumination(climateTarget(byName("Clear"),0,now));
  const overcast=illumination(climateTarget(byName("Overcast"),0,now));
  const rain=illumination(climateTarget(byName("Rain"),0,now));
  const night=illumination(climateTarget(byName("Night"),0,now));
  assert.ok(daylight.altitude>35&&daylight.altitude<70);
  assert.ok(daylight.sunPower>.65&&daylight.sunPower<clear.sunPower);
  assert.ok(overcast.sunPower<daylight.sunPower*.22);
  assert.ok(rain.sunPower<overcast.sunPower);
  assert.ok(night.skyFill<daylight.skyFill*.35);
  for(const name of ["Dawn","Morning","Golden hour","Blue hour"]){
    const light=illumination(climateTarget(byName(name),0,now));
    assert.ok(Number.isFinite(light.sunPower)&&Number.isFinite(light.exposure));
  }
});

test("post-rain preset gradually dries and clearing active rain is continuous",()=>{
  const wet=byName("After rain"),sample=t=>climateTarget(wet,t,now).wet;
  assert.equal(sample(0),.84);assert.equal(sample(8),.84);
  assert.ok(sample(80)<sample(40)&&sample(80)>0);
  assert.equal(sample(180),0);
  const track=new ClimateTrack(byName("Rain"),0,now);
  track.select(wet,0);
  assert.equal(track.sample(0,now).wet,1);
  assert.equal(track.sample(3000,now).rain,0);
  assert.ok(track.sample(60000,now).wet>0);
  assert.equal(track.sample(180000,now).wet,0);
});

test("linear fog active in playable Mansion and Manhattan conveys distant contrast without close haze",()=>{
  const clear=cityFogRange(0,0),storm=cityFogRange(1,1);
  assert.deepEqual(clear,{near:72,far:2200});
  assert.ok(storm.near>35&&storm.far>500&&storm.far<clear.far*.4);
  assert.ok(cityFogView("foyer")&&cityFogView("grounds")&&!cityFogView("auditorium"));
  assert.deepEqual(blendedFogRange(0,0,0,0),{near:36,far:135});
  const fog=new THREE.Fog(0xaaaaaa,36,135),sky=new THREE.Color(0xaaccee);
  const atmosphere=estateAtmosphere(fog);
  atmosphere.step("foyer",1,1,0.9);atmosphere.draw(sky);
  const inside={near:fog.near,far:fog.far};
  assert.ok(inside.far>500&&inside.near>35);
  atmosphere.step("grounds",1,.016,.9);atmosphere.draw(sky);
  assert.equal(fog.far,inside.far);assert.equal(fog.near,inside.near);
  atmosphere.step("auditorium",1,.016,.9);atmosphere.draw(sky);
  assert.ok(fog.far<inside.far&&fog.far>inside.far*.9);
  assert.equal(fog.color.getHex(),sky.getHex());
});

test("city climate supplies actual solar elevation and keeps a taller directional caster range",()=>{
  const scene=new THREE.Scene(),sun=new THREE.DirectionalLight(),ambient=new THREE.AmbientLight();
  const m=Object.fromEntries("brick brick2 stone stone2 glass glass2 closeGlass closeLit streetLampGlow streetLightPool road walkway driveway water".split(" ").map(key=>[key,new THREE.MeshStandardMaterial()]));
  const weather=createCityWeather(scene,m,sun,ambient,false);
  const camera=new THREE.PerspectiveCamera();
  weather.set(byName("Partly cloudy"));weather.update(performance.now()+4000,.03,camera,false,false);
  assert.ok(Math.abs(weather.altitude-Math.asin(weather.direction.y))<1e-6);
  assert.ok(sun.intensity>2);
  createEstateSunShadows(sun,new THREE.Group());
  assert.ok(ESTATE_SUN_DISTANCE>=150);
  assert.ok(sun.shadow.camera.far>=ESTATE_SUN_DISTANCE+100);
  weather.dispose();
});

test("moderate lens keeps aspect transition continuous without exaggerating a mobile viewport",()=>{
  assert.equal(walkingFov(16/9),63);
  assert.ok(walkingFov(.5)>95&&walkingFov(.5)<=104);
  assert.ok(Math.abs(walkingFov(.999)-walkingFov(1.001))<.25);
  assert.ok(Number.isFinite(walkingFov(NaN)));
});

test("actual movement drives equal stride cadence at 30, 60, 120 Hz, no idle or collision bob",()=>{
  function walk(hz){
    let phase=0,steps=0,last=0;
    for(let i=0;i<hz*8;i++){
      const c=walkingContact(1.7/hz,1/hz,1.7,phase);
      if(c.contact!==last){steps++;last=c.contact}
      phase=c.phase;
      assert.ok(Math.abs(c.headHeight)<=.014);
    }
    return {phase,steps};
  }
  const a=walk(30),b=walk(60),c=walk(120);
  assert.ok(Math.abs(a.phase-b.phase)<1e-9&&Math.abs(b.phase-c.phase)<1e-9);
  assert.equal(a.steps,b.steps);assert.equal(b.steps,c.steps);
  for(const dt of [.016,.12,.5,NaN]){
    const s=walkingContact(0,dt,2,8);
    assert.equal(s.phase,8);assert.equal(s.speed,0);assert.equal(s.headHeight,0);
  }
  assert.equal(pointerTurnLean(15,.033),pointerTurnLean(15/2,.033/2));
});

test("traffic pass stays world anchored, fades between events, and muffles through glazing",()=>{
  const scene=new StreetSoundscape(),road={x:18,z:38,dx:1,dz:0,before:13,after:17};
  let s=scene.sample(18,1.6,36,1,0,8,1,road);
  assert.equal(s.length,2);
  const a=s[1].position;
  s=scene.sample(20,1.6,37,1,0,8,1,{x:20,z:38,dx:1,dz:0,before:15,after:15});
  assert.deepEqual(a,s[1].position,"listener travel cannot drag passing vehicle panner");
  assert.ok(s[1].gain>0);
  for(let t=2;t<=14;t+=.1){
    const source=scene.sample(18,1.6,36,1,0,t,1,road)[1];
    assert.ok(source.position.x>=road.x-road.before-1e-8&&source.position.x<=road.x+road.after+1e-8);
    assert.equal(source.position.z,road.z);
  }
  const noExtent=new StreetSoundscape().sample(18,1.6,36,1,0,12,1,{x:18,z:38})[1];
  assert.equal(noExtent.position.x,18);assert.equal(noExtent.position.z,38);
  const silent=scene.sample(20,1.6,37,1,0,28,1,road);
  assert.equal(silent[1].gain,0);
  const distant=scene.sample(18,1.6,18,1,0,30,.20,road,true);
  assert.equal(distant.length,1);assert.ok(distant[0].gain>0&&distant[0].gain<s[0].gain*.1);
  assert.deepEqual(scene.sample(18,-8,36,1,0,9,0,road),[]);
  assert.equal(scene.sample(18,1.6,36,1,0,9,1).length,1);
});

test("dry and wet paving footsteps stay material-specific without changing indoor surfaces",()=>{
  assert.equal(streetFootstep("asphalt",0),"asphalt");
  assert.equal(streetFootstep("asphalt",.85),"wet-asphalt");
  assert.equal(streetFootstep("tile",.85),"wet-tile");
  assert.equal(streetFootstep("steel",.85),"steel");
  assert.notDeepEqual(footstepProfile("asphalt",.5),footstepProfile("tile",.5));
  assert.notDeepEqual(footstepProfile("wet-asphalt",.5),footstepProfile("asphalt",.5));
  assert.equal(footstepProfile("asphalt",.5).ring,0);
});

test("street projection exposes normalized tangent and preserves exact mapped extent",()=>{
  // Centerline coordinates are decimetres relative to the tile.
  const tile={id:"1,0",centers:[["Side street",1,90,[0,0,0,100,100,100]]]};
  const vertical=nearestStreetSegment([tile],515,4);
  assert.equal(vertical.name,"Side street");assert.equal(vertical.kind,1);
  assert.equal(vertical.distance,3);assert.equal(vertical.x,512);assert.equal(vertical.z,4);
  assert.equal(vertical.dx,0);assert.equal(vertical.dz,1);
  assert.ok(Math.abs(vertical.before-4)<1e-8&&Math.abs(vertical.after-6)<1e-8);
  const horizontal=nearestStreetSegment([tile],518,11);
  assert.equal(horizontal.distance,1);assert.equal(horizontal.dx,1);assert.equal(horizontal.dz,0);
  assert.ok(Math.abs(horizontal.before-6)<1e-8&&Math.abs(horizontal.after-4)<1e-8);
  const endpoint=nearestStreetSegment([tile],525,11);
  assert.equal(endpoint.after,0);assert.equal(endpoint.before,10);
  const zero=nearestStreetSegment([{id:"0,0",centers:[["zero",1,0,[0,0,0,0]]]}],1,2);
  assert.equal(zero.dx,0);assert.equal(zero.dz,0);assert.equal(zero.before,0);assert.equal(zero.after,0);
  // Exact historical nearest-point/status parity; only new output fields
  // differ and the original pinned offline source remains untouched.
  for(const [x,z] of [[515,4],[518,11],[525,11],[510,0],[515,7.5]]){
    const {dx,dz,before,after,...projection}=nearestStreetSegment([tile],x,z);
    assert.deepEqual(projection,nearestStreet([tile],x,z));
  }
});
