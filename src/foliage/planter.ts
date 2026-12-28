import {BufferGeometry,Color,Float32BufferAttribute,InstancedMesh,Object3D} from "three";
import {planterBladeMaps} from "./blade-optics.ts";
import {cutoutLeafMaterial} from "./material.ts";

// Preserve the two L1 pot and collision centers in the original room frame.
export const L1_PLANTERS=[[-3.45,-3.4],[3.45,-3.4]] as const;
function bladeGeometry(){
 const p:number[]=[],uv:number[]=[],idx:number[]=[];
 const cols=4,rows=8;
 for(let y=0;y<=rows;y++)for(let x=0;x<=cols;x++){
  const u=x/cols,t=y/rows,s=2*u-1;
  // The central midrib cups the blade transversely, while the distal
  // blade curls back. Keep all cards rooted at y=0 before instancing.
  p.push(s,t-.12*t**3,(.19*(1-s*s)*Math.sin(Math.PI*t)+.46*t*t)*Math.min(1,t*10));
  uv.push(u,t);
  if(y<rows&&x<cols){const i=y*(cols+1)+x;idx.push(i,i+1,i+cols+1,i+1,i+cols+2,i+cols+1);}
 }
 const g=new BufferGeometry();g.setAttribute("position",new Float32BufferAttribute(p,3));
 g.setAttribute("uv",new Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();return g;
}
export function buildPlanterFoliage(originX:number,originZ:number,random:()=>number){
 const leaves=new InstancedMesh(bladeGeometry(),cutoutLeafMaterial(planterBladeMaps(),.46,.56),L1_PLANTERS.length*11);
 const o=new Object3D(),tint=new Color();let cursor=0;
 for(const [x,z] of L1_PLANTERS){
  for(let i=0;i<11;i++){
   // Exactly one RNG sample per former leaf. Nothing after the planters
   // (including the original balcony fairy lights) changes its seed sequence.
   const h=random(),a=i*2.4,r=.012+.015*(i%3),tip=i%4;
   o.position.set(x+r*Math.sin(a),.298+.005*tip,z+r*Math.cos(a));
   o.rotation.set(.43+.12*tip+h*.19,a,(h-.5)*.23,"YXZ");
   o.scale.set(.083+.009*(i%3),.39+.12*h+.045*(3-tip),.090);
   o.updateMatrix();leaves.setMatrixAt(cursor,o.matrix);
   leaves.setColorAt(cursor++,tint.setRGB(.84+.17*h,.90+.10*h,.84+.13*h));
  }
 }
 leaves.name="L1 planter leaves";leaves.position.set(originX,0,originZ);
 leaves.instanceMatrix.needsUpdate=true;leaves.instanceColor!.needsUpdate=true;leaves.computeBoundingSphere();
 leaves.receiveShadow=true;leaves.castShadow=true;return leaves;
}
