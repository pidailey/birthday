import assert from "node:assert/strict";
import test from "node:test";
import {BoxGeometry,DepthTexture,Mesh,PerspectiveCamera,RenderTarget,Scene} from "three";
import {MeshBasicNodeMaterial,WebGPURenderer} from "three/webgpu";
import {texture} from "three/tsl";
import {createPhotoDepthNode} from "../src/rooms/photo-depth-node.ts";
import {photoBlurRadius,photoBlurScalePerPixel,validPhotoDepthOfField,photoFocusForZone,photoPresentFocus,photoDepthSampleWeight,PHOTO_DOF} from "../src/rooms/photo-depth-of-field.ts";
const lens={focusM:3.5,focalMm:50,fNumber:2.8};
const near=(a,b)=>assert.ok(Math.abs(a-b)<1e-10,a+" != "+b);

test("thin lens circle of confusion is zero at focus and uses physical focal length, aperture, sensor and depth",()=>{
  const h=1080,aspect=1920/1080;
  for(const z of [.4,.8,2,3.5,6,20,300]){
    const f=lens.focalMm/1000,subject=lens.focusM;
    const imageDistance=f*z/(z-f),focusImage=f*subject/(subject-f);
    const circleDiameter=(f/lens.fNumber)*Math.abs(imageDistance-focusImage)/imageDistance;
    const pixels=circleDiameter/(35/Math.max(1,aspect)/1000)*h*.5;
    near(photoBlurRadius(lens,z,h,aspect),Math.min(PHOTO_DOF.maxRadiusPx,pixels));
  }
  assert.equal(photoBlurRadius(lens,3.5,h,aspect),0);
  const far=photoBlurRadius(lens,30,h,aspect);
  assert.ok(far>0&&photoBlurRadius({...lens,fNumber:11},30,h,aspect)<far);
  assert.ok(photoBlurRadius({...lens,focalMm:70},30,h,aspect)>far);
  assert.ok(photoBlurRadius({...lens,focusM:28},30,h,aspect)<far);
  assert.equal(photoBlurRadius({...lens,fNumber:1.4,focalMm:100,focusM:.3},.02,5400,2),PHOTO_DOF.maxRadiusPx);
  near(photoBlurScalePerPixel(lens,2),photoBlurScalePerPixel(lens,1)*2);
});
test("invalid depth, focal, aperture and scene admission are safe and photo-only defaults leave walking sharp",()=>{
  for(const invalid of [{...lens,focusM:NaN},{...lens,focusM:0},{...lens,focalMm:Infinity},{...lens,fNumber:0},{...lens,fNumber:1.2}]){
    assert.equal(validPhotoDepthOfField(invalid),false);assert.equal(photoBlurRadius(invalid,1,1080,1.7),0);
    assert.equal(photoPresentFocus(invalid,true,true),undefined);
  }
  for(const z of [NaN,0,-1,Infinity])assert.equal(photoBlurRadius(lens,z,1080,1.7),0);
  assert.equal(photoPresentFocus(lens,false,true),undefined);
  assert.equal(photoPresentFocus(lens,true,false),undefined);
  assert.equal(photoPresentFocus(undefined,true,true),undefined);
  assert.equal(photoPresentFocus(lens,true,true),lens);
  assert.ok(photoFocusForZone("grounds")>photoFocusForZone("gallery"));
  assert.ok(photoFocusForZone("gallery")>photoFocusForZone("L2"));
});
test("actual bounded lens graph compiles depth sampling and disk gather in both Three shader builders",()=>{
  for(const forceWebGL of [true,false]){
    const renderer=new WebGPURenderer({forceWebGL,canvas:{width:128,height:96,style:{},addEventListener(){},removeEventListener(){}}});
    renderer._bindings={getSharedBindGroup:group=>group};renderer.hasFeature=()=>false;
    const target=new RenderTarget(8,8,{depthTexture:new DepthTexture(8,8),samples:0}),color=target.texture,depth=target.depthTexture;
    const effect=createPhotoDepthNode(texture(color),texture(depth),.05,400);
    effect.update(lens,128/96);
    const geometry=new BoxGeometry(),material=new MeshBasicNodeMaterial(),scene=new Scene();
    material.fragmentNode=effect.node;
    try{
      const builder=renderer.backend.createNodeBuilder(new Mesh(geometry,material),renderer);
      builder.camera=new PerspectiveCamera();builder.scene=scene;builder.build();
      const fs=builder.fragmentShader;
      // The actual bounded gather emits independently sampled view depths and
      // colors; no alternative flat blur texture is substituted.
      assert.match(fs,/22\.0/);
      assert.match(fs,/0\.35/);
      assert.match(fs,/0\.035/);
      assert.match(fs,/0\.22/);
      assert.ok((fs.match(/texture(?:Sample|Load|Lod)?\s*\(/g)??[]).length>=20,"actual depth-aware disk sampling");
      assert.match(fs,/if\s*\(/);
    }finally{geometry.dispose();material.dispose();target.dispose()}
  }
});

test("matched depth samples retain full bokeh weight; near/far discontinuities and cross-focus occluders cannot bleed across the focal plane",()=>{
  assert.equal(photoDepthSampleWeight(11,11.1,3.5),1);
  assert.equal(photoDepthSampleWeight(16,16,3.5),1);
  assert.equal(photoDepthSampleWeight(16,3.5,3.5),0);
  assert.equal(photoDepthSampleWeight(1.2,30,3.5),0);
  assert.equal(photoDepthSampleWeight(3.4,3.6,3.5),0);
  assert.equal(photoDepthSampleWeight(12,1,3.5),0);
  assert.equal(photoDepthSampleWeight(0,NaN,3.5),0);
  const a=photoDepthSampleWeight(10,11,3.5);assert.ok(a>0&&a<1);
});
