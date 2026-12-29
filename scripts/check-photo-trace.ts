import {Color,DoubleSide,Mesh,MeshStandardMaterial,PerspectiveCamera,PlaneGeometry,Scene} from "three";
import {openRoomRenderer} from "../src/rooms/renderer.ts";
import {captureTracedPhoto} from "../src/rooms/photo-trace.ts";
import {traceProfile,type TraceMode} from "../src/rooms/photo-trace-policy.ts";

// The top mirror directs primary rays toward a side-facing red emitter;
// the identical, oppositely angled lower mirror faces empty black space.
// One optical control per ROI, with no raster view or previous-shot reuse.
export async function checkPhotoTrace(mode:TraceMode="path"){
 const canvas=document.createElement("canvas");document.body.append(canvas);
 const {output}=await openRoomRenderer(canvas,{});
 if(!output.native)throw Error("No native WebGPU compute backend on this browser.");
 const renderer=output.renderer;renderer.setSize(48,32,false);
 const scene=new Scene(),camera=new PerspectiveCamera(34,1.5,.05,20);camera.position.z=2.8;camera.updateMatrixWorld();
 scene.background=new Color(0);
 const surface=new PlaneGeometry(1.4,.62),metal=new MeshStandardMaterial({color:0xffffff,metalness:1,roughness:.035,side:DoubleSide});
 const top=new Mesh(surface,metal),bottom=new Mesh(surface,metal);
 top.position.y=.36;top.rotation.y=Math.PI/4;bottom.position.y=-.36;bottom.rotation.y=-Math.PI/4;
 const panel=new Mesh(new PlaneGeometry(2.8,2.8),new MeshStandardMaterial({color:0,emissive:new Color(3,.018,.004),side:DoubleSide}));
 panel.position.x=1.75;panel.rotation.y=-Math.PI/2;scene.add(top,bottom,panel);
 const aborter=new AbortController();let last="";
 try{
  const s=await captureTracedPhoto({renderer,scene,camera:camera.clone(),exposure:.9,mode,mobile:false,signal:aborter.signal,
   progress:t=>{if(t!==last){last=t;void fetch("/__optics/progress",{method:"POST",body:t});}}});
  const img=await createImageBitmap(s.blob),c=document.createElement("canvas");c.width=s.width;c.height=s.height;
  const ctx=c.getContext("2d")!;ctx.drawImage(img,0,0);img.close();
  function region(y:number){const d=ctx.getImageData(21,y,6,4).data,r=[0,0,0];for(let i=0;i<d.length;i+=4)for(let j=0;j<3;j++)r[j]+=d[i+j];return r.map(n=>Math.round(n/(d.length/4)*100)/100);}
  const reflected=region(7),dark=region(21);
  const profile=traceProfile(mode,48,32);
  const result={backend:"webgpu",mode,samples:profile.samples,bounces:profile.bounces,reflected,dark};
  if(reflected[0]<dark[0]+12||reflected[0]<reflected[1]+8)throw Error("Reflection control failed: "+JSON.stringify(result));
  return result;
 }finally{aborter.abort();surface.dispose();metal.dispose();panel.geometry.dispose();panel.material.dispose();await output.retire();canvas.remove();}
}
