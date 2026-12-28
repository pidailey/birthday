import * as THREE from "three";
import {propertyPavingRects,propertyFoundationRects,type SurfaceRect} from "./property-surfaces.ts";

function slab(r:SurfaceRect,depth:number,y:number,name:string,material:THREE.Material){
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(r.x2-r.x1,depth,r.z2-r.z1),material);
  mesh.position.set((r.x1+r.x2)/2-18,y,(r.z1+r.z2)/2-5);
  mesh.name=name;
  return mesh;
}
export function createPropertySlabs(material:THREE.Material){
  const foundations=propertyFoundationRects().map(r=>slab(r,.2,-.16,"Custom parcel continuous foundation",material));
  const paving=propertyPavingRects().map(r=>slab(r,1.5,-.75,"Custom urban parcel paving",material));
  return {foundations,paving};
}
