import type {Object3D} from "three";
import type {Building,Tile} from "./model.ts";
import type {VehicleBox} from "./streetscape-vehicles/collision.ts";

// Exact HABS reconstruction admission. One known source pack member, one
// unique original building tuple. Independent of runtime sidecar selection.
export const MERCHANT_TILE="9,5";
export const MERCHANT_BIN=1008785;
export const MERCHANT_PART=108;
export const MERCHANT_MEMBER_SHA="031cbf638a8cede1ada93a6649a384c1462e48782000cd5530e70371e3ac8464";
export const MERCHANT_TUPLE='[191,131,1832,1008785,0,[[4780,4308,4871,4164,4936,4205,4845,4349]]]';
export const MERCHANT_ASSET="nyc-landmarks/merchant-habs-b872eb99dbb1f166.glb";
export const MERCHANT_BYTES=2481064;
export const MERCHANT_SHA="b872eb99dbb1f166d64df4d55c3782b2ecbbb6600090866d0498e160882ca244";
export const MERCHANT_TRIANGLES=33664;
export const MERCHANT_TEXTURE_BUDGET=3*512*512*4*4/3; // 3 RGBA8 512² maps with full mip chains
const W=Math.hypot(6.5,4.1), ux=6.5/W,uz=4.1/W;
export const MERCHANT_POSE={x:478,y:13.1,z:430.8,yaw:-Math.atan2(uz,ux),worldX:5086,worldZ:2990.8} as const;
const verified=new WeakSet<Tile>();
export function merchantPart(tile:Tile,b:Building){
  return tile.id===MERCHANT_TILE&&tile.b[MERCHANT_PART]===b&&b[3]===MERCHANT_BIN&&JSON.stringify(b)===MERCHANT_TUPLE&&
    tile.b.filter(v=>v[3]===MERCHANT_BIN).length===1;
}
export function hasMerchantPart(tile:Tile){const b=tile.b[MERCHANT_PART];return !!b&&merchantPart(tile,b)}
export async function merchantDigest(bytes:ArrayBuffer){
  if(!globalThis.crypto?.subtle)throw Error("Landmark content verification unavailable.");
  return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),x=>x.toString(16).padStart(2,"0")).join("");
}
export async function prepareMerchantIdentity(tile:Tile,member:ArrayBuffer){
  if(!hasMerchantPart(tile))return false;
  try{if(await merchantDigest(member)!==MERCHANT_MEMBER_SHA)return false;verified.add(tile);return true}
  catch{return false}
}
export function merchantVerified(tile:Tile){return verified.has(tile)&&hasMerchantPart(tile)}
export function tagMerchantFallback(object:Object3D){object.userData.merchantFallback=true}
export function merchantFallbackVisible(root:Object3D,visible:boolean){
  let found=0;root.traverse(o=>{if(o.userData.merchantFallback===true){o.visible=visible;found++}});return found
}
export function merchantPoint(x:number,d:number){
  return {x:MERCHANT_POSE.worldX+ux*x-uz*d,z:MERCHANT_POSE.worldZ+uz*x+ux*d}
}
// Exact, conservative visual-only site obstruction. Original mapped building
// collision remains in place. These are NOT drivable/walkable stair surfaces.
function rect(x0:number,x1:number,d0:number,d1:number):VehicleBox{
  return {...merchantPoint((x0+x1)/2,(d0+d1)/2),dx:-uz,dz:ux,halfWidth:(x1-x0)/2,halfLength:(d1-d0)/2}
}
export const MERCHANT_OBSTRUCTIONS:readonly VehicleBox[]=Object.freeze([
  Object.freeze(rect(5.035,7.325,0,2.455)),
  Object.freeze(rect(.36,4.71,1.40,1.54)),
]);
