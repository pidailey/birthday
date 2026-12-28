// Static metric displacement: concentrate vertices at bevels rather than
// tessellating every square centimetre of a wall. Heights are metres.
import {BufferGeometry, Float32BufferAttribute} from "three";
import {floorAtlasUV} from "./architectural-detail.ts";

type AxisSample = {level:number; slope:number};
type Joint = {period:number; core:number; shoulder:number};
const MARBLE_X:Joint={period:3.5,core:.006,shoulder:.018};
const MARBLE_Z:Joint={...MARBLE_X,period:3.75};
const ASHLAR_X:Joint={period:1.24,core:.003,shoulder:.011};
const ASHLAR_Y:Joint={...ASHLAR_X,period:.48};

function joint(s:number,j:Joint):AxisSample {
  const d=s-Math.round(s/j.period)*j.period, r=Math.abs(d);
  if(r<=j.core)return {level:1,slope:0};
  if(r>=j.shoulder)return {level:0,slope:0};
  const width=j.shoulder-j.core,t=(r-j.core)/width;
  return {level:1-t*t*(3-2*t),slope:-Math.sign(d)*6*t*(1-t)/width};
}
function knots(lo:number,hi:number,j:Joint,offset=0){
  const cuts=[lo,hi],middle=(j.core+j.shoulder)*.5;
  const period=j.period;
  for(let i=Math.ceil((lo-j.shoulder-offset)/period);i<=Math.floor((hi+j.shoulder-offset)/period);i++)
    for(const d of [-j.shoulder,-middle,-j.core,j.core,middle,j.shoulder]){
      const v=i*period+d+offset;
      if(v>lo+1e-7&&v<hi-1e-7)cuts.push(v);
    }
  return cuts.sort((a,b)=>a-b);
}
// Ashlar alternates header positions every course. The mortar bed is at
// full depth across a whole course boundary, so the running bond is closed.
export function stoneProfile(u:number,v:number,kind:"marble"|"ashlar"){
  const stone=kind==="ashlar",depth=stone?.0032:.00145;
  const vertical=joint(v,stone?ASHLAR_Y:MARBLE_Z);
  const offset=stone?(Math.abs(Math.floor(v/ASHLAR_Y.period))%2)*ASHLAR_X.period/2:0;
  const horizontal=joint(u-offset,stone?ASHLAR_X:MARBLE_X);
  return {height:-depth*(1-(1-horizontal.level)*(1-vertical.level)),
    du:-depth*horizontal.slope*(1-vertical.level),dv:-depth*vertical.slope*(1-horizontal.level)};
}

function stonePanel(w:number,h:number,d:number,u:number,v:number,kind:"marble"|"ashlar"){
  if(![w,h,d,u,v].every(Number.isFinite)||Math.min(w,h,d)<=0||Math.max(w,h)>64||Math.max(Math.abs(u),Math.abs(v))>1e6)
    throw Error("Invalid stone panel dimensions");
  const stone=kind==="ashlar",left=u-w/2,right=u+w/2;
  const even=knots(left,right,stone?ASHLAR_X:MARBLE_X),odd=stone?knots(left,right,ASHLAR_X,ASHLAR_X.period/2):even;
  const vs=knots(v-h/2,v+h/2,stone?ASHLAR_Y:MARBLE_Z);
  const xs=(y:number)=>stone&&Math.abs(Math.floor(y/ASHLAR_Y.period))%2?odd:even;
  if(vs.length*Math.max(even.length,odd.length)>120000)throw Error("Stone detail exceeds panel budget");
  const p:number[]=[],n:number[]=[],uv:number[]=[],indices:number[]=[];
  const vertex=(x:number,y:number,z:number,nx:number,ny:number,nz:number)=>{
    const id=p.length/3,inv=1/Math.hypot(nx,ny,nz);
    p.push(x-u,y-v,z);n.push(nx*inv,ny*inv,nz*inv);uv.push(x,y);
    return id;
  };
  const fill=(a:number,b:number,c:number,e:number)=>indices.push(a,b,c,a,c,e);
  for(const side of stone?[1,-1]:[1]){
    let previous:number[]=[],prevStart=0;
    for(const y of vs){
      const current=xs(y),start=p.length/3;
      for(const x of current){
        const s=stoneProfile(x,y,kind);
        vertex(x,y,side*(d/2+s.height),-s.du,-s.dv,side);
      }
      if(previous.length){
        // Neighboring courses only change header grid across the flat
        // mortar bed; zipper its two rows without T-junctions or unused cuts.
        let i=0,j=0;
        const tri=(a:number,b:number,c:number)=>side>0?indices.push(a,b,c):indices.push(a,c,b);
        while(i+1<previous.length||j+1<current.length){
          if(j+1===current.length||(i+1<previous.length&&previous[i+1]<=current[j+1])){
            tri(prevStart+i,prevStart+i+1,start+j);i++;
          }else{tri(prevStart+i,start+j+1,start+j);j++}
        }
      }
      previous=current;prevStart=start;
    }
  }
  const perimeter:[number,number][][]=[
    xs(vs[0]).map(x=>[x,vs[0]]),vs.map(y=>[right,y]),
    xs(vs.at(-1)!).map((x):[number,number]=>[x,vs.at(-1)!]).reverse(),
    vs.map((y):[number,number]=>[left,y]).reverse(),
  ];
  if(!stone){
    // Flat concealed underside follows the exact edge cuts, no interior grid.
    const center=vertex(u,v,-d/2,0,0,-1);
    const ring=perimeter.flatMap(edge=>edge.slice(0,-1).map(([x,y])=>vertex(x,y,-d/2,0,0,-1)));
    ring.forEach((a,i)=>indices.push(center,ring[(i+1)%ring.length],a));
  }
  // Edge quads follow both profiles, not a flat box painted over a seam.
  function edge(points:[number,number][],nx:number,ny:number){
    let prev=-1;
    for(const [x,y] of points){
      const z=stoneProfile(x,y,kind).height,a=vertex(x,y,d/2+z,nx,ny,0);
      vertex(x,y,-d/2-(stone?z:0),nx,ny,0);
      if(prev>=0)fill(prev,prev+1,a+1,a);
      prev=a;
    }
  }
  edge(perimeter[0],0,-1);edge(perimeter[1],1,0);edge(perimeter[2],0,1);edge(perimeter[3],-1,0);
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(p,3));
  g.setAttribute("normal",new Float32BufferAttribute(n,3));
  g.setAttribute("uv",new Float32BufferAttribute(uv,2));
  g.setIndex(indices);
  return g;
}
export function marbleFloor(w:number,d:number,t:number,x:number,z:number,originX:number,originZ:number){
  const g=stonePanel(w,d,t,x-originX,originZ-z,"marble");
  g.rotateX(-Math.PI/2);
  return floorAtlasUV(g,x,z,originX,originZ);
}
export function limestonePanel(w:number,h:number,t:number,along:number,elevation:number){
  const g=stonePanel(w,h,t,along,elevation,"ashlar");
  // Batch transforms before calculating physical planar UVs; each bevel
  // remains close to the face normal and uses the existing 42 cm pore map.
  g.userData.metricStonePanel=true;
  return g;
}
