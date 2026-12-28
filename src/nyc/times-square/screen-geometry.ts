import * as THREE from "three";
import {distanceToSegment,insidePolygon,tileOrigin,type Building} from "../model.ts";
import type {DisplayPin,XY} from "./source.ts";

/** A continuous unwrapped screen UV over the source-backed facade path, not
 * a row of unrelated billboard planes. Geometry is local to screen center. */
export function timesSquareScreenGeometry(pin:DisplayPin){
 const path=pin.path,segments=path.slice(1).map((p,i)=>Math.hypot(p[0]-path[i][0],p[1]-path[i][1])),width=segments.reduce((a,b)=>a+b,0);
 if(path.length<2||segments.some(l=>!Number.isFinite(l)||l<=.1)||Math.abs(width-pin.width)>.002||!(pin.top>pin.bottom))throw Error("Incompatible screen survey approximation.");
 const center={x:path.reduce((n,p)=>n+p[0],0)/path.length,z:path.reduce((n,p)=>n+p[1],0)/path.length};
 const positions:number[]=[],uv:number[]=[],idx:number[]=[];let arc=0;
 for(let i=0;i<path.length;i++){
   const [x,z]=path[i];positions.push(x-center.x,pin.bottom,z-center.z,x-center.x,pin.top,z-center.z);
   // The outward face has normal (dz,0,-dx): a front observer's right
   // vector is opposite the source path tangent. Reverse only horizontal
   // U, leaving the actual outward winding, arc lengths and vertical V.
   const u=1-arc/width;uv.push(u,0,u,1);
   if(i<segments.length){const j=i*2;idx.push(j,j+1,j+3,j,j+3,j+2);arc+=segments[i]}
 }
 const geometry=new THREE.BufferGeometry();geometry.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));geometry.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));geometry.setIndex(idx);geometry.computeVertexNormals();geometry.computeBoundingSphere();return {geometry,center,width};
}
/** Original illustrative steel backing/return casing and nearest-owner
 * cantilever attachments. Not a survey of the actual bracket fabrication.
 * All visible additions remain above ground and behind the exact LED face.
 * The nearest inward owner edge (not a ray through a deep concave recess)
 * establishes support length. Never modify the mapped collider or roads. */
export type DisplayAttachment={segment:number;screen:XY;anchor:XY;inward:XY;length:number};
export function timesSquareBackingGeometry(pin:DisplayPin){
 const owner=JSON.parse(pin.tuple) as Building,origin=tileOrigin(pin.tile),path=pin.path;
 const center={x:path.reduce((n,p)=>n+p[0],0)/path.length,z:path.reduce((n,p)=>n+p[1],0)/path.length};
 const normals:XY[]=path.slice(1).map((p,i)=>{const a=path[i],dx=p[0]-a[0],dz=p[1]-a[1],length=Math.hypot(dx,dz);if(!Number.isFinite(length)||length<=.1)throw Error("Invalid LED support path.");return [-dz/length,dx/length]});
 const vertices:number[]=[],indices:number[]=[],attachments:DisplayAttachment[]=[];
 type P3=readonly[number,number,number];
 const at=(p:XY,y:number):P3=>[p[0]-center.x,y,p[1]-center.z];
 const quad=(a:P3,b:P3,c:P3,d:P3)=>{const k=vertices.length/3;vertices.push(...a,...b,...c,...d);indices.push(k,k+1,k+2,k,k+2,k+3)};
 const backDepth=.24,frontDepth=.009;
 const offset=(i:number,d:number):XY=>{
   const a=normals[Math.max(0,i-1)],b=normals[Math.min(i,normals.length-1)],sx=a[0]+b[0],sz=a[1]+b[1],l=Math.hypot(sx,sz);
   const x=l>1e-6?sx/l:b[0],z=l>1e-6?sz/l:b[1],scale=Math.min(1.75,1/Math.max(.58,x*b[0]+z*b[1]));
   return [path[i][0]+x*d*scale,path[i][1]+z*d*scale];
 };
 // Four solid casing sides plus continuous dark rear plate; no cap projects
 // forward of the approved surface, including the TSX curved sections.
 for(let i=0;i<normals.length;i++){
   const f=offset(i,frontDepth),g=offset(i+1,frontDepth),b=offset(i,backDepth),c=offset(i+1,backDepth),lo=pin.bottom,hi=pin.top;
   quad(at(b,lo),at(c,lo),at(c,hi),at(b,hi));
   quad(at(f,lo),at(g,lo),at(c,lo),at(b,lo));
   quad(at(f,hi),at(b,hi),at(c,hi),at(g,hi));
   if(i===0)quad(at(f,lo),at(b,lo),at(b,hi),at(f,hi));
   if(i===normals.length-1)quad(at(g,lo),at(g,hi),at(c,hi),at(c,lo));
 }
 function bar(a:XY,b:XY,y:number,half:number){
   const dx=b[0]-a[0],dz=b[1]-a[1],l=Math.hypot(dx,dz);if(l<=.03)return;
   const x=-dz/l*half,z=dx/l*half,p=[a[0]+x,a[1]+z] as XY,q=[a[0]-x,a[1]-z] as XY,r=[b[0]-x,b[1]-z] as XY,s=[b[0]+x,b[1]+z] as XY;
   const A=at(p,y-half),B=at(q,y-half),C=at(r,y-half),D=at(s,y-half),E=at(p,y+half),F=at(q,y+half),G=at(r,y+half),H=at(s,y+half);
   quad(A,D,C,B);quad(E,F,G,H);quad(A,B,F,E);quad(B,C,G,F);quad(C,D,H,G);quad(D,A,E,H);
 }
 for(let i=0;i<normals.length;i++){
   const a=path[i],b=path[i+1],inward=normals[i],dx=b[0]-a[0],dz=b[1]-a[1],n=Math.max(1,Math.ceil(Math.hypot(dx,dz)/5));
   for(let k=0;k<n;k++){
     const t=(k+.5)/n,p:XY=[a[0]+dx*t,a[1]+dz*t];let best:{distance:number;x:number;z:number}|undefined;
     for(const ring of owner[5])for(let j=0;j<ring.length;j+=2){
       const h=(j+2)%ring.length,q=distanceToSegment(p[0],p[1],origin.x+ring[j]/10,origin.z+ring[j+1]/10,origin.x+ring[h]/10,origin.z+ring[h+1]/10);
       if(!best||q.distance<best.distance)best=q;
     }
     if(!best||best.distance<backDepth||best.distance>6||((best.x-p[0])*inward[0]+(best.z-p[1])*inward[1])/best.distance<.45)continue;
     const vx=(best.x-p[0])/best.distance,vz=(best.z-p[1])/best.distance;
     // Attach to exact owner boundary; a short safe penetration only when
     // inside the mapped owner (not the concave recess or a public street).
     const depth=insidePolygon(owner[5],best.x+vx*.07-origin.x,best.z+vz*.07-origin.z)?.07:0;
     const anchor:XY=[best.x+vx*depth,best.z+vz*depth],start:XY=[p[0]+vx*.20,p[1]+vz*.20];
     const half=best.distance>3?.085:.062;
     // Both beam sides begin behind the display plane, no outward overhang.
     if((start[0]-p[0])*inward[0]+(start[1]-p[1])*inward[1]<=half)continue;
     attachments.push({segment:i,screen:p,anchor,inward,length:best.distance});
     const h=pin.top-pin.bottom;bar(start,anchor,pin.bottom+h*.18,half);bar(start,anchor,pin.bottom+h*.78,half);
   }
 }
 if(!attachments.length)throw Error("No inward source-owned LED support proven.");
 const geometry=new THREE.BufferGeometry();geometry.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));geometry.setIndex(indices);geometry.computeVertexNormals();geometry.computeBoundingSphere();
 return {geometry,attachments};
}
