import type {createDaylight} from "../rooms/mansion/daylight.ts";
export type WeatherProfile={condition:"clear"|"cloudy"|"rain";time:"local"|"day"|"night";
  rainfall?:number;hour?:number;cloudCover?:number;cycleMinutes?:number;afterRain?:boolean};
export function matches(a:WeatherProfile,b:WeatherProfile){
  return a.condition===b.condition&&a.time===b.time&&a.rainfall===b.rainfall&&a.hour===b.hour&&a.cloudCover===b.cloudCover
    &&a.cycleMinutes===b.cycleMinutes&&a.afterRain===b.afterRain;
}
const KEY="manhattan-weather-profile-v1";
// Later daylight with a mostly-open blue sky and directional facade light.
const DEFAULT:WeatherProfile={condition:"clear",time:"day",cloudCover:.43,hour:15.3};
export function readWeather():WeatherProfile{
  try{
    const x=JSON.parse(sessionStorage.getItem(KEY)??"null");
    if(x&&["clear","cloudy","rain"].includes(x.condition)&&["local","day","night"].includes(x.time)){
      const p:WeatherProfile={condition:x.condition,time:x.time};
      if(Number.isFinite(x.hour)&&x.hour>=0&&x.hour<24)p.hour=x.hour;
      if(Number.isFinite(x.cloudCover)&&x.cloudCover>=0&&x.cloudCover<=1)p.cloudCover=x.cloudCover;
      if(Number.isFinite(x.cycleMinutes)&&x.cycleMinutes>=1)p.cycleMinutes=x.cycleMinutes;
      if(Number.isFinite(x.rainfall)&&x.rainfall>0&&x.rainfall<=1)p.rainfall=x.rainfall;
      if(x.afterRain===true)p.afterRain=true;
      return p;
    }
  }catch{/* offline fixtures / blocked storage */}
  return {...DEFAULT};
}
export function writeWeather(profile:WeatherProfile){
  try{sessionStorage.setItem(KEY,JSON.stringify(profile))}catch{/* session controls still work */}
}
export const weatherPresets=[
  ["Local sky",{condition:"clear",time:"local"}],
  ["Clear",{condition:"clear",time:"day"}],
  ["Overcast",{condition:"cloudy",time:"day"}],
  ["Rain",{condition:"rain",time:"day"}],
  ["Night",{condition:"clear",time:"night"}],
  ["Night rain",{condition:"rain",time:"night"}],
  ["Partly cloudy",DEFAULT],
  ["After rain",{condition:"clear",time:"day",afterRain:true}],
  ["Sunrise",{condition:"clear",time:"day",hour:5.7}],
  ["Sunset",{condition:"clear",time:"day",hour:19.65}],
  ["Light rain",{condition:"rain",time:"day",rainfall:.34,cloudCover:.71}],
  ["24 min cycle",{condition:"clear",time:"day",hour:15,cycleMinutes:24,cloudCover:.37}],
  ["Dawn",{condition:"clear",time:"day",hour:4.85}],
  ["Morning",{condition:"clear",time:"day",hour:9.5}],
  ["Golden hour",{condition:"clear",time:"day",hour:19.0}],
  ["Blue hour",{condition:"clear",time:"day",hour:20.75}],
] as const;
export type WeatherDay=ReturnType<ReturnType<typeof createDaylight>>;
export function skyKey(profile:WeatherProfile,day:WeatherDay):"clear"|"cloudy"|"rain"|"night"{
  if(profile.time==="night"||(profile.time==="local"&&day.celestial.sunVisible<.12))return "night";
  return profile.condition;
}
