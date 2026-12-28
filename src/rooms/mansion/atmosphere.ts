import {morningMist} from "./outdoor-model.ts";
import type { Color,Fog,Scene } from "three";
import { easeFogExposure,blendedFogRange,cityFogView,outdoorFogZone } from "./atmosphere-model.ts";
import {easeUrbanAmount,urbanAirProfile} from "./urban-atmosphere-model.ts";
import {createAirVolume} from "./air-volume.ts";
import {urbanFogNode} from "./urban-atmosphere-node.ts";
import type {PracticalAirSource,PracticalAirPoint} from "./practical-air-model.ts";

type UrbanStep={wet:number;hour:number;ground:number;enhanced:boolean};

// Changing the existing fog uniforms costs no new full-screen pass or
// geometry. Ease across the doorway to avoid a visible cut in the view.
export function estateAtmosphere(fog:Fog,scene?:Scene,enhanced=false){
  let exposure:number|undefined,cityExposure:number|undefined;
  let near=fog.near,far=fog.far,nextClock=-Infinity,hour=12;
  let layer:ReturnType<typeof urbanFogNode>|undefined,failed=false;
  let density:number|undefined,grade:number|undefined,ground:number|undefined;
  let volume:ReturnType<typeof createAirVolume>|undefined;
  const medium={zone:null as string|null,rain:0,haze:0,wet:0,ground:0,enabled:false};
  if(scene&&enhanced)try{
    layer=urbanFogNode(scene,fog);
    if(scene.fogNode)volume=createAirVolume(scene,scene.fogNode);
  }catch{layer?.dispose();layer=undefined;failed=true}
  function disableEnhanced(){
    volume?.dispose();volume=undefined;layer?.dispose();layer=undefined;density=grade=0;failed=true;
  }
  return {
    step(zone:string|null,rain:number,dt:number,haze?:number,urban?:UrbanStep){
      const outside=outdoorFogZone(zone);
      exposure=exposure===undefined?Number(outside):easeFogExposure(exposure,outside,dt);
      const now=Date.now();if(now>=nextClock){const d=new Date(now);hour=d.getHours()+d.getMinutes()/60+d.getSeconds()/3600;nextClock=now+1000;}
      const cityView=cityFogView(zone);
      cityExposure=cityExposure===undefined?Number(cityView):easeFogExposure(cityExposure,cityView,dt);
      // Both the city exterior and views through the glass Mansion have
      // the same long-distance weather, with no fog pop at thresholds.
      const range=blendedFogRange(rain,exposure,haze??morningMist(hour,rain),cityExposure);
      near=range.near;far=range.far;
      // Height mist is outdoor only. The existing linear city sight-line
      // through glass remains unchanged, and indoor grading returns to zero.
      const active=!!layer&&!failed&&urban?.enhanced&&outside&&cityView;
      const profile=active?urbanAirProfile({rain,haze:haze??0,wet:urban.wet,hour:urban.hour}):{density:0,grade:0};
      // Pressure/mobile fallback is immediately linear. At an ordinary
      // doorway the distant layer eases away, while the indoor display
      // response becomes exactly neutral rather than tinting room surfaces.
      density=!urban?.enhanced||!layer?0:density===undefined?profile.density:easeUrbanAmount(density,profile.density,dt);
      grade=!active?0:grade===undefined?profile.grade:easeUrbanAmount(grade,profile.grade,dt);
      const height=urban?.ground??0;
      const target=Number.isFinite(height)?height:0;
      ground=ground===undefined?target:easeUrbanAmount(ground,target,dt,1.8);
      medium.zone=zone;medium.rain=rain;medium.haze=haze??0;medium.wet=urban?.wet??0;
      medium.ground=ground;medium.enabled=!!urban?.enhanced&&!failed;
    },
    draw(sky:Color,sources?:readonly PracticalAirSource[],eye?:PracticalAirPoint){
      fog.color.copy(sky);
      fog.near=near;fog.far=far;
      layer?.draw(density??0,ground??0);volume?.update(medium,sky,sources,eye);
    },
    status(){return {mode:layer&&(density??0)>.000001?"height-extinction":"linear",layerAvailable:!!layer,volume:volume?.status()??"off",failed,
      density:density??0,grade:grade??0,ground:ground??0,practicalAirLights:volume?.practicalCount()??0}},
    disableEnhanced,
  };
}
