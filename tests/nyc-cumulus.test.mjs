import {test} from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {cumulusDensity,cumulusField,cumulusThreshold,sharedSkyObscuration,installCityCumulus} from "../src/nyc/cumulus-sky.ts";
import {climateTarget,illumination} from "../src/nyc/solar.ts";
import {clearSkyProbeYaw,clearSkySunDirection} from "../src/nyc/sky.ts";
import {createDaylight} from "../src/rooms/mansion/daylight.ts";
import {weatherPresets} from "../src/nyc/weather-state.ts";

test("cumulus field is seamless deterministic and cloud coverage varies without external assets",()=>{
  const size=64,field=cumulusField(size);
  assert.equal(field.length,size*size*4);assert.deepEqual(field,cumulusField(size));
  for(let i=0;i<100;i++){
    const u=i/100,v=.37+i/91,n=cumulusDensity(u,v);assert.ok(n>=0&&n<=1);
    assert.ok(Math.abs(n-cumulusDensity(u+1,v-1))<1e-12);
  }
  const values=Array.from({length:size*size},(_,i)=>field[i*4]/255);
  const cover=c=>values.filter(n=>n>cumulusThreshold(c)).length/values.length;
  assert.ok(cover(.1)>.15&&cover(.1)<.5);assert.ok(cover(.51)>cover(.1)+.18);assert.ok(cover(.89)>.7);
});
test("Manhattan clear daylight has lower diffuse fill than overcast, and every preset is bounded",()=>{
  const utc=new Date("2026-06-21T17:00:00Z");
  const states=weatherPresets.map(([,p])=>illumination(climateTarget(p,0,utc)));
  assert.ok(states[1].sunPower>states[2].sunPower*3);
  assert.ok(states[1].skyFill<states[2].skyFill*.65);
  assert.ok(states[1].groundBounce<states[2].groundBounce);
  // The deliberate night recalibration retains illuminated fixtures without
  // flooding unlit outdoor surfaces with a bright daytime ambient floor.
  assert.ok(states[4].skyFill<states[1].skyFill*.35);
  for(const s of states){assert.ok(s.skyFill>=.28&&s.skyFill<=2.7);assert.ok(s.groundBounce>=.44&&s.groundBounce<=.67)}
});
test("clear reflection probe rotates azimuth without tilting the horizon",()=>{
  const up=new THREE.Vector3(0,1,0),source=clearSkySunDirection();
  for(const sun of [new THREE.Vector3(1,.8,-2),new THREE.Vector3(-2,.5,1),new THREE.Vector3(2,.1,4)]){
    const rotated=source.clone().applyAxisAngle(up,clearSkyProbeYaw(sun));
    assert.ok(Math.abs(rotated.y-source.y)<1e-12);
    const a=new THREE.Vector2(rotated.x,rotated.z).normalize(),b=new THREE.Vector2(sun.x,sun.z).normalize();assert.ok(a.dot(b)>1-1e-12);
  }
  assert.equal(clearSkyProbeYaw(up),0);
});
test("city-only background retains the shared procedural lifecycle across day, storm and night",()=>{
  const direction=new THREE.Vector3(.2,.8,.5).normalize(),sample=createDaylight()(0);
  for(const mobile of [false,true]){
    const scene=new THREE.Scene(),update=installCityCumulus(scene,direction,mobile),node=scene.backgroundNode;
    assert.ok(node);update(sample,1,.1,0,false);update(sample,2,.51,0,true);update(sample,3,.97,1,false);update(sample,4,.1,0,false);
    assert.equal(scene.backgroundNode,node);assert.equal(scene.children.length,0);update.dispose();assert.equal(scene.backgroundNode,null);
  }
});

test("partial cloud puffs do not feed shared sky storm tint, but dense cloud or rain does",()=>{
  for(const dryCover of [0,.1,.43,.51,.56])assert.equal(sharedSkyObscuration(dryCover,0),0);
  const overcast=sharedSkyObscuration(.89,0),heavy=sharedSkyObscuration(.97,1);
  assert.ok(overcast>.75&&overcast<1);
  assert.equal(heavy,1);
  assert.equal(sharedSkyObscuration(.43,.4),.4);
  // No sudden switch between clear/overcast, and neither precipitation
  // nor dense cloud can paradoxically make the broad sky less obscured.
  for(let i=0;i<100;i++){
    const x=i/100,y=(i+1)/100;
    for(const rain of [0,.2,.6,1])assert.ok(sharedSkyObscuration(x,rain)<=sharedSkyObscuration(y,rain));
    for(const cover of [.1,.51,.89,.97])assert.ok(sharedSkyObscuration(cover,x)<=sharedSkyObscuration(cover,y));
  }
  assert.equal(sharedSkyObscuration(NaN,NaN),0);
  assert.equal(sharedSkyObscuration(3,0),1);
});
