// Original metric architectural relief. Administrative use and year are hints,
// not surveyed facade materials, tenant names, or actual window locations.
import type {DetailRecipe} from "../detail-sidecars.ts";
import {appearance,type Building} from "../model.ts";

export type FacadeFamily="prewar-brick"|"prewar-stone"|"postwar-masonry"|"curtain-wall"|"unclassified";
export type FacadeStyle="brownstone"|"walkup"|"prewar-apartment"|"postwar-apartment"|"mixed-use"|"industrial"|"modern-office"|"glass-tower"|"civic"|"unclassified";
type Triplet=readonly [number,number,number];
const PROFILES=new Set(["residential","walkup","elevator","mixed","commercial","industrial","civic","utility"]);
const integer=(x:number)=>Number.isSafeInteger(x);
export function facadeRandom(id:number,edge:number,slot:number){
  let x=Math.imul(id|0,0x9e3779b1)^Math.imul(edge+1,0x85ebca6b)^Math.imul(slot+1,0xc2b2ae35);
  x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);
  return ((x^(x>>>16))>>>0)/4294967296;
}
// The sidecar loader already validates hashes and source classification.
// Defensive geometry-level rejection: do not let a malformed recipe generate
// nonfinite/out-of-height windows, or be counted as a qualified recipe edge.
export function qualifiedEdgeRecipe(b:Building,len:number,edgeIndex:number,r?:DetailRecipe):DetailRecipe|undefined{
  if(!r||r.qualified!==true||b[4]||!PROFILES.has(r.profile)||!Number.isFinite(len)||len<1.4||
     !integer(r.bands)||r.bands<1||r.bands>40||!Array.isArray(r.bays)||!integer(edgeIndex)||edgeIndex<0||
     !r.bays.every(n=>integer(n)&&n>=0&&n<=16)||r.bays.reduce((sum,n)=>sum+n,0)*r.bands>256)return;
  const lengths:number[]=[];
  for(const ring of b[5]){
    let n=ring.length;if(n>=8&&ring[0]===ring[n-2]&&ring[1]===ring[n-1])n-=2;
    if(n<6||n%2||!ring.every(Number.isFinite))return;
    for(let i=0;i<n;i+=2){const j=(i+2)%n;lengths.push(Math.hypot(ring[i]-ring[j],ring[i+1]-ring[j+1])/10)}
  }
  if(lengths.length!==r.bays.length||r.bays.some((n,i)=>n>0&&(lengths[i]<1.4||lengths[i]/n<.7)))return;
  const count=r.bays[edgeIndex];
  if(!count||len/count<.7||Math.abs(lengths[edgeIndex]-len)>.03)return;
  if(r.floorHint!==null&&(!integer(r.floorHint)||r.floorHint<1||b[0]/10/r.floorHint<2.1||b[0]/10/r.floorHint>6))return;
  const w=r.window;
  if(!w||![w.left,w.right,w.bottom,w.top].every(Number.isFinite)||w.left<.1||w.right>.9||w.bottom<.1||w.top>.9||
     w.right-w.left<.25-1e-8||w.top-w.bottom<.25-1e-8)return;
  return r;
}
export type ArchitecturalPlan={
  family:FacadeFamily;style:FacadeStyle;profile:DetailRecipe["profile"]|null;
  depth:number;inner:number;module:number;frame:number;trimProjection:number;
  wallTint:Triplet;trimTint:Triplet;glassTint:Triplet;frameTint:Triplet;
  ornament:"lintel"|"pilaster"|"spandrel"|"course";
  accessory:"escape"|"balcony"|"vent"|"none";
};
const clamp=(x:number,min:number,max:number)=>Math.min(max,Math.max(min,x));
export function architecturePlan(b:Building,edgeIndex:number,recipe?:DetailRecipe):ArchitecturalPlan{
  const [height,,year,id]=b,look=appearance(b).material;
  const roll=(i:number)=>facadeRandom(id,edgeIndex,i);
  const family:FacadeFamily=year<=0?"unclassified":look==="glass"?"curtain-wall":
    year<1940?(look==="brick"?"prewar-brick":"prewar-stone"):"postwar-masonry";
  const old=family==="prewar-brick"||family==="prewar-stone",glass=look==="glass";
  // Masonry colours are building-wide so a turn around a corner preserves
  // the finish. A separate per-edge stream controls trim and accessories.
  const light=clamp(.68+facadeRandom(id,0,1)*.32,.68,1),warm=facadeRandom(id,0,2);
  const profile=recipe?.profile??null;
  const brownstone=old&&profile==="residential"&&height<210&&warm>.36;
  // The same building-wide style survives a corner turn or mobile/desktop
  // transition. Unknown administrative records do not receive a claimed use.
  const style:FacadeStyle=profile==="civic"?"civic":profile==="industrial"||profile==="utility"?"industrial":
    glass?(height>450?"glass-tower":"modern-office"):profile==="mixed"||profile==="commercial"?"mixed-use":
    brownstone?"brownstone":old&&profile==="walkup"?"walkup":old?"prewar-apartment":
    family==="postwar-masonry"?"postwar-apartment":"unclassified";
  const wallTint:Triplet=glass?[.76+.15*warm,.82+.11*warm,.86+.10*warm]:
    brownstone?[light,light*.73,light*.56]:profile==="industrial"?[light*.9,light*.95,light]:
    [light*(.92+.13*warm),light*(.93+.08*warm),light*(.81+.18*warm)];
  const trimTint:Triplet=brownstone?[.59,.42,.33]:profile==="civic"?[.97,.95,.89]:[.68+.23*roll(3),.65+.22*roll(3),.61+.23*roll(3)];
  const glassTint:Triplet=[.61+.19*roll(4),.71+.19*roll(4),.81+.17*roll(4)];
  const frameTone=facadeRandom(id,0,12);
  const frameTint:Triplet=style==="brownstone"||style==="walkup"?[1,.86,.68]:
    style==="postwar-apartment"&&frameTone>.46?[1.75,1.71,1.63]:
    glass?[.76+.46*frameTone,.82+.46*frameTone,.92+.46*frameTone]:[1,.94,.86];
  const accessory:ArchitecturalPlan["accessory"]=!glass&&height>=95&&old&&roll(8)>.73?"escape":
    !glass&&height>=85&&family==="postwar-masonry"&&profile!==null&&["residential","walkup","elevator","mixed"].includes(profile)&&roll(8)>.55?"balcony":
    profile!==null&&["industrial","utility","commercial"].includes(profile)&&roll(8)>.35?"vent":"none";
  return {family,style,profile,depth:glass?.145+.035*facadeRandom(id,0,5):old?.24+.075*facadeRandom(id,0,5):.19+.055*facadeRandom(id,0,5),
    inner:.034,module:glass?1.85:old?2.12+.28*facadeRandom(id,0,6):2.45+.34*facadeRandom(id,0,6),
    frame:glass?.046+.018*roll(7):.054+.021*roll(7),trimProjection:old?.09+.05*roll(9):.052+.03*roll(9),
    wallTint,trimTint,glassTint,frameTint,ornament:glass?"spandrel":profile==="civic"?"pilaster":old?(family==="prewar-stone"?"pilaster":"lintel"):"course",accessory};
}
