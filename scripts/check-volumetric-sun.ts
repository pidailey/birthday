import {AmbientLight,BoxGeometry,Color,DirectionalLight,Fog,Group,Mesh,MeshBasicMaterial,MeshStandardMaterial,PerspectiveCamera,PlaneGeometry,Scene,SRGBColorSpace,WebGLRenderTarget} from "three";
import {WebGPURenderer} from "three/webgpu";
import {estateAtmosphere} from "../src/rooms/mansion/atmosphere.ts";
import {createEstateSunShadows} from "../src/rooms/mansion/sun-shadows.ts";

export async function checkVolumetricSun(){
 const native=new URLSearchParams(location.search).has("native"),errors:string[]=[];
 const original=console.error;console.error=(...args:unknown[])=>{errors.push(args.map(String).join(" ").slice(0,650));original(...args)};
 const canvas=document.createElement("canvas");document.body.append(canvas);
 const renderer=new WebGPURenderer({canvas,antialias:false,forceWebGL:!native});
 const W=128,H=72,scene=new Scene(),estate=new Group();
 scene.background=new Color(0x263444);scene.fog=new Fog(0x9fbcdc,50,650);
 scene.add(estate,new AmbientLight(0xffffff,.15));
 const sun=new DirectionalLight(0xffddad,3.3);
 sun.position.set(60,18,-37);sun.target.position.set(60,0,-4);scene.add(sun,sun.target);
 const shadows=createEstateSunShadows(sun,estate);shadows.setEnabled(true);sun.shadow.mapSize.set(256,256);
 const camera=new PerspectiveCamera(41,W/H,.1,100);camera.position.set(60,1.6,12);camera.lookAt(60,1.65,-24);camera.updateMatrixWorld();
 const wall=new Mesh(new PlaneGeometry(52,22),new MeshBasicMaterial({color:0x343434}));wall.position.set(60,1.5,-27);estate.add(wall);
 // Flat unlit card isolates air radiance from surface-light/shadow changes.
 // The roof is out of the central ROI but intersects the real light rays.
 const roof=new Mesh(new BoxGeometry(22,.55,27),new MeshStandardMaterial());roof.position.set(60,5.8,-13);roof.castShadow=true;roof.receiveShadow=true;estate.add(roof);
 const floor=new Mesh(new BoxGeometry(34,.15,64),new MeshStandardMaterial({color:0x687075}));floor.position.set(60,-.16,-8);floor.receiveShadow=true;estate.add(floor);
 const a=estateAtmosphere(scene.fog,scene,true),sky=new Color(0xc0cfe1);
 // Native canvas-to-2D copies can be transparent under headless Dawn even
 // for valid submissions. Read the rendered sRGB target rather than the compositor.
 const target=native?new WebGLRenderTarget(W,H):undefined;
 if(target)target.texture.colorSpace=SRGBColorSpace;
 const scratch=document.createElement("canvas");scratch.width=W;scratch.height=H;const ctx=scratch.getContext("2d",{willReadFrequently:true})!;
 try{
  await renderer.init();if(native&&renderer.backend.constructor.name.includes("WebGL"))throw Error("Native WebGPU not available");
  if(native)(renderer.getContext() as GPUCanvasContext).getConfiguration()?.device.addEventListener("uncapturederror",e=>errors.push(e.error.message));
  renderer.setPixelRatio(1);renderer.setSize(W,H,false);renderer.shadowMap.enabled=true;sun.shadow.needsUpdate=true;
  async function sample(visible:boolean){
   await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
   // Settle the authored weather transition before measuring temporal noise.
   for(let k=0;k<40;k++)a.step("grounds",.86,.25,.72,{wet:.91,hour:10,ground:0,enhanced:visible});
   a.draw(sky);
   renderer.setRenderTarget(target??null);renderer.render(scene,camera);
   let pixels:ArrayLike<number>;
   if(target)pixels=await renderer.readRenderTargetPixelsAsync(target,0,0,W,H);
   else{(renderer.getContext() as WebGL2RenderingContext).finish();ctx.drawImage(canvas,0,0);pixels=ctx.getImageData(0,0,W,H).data;}
   let sum=0,len=0;for(let y=H/2-3;y<=H/2+3;y++)for(let x=W*.5-8;x<=W*.5+8;x++){sum+=pixels[(y*W+x)*4];len++}
   return sum/len;
  }
  await sample(false);const base=await sample(false),shadowed=await sample(true),still=await sample(true);
  if(a.status().volume!=="shadowed-single-scattering")throw Error("Native shadow-depth binding missing");
  roof.castShadow=false;sun.shadow.needsUpdate=true;const lit=await sample(true);
  sun.intensity=0;const indirectOnly=await sample(true);sun.intensity=3.3;const restored=await sample(false);
  if(errors.length)throw Error(errors.join(" | "));
  if(!(base>0&&shadowed>base&&lit>shadowed+.1&&lit>indirectOnly+.5&&Math.abs(still-shadowed)<.15&&Math.abs(restored-base)<.15)){
    throw Error(JSON.stringify({base,shadowed,still,lit,indirectOnly,restored}));
  }
  return {backend:renderer.backend.constructor.name,centerRed:{base,shadowed,still,lit,indirectOnly,restored},frame:[W,H]};
 }finally{
  a.disableEnhanced();target?.dispose();renderer.dispose();wall.geometry.dispose();roof.geometry.dispose();floor.geometry.dispose();
  wall.material.dispose();roof.material.dispose();floor.material.dispose();canvas.remove();console.error=original;
 }
}
