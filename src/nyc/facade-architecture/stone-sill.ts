import {Batch,type Edge} from "./batch.ts";
import type {Color} from "three";

type P=[number,number,number];
// Cross section in metres: back, saw-cut drip, rounded front arris. The
// top sheds water outwards; the recessed underside breaks capillary flow.
export function sillSection(height:number,depth:number){
  if(!Number.isFinite(height+depth)||height<.025||depth<.045)return [];
  const bevel=Math.min(.005,height*.08),lip=Math.min(.022,depth*.23),groove=Math.min(.006,lip*.32);
  const fall=Math.min(height*.21,depth*.075),nose=height-fall;
  const stations=[0,depth-lip-groove,depth-lip-groove*.65,depth-lip-.0008,depth-lip,depth-bevel,depth];
  return stations.map((z,i)=>({z,base:i===2||i===3?groove*.82:i===6?bevel:0,top:i===6?nose-bevel:height-fall*z/depth}));
}

// Open backing meets the existing masonry; use no coincident end triangles
// or caps inside the wall. The underlying mapped footprint remains unaltered.
export function stoneSill(b:Batch,e:Edge,u:number,y:number,w:number,h:number,depth:number,back:number,tint:Color){
  if(![u,y,w,h,depth,back].every(Number.isFinite))return;
  const left=Math.max(0,u),right=Math.min(e.length,u+w);
  if(right-left<.012||e.clip&&(y<e.clip.bottom||y+h>e.clip.top))return;
  const section=sillSection(h,depth-back);if(!section.length)return;
  const p=(x:number,dy:number,z:number):P=>[e.ax+e.tx*x+e.nx*(back+z),y+dy,e.az+e.tz*x+e.nz*(back+z)];
  // Orient triangles by their actual desired outward direction in either
  // source-ring winding. Preserve metric texture distances on sloped faces.
  const panel=(a:P,j:P,c:P,d:P,dir:P,du:number,dv:number,ou:number,ov:number)=>{
    const i=[j[0]-a[0],j[1]-a[1],j[2]-a[2]],k=[d[0]-a[0],d[1]-a[1],d[2]-a[2]];
    const facing=(i[1]*k[2]-i[2]*k[1])*dir[0]+(i[2]*k[0]-i[0]*k[2])*dir[1]+(i[0]*k[1]-i[1]*k[0])*dir[2];
    if(facing>=0)b.quad(a,j,c,d,ou,ov,du,dv,tint);else b.quad(j,a,d,c,ou+du,ov,-du,dv,tint);
  };
  for(let i=0;i<section.length-1;i++){
    const a=section[i],c=section[i+1],dz=c.z-a.z;
    for(const upper of [true,false]){
      const ay=upper?a.top:a.base,cy=upper?c.top:c.base;
      panel(p(left,ay,a.z),p(right,ay,a.z),p(right,cy,c.z),p(left,cy,c.z),[0,upper?1:-1,0],right-left,Math.hypot(cy-ay,dz),left,back+a.z);
    }
    for(const s of [-1,1]){
      const x=s<0?left:right;
      panel(p(x,a.base,a.z),p(x,c.base,c.z),p(x,c.top,c.z),p(x,a.top,a.z),[s*e.tx,0,s*e.tz],dz,a.top-a.base,back+a.z,y+a.base);
    }
  }
  const nose=section[section.length-1];
  panel(p(left,nose.base,nose.z),p(right,nose.base,nose.z),p(right,nose.top,nose.z),p(left,nose.top,nose.z),[e.nx,0,e.nz],right-left,nose.top-nose.base,left,y+nose.base);
}
