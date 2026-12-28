import test from "node:test";
import assert from "node:assert/strict";
import {Color,DepthTexture,DirectionalLight,Fog,GreaterEqualCompare,Group,LessEqualCompare,Scene,WebGLRenderTarget} from "three";
import {airMedium,airOpacity,airPhase,airZone,AIR_VOLUME} from "../src/rooms/mansion/air-volume-model.ts";
import {SCREEN_PATCHES} from "../src/rooms/mansion/screen-area-light.ts";
import {PENUMBRA,penumbraPixels} from "../src/rooms/mansion/solar-penumbra.ts";
import {estateAtmosphere} from "../src/rooms/mansion/atmosphere.ts";
import {createEstateSunShadows} from "../src/rooms/mansion/sun-shadows.ts";

test("participating medium is bounded, ordered by path, weather and view/light alignment",()=>{
 const dry=airMedium(0,0,0,false),rain=airMedium(1,.9,1,false),room=airMedium(1,.9,1,true);
 assert.ok(dry.sigma<rain.sigma);assert.ok(room.maxAlpha<rain.maxAlpha);
 for(const m of [dry,rain,room]){
   const a=d=>airOpacity(d,m.sigma,m.maxAlpha);
   assert.equal(a(0),0);assert.equal(a(.4),0);assert.ok(a(8)<a(48));
   assert.equal(a(9999),a(AIR_VOLUME.reach));assert.ok(a(90)<=m.maxAlpha);
   assert.equal(airOpacity(NaN,m.sigma,m.maxAlpha),0);
 }
 assert.ok(airPhase(-1)<airPhase(0)&&airPhase(0)<airPhase(1));assert.ok(airPhase(1)<=2.8);
 assert.equal(airZone("L1"),"off");assert.equal(airZone("auditorium"),"off");
 assert.equal(airZone("L3"),"glazed");assert.equal(airZone("grounds"),"exterior");
});
test("solar disk stays sharp at contact, softens for distant blockers and never grows beyond the filter bound",()=>{
 const r=x=>penumbraPixels(x,52,2048);
 assert.equal(r(0),PENUMBRA.min);assert.ok(r(2)<r(10));assert.ok(r(25)>3);
 assert.ok(penumbraPixels(12,52,2048,.9)>r(12));assert.ok(penumbraPixels(1e9,3,8192,1)<=PENUMBRA.max);
 assert.ok(penumbraPixels(12,112,2048)<r(12));
});
test("volume attaches to the actual shadow resource, preserves black-room/low settings and recovers on map replacement",()=>{
 const scene=new Scene(),estate=new Group(),sun=new DirectionalLight(0xffe3ce,3);
 scene.add(estate,sun,sun.target);sun.position.set(0,8,2);
 scene.fog=new Fog(0xa6c5d9,36,135);
 const a=estateAtmosphere(scene.fog,scene,true),base=scene.fogNode;
 const shadow=createEstateSunShadows(sun,estate);
 assert.equal(typeof sun.shadow.filterNode,"function");
 const draw=(zone,enabled=true)=>{a.step(zone,.5,.05,.4,{wet:.7,hour:15,ground:0,enhanced:enabled});a.draw(new Color(0xa9c5e1));};
 draw("grounds");assert.equal(a.status().volume,"weather-single-scattering");assert.notEqual(scene.fogNode,base);
 draw("foyer");assert.equal(a.status().volume,"off");
 const bind=compare=>{const target=new WebGLRenderTarget(8,8);target.depthTexture=new DepthTexture(8,8);
 target.depthTexture.compareFunction=compare;sun.shadow.map=target;};
 shadow.setEnabled(true);bind(LessEqualCompare);draw("foyer");
 const mapped=scene.fogNode;assert.equal(a.status().volume,"shadowed-single-scattering");
 draw("gallery");assert.equal(scene.fogNode,mapped);
 draw("auditorium");assert.equal(a.status().volume,"off");draw("L1");assert.equal(a.status().volume,"off");
 draw("grounds",false);assert.equal(a.status().volume,"off");
 bind(GreaterEqualCompare);draw("grounds");assert.notEqual(scene.fogNode,mapped);
 shadow.setEnabled(false);draw("grounds");assert.equal(a.status().volume,"weather-single-scattering");
 a.disableEnhanced();assert.equal(scene.fogNode,null);assert.equal(a.status().volume,"off");
});

test("movie spill uses actual curved, audience-facing image bands in display order",()=>{
 const [left,center,right]=SCREEN_PATCHES;
 assert.ok(left.p.x>center.p.x&&center.p.x>right.p.x);
 assert.ok(left.p.z<center.p.z&&right.p.z<center.p.z);
 assert.equal(center.normal[2],-1);assert.equal(center.halfHeight,4);
 for(const p of SCREEN_PATCHES){
   assert.ok(p.normal[2]<0&&p.halfWidth>0);
   assert.ok(Math.abs(p.normal.reduce((v,n,i)=>v+n*p.tangent[i],0))<1e-8);
 }
});
