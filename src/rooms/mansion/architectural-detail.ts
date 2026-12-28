import {BufferGeometry,Float32BufferAttribute,Vector3} from "three";

// Closed hollow rectangle with mitred corner runs. The front/back rings
// share exact corner coordinates, so gasket banks have no overlapping
// rectangles or visible inside gaps.
export function gasketFrame(width:number,height:number,depth:number,band:number) {
  if(![width,height,depth,band].every(Number.isFinite)||Math.min(width,height)<=2*band||depth<=0||band<=0)
    throw Error("Invalid glazing gasket dimensions");
  const x=width/2,y=height/2,z=depth/2;
  // Closed extruded gasket, with rounded outer and inner shoulders on
  // both faces. The narrow bead is inside the original sealed envelope.
  const r=Math.min(band*.23,depth*.28),section:[number,number][]=[];
  for(const [cx,cz,start] of [[r,z-r,Math.PI],[band-r,z-r,Math.PI/2],
    [band-r,-z+r,0],[r,-z+r,-Math.PI/2]]){
    for(let k=0;k<=3;k++){const a=start-k*Math.PI/6;section.push([cx+r*Math.cos(a),cz+r*Math.sin(a)])}
  }
  const p:number[]=[],n:number[]=[],uv:number[]=[],idx:number[]=[];
  const ring=(inset:number,depth:number)=>[
    new Vector3(-x+inset,-y+inset,depth),new Vector3(x-inset,-y+inset,depth),
    new Vector3(x-inset,y-inset,depth),new Vector3(-x+inset,y-inset,depth)];
  const rings=section.map(([d,z])=>ring(d,z));
  for(let k=0;k<rings.length;k++)for(let i=0;i<4;i++){
    const j=(i+1)%4,a=rings[k],b=rings[(k+1)%rings.length],start=p.length/3;
    const normal=a[j].clone().sub(a[i]).cross(b[j].clone().sub(a[i])).normalize();
    for(const v of [a[i],a[j],b[j],b[i]]){p.push(v.x,v.y,v.z);n.push(normal.x,normal.y,normal.z)}
    uv.push(0,0,1,0,1,1,0,1);idx.push(start,start+1,start+2,start,start+2,start+3);
  }
  const g=new BufferGeometry();
  g.setAttribute("position",new Float32BufferAttribute(p,3));g.setAttribute("normal",new Float32BufferAttribute(n,3));
  g.setAttribute("uv",new Float32BufferAttribute(uv,2));g.setIndex(idx);return g;
}

// Project the whole building's marble to one 28 x 30 m atlas reference.
// Fold the top pattern continuously down the vertical fascia rather than
// stretching one whole atlas over every .2 m edge. Co-located side vertices
// use the average local outside direction, so curved rotunda segments and
// ninety-degree corners share the precise same edge UV at seam vertices.
export function floorAtlasUV(g:BufferGeometry,worldX:number,worldZ:number,originX:number,originZ:number){
  const p=g.getAttribute("position"),n=g.getAttribute("normal"),uv=g.getAttribute("uv");
  if(!p||!n||!uv)return g;
  let top=-Infinity;
  const edge=new Map<string,[number,number]>();
  const key=(i:number)=>p.getX(i).toFixed(5)+":"+p.getZ(i).toFixed(5);
  for(let i=0;i<p.count;i++){
    top=Math.max(top,p.getY(i));
    if(Math.abs(n.getY(i))>.97)continue;
    const k=key(i),value=edge.get(k)??[0,0];
    value[0]+=n.getX(i);value[1]+=n.getZ(i);edge.set(k,value);
  }
  for(let i=0;i<uv.count;i++){
    const x=worldX+p.getX(i)-originX,z=originZ-worldZ-p.getZ(i);
    // Existing top/bottom slab atlas remains exactly untouched.
    if(Math.abs(n.getY(i))>.97){uv.setXY(i,x/28,z/30);continue;}
    const d=top-p.getY(i),average=edge.get(key(i))??[n.getX(i),n.getZ(i)],length=Math.hypot(...average);
    const nx=length>1e-6?average[0]/length:n.getX(i),nz=length>1e-6?average[1]/length:n.getZ(i);
    // One metre of edge depth travels one metre into the same planar
    // mineral pattern, including the identical joint at the upper lip.
    uv.setXY(i,(x-d*nx)/28,(z+d*nz)/30);
  }
  uv.needsUpdate=true;return g;
}
// Slab seam aligned with original atlas: avoid a synthetic hard
// material transition in the middle of an uninterrupted marble tile.
export function floorWearStrips(left:number,right:number,origin:number){
  const boundaries=[left,origin+10.5,origin+17.5,right].filter(v=>v>=left&&v<=right);
  const cuts=[...new Set(boundaries)].sort((a,b)=>a-b);
  return cuts.slice(0,-1).map((a,i)=>({a,b:cuts[i+1],worn:(a+cuts[i+1])/2>origin+10.5&&(a+cuts[i+1])/2<origin+17.5}));
}
