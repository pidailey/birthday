import {CORE_BOUNDS} from "../rooms/mansion/core-bounds.ts";

// Approximate shallow rain film and low-area puddles, not surveyed drainage
// or new standing-water surfaces. The shared atlas alpha is an independent
// metre-scale basin pattern; dry colour/roughness never samples it.
export const WET_PAVEMENT={
  filmStart:.035,filmFull:.79,poolStart:.30,poolFull:.88,feather:.055,
  earlyThreshold:.84,roadFullThreshold:.575,walkFullThreshold:.675,
  roadDarken:.29,walkDarken:.19,poolDarken:.24,
  poolMinUp:.966,poolFullUp:.997,filmMinUp:.50,filmFullUp:.91,
  shelterFeather:.24,shelterRoof:9,
  rippleDistance:18,rippleCell:2.05,rippleSpeed:.87,rippleNormal:.052
} as const;
const P=WET_PAVEMENT;
export const unit=(x:number)=>Number.isFinite(x)?Math.min(1,Math.max(0,x)):0;
export function smooth(a:number,b:number,x:number){const t=unit((x-a)/(b-a));return t*t*(3-2*t)}
export function exposedPaving(x:number,y:number,z:number){
  if(![x,y,z].every(Number.isFinite))return 0;
  const b=CORE_BOUNDS,edge=Math.min(x-b.x1,b.x2-x,z-b.z1,b.z2-z);
  return 1-smooth(-P.shelterFeather,0,edge)*(1-smooth(P.shelterRoof-.2,P.shelterRoof+.16,y));
}
export function basinDepth(macro:number,fine:number,cracks:number,patch:number){
  return unit(.84*unit(macro)+.13*unit(fine)+.08*unit(cracks)-.035*unit(patch));
}
export function wetPavingWeights(road:boolean,wetness:number,up:number,exposure:number,localPorosity:number,basin:number){
  const wet=unit(wetness),exposed=unit(exposure),slope=unit(up);
  const film=smooth(P.filmStart,P.filmFull,wet)*(.69+.31*unit(localPorosity))*smooth(P.filmMinUp,P.filmFullUp,slope)*exposed;
  const threshold=P.earlyThreshold+(road?P.roadFullThreshold-P.earlyThreshold:P.walkFullThreshold-P.earlyThreshold)*wet;
  const pool=smooth(P.poolStart,P.poolFull,wet)*smooth(threshold-P.feather,threshold+P.feather,unit(basin))*smooth(P.poolMinUp,P.poolFullUp,slope)*exposed;
  return {film,pool,darkening:1-film*(road?P.roadDarken:P.walkDarken)-pool*P.poolDarken};
}
export function wetPavingRoughness(dry:number,road:boolean,film:number,pool:number,rainfall:number){
  const d=Math.max(.34,unit(dry)),damp=road?.30:.40,f=unit(film),p=unit(pool);
  return (d+(Math.min(d,damp)-d)*f)*(1-p)+(.046+.046*unit(rainfall))*p;
}
export function rippleStrength(wetPool:number,rainfall:number,distance:number,radius:number,phase:number){
  if(![distance,radius,phase].every(Number.isFinite)||!unit(wetPool)||!unit(rainfall)||distance>=P.rippleDistance||phase>=1)return 0;
  const t=unit(phase),width=.035+.035*t,band=(radius-.37*t)/width;
  const ring=band*Math.exp(-2.4*band*band);
  return ring*(1-t)*(1-smooth(P.rippleDistance*.65,P.rippleDistance,distance))*unit(wetPool)*unit(rainfall)*P.rippleNormal;
}
