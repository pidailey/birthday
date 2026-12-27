import type {Center} from "../model.ts";
import {distanceToSegment} from "../model.ts";
import {facadeRandom} from "./plan.ts";

export type Frontage={ax:number;az:number;tx:number;tz:number;nx:number;nz:number;length:number};

// A storefront needs a nearby parallel named street on the exposed side.
// Widths in the source are decimetres. A corner can face either street.
export function frontageStreet(edge:Frontage,centers:readonly Center[]|undefined){
  const x=edge.ax+edge.tx*edge.length*.5,z=edge.az+edge.tz*edge.length*.5;
  let nearest="",distance=Infinity;
  for(const [name,kind,width,r] of centers??[]){
    if(!name||kind!==1||width<35||width>450)continue;
    for(let i=2;i<r.length;i+=2){
      const ax=r[i-2]/10,az=r[i-1]/10,bx=r[i]/10,bz=r[i+1]/10;
      const alignment=(bx-ax)*edge.tx+(bz-az)*edge.tz;
      if(Math.abs(alignment)<.82*Math.hypot(bx-ax,bz-az))continue;
      const p=distanceToSegment(x,z,ax,az,bx,bz);
      if(p.distance>=distance||p.distance>width/20+13||p.distance<width/20+.6)continue;
      if((p.x-x)*edge.nx+(p.z-z)*edge.nz<p.distance*.77)continue;
      nearest=name;distance=p.distance;
    }
  }
  return nearest;
}

// Each entry owns one pair of painted room layers and one typographic fascia.
// No actual tenant, logo, address or business classification is inferred.
export const SHOPS=[
  ["MALLOW","BAKERY","#65352e","#fdeac3"],
  ["SLATE & FIG","CAFE","#164641","#f2dfb3"],
  ["ORCHARD  NINE","MARKET","#385636","#faf2d6"],
  ["ELMERE","PHARMACY","#e8ece2","#1a4945"],
  ["NORTH  WEFT","APPAREL","#22252d","#efe6dc"],
  ["PAPER  LANE","BOOKS","#263947","#efceb3"],
  ["FINCH  TABLE","KITCHEN","#733a2b","#f2d9b6"],
  ["SUNSTAMP","DELI","#deb362","#302925"]
] as const;
export const LOBBY=8,HOME=9,SIGN=12;
export function shopIndex(id:number){return Math.floor(facadeRandom(id,0,801)*SHOPS.length)}

// Set the ladder against the pier between bays. Reserve the column above
// the entrance and keep railings within the owning section of the frontage.
export function accessoryBay(columns:number,cell:number,entrance:number){
  if(columns<2||cell<1.4)return null;
  let best=-1,dist=Infinity;
  for(let i=0;i<columns;i++){
    const d=Math.abs(i+.5-columns*.5);
    if(i!==entrance&&d<dist){dist=d;best=i}
  }
  if(best<0)return null;
  const span=Math.min(2.55,cell-.12),left=cell*(best+.5)-span*.5;
  return {left,span,ladder:cell*(best+1)-.31};
}
