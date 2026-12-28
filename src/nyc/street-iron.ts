import * as THREE from "three";
import {prepareAlloy} from "./alloy-finish.ts";
import type {XZ} from "./street-surface-detail.ts";

type V=[number,number,number];
const R=.36;
export type CoverPose={x:number;y:number;z:number;radius:number;seed:number;sx:number;sz:number};
// The casting is rigid. If it cannot rest on the actual road, keep the
// former conforming mark instead. The small margin covers polygon chords.
export function supportedCover(p:XZ,radius:number,seed:number,ground:(x:number,z:number)=>number,fit:(ring:XZ[])=>boolean):CoverPose|null{
  if(!Number.isFinite(p.x+p.z+radius+seed)||radius<.29||radius>.43)return null;
  const sample=(dx:number,dz:number)=>ground(p.x+dx,p.z+dz),y=sample(0,0);
  const sx=(sample(radius,0)-sample(-radius,0))/(2*radius),sz=(sample(0,radius)-sample(0,-radius))/(2*radius);
  if(!Number.isFinite(y+sx+sz)||Math.hypot(sx,sz)>.13)return null;
  const n=20,outer=(radius+.003)/Math.cos(Math.PI/n),rim:XZ[]=[];
  for(let i=0;i<n;i++){
    const a=2*Math.PI*i/n;rim.push({x:p.x+outer*Math.cos(a),z:p.z+outer*Math.sin(a)});
  }
  if(!fit(rim))return null;
  for(const k of [.32,.65,1])for(let i=0;i<n;i++){
    const x=radius*k*Math.cos(i*2*Math.PI/n),z=radius*k*Math.sin(i*2*Math.PI/n),h=sample(x,z);
    if(!Number.isFinite(h)||Math.abs(h-(y+sx*x+sz*z))>.0024)return null;
  }
  return {...p,y:y+.0032,sx,sz,radius,seed};
}
// Real millimetre-height displaced cast pattern, no concentric disks placed
// on top of one another. All visible annular surfaces share one template.
export function ironGeometry(mobile:boolean){
  const pos:number[]=[],color:number[]=[],uv:number[]=[];
  const colors=[0x353734,0x4b4c47,0x484944,0x545650,0x464843,0x65685f].map(h=>new THREE.Color(h));
  const tri=(a:V,b:V,c:V,shade:number,dir:V)=>{
    const x=b.map((v,i)=>v-a[i]),t=c.map((v,i)=>v-a[i]);
    const n:V=[x[1]*t[2]-x[2]*t[1],x[2]*t[0]-x[0]*t[2],x[0]*t[1]-x[1]*t[0]];
    if(n[0]*dir[0]+n[1]*dir[1]+n[2]*dir[2]<0)[b,c]=[c,b];
    const face=Math.abs(n[1])>=Math.max(Math.abs(n[0]),Math.abs(n[2]))?0:Math.abs(n[0])>Math.abs(n[2])?1:2;
    const {r,g,b:blue}=colors[shade];
    for(const p of [a,b,c]){pos.push(...p);color.push(r,g,blue);uv.push(face===1?p[2]:p[0],face===0?p[2]:p[1])}
  };
  const count=mobile?20:36;
  const circle=(r:number,y:number,i:number):V=>[r*Math.cos(2*Math.PI*i/count),y,r*Math.sin(2*Math.PI*i/count)];
  // Outer lip, annular seat and recessed separation from the cover.
  const rings:[[number,number],...[number,number][]]=[[1,0],[.979,.004],[.905,.004],[.887,.0015],[.866,.0015],[.853,.005],[.803,.005],[.79,.0036]];
  for(let i=0;i<count;i++){
    const dir:V=[Math.cos(2*Math.PI*(i+.5)/count),0,Math.sin(2*Math.PI*(i+.5)/count)];
    for(let j=0;j<rings.length-1;j++){
      const [r,h]=rings[j],[rr,hh]=rings[j+1],a=circle(R*r,h,i),b=circle(R*r,h,i+1),c=circle(R*rr,hh,i+1),d=circle(R*rr,hh,i);
      const wanted:V=[dir[0]*(hh-h),R*(r-rr),dir[2]*(hh-h)],shade=[1,2,0,0,1,3,2][j];
      tri(a,b,c,shade,wanted);tri(a,c,d,shade,wanted);
    }
    tri(circle(R*.79,.0036,i),circle(R*.79,.0036,i+1),[0,.0036,0],4,[0,1,0]);
  }
  // Staggered truncated lozenges, raised a further 2.3 mm above the lid.
  // Leave the rim and two service-tool lanes clear; never invent lettering.
  const step=mobile?.089:.067;
  for(let row=-4;row<=4;row++)for(let col=-5;col<=5;col++){
    const x=(col+(Math.abs(row)%2)*.5)*step,z=row*step*.77;
    if(Math.hypot(x,z)>R*.79-step*.42||Math.abs(z)<.017&&Math.abs(x)>.14)continue;
    const dx=step*.33,dz=step*.18;
    const ring=(s:number,y:number):V[]=>[[x+dx*s,y,z],[x,y,z+dz*s],[x-dx*s,y,z],[x,y,z-dz*s]];
    const lower=ring(1,.0036),upper=ring(.69,.0059);
    tri(upper[0],upper[1],upper[2],5,[0,1,0]);tri(upper[0],upper[2],upper[3],5,[0,1,0]);
    for(let i=0;i<4;i++){const j=(i+1)%4,dir:V=[0,1,0];tri(lower[i],lower[j],upper[j],3,dir);tri(lower[i],upper[j],upper[i],3,dir)}
  }
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));g.setAttribute("color",new THREE.Float32BufferAttribute(color,3));
  g.computeVertexNormals();g.computeBoundingSphere();return g;
}
export function ironBatch(poses:readonly CoverPose[],m:THREE.MeshStandardMaterial,mobile:boolean){
  if(!poses.length||m?.userData.alloy!=="cast")return null;
  prepareAlloy(m);
  const mesh=new THREE.InstancedMesh(ironGeometry(mobile),m,poses.length);
  const x=new THREE.Vector3(),up=new THREE.Vector3(),z=new THREE.Vector3(),matrix=new THREE.Matrix4(),size=new THREE.Vector3(),tint=new THREE.Color();
  poses.forEach((p,i)=>{
    const a=(p.seed%4096)*Math.PI/2048;
    up.set(-p.sx,1,-p.sz).normalize();x.set(Math.cos(a),p.sx*Math.cos(a)+p.sz*Math.sin(a),Math.sin(a)).normalize();
    z.crossVectors(x,up).normalize();
    matrix.makeBasis(x,up,z).scale(size.set(p.radius/R,1,p.radius/R)).setPosition(p.x,p.y,p.z);
    mesh.setMatrixAt(i,matrix);mesh.setColorAt(i,tint.setScalar(.83+.16*((p.seed%251)/250)));
  });
  mesh.name="Cast utility covers (illustrative)";mesh.receiveShadow=true;
  mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();return mesh;
}
