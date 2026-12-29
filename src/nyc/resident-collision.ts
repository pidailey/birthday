import {drainSteps,type StreamSteps} from "./stream-budget.ts";
import {buildingBounds,intersectsBuilding,tileOrigin,type BuildingCollision,type Tile} from "./model.ts";

const COLLISION_CELL=24;
export type ResidentCollision={
  origin:{x:number;z:number};
  collision:Map<string,BuildingCollision[]>;
  surfaces:BuildingCollision[];
  extent:BuildingCollision["bounds"];
};

/** Preserve the exact tile-local buckets, padding and candidate order. Cache
 * the origin once and avoid a duplicate flattened bucket array when loading. */
export function buildResidentCollision(tile:Tile,origin=tileOrigin(tile.id)):ResidentCollision{return drainSteps(residentCollisionSteps(tile,origin))}
export function* residentCollisionSteps(tile:Tile,origin=tileOrigin(tile.id)):StreamSteps<ResidentCollision>{
  const collision=new Map<string,BuildingCollision[]>();
  const extent={x1:Infinity,z1:Infinity,x2:-Infinity,z2:-Infinity};
  for(const b of tile.b){
    yield;
    const poly=b[5],bounds=buildingBounds(poly),v={poly,bounds};
    extent.x1=Math.min(extent.x1,bounds.x1);extent.z1=Math.min(extent.z1,bounds.z1);
    extent.x2=Math.max(extent.x2,bounds.x2);extent.z2=Math.max(extent.z2,bounds.z2);
    for(let x=Math.floor((bounds.x1-.5)/COLLISION_CELL);x<=Math.floor((bounds.x2+.5)/COLLISION_CELL);x++)
      for(let z=Math.floor((bounds.z1-.5)/COLLISION_CELL);z<=Math.floor((bounds.z2+.5)/COLLISION_CELL);z++){
        const k=x+","+z,a=collision.get(k)??[];a.push(v);collision.set(k,a);
      }
  }
  const unique=new Set<BuildingCollision>();
  for(const bucket of collision.values()){yield;for(const surface of bucket)unique.add(surface)}
  return {origin,collision,extent,surfaces:[...unique]};
}
export function residentCollisionHit(entry:ResidentCollision,x:number,z:number){
  const lx=x-entry.origin.x,lz=z-entry.origin.z;
  const bucket=entry.collision.get(Math.floor(lx/COLLISION_CELL)+","+Math.floor(lz/COLLISION_CELL));
  return bucket?.some(b=>intersectsBuilding(b,lx,lz))??false;
}
