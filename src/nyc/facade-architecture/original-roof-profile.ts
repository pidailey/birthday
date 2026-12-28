import {ShapeUtils,Vector2} from "three";
import type {Building} from "../model.ts";
import type {CityBuildingProfile} from "./city-building-profile.ts";

/** Original architecture on the exact mapped envelope, not a surveyed roof.
 * A caller must own the complete original render family and replace its flat
 * cap, stop wall/near/cornice geometry at wallTop, and retain original collision.
 * If not, keep original geometry. Never layer this onto an admitted actual roof.
 */
export type RoofOwner="unmatched"|"survey"|"historical"|"actual-model"|"protected";
export type RoofPoint=readonly [number,number,number];
export type RoofTriangle={surface:"roof"|"wall"|"coping";edge?:"outer"|"inner"|"core"|"shed";p:readonly [RoofPoint,RoofPoint,RoofPoint]};
export type RoofPlan={
  kind:"parapet"|"hip"|"sawtooth"|"setback";
  generated:true;source:"original-design-on-mapped-envelope";
  wallTop:number;topM:number;
  near:readonly RoofTriangle[];
  // Null means unchanged full-height, full-footprint flat HLOD (parapet only).
  far:readonly RoofTriangle[]|null;
  vertices:number;footprintAreaM2:number;
};
type P=readonly [number,number];type Ring=P[];
const EPS=1e-7;
// Known owner identities already measured, source-derived, or clipped. The
// explicit owner argument also protects future assets without updating this list.
const owned=new Set([1011753,1011855,1011862,1016278,1082668,1015862,1008997,1008785,1046980,
  1080230,1078247,1078248,1011844,1075653,1075654,1080231,1011846,1011841,1088425,1011842,1011845]);
const cross=(a:P,b:P,c:P)=>(b[0]-a[0])*(c[1]-a[1])-(b[1]-a[1])*(c[0]-a[0]);
const add=(a:P,b:P):P=>[a[0]+b[0],a[1]+b[1]];
const sub=(a:P,b:P):P=>[a[0]-b[0],a[1]-b[1]];
const mul=(a:P,s:number):P=>[a[0]*s,a[1]*s];
const dot=(a:P,b:P)=>a[0]*b[0]+a[1]*b[1];
const dist=(a:P,b:P)=>Math.hypot(a[0]-b[0],a[1]-b[1]);
const lerp=(a:P,b:P,t:number)=>add(a,mul(sub(b,a),t));
const next=(i:number,n:number)=>(i+1)%n;
function area(r:Ring){let s=0;for(let i=1;i<r.length-1;i++)s+=cross(r[0],r[i],r[i+1]);return s/2}
function on(a:P,b:P,p:P){return Math.abs(cross(a,b,p))<=EPS&&dot(sub(p,a),sub(p,b))<=EPS}
function touch(a:P,b:P,c:P,d:P){
  if(on(a,b,c)||on(a,b,d)||on(c,d,a)||on(c,d,b))return true;
  return cross(a,b,c)*cross(a,b,d)<0&&cross(c,d,a)*cross(c,d,b)<0;
}
function inRing(r:Ring,p:P){let inside=false;for(let i=0,j=r.length-1;i<r.length;j=i++){
  const a=r[i],b=r[j];if(on(a,b,p))return false;
  if((a[1]>p[1])!==(b[1]>p[1])&&p[0]<(b[0]-a[0])*(p[1]-a[1])/(b[1]-a[1])+a[0])inside=!inside;
}return inside}
function simple(r:Ring){
  for(let i=0;i<r.length;i++){
    if(dist(r[i],r[next(i,r.length)])<.025)return false;
    for(let j=i+1;j<r.length;j++)if(j!==i+1&&!(i===0&&j===r.length-1)&&touch(r[i],r[next(i,r.length)],r[j],r[next(j,r.length)]))return false;
  }return Math.abs(area(r))>.02;
}
function disjoint(a:Ring,b:Ring){for(let i=0;i<a.length;i++)for(let j=0;j<b.length;j++)if(touch(a[i],a[next(i,a.length)],b[j],b[next(j,b.length)]))return false;return true}
function ringsOf(b:Building){
  const rs:Ring[]=[];let nv=0;
  for(const raw of b[5]){
    if(raw.length<6||raw.length%2||!raw.every(Number.isFinite))return null;
    let r:Ring=[];for(let i=0;i<raw.length;i+=2)r.push([raw[i]/10,raw[i+1]/10]);
    if(dist(r[0],r[r.length-1])<EPS)r.pop();
    if(r.length<3||(nv+=r.length)>64||!simple(r))return null;
    if((area(r)>0)!==(rs.length===0))r=r.reverse();rs.push(r);
  }
  if(!rs.length)return null;
  for(let i=1;i<rs.length;i++){
    if(!inRing(rs[0],rs[i][0])||!disjoint(rs[0],rs[i]))return null;
    for(let j=1;j<i;j++)if(!disjoint(rs[i],rs[j])||inRing(rs[j],rs[i][0])||inRing(rs[i],rs[j][0]))return null;
  }return rs;
}
function unit(a:P):P{const l=Math.hypot(...a);return mul(a,1/l)}
function inset(rs:Ring[],d:number):Ring[]|null{
  const dst:Ring[]=[];
  for(const r of rs){
    const s:Ring=[];
    for(let i=0;i<r.length;i++){
      const a=unit(sub(r[i],r[(i+r.length-1)%r.length])),b=unit(sub(r[next(i,r.length)],r[i]));
      const denom=1+dot(a,b);if(denom<.24)return null;
      const q=add(r[i],mul([-a[1]-b[1],a[0]+b[0]],d/denom));
      if(dist(q,r[i])>3*d)return null;
      s.push(q);
    }
    if(!simple(s)||Math.sign(area(s))!==Math.sign(area(r)))return null;
    // Signed adjacent strips must be outward, non-inverting and simple.
    for(let i=0;i<r.length;i++){
      const j=next(i,r.length);
      if(cross(r[i],r[j],s[j])<=EPS||cross(r[i],s[j],s[i])<=EPS)return null;
    }
    dst.push(s);
  }
  // Nested disjoint inner/outer rings and radial connectors certify that strips
  // do not overlap, even in a concave mapped footprint or around a courtyard.
  for(let k=0;k<rs.length;k++){
    for(let j=0;j<rs.length;j++)if(!disjoint(dst[k],rs[j]))return null;
    for(let i=0;i<dst[k].length;i++){
      const p=dst[k][i];
      if(!inRing(rs[0],p)||rs.slice(1).some(r=>inRing(r,p)))return null;
      for(let l=0;l<rs.length;l++)for(let j=0;j<rs[l].length;j++){
        const n=next(j,rs[l].length);
        if(!(l===k&&(i===j||i===n))&&touch(rs[k][i],p,rs[l][j],rs[l][n]))return null;
        if(!(l===k&&(i===j||i===n))&&touch(rs[k][i],p,dst[l][j],dst[l][n]))return null;
        if((l!==k||j!==i)&&touch(rs[k][i],p,rs[l][j],dst[l][j]))return null;
      }
    }
    if(k>0&&!inRing(dst[0],dst[k][0]))return null;
    for(let j=0;j<k;j++)if(!disjoint(dst[k],dst[j])||(j>0&&(inRing(dst[j],dst[k][0])||inRing(dst[k],dst[j][0]))))return null;
  }
  if(dst.reduce((sum,r)=>sum+area(r),0)<=.1)return null;
  return dst;
}
const at=(p:P,y:number):RoofPoint=>[p[0],y,p[1]];
function horizontal(t:RoofTriangle[],surface:RoofTriangle["surface"],a:RoofPoint,b:RoofPoint,c:RoofPoint){
  const sign=(b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]);
  if(Math.abs(sign)<EPS)return;
  t.push({surface,p:sign<0?[a,b,c]:[a,c,b]});
}
function plane(t:RoofTriangle[],surface:RoofTriangle["surface"],a:RoofPoint,b:RoofPoint,c:RoofPoint,d:RoofPoint){
  horizontal(t,surface,a,b,c);horizontal(t,surface,a,c,d);
}
function strip(t:RoofTriangle[],rs:Ring[],ss:Ring[],y:number,surface:RoofTriangle["surface"]){
  for(let i=0;i<rs.length;i++)for(let j=0;j<rs[i].length;j++){const k=next(j,rs[i].length);plane(t,surface,at(rs[i][j],y),at(rs[i][k],y),at(ss[i][k],y),at(ss[i][j],y))}
}
function cap(t:RoofTriangle[],rs:Ring[],y:number){
  const points=rs.flat();
  const faces=ShapeUtils.triangulateShape(rs[0].map(p=>new Vector2(...p)),rs.slice(1).map(r=>r.map(p=>new Vector2(...p))));
  for(const [a,b,c] of faces)horizontal(t,"roof",at(points[a],y),at(points[b],y),at(points[c],y));
}
// Ring orientation keeps solid on the left; invert at the inside of a parapet.
function wall(t:RoofTriangle[],r:Ring,lo:number,hi:number,edge:"outer"|"inner"|"core"){
  for(let j=0;j<r.length;j++){let a=r[j],b=r[next(j,r.length)];if(edge==="inner")[a,b]=[b,a];
    t.push({surface:"wall",edge,p:[at(a,lo),at(b,hi),at(b,lo)]},{surface:"wall",edge,p:[at(a,lo),at(a,hi),at(b,hi)]});
  }
}
function rectangle(rs:Ring[]):Ring|null{
  if(rs.length!==1||rs[0].length!==4)return null;const r=rs[0];
  for(let i=0;i<4;i++){const a=r[i],b=r[next(i,4)],c=r[(i+2)%4];
    if(cross(a,b,c)<=EPS||Math.abs(dot(unit(sub(b,a)),unit(sub(c,b))))>.20)return null}
  const l0=(dist(r[0],r[1])+dist(r[2],r[3]))/2,l1=(dist(r[1],r[2])+dist(r[3],r[0]))/2;
  return l0>=l1?r:[r[1],r[2],r[3],r[0]];
}
function hip(r:Ring,lo:number,hi:number):RoofTriangle[]{
  const [a,b,c,d]=r,left=lerp(a,d,.5),right=lerp(b,c,.5),f=Math.min(.43,(dist(a,d)+dist(b,c))/(4*dist(left,right)));
  const u=at(lerp(left,right,f),hi),v=at(lerp(left,right,1-f),hi);
  const aa=at(a,lo),bb=at(b,lo),cc=at(c,lo),dd=at(d,lo),t:RoofTriangle[]=[];
  plane(t,"roof",aa,bb,v,u);plane(t,"roof",cc,dd,u,v);
  horizontal(t,"roof",dd,aa,u);horizontal(t,"roof",bb,cc,v);return t;
}
function saw(r:Ring,lo:number,hi:number,n:number):RoofTriangle[]{
  const [a,b,c,d]=r,t:RoofTriangle[]=[];
  for(let i=0;i<n;i++){
    const u=i/n,v=(i+1)/n,l=lerp(a,d,u),m=lerp(a,d,v),k=lerp(b,c,u),j=lerp(b,c,v);
    plane(t,"roof",at(l,lo),at(k,lo),at(j,hi),at(m,hi));
    t.push({surface:"wall",edge:"shed",p:[at(l,lo),at(m,lo),at(m,hi)]},{surface:"wall",edge:"shed",p:[at(k,lo),at(j,hi),at(j,lo)]});
    // The high end faces the next low strip; last one closes the exterior.
    t.push({surface:"wall",edge:"shed",p:[at(m,lo),at(j,hi),at(m,hi)]},{surface:"wall",edge:"shed",p:[at(m,lo),at(j,lo),at(j,hi)]});
  }return t;
}
function projected(t:readonly RoofTriangle[]){return t.reduce((n,{p:[a,b,c]})=>n+Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]))/2,0)}
function finish(kind:RoofPlan["kind"],rs:Ring[],wallTop:number,topM:number,near:RoofTriangle[],far:RoofPlan["far"]):RoofPlan|null{
  const footprintAreaM2=rs.reduce((s,r)=>s+area(r),0),vertices=rs.reduce((s,r)=>s+r.length,0);
  if(!near.length||near.length>580||(far?.length??0)>96||footprintAreaM2<=0||Math.abs(projected(near)-footprintAreaM2)>1e-5||
    (far&&Math.abs(projected(far)-footprintAreaM2)>1e-5))return null;
  const ys=near.flatMap(t=>t.p.map(p=>p[1]));
  if(Math.min(...ys)<wallTop-EPS||Math.max(...ys)!==topM)return null;
  return {kind,generated:true,source:"original-design-on-mapped-envelope",wallTop,topM,near,far,vertices,footprintAreaM2};
}
export function originalRoofPlan(b:Building,p:CityBuildingProfile,owner:RoofOwner):RoofPlan|null{
  if(owner!=="unmatched"||owned.has(b[3])||b[4]||p.heightM<4||p.heightM!==b[0]/10||p.topM!==(b[0]+b[1])/10||p.baseM!==b[1]/10||
    p.kind==="utility"||p.kind==="neutral")return null;
  const rs=ringsOf(b);if(!rs)return null;
  const {topM,heightM,seed,kind,metrics}=p,w=metrics.shortSpanM;
  const r=rectangle(rs),old=p.year!==null&&p.year<1940;
  if(r&&old&&(kind==="rowhouse"||kind==="walkup")&&heightM<15&&w>=4&&seed%11===0){
    const lo=topM-Math.min(1.8,w*.18,heightM*.13),tri=hip(r,lo,topM);
    return finish("hip",rs,lo,topM,tri,tri);
  }
  if(r&&old&&(kind==="warehouse"||kind==="loft")&&heightM<28&&w>=12&&seed%5===0){
    const lo=topM-Math.min(1.7,w*.09,heightM*.09),tri=saw(r,lo,topM,Math.max(2,Math.min(4,Math.floor(w/6))));
    return finish("sawtooth",rs,lo,topM,tri,tri);
  }
  if(rs.length===1&&rs[0].length<=16&&w>=14&&heightM>=24&&
    ["apartment","office","curtain-tower","mixed-streetwall"].includes(kind)&&seed%5===0){
    const ss=inset(rs,Math.min(4,w*.17)),lo=topM-Math.min(3.3,heightM*.055);
    if(ss){const t:RoofTriangle[]=[];strip(t,rs,ss,lo,"roof");wall(t,ss[0],lo,topM,"core");cap(t,ss,topM);
      const plan=finish("setback",rs,lo,topM,t,t);if(plan)return plan}
  }
  if(w<1.4)return null;
  const ss=inset(rs,Math.min(w*.09,p.roofEdge==="metal-cap"?.16:.25)),lo=topM-Math.min(.72,heightM*.05);
  if(!ss)return null;
  const t:RoofTriangle[]=[];strip(t,rs,ss,topM,"coping");
  for(let i=0;i<rs.length;i++){wall(t,rs[i],lo,topM,"outer");wall(t,ss[i],lo,topM,"inner")}
  cap(t,ss,lo);return finish("parapet",rs,lo,topM,t,null);
}
