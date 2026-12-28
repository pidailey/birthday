import {Sphere,Vector3,type InstancedMesh,type Mesh,type Raycaster} from "three";

type Bound={generation:number;sphere:Sphere;distance:number;valid:boolean};

// A pick tests several directions, and its receiver/terrain meshes can
// overlap. Transform each mesh's bound only once per pick; the ray's current
// far plane still gates every intersection. Weak keys retire with the mesh.
export function createPlanarPickBounds(){
 const pool=new WeakMap<Mesh,Bound>(),eye=new Vector3();let generation=0;
 return {
  begin(origin:Vector3){eye.copy(origin);generation++},
  intersects(mesh:Mesh,ray:Raycaster){
   let b=pool.get(mesh);
   if(!b){b={generation:-1,sphere:new Sphere(),distance:Infinity,valid:false};pool.set(mesh,b)}
   if(b.generation!==generation){
    b.generation=generation;const inst=mesh as InstancedMesh;
    let local:Sphere|null;
    if(inst.isInstancedMesh){if(!inst.boundingSphere)inst.computeBoundingSphere();local=inst.boundingSphere}
    else{if(!mesh.geometry.boundingSphere)mesh.geometry.computeBoundingSphere();local=mesh.geometry.boundingSphere}
    b.valid=!!local;
    if(local){b.sphere.copy(local).applyMatrix4(mesh.matrixWorld);b.distance=b.sphere.distanceToPoint(eye)}
   }
   return b.valid&&b.distance<=ray.far&&ray.ray.intersectsSphere(b.sphere);
  },
 };
}
