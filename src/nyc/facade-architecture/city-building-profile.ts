import type {Building,Poly} from "../model.ts";
import type {DetailRecipe,TileDetail} from "../detail-sidecars.ts";
import {chooseMassingKind,designGrammar,eraOf,CITY_WALL_SLOTS,type CityBuildingKind,type CityEra,
  type CityOpening,type CityProfileMetrics,type CityRoofEdge,type CityUse,type CityWall} from "./city-profile-grammar.ts";

export type CityBuildingProfile={
  /** The kind describes an original design grammar, not a claimed building use. */
  kind:CityBuildingKind;wall:CityWall;opening:CityOpening;roofEdge:CityRoofEdge;
  evidence:"administrative-use"|"geometry-only";use:CityUse|null;
  generated:true;year:number|null;era:CityEra;heightSource:"mapped"|"mapped-estimate";
  seed:number;metrics:CityProfileMetrics;heightM:number;baseM:number;topM:number;
  floorCount:number;floorSource:"administrative-hint"|"height-derived";floorPitchM:number;
  bayPitchM:number;recessM:number;frameM:number;glazingRatio:number;
  /** All projections are design targets, subject to ownership and per-edge clearance. */
  sillDepthM:number;trimProjectionM:number;glassTone:"clear"|"smoke"|"green-grey"|"silver-blue";
  wallSlot:typeof CITY_WALL_SLOTS[CityWall];groundCourseM:number;
};
export type {CityBuildingKind,CityEra,CityOpening,CityProfileMetrics,CityRoofEdge,CityUse,CityWall};

const allowed=new Set<CityUse>(["residential","walkup","elevator","mixed","commercial","industrial","civic","utility"]);
function mix(x:number){
  x=Math.imul(x^(x>>>16),0x7feb352d);x=Math.imul(x^(x>>>15),0x846ca68b);
  return (x^(x>>>16))>>>0;
}
function ringAreaDm2(r:readonly number[]){
  if(r.length<6||r.length%2)return 0;
  const ox=r[0],oz=r[1];let twice=0;
  for(let i=2;i+3<r.length;i+=2){
    twice+=(r[i]-ox)*(r[i+3]-oz)-(r[i+2]-ox)*(r[i+1]-oz);
  }
  return Math.abs(twice)*.5;
}
/** The main axis follows the longest exterior edge, not the world grid. This is a
 * measured-span heuristic, not a survey rectangle or a replacement footprint.
 * Net area subtracts every inner ring. Courtyard widths do not become wall widths.
 */
export function cityProfileMetrics(poly:Poly):CityProfileMetrics{
  const outer=poly[0]??[],ox=outer[0]??0,oz=outer[1]??0;
  let longest=0,axisAngle=Infinity,ux=1,uz=0,perimeterDm=0,exteriorEdges=0;
  for(let i=0;i+1<outer.length;i+=2){
    const j=(i+2)%outer.length,dx=outer[j]-outer[i],dz=outer[j+1]-outer[i+1],len2=dx*dx+dz*dz;
    if(!len2)continue;
    const len=Math.sqrt(len2);perimeterDm+=len;exteriorEdges++;
    if(len2>=longest){
      const sign=dx<0||(!dx&&dz<0)?-1:1,ax=(dx*sign)||0,az=(dz*sign)||0;
      const angle=Math.atan2(az,ax);
      if(len2>longest||angle<axisAngle){longest=len2;axisAngle=angle;ux=ax/len;uz=az/len}
    }
  }
  let loA=0,loB=0,hiA=0,hiB=0;
  for(let i=0;i+1<outer.length;i+=2){
    const dx=outer[i]-ox,dz=outer[i+1]-oz,a=dx*ux+dz*uz,b=dz*ux-dx*uz;
    loA=Math.min(loA,a);hiA=Math.max(hiA,a);loB=Math.min(loB,b);hiB=Math.max(hiB,b);
  }
  const a=(hiA-loA)/10,b=(hiB-loB)/10,outerAreaM2=ringAreaDm2(outer)/100;
  let holesM2=0,holePerimeterDm=0,holeEdges=0;
  for(let i=1;i<poly.length;i++){
    const hole=poly[i];holesM2+=ringAreaDm2(hole)/100;
    for(let k=0;k+1<hole.length;k+=2){
      const j=(k+2)%hole.length,len=Math.hypot(hole[j]-hole[k],hole[j+1]-hole[k+1]);
      if(len){holePerimeterDm+=len;holeEdges++}
    }
  }
  return {outerAreaM2,areaM2:Math.max(0,outerAreaM2-holesM2),perimeterM:perimeterDm/10,
    boundaryPerimeterM:(perimeterDm+holePerimeterDm)/10,exteriorEdges,boundaryEdges:exteriorEdges+holeEdges,
    shortSpanM:Math.min(a,b),longSpanM:Math.max(a,b),courtyards:Math.max(0,poly.length-1)};
}

/** One result for a building part, to be reused by facade and roof component
 * builders. A missing optional validated recipe must never suppress the part.
 * Call only for a decoded mapped tuple; the caller retains surface ownership.
 * This function neither admits landmark assets nor mutates the tuple or sidecar.
 */
export function cityBuildingProfile(b:Building,detail?:DetailRecipe):CityBuildingProfile{
  const [dm,baseDm,recordedYear,id,estimate,poly]=b;
  const heightM=dm/10,baseM=baseDm/10,year=Number.isSafeInteger(recordedYear)&&recordedYear>0?recordedYear:null;
  const metrics=cityProfileMetrics(poly);
  // There are 45,167 distinct BINs; the two parts of a split mapped BIN should
  // have the same palette seed. Never seed by a streaming index, time or camera.
  const seed=mix(id^0x3f2ca561),vary=(channel:number)=>mix(seed^Math.imul(channel,0x9e3779b1))/4294967296;
  const use=(!estimate&&detail?.qualified===true&&allowed.has(detail.profile as CityUse)?detail.profile:null) as CityUse|null;
  const kind=chooseMassingKind({heightM,year,use,metrics},vary),g=designGrammar(kind,year,vary);
  const hint=use!==null?detail?.floorHint:null;
  const validHint=typeof hint==="number"&&Number.isSafeInteger(hint)&&hint>0&&heightM/hint>=2.1&&heightM/hint<=6;
  const storeyTarget=g.storey*(.94+.13*vary(47));
  // Exact integer count and pitch must tile the ORIGINAL eave height. Tiny
  // service structures stay one short volume, not a fabricated full-height floor.
  const floorCount=validHint?hint:Math.max(1,Math.round(heightM/storeyTarget));
  const floorPitchM=heightM/floorCount,curtain=g.opening==="curtain",v=vary(59);
  const glazingRatio=heightM<2.1?.09+v*.07:Math.max(.10,Math.min(.86,g.glass+(.14*v-.07)));
  return {
    kind,wall:g.wall,opening:g.opening,roofEdge:g.roofEdge,generated:true,use,
    evidence:use===null?"geometry-only":"administrative-use",year,era:eraOf(year),heightSource:estimate?"mapped-estimate":"mapped",
    seed,metrics,heightM,baseM,topM:(dm+baseDm)/10,
    floorCount,floorSource:validHint?"administrative-hint":"height-derived",floorPitchM,
    bayPitchM:g.bay*(.90+.20*vary(49)),
    // Scales also guard against sending a metre-deep reveal through a thin remnant.
    recessM:Math.max(0,Math.min(g.reveal*(.90+.22*vary(50)),metrics.shortSpanM*.13)),
    frameM:g.frame*(.91+.19*vary(51)),glazingRatio,
    sillDepthM:(curtain?.046:.105)*(.88+.24*vary(53)),trimProjectionM:(curtain?.048:.126)*(.84+.36*vary(54)),
    glassTone:curtain?(v<.40?"silver-blue":v<.63?"green-grey":v<.83?"clear":"smoke"):(v<.72?"clear":v<.90?"smoke":"green-grey"),
    wallSlot:CITY_WALL_SLOTS[g.wall],
    groundCourseM:Math.min(heightM*.16,(kind==="civic"||kind==="office"?.85:curtain?.26:.49)*(.84+.30*vary(55))),
  };
}

/** Ordinary runtime entry point. Exact Building object identity is intentionally
 * required by the validated sidecar map. A cloned tuple or an equal BIN alone
 * does not admit a different part's administrative data.
 */
export function cityBuildingProfileFromTile(b:Building,detail?:Pick<TileDetail,"recipes">):CityBuildingProfile{
  return cityBuildingProfile(b,detail?.recipes.get(b));
}
