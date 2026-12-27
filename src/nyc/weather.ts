import {CITY_SITE} from "./site.ts";
import {CORE_BOUNDS} from "../rooms/mansion/core-bounds.ts";
import * as THREE from "three";
import {createDaylight} from "../rooms/mansion/daylight.ts";
import {rainBudget} from "../rooms/mansion/rain-model.ts";
import {celestialSample} from "../rooms/mansion/celestial.ts";
import {installCityCumulus} from "./cumulus-sky.ts";
import {ClimateTrack,illumination} from "./solar.ts";
import {readWeather,writeWeather,type WeatherProfile,type WeatherDay} from "./weather-state.ts";
import {urbanEnvironment,clearSkyProbeYaw,releaseProbes} from "./sky.ts";
import {setWetness} from "./pavement.ts";
import type {CityMaterials} from "./materials.ts";
const white=new THREE.Color(0xffffff),pavingTint=new THREE.Color(0xdbe6f3),asphalt=new THREE.Color(0x586e87);
function rng(seed:number){let x=seed>>>0;return()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296}}
export function applyCityAtmosphere(m:CityMaterials,profile:WeatherProfile,day:WeatherDay,wet:number,direction?:THREE.Vector3){
  const env=urbanEnvironment(profile,day);
  const night=1-Math.min(1,Math.max(0,day.strength/.45));
  const intensity=.12+.66*Math.min(1,day.strength);
  const yaw=direction?clearSkyProbeYaw(direction):0;
  for(const material of [m.brick,m.brick2,m.stone,m.stone2,m.glass,m.glass2,m.closeLit])material.emissiveIntensity=night*.53;
  m.streetLampGlow.visible=night>.25;m.streetLightPool.visible=night>.25;m.streetLightPool.opacity=.62*night;
  for(const material of [m.glass,m.glass2,m.closeGlass,m.closeLit,m.water,m.road,m.walkway,m.driveway]){
    if(material.envMap!==env){material.envMap=env;material.needsUpdate=true}
    material.envMapRotation.set(0,direction&&profile.time!=="night"&&profile.condition==="clear"?yaw:0,0);
    material.envMapIntensity=intensity*(material===m.road||material===m.walkway||material===m.driveway?.23+.92*wet:.75);
  }
  for(const material of [m.road,m.walkway,m.driveway]){
    setWetness(material,wet);
    const road=material===m.road;material.color.copy(road?asphalt:pavingTint).multiplyScalar(1-wet*(road?.30:.18));
    material.roughness=(road?.96:.92)-(road?.22:.17)*wet;
  }
}
export function createCityWeather(scene:THREE.Scene,m:CityMaterials,sun:THREE.DirectionalLight,ambient:THREE.AmbientLight,mobile:boolean,city?:{sheltered:(x:number,y:number,z:number)=>boolean}){
  const cos=Math.cos(CITY_SITE.theta),sin=Math.sin(CITY_SITE.theta);
  const track=new ClimateTrack(readWeather(),performance.now()),sunDirection=new THREE.Vector3();
  const sky=installCityCumulus(scene,sunDirection,mobile),currentDay=createDaylight()(0);
  const zenith=new THREE.Color(0xb8dafa),slate=new THREE.Color(0xabb8c1),amber=new THREE.Color(0xffae74);
  const evening=new THREE.Color(0x566185),ivory=new THREE.Color(0xfff2d8);
  let rainAmount=0,wetness=0,exposure=1,haze=.1,probeProfile=track.profile;
  const rand=rng(81739),dummy=new THREE.Object3D(),drops:{x:number;y:number;z:number;speed:number}[]=[];
  let rain:THREE.InstancedMesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>|null=null;
  let appliedAt=-Infinity;
  const axis=new THREE.Vector3(.09,-1,.04).normalize(),up=new THREE.Vector3(0,1,0);
  const tilt=new THREE.Quaternion().setFromUnitVectors(up,axis);
  function spawn(p:{x:number;y:number;z:number;speed:number},c:THREE.Vector3,initial=false){
    p.x=c.x+(rand()-.5)*30;p.z=c.z+(rand()-.5)*30;p.y=c.y+(initial?rand()*14-2:12+rand()*3);p.speed=6+rand()*4;
  }
  return {
    get haze(){return haze},get rain(){return rainAmount},get wet(){return wetness},
    get profile(){return {...track.profile}},get day(){return currentDay},get probe(){return probeProfile},get direction(){return sunDirection},get exposure(){return exposure},
    set(p:WeatherProfile){track.select(p,performance.now());writeWeather(p);appliedAt=-Infinity},
    dispose(){
      if(rain){rain.removeFromParent();rain.geometry.dispose();rain.material.dispose();rain.dispose();rain=null}
      sky.dispose();releaseProbes();
    },
    update(now:number,dt:number,camera:THREE.Camera,low:boolean,visible=true){
      const c=track.sample(now),light=illumination(c),{day,dusk,night,sunPower}=light,amount=c.rain;
      const {x,y,z}=light.sun;
      sunDirection.set(x,y,z).applyAxisAngle(up,-CITY_SITE.theta);
      rainAmount=amount;wetness=c.wet;
      const d=currentDay;
      d.strength=.035+.965*day;
      d.angle=c.hour*Math.PI/12;
      d.celestial=celestialSample(c.clock,c.hour);
      d.celestial.sunVisible=light.beam;
      d.sky.setHex(0x273756).lerp(zenith,day).lerp(slate,c.cloud*day).lerp(amber,dusk*.88);
      d.sun.copy(ivory).lerp(amber,dusk).lerp(evening,night);
      sky(d,now,c.cloud,amount,low);
      haze=Math.min(1,c.cloud*.32+amount*.62+night*.22+c.wet*.06);
      exposure+=(light.exposure-exposure)*(1-Math.exp(-dt*2.4));
      if(scene.fog instanceof THREE.FogExp2){scene.fog.color.copy(d.sky);scene.fog.density=light.density}
      sun.color.copy(d.sun);sun.intensity=3.65*sunPower;
      ambient.color.copy(evening).lerp(zenith,day).lerp(white,c.cloud*day*.46);
      ambient.intensity=light.skyFill*1.35;
      // The game's graphics policy owns the single shadow map and its focus.
      sun.shadow.intensity=.87-.42*c.cloud;
      if(now-appliedAt>=120){
        appliedAt=now;
        const profile:WeatherProfile={condition:amount>.55?"rain":c.cloud>.62?"cloudy":"clear",time:night>.7?"night":"day"};
        probeProfile=profile;
        applyCityAtmosphere(m,profile,d,c.wet,sunDirection);
        scene.userData.urbanSkyKey=night>.7?"night":profile.condition;
        scene.userData.urbanSkyPhoto=false;
        scene.userData.urbanSkyHDR=m.road.envMap instanceof THREE.DataTexture;
        scene.userData.urbanSkyEnvironment=scene.userData.urbanSkyHDR?"hdr":m.road.envMap?"ldr-cube":"loading";
      }
      if(!visible||amount<.005){if(rain)rain.visible=false;return}
      const capacity=rainBudget(mobile,"high");
      if(!rain){
        const mat=new THREE.MeshBasicMaterial({color:0xd2e5f0,transparent:true,opacity:.36,depthWrite:false});
        rain=new THREE.InstancedMesh(new THREE.CylinderGeometry(.003,.006,.38,3,1,true),mat,capacity);rain.name="Original local rain streaks";rain.frustumCulled=false;rain.renderOrder=3;scene.add(rain);
        for(let i=0;i<capacity;i++){const p={x:0,y:0,z:0,speed:0};spawn(p,camera.position,true);drops.push(p)}
      }
      const n=Math.ceil(Math.min(capacity,rainBudget(mobile,low?"low":"high"))*Math.sqrt(amount)),p=camera.position;
      let count=0;
      for(let i=0;i<n;i++){
        const d=drops[i];d.x+=.8*dt;d.y-=d.speed*dt;d.z+=.35*dt;
        if(d.y<p.y-3||Math.abs(d.x-p.x)>15||Math.abs(d.z-p.z)>15)spawn(d,p);
        if(d.y<10&&d.x>CORE_BOUNDS.x1&&d.x<CORE_BOUNDS.x2&&d.z>CORE_BOUNDS.z1&&d.z<CORE_BOUNDS.z2)continue;
        if(city?.sheltered(CITY_SITE.x+(d.x-18)*cos+(d.z-5)*sin,d.y+CITY_SITE.y-.2,
          CITY_SITE.z-(d.x-18)*sin+(d.z-5)*cos))continue;
        dummy.position.set(d.x,d.y,d.z);dummy.quaternion.copy(tilt);dummy.scale.set(1,d.speed/14,1);dummy.updateMatrix();rain.setMatrixAt(count++,dummy.matrix);
      }
      rain.count=count;rain.visible=true;rain.material.opacity=.52*Math.sqrt(amount);rain.instanceMatrix.needsUpdate=true;
    },
  };
}
