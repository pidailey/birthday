import type {CurbProfile} from "./street-surface-support.ts";
type P=[number,number,number];
type Pen={room(n:number):boolean;quad(a:P,b:P,c:P,d:P,hex:number):void;tri(a:P,b:P,c:P,hex:number):void;top(a:P,b:P,c:P,d:P,hex:number):void};
export function dressedCurb(pen:Pen,a:number,b:number,A:CurbProfile,B:CurbProfile,point:(at:number,inward:number,y:number)=>P,seed:number,mobile:boolean){
  const len=b-a,count=Math.min(3,Math.max(1,Math.round(len/1.28)));
  if(!Number.isFinite(len)||len<.45||!pen.room(count*20+(mobile?900:1600)))return 0;
  const palette=[0xa9a89f,0xb3b1a7,0xa3a49c,0xb8b5aa];
  for(let k=0;k<count;k++){
    const l=a+len*k/count+(k?.003:0),r=a+len*(k+1)/count-(k===count-1?0:.003);
    const tone=palette[((seed>>>0)+k)%4];
    const ring=(u:number)=>{
      const t=(u-a)/len,top=A.walk+(B.walk-A.walk)*t+.019-.0015*((k+seed)%3),
        foot=A.road+(B.road-A.road)*t,bevel=Math.min(.024,Math.max(.006,(top-foot)*.26));
      return [point(u,0,foot),point(u,0,top-bevel),point(u,.003,top-bevel*.46),point(u,.010,top-bevel*.16),point(u,.022,top),point(u,.175,top)];
    };
    const left=ring(l),right=ring(r);
    // Vertex positions form a rounded arris and end joints, not painted
    // lines. Back/bottom sit against the existing pavement, so omit them.
    const tx=right[0][0]-left[0][0],tz=right[0][2]-left[0][2],nx=left[5][0]-left[0][0],nz=left[5][2]-left[0][2];
    const reverse=tx*nz-tz*nx>0;
    if(reverse)pen.quad(right[0],left[0],left[1],right[1],tone);else pen.quad(left[0],right[0],right[1],left[1],tone);
    for(let j=1;j<5;j++)pen.top(left[j],right[j],right[j+1],left[j+1],tone);
    for(let j=1;j<5;j++){
      if(reverse){pen.tri(left[0],left[j+1],left[j],tone);pen.tri(right[0],right[j],right[j+1],tone)}
      else{pen.tri(left[0],left[j],left[j+1],tone);pen.tri(right[0],right[j+1],right[j],tone)}
    }
  }
  return count;
}
