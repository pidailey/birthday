import test from "node:test";
import assert from "node:assert/strict";
import {DoubleSide,DirectionalLight,PerspectiveCamera,Scene} from "three";
import {WebGPURenderer} from "three/webgpu";
import {lights} from "three/tsl";
import {Batch,pane,white} from "../src/nyc/facade-architecture/batch.ts";
import {glazing} from "../src/nyc/facade-glazing.ts";
import {FACADE_PANE as P,facadePaneOptics} from "../src/nyc/facade-pane-optics.ts";

// Independent polarization and repeated incoherent internal bounces. This
// computes transmitted/reflected energy, rather than copying the closed form.
function reference(c,coat){
  const ct=Math.cos(Math.asin(Math.sqrt(1-c*c)/P.ior));
  const s=(c-P.ior*ct)/(c+P.ior*ct),p=(P.ior*c-ct)/(P.ior*c+ct),f=(s*s+p*p)/2;
  let r=f,t=0,remaining=(1-f)**2;
  for(let i=0;i<12000;i++){
    r+=remaining*f;t+=remaining;remaining*=f*f;if(remaining<1e-14)break;
  }
  const coated=r+t*coat*P.coatingReflection;
  return {reflected:coated,transmitted:t*(1-coat*P.coatingReflection)*(1-(P.normalAbsorption+coat*P.coatedAbsorption)/ct)};
}
test("architectural pane transmittance follows physical two-interface optics rather than painting out oblique interiors",()=>{
  for(const coat of [0,.54,.85,1]){
    const normal=facadePaneOptics(1,coat);
    assert.ok(normal.normalReflectance>.075&&normal.normalReflectance<.11);
    assert.equal(normal.relativeTransmission,1);
    assert.ok(Math.abs(((normal.effectiveIor-1)/(normal.effectiveIor+1))**2-normal.normalReflectance)<1e-12);
    assert.equal(facadePaneOptics(0,coat).relativeTransmission,0);
    assert.ok(facadePaneOptics(.2,coat).relativeTransmission>.50,"old smoothstep hid all room cues at cos=.20");
    assert.ok(facadePaneOptics(.5,coat).relativeTransmission>.88,"old smoothstep gave only 42% at cos=.50");
    let previous=0;
    for(const c of [.001,.02,.08,.15,.2,.35,.5,.7,.87,1]){
      const v=facadePaneOptics(c,coat),exact=reference(c,coat);
      assert.ok(Math.abs(v.reflected-exact.reflected)<1e-9);
      assert.ok(Math.abs(v.transmitted-exact.transmitted)<1e-9);
      assert.ok(v.reflected+v.transmitted<=1+1e-14);
      assert.ok(v.relativeTransmission>=previous&&v.relativeTransmission<=1);
      assert.deepEqual(v,facadePaneOptics(-c,coat));
      previous=v.relativeTransmission;
    }
  }
  assert.ok(facadePaneOptics(1,1).normalReflectance>facadePaneOptics(1,0).normalReflectance);
  assert.ok(facadePaneOptics(1,1).transmitted<facadePaneOptics(1,0).transmitted);
});
test("actual city near panes attach the optical factor to both the real PBR colour and lit carrier on GLSL and WGSL",()=>{
  for(const forceWebGL of [true,false])for(const occupied of [false,true]){
    const m=glazing(occupied);
    // The opaque backing and shared probe/planar receiver remain essential:
    // an actual transmissive scene read would reveal the coarse wall.
    assert.equal(m.side,DoubleSide);assert.equal(m.transparent,false);
    assert.equal(m.depthWrite,true);assert.equal(m.transmission,0);assert.equal(m.clearcoat,0);
    assert.equal(m.userData.planarReceiver,"glass");assert.ok(m.iorNode&&m.roughnessNode);
    const r=new WebGPURenderer({forceWebGL,canvas:{width:1,height:1,style:{},addEventListener(){},removeEventListener(){}}});
    r._bindings={getSharedBindGroup:group=>group};r.hasFeature=()=>false;
    const b=new Batch(1);
    pane(b,{ax:0,az:0,tx:1,tz:0,nx:0,nz:1,length:3},0,0,2,2,.3,"window",white,9);
    const mesh=b.mesh(m,"actual city pane"),scene=new Scene();
    // Force the actual MeshPhysicalNodeMaterial BRDF to compile, not just an
    // unlit/emissive-only graph. No live GPU adapter is claimed here.
    m.lightsNode=lights([new DirectionalLight()]);
    try{
      const builder=r.backend.createNodeBuilder(mesh,r);
      builder.camera=new PerspectiveCamera();builder.scene=scene;builder.build();
      const fs=builder.fragmentShader;
      assert.match(fs,/sqrt\(.*2\.3104/); // n^2 from the physical 1.52 index
      assert.doesNotMatch(fs,/smoothstep\(\s*0\.2\s*,\s*0\.87/);
      const transfer=fs.split("\n").find(x=>x.includes("clamp(")&&x.includes("0.026"));
      assert.ok(transfer,"missing physical carrier transmission");
      const name=transfer.match(/(?:let|float)\s+(\w+)\s*=/)?.[1];
      // Three shares this temporary when used by both colour and emission;
      // a dark pane may inline the exact transfer only in DiffuseColor.
      if(name){
        assert.match(fs,new RegExp("DiffuseColor\\s*=.*\\b"+name+"\\b"));
        if(occupied)assert.match(fs,new RegExp("EmissiveColor\\s*=.*\\b"+name+"\\b"));
      }else{
        assert.match(transfer,/DiffuseColor\s*=/);
        if(occupied)assert.match(fs,/EmissiveColor\s*=.*0\.026/);
      }
      if(!occupied)assert.equal(m.emissiveNode,null);
      assert.match(fs,/\bIOR\s*=\s*mix\(.*1\.46/); // opaque sign branch intact
      assert.match(fs,/\bSpecularColor\s*=/); // existing physical lobe
    }finally{mesh.geometry.dispose();m.dispose()}
  }
});
