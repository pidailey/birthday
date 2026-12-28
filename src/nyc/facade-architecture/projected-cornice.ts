import type {Color} from "three";
import {Batch,box,type Edge} from "./batch.ts";
type V=[number,number,number];
type UV=[number,number];

// Illustrative architectural relief on the existing mapped wall, not an
// actual surveyed cornice. Three exposed faces and two trapezoidal ends:
// ten triangles exactly as before, with an open back inside the wall.
// Sloping the upper ledge and underside produces a real drip/shadow profile.
export function projectedCornice(b:Batch,e:Edge,u:number,y:number,w:number,h:number,depth:number,back:number,tint:Color){
  if(![u,y,w,h,depth,back].every(Number.isFinite))return;
  // Same clipping and depth envelope as the replaced near-facade box.
  if(e.clip){
    const right=Math.min(e.length,u+w),top=Math.min(e.clip.top,y+h);
    u=Math.max(0,u);y=Math.max(e.clip.bottom,y);w=right-u;h=top-y;
    depth=Math.min(.95,Math.max(.02,depth));back=Math.max(.005,Math.min(depth,back));
  }
  if(w<=.008||h<=.008)return;
  if(depth-back<.008){box(b,e,u,y,w,h,depth,back,tint);return;}
  const section=[[0,back],[h*.22,depth],[h*.73,depth],[h,back]];
  const point=(x:number,i:number):V=>{
    const [z,d]=section[i];
    return [e.ax+e.tx*x+e.nx*d,y+z,e.az+e.tz*x+e.nz*d];
  };
  const flip=e.tx*e.nz-e.tz*e.nx<0;
  let run=y;
  for(let i=1;i<section.length;i++){
    const len=Math.hypot(section[i][0]-section[i-1][0],section[i][1]-section[i-1][1]);
    b.quad(point(u,i-1),point(u+w,i-1),point(u+w,i),point(u,i),u,run,w,len,tint,flip);
    run+=len;
  }
  // Preserve metric UV in each polygon cap rather than stretching its sloped
  // silhouette across a rectangular texture footprint.
  const uv=(i:number):UV=>[section[i][1]/b.scale,(y+section[i][0])/b.scale];
  for(const right of [false,true]){
    const x=right?u+w:u;
    for(const [i,j,k] of [[0,1,2],[0,2,3]]){
      const jj=flip!==right?k:j,kk=flip!==right?j:k;
      b.tri(point(x,i),point(x,jj),point(x,kk),uv(i),uv(jj),uv(kk),tint);
    }
  }
}
