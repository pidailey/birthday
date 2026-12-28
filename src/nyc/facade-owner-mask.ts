import * as THREE from "three";
import type {Building} from "./model.ts";

export type FacadeOwnerRange={readonly owner:Building;readonly start:number;readonly count:number};
type Carrier={ranges:readonly FacadeOwnerRange[];capacity:number;baseVisible:boolean;index?:THREE.BufferAttribute};
const registered=new WeakMap<THREE.Mesh,Carrier>();
const current=new WeakMap<THREE.Group,ReadonlySet<Building>>();
/** The previous nonindexed wall/cornice attributes are retained byte-for-byte.
 * Only complete owners' triangle ranges may be hidden. Ground, roofs,
 * measured/historical upper source geometry and collision have no ranges. */
export function registerFacadeOwnerRanges(mesh:THREE.Mesh,ranges:readonly FacadeOwnerRange[]){
  if(!ranges.length)return;
  const capacity=mesh.geometry.getAttribute("position").count;
  let next=0;
  for(const r of ranges){
    if(!Number.isSafeInteger(r.start)||!Number.isSafeInteger(r.count)||r.start<next||r.count<=0||
      r.start%3||r.count%3||r.start+r.count>capacity)throw Error("Invalid facade owner range.");
    next=r.start+r.count;
  }
  if(mesh.geometry.index)throw Error("Facade fallback must start nonindexed.");
  registered.set(mesh,{ranges:[...ranges],capacity,baseVisible:mesh.visible});
}
export function facadeOwnerRanges(mesh:THREE.Mesh){return registered.get(mesh)?.ranges??[]}
export function maskableFacadeOwner(root:THREE.Group,owner:Building){
  return root.children.some(o=>o instanceof THREE.Mesh&&registered.get(o)?.ranges.some(r=>r.owner===owner));
}
export function facadeOwners(root:THREE.Group){return current.get(root)??new Set<Building>()}
function equal(a:ReadonlySet<Building>,b:ReadonlySet<Building>){return a.size===b.size&&[...a].every(x=>b.has(x))}
export function setFacadeOwners(root:THREE.Group,owners:ReadonlySet<Building>){
  const previous=facadeOwners(root);
  if(equal(previous,owners))return;
  if([...owners].some(b=>!maskableFacadeOwner(root,b)))throw Error("Generated facade lacks exact original owner.");
  // Preflight and allocate all required index carriers before changing any draw.
  const work:{mesh:THREE.Mesh;carrier:Carrier;skip:readonly FacadeOwnerRange[]}[]=[];
  for(const child of root.children){
    if(!(child instanceof THREE.Mesh))continue;
    const carrier=registered.get(child);if(!carrier||!carrier.ranges.some(r=>owners.has(r.owner)!==previous.has(r.owner)))continue;
    const skip=carrier.ranges.filter(r=>owners.has(r.owner));
    if(!skip.length&&!carrier.index)continue;
    if(!carrier.index){
      const index=new THREE.BufferAttribute(carrier.capacity<=65535?new Uint16Array(carrier.capacity):new Uint32Array(carrier.capacity),1);
      index.setUsage(THREE.DynamicDrawUsage);carrier.index=index;
    }
    work.push({mesh:child,carrier,skip});
  }
  for(const {mesh,carrier,skip} of work){
    const index=carrier.index!,array=index.array;
    let src=0,out=0;
    for(const r of skip){while(src<r.start)array[out++]=src++;src=r.start+r.count}
    while(src<carrier.capacity)array[out++]=src++;
    // r187 BufferAttribute.count is stored as a mutable own numeric field.
    // Keep GPU buffer capacity unchanged across every version, but set BOTH
    // count and drawRange to the compact index length. The resident photo
    // snapshot/StaticGeometryGenerator iterates count (not only drawRange).
    (index as unknown as {count:number}).count=out;
    if(mesh.geometry.index!==index)mesh.geometry.setIndex(index);
    mesh.geometry.setDrawRange(0,out);mesh.visible=carrier.baseVisible&&out>0;index.needsUpdate=true;
  }
  current.set(root,new Set(owners));
}
