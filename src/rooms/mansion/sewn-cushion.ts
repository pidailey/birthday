// A tensioned textile shell with eased corners and a pinched perimeter.
// Pillow height is the filled middle, not the stiff rectangular edge.
import {BufferGeometry,Float32BufferAttribute} from "three";
export function sewnCushion(w:number,h:number,d:number){
  if(![w,h,d].every(v=>Number.isFinite(v)&&v>0))throw Error("Invalid cushion dimensions");
  const steps=12,row=steps+1,perFace=row*row,p:number[]=[],uv:number[]=[],idx:number[]=[];
  for(const side of [1,-1])for(let j=0;j<=steps;j++)for(let i=0;i<=steps;i++){
    const u=2*i/steps-1,v=2*j/steps-1,edge=(1-u**4)*(1-v**4),
      corner=(u*v)**4,inflate=Math.max(0,edge)**.72;
    // Small local puckers near the sewn corners; not a random per-frame warp.
    const tuck=1-.10*corner*(.5+.5*Math.cos(7.5*(u-v)));
    p.push(u*(1-.09*v**8)*w/2,side*h/2*(.06+.94*inflate*tuck),v*(1-.09*u**8)*d/2);
    uv.push((u+1)*w/.48,(v+1)*d/.48);
    if(i&&j){const c=p.length/3-1,a=c-row-1,b=c-row,e=c-1;
      if(side>0)idx.push(a,e,c,a,c,b);else idx.push(a,b,c,a,c,e)}
  }
  const edge:number[]=[];
  for(let i=0;i<steps;i++)edge.push(i);
  for(let j=0;j<steps;j++)edge.push(j*row+steps);
  for(let i=steps;i>0;i--)edge.push(steps*row+i);
  for(let j=steps;j>0;j--)edge.push(j*row);
  for(let i=0;i<edge.length;i++){
    const a=edge[i],b=edge[(i+1)%edge.length];idx.push(a,b,b+perFace,a,b+perFace,a+perFace);
  }
  const g=new BufferGeometry();g.setAttribute("position",new Float32BufferAttribute(p,3));
  g.setAttribute("uv",new Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();return g;
}
