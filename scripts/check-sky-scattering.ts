import * as THREE from "three";
import {openRoomRenderer} from "../src/rooms/renderer";
import {installSky} from "../src/rooms/sky";
import {createDaylight} from "../src/rooms/mansion/daylight";
import {EstateSkyLight} from "../src/rooms/mansion/lighting.ts";
import {bindCitySunReceivers,setCitySkyTint} from "../src/nyc/city-sun-light.ts";
import {markCityExterior} from "../src/nyc/lighting-scope.ts";

export async function checkSkyScattering(){
 const W=420,H=260,canvas=document.createElement("canvas");document.body.append(canvas);
 const {output}=await openRoomRenderer(canvas,{forceWebGL:true}),renderer=output.renderer;
 renderer.setSize(W,H,false);
 const scene=new THREE.Scene(),camera=new THREE.PerspectiveCamera(78,W/H,.1,100);
 const update=installSky(scene),gl=renderer.getContext() as WebGL2RenderingContext;
 const sample=createDaylight()(0,new Date(2026,11,24,12));
 const day={...sample,rain:0};
 const heading=new THREE.Vector3(35*Math.cos(sample.angle),0,26).normalize();
 camera.lookAt(heading.x,.36,heading.z);
 function capture(rain:number,now:number){
  update({...day,rain},now);renderer.render(scene,camera);
  const pixels=new Uint8Array(W*H*4);gl.readPixels(0,0,W,H,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
  return pixels;
 }
 function diff(a:Uint8Array,b:Uint8Array){
  let total=0;for(let i=0;i<a.length;i+=4)for(let k=0;k<3;k++)total+=Math.abs(a[i+k]-b[i+k]);
  return total/(W*H*3);
 }
 const before=capture(0,499999),after=capture(0,500001);
 const clear=capture(0,24000),rain=capture(1,24000),restore=capture(0,24000),drift=capture(0,44000);
 const wrap=diff(before,after),weather=diff(clear,rain),restoration=diff(clear,restore),motion=diff(clear,drift);
 // The two-millisecond wrap in the main deck's periodic UV must not
 // produce a visible jump in the independently moving high cloud layer.
 if(wrap>.35||weather<2||restoration>.05||motion<.08)
  throw Error("Sky uniforms or seamless two-layer drift failed "+JSON.stringify({wrap,weather,restoration,motion}));
 // Actual game diffuse receiver: compare opposite vertical normals and
 // an unregistered material sharing the same world-scoped lighting.
 const street=new THREE.Scene(),view=new THREE.OrthographicCamera(-2,2,1,-1,.1,10);
 view.position.z=4;view.updateMatrixWorld();
 const root=new THREE.Group();markCityExterior(root);street.add(root,new EstateSkyLight(0xffffff,2.2));
 const card=new THREE.PlaneGeometry(1,.9),wall=new THREE.MeshStandardMaterial({color:new THREE.Color(.4,.4,.4),roughness:1});
 const privateWall=wall.clone();bindCitySunReceivers({wall});
 for(let k=0;k<4;k++){
  const p=new THREE.Mesh(card,k<2?wall:privateWall);p.position.x=k-1.5;p.rotation.y=(k%2===0?1:-1)*Math.PI/4;root.add(p);
 }
 function irradiance(){
  renderer.render(street,view);
  const values=[];
  for(let k=0;k<4;k++){
   const pixel=new Uint8Array(4);gl.readPixels(Math.floor(W*(k+.5)/4),Math.floor(H/2),1,1,gl.RGBA,gl.UNSIGNED_BYTE,pixel);values.push(pixel[0]);
  }
  return values;
 }
 const tint={x:1,y:1,z:1};
 try{
  setCitySkyTint(tint);
  const flat=irradiance();
  for(let i=0;i<32;i++)setCitySkyTint(tint,{x:{x:.28,y:0,z:0},z:{x:0,y:0,z:0}});
  const direction=irradiance();setCitySkyTint(tint);
  const neutral=irradiance();
  if(flat[0]<10||Math.abs(flat[0]-flat[1])>1||direction[0]<flat[0]+2||direction[1]>flat[1]-2||
    direction.slice(2).some((v,i)=>Math.abs(v-flat[i+2])>1)||neutral.some((v,i)=>Math.abs(v-flat[i])>1)){
   throw Error("Directional sky receiver: "+JSON.stringify({flat,direction,neutral}));
  }
  return {backend:canvas.dataset.renderer,wrap,weather,restoration,motion,diffuseReds:{flat,direction,neutral}};
 }finally{
  setCitySkyTint(tint);card.dispose();wall.dispose();privateWall.dispose();await output.retire();canvas.remove();
 }
}
