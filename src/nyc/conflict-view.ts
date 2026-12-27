import * as THREE from "three";
import type {StreetSpace} from "./clearance.ts";

// Development-only markers show the rejected proposals, not physical obstacles.
// One wire batch, capped to the active neighbourhood. Coordinates are city metres.
export class ConflictView{
  private mesh:THREE.InstancedMesh<THREE.SphereGeometry,THREE.MeshBasicMaterial>;
  constructor(parent:THREE.Group){
    this.mesh=new THREE.InstancedMesh(new THREE.SphereGeometry(1,8,5),new THREE.MeshBasicMaterial({
      color:0xff3148,wireframe:true,depthTest:false,depthWrite:false,transparent:true,opacity:.82
    }),128);
    this.mesh.renderOrder=99;this.mesh.name="Rejected city placements";this.mesh.frustumCulled=false;
    this.mesh.count=0;parent.add(this.mesh);
  }
  update(space:StreetSpace,height:(x:number,z:number)=>number|null){
    const matrix=new THREE.Matrix4();let n=0;
    for(const {x,z,r} of space.samples()){
      if(n>=128)break;
      const y=height(x,z);if(y===null)continue;
      this.mesh.setMatrixAt(n++,matrix.makeScale(r,.65,r).setPosition(x,y+.85,z));
    }
    this.mesh.count=n;this.mesh.instanceMatrix.needsUpdate=true;
  }
  dispose(){this.mesh.removeFromParent();this.mesh.geometry.dispose();this.mesh.material.dispose();this.mesh.dispose()}
}
