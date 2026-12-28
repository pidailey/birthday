// Pure policy shared by the positional ambience engine and auditorium.
export const audioVolume=(value:unknown,fallback=1)=>{
  const n=typeof value==="number"?value:Number(value);
  return value==null||value===""||!Number.isFinite(n)?fallback:Math.max(0,Math.min(1,n/100));
};
export const clamp01=(x:number)=>Number.isFinite(x)?Math.max(0,Math.min(1,x)):0;
export function equalPowerMix(a:number,b:number,t:number){
  const w=clamp01(t);
  return Math.sqrt((1-w)*a*a+w*b*b);
}
export function octaveMix(a:number,b:number,t:number){
  return a*Math.pow(b/a,clamp01(t));
}
export function doorwayAperture(open:number,distance:number,reach=5){
  const d=clamp01(1-distance/reach);
  return clamp01(open)*d*d*(3-2*d);
}
// Hardware layout is distinct from the 42 virtual auditorium speakers. A
// headphone request always selects stereo output instead of a fake 7.1 bus.
export function speakerOutputChannels(max:number,layout:string,format:string,headphones:boolean){
  if(headphones||layout==="stereo"||!Number.isFinite(max)||max<6)return 2;
  if(layout==="5.1")return 6;
  if(layout==="7.1")return max>=8?8:6;
  return format==="dd"?6:format==="atmos"?max>=8?8:6:2;
}
export function roomAcousticProfile(zone:string|null,outdoor:number,underground:boolean){
  if(zone==="elevator")return {wet:1.20,cutoff:3200};
  if(zone==="speaker-gallery")return {wet:1.03,cutoff:4600};
  if(zone==="auditorium")return {wet:.70,cutoff:5100};
  if(zone==="archive"||zone==="L1")return {wet:.65,cutoff:4200};
  if(zone==="gallery"||zone==="foyer")return {wet:1.08,cutoff:5700};
  if(underground)return {wet:.70,cutoff:3600};
  const air=clamp01(outdoor);
  return {wet:equalPowerMix(.90,.13,air),cutoff:octaveMix(5600,12000,air)};
}
// The room/environment controls supply a stable sample between updates.
// Cache only one exact input tuple per audio engine; route resets still
// reapply the returned targets, and every changed input is recomputed.
export function createAcousticProfileCache(){
  let last: {zone:string|null;outdoor:number;underground:boolean;profile:ReturnType<typeof roomAcousticProfile>}|undefined;
  return (zone:string|null,outdoor:number,underground:boolean)=>{
    if(last&&last.zone===zone&&Object.is(last.outdoor,outdoor)&&last.underground===underground)return last.profile;
    const profile=Object.freeze(roomAcousticProfile(zone,outdoor,underground));
    last={zone,outdoor,underground,profile};
    return profile;
  };
}
// Preserve the original numeric-string equality for signed zero and NaN,
// without creating a five-component string every animation frame.
export function sameListenerNumber(a:number,b:number){return a===b||Number.isNaN(a)&&Number.isNaN(b);}
// Short sample/level variation, measured against an unchanged nominal
// footfall gain. Each physical contact independently chooses its own detail.
export type FootstepMaterial="rug"|"wood"|"tile"|"gravel"|"grass"|"steel"|"asphalt"|"wet-asphalt"|"wet-tile";
const profiles:Readonly<Record<FootstepMaterial,{body:number;detail:number;ring:number;gain:number;duration:number}>>={
    rug:{body:145,detail:360,ring:54,gain:.65,duration:.11},
    wood:{body:245,detail:2350,ring:78,gain:1,duration:.10},
    tile:{body:820,detail:3250,ring:130,gain:.78,duration:.075},
    gravel:{body:290,detail:1400,ring:0,gain:.68,duration:.12},
    grass:{body:210,detail:1850,ring:0,gain:.46,duration:.15},
    steel:{body:430,detail:2800,ring:385,gain:.72,duration:.13},
    asphalt:{body:285,detail:1750,ring:0,gain:.64,duration:.09},
    "wet-asphalt":{body:320,detail:2640,ring:0,gain:.68,duration:.125},
    "wet-tile":{body:710,detail:2800,ring:100,gain:.74,duration:.10},
};
export function footstepProfile(material:string,random:number){
  const p=Object.hasOwn(profiles,material)?profiles[material as FootstepMaterial]:profiles.wood;
  const variation=2*(clamp01(random)-.5);
  return {...p,body:p.body*(1+.10*variation),detail:p.detail*(1+.14*variation),ring:p.ring*(1+.055*variation),gain:p.gain*(1+.075*variation),duration:p.duration*(1+.09*variation)};
}
// The mapped Manhattan parcel has a paved approach, not a garden lawn.
export function groundFootstep(_x:number,_z:number):FootstepMaterial {return "tile";}

// Never infer a different floor from weather alone: only outdoor asphalt
// and paved slabs receive a damp contact sound.
export function streetFootstep(material:FootstepMaterial,wetness:number):FootstepMaterial{
  return wetness>.38?(material==="asphalt"?"wet-asphalt":material==="tile"?"wet-tile":material):material;
}
