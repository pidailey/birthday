const clamp=(n:number)=>Math.max(0,Math.min(1,Number.isFinite(n)?n:0));
// Keep the original dry distance cue. Rain reduces contrast only across
// appreciable outdoor distances, not on hands, phones or nearby walls.
export function estateFogRange(rain:number,exposure:number,morning=0){
  const mist=Math.max(clamp(rain),clamp(morning))*clamp(exposure);
  return {near:36-26*mist,far:135-70*mist};
}
export function outdoorFogZone(zone:string|null){
  return zone==="grounds"||zone==="campus"||zone==="terrace"||zone==="observatory"||zone==="court"||zone==="koi";
}
export function easeFogExposure(current:number,outside:boolean,dt:number){
  const target=Number(outside);
  const next=clamp(current)+(target-clamp(current))*(1-Math.exp(-Math.min(.25,Math.max(0,Number.isFinite(dt)?dt:0))*3.4));
  return Math.abs(next-target)<.003?target:next;
}

// A visible city canyon has much longer sight lines than the interior.
// This is a calibrated linear-fog approximation, not extinction physics.
// Preserve legible nearby walls and pavement even in the rain. High humidity
// and overcast reduce far-block contrast without painting gray over scenery.
export function cityFogRange(rain:number,haze:number){
  const wet=clamp(rain),mist=clamp(haze);
  return {near:72-22*wet-8*mist,far:2200-1110*wet-430*mist};
}
export function cityFogView(zone:string|null){
  return zone==="grounds"||zone==="foyer"||zone==="gallery"||/^L[2-5]$/.test(zone??"");
}
export function blendedFogRange(rain:number,exposure:number,haze:number,cityView:number){
  const enclosed=estateFogRange(rain,exposure,haze),urban=cityFogRange(rain,haze),t=clamp(cityView);
  return {near:enclosed.near+(urban.near-enclosed.near)*t,far:enclosed.far+(urban.far-enclosed.far)*t};
}
