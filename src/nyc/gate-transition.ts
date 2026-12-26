import {CITY_SITE,MANSION_ENTRY,MANSION_LOT,estateGateExit,cityToEstate,withinProperty,type GroundPoint} from "./site.ts";
import {surfaceAt,tileID,tileOrigin,tileHeight,type Tile} from "./model.ts";
export type GatePose=GroundPoint&{yaw:number;pitch:number};
export const GATE_LEAVE_Z=27.65,GATE_CROSS_Z=28.2,GATE_OUT_Z=28.45,GATE_IN_Z=27.15;
export const GATE_HALF_WIDTH=1.75;
export const GATE_APPROACH={x1:15.7,x2:20.3,z1:27.8,z2:33.3,levelEnd:34.5} as const;
const smooth=(t:number)=>{const a=Math.max(0,Math.min(1,t));return a*a*(3-2*a)};
// Derived slope on the fictional approach only. Match the rendered sidewalk
// lip at the far end, then blend the camera back to the city's ordinary grid.
export function gateApproachHeight(local:GroundPoint,grid:number):number|null{
  const a=GATE_APPROACH;
  if(local.x<a.x1-1e-8||local.x>a.x2+1e-8||local.z<a.z1-1e-8||local.z>a.levelEnd)return null;
  if(local.z<=a.z2){const weight=smooth((local.z-MANSION_LOT.z2)/(a.z2-MANSION_LOT.z2));return CITY_SITE.y+(grid+.22-CITY_SITE.y)*weight}
  return grid+.22*(1-smooth((local.z-a.z2)/(a.levelEnd-a.z2)));
}
const angle=(a:number)=>Math.atan2(Math.sin(a),Math.cos(a));
export function estateYawToCity(yaw:number){return angle(yaw+CITY_SITE.theta)}
export function cityYawToEstate(yaw:number){return angle(yaw-CITY_SITE.theta)}
// The two scenes meet across a sub-metre gate seam. Preserve lateral position
// and heading rather than teleporting to a fixed street/camera preset.
export function gatePose(side:"city"|"estate",pose:GatePose):GatePose{
  const finite=(n:number,fallback:number)=>Number.isFinite(n)?n:fallback;
  return {x:Math.max(MANSION_ENTRY.x-GATE_HALF_WIDTH+.15,Math.min(MANSION_ENTRY.x+GATE_HALF_WIDTH-.15,finite(pose.x,MANSION_ENTRY.x))),
    z:side==="city"?GATE_OUT_Z:GATE_IN_Z,yaw:angle(finite(pose.yaw,side==="city"?Math.PI:0)),
    pitch:Math.max(-1.35,Math.min(1.35,finite(pose.pitch,0)))};
}
export function defaultGatePose(side:"city"|"estate"){return gatePose(side,{x:MANSION_ENTRY.x,z:0,yaw:side==="city"?Math.PI:0,pitch:0})}
export function validStoredGatePose(value:unknown,side:"city"|"estate"):GatePose|null{
  if(!value||typeof value!=="object")return null;
  const p=value as GatePose;
  if(![p.x,p.z,p.yaw,p.pitch].every(v=>typeof v==="number"&&Number.isFinite(v))||p.z!==(side==="city"?GATE_OUT_Z:GATE_IN_Z)||
     Math.abs(p.x-MANSION_ENTRY.x)>GATE_HALF_WIDTH-.14||Math.abs(p.yaw)>Math.PI+1e-8||Math.abs(p.pitch)>1.35)return null;
  return gatePose(side,p);
}
// Never navigate because a save, startup view or photo camera merely lies
// at the gate: require actual outward movement at normal player height.
export function estateGateCrossed(before:{x:number;y:number;z:number},after:{x:number;y:number;z:number}){
  return estateGateExit(after.x,after.y,after.z)&&after.z-before.z>.0001&&Math.abs(before.y-MANSION_ENTRY.y)<.65&&
    after.z-before.z<1&&Math.hypot(after.x-before.x,after.z-before.z)<1.5;
}
// Never seed a crossing from a different/non-player camera. Keep one reusable
// location sample, but mark it invalid until the next actual gameplay frame.
export class EstateGateTracker{
  private valid=false;
  private previous={x:0,y:0,z:0};
  update(after:{x:number;y:number;z:number},allow:boolean){
    if(!allow){this.valid=false;return false}
    const crossed=this.valid&&estateGateCrossed(this.previous,after);
    Object.assign(this.previous,after);this.valid=true;
    return crossed;
  }
}
// Preserve the exact original model/site as pinned offline evidence. Only
// the current live world uses this local seam surface; all other positions
// and all decoded surveyed tiles retain the original behavior.
export function seamSurfaceAt(tiles:ReadonlyMap<string,Tile>,x:number,z:number):number|null{
  if(withinProperty(x,z))return surfaceAt(tiles,x,z);
  const tile=tiles.get(tileID(x,z));
  if(tile){const o=tileOrigin(tile.id),height=gateApproachHeight(cityToEstate(x,z),tileHeight(tile,x-o.x,z-o.z));if(height!==null)return height}
  return surfaceAt(tiles,x,z);
}
