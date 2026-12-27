// Replacement ownership is an explicit property of the city material
// factories, not inferred from renderer memory counts. Do not dispose a
// borrowed texture just because one material has installed its new maps.
import type {Material,MeshStandardMaterial,Texture} from "three";

type Surface=Material&Pick<MeshStandardMaterial,"map"|"normalMap"|"bumpMap"|"roughnessMap"|"aoMap"|"metalnessMap"|"emissiveMap"|"alphaMap">;
export type SurfaceFallback=Pick<Surface,"map"|"normalMap"|"bumpMap">;
type Ownership="exclusive"|"shared-bump"|"shared";
const deferred=new WeakMap<Material,Set<Texture>>();
const exclusiveStreet=new Set(["closeBark","closeFactory","closeBuff","closeTrim","roof","ground","park","closePlaster","closeWood","closeShutter"]);

export function streetFallbackOwnership(key:string):Ownership{
  // Ashlar/concrete near-PBR clones may still sample closeStone's original
  // diffuse and bump. The driveway bump is borrowed from the walkway.
  return exclusiveStreet.has(key)?"exclusive":key==="driveway"?"shared-bump":"shared";
}

export function surfaceFallback(material:Surface):SurfaceFallback{
  return {map:material.map,normalMap:material.normalMap,bumpMap:material.bumpMap};
}

// Called only after the complete replacement has been published. A texture
// still used in another slot cannot be released. Shared fallbacks remain
// reachable until CityWorld disposes its material inventory exactly once.
export function releaseReplacedSurface(material:Surface,prior:SurfaceFallback,ownership:Ownership){
  const current=new Set([material.map,material.normalMap,material.bumpMap,material.roughnessMap,material.aoMap,
    material.metalnessMap,material.emissiveMap,material.alphaMap]);
  const retained=deferred.get(material)??new Set<Texture>(),exclusive=new Set<Texture>();
  for(const [slot,t] of Object.entries(prior)){
    if(!t||current.has(t))continue;
    if(ownership==="shared"||ownership==="shared-bump"&&slot==="bumpMap")retained.add(t);
    else exclusive.add(t);
  }
  for(const t of exclusive)if(!retained.has(t))t.dispose();
  if(retained.size)deferred.set(material,retained);
}

export function collectDeferredSurfaceFallbacks(material:Material,textures:Set<Texture>){
  for(const t of deferred.get(material)??[])textures.add(t);
  deferred.delete(material);
}
