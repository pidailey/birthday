// Extinction in inverse metres. Near air is integrated; the existing analytic
// height profile handles distant weather. No white screen overlay or fog cards.
const sat=(n:number)=>Math.max(0,Math.min(1,Number.isFinite(n)?n:0));
export const AIR_VOLUME={steps:12,reach:96,eyeClear:.65,g:.46,scaleHeight:20,maxOutdoorAlpha:.25,maxIndoorAlpha:.048} as const;
export function airMedium(rain:number,haze:number,wet:number,interior:boolean){
  if(interior)return {sigma:.0019,maxAlpha:AIR_VOLUME.maxIndoorAlpha};
  return {sigma:.00054+.0044*sat(rain)+.0014*sat(haze)+.00068*sat(wet)*(1-sat(rain)),maxAlpha:AIR_VOLUME.maxOutdoorAlpha};
}
// Separate extinction from scattering. Larger, humid droplets favor forward
// scattering and a shallower ground layer; dry air retains a weak molecular
// (Rayleigh) lobe. All are bounded authored approximations, not weather data.
export function airOptics(rain:number,haze:number,wet:number,interior:boolean){
  const m=airMedium(rain,haze,wet,interior);
  const humidity=interior ? .28 : sat(.57*sat(rain)+.31*sat(haze)+.12*sat(wet));
  return {...m,g:.38+.23*humidity,molecularShare:.16*(1-humidity)+.025,
    albedo:.91+.075*humidity,scaleHeight:interior?AIR_VOLUME.scaleHeight:28-15*humidity};
}
export function airScatteringPhase(viewToSun:number,g:number,molecularShare:number){
  const c=Math.max(-1,Math.min(1,Number.isFinite(viewToSun)?viewToSun:0));
  g=Math.max(0,Math.min(.75,Number.isFinite(g)?g:AIR_VOLUME.g));
  const m=sat(molecularShare),aerosol=(1-g*g)/(1+g*g-2*g*c)**1.5;
  const molecular=.75*(1+c*c);
  return Math.min(2.8,aerosol*(1-m)+molecular*m);
}
// Henyey–Greenstein relative to isotropic radiance, bounded near the sun disk.
export function airPhase(viewToSun:number){
  return airScatteringPhase(viewToSun,AIR_VOLUME.g,0);
}
export function airOpacity(distance:number,sigma:number,maxAlpha:number,meanDensity=1){
  const length=Math.max(0,Math.min(AIR_VOLUME.reach,Number.isFinite(distance)?distance:0)-AIR_VOLUME.eyeClear);
  return Math.min(sat(maxAlpha),-Math.expm1(-length*Math.max(0,Number.isFinite(sigma)?sigma:0)*sat(meanDensity)));
}
export function airZone(zone:string|null){
  return zone==="grounds"?"exterior":zone==="foyer"||zone==="gallery"||/^L[2-5]$/.test(zone??"")?"glazed":"off";
}
