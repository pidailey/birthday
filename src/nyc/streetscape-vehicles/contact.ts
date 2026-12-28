import * as THREE from "three";
import {toWorld,type VehicleBox,type Point} from "./collision.ts";

// Sample the emitted asphalt inside the validated parking box at admission.
// The result retains no reference to the road index or the owning tile.
const axis=[-1,-.76,0,.76,1];
const fade=[0,.82,1,.82,0];
export function roadContact(box:VehicleBox,origin:Point,road:(x:number,z:number)=>number|null,plane:{y:number;sx:number;sz:number}){
 const points:number[]=[];
 for(const v of axis)for(const u of axis){
  const x=u*box.halfWidth,z=v*box.halfLength,p=toWorld(box,{x,z});
  const y=road(p.x,p.z);
  if(y===null||!Number.isFinite(y)||Math.abs(y-plane.y-plane.sx*x-plane.sz*z)>.035)return;
  points.push(p.x+origin.x,y+.008,p.z+origin.z);
 }
 return new Float32Array(points);
}
export function contactBatch(fleet:readonly {contact?:Float32Array}[],material:THREE.MeshBasicMaterial){
 const positions:number[]=[],colors:number[]=[],indices:number[]=[];
 for(const {contact} of fleet){
  if(!contact)continue;
  const base=positions.length/3;
  positions.push(...contact);
  for(let z=0;z<5;z++)for(let x=0;x<5;x++){
   const k=base+z*5+x;
   colors.push(.006,.007,.009,.85*fade[x]*fade[z]);
   if(x<4&&z<4)indices.push(k,k+5,k+1,k+1,k+5,k+6);
  }
 }
 if(!positions.length)return;
 const g=new THREE.BufferGeometry();
 g.setAttribute("position",new THREE.Float32BufferAttribute(positions,3));
 g.setAttribute("color",new THREE.Float32BufferAttribute(colors,4));
 g.setIndex(indices);g.computeBoundingSphere();
 const mesh=new THREE.Mesh(g,material);
 mesh.name="Parked vehicle ground contact";
 return mesh;
}
