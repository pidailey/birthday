import {test} from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {paving,pavingWeather,setWetness} from "../src/nyc/pavement.ts";
import {wetBasinPixels,WET_FIELD_SIZE} from "../src/nyc/pavement-field.ts";
import {basinDepth,exposedPaving,wetPavingWeights,wetPavingRoughness,rippleStrength} from "../src/nyc/wet-pavement-model.ts";
import {ClimateTrack} from "../src/nyc/solar.ts";
import {CORE_BOUNDS} from "../src/rooms/mansion/core-bounds.ts";
const close=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,JSON.stringify([a,b]));
test("existing texture alpha carries a deterministic coherent basin field with sparse separate sidewalk pooling",()=>{
  const pixels=wetBasinPixels(),same=wetBasinPixels();
  assert.equal(pixels.length,WET_FIELD_SIZE**2);assert.deepEqual(pixels,same);
  const wetWeight=(road,wet,p)=>wetPavingWeights(road,wet,1,1,.6,basinDepth(p/255,.52,.05,.04));
  const area=(road,wet)=>pixels.reduce((n,p)=>n+(wetWeight(road,wet,p).pool>.5?1:0),0)/pixels.length;
  assert.equal(area(true,0),0);assert.equal(area(false,0),0);
  assert.ok(area(true,.34)<.01&&area(false,.34)<.01);
  assert.ok(area(true,1)>.17&&area(true,1)<.30);
  assert.ok(area(false,1)>.045&&area(false,1)<.13);
  assert.ok(area(true,.84)<area(true,1)&&area(false,.84)<area(false,1));
  const n=WET_FIELD_SIZE;
  let sum=0,border=0;
  for(let z=0;z<n;z++){
    border+=Math.abs(pixels[z*n]-pixels[z*n+n-1]);
    for(let x=1;x<n;x++)sum+=Math.abs(pixels[z*n+x]-pixels[z*n+x-1]);
  }
  assert.ok(border/n<sum/(n*(n-1))*2.5+2,"wrapped basin has no hard alpha texture seam");
});
test("dry matches existing roughness; rain gradually fills film then separate pools, steep and covered surfaces remain unpooled",()=>{
  const b=basinDepth(.95,.52,.2,0);
  for(const road of [true,false]){
    const dry=wetPavingWeights(road,0,1,1,.65,b);
    assert.deepEqual(dry,{film:0,pool:0,darkening:1});
    close(wetPavingRoughness(.81,road,dry.film,dry.pool,0),.81);
    const damp=wetPavingWeights(road,.27,1,1,.65,b),heavy=wetPavingWeights(road,1,1,1,.65,b);
    assert.ok(damp.film>0&&damp.pool===0&&heavy.pool>damp.pool&&heavy.darkening<damp.darkening);
    assert.ok(wetPavingRoughness(.81,road,heavy.film,heavy.pool,1)<.12);
    assert.ok(wetPavingRoughness(.81,road,heavy.film,heavy.pool,0)<wetPavingRoughness(.81,road,heavy.film,heavy.pool,1));
    const ramp=wetPavingWeights(road,1,.96,1,.65,b);
    assert.ok(ramp.film>0&&ramp.pool===0,"slope drains water");
    const covered=wetPavingWeights(road,1,1,exposedPaving(18,0,5),.65,b);
    assert.deepEqual(covered,{film:0,pool:0,darkening:1});
    assert.ok(exposedPaving(CORE_BOUNDS.x2+.35,0,5)>.999);
    assert.ok(exposedPaving(18,0,28)>.999&&exposedPaving(18,10,5)>.999);
  }
});
test("wetting and drying use the existing weather clock, ripple rings disappear with rainfall or distance",()=>{
  const track=new ClimateTrack({condition:"clear",time:"day"},0,new Date("2026-06-21T16:00Z"));
  track.select({condition:"rain",time:"day"},0);
  const early=track.sample(1000),middle=track.sample(2200),soaked=track.sample(4000);
  assert.ok(early.wet<middle.wet&&middle.wet<soaked.wet&&soaked.wet>.99);
  track.select({condition:"clear",time:"day"},4000);
  const after=track.sample(7000),dry=track.sample(30000);
  assert.ok(after.rain<.01&&after.wet>.8&&dry.wet===0);
  assert.notEqual(rippleStrength(.85,.8,2,.18,.4),0);
  assert.equal(rippleStrength(0,.7,2,.18,.4),0);
  assert.equal(rippleStrength(.9,0,2,.18,.4),0);
  assert.equal(rippleStrength(.9,.8,30,.18,.4),0);
  assert.equal(rippleStrength(.9,.8,2,.18,1),0);
});
test("active opaque paving has shader wet controls shared only per world and bounded material ownership",()=>{
  const make=paving(),road=make(new THREE.Texture(),true),walk=make(new THREE.Texture()),other=paving()(new THREE.Texture());
  for(const m of [road,walk,other]){
    assert.ok(m.colorNode&&m.normalNode&&m.roughnessNode);
    assert.deepEqual(m.userData.wetPaving,{basin:"existing-alpha",nearRainRipples:true,protectedCore:true});
    assert.equal(m.transparent,false);assert.equal(m.depthWrite,true);
    assert.equal(m.metalness,0);
  }
  setWetness(road,1.2,.67);
  assert.deepEqual(pavingWeather(road),{wet:1,rainfall:.67});
  assert.deepEqual(pavingWeather(walk),{wet:1,rainfall:.67});
  assert.deepEqual(pavingWeather(other),{wet:0,rainfall:0});
  setWetness(walk,NaN,Infinity);
  assert.deepEqual(pavingWeather(road),{wet:0,rainfall:0});
  for(const m of [road,walk,other]){m.map.dispose();m.dispose();assert.equal(pavingWeather(m),null)}
});


test("cinematic desktop full rain uses the established bounded Ultra particle budget, without increasing mobile or Performance counts",async()=>{
 const {cityRainBudget}=await import("../src/nyc/weather.ts");
 assert.equal(cityRainBudget(false,true,true),880);
 assert.equal(cityRainBudget(false,true,false),300);
 assert.equal(cityRainBudget(false,false,false),680);
 assert.equal(cityRainBudget(true,true,true),120);
 assert.equal(cityRainBudget(true,false,true),210);
});
