// Real production material conversion, under a single backlight, followed
// by an unpowered control. Values are framebuffer samples, not luminance.
import * as THREE from "three";
import type {WebGPURenderer} from "three/webgpu";
import {installFixtureLighting} from "../src/rooms/mansion/lighting.ts";
import {limestonePanel} from "../src/rooms/mansion/stone-relief.ts";
export async function estateReliefProbe(renderer:WebGPURenderer){
  renderer.setSize(192,128,false);
  const scene=new THREE.Scene(),group=new THREE.Group();scene.background=new THREE.Color(0);scene.add(group);
  const camera=new THREE.OrthographicCamera(-.375,.375,.25,-.25,.01,3);camera.position.z=1;
  const key=new THREE.DirectionalLight(0xffffff,2);key.position.set(0,.05,-1);scene.add(key);
  const source=new THREE.MeshPhysicalMaterial({color:0xf6dbb1,roughness:.54});
  const wax=source.clone();wax.userData.thinScatter="wax";
  const face=new THREE.PlaneGeometry(.4,.4),m=new THREE.Mesh(face,wax);group.add(m);
  installFixtureLighting(group);
  const gl=renderer.getContext() as WebGL2RenderingContext,rgba=new Uint8Array(4);
  const pixel=(x=96,y=64)=>{gl.readPixels(x,y,1,1,gl.RGBA,gl.UNSIGNED_BYTE,rgba);return Array.from(rgba.subarray(0,3))};
  // Three samples direct-light node uniforms once per animation frame.
  // Use its frame counter: two renders in one turn represent one light state.
  const nextFrame=()=>new Promise<void>(resolve=>{
    const old=renderer.info.frame;
    const step=()=>{if(renderer.info.frame!==old)resolve();else requestAnimationFrame(step)};
    requestAnimationFrame(step);
  });
  const draw=async()=>{await nextFrame();renderer.render(scene,camera)};
  await draw();const backlight=pixel();
  key.intensity=0;await draw();const unlit=pixel();
  key.intensity=2;m.material=source;await draw();const opaque=pixel();
  if(backlight[0]<opaque[0]+12||backlight[0]<=backlight[2]||Math.max(...unlit)>2)
    throw Error("Incorrect thin-surface energy: "+JSON.stringify({backlight,opaque,unlit}));
  group.remove(m);
  // Orthographic crop makes the chamfer resolvable at a known physical scale.
  const geom=limestonePanel(.72,.46,.08,0,.24),wall=new THREE.Mesh(geom,source);
  group.add(wall);key.position.set(1.8,.2,.35);key.intensity=1.4;
  await draw();const left=pixel(94),right=pixel(97),land=pixel(118);
  if(Math.max(...land)<5||Math.abs(left[0]-right[0])<6)
    throw Error("Relieved masonry edge did not shade: "+JSON.stringify({left,right,land}));
  geom.dispose();face.dispose();source.dispose();wax.dispose();
  return {backlight,opaque,unlit,mortarLeft:left,mortarRight:right,stoneFace:land};
}
