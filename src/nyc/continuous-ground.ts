import {CITY_SITE,estateToCity,MANSION_LOT,type GroundPoint} from "./site.ts";
import {GATE_APPROACH} from "./approach.ts";

type Surface={
  height(x:number,z:number):number|null;
  walkable(x:number,z:number,ground?:number):boolean;
  vehicleSweep(a:GroundPoint,b:GroundPoint):boolean;
};

export function onParcel(x:number,z:number){
  return x>=MANSION_LOT.x1&&x<=MANSION_LOT.x2&&z>=MANSION_LOT.z1&&z<=MANSION_LOT.z2;
}
export function streetFloor(world:Surface,x:number,z:number){
  const p=estateToCity(x,z),y=world.height(p.x,p.z);
  return y===null||!Number.isFinite(y)?null:y-CITY_SITE.y;
}
// Called for each bounded sweep sample. Only the graded frontage crosses
// the lot boundary. Do not constrain the rest of the island to the lot.
export function streetStep(world:Surface,x:number,z:number,from:GroundPoint,margin:number){
  const leaving=onParcel(from.x,from.z),entering=onParcel(x,z);
  if(leaving!==entering){
    const inside=leaving?from:{x,z},outside=leaving?{x,z}:from;
    if(outside.z<=MANSION_LOT.z2||inside.z<GATE_APPROACH.z1-margin||
      Math.min(x,from.x)<GATE_APPROACH.x1+margin||Math.max(x,from.x)>GATE_APPROACH.x2-margin)return false;
  }
  const a=estateToCity(from.x,from.z),b=estateToCity(x,z);
  // Reject disconnected bridge decks while allowing a normal curb.
  const h0=world.height(a.x,a.z),h1=world.height(b.x,b.z);
  if(h0===null||h1===null||!Number.isFinite(h0)||!Number.isFinite(h1)||Math.abs(h1-h0)>.24)return false;
  return world.walkable(b.x,b.z,h1)&&world.vehicleSweep(a,b);
}

export function streetSave(saved:unknown){
  if(!saved||typeof saved!=="object")return null;
  const p=saved as {version:number;city:boolean;x:number;z:number;yaw:number};
  if(p.version!==5||p.city!==true||![p.x,p.z,p.yaw].every(Number.isFinite)||onParcel(p.x,p.z))return null;
  return p;
}

// A delayed street tile can temporarily put the player in the foyer.
// An idle autosave or pagehide must not replace the retryable street pose.
// Continue saving door/light changes. Once the player moves, normal saving
// resumes permanently, even if they subsequently return to the same spot.
export function streetRecoveryGuard(saved:unknown,spawn:GroundPoint,onStreet:boolean){
  let hold=!onStreet&&!!streetSave(saved);
  const {x,z}=spawn;
  return (current:GroundPoint)=>{
    if(hold&&Math.hypot(current.x-x,current.z-z)>.1)hold=false;
    return hold;
  };
}

export async function resumeStreet(saved:unknown,load:(x:number,z:number)=>Promise<boolean>,world:Surface){
  const p=streetSave(saved);
  if(!p)return null;
  const point=estateToCity(p.x,p.z);
  if(!await load(point.x,point.z)||!world.walkable(point.x,point.z))return null;
  const floor=streetFloor(world,p.x,p.z);
  if(floor===null)return null;
  return {x:p.x,z:p.z,yaw:Math.atan2(Math.sin(p.yaw),Math.cos(p.yaw)),floor,zone:"street" as const,wing:false,recovered:false};
}
