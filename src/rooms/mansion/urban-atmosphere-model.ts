// Analytic single-scattering-style extinction approximation. No shadow-ray
// march, participating-media light transport or noisy screen overlay.
const unit=(v:number)=>Math.max(0,Math.min(1,Number.isFinite(v)?v:0));
const finite=(v:number,fallback=0)=>Number.isFinite(v)?v:fallback;
function smooth(lo:number,hi:number,value:number){const t=unit((value-lo)/(hi-lo));return t*t*(3-2*t)}
export const URBAN_LAYER={height:5.5,start:22,fadeStart:18,fadeEnd:40,cap:.28,maxDistance:2400,maxDensity:.0032} as const;
export type UrbanWeather={rain:number;haze:number;wet:number;hour:number};
export function urbanAirProfile(input:UrbanWeather){
  const rain=unit(input.rain),haze=unit(input.haze),wet=unit(input.wet),hour=((finite(input.hour,12)%24)+24)%24;
  const dawn=smooth(4.8,5.9,hour)*(1-smooth(6.8,8.4,hour));
  const dusk=smooth(18.1,19.0,hour)*(1-smooth(20.0,21.1,hour));
  // Ordinary clear/partly-cloudy afternoon remains exactly the existing
  // look. Rain, humid drying roads and dawn motivate a low atmospheric layer.
  const humidity=Math.max(0,(haze-.22)/.78);
  const after=wet*(1-rain);
  const mist=unit(rain*.86+after*.27+humidity*.52+dawn*.24*(1-rain));
  return {density:URBAN_LAYER.maxDensity*mist,grade:unit(rain*.66+after*.36+humidity*.24+Math.max(dawn,dusk)*.35)};
}
export function easeUrbanAmount(current:number,target:number,dt:number,rate=2.6){
  const next=finite(current)+(finite(target)-finite(current))*(1-Math.exp(-Math.max(0,Math.min(.25,finite(dt)))*rate));
  return Math.abs(next-target)<.0001?target:next;
}
// Integrate exp(-height/H) along a straight ray analytically. Beneath the
// local reference ground the density stays bounded, not exponentially higher.
export function meanLayerDensity(y0:number,y1:number,ground:number){
  const H=URBAN_LAYER.height,lo=Math.min(finite(y0),finite(y1))-finite(ground),hi=Math.max(finite(y0),finite(y1))-finite(ground),span=hi-lo;
  const density=(y:number)=>Math.exp(-Math.max(0,y)/H);
  if(span<=.001)return density(lo);
  return unit((Math.min(0,hi)-Math.min(0,lo)+H*(density(lo)-density(hi)))/span);
}
export function urbanLayerFactor(distance:number,y0:number,y1:number,ground:number,density:number){
  const p=URBAN_LAYER,length=Math.max(0,finite(distance)),end=Math.min(length,p.maxDistance);
  if(end<=p.start)return 0;
  // Integrate the active segment, not the clear air before it or the geometry
  // behind its far cap. Both distances and heights use the same world metres.
  const eye=finite(y0)-finite(ground),risePerMetre=(finite(y1)-finite(y0))/length;
  const first=eye+risePerMetre*p.start,last=eye+risePerMetre*end;
  const optical=(end-p.start)*Math.max(0,Math.min(p.maxDensity,finite(density)))*meanLayerDensity(first,last,0);
  return Math.min(p.cap,-Math.expm1(-optical))*smooth(p.fadeStart,p.fadeEnd,end);
}
export function combinedFogFactor(base:number,layer:number){return 1-(1-unit(base))*(1-unit(layer))}
