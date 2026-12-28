import * as THREE from "three";
import {empireFarSource} from "./historical-crown.ts";
import type {Manifest} from "./model.ts";

const ROW=[56279,6717,1573,1121,3776,152];
export function exactEmpireSkylineRow(skyline:Manifest["skyline"]):boolean{
  const actual=skyline["10,1"]?.[25];return !!actual&&actual.length===ROW.length&&ROW.every((v,i)=>actual[i]===v);
}
/** Render-only source-backed landmark proxy while the normal packed HLOD
 * has not arrived. The exact same historic upper geometry and lower wall
 * splice are used at medium and resident distances. */
export function empireSkylineProxy(skyline:Manifest["skyline"],material:THREE.Material):THREE.Mesh|undefined{
  const s=empireFarSource(),r=s?.originalRing;
  if(!s||!r||!exactEmpireSkylineRow(skyline))return;
  const vertices:number[]=s.vertices.flat(),indices:number[]=s.triangles.flat(),n=s.vertices.length,count=r.length/2;
  for(let i=0;i<count;i++){
    const x=r[i*2]/10,z=r[i*2+1]/10;
    vertices.push(x,14.4,z,x,s.wallTop,z);
    const a=n+i*2,b=n+((i+1)%count)*2;
    indices.push(a,b+1,b,a,a+1,b+1);
  }
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(vertices,3));g.setIndex(indices);g.computeVertexNormals();g.computeBoundingSphere();
  const mesh=new THREE.Mesh(g,material);mesh.name="Empire State historical silhouette fallback";
  mesh.position.set(5120,0,512);return mesh;
}
