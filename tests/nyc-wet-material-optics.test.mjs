import assert from "node:assert/strict";
import test from "node:test";
import {BoxGeometry,BufferAttribute,DataTexture,Mesh,PerspectiveCamera,Scene} from "three";
import {MeshStandardNodeMaterial,WebGPURenderer} from "three/webgpu";
import {CLADDING,FILM,WET_NORMAL_F0,facadeWetCoverage,facadeWetResponse,wetFacadePane,projectedPaneShift} from "../src/nyc/city-wet-material-model.ts";
import {FACADE_PANE,facadePaneOptics} from "../src/nyc/facade-pane-optics.ts";
import {createFacadeWeather,installExteriorFilm,registerFacadeWeather,setFacadeWeather} from "../src/nyc/city-wet-material-node.ts";
import {buildingSkin} from "../src/nyc/pavement.ts";
import {glazing} from "../src/nyc/facade-glazing.ts";
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-9,a+" != "+b);

test("exterior film preserves dry source values and varies by gravity-runoff, material porosity and weather",()=>{
 for(const kind of Object.keys(CLADDING)){
  const samples=new Set();
  for(let n=0;n<100;n++){
   const point=[n*.47,3+n*.037,n*.13];
   assert.equal(facadeWetCoverage(kind,0,0,point),0);
   assert.deepEqual(facadeWetResponse(kind,.83,0),{colorGain:1,roughness:.83});
   let prior=0;
   for(const wet of [0,.08,.2,.4,.7,1]){
    const coverage=facadeWetCoverage(kind,wet,.6,point);
    assert.ok(coverage>=prior&&coverage>=0&&coverage<=1);
    prior=coverage;
    const v=facadeWetResponse(kind,.83,coverage);
    assert.ok(v.roughness>=0&&v.roughness<=1);
    assert.ok(v.colorGain>=.76&&v.colorGain<=1);
    if(kind==="glass"){assert.equal(v.colorGain,1);assert.ok(v.roughness>=.83)}
    else assert.ok(v.roughness<=.83);
   }
   samples.add(prior.toFixed(3));
  }
  assert.ok(samples.size>50,kind+" spatial variation");
 }
 assert.ok(facadeWetCoverage("roof",.8,1,[1,2,3])>facadeWetCoverage("stone",.8,1,[1,2,3]));
 assert.equal(facadeWetCoverage("masonry",NaN,Infinity,[NaN,0,0]),0);
});
test("layered pane energy is finite, conserved and identical to calibrated dry reference when the water film vanishes",()=>{
 const g=FACADE_PANE.ior,n=FILM.waterIor,r=(a,b)=>((a-b)/(a+b))**2;
 const combine=(a,b)=>(a+b-2*a*b)/(1-a*b);
 near(WET_NORMAL_F0,combine(r(1,n),combine(r(n,g),r(g,1))));
 assert.ok(WET_NORMAL_F0<facadePaneOptics(1,0).normalReflectance);
 for(const coat of [0,.43,1])for(const c of [0,.001,.04,.19,.4,.7,1]){
  const dry=facadePaneOptics(c,coat);assert.deepEqual(wetFacadePane(c,coat,0),dry);
  for(const w of [.01,.1,.5,1]){
   const q=wetFacadePane(c,coat,w);
   assert.ok(Object.values(q).every(Number.isFinite));
   assert.ok(q.reflected>=0&&q.transmitted>=0&&q.reflected+q.transmitted<=1+1e-12);
   near(((q.effectiveIor-1)/(q.effectiveIor+1))**2,q.normalReflectance);
   assert.deepEqual(wetFacadePane(-c,coat,w),q);
  }
 }
 assert.equal(wetFacadePane(0,0,1).transmitted,0);
 assert.ok(wetFacadePane(1,0,1).transmitted>.9);
});
test("projected slab offset matches independent Snell lateral displacement and stays small",()=>{
 for(const theta of [.001,.1,.4,.8,1.1,1.4]){
  const c=Math.cos(theta),a=Math.tan(theta);
  for(const w of [0,.5,1]){
   const glass=FILM.glassM*(a-Math.tan(Math.asin(Math.sin(theta)/FACADE_PANE.ior)));
   const water=FILM.waterM*w*(a-Math.tan(Math.asin(Math.sin(theta)/FILM.waterIor)));
   near(projectedPaneShift(c,w)*a,(glass+water)/FILM.nominalPaneHeightM);
   assert.ok(projectedPaneShift(c,w)<FILM.maxShift);
  }
 }
 assert.equal(projectedPaneShift(1,1)*Math.tan(0),0);
});
test("weather controls belong to exactly one world and preserve dry maps, metalness, masks, depth and sign behavior",()=>{
 const stateA=createFacadeWeather(),stateB=createFacadeWeather(),brick=new MeshStandardNodeMaterial(),other=new MeshStandardNodeMaterial(),tex=new DataTexture();
 brick.map=tex;brick.normalMap=tex;brick.roughnessMap=tex;
 const coarse=buildingSkin(new DataTexture(),false,new DataTexture(),stateA,"masonry"),pane=glazing(true,stateA);
 registerFacadeWeather(coarse,stateA);registerFacadeWeather(other,stateB);installExteriorFilm(brick,stateA,"masonry");
 setFacadeWeather(coarse,.9,.7);
 assert.equal(stateA.wet.value,.9);assert.equal(stateA.rain.value,.7);
 assert.equal(stateB.wet.value,0);assert.equal(stateB.rain.value,0);
 assert.equal(brick.map,tex);assert.equal(brick.normalMap,tex);assert.equal(brick.roughnessMap,tex);
 assert.equal(brick.metalness,0);assert.equal(pane.transmission,0);assert.equal(pane.transparent,false);assert.equal(pane.depthWrite,true);
 assert.equal(pane.userData.planarReceiver,"glass");assert.equal(pane.userData.originalWeatherFilm,"glass");
 const c=brick.colorNode;installExteriorFilm(brick,stateA,"masonry");assert.equal(brick.colorNode,c);
 setFacadeWeather(coarse,NaN,Infinity);assert.equal(stateA.wet.value,0);assert.equal(stateA.rain.value,0);
 for(const m of [brick,other,coarse,pane])m.dispose();
 setFacadeWeather(coarse,1,1);assert.equal(stateA.wet.value,0);assert.equal(stateA.rain.value,0);
 tex.dispose();coarse.map.dispose();
});
test("actual wet cladding, coarse masking and layered near-pane shaders build in both Three backends",()=>{
 for(const forceWebGL of [true,false]){
  const renderer=new WebGPURenderer({forceWebGL,canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){}}});
  renderer._bindings={getSharedBindGroup:group=>group};renderer.hasFeature=()=>false;
  const state=createFacadeWeather();state.wet.value=.8;state.rain.value=.6;
  const brick=new MeshStandardNodeMaterial(),coarse=buildingSkin(new DataTexture(),false,new DataTexture(),state,"masonry");
  const actualGlass=glazing(true,state);installExteriorFilm(brick,state,"masonry");
  for(const material of [brick,coarse,actualGlass]){
   const g=new BoxGeometry(),count=g.getAttribute("position").count;
   g.setAttribute("color",new BufferAttribute(new Float32Array(count*3).fill(.8),3));
   g.setAttribute("roomLayout",new BufferAttribute(new Float32Array(count*4).fill(.5),4));
   try{
    const scene=new Scene(),mesh=new Mesh(g,material),builder=renderer.backend.createNodeBuilder(mesh,renderer);
    builder.camera=new PerspectiveCamera();builder.scene=scene;builder.build();
    const fs=builder.fragmentShader;
    assert.match(fs,/6\.31/);assert.match(fs,/4\.17/);assert.match(fs,/0\.035/);assert.match(fs,/0\.78/);
    if(material===actualGlass){assert.match(fs,/1\.333/);assert.match(fs,/0\.004/);assert.match(fs,/0\.026/);assert.match(fs,/0\.018/);assert.ok(material.emissiveNode)}
    else assert.match(fs,/0\.23/);
   }finally{g.dispose();material.dispose();material.map?.dispose()}
  }
 }
});
