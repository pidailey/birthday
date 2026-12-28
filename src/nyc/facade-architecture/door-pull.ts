import {Batch,type Edge} from "./batch.ts";
import type {Color} from "three";
type V=[number,number,number];
// One bent tubular pull per illustrated entry; fixings start inside its leaf.
export function doorPull(b:Batch,e:Edge,u:number,y:number,back:number,tint:Color,mobile:boolean){
  const r=.010,segments=mobile?6:9;
  if(u-r<0||u+r>e.length||e.clip&&(y-.01<e.clip.bottom||y+.20>e.clip.top))return;
  const route=[[0,0],[0,.055],[.005,.072],[.016,.086],[.031,.092],[.158,.092],[.174,.086],[.185,.072],[.190,.055],[.190,0]];
  const rings=route.map(([yy,zz],i)=>{
    const a=route[Math.max(0,i-1)],z=route[Math.min(route.length-1,i+1)],dy=z[0]-a[0],dz=z[1]-a[1],d=Math.hypot(dy,dz);
    return Array.from({length:segments},(_,k):V=>{
      const ang=k*2*Math.PI/segments,along=u+r*Math.cos(ang),dep=back+zz-r*Math.sin(ang)*dy/d;
      return [e.ax+e.tx*along+e.nx*dep,y+yy+r*Math.sin(ang)*dz/d,e.az+e.tz*along+e.nz*dep];
    });
  });
  let arc=0;
  for(let i=1;i<rings.length;i++){
    const length=Math.hypot(route[i][0]-route[i-1][0],route[i][1]-route[i-1][1]),step=2*Math.PI*r/segments;
    for(let k=0;k<segments;k++){
      const j=(k+1)%segments,A=rings[i-1][k],B=rings[i-1][j],C=rings[i][j],D=rings[i][k];
      if(e.tx*e.nz-e.tz*e.nx<0)b.quad(A,B,C,D,k*step,arc,step,length,tint);else b.quad(B,A,D,C,(k+1)*step,arc,-step,length,tint);
    }
    arc+=length;
  }
}
