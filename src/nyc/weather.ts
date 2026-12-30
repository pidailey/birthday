import {CITY_SITE} from "./site.ts";
import {CORE_BOUNDS} from "../rooms/mansion/core-bounds.ts";
import * as THREE from "three";
import {createDaylight} from "../rooms/mansion/daylight.ts";
import {rainBudget,rainSheltered} from "../rooms/mansion/rain-model.ts";
import {celestialSample} from "../rooms/mansion/celestial.ts";
import {installCityCumulus} from "./cumulus-sky.ts";
import {ClimateTrack,illumination} from "./solar.ts";
import {readWeather,writeWeather,type WeatherProfile,type WeatherDay} from "./weather-state.ts";
import {urbanEnvironment,urbanSkyCapture,clearSkyProbeYaw,releaseProbes} from "./sky.ts";
import {setWetness} from "./pavement.ts";
import {setFacadeWeather} from "./city-wet-material-node.ts";
import type {CityMaterials} from "./materials.ts";
import {setCitySkyTint} from "./city-sun-light.ts";
const white=new THREE.Color(0xffffff),pavingTint=new THREE.Color(0xe0ded8),asphalt=new THREE.Color(0x586e87);
// At the roof edge suppress the entire streak, not only its centre.
const mansionShelter=[{...CORE_BOUNDS,roof:9}];
function rng(seed:number){let x=seed>>>0;return()=>{x=(Math.imul(x,1664525)+1013904223)>>>0;return x/4294967296}}
// The mid-distance opaque brick and stone atlases now contain a glazing
// mask. Give those panes the same bounded shared sky probe as the close and
// curtain-wall glass. Existing per-pixel roughness keeps rough masonry rough;
// no extra image, reflection pass, material instance or transparent surface.
export function reflectCitySurfaces(m:CityMaterials,env:THREE.Texture|null,intensity:number,yaw:number,wet:number){
  const apply=(material:Pick<THREE.MeshStandardMaterial,"envMap"|"envMapRotation"|"envMapIntensity"|"needsUpdate">,factor:number)=>{
    // A failed or delayed on-demand probe must not erase the last good map.
    if(env&&material.envMap!==env){material.envMap=env;material.needsUpdate=true}
    material.envMapRotation.set(0,yaw,0);
    material.envMapIntensity=intensity*factor;
  };
  for(const material of [m.brick,m.brick2,m.stone,m.stone2])apply(material,.58);
  // Actual city probe on near dry brick, with a subdued diffuse ceramic
  // response and unchanged zero metalness. Normal and roughness maps stay active.
  for(const material of [m.closeBrick,m.closeBrick2,m.closeFactory,m.closeBuff])if(material)apply(material,.38);
  // Roughness-driven gloss uses the same real sky, not increased emission or
  // a fabricated painted reflection. No texture or capture allocation here.
  for(const material of [m.closeStone,m.closeAshlar,m.closeConcrete,m.roof])if(material)apply(material,.33);
  for(const material of [m.glass,m.glass2,m.closeGlass,m.closeLit,m.water])apply(material,.75);
  // Same city sky probe and orientation, no per-lamp reflection capture.
  for(const material of [m.streetLampGalvanized,m.streetLampHousing,m.streetLampOptic])if(material)apply(material,.75);
  for(const material of [m.road,m.walkway,m.driveway])apply(material,.23+1.12*wet);
}
export function applyCityAtmosphere(m:CityMaterials,profile:WeatherProfile,day:WeatherDay,wet:number,direction?:THREE.Vector3,rainfall=profile.condition==="rain"?(profile.rainfall??1):0){
  const env=urbanEnvironment(profile,day);
  const night=1-Math.min(1,Math.max(0,day.strength/.45));
  const intensity=.12+.66*Math.min(1,day.strength);
  const yaw=direction?clearSkyProbeYaw(direction):0;
  for(const material of [m.brick,m.brick2,m.stone,m.stone2,m.glass,m.glass2,m.closeLit])material.emissiveIntensity=night*.53;
  m.streetLampGlow.visible=night>.25;m.streetLightPool.visible=night>.25;m.streetLightPool.opacity=.62*night;
  reflectCitySurfaces(m,env,intensity,direction&&profile.time!=="night"&&profile.condition==="clear"?yaw:0,wet);
  // This shared per-world uniform follows the same drying track. It owns only
  // the explicitly registered exterior wall, glass and roof node materials.
  setFacadeWeather(m.brick,wet,rainfall);
  for(const material of [m.road,m.walkway,m.driveway]){
    // The spatial wet-film/puddle shader owns local darkness/roughness;
    // retain measured dry albedo and never uniformly double-darken it.
    setWetness(material,wet,rainfall);
    const road=material===m.road;material.color.copy(road?asphalt:pavingTint);
    material.roughness=road?.96:.92;
  }
}
// Desktop can choose the existing bounded Ultra precipitation budget even if
// Auto has reduced distant geometry. Mobile/Performance retain prior caps.
export function cityRainBudget(mobile:boolean,low:boolean,fullRain:boolean){return rainBudget(mobile,!mobile&&fullRain?"ultra":low?"low":"high")}
export function createCityWeather(scene:THREE.Scene,m:CityMaterials,sun:THREE.DirectionalLight,ambient:THREE.AmbientLight,mobile:boolean,city?:{sheltered:(x:number,y:number,z:number)=>boolean}){
  const cos=Math.cos(CITY_SITE.theta),sin=Math.sin(CITY_SITE.theta);
  const track=new ClimateTrack(readWeather(),performance.now()),sunDirection=new THREE.Vector3();
  const sky=installCityCumulus(scene,sunDirection,mobile),currentDay=createDaylight()(0);
  const zenith=new THREE.Color(0xb7d5f3),slate=new THREE.Color(0xadb9c4),amber=new THREE.Color(0xffbf91);
  const indirectSky=new THREE.Color(0xd7e5f4),nightFill=new THREE.Color(0x687893);
  const evening=new THREE.Color(0x566185),ivory=new THREE.Color(0xfff2d8);
  let rainAmount=0,wetness=0,exposure=1,haze=.1,probeProfile=track.profile,altitude=0;
  const rand=rng(81739),instance=new THREE.Matrix4(),drops:{x:number;y:number;z:number;speed:number}[]=[];
  let rain:THREE.InstancedMesh<THREE.BufferGeometry,THREE.MeshBasicMaterial>|null=null;
  let appliedAt=-Infinity;
  const rainCenter=new THREE.Vector3(Infinity,Infinity,Infinity);
  const axis=new THREE.Vector3(.09,-1,.04).normalize(),up=new THREE.Vector3(0,1,0);
  // Every streak has the same orientation. Only the axial length and
  // position vary per particle, so keep the rotated basis between frames.
  const basis=new THREE.Matrix4().makeRotationFromQuaternion(new THREE.Quaternion().setFromUnitVectors(up,axis));
  function spawn(p:{x:number;y:number;z:number;speed:number},c:THREE.Vector3,initial=false){
    p.x=c.x+(rand()-.5)*30;p.z=c.z+(rand()-.5)*30;p.y=c.y+(initial?rand()*14-2:12+rand()*3);p.speed=6+rand()*4;
  }
  return {
    get haze(){return haze},get rain(){return rainAmount},get wet(){return wetness},get rainParticles(){return rain?.visible?rain.count:0},
    get profile(){return {...track.profile}},get altitude(){return altitude},get day(){return currentDay},get probe(){return probeProfile},get direction(){return sunDirection},get exposure(){return exposure},get skyPhoto(){return sky.photoStatus()},
    set(p:WeatherProfile){track.select(p,performance.now());writeWeather(p);appliedAt=-Infinity},
    dispose(){
      if(rain){rain.removeFromParent();rain.geometry.dispose();rain.material.dispose();rain.dispose();rain=null}
      sky.dispose();releaseProbes();setCitySkyTint({x:1,y:1,z:1});
    },
    update(now:number,dt:number,camera:THREE.Camera,low:boolean,visible=true,fullRain=false){
      const c=track.sample(now),light=illumination(c),{day,dusk,night,sunPower}=light,amount=c.rain;
      const {x,y,z}=light.sun;
      sunDirection.set(x,y,z).applyAxisAngle(up,-CITY_SITE.theta);
      rainAmount=amount;wetness=c.wet;altitude=light.altitude*Math.PI/180;
      const d=currentDay;
      d.strength=.035+.965*day;
      d.angle=c.hour*Math.PI/12;
      d.celestial=celestialSample(c.clock,c.hour);
      d.celestial.sunVisible=light.beam;
      d.sky.setHex(0x273756).lerp(zenith,day).lerp(slate,c.cloud*day*.68).lerp(amber,dusk*.78);
      d.sun.copy(ivory).lerp(amber,dusk).lerp(evening,night);
      sky(d,now,c.cloud,amount,low);
      haze=Math.min(1,c.cloud*.32+amount*.62+night*.22+c.wet*.06);
      exposure+=(light.exposure-exposure)*(1-Math.exp(-dt*2.4));
      if(scene.fog instanceof THREE.FogExp2){scene.fog.color.copy(d.sky);scene.fog.density=light.density}
      sun.color.copy(d.sun);sun.intensity=3.65*sunPower;
      ambient.color.copy(nightFill).lerp(indirectSky,day).lerp(white,c.cloud*day*.44);
      ambient.intensity=light.skyFill*1.35;
      // The game's graphics policy owns the single shadow map and its focus.
      sun.shadow.intensity=.92-.27*amount-.18*c.cloud;
      if(now-appliedAt>=120){
        appliedAt=now;
        // Hysteresis prevents repeated texture identity changes at a threshold.
        const rainy=amount>(probeProfile.condition==="rain"?.44:.60);
        const cloudy=c.cloud>(probeProfile.condition==="cloudy"?.56:.70);
        const profile:WeatherProfile={condition:rainy?"rain":cloudy?"cloudy":"clear",time:night>(probeProfile.time==="night"?.60:.78)?"night":"day"};
        probeProfile=profile;
        applyCityAtmosphere(m,profile,d,c.wet,sunDirection,c.rain);
        const skyTint=sky.setCapture(urbanSkyCapture(profile,d));
        setCitySkyTint(skyTint,sky.diffuseProfile());
        scene.userData.urbanSkyKey=night>.7?"night":profile.condition;
        const photo=sky.photoStatus();scene.userData.urbanSkyPhoto=photo.visible;scene.userData.urbanSkyPhotoSource=photo.source;scene.userData.urbanSkyPhotoWeight=photo.weight;
        scene.userData.urbanSkyHDR=m.road.envMap instanceof THREE.DataTexture;
        scene.userData.urbanSkyEnvironment=scene.userData.urbanSkyHDR?"hdr":m.road.envMap?"ldr-cube":"loading";
      }
      if(!visible||amount<.005){if(rain)rain.visible=false;return}
      const capacity=rainBudget(mobile,mobile?"high":"ultra");
      if(!rain){
        const mat=new THREE.MeshBasicMaterial({color:0xd2e5f0,transparent:true,opacity:.36,depthWrite:false});
        rain=new THREE.InstancedMesh(new THREE.CylinderGeometry(.003,.006,.38,3,1,true),mat,capacity);rain.name="Original local rain streaks";rain.frustumCulled=false;rain.renderOrder=3;scene.add(rain);
        rain.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
        for(let i=0;i<capacity;i++){const p={x:0,y:0,z:0,speed:0};spawn(p,camera.position,true);drops.push(p)}
        rainCenter.copy(camera.position);
      }
      const cinematic=!mobile&&fullRain,n=Math.ceil(Math.min(capacity,cityRainBudget(mobile,low,cinematic))*Math.sqrt(amount)),p=camera.position;
      if(rainCenter.distanceToSquared(p)>100){for(const d of drops)spawn(d,p,true);rainCenter.copy(p)}
      const width=cinematic?1.4:1;
      instance.copy(basis);
      const matrix=instance.elements,b=basis.elements;
      for(const k of [0,1,2,8,9,10])matrix[k]*=width;
      let count=0;
      for(let i=0;i<n;i++){
        const d=drops[i];d.x+=.8*dt;d.y-=d.speed*dt;d.z+=.35*dt;
        if(d.y<p.y-3||Math.abs(d.x-p.x)>15||Math.abs(d.z-p.z)>15)spawn(d,p);
        if(rainSheltered(d.x,d.y-.18,d.z,mansionShelter))continue;
        if(city?.sheltered(CITY_SITE.x+(d.x-18)*cos+(d.z-5)*sin,d.y+CITY_SITE.y-.18,
          CITY_SITE.z-(d.x-18)*sin+(d.z-5)*cos))continue;
        const length=d.speed/14*(cinematic?1.1:1);
        matrix[4]=b[4]*length;matrix[5]=b[5]*length;matrix[6]=b[6]*length;
        instance.setPosition(d.x,d.y,d.z);
        rain.setMatrixAt(count++,instance);
      }
      rain.count=count;rain.visible=true;rain.material.opacity=(cinematic?.58:.52)*Math.sqrt(amount);rain.instanceMatrix.needsUpdate=true;
    },
  };
}
