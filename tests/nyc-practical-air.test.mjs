import assert from "node:assert/strict";
import test from "node:test";
import {BoxGeometry,Color,DepthTexture,DirectionalLight,Fog,GreaterEqualCompare,Group,LessEqualCompare,Mesh,PerspectiveCamera,RenderTarget,Scene} from "three";
import {MeshBasicNodeMaterial,WebGPURenderer} from "three/webgpu";
import {PRACTICAL_AIR as P,selectPracticalAir,practicalAirSample,practicalAirPhase} from "../src/rooms/mansion/practical-air-model.ts";
import {estateAtmosphere} from "../src/rooms/mansion/atmosphere.ts";
import {registerAirSun} from "../src/rooms/mansion/air-volume.ts";
import {AIR_VOLUME,airMedium} from "../src/rooms/mansion/air-volume-model.ts";
const lamp=(key="A",x=0)=>({key,position:[x,7,8],target:[x,0,8],color:[1.25,1,.67],intensity:160,outer:.95,penumbra:.42,range:25});
const eye=[0,1.6,0],sky=new Color(0x7790b8);
test("active practical sources are exact world descriptors, qualified only outside, unique and locally bounded",()=>{
 const list=[lamp("d",18),lamp("b",5),lamp("a",1),lamp("c",11),lamp("dup",35),lamp("a",3)];
 const s=selectPracticalAir(list,eye,true);
 assert.equal(s.length,P.slots);
 assert.deepEqual(s.map(x=>x.key),["a","b","c"]);
 assert.deepEqual(s[0].position,lamp("a",1).position);assert.deepEqual(s[0].direction,[0,-1,0]);
 assert.equal(s[0].intensity,160);assert.equal(s[0].range,25);
 assert.equal(s[0].cosOuter,Math.cos(.95));assert.equal(s[0].cosInner,Math.cos(.95*(1-.42)));
 list[2].position[0]=90;assert.equal(s[0].position[0],1,"copy descriptors, not a light owner");
 assert.deepEqual(selectPracticalAir(list,eye,false),[]);
 assert.deepEqual(selectPracticalAir(list,undefined,true),[]);
 for(const invalid of [{...lamp(),intensity:0},{...lamp(),position:[NaN,2,2]},{...lamp(),color:[-1,1,1]},
   {...lamp(),range:40},{...lamp(),target:[0,12,8]},{...lamp(),outer:Math.PI},{...lamp(),penumbra:2}])
   assert.deepEqual(selectPracticalAir([invalid],eye,true),[]);
});
test("photometric cone and range are physical; HG phase integrates to unity and keeps the actual warm source color",()=>{
 const [s]=selectPracticalAir([lamp()],eye,true);
 const close=practicalAirSample(s,[0,3,8],[0,0,1]),far=practicalAirSample(s,[0,1,8],[0,0,1]);
 const ratio=36/16*((1-(4/25)**4)/(1-(6/25)**4))**2;
 assert.ok(far[0]>0&&Math.abs(close[0]/far[0]-ratio)<1e-10);
 const bounded=practicalAirSample(s,[0,6.98,8],[0,0,1]);
 assert.ok(bounded.every((x,i)=>x<=s.color[i]*P.maxSampleIrradiance*P.albedo*practicalAirPhase(0)+1e-9));
 assert.ok(Math.abs(close[0]/close[1]-1.25)<1e-12);
 for(const p of [[0,8,8],[10,6,8],[0,-30,8],[0,7,8],[0,0,120]])assert.deepEqual(practicalAirSample(s,p,[0,0,1]),[0,0,0]);
 assert.ok(practicalAirPhase(1)>practicalAirPhase(0)&&practicalAirPhase(0)>practicalAirPhase(-1));
 let total=0;for(let i=0;i<20000;i++)total+=practicalAirPhase(-1+(i+.5)*2/20000)*4*Math.PI/20000;
 assert.ok(Math.abs(total-1)<1e-7);
 const forward=practicalAirSample(s,[0,5,8],[0,1,0]),backward=practicalAirSample(s,[0,5,8],[0,-1,0]);
 assert.ok(forward[0]>backward[0]*5);
});
test("local participating cone integrates distance and weather through Beer-Lambert steps, bounded without blanket fog",()=>{
 const [s]=selectPracticalAir([lamp()],eye,true);
 function integrated(sigma,ray=[0,0,1]){
  let trans=1,add=0;
  const length=18-AIR_VOLUME.eyeClear;
  for(let i=0;i<AIR_VOLUME.steps;i++){
    const lo=(i/AIR_VOLUME.steps)**2,hi=((i+1)/AIR_VOLUME.steps)**2,
      step=length*(hi-lo),r=AIR_VOLUME.eyeClear+length*(lo+hi)*.5;
    const p=eye.map((v,k)=>v+ray[k]*r),a=1-Math.exp(-step*sigma);
    add+=practicalAirSample(s,p,ray)[0]*a*trans;trans*=1-a;
  }
  return Math.min(P.maxVisibleRadiance,add);
 }
 const dry=integrated(airMedium(0,.1,0,false).sigma),rain=integrated(airMedium(1,.8,1,false).sigma);
 assert.ok(dry>0&&rain>dry&&rain<=P.maxVisibleRadiance);
 assert.equal(integrated(0),0);assert.equal(integrated(airMedium(1,.8,1,false).sigma,[1,0,0]),0);
});
function sceneFixture(){
 const scene=new Scene(),sun=new DirectionalLight(0xffe3ce,0),estate=new Group();scene.add(estate,sun,sun.target);
 sun.position.set(0,-8,2);scene.fog=new Fog(0xa6c5d9,36,135);registerAirSun(scene,sun);
 const a=estateAtmosphere(scene.fog,scene,true),base=scene.fogNode;
 const draw=(zone,sources=[lamp()],enabled=true)=>{a.step(zone,.6,.05,.55,{wet:.7,hour:22,ground:0,enhanced:enabled});a.draw(sky,sources,eye)};
 return {scene,sun,a,base,draw};
}
test("actual atmosphere owner never carries practical lamps into day, glazed or sealed rooms, low/protected paths, or after retirement",()=>{
 const f=sceneFixture();f.draw("grounds");const current=f.scene.fogNode;
 assert.equal(f.a.status().volume,"weather-single-scattering");assert.equal(f.a.status().practicalAirLights,1);
 f.draw("grounds",[]);assert.equal(f.a.status().practicalAirLights,0);assert.equal(f.scene.fogNode,current);
 f.draw("grounds",[lamp("a",0),lamp("b",2)]);assert.equal(f.a.status().practicalAirLights,2);
 f.draw("grounds",[lamp()],false);assert.equal(f.a.status().practicalAirLights,0);assert.equal(f.a.status().volume,"off");
 for(const zone of ["L1","L3","foyer","auditorium","speaker-gallery","archive","elevator"]){
  f.draw(zone);assert.equal(f.a.status().practicalAirLights,0,zone);
 }
 const target=new RenderTarget(8,8,{depthTexture:new DepthTexture(8,8),samples:0});target.depthTexture.compareFunction=LessEqualCompare;
 f.sun.castShadow=true;f.sun.shadow.map=target;f.draw("foyer");
 assert.equal(f.a.status().volume,"shadowed-single-scattering");assert.equal(f.a.status().practicalAirLights,0);
 f.draw("grounds");assert.equal(f.a.status().practicalAirLights,1);
 f.a.disableEnhanced();assert.equal(f.a.status().practicalAirLights,0);assert.equal(f.scene.fogNode,null);target.dispose();
});
test("actual native atmosphere shader graph builds bounded local cone and HG scattering on both Three backend builders",()=>{
 for(const forceWebGL of [true,false])for(const shadowed of [false,true]){
  const f=sceneFixture();
  let rt;
  if(shadowed){rt=new RenderTarget(8,8,{depthTexture:new DepthTexture(8,8),samples:0});
    rt.depthTexture.compareFunction=forceWebGL?LessEqualCompare:GreaterEqualCompare;f.sun.castShadow=true;f.sun.shadow.map=rt;}
  f.draw("grounds");assert.equal(f.a.status().practicalAirLights,1);
  const r=new WebGPURenderer({forceWebGL,canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){}}});
  r._bindings={getSharedBindGroup:group=>group};r.hasFeature=()=>false;r.hasCompatibility=()=>true;
  const g=new BoxGeometry(),m=new MeshBasicNodeMaterial();
  try{
   const builder=r.backend.createNodeBuilder(new Mesh(g,m),r);builder.camera=new PerspectiveCamera();builder.scene=f.scene;
   builder.fogNode=f.scene.fogNode;builder.build();
   const fs=builder.fragmentShader;
   assert.match(fs,/18\.0/);assert.match(fs,/0\.4225/);assert.match(fs,/0\.78/);assert.match(fs,/1\.1521/);
   assert.match(fs,/0\.22/);assert.match(fs,/0\.995/);assert.match(fs,/smoothstep\(/);
   assert.match(fs,/pow\(/);assert.match(fs,/\.xyz/);
  }finally{g.dispose();m.dispose();f.a.disableEnhanced();rt?.dispose()}
 }
});
