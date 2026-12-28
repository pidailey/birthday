import * as THREE from "three";
import type {Building} from "../model.ts";
import {architecturePlan,facadeRandom} from "./plan.ts";
import {apertureProfile} from "./openings.ts";
import {SIGN} from "./frontage.ts";
import {Batch,pane,face,white,type Edge} from "./batch.ts";

/** Camera/sidecar independent optical surfaces from the original lit shop.
 * Keep the exact source edge, clipped sign, aperture UVs and shared projected
 * room. Full relief can add genuine frames/ornament around these panes. */
export function canonicalStorefrontPaint(b:Building,e:Edge,edgeIndex:number,business:number,lit:Batch,glass:Batch,shutter?:Batch){
  const [h,base,year,id]=b,y0=base/10,arch=architecturePlan(b,edgeIndex);
  const columns=Math.max(1,Math.round(e.length/arch.module)),columnW=e.length/columns;
  const height=Math.min(h/10,year>=1980?3.7:3.8,(e.clip?.top??Infinity)-y0);
  if(height<1.5||columns<2)return false;
  const entrance=e.length>=3.1?Math.min(columns-1,Math.floor(columns*(.27+.46*facadeRandom(id,edgeIndex,117)))):-1;
  const before=lit.pos.length;
  for(let col=0;col<columns;col++){
    const seed=(edgeIndex*91+col*71)|0,style=facadeRandom(id,edgeIndex,seed);
    const door=col===entrance,opening=apertureProfile(arch,door?"entrance":"storefront",columnW,height,style);
    const frame=arch.frame,gap=.013,lintel=Math.max(.70,opening.lintel);
    const wi=opening.width-2*(frame+gap),hi=height-opening.sill-lintel-2*(frame+gap);
    const gx=col*columnW+opening.jamb+frame+gap,gy=y0+opening.sill+frame+gap;
    const tint=new THREE.Color(...arch.glassTint).multiplyScalar(.78+.22*facadeRandom(id,edgeIndex,seed+7));
    if(door){
      const transom=Math.min(.47,hi*.19),doorH=hi-transom-.055;
      pane(lit,e,gx,gy,wi,doorH,arch.inner+.037,"door",tint,business);
      pane(glass,e,gx,gy+doorH+.055,wi,transom,arch.inner+.038,"transom",tint.clone().multiplyScalar(.83),business);
    }else if(shutter&&facadeRandom(id,edgeIndex,906)>.89){
      face(shutter,e,gx,gy,wi,hi,arch.inner+.08,new THREE.Color(...arch.frameTint));
    }else{
      const span=Math.min(3,columns-Math.floor(col/3)*3);
      pane(lit,e,gx,gy,wi,hi,arch.inner+.037,"storefront",tint,business,span>1?col%3:0,span);
    }
  }
  const y=y0+height-.62,signWidth=Math.min(e.length-.36,3.6+(business%3)*.65),x=(e.length-signWidth)*.5;
  pane(lit,e,x,y+.02,signWidth,.53,arch.depth+.065,"transom",white,SIGN+business);
  return lit.pos.length>before;
}
