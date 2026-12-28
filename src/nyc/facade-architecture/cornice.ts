import type {Color} from "three";
import type {Poly} from "../model.ts";
type V=[number,number,number];
type UV=[number,number];
type Pen={tri(a:V,b:V,c:V,ua:UV,ub:UV,uc:UV,tint:Color):void};
// Continuous recessed profile, not a second flat skin drawn over the façade.
// Ends meet the original footprint/roof at zero offset. Cap bevels never
// project into neighbouring lots. Tiny/ambiguous rings keep a flat edge.
export function corniceLevels(span:number,glass:boolean,mobile:boolean,profile=true):readonly [number,number][]{
  if(!profile)return [[-span,0],[0,0]];
  const d=glass?.020:.045;
  return mobile?[[-span,0],[-span*.56,d],[-span*.24,d*.42],[0,0]]:
    [[-span,0],[-span*.84,d*.46],[-span*.70,d],[-span*.38,d],[-span*.25,d*.40],[-span*.12,0],[0,0]];
}
export function emitCornice(batch:Pen,poly:Poly,y:number,levels:readonly [number,number][],tint:Color){
  for(let ringIndex=0;ringIndex<poly.length;ringIndex++){
    const r=poly[ringIndex],n=r.length/2;if(n<3)continue;
    let area=0;for(let i=0;i<n;i++){const j=(i+1)%n;area+=r[2*i]*r[2*j+1]-r[2*j]*r[2*i+1]}
    const sign=Math.sign(area)*(ringIndex?-1:1);
    const points=Array.from({length:n},(_,i)=>{
      const j=(i+1)%n,k=(i+n-1)%n,x=r[2*i]/10,z=r[2*i+1]/10;
      const ax=x-r[2*k]/10,az=z-r[2*k+1]/10,bx=r[2*j]/10-x,bz=r[2*j+1]/10-z;
      const a=Math.hypot(ax,az),b=Math.hypot(bx,bz);if(Math.min(a,b)<.23||!sign)return {x,z,nx:0,nz:0};
      const dot=ax/a*bx/b+az/a*bz/b,den=1+dot;
      if(den<.45)return {x,z,nx:0,nz:0};
      return {x,z,nx:-sign*(az/a+bz/b)/den,nz:sign*(ax/a+bx/b)/den};
    });
    for(let i=0;i<n;i++){
      const a=points[i],b=points[(i+1)%n],dx=b.x-a.x,dz=b.z-a.z,len=Math.hypot(dx,dz);
      if(len<.025)continue;
      const pos=(p:typeof a,[h,d]:[number,number]):V=>[p.x+p.nx*d,y+h,p.z+p.nz*d];
      for(let k=1;k<levels.length;k++){
        const ll=levels[k-1],hh=levels[k],p=pos(a,ll),q=pos(b,ll),s=pos(b,hh),t=pos(a,hh);
        const wa:UV=[0,ll[0]],wb:UV=[len,ll[0]],wc:UV=[len,hh[0]],wd:UV=[0,hh[0]];
        if(sign<0){batch.tri(p,q,s,wa,wb,wc,tint);batch.tri(p,s,t,wa,wc,wd,tint)}
        else{batch.tri(p,s,q,wa,wc,wb,tint);batch.tri(p,t,s,wa,wd,wc,tint)}
      }
    }
  }
}
