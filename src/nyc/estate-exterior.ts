import * as THREE from "three";
import { CITY_SITE,estateToCity,MANSION_ENTRY } from "./site.ts";
import {EstateGateTracker,gatePose,defaultGatePose,type GatePose} from "./gate-transition.ts";
import { CityWorld } from "./world.ts";
import {createDaylight} from "../rooms/mansion/daylight.ts";
import {createWeatherDaylight,readWeather} from "./weather-state.ts";
import {applyCityAtmosphere} from "./weather.ts";
import {refreshCityGlass} from "./sky.ts";
import {easeWetness} from "../rooms/mansion/wet-model.ts";
import {gameRouteURL,markCityGate} from "./gate-route.ts";
import {loadGraphics} from "../graphics-settings.ts";
import type { Interact } from "../rooms/mansion/kit";
export function enterCityFromMansion(pose=defaultGatePose("city")){
  if(typeof location==="undefined")return;
  const target=gameRouteURL(location.href,import.meta.env.BASE_URL,"city");
  markCityGate(gatePose("city",pose));location.assign(target.href);
}
export function mountCityExterior(root:THREE.Group,interact:Interact):{update(camera:THREE.Camera,allowTransition?:boolean):void;dispose():void}{
  // Offline collision/light-bake tools must not allocate a DOM or read the map.
  if(typeof document==="undefined"||typeof location==="undefined"||typeof requestAnimationFrame==="undefined")return{update(){},dispose(){}};
  const frame=new THREE.Group();frame.name="Shared geographic Manhattan exterior";
  frame.rotation.y=-CITY_SITE.theta;
  const center=new THREE.Vector3(CITY_SITE.x,CITY_SITE.y,CITY_SITE.z).applyAxisAngle(new THREE.Vector3(0,1,0),-CITY_SITE.theta);
  frame.position.set(18-center.x,-center.y,5-center.z);
  root.add(frame);
  const mobile=matchMedia("(pointer:coarse)").matches||innerWidth<800;
  const world=new CityWorld(frame,mobile);const initialGraphics=loadGraphics(mobile);world.setDetailPolicy(initialGraphics.q==="low",initialGraphics.q==="high"||initialGraphics.q==="ultra");
  const baseDay=createDaylight(),profileDay=createWeatherDaylight();
  let lastWeather=-Infinity,wet=readWeather().condition==="rain"?.55:0;
  // Safe local parcel and building-interior renderer remain usable even during
  // a slow map download. No old garden geometry is substituted for the city.
  let started=false,failedAt=-Infinity,disposed=false,transitioning=false;
  const crossing=new EstateGateTracker();let latestPose:GatePose=defaultGatePose("city");
  function enterGate(){if(transitioning||disposed)return;transitioning=true;enterCityFromMansion(latestPose)}
  function begin(){
    if(started||disposed||performance.now()-failedAt<5000)return;
    started=true;void world.initialize().catch(()=>{started=false;failedAt=performance.now()});
  }
  begin();
  const signCanvas=document.createElement("canvas");signCanvas.width=512;signCanvas.height=208;
  const ctx=signCanvas.getContext("2d");
  let sign:THREE.Mesh|undefined;
  if(ctx){
    ctx.fillStyle="#203b3b";ctx.fillRect(0,0,512,208);ctx.strokeStyle="#ded9c1";ctx.lineWidth=8;ctx.strokeRect(10,10,492,188);
    ctx.fillStyle="#fff";ctx.textAlign="center";ctx.font="bold 46px Arial";ctx.fillText("CHARLES ST",256,112);
    const tex=new THREE.CanvasTexture(signCanvas);tex.colorSpace=THREE.SRGBColorSpace;
    sign=new THREE.Mesh(new THREE.PlaneGeometry(1.7,.7),new THREE.MeshBasicMaterial({map:tex,side:THREE.DoubleSide}));sign.name="Charles Street gate sign";sign.position.set(MANSION_ENTRY.x+2.8,1.55,27.55);root.add(sign);
    interact([1.8,.8,.45],{x:MANSION_ENTRY.x+2.8,y:1.55,z:27.55},"Exit gate",3.4,p=>Math.abs(p.y-1.6)<.8,enterGate);
  }
  return {
    update(camera,allowTransition=false){
      if(disposed||transitioning)return;begin();
      latestPose={x:camera.position.x,z:camera.position.z,yaw:camera.rotation.y,pitch:camera.rotation.x};
      // Real outward movement crosses the gate. Warm-up, restore and photo
      // camera updates still maintain exterior geometry but cannot navigate.
      const crossed=crossing.update(camera.position,allowTransition);
      if(crossed){enterGate();return;}
      const p=estateToCity(camera.position.x,camera.position.z);world.update(p.x,p.z);
      const now=performance.now();world.animate(now/1000);
      if(now-lastWeather>=200){const dt=Number.isFinite(lastWeather)?Math.min(.3,(now-lastWeather)/1000):.2;lastWeather=now;
        const profile=readWeather(),graphics=loadGraphics(mobile);world.setDetailPolicy(graphics.q==="low",graphics.q==="high"||graphics.q==="ultra");wet=easeWetness(wet,profile.condition==="rain",dt);
        const day=profileDay(baseDay(now),profile,profile.condition==="rain"?Math.max(.35,wet):0,now);
        applyCityAtmosphere(world.materials,profile,day,wet);refreshCityGlass(root,profile,day,graphics.reflections!=="off");
      }
    },
    dispose(){
      disposed=true;world.dispose();frame.removeFromParent();
      if(sign){sign.geometry.dispose();const m=sign.material as THREE.MeshBasicMaterial;m.map?.dispose();m.dispose();sign.removeFromParent();}
    },
  };
}
