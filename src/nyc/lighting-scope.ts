import type {Object3D} from "three";

// Shader setup only. A street can be below the estate floor or occupy the
// coordinates of a detached pavilion. Camera location cannot disambiguate it.
const roots=new WeakSet<Object3D>();
export function markCityExterior(root:Object3D){roots.add(root)}
export function isCityExterior(object:Object3D){
  for(let node:Object3D|null=object;node;node=node.parent)if(roots.has(node))return true;
  return false;
}
