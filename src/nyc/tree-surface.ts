import type {Tile} from "./model.ts";
import {surfaceIndexes} from "./street-surface-index.ts";

type Ground=(kind:"road"|"walk"|"soil",x:number,z:number)=>number;
const cached=new WeakMap<Tile,ReadonlySet<number>>();
const empty:ReadonlySet<number>=new Set();
/** An omission only where the actual emitted carriageway supports the entire
 * padded stem and no higher-priority walk, park or path touches it. These
 * polygons are derived from the mapped centerlines, not a new curb survey;
 * ambiguous edge trees remain and nothing changes any census coordinates. */
export function verifiedCarriagewayStems(tile:Tile,ground:Ground){
 const s=surfaceIndexes(tile),omitted=new Set<number>();
 for(const [i,[px,pz,dbh]] of tile.trees.entries()){
  const x=px/10,z=pz/10;
  if(!Number.isFinite(x+z+dbh)||!s.road(x,z)||s.walk(x,z)||s.path(x,z)||s.parks(x,z))continue;
  const trunk=Math.min(.48,Math.max(.055,dbh*.0127));
  // Circumscribed octagon: every point in the stem plus 0.50m margin lies
  // inside it, making a near-edge or partly intersecting stem ineligible.
  const r=(trunk+.50)/Math.cos(Math.PI/8);
  const q=Array.from({length:8},(_,k)=>({x:x+r*Math.cos(k*Math.PI/4),z:z+r*Math.sin(k*Math.PI/4)}));
  if(!s.road.containsPolygon(q)||s.walk.touchesPolygon(q)||s.path.touchesPolygon(q)||s.parks.touchesPolygon(q))continue;
  // Demand actual emitted road triangles rather than relying solely on the
  // source polygon. Check the center, radial midpoints and all outer points.
  const samples=[{x,z},...q,...q.map(p=>({x:(p.x+x)/2,z:(p.z+z)/2}))];
  if(!samples.every(p=>{
   const road=ground("road",p.x,p.z),soil=ground("soil",p.x,p.z),walk=ground("walk",p.x,p.z);
   return Number.isFinite(road)&&Number.isFinite(soil)&&!Number.isFinite(walk)&&Math.abs(road-soil-.15)<.04;
  }))continue;
  omitted.add(i);
 }
 cached.set(tile,omitted);
 return omitted;
}
/** Coarse tile construction establishes the rendered support once. Active
 * detail rebuilds reuse those same row ordinals, never focus-dependent. */
export function carriagewayStems(tile:Tile){return cached.get(tile)??empty}
