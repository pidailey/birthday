import inventory from "./tree-habits.json" with {type:"json"};
import type {Tile} from "./model.ts";

type InventoryRow=[number,string,number[]?];
const records=inventory.tiles as unknown as Record<string,InventoryRow>;
const cache=new WeakMap<Tile,string>();
// Row order is part of the join. A changed pack falls back to the seeded form.
export function treeHabits(tile:Tile){
  const prior=cache.get(tile);if(prior!==undefined)return prior;
  const record=records[tile.id];
  if(!record)return "";
  let h=2166136261;
  for(const row of tile.trees)for(const n of row)h=Math.imul(h^n,16777619);
  const codes=typeof record[1]==="string"&&record[0]===(h>>>0)&&tile.trees.length===record[1].length?record[1]:"";
  cache.set(tile,codes);return codes;
}
// Never use a row mask after a pack is edited or reordered. A mask only
// suppresses illustrative meshes inside a structural volume at stem height.
export function blockedStems(tile:Tile):readonly number[]{
  return treeHabits(tile)?records[tile.id]?.[2]??[]:[];
}
// Illustrative relative crown spread, height and palette group by genus.
const forms:Record<string,readonly [number,number,number]>={
  P:[1.16,1.08,1],Q:[1.13,1.04,5],L:[1.05,1.01,2],G:[.76,1.11,4],
  M:[1.04,.94,6],U:[1.12,1.09,3],T:[.91,.94,1],C:[.66,1.14,7]
};
export function habit(code:string){return forms[code]}
