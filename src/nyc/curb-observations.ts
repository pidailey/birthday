import data from "./curb-observations.json" with {type:"json"};
import type {Tile} from "./model.ts";
type Row=[number,number,number,number,number,number,number];
type Inventory=[number,string[],Row[]];
export type CurbObservation={a:number;b:number;source:string};
const tiles=data.tiles as unknown as Record<string,Inventory>;
const cache=new WeakMap<Tile,Map<string,CurbObservation>>();
const key=(c:number,j:number,side:number,i:number)=>[c,j,side,i].join(",");
export function centerlineSignature(tile:Tile){
  let hash=2166136261;
  for(const b of new TextEncoder().encode(JSON.stringify(tile.centers)))hash=Math.imul(hash^b,16777619);
  return hash>>>0;
}
// Immutable atlas hints match the current ordered source centerline rows.
// A stale row cannot affect geometry. The game still validates every actual
// road/walk surface and all exclusions before using the normal offsets.
export function curbObservation(tile:Tile,c:number,j:number,side:number,i:number){
  let index=cache.get(tile);
  if(!index){
    index=new Map();cache.set(tile,index);
    const t=tiles[tile.id];
    if(t&&data.schema===1&&centerlineSignature(tile)===t[0])for(const [c,j,side,i,a,b,k] of t[2]){
      if(![c,j,side,i,a,b,k].every(Number.isInteger)||c<0||j<2||j%2||i<0||Math.abs(side)!==1||Math.abs(a)>30||Math.abs(b)>30||!t[1][k])continue;
      index.set(key(c,j,side,i),{a:a/100,b:b/100,source:t[1][k]});
    }
  }
  return index.get(key(c,j,side,i));
}
