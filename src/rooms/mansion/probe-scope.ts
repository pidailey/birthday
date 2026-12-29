import type {Material, Mesh, Object3D} from "three";
import type {LightLayer} from "./light-fixtures.ts";

type Scope="estate"|"cinema";
const scopes=new WeakMap<Material,Scope>();
export function probeScope(material?:Material|null){
  return material?scopes.get(material):undefined;
}

// A conditional texture read still consumes a fragment texture binding.
// The basement ends below the foyer field and the screen/pendant fields
// end below grade. Moving and shared materials keep the full spatial test.
export function receivesProbe(scope:Scope|undefined,layer:LightLayer){
  if(!scope||layer==="fixed")return true;
  const upstairs=layer==="bedroom"||layer==="foyerCove";
  return upstairs===(scope==="estate");
}

export function scopeRoomProbes(estate:Object3D,cinema:Object3D,other:readonly Object3D[]){
  const owners=new Map<Material,Scope|null>();
  function visit(root:Object3D,scope:Scope|null){
    root.traverse(object=>{
      const mesh=object as Mesh;
      if(!mesh.isMesh)return;
      for(const material of Array.isArray(mesh.material)?mesh.material:[mesh.material]){
        if(!('isMeshStandardMaterial' in material))continue;
        owners.set(material,owners.has(material)&&owners.get(material)!==scope?null:scope);
      }
    });
  }
  visit(estate,"estate");visit(cinema,"cinema");
  for(const root of other)visit(root,null);
  for(const [material,scope] of owners){
    if(!scope||scopes.has(material))continue;
    scopes.set(material,scope);
    const previous=material.customProgramCacheKey;
    material.customProgramCacheKey=function(){return previous.call(this)+"|probes:"+scope};
    material.needsUpdate=true;
  }
}
