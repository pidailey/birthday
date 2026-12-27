import test from "node:test";
import assert from "node:assert/strict";
import * as THREE from "three";
import {readFileSync} from "node:fs";
import {URBAN_LAYER,urbanAirProfile,meanLayerDensity,urbanLayerFactor,combinedFogFactor,easeUrbanAmount} from "../src/rooms/mansion/urban-atmosphere-model.ts";
import {estateAtmosphere} from "../src/rooms/mansion/atmosphere.ts";
import {urbanGradeLinear,URBAN_GRADE} from "../src/rooms/urban-color-grade.ts";
const day={rain:0,haze:.43*.32,wet:0,hour:15.3};
const storm={rain:1,haze:.90,wet:1,hour:15.3};
test("default clear and partial daylight stay unchanged; humid rain and dawn motivate an actual low height layer",()=>{
 assert.deepEqual(urbanAirProfile(day),{density:0,grade:0});
 const rainy=urbanAirProfile(storm);
 assert.ok(rainy.density>0&&rainy.density<=URBAN_LAYER.maxDensity);
 assert.ok(rainy.grade>0&&rainy.grade<=1);
 const after=urbanAirProfile({rain:0,haze:.24,wet:.8,hour:13});
 assert.ok(after.density>0&&after.density<rainy.density);
 assert.ok(urbanAirProfile({...day,hour:6.1}).density>0);
 assert.ok(urbanAirProfile({...day,hour:19.4}).grade>0);
 assert.deepEqual(urbanAirProfile({rain:NaN,haze:Infinity,wet:-1,hour:NaN}),{density:0,grade:0});
});
test("analytic average is symmetric, finite and agrees with a numerical path integral",()=>{
 for(const [a,b,g] of [[0,2,0],[2,180,0],[-5,16,0],[17,17,2],[5,5.0000001,0],[15,18,20],[7,34,4]]){
  const count=10000;
  const numeric=Array.from({length:count},(_,i)=>Math.exp(-Math.max(0,a+(b-a)*(i+.5)/count-g)/URBAN_LAYER.height)).reduce((n,v)=>n+v/count,0);
  const exact=meanLayerDensity(a,b,g);
  assert.ok(Math.abs(exact-numeric)<.0001,(a+","+b+","+g+": "+exact+" != "+numeric));
  assert.equal(exact,meanLayerDensity(b,a,g));
  assert.ok(exact>=0&&exact<=1);
 }
});
test("street layer leaves hands and feet clear, rises with distance, is thinner at upper floors and capped",()=>{
 const d=urbanAirProfile(storm).density;
 assert.equal(urbanLayerFactor(10,1.6,0,0,d),0);
 assert.equal(urbanLayerFactor(22,1.6,0,0,d),0);
 const near=urbanLayerFactor(50,1.6,0,0,d),far=urbanLayerFactor(150,1.6,0,0,d),upper=urbanLayerFactor(150,1.6,80,0,d);
 assert.ok(near>0&&far>near&&far<=URBAN_LAYER.cap&&upper<far*.3);
 assert.ok(urbanLayerFactor(100000,0,0,0,100)<.3);
 assert.equal(urbanLayerFactor(150,1.6,0,0,0),0);
 assert.ok(Math.abs(combinedFogFactor(.24,0)-.24)<1e-10);
 assert.ok(combinedFogFactor(.24,far)>.24);
 assert.equal(combinedFogFactor(1,far),1);
});
test("actual scene attaches stable height-extinction graph, uses linear default, and restores on pressure/recovery",()=>{
 const scene=new THREE.Scene();scene.fog=new THREE.Fog(0xb6cbe2,36,135);
 const a=estateAtmosphere(scene.fog,scene,true),node=scene.fogNode;
 assert.ok(node);
 const step=(zone,weather,enabled=true)=>{a.step(zone,weather.rain,.08,weather.haze,{...weather,ground:1.4,enhanced:enabled});a.draw(new THREE.Color(0xafd0eb))};
 step("grounds",day);
 assert.equal(a.status().mode,"linear");assert.equal(a.status().grade,0);assert.equal(scene.fogNode,node);
 for(let i=0;i<36;i++)step("grounds",storm);
 assert.equal(a.status().mode,"height-extinction");assert.ok(a.status().grade>.5&&a.status().density>0);assert.equal(scene.fogNode,node);
 step("grounds",storm,false);
 assert.equal(a.status().mode,"linear");assert.equal(a.status().grade,0);assert.equal(scene.fogNode,node);
 for(let i=0;i<30;i++)step("grounds",storm);
 step("foyer",storm);assert.equal(a.status().grade,0);assert.equal(scene.fogNode,node);
 a.disableEnhanced();assert.equal(scene.fogNode,null);assert.equal(a.status().mode,"linear");assert.equal(a.status().grade,0);
 step("grounds",storm);assert.equal(a.status().mode,"linear");assert.equal(scene.fogNode,null);
 const phoneScene=new THREE.Scene();phoneScene.fog=new THREE.Fog(0xb6cbe2,36,135);
 const phone=estateAtmosphere(phoneScene.fog,phoneScene,false);
 phone.step("grounds",1,1,1,{wet:1,hour:6,ground:0,enhanced:true});phone.draw(new THREE.Color(0xaaaaaa));
 assert.ok(!phoneScene.fogNode);assert.equal(phone.status().mode,"linear");assert.equal(phone.status().grade,0);
});
test("cinematic grade is opt-in, preserves black and HDR highlights and keeps the shadow toe modest",()=>{
 for(const c of [[0,0,0],[.15,.2,.25],[.9,.4,.12],[1,1,1],[4,10,25],[500,2000,65504]]){
  assert.deepEqual(urbanGradeLinear(c,.9,0),c);
  const g=urbanGradeLinear(c,.9,1);
  assert.ok(g.every((n,i)=>Number.isFinite(n)&&n>=0&&n<=65504));
 }
 assert.deepEqual(urbanGradeLinear([0,0,0],.9,1),[0,0,0]);
 assert.deepEqual(urbanGradeLinear([12,12,12],.7,1),[12,12,12]);
 const x=[.18,.15,.12],graded=urbanGradeLinear(x,.9,1);
 const l=v=>v.reduce((a,n,i)=>a+n*URBAN_GRADE.luma[i],0);
 assert.ok(l(graded)>l(x)*.95&&l(graded)<=l(x));
 assert.ok(graded[2]/graded[0]>x[2]/x[0]);
 assert.ok(easeUrbanAmount(0,1,.016)>0&&easeUrbanAmount(0,1,.016)<.1);
});
test("real scene and renderer shader wiring use a single analytic factor and existing output transform",()=>{
 const fog=readFileSync(new URL("../src/rooms/mansion/urban-atmosphere-node.ts",import.meta.url),"utf8");
 assert.match(fog,/scene\.fogNode=node/);
 assert.match(fog,/rangeFogFactor\(near,far\)/);
 assert.match(fog,/exp\(\)/);
 assert.doesNotMatch(fog,/RenderTarget|new THREE\.Mesh|setRenderTarget/);
 const renderer=readFileSync(new URL("../src/rooms/renderer.ts",import.meta.url),"utf8");
 assert.match(renderer,/applyUrbanGrade\(source,gain,urbanGrade\)/);
 assert.match(renderer,/agxToneMapping\(bounded,gain\)/);
 assert.match(renderer,/addToneMapping\(roomToneMapping\(hdr, p3,urbanGrade\)/);
 assert.match(renderer,/display\.disableUrbanGrade/);
});
