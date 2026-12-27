import {CITY_SITE,MANSION_LOT,cityToEstate,withinProperty,type GroundPoint} from "./site.ts";
import {surfaceAt,tileID,tileOrigin,tileHeight,type Tile} from "./model.ts";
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
// Preserve the exact original model/site as pinned offline evidence. Only
// the current live world uses this local seam surface; all other positions
// and all decoded surveyed tiles retain the original behavior.
export function seamSurfaceAt(tiles:ReadonlyMap<string,Tile>,x:number,z:number):number|null{
  if(withinProperty(x,z))return surfaceAt(tiles,x,z);
  const tile=tiles.get(tileID(x,z));
  if(tile){const o=tileOrigin(tile.id),height=gateApproachHeight(cityToEstate(x,z),tileHeight(tile,x-o.x,z-o.z));if(height!==null)return height}
  return surfaceAt(tiles,x,z);
}
