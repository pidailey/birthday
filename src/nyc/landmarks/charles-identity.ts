import type {Building,Tile} from "../model.ts";

// LPC LP-2211 describes only the Charles Street house. The rear carriage
// house has the same billing lot but a different BIN, footprint and frontage.
export const CHARLES_TILE="7,4";
export const CHARLES_BIN=1078317;
export const CHARLES_PART=561;
export const CHARLES_EDGE=3;
export const CHARLES_TUPLE="[118,37,1901,1078317,0,[[705,2451,668,2288,734,2273,771,2436]]]";
export const CHARLES_MEMBER_SHA="20ab9d9840bb7c92f3ab39b1aa4575b212bfc50a7c23922262e0497a0302a4a8";

export function charlesPart(tile:Tile,b:Building){
  return tile.id===CHARLES_TILE&&b[3]===CHARLES_BIN&&tile.b[CHARLES_PART]===b&&
    JSON.stringify(b)===CHARLES_TUPLE&&tile.b.filter(v=>v[3]===CHARLES_BIN).length===1;
}
export function charlesFrontage(tile:Tile,b:Building,edge:number){
  return edge===CHARLES_EDGE&&charlesPart(tile,b);
}
