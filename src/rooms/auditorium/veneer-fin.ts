// One original vertical diffuser, with 4 mm radiused real edges. A single
// continuous veneer unwrap runs around its perimeter; no new panel or gap.
import {BufferGeometry,Float32BufferAttribute} from "three";
export function veneerFin(w:number,h:number,d:number,phase:number){
  if(![w,h,d,phase].every(Number.isFinite)||Math.min(w,h,d)<=0)throw Error("Invalid fin dimensions");
  const r=Math.min(.004,w/4,d/4),ring:{x:number;z:number;nx:number;nz:number}[]=[];
  for(let c=0;c<4;c++)for(let j=0;j<=3;j++){
    const a=(c+j/3)*Math.PI/2,nx=Math.cos(a),nz=Math.sin(a);
    ring.push({x:(c===0||c===3?1:-1)*(w/2-r)+nx*r,z:(c<2?1:-1)*(d/2-r)+nz*r,nx,nz});
  }
  const p:number[]=[],n:number[]=[],uv:number[]=[],idx:number[]=[];
  let arc=0;
  for(let i=0;i<=ring.length;i++){
    const k=ring[i%ring.length];
    if(i){const prev=ring[i-1];arc+=Math.hypot(k.x-prev.x,k.z-prev.z)}
    for(const y of [-h/2,h/2]){
      p.push(k.x,y,k.z);n.push(k.nx,0,k.nz);
      uv.push(arc/.48+phase,y/1.8+phase*.613);
    }
    if(i){const b=(i-1)*2;idx.push(b,b+1,b+3,b,b+3,b+2)}
  }
  for(const sign of [-1,1]){
    const center=p.length/3,y=sign*h/2;
    p.push(0,y,0);n.push(0,sign,0);uv.push(phase,phase);
    for(const k of ring){p.push(k.x,y,k.z);n.push(0,sign,0);uv.push(k.x/.48+phase,k.z/.48+phase)}
    for(let i=0;i<ring.length;i++){
      const a=center+1+i,b=center+1+(i+1)%ring.length;
      if(sign>0)idx.push(center,b,a);else idx.push(center,a,b);
    }
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(p,3));g.setAttribute("normal",new Float32BufferAttribute(n,3));
  g.setAttribute("uv",new Float32BufferAttribute(uv,2));g.setIndex(idx);
  return g;
}
