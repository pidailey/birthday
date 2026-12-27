import {appearance,type Building} from "../model.ts";
import {facadeRandom} from "./plan.ts";

export type SkinKind="brick"|"stone"|"glass";
export const ATLAS_BAYS=4;
export const ATLAS_LOGICAL=256;
// Fixed logical windows shared by the albedo, relief, light and optical mask
// maps. Bay geometry is original, independent of any surveyed window count.
export function coarseOpenings(kind:SkinKind,variant:number){
  const grid=ATLAS_LOGICAL/ATLAS_BAYS,glass=kind==="glass";
  const out:{x:number;y:number;w:number;h:number;shade:number;seed:number}[]=[];
  for(let row=0;row<ATLAS_BAYS;row++)for(let col=0;col<ATLAS_BAYS;col++){
    const seed=facadeRandom(131+variant*17+(glass?81:kind==="stone"?41:0),row,col);
    const width=glass?(variant?.79:.86):kind==="stone"?(variant?.70:.60):(variant?.56:.63);
    const height=glass?(variant?.80:.84):kind==="stone"?(variant?.55:.68):(variant?.68:.59);
    // Keep columns vertically aligned. Different pane dressing, not randomly
    // wiggling geometry, gives neighbouring storeys plausible individuality.
    const w=grid*(width+facadeRandom(117+variant,col,2)*.035),h=grid*(height+facadeRandom(132+variant,row,3)*.035);
    const x=(col+.5)*grid-w/2,y=(row+.48)*grid-h/2;
    out.push({x,y,w,h,shade:facadeRandom(914,row,col+variant*7),seed});
  }
  return out;
}

export function coarseFacadeLayout(b:Building,length:number,edgeIndex:number){
  const [height,,year,id]=b,h=height/10,glass=appearance(b).material==="glass";
  const width=glass?1.9:year>0&&year<1940?2.23:2.56;
  const floorModule=glass?3.5:year>0&&year<1940?3.25:3.35;
  const columns=Math.max(1,Math.round(length/width));
  const floors=Math.max(1,Math.round(h/floorModule));
  return {columns,floors,repeatX:Math.max(.025,length)/columns*ATLAS_BAYS,repeatY:Math.max(.025,h)/floors*ATLAS_BAYS,
    phaseU:Math.floor(facadeRandom(id,edgeIndex,1200)*ATLAS_BAYS)/ATLAS_BAYS,phaseV:Math.floor(facadeRandom(id,0,1201)*ATLAS_BAYS)/ATLAS_BAYS};
}
