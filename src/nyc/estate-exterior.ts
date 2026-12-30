import {StreetLampLighting} from "./street-lamp-lighting.ts";
import * as THREE from "three";
import {CITY_SITE,estateToCity} from "./site.ts";
import {cityMaterialSteps} from "./materials.ts";
import {CityWorld} from "./world.ts";
import {CitySunOcclusion,bindCitySunReceivers,needsCityShadowField} from "./city-sun-light.ts";
import {refreshCityGlass} from "./sky.ts";
import {createCityWeather} from "./weather.ts";
import {matches,weatherPresets} from "./weather-state.ts";
import {CityStartupDetail,type CityQuality} from "./startup-detail.ts";
import {FramePressure} from "./session-policy.ts";
import {resumeStreet} from "./continuous-ground.ts";
import {tileID} from "./model.ts";
import {ExteriorFrame} from "./mobile-visibility.ts";
import {sharedSwitch} from "../party-state";

// One metric space. Keep the camera in the original house coordinates so
// baked lighting, doors, interaction targets and multiplayer poses still agree.
export function* mountCityExterior(scene:THREE.Scene,estate:THREE.Group,sun:THREE.DirectionalLight,sky:THREE.AmbientLight,mobileResidency=false){
  if(typeof document==="undefined"||typeof requestAnimationFrame==="undefined")return null;
  const materials=yield* cityMaterialSteps();
  const frame=new ExteriorFrame();frame.name="Manhattan in house coordinates";
  if(mobileResidency)frame.visible=false;
  frame.rotation.y=-CITY_SITE.theta;
  const center=new THREE.Vector3(CITY_SITE.x,CITY_SITE.y,CITY_SITE.z).applyAxisAngle(new THREE.Vector3(0,1,0),-CITY_SITE.theta);
  frame.position.set(18-center.x,-center.y,5-center.z);
  scene.add(frame);
  const mobile=matchMedia("(pointer:coarse)").matches||navigator.maxTouchPoints>0;
  const world=new CityWorld(frame,mobile,materials),weather=createCityWeather(scene,world.materials,sun,sky,mobile,world);
  if(mobileResidency)world.setRenderActive(false);
  bindCitySunReceivers(world.materials);
  const streetLamps=new StreetLampLighting(world.root,mobile);
  // Only iterate resident detail meshes on a lamp scan, never on daylight frames.
  const lampDetails={
    *[Symbol.iterator](){for(const entry of world.entries.values())yield entry.detail}
  };
  const directionalFallback=new CitySunOcclusion(mobile);
  const look=new THREE.Vector3();
  const startupDetail=new CityStartupDetail(),pressure=new FramePressure();
  let quality:CityQuality="Auto",manualQuality=false,low=false,disposed=false,nextGlass=0,retryAt=0,wasVisible=false;
  let pending:Promise<void>|undefined;
  function begin(){
    if(!world.manifest&&!pending&&!disposed&&performance.now()>=retryAt){
      pending=world.initialize().then(()=>{}).catch(()=>{retryAt=performance.now()+5000}).finally(()=>{pending=undefined});
    }
    return pending;
  }
  function policy(){
    const p=startupDetail.policy(quality,low);
    world.setDetailPolicy(p.low,p.realism,p.near);
  }
  policy();if(!mobileResidency)begin();

  const controls=document.createElement("details");
  controls.className="street-settings";controls.hidden=true;
  controls.innerHTML='<summary>Manhattan</summary><button type="button"></button><button type="button"></button><small role="status"></small>';
  const [cloud,budget]=controls.querySelectorAll("button"),status=controls.querySelector("small")!;
  const preset=()=>weatherPresets.findIndex(([,v])=>matches(v,weather.profile));
  function labels(){
    cloud.textContent="Sky: "+(weatherPresets[preset()]?.[0]??weather.profile.condition);
    budget.textContent="Quality: "+quality;
  }
  cloud.onclick=()=>{weather.set(weatherPresets[(preset()+1)%weatherPresets.length][1]);labels()};
  budget.onclick=()=>{
    manualQuality=true;quality=quality==="Auto"?"Detail":quality==="Detail"?"Performance":"Auto";
    low=quality==="Performance";pressure.reset(performance.now());policy();labels();
  };
  sharedSwitch("tap:weather-rain",()=>weather.profile.condition==="rain",on=>{
    const p=weather.profile;
    weather.set({...p,condition:on?"rain":"clear",afterRain:undefined,cloudCover:undefined});labels();
  });
  labels();(document.getElementById("wake")??document.body).append(controls);
  return {
    world,weather,
    suspendForRestore(){if(mobileResidency){frame.visible=false;world.setRenderActive(false);startupDetail.suspendVisible()}},
    streetLampSources:()=>streetLamps.activePhysicalSources(),
    get quality(){return quality},get reduced(){return low},
    updateSunOcclusion(camera:THREE.Camera,now:number,realShadows:boolean,visible:boolean){
      let ground=null;
      if(needsCityShadowField(visible,realShadows,sun.intensity,weather.direction.y)){
        const point=estateToCity(camera.position.x,camera.position.z);
        ground=world.height(point.x,point.z);
      }
      directionalFallback.update({now,center:camera.position,ground:ground===null?null:ground-CITY_SITE.y,direction:weather.direction,
        sunIntensity:sun.intensity,realShadows,visible,tiles:world.projectedTiles(),tileRevision:world.residencyRevision});
    },
    sunOcclusionStatus:()=>directionalFallback.status(),
    async restore(saved:unknown){
      try{
        return await resumeStreet(saved,async(x,z)=>{
          // A verified street resume must load its exact collision tile before
          // the first view, independently of the hidden indoor startup gate.
          world.setRenderActive(true);
          await begin();
          if(disposed||!world.manifest?.tiles[tileID(x,z)])return false;
          // An eight-second cutoff could expire before a single bounded
          // twelve-second range request finished. Use the normal tile deadline.
          return world.waitAt(x,z);
        },world);
      }catch{return null}
    },
    stream(camera:THREE.Camera,point=estateToCity(camera.position.x,camera.position.z)){
      camera.getWorldDirection(look).applyAxisAngle(THREE.Object3D.DEFAULT_UP,CITY_SITE.theta);
      world.setView({x:look.x,z:look.z,scale:camera.projectionMatrix.elements[5],horizontalScale:camera.projectionMatrix.elements[0]});
      world.update(point.x,point.z);
    },
    update(camera:THREE.Camera,now:number,dt:number,visible:boolean,interactive:boolean,graphics:{q:string;reflections:string},serial:number,active:boolean,backendReady:boolean){
      world.setRenderActive(visible);
      if(!mobileResidency||visible)begin();
      frame.visible=visible;
      const hideControls=!interactive;
      if(controls.hidden!==hideControls)controls.hidden=hideControls;
      if(!interactive&&controls.open)controls.open=false;
      if(wasVisible!==visible){wasVisible=visible;pressure.reset(now,1000)}
      // Ultra requests detailed geometry and avoids automatic quality
      // demotion on capable devices; a user-chosen city mode always takes precedence.
      const preferred:CityQuality=graphics.q==="ultra"?"Detail":"Auto";
      const qualityChanged=!manualQuality&&quality!==preferred;
      if(qualityChanged){quality=preferred;pressure.reset(now);labels()}
      const reduced=quality==="Performance"||quality==="Auto"&&(graphics.q==="low"||(visible?pressure.sample(now,dt*1000,low,active):low));
      // A cold mobile return to the city must not count frames drawn in
      // the sealed auditorium/legacy room toward close material admission.
      // The visible base remains authoritative until its two draw submissions.
      const point=visible?estateToCity(camera.position.x,camera.position.z):null;
      const baseVisible=mobileResidency&&!!point&&world.entries.has(tileID(point.x,point.z));
      const released=mobileResidency?startupDetail.tryReleaseVisible(serial,baseVisible,()=>backendReady):startupDetail.tryRelease(serial,()=>backendReady);
      if(released||qualityChanged||low!==reduced){low=reduced;policy()}
      if(point){
        this.stream(camera,point);world.animate(now/1000,weather.rain,weather.day.strength);
        if(now>=nextGlass){
          nextGlass=now+250;
          if(interactive){
            const text=world.error||(!world.manifest||world.height(point.x,point.z)===null?"Loading street…":world.street(point.x,point.z)?.name??"");
            if(status.textContent!==text)status.textContent=text;
          }
          if(estate.visible)refreshCityGlass(estate,weather.probe,weather.day,graphics.reflections!=="off",weather.direction);
        }
      }
      weather.update(now,Math.min(.1,dt),camera,low,visible,!mobile&&quality!=="Performance"&&graphics.q!=="low");
      streetLamps.update(lampDetails,point??camera.position,weather.day.strength,now,dt,visible&&backendReady);
    },
    dispose(){
      if(disposed)return;
      disposed=true;controls.remove();directionalFallback.dispose();streetLamps.dispose();world.dispose();weather.dispose();frame.removeFromParent();
    }
  };
}
