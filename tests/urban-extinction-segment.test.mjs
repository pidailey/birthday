import test from "node:test";
import assert from "node:assert/strict";
import {BoxGeometry,Fog,Mesh,PerspectiveCamera,Scene} from "three";
import {MeshBasicNodeMaterial,WebGPURenderer} from "three/webgpu";
import {URBAN_LAYER as L,urbanLayerFactor} from "../src/rooms/mansion/urban-atmosphere-model.ts";
import {urbanFogNode} from "../src/rooms/mansion/urban-atmosphere-node.ts";

// Independent midpoint integration in world space, not the analytic mean used by the game.
function reference(distance,eye,surface,ground,density){
  const end=Math.min(distance,L.maxDistance);
  if(!(end>L.start))return 0;
  const count=16384,ds=(end-L.start)/count;
  let integral=0;
  for(let i=0;i<count;i++){
    const s=L.start+(i+.5)*ds,y=eye+(surface-eye)*s/distance;
    integral+=Math.exp(-Math.max(y-ground,0)/L.height)*ds;
  }
  const t=Math.min(1,Math.max(0,(end-L.fadeStart)/(L.fadeEnd-L.fadeStart)));
  return Math.min(L.cap,-Math.expm1(-integral*density))*t*t*(3-2*t);
}
test("weather integrates the participating segment only, from either side of a facade or grade",()=>{
  const poses=[
    [100,1.65,58,0],[100,58,1.65,0],[300,1.65,101,0],
    [42,9,-8,2],[42,-8,9,2],[31,1.65,10,0],[22.001,1.7,11,0],
    [160,2,2,0],[60,-3,-22,0],[170,6.2,6.20008,0]
  ];
  for(const [distance,a,b,g] of poses){
    for(const d of [0,.0008,L.maxDensity]){
      const expected=reference(distance,a,b,g,d),actual=urbanLayerFactor(distance,a,b,g,d);
      assert.ok(Math.abs(expected-actual)<.000004,`distance=${distance} y=${a}->${b}: ${actual} != ${expected}`);
      assert.ok(Math.abs(actual-urbanLayerFactor(distance,a+125,b+125,g+125,d))<1e-12,"world datum must not change local extinction");
    }
  }
});
test("geometry behind the far integration limit cannot invent additional low-altitude extinction",()=>{
  for(const [distance,a,b] of [[4800,1200,-20],[4800,22,-12],[6000,1.65,290]]){
    const atFar=a+(b-a)*L.maxDistance/distance;
    const actual=urbanLayerFactor(distance,a,b,0,L.maxDensity);
    const expected=reference(distance,a,b,0,L.maxDensity);
    assert.ok(Math.abs(actual-expected)<1e-7,`${a}->${b}: ${actual} vs ${expected}`);
    assert.ok(Math.abs(actual-urbanLayerFactor(L.maxDistance,a,atFar,0,L.maxDensity))<1e-12);
  }
  for(const d of [-1,0,L.start,NaN,Infinity]){
    assert.equal(urbanLayerFactor(d,5,4,0,L.maxDensity),0);
  }
});
test("real scene fog graph compiles the clipped view segment inline in both Three backends",()=>{
  for(const forceWebGL of [true,false]){
    const renderer=new WebGPURenderer({forceWebGL,canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){}}});
    renderer._bindings={getSharedBindGroup:group=>group};
    renderer.hasFeature=()=>false;
    const geometry=new BoxGeometry(),material=new MeshBasicNodeMaterial(),scene=new Scene();
    const controller=urbanFogNode(scene,new Fog(0xb9d1e3,36,180));
    controller.draw(L.maxDensity,1.5);
    try{
      const b=renderer.backend.createNodeBuilder(new Mesh(geometry,material),renderer);
      b.camera=new PerspectiveCamera();b.scene=scene;b.fogNode=scene.fogNode;b.build();
      const fs=b.fragmentShader;
      assert.match(fs,/v_positionWorld/);
      assert.match(fs,/[\s(]22\.0\b/);
      assert.match(fs,/[\s(]2400\.0\b/);
      // Follow actual generated temporaries (names differ between Three revisions).
      // The slope must reach *both* clipped ray endpoints; a shader that still
      // uses the whole eye->surface interval would pass a CPU-only regression.
      const slope=fs.match(/(\w+)\s*=\s*\(\s*\w+\.y\s*\/\s*max\(\s*(\w+)\s*,\s*22\.0\s*\)/);
      assert.ok(slope,"view-ray vertical slope before the height lookup");
      const end=fs.match(new RegExp("(\\w+)\\s*=\\s*min\\(\\s*"+slope[2]+"\\s*,\\s*2400\\.0"));
      assert.ok(end,"the real ray length sets the far point");
      for(const t of ["22\\.0",end[1]]){
        assert.match(fs,new RegExp(slope[1]+"\\s*\\*\\s*"+t+"\\s*\\)"),"both heights must be sampled on the clipped ray");
      }
      assert.match(fs,/smoothstep\(/);
      assert.match(fs,/exp\(/);
      assert.doesNotMatch(fs,/\b(textureSample\w*|texture|textureLod|texelFetch)\s*\(/,"height extinction must not sample the scene or a froxel texture");
    }finally{controller.dispose();geometry.dispose();material.dispose()}
  }
});
