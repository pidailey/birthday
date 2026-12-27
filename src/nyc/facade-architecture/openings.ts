import type {ArchitecturalPlan} from "./plan.ts";
import type {DetailRecipe} from "../detail-sidecars.ts";

const clamp=(v:number,lo:number,hi:number)=>Math.min(hi,Math.max(lo,v));
export type BayUse="window"|"storefront"|"residential"|"lobby"|"entrance";
// Original illustrative proportions; measured building dimensions and qualified
// sidecar hints are retained. All values are metres inside the owning bay.
export function apertureProfile(arch:ArchitecturalPlan,use:BayUse,width:number,height:number,variation:number,shape?:DetailRecipe["window"]){
  const detail=arch.style;
  const glass=detail==="glass-tower"||detail==="modern-office";
  let jamb=.31+.07*variation,sill=.72,lintel=.48;
  if(use==="window"){
    if(glass){jamb=.11; sill=.18;lintel=.32}
    else if(detail==="brownstone"){jamb=width*.24;sill=.61;lintel=.37}
    else if(detail==="walkup"){jamb=width*.21;sill=.69;lintel=.40}
    else if(detail==="prewar-apartment"){jamb=width*.18;sill=.82;lintel=.46}
    else if(detail==="mixed-use"){jamb=width*.15;sill=.68;lintel=.44}
    else if(detail==="postwar-apartment"){jamb=width*.115;sill=.93;lintel=.56}
    else if(detail==="industrial"){jamb=width*.13;sill=.55;lintel=.43}
    else if(detail==="civic"){jamb=width*.22;sill=.62;lintel=.32}
    if(shape){
      // Respect the source-qualified bounds without pretending windows were
      // surveyed; mix those broad hints with a distinct typological profile.
      jamb=jamb*.45+width*(shape.left+1-shape.right)*.275;
      sill=sill*.45+height*shape.bottom*.55;
      lintel=lintel*.45+height*(1-shape.top)*.55;
    }
  }else if(use==="entrance"){
    jamb=Math.max(.23,(width-(glass?1.65:1.35))*.5);sill=.085;lintel=glass?.34:.46;
  }else if(use==="storefront"){
    jamb=.13+.05*variation;sill=.25+.18*variation;lintel=.70;
  }else if(use==="lobby"){
    jamb=glass?.11:.24;sill=.25;lintel=.37;
  }else{
    jamb=width*(detail==="brownstone"?.26:.22);sill=.80+.16*variation;lintel=.58;
  }
  jamb=clamp(jamb,.09,width*.33);
  sill=clamp(sill,.04,height*.48);
  lintel=clamp(lintel,.08,height-sill-.4);
  return {jamb,sill,lintel,width:width-2*jamb,height:height-sill-lintel};
}
