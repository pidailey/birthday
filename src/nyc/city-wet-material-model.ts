import {FACADE_PANE,facadePaneOptics} from "./facade-pane-optics.ts";

// Original exterior material classes, not surveyed material or moisture.
// Wet roughness remains relative to the physical source map, not a replacement.
export type WetCladding="masonry"|"stone"|"concrete"|"roof"|"glass";
export const CLADDING={
  masonry:{uptake:.84,drain:.66,darken:.23,roughScale:.65},
  stone:{uptake:.67,drain:.62,darken:.15,roughScale:.59},
  concrete:{uptake:.92,drain:.68,darken:.21,roughScale:.64},
  roof:{uptake:1,drain:.28,darken:.24,roughScale:.55},
  glass:{uptake:.91,drain:.92,darken:0,roughScale:1}
} as const;
export const FILM={wetStart:.035,wetFull:.78,waterIor:1.333,waterAbsorption:.004,
  glassM:.018,waterM:.0012,nominalPaneHeightM:1.6,maxShift:.018} as const;
const sat=(x:number)=>Math.min(1,Math.max(0,Number.isFinite(x)?x:0));
const mix=(a:number,b:number,t:number)=>a+(b-a)*t;
const smooth=(a:number,b:number,x:number)=>{const t=sat((x-a)/(b-a));return t*t*(3-2*t)};
export function facadeWetCoverage(kind:WetCladding,wet:number,rain:number,p:readonly[number,number,number]){
  const [x,y,z]=p.map(v=>Number.isFinite(v)?v:0),g=CLADDING[kind],w=smooth(FILM.wetStart,FILM.wetFull,sat(wet)),r=sat(rain);
  const amount=1-(1-w)*(1-.28*r);
  const runoff=.5+.5*Math.sin(x*6.31+z*4.17+Math.sin(y*.31+x*.17)*.57);
  const patches=.5+.5*Math.sin(x*1.37-z*1.83+y*.24);
  const texture=.38+.42*runoff+.20*patches;
  return sat(amount*g.uptake*mix(1,texture,g.drain));
}
export function facadeWetResponse(kind:WetCladding,baseRoughness:number,coverage:number){
  const r=sat(baseRoughness),w=sat(coverage),p=CLADDING[kind];
  // Irregular discrete droplets mildly broaden smooth glass highlights;
  // porous material darkens while its own source-map microgeometry survives.
  return {colorGain:1-p.darken*w,roughness:kind==="glass"?Math.min(1,r+(1-r)*.11*w):r*mix(1,p.roughScale,w)};
}
type Pol=readonly[number,number];
function interfaceReflection(na:number,ca:number,nb:number,cb:number):Pol{
  const s=(na*ca-nb*cb)/(na*ca+nb*cb),p=(nb*ca-na*cb)/(nb*ca+na*cb);
  return [s*s,p*p];
}
const stack=(a:number,b:number)=>a+(1-a)*(1-a)*b/Math.max(1e-7,1-a*b);
function wetUncoated(c:number){
  const n=FILM.waterIor,g=FACADE_PANE.ior,q=1-c*c,cw=Math.sqrt(1-q/(n*n)),cg=Math.sqrt(1-q/(g*g));
  const a=interfaceReflection(1,c,n,cw),b=interfaceReflection(n,cw,g,cg),d=interfaceReflection(g,cg,1,c);
  return {reflectance:(stack(a[0],stack(b[0],d[0]))+stack(a[1],stack(b[1],d[1])))/2,cw,cg};
}
export const WET_NORMAL_F0=wetUncoated(1).reflectance;
export function wetFacadePane(viewCos:number,coating:number,coverage:number){
  const c=sat(Math.abs(viewCos)),coat=sat(coating),w=sat(coverage),dry=facadePaneOptics(c,coat);
  if(!w)return dry;
  const P=FACADE_PANE,film=wetUncoated(c);
  const r=film.reflectance+(1-film.reflectance)*coat*P.coatingReflection;
  const normal=WET_NORMAL_F0+(1-WET_NORMAL_F0)*coat*P.coatingReflection;
  const a=P.normalAbsorption+coat*P.coatedAbsorption;
  const wetTrans=(1-r)*(1-a/film.cg)*(1-FILM.waterAbsorption/film.cw);
  const reflectance=mix(dry.reflected,r,w),transmission=mix(dry.transmitted,wetTrans,w);
  const f0=mix(dry.normalReflectance,normal,w),root=Math.sqrt(f0),dryNormal=(1-dry.normalReflectance)*(1-a);
  return {reflected:reflectance,transmitted:transmission,relativeTransmission:transmission/dryNormal,
    normalReflectance:f0,effectiveIor:(1+root)/(1-root)};
}
// Parallel interfaces transmit an outgoing direction parallel to the incident
// direction, but displace its line. This factor is a bounded relative offset
// of the existing *illustrative projected room*, using a nominal pane scale.
// It does not perform scene-color refraction or expose an actual interior.
export function projectedPaneShift(viewCos:number,coverage:number){
  const c=sat(Math.abs(viewCos)),q=1-c*c,g=FACADE_PANE.ior,n=FILM.waterIor;
  const glass=FILM.glassM*(1-c/(g*Math.sqrt(1-q/(g*g))));
  const water=FILM.waterM*sat(coverage)*(1-c/(n*Math.sqrt(1-q/(n*n))));
  return Math.min(FILM.maxShift,(glass+water)/FILM.nominalPaneHeightM);
}
