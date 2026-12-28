// Original design grammar. These are visual hypotheses, never measured materials,
// occupancy, window counts, or the exact facade of a real landmark.
export type CityBuildingKind="rowhouse"|"walkup"|"apartment"|"mixed-streetwall"|"loft"|"warehouse"|
  "civic"|"office"|"curtain-tower"|"utility"|"neutral";
export type CityWall="red-brick"|"brown-brick"|"sandstone"|"limestone"|"concrete"|"glass"|"metal";
export type CityOpening="sash"|"paired"|"industrial"|"ribbon"|"curtain"|"punched"|"louver";
export type CityRoofEdge="cornice"|"coping"|"metal-cap"|"parapet"|"frieze";
export type CityUse="residential"|"walkup"|"elevator"|"mixed"|"commercial"|"industrial"|"civic"|"utility";
export type CityEra="pre-1880"|"1880-1919"|"1920-1944"|"1945-1979"|"1980-2004"|"2005+"|"unknown";
export type CityProfileMetrics={areaM2:number;outerAreaM2:number;perimeterM:number;boundaryPerimeterM:number;exteriorEdges:number;boundaryEdges:number;shortSpanM:number;longSpanM:number;courtyards:number};
type Vary=(channel:number)=>number;
type KindInput={heightM:number;year:number|null;use:CityUse|null;metrics:CityProfileMetrics};

// Unlike an AABB, the oriented floor plate still reads like a rowhouse after a turn.
// Use fields are vetted administrative hints; unknown use is never filled in.
export function chooseMassingKind(input:KindInput,vary:Vary):CityBuildingKind{
  const {heightM:h,year:y,use,metrics:m}=input;
  const old=y!==null&&y<1945,modern=y!==null&&y>=1960;
  const narrow=m.shortSpanM<=15&&m.outerAreaM2<=600;
  const broad=m.shortSpanM>=17||m.outerAreaM2>=440;
  const rising=h>=58&&h/Math.max(5,m.shortSpanM)>1.4;
  const glass=rising&&(modern?(y>=1980&&h>=85||vary(12)<.57):y===null&&h>=95&&vary(12)<.30);
  if(use==="utility")return "utility";
  if(h<2.5||m.areaM2<8)return "neutral";
  if(use==="civic")return "civic";
  if(use==="industrial")return h<19||!old?"warehouse":"loft";
  if(glass)return "curtain-tower";
  if(use==="residential")return h<=25&&narrow?"rowhouse":"apartment";
  if(use==="walkup")return "walkup";
  if(use==="elevator")return "apartment";
  if(use==="mixed")return "mixed-streetwall";
  if(use==="commercial"){
    if(old&&broad&&h>=11&&h<40&&vary(13)<.59)return "loft";
    return h<12&&narrow?"mixed-streetwall":"office";
  }
  // Morphology-only fallbacks change the original design vocabulary, not provenance.
  if(h<4.8)return "neutral";
  if(h<11&&broad)return "warehouse";
  if(h>=70)return vary(24)<.65?"office":"apartment";
  if(narrow&&h<=20&&((old&&vary(25)<.78)||vary(26)<.28))return "rowhouse";
  if(old&&broad&&h>=14&&h<36&&vary(27)<.41)return "loft";
  if(h<26&&narrow)return vary(28)<.58?"walkup":"mixed-streetwall";
  if(broad&&h>=32&&vary(29)<.41)return "office";
  if(h>=18)return vary(30)<.72?"apartment":"mixed-streetwall";
  return vary(31)<.52?"mixed-streetwall":"neutral";
}

type Grammar={wall:CityWall;opening:CityOpening;roofEdge:CityRoofEdge;bay:number;storey:number;
  reveal:number;glass:number;frame:number};
const pack=(wall:CityWall,opening:CityOpening,roofEdge:CityRoofEdge,bay:number,storey:number,
  reveal:number,glass:number,frame:number):Grammar=>({wall,opening,roofEdge,bay,storey,reveal,glass,frame});

/** Metric starting scales; channels introduce stable *within-family* variation.
 * A modern unitized grid should not inherit a townhouse's deep sash or a cornice
 * from a historic civic building. No generic texture is a measured match.
 */
export function designGrammar(kind:CityBuildingKind,year:number|null,vary:Vary):Grammar{
  const old=year!==null&&year<1945,recent=year!==null&&year>=1980,p=vary(38);
  const brick:CityWall=p<.52?"red-brick":"brown-brick";
  switch(kind){
    case "rowhouse":return pack(old&&p<.36?"sandstone":brick,"sash",old?"cornice":"coping",2.08,3.12,.264,.32,.061);
    case "walkup":return pack(old&&p>.91?"limestone":brick,p<.61?"sash":"paired",
      old?"cornice":"coping",2.32,3.00,.246,.36,.060);
    case "apartment":return pack(old?(p>.72?"limestone":brick):(p<.48?brick:p<.87?"concrete":"limestone"),
      old?"paired":p<.64?"punched":"ribbon",old?"cornice":"parapet",2.72,3.08,.212,.43,.057);
    case "mixed-streetwall":return pack(old?(p>.84?"limestone":brick):(p<.57?brick:"concrete"),
      old?"sash":p<.54?"paired":"punched",old?"cornice":"coping",2.72,3.32,.233,.40,.065);
    case "loft":return pack(p>.83?"limestone":brick,"industrial",old?"cornice":"parapet",3.63,3.95,.292,.57,.053);
    case "warehouse":return pack(old||p<.55?brick:p<.82?"concrete":"metal",p<.8?"industrial":"punched",
      p<.72?"coping":"metal-cap",4.16,4.26,.226,.34,.066);
    case "civic":return pack(old?(p<.71?"limestone":p<.83?"sandstone":brick):
      (p<.52?"limestone":p<.81?"concrete":brick),old?"paired":"punched",old?"frieze":"coping",3.37,4.16,.322,.34,.076);
    case "office":return pack(old?(p<.7?"limestone":brick):
      (p<.33?"limestone":p<.72?"concrete":recent?"glass":"metal"),
      old?"paired":p>.69?"curtain":"ribbon",old?"frieze":"metal-cap",old?2.82:2.06,3.76,old?.268:.144,old?.42:.62,.057);
    case "curtain-tower":return pack("glass","curtain","metal-cap",1.46,3.68,.112,.78,.051);
    case "utility":return pack(old||p<.32?brick:p<.72?"concrete":"metal","louver",old?"coping":"metal-cap",
      2.61,4.02,.185,.17,.074);
    case "neutral":return pack(p<.42?brick:p<.88?"concrete":"metal","punched","coping",2.56,3.30,.177,.31,.060);
  }
}
export function eraOf(year:number|null):CityEra{
  if(year===null)return "unknown";
  return year<1880?"pre-1880":year<1920?"1880-1919":year<1945?"1920-1944":year<1980?"1945-1979":year<2005?"1980-2004":"2005+";
}
export const CITY_WALL_SLOTS={ "red-brick":"closeBrick","brown-brick":"closeBrick2",sandstone:"closeAshlar",
  limestone:"closeStone",concrete:"closeConcrete",glass:"closeGlass",metal:"closeMetal" } as const;
