// Extinction in inverse metres. Near air is integrated; the existing analytic
// height profile handles distant weather. No white screen overlay or fog cards.
const sat=(n:number)=>Math.max(0,Math.min(1,Number.isFinite(n)?n:0));
export const AIR_VOLUME={steps:12,reach:96,eyeClear:.65,g:.46,scaleHeight:20,maxOutdoorAlpha:.25,maxIndoorAlpha:.048} as const;
export function airMedium(rain:number,haze:number,wet:number,interior:boolean){
  if(interior)return {sigma:.0019,maxAlpha:AIR_VOLUME.maxIndoorAlpha};
  return {sigma:.00054+.0044*sat(rain)+.0014*sat(haze)+.00068*sat(wet)*(1-sat(rain)),maxAlpha:AIR_VOLUME.maxOutdoorAlpha};
}
// Henyey–Greenstein relative to isotropic radiance, bounded near the sun disk.
export function airPhase(viewToSun:number){
  const g=AIR_VOLUME.g,c=Math.max(-1,Math.min(1,Number.isFinite(viewToSun)?viewToSun:0));
  return Math.min(2.8,(1-g*g)/(1+g*g-2*g*c)**1.5);
}
export function airOpacity(distance:number,sigma:number,maxAlpha:number,meanDensity=1){
  const length=Math.max(0,Math.min(AIR_VOLUME.reach,Number.isFinite(distance)?distance:0)-AIR_VOLUME.eyeClear);
  return Math.min(sat(maxAlpha),-Math.expm1(-length*Math.max(0,Number.isFinite(sigma)?sigma:0)*sat(meanDensity)));
}
export function airZone(zone:string|null){
  return zone==="grounds"?"exterior":zone==="foyer"||zone==="gallery"||/^L[2-5]$/.test(zone??"")?"glazed":"off";
}
