// Formed metal shares the existing studio/gallery sweep. Its texture axis
// follows actual distance around the bend, independent of the input spans.
import {BufferAttribute,Vector3} from "three";
import {fillet,tubeGeo} from "./tube-sweep.ts";
type Point=[number,number,number];
export function formedTube(path:Point[],radius:number,bend:number,sides=12){
  if(path.length<2||path.length>16||!(radius>0&&bend>0)||sides<6||sides>32||!Number.isInteger(sides))
    throw Error("Invalid formed tube");
  const pts=path.map(p=>{if(!p.every(Number.isFinite))throw Error("Invalid tube point");return new Vector3(...p)});
  if(pts.slice(1).some((p,i)=>p.distanceToSquared(pts[i])<1e-10))throw Error("Zero length tube span");
  const rings=fillet(pts,bend,5),g=tubeGeo(rings,radius,sides),uv=new Float32Array(rings.length*(sides+1)*2);
  let arc=0,k=0;
  rings.forEach((p,i)=>{
    if(i)arc+=p.distanceTo(rings[i-1]);
    for(let j=0;j<=sides;j++){uv[k++]=j/sides;uv[k++]=arc/.12}
  });
  g.setAttribute("uv",new BufferAttribute(uv,2));return g;
}
