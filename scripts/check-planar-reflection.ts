// Pixel differential: the mirror must reveal an above-plane red landmark
// at its mirrored screen position, never the green landmark below the plane.
import {BoxGeometry,Color,DataTexture,DoubleSide,Group,Mesh,MeshBasicMaterial,PerspectiveCamera,PlaneGeometry,RenderTarget,Scene,Vector3} from "three";
import {MeshStandardNodeMaterial,WebGPURenderer} from "three/webgpu";
import {createPlanarReflections} from "../src/rooms/planar-reflections.ts";
import {installPlanarSurface} from "../src/rooms/planar-surface.ts";
import {auditoriumGlass} from "../src/rooms/auditorium/architectural-glass.ts";
import {installFixtureLighting} from "../src/rooms/mansion/lighting.ts";
import {paving,setWetness} from "../src/nyc/pavement.ts";
import {riverSurface} from "../src/nyc/river-surface.ts";
export async function checkPlanarReflection(){
 const w=256,h=160,renderer=new WebGPURenderer({forceWebGL:true,antialias:false});await renderer.init();
 renderer.setSize(w,h,false);const scene=new Scene();scene.background=new Color(0x080b10);
 const camera=new PerspectiveCamera(55,w/h,.05,90);camera.position.set(0,2.1,6);camera.lookAt(0,.3,-4);camera.updateMatrixWorld();
 const floorMat=new MeshStandardNodeMaterial({color:0x313538,roughness:.18,side:DoubleSide});installPlanarSurface(floorMat,"water");
 const floor=new Mesh(new PlaneGeometry(24,24),floorMat);floor.rotation.x=-Math.PI/2;scene.add(floor);
 const red=new Mesh(new BoxGeometry(1.25,1.25,1.25),new MeshBasicMaterial({color:0xf80000}));
 const green=new Mesh(new BoxGeometry(1,1,1),new MeshBasicMaterial({color:0x00ef00}));
 red.position.set(-1,1.9,-3);green.position.set(1.8,-1.8,-3);scene.add(red,green);
 const planar=createPlanarReflections(renderer,scene,camera,false),target=new RenderTarget(w,h);
 async function image(){renderer.setRenderTarget(target);renderer.render(scene,camera);const pixels=await renderer.readRenderTargetPixelsAsync(target,0,0,w,h);renderer.setRenderTarget(null);return pixels as Uint8Array}
 function diff(a:Uint8Array,b:Uint8Array,x:number){
   let count=0,greenLeaks=0,cx=0,cy=0,maxGain=0;
   for(let i=0;i<a.length;i+=4){const dr=b[i]-a[i],dg=b[i+1]-a[i+1];if(dg>8&&dg>dr*2)greenLeaks++;
     if(dr>7&&dr>dg*2){count++;cx+=(i/4)%w+.5;cy+=Math.floor(i/4/w)+.5;maxGain=Math.max(maxGain,dr);}
   }
   const projected=new Vector3(x,-red.position.y,red.position.z).project(camera),px=(projected.x*.5+.5)*w,py=(projected.y*.5+.5)*h;
   const actualX=cx/Math.max(1,count),actualY=cy/Math.max(1,count);
   // Backend readbacks differ in row order; compare both, but never reverse X.
   const dy=Math.min(Math.abs(actualY-py),Math.abs(actualY-(h-py)));
   if(count<40||greenLeaks>2||Math.abs(actualX-px)>8||dy>8)throw Error(JSON.stringify({count,greenLeaks,actualX,actualY,px,py,dy,maxGain,status:planar.status()}));
   return {pixels:count,greenLeaks,centroidX:+actualX.toFixed(1),expectedX:+px.toFixed(1),yError:+dy.toFixed(1),maxGain};
 }
 try{
   const firstOff=await image();planar.update(0,true);const a=diff(firstOff,await image(),red.position.x);
   if(planar.status().captures!==1||planar.status().targets!==2)throw Error("Capture count/target bound");
   planar.update(2,true);if(planar.status().captures!==1)throw Error("Unbounded capture cadence");
   planar.update(100,false);const restored=await image();if(restored.some((v,i)=>v!==firstOff[i]))throw Error("Off does not restore original pixels");
   red.position.x=1.25;const secondOff=await image();planar.update(571,true);const b=diff(secondOff,await image(),red.position.x);
   if(b.centroidX<=a.centroidX+10)throw Error("Reflected image did not follow moving landmark");
   const horizontal=planar.status();planar.update(800,false);floor.visible=false;green.visible=false;
   const gallery=new Group();const plate=new Mesh(new PlaneGeometry(12,9),auditoriumGlass());plate.position.set(0,1,-4);
   gallery.add(plate);scene.add(gallery);installFixtureLighting(gallery);red.position.set(-1.8,1,-.2);
   camera.position.set(0,1.4,5);camera.lookAt(0,1,-4);camera.updateMatrixWorld();
   const gOff=await image();planar.update(1100,true);const gOn=await image();
   const p=new Vector3(red.position.x,red.position.y,2*plate.position.z-red.position.z).project(camera),gx=(.5+p.x*.5)*w;
   let glassPixels=0,gcx=0;
   for(let i=0;i<gOff.length;i+=4){if(gOn[i]-gOff[i]>5&&gOn[i]-gOff[i]>2*(gOn[i+1]-gOff[i+1])){glassPixels++;gcx+=(i/4)%w+.5;}}
   gcx/=Math.max(glassPixels,1);
   if(planar.status().kind!=="glass"||glassPixels<15||Math.abs(gcx-gx)>7)throw Error(JSON.stringify({glassPixels,gcx,gx,status:planar.status()}));
   planar.update(1200,false);gallery.visible=false;
   const white=new DataTexture(new Uint8Array([235,235,235,255]),1,1);white.needsUpdate=true;
   const pavingMaterial=paving()(white,true),road=new Mesh(new PlaneGeometry(26,26),pavingMaterial);
   road.position.x=52;road.rotation.x=-Math.PI/2;scene.add(road);
   red.scale.set(20,2.2,1);red.position.set(51,1.9,-3);camera.position.set(52,2.1,6);camera.lookAt(52,.3,-4);camera.updateMatrixWorld();
   planar.update(1500,true);if(planar.status().kind!==null)throw Error("Dry road selected a reflection plane");
   setWetness(pavingMaterial,1,0);const pOff=await image();planar.update(1820,true);const pOn=await image();
   const wetMax=pOff.reduce((n,v,i)=>i%4===0?Math.max(n,pOn[i]-v):n,0);
   const wetPixels=pOff.reduce((n,v,i)=>n+(i%4===0&&pOn[i]-v>3?1:0),0);
   if(planar.status().kind!=="puddle"||wetPixels<8)throw Error(JSON.stringify({wetPixels,wetMax,status:planar.status()}));
   setWetness(pavingMaterial,0,0);planar.update(2200,true);if(planar.status().kind!==null)throw Error("Dried puddle kept a capture plane");
   planar.update(2300,false);road.visible=false;
   red.scale.set(1,1,1);const river=riverSurface(white),sea=new Mesh(new PlaneGeometry(26,26),river);sea.position.x=52;sea.rotation.x=-Math.PI/2;scene.add(sea);
   const cover=new Mesh(new PlaneGeometry(28,28),new MeshBasicMaterial({color:0x101010}));cover.material.userData.planarLand=true;
   cover.position.set(52,.2,0);cover.rotation.x=-Math.PI/2;scene.add(cover);planar.update(2600,true);
   if(planar.status().kind!==null)throw Error("Selected buried river beneath land");
   cover.visible=false;planar.update(2950,true);const wave0=await image();
   await new Promise(r=>setTimeout(r,340));const wave1=await image();
   const movingPixels=wave0.reduce((n,v,i)=>n+(i%4===0&&Math.abs(wave1[i]-v)>1?1:0),0);
   if(planar.status().kind!=="river"||movingPixels<12)throw Error(JSON.stringify({movingPixels,status:planar.status()}));
   plate.geometry.dispose();plate.material.dispose();road.geometry.dispose();pavingMaterial.dispose();sea.geometry.dispose();
   river.dispose();cover.geometry.dispose();cover.material.dispose();white.dispose();
   return {backend:"webgl2",left:a,right:b,horizontal,glass:{pixels:glassPixels,x:gcx,expectedX:gx},wetPixels,animatedRiverPixels:movingPixels,off:"byte-identical"};
 }finally{planar.dispose();target.dispose();floor.geometry.dispose();floorMat.dispose();red.geometry.dispose();red.material.dispose();green.geometry.dispose();green.material.dispose();await renderer.dispose();}
}
