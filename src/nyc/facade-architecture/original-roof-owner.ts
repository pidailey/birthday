// Same deterministic roof identity for the compiler, resident mesh and all
// facade paths. Geometry-only profile intentionally excludes optional recipe
// arrival order: a late sidecar cannot move an already resident roof seam.
import type {Building} from "../model.ts";
import {cityBuildingProfile} from "./city-building-profile.ts";
import {originalRoofPlan,type RoofOwner} from "./original-roof-profile.ts";
const wallTops=new WeakMap<Building,number|null>();
export function residentOriginalRoof(b:Building,owner:RoofOwner){
  const plan=originalRoofPlan(b,cityBuildingProfile(b),owner);
  wallTops.set(b,plan?.wallTop??null);
  return plan;
}
export function originalRoofWallTop(b:Building){
  // Do not clip a facade before the complete roof family has been selected
  // by the actual resident mesh owner. Standalone probes/legacy paths that
  // were never given a generated cap retain all original rows and geometry.
  return wallTops.get(b)??undefined;
}
