import * as THREE from "three";
import {CITY_SITE,estateToCity} from "./site.ts";
import {GATE_APPROACH} from "./gate-transition.ts";
export function createGateApproachMesh(material:THREE.Material){
  const mesh=new THREE.Mesh(new THREE.BoxGeometry(GATE_APPROACH.x2-GATE_APPROACH.x1,1.5,GATE_APPROACH.z2-GATE_APPROACH.z1,1,1,28),material);
  mesh.position.set(0,-.75,(GATE_APPROACH.z1+GATE_APPROACH.z2)/2-5);mesh.name="Fictional gradual gate approach";return mesh;
}
// Apply the same collision surface to the segmented ramp mesh once the
// actual neighbouring terrain tile is resident. No source grid is altered.
export function shapeGateApproach(root:THREE.Group,height:(x:number,z:number)=>number|null){
  const ramp=root.getObjectByName("Fictional gradual gate approach") as THREE.Mesh|undefined;
  if(!ramp)return;
  const pos=ramp.geometry.getAttribute("position");
  for(let i=0;i<pos.count;i++){
    if(pos.getY(i)<=0)continue;
    const p=estateToCity(18+ramp.position.x+pos.getX(i),5+ramp.position.z+pos.getZ(i));
    const y=height(p.x,p.z);if(y!==null)pos.setY(i,.75+y-CITY_SITE.y);
  }
  pos.needsUpdate=true;ramp.geometry.computeVertexNormals();ramp.geometry.computeBoundingBox();ramp.geometry.computeBoundingSphere();
}
