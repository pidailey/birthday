import * as THREE from "three";
import type {Manifest} from "./model.ts";
import {empireSkylineProxy} from "./empire-skyline.ts";

type Span={start:number;rows:Manifest["skyline"][string];hidden:boolean};
export class SkylineResidency {
  private readonly spans=new Map<string,Span>();
  private readonly obj=new THREE.Object3D();
  private readonly mesh:THREE.InstancedMesh;
  private readonly empire?:THREE.Mesh;
  constructor(mesh:THREE.InstancedMesh,skyline:Manifest["skyline"],loaded:ReadonlySet<string>){
    this.mesh=mesh;
    const material=Array.isArray(mesh.material)?mesh.material[0]:mesh.material;
    this.empire=empireSkylineProxy(skyline,material);
    if(this.empire){mesh.add(this.empire);mesh.addEventListener("dispose",()=>{this.empire?.geometry.dispose();this.empire?.removeFromParent()})}
    let start=0;
    for(const [id,rows] of Object.entries(skyline)){
      const span={start,rows,hidden:loaded.has(id)};
      this.spans.set(id,span);this.fill(id,span);start+=rows.length;
    }
    mesh.instanceMatrix.needsUpdate=true;
  }
  private fill(id:string,span:Span){
    const {obj,mesh}=this;
    let i=span.start;
    for(const [x,z,w,d,h,base] of span.rows){
      obj.position.set(x/10,(base+h/2)/10,z/10);
      if(span.hidden||this.empire&&id==="10,1"&&i-span.start===25)obj.scale.set(0,0,0);else obj.scale.set(w/10,h/10,d/10);
      obj.updateMatrix();mesh.setMatrixAt(i++,obj.matrix);
    }
    if(this.empire&&id==="10,1")this.empire.visible=!span.hidden;
  }
  setLoaded(id:string,loaded:boolean){
    const span=this.spans.get(id);
    if(!span||span.hidden===loaded||!span.rows.length)return;
    span.hidden=loaded;this.fill(id,span);
    // Attribute ranges are component offsets/counts, not bytes or instances.
    // Both renderer backends consume/clear ranges after upload; leave pending
    // ranges intact so multiple residency changes before a draw are retained.
    this.mesh.instanceMatrix.addUpdateRange(span.start*16,span.rows.length*16);
    this.mesh.instanceMatrix.needsUpdate=true;
  }
}
