import {charlesPart} from "../landmarks/charles-identity.ts";
import data from "./storefront-index.json" with {type:"json"};
import type {Building,Tile} from "../model.ts";
import type {TileDetail} from "../detail-sidecars.ts";
import {projectEstateSeam} from "../estate-seam.ts";
import {shopIndex} from "./frontage.ts";
import {electStorefronts,storefrontGeometryKey} from "./storefront-pick.ts";

export type StorefrontIdentity={edgeIndex:number;business:number;bin:number;fallback:boolean};
type Descriptor={count:number;key:number;byPart:Map<number,StorefrontIdentity>};
const cache=new Map<string,Descriptor>(),encoded:Readonly<Record<string,string>>=data.tiles;
function archive(id:string){
  let entry=cache.get(id);if(entry)return entry;
  if(!Object.hasOwn(encoded,id))return;
  const bytes=atob(encoded[id]);let at=0;
  const take=()=>{if(at>=bytes.length)throw Error("Truncated storefront index.");return bytes.charCodeAt(at++)};
  const uint=()=>{let n=0;for(let k=0;k<5;k++){const v=take();n+=(v&127)*2**(7*k);if(v<128)return n}throw Error("Invalid storefront index.")};
  const count=uint(),key=(take()|(take()<<8)|(take()<<16)|(take()<<24))>>>0,byPart=new Map<number,StorefrontIdentity>();
  for(let part=0,bin=0;at<bytes.length;){
    part+=uint();const d=uint();bin+=d%2?-(d+1)/2:d/2;const flag=uint();
    if(part>=count||byPart.has(part)||bin<=0)throw Error("Invalid storefront owner.");
    byPart.set(part,{edgeIndex:Math.floor(flag/2),bin,business:shopIndex(bin),fallback:flag%2===0});
  }
  entry={count,key,byPart};if(cache.size>=16)cache.delete(cache.keys().next().value!);
  cache.set(id,entry);return entry;
}
// Only for the pinned NYH2 part order. Resident callers verify actual tuples
// and street geometry below; an altered or fabricated tile does not inherit
// source metadata merely because it happens to use the same tile ID or BIN.
export function storefrontAt(tileId:string,partIndex:number){return archive(tileId)?.byPart.get(partIndex)}
type Resolved={source:boolean;detail:TileDetail|undefined;byBuilding:Map<Building,StorefrontIdentity>};
const resolved=new WeakMap<Tile,Resolved>();
function resolve(tile:Tile,detail?:TileDetail):Resolved {
  const prev=resolved.get(tile);if(prev&&(prev.source||prev.detail===detail))return prev;
  const d=archive(tile.id),byBuilding=new Map<Building,StorefrontIdentity>();
  let checked=tile,source=!!d&&d.count===tile.b.length&&d.key===storefrontGeometryKey(tile);
  // Tools may hold the exact raw pre-projection estate tile. Keep verified
  // identities on unchanged tuple objects only; never borrow an illustrated
  // edge from the replaced, self-intersecting fragment.
  if(!source&&d&&d.count===tile.b.length&&tile.id==="7,4"){
    checked=projectEstateSeam(tile);
    source=checked!==tile&&d.key===storefrontGeometryKey(checked);
  }
  if(source&&d){
    for(const [i,p] of d.byPart){const b=tile.b[i];if(checked.b[i]===b&&b?.[3]===p.bin&&b[5][0]&&p.edgeIndex*2<b[5][0].length)byBuilding.set(b,p)}
  }else{
    for(const p of electStorefronts(tile,detail))byBuilding.set(tile.b[p.part],{edgeIndex:p.edge,bin:p.bin,business:shopIndex(p.bin),fallback:p.fallback});
  }
  const result={source,detail:source?undefined:detail,byBuilding};resolved.set(tile,result);return result;
}
export function primaryStorefront(tile:Tile,building:Building,detail?:TileDetail){return charlesPart(tile,building)?undefined:resolve(tile,detail).byBuilding.get(building)}
