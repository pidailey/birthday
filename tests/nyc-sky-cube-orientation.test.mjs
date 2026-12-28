import test from "node:test";
import assert from "node:assert/strict";
import {BoxGeometry,CubeTexture,Mesh,PerspectiveCamera,Scene,Vector3} from "three";
import {MeshBasicNodeMaterial,WebGPURenderer} from "three/webgpu";
import {cubeTexture,uniform} from "three/tsl";
import {clearSkyProbeYaw,clearSkySunDirection,skyCubeSourceUV,CLEAR_SKY_SUN_UV} from "../src/nyc/sky.ts";

// Standard hardware cubemap addressing on the *actual* vector used by
// Three's uploaded CubeTextureNode (X-negated in both backends).
function rawLookup(world){
  const [x,y,z]=[-world.x,world.y,world.z],a=Math.abs(x),b=Math.abs(y),c=Math.abs(z);
  if(a>=b&&a>=c)return x>=0?[0,-z/a,-y/a]:[1,z/a,-y/a];
  if(b>=c)return y>=0?[2,x/b,z/b]:[3,x/b,-z/b];
  return z>=0?[4,x/c,-y/c]:[5,-x/c,-y/c];
}
function equirect(w){
  return [(Math.atan2(w.z,w.x)/(2*Math.PI)+.5+1)%1,.5-Math.asin(w.y/w.length())/Math.PI];
}
function verify(dir){
  const a=skyCubeSourceUV(...rawLookup(dir)),b=equirect(dir);
  const u=Math.abs(a[0]-b[0]);
  // Longitude is undefined at the poles, but the physical zenith/nadir is fixed.
  if(Math.hypot(dir.x,dir.z)>1e-10)assert.ok(Math.min(u,1-u)<1e-12,JSON.stringify({dir,a,b}));
  assert.ok(Math.abs(a[1]-b[1])<1e-12);
}
test("uploaded LDR cube texels preserve the HDR equirect direction at all six faces, seams and oblique directions",()=>{
  for(const x of [-1,-.8,-.1,0,.1,.8,1])for(const y of [-1,-.8,-.1,0,.1,.8,1])for(const z of [-1,-.8,-.1,0,.1,.8,1]){
    if(x===0&&y===0&&z===0)continue;
    verify(new Vector3(x,y,z));
  }
  const original=clearSkySunDirection();
  const oldU=1.5-CLEAR_SKY_SUN_UV.u; // horizontal mirror under old raw-hardware encode
  const [u,v]=skyCubeSourceUV(...rawLookup(original));
  assert.ok(Math.abs(u-CLEAR_SKY_SUN_UV.u)<1e-12&&Math.abs(v-CLEAR_SKY_SUN_UV.v)<1e-12);
  assert.ok(Math.abs(u-oldU)>.29);
  const up=new Vector3(0,1,0);
  for(const sunlight of [new Vector3(1,.8,-2),new Vector3(-2,.5,1),new Vector3(2,.1,4)]){
    const yaw=clearSkyProbeYaw(sunlight),aligned=original.clone().applyAxisAngle(up,yaw);
    // Three r187's material environment matrix is the transpose (inverse)
    // of the authored positive yaw, so a world reflection ray hits the source.
    const incoming=aligned.applyAxisAngle(up,-yaw);
    verify(incoming);
    const [u,v]=skyCubeSourceUV(...rawLookup(incoming));
    assert.ok(Math.abs(u-CLEAR_SKY_SUN_UV.u)<1e-12&&Math.abs(v-CLEAR_SKY_SUN_UV.v)<1e-12);
  }
});
test("actual Three r187 uploaded cube shader negates X on both backends, matching shared CPU face encoding",()=>{
  for(const forceWebGL of [true,false]){
    const renderer=new WebGPURenderer({forceWebGL,canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){}}});
    renderer._bindings={getSharedBindGroup:group=>group};renderer.hasFeature=()=>false;
    const geometry=new BoxGeometry(),material=new MeshBasicNodeMaterial({toneMapped:false}),cube=new CubeTexture();
    assert.equal(cube.isRenderTargetTexture,false);
    material.colorNode=cubeTexture(cube).sample(uniform(new Vector3(.3,.2,.6))).rgb;
    try{
      const b=renderer.backend.createNodeBuilder(new Mesh(geometry,material),renderer);
      b.camera=new PerspectiveCamera();b.scene=new Scene();b.build();
      const sample=b.fragmentShader.split("\n").find(s=>s.includes(forceWebGL?"texture(":"textureSample("));
      assert.ok(sample,"actual cube sample");
      const direction=sample.match(/-\s*((?:\w+\.)?\w+)\.x\s*\)/)?.[1];
      assert.ok(direction,"uploaded cube sample must negate the exact X component");
      assert.ok(sample.includes(direction+".yz"));
    }finally{geometry.dispose();material.dispose();cube.dispose()}
  }
});
