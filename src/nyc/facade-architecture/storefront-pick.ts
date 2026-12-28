import type {Building,Tile} from "../model.ts";
import {appearance} from "../model.ts";
import type {TileDetail,DetailRecipe} from "../detail-sidecars.ts";
import {facadeRandom,qualifiedEdgeRecipe} from "./plan.ts";
import {frontageStreet} from "./frontage.ts";
import {historicalCrownFor} from "../historical-crown.ts";

// Original street-level archetypes keyed to a mapped building, not a
// reconstruction of its actual entrance, tenant or historic appearance.
export function streetLevelPlan(b:Building,length:number,columns:number,edgeIndex:number,recipe?:DetailRecipe){
  const [,,,id]=b,glass=appearance(b).material==="glass",wide=length>=5.4&&columns>=2;
  const roll=(salt:number)=>facadeRandom(id,edgeIndex,salt);
  // Keep most unknown lots residential. Verified land use takes precedence
  // and the mapped street direction is checked before signs are emitted.
  const kind:"residential"|"storefront"|"lobby"=recipe?(
    recipe.profile==="commercial"||recipe.profile==="mixed"?wide?"storefront":"lobby":
    recipe.profile==="elevator"||recipe.profile==="civic"||recipe.profile==="industrial"||recipe.profile==="utility"?"lobby":"residential"
  ):glass?"lobby":wide&&roll(113)>.77?"storefront":"residential";
  const entrance=length>=3.1&&columns>0?Math.min(columns-1,Math.floor(columns*(.27+.46*roll(117)))):-1;
  const plinth=kind==="residential"?.33+.20*roll(129):kind==="storefront"?.24:.13;
  return {kind,entrance,plinth};
}
export type StorefrontPick={part:number;edge:number;bin:number;fallback:boolean;length:number};

// Elect a source edge, never a camera-facing subset. One business per mapped
// ID. Preserve the original illustrative street frontage first, then retain
// qualified-only stores as a second source. A parcel-use hint is not a
// survey of the pictured tenant. Exact ties keep immutable part/ring order.
export function electStorefronts(tile:Tile,detail?:TileDetail){
  const best=new Map<number,StorefrontPick>();
  for(const [part,b] of tile.b.entries()){
    const [h,base,,bin,approx,poly]=b,ring=poly[0];
    if(h<35||!Number.isFinite(base)||approx||!ring||ring.length<6||historicalCrownFor(tile,b)?.wholeSource)continue;
    let area=0;
    for(let i=0;i<ring.length;i+=2){const j=(i+2)%ring.length;area+=ring[i]*ring[j+1]-ring[j]*ring[i+1]}
    const sign=area>0?1:-1;
    for(let i=0;i<ring.length;i+=2){
      const j=(i+2)%ring.length,ax=ring[i]/10,az=ring[i+1]/10,dx=ring[j]/10-ax,dz=ring[j+1]/10-az,length=Math.hypot(dx,dz);
      // At >=5.4 m every unqualified architecture module has >=2 columns.
      if(length<5.4||length>120)continue;
      const edge=i/2,prior=best.get(bin),fallback=streetLevelPlan(b,length,2,edge).kind==="storefront";
      if(prior&&(prior.fallback&&!fallback||prior.fallback===fallback&&prior.length>=length))continue;
      if(!fallback){
        const recipe=qualifiedEdgeRecipe(b,length,edge,detail?.recipes.get(b));
        if(!recipe||streetLevelPlan(b,length,recipe.bays[edge],edge,recipe).kind!=="storefront")continue;
      }
      if(!frontageStreet({ax,az,tx:dx/length,tz:dz/length,nx:sign*dz/length,nz:-sign*dx/length,length},tile.centers))continue;
      best.set(bin,{part,edge,bin,fallback,length});
    }
  }
  return [...best.values()].sort((a,b)=>a.part-b.part);
}

// Cheap version guard for derived visual data (not a security digest). The
// generator separately validates every source tuple with the pinned SHA-256.
export function storefrontGeometryKey(tile:Tile){
  let v=2166136261;
  const mix=(n:number)=>{v=Math.imul(v^(n|0),16777619)};
  mix(tile.b.length);
  for(const b of tile.b){
    for(let i=0;i<5;i++)mix(b[i] as number);
    mix(b[5].length);for(const ring of b[5]){mix(ring.length);for(const n of ring)mix(n)}
  }
  mix(tile.centers?.length??0);
  for(const [name,kind,width,line] of tile.centers??[]){
    mix(name.length);for(let i=0;i<name.length;i++)mix(name.charCodeAt(i));
    mix(kind);mix(width);mix(line.length);for(const n of line)mix(n);
  }
  return v>>>0;
}
