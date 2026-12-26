import {defaultGatePose,gatePose,validStoredGatePose,type GatePose} from "./gate-transition.ts";
// Same-tab navigation continuity, not authorization or an access-control
// mechanism. The existing mansion PIN remains the actual game entry check.
export const CITY_GATE_KEY="birthday-nyc-gate-entry-v1";
const CITY_POSE_KEY="birthday-nyc-gate-pose-v1",ESTATE_POSE_KEY="birthday-estate-gate-pose-v1";
type GateStorage=Pick<Storage,"getItem">;
type WritableGateStorage=Pick<Storage,"getItem"|"setItem"|"removeItem">;
export function allowCityRoute(search:string,storage:GateStorage|null){
  if(new URLSearchParams(search).get("from")!=="estate")return false;
  // Browsers that prohibit session storage must still allow the in-game
  // navigation. A bare direct city URL always returns to the landing page.
  if(!storage)return true;
  try{return storage.getItem(CITY_GATE_KEY)==="entered"}catch{return true}
}
export function markCityGate(pose=defaultGatePose("city"),storage?:WritableGateStorage){
  try{const st=storage??sessionStorage;st.removeItem(ESTATE_POSE_KEY);st.setItem(CITY_GATE_KEY,"entered");
    st.setItem(CITY_POSE_KEY,JSON.stringify(gatePose("city",pose)))}catch{/* storage-disabled browser */}
}
export function clearCityGate(storage?:WritableGateStorage){try{const st=storage??sessionStorage;st.removeItem(CITY_GATE_KEY);st.removeItem(CITY_POSE_KEY)}catch{/* storage-disabled browser */}}
function consumePose(key:string,side:"city"|"estate",storage?:WritableGateStorage){
  try{
    const st=storage??sessionStorage,raw=st.getItem(key);st.removeItem(key);
    return raw?validStoredGatePose(JSON.parse(raw),side):null;
  }catch{return null}
}
// Only a same-tab route marker allows consumption of the outward pose. A
// refresh may retain the existing gate marker but cannot replay stale pose.
export function takeCityGatePose(storage?:WritableGateStorage){
  try{const st=storage??sessionStorage;if(st.getItem(CITY_GATE_KEY)!=="entered")return null;return consumePose(CITY_POSE_KEY,"city",st)}catch{return null}
}
export function markEstateGateReturn(pose:GatePose,storage?:WritableGateStorage){
  try{const st=storage??sessionStorage;st.setItem(ESTATE_POSE_KEY,JSON.stringify(gatePose("estate",pose)))}catch{/* storage-disabled browser */}finally{clearCityGate(storage)}
}
export function takeEstateGatePose(storage?:WritableGateStorage){return consumePose(ESTATE_POSE_KEY,"estate",storage)}
export function canOpenCityRoute(search:string){try{return allowCityRoute(search,sessionStorage)}catch{return allowCityRoute(search,null)}}

// Vite's production base can be relative ("./"). Resolve against the current
// document rather than the origin, so project Pages keeps its path prefix.
export function gameRouteURL(currentHref:string,base:string,route:"city"|"return"|"landing"){
  const root=new URL(base,currentHref);
  const target=new URL(route==="city"?"nyc.html":"./",root);
  if(route==="city")target.searchParams.set("from","estate");
  else if(route==="return")target.searchParams.set("from","nyc");
  return target;
}
