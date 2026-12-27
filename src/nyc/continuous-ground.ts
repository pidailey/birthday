import {CITY_SITE,estateToCity,MANSION_LOT,type GroundPoint} from "./site.ts";
import {GATE_APPROACH} from "./approach.ts";

type Surface={
  height(x:number,z:number):number|null;
  walkable(x:number,z:number):boolean;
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
  // The existing controller advances at no more than 5.5cm per sweep sample.
  // Permit an ordinary low curb, but never snap onto/off an illustrative
  // elevated bridge deck or other unknown, disconnected vertical surface.
  const h0=world.height(a.x,a.z),h1=world.height(b.x,b.z);
  if(h0===null||h1===null||!Number.isFinite(h0)||!Number.isFinite(h1)||Math.abs(h1-h0)>.24)return false;
  return world.walkable(b.x,b.z)&&world.vehicleSweep(a,b);
}

export async function resumeStreet(saved:unknown,load:(x:number,z:number)=>Promise<boolean>,world:Surface){
  if(!saved||typeof saved!=="object")return null;
  const p=saved as {version:number;city:boolean;x:number;z:number;yaw:number};
  if(p.version!==5||p.city!==true||![p.x,p.z,p.yaw].every(Number.isFinite)||onParcel(p.x,p.z))return null;
  const point=estateToCity(p.x,p.z);
  if(!await load(point.x,point.z)||!world.walkable(point.x,point.z))return null;
  const floor=streetFloor(world,p.x,p.z);
  if(floor===null)return null;
  return {x:p.x,z:p.z,yaw:Math.atan2(Math.sin(p.yaw),Math.cos(p.yaw)),floor,zone:"street" as const,wing:false,recovered:false};
}
