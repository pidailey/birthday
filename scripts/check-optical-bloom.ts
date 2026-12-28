import {Scene,PerspectiveCamera,Color,Mesh,PlaneGeometry,MeshStandardMaterial,MeshBasicMaterial,Vector3} from "three";
import {openRoomRenderer,roomEffects} from "../src/rooms/renderer.ts";

// A source-only photometric fixture, exercising the same renderer as the game.
// Samples outside the visible panel measure scattered light, not the lamp pixel.
export async function checkOpticalBloom(preferGpu=false) {
 const surface=document.createElement("canvas");document.body.append(surface);
 const {canvas,output}=await openRoomRenderer(surface,{forceWebGL:!preferGpu});
 const renderer=output.renderer,W=192,H=128;renderer.setSize(W,H,false);
 const scene=new Scene(),camera=new PerspectiveCamera(40,W/H,.1,40);
 scene.background=new Color(0);camera.position.z=4;camera.updateMatrixWorld();
 const effect=roomEffects(renderer,scene,camera,false);
 const geometry=new PlaneGeometry(.8,.9);
 const lamp=new MeshStandardMaterial({color:0,emissive:new Color(10,5,2)});
 const matte=new MeshBasicMaterial({color:new Color(1.35,.024,.008)});
 const object=new Mesh(geometry,lamp);scene.add(object);
 const blocker=new Mesh(new PlaneGeometry(1.5,1.5),new MeshBasicMaterial({color:0}));blocker.position.z=.2;blocker.visible=false;scene.add(blocker);
 const edge=new Vector3(.4,0,0).project(camera).x;
 const x=Math.ceil((edge+1)*W*.5),y=H>>1;
 const scratch=document.createElement("canvas");scratch.width=W;scratch.height=H;
 const ctx=scratch.getContext("2d",{willReadFrequently:true})!;
 async function frame(mode:"off"|"bloom"|"contact"|"ssao-fxaa"){
   for(let i=0;i<3;i++){await new Promise<void>(resolve=>requestAnimationFrame(()=>resolve()));
    effect.draw(mode!=="off",mode==="ssao-fxaa",mode==="bloom");}
   ctx.drawImage(canvas,0,0);
   if(canvas.dataset.postEffects!==mode)throw Error("Fallback while testing "+mode+": "+canvas.dataset.postEffects);
   const px=ctx.getImageData(x+2,y-4,5,8).data;
   let sum=0;for(let i=0;i<px.length;i+=4)sum+=px[i];
   return Math.round(sum/(px.length/4)*100)/100;
 }
 try{
   const direct=await frame("off"),compact=await frame("bloom"),contact=await frame("contact");
   lamp.emissive.setRGB(1.35,.024,.008);
   const emitted=await frame("ssao-fxaa");
   object.material=matte as unknown as MeshStandardMaterial;
   const diffuse=await frame("ssao-fxaa");
   object.material=lamp;blocker.visible=true;
   const occluded=await frame("ssao-fxaa");
   const record={backend:output.native?"webgpu":"webgl2",direct,compact,contact,emitted,diffuse,occluded};
   if(compact<direct+2||contact<direct+2||emitted<diffuse+1||occluded>diffuse+1)throw Error("Optical readback: "+JSON.stringify(record));
   return record;
 }finally{effect.dispose();geometry.dispose();blocker.geometry.dispose();lamp.dispose();matte.dispose();blocker.material.dispose();await output.retire();surface.remove();}
}
