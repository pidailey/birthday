import type {Building,Tile} from "./model.ts";
import {cityToEstate} from "./site.ts";
import {GATE_APPROACH} from "./approach.ts";

// Exact known malformed fragment of BIN1011845 at the *fictional* parcel
// clipping seam in tile 7,4. Ring edges 1 and 3 self-intersect. The dangling
// point [1988,2155] lies in the gate lane; the original point [2010,2150]
// is 3.75 cm from the intersection. Remove only the known spike from the
// derived rendering/collision projection. Raw map tuples, source hashes,
// other fragment, measured roofs and accepted recipes are not modified.
const ORIGINAL="[240,52,1896,1011845,0,[[2074,2163,2069,2138,1988,2155,2010,2150,2015,2174]]]";
const REPAIRED="[240,52,1896,1011845,0,[[2074,2163,2069,2138,2010,2150,2015,2174]]]";
export function isRawEstateSeamPart(tile:Tile,b:Building){return tile.id==="7,4"&&b[3]===1011845&&JSON.stringify(b)===ORIGINAL}
/** The visual owner can use only the exact existing collision projection,
 * with no administrative recipe borrowed from the malformed raw tuple. */
export function isRepairedEstateSeamPart(tile:Tile,b:Building){
  return tile.id==="7,4"&&b[3]===1011845&&JSON.stringify(b)===REPAIRED&&tile.b.filter(v=>JSON.stringify(v)===ORIGINAL).length===1;
}
export function projectEstateSeam(tile:Tile):Tile{
  if(tile.id!=="7,4")return tile;
  const matches=tile.b.filter(b=>JSON.stringify(b)===ORIGINAL);
  if(matches.length!==1)return tile;
  const source=matches[0],repaired:Building=[source[0],source[1],source[2],source[3],source[4],[[2074,2163,2069,2138,2010,2150,2015,2174]]];
  // Unchanged tuple objects retain their identity, including the 3 measured
  // roof patches and all qualified detail recipes; only the repaired ring
  // intentionally has no exact original recipe.
  return {...tile,b:tile.b.map(b=>b===source?repaired:b)};
}

type Point=[number,number,number];
const area=(a:Point,b:Point,c:Point)=>Math.abs((b[0]-a[0])*(c[2]-a[2])-(b[2]-a[2])*(c[0]-a[0]));
// Subtract only the authored gate apron from emitted terrain/surface
// triangles. This prevents the higher surveyed ground and illustrative
// sidewalk lip from hiding the lower ramp. Preserve all geometry outside
// the narrow fictional rectangle, including interpolated edge elevations.
export function cutGateApproach(tileId:string,triangle:[Point,Point,Point]):[Point,Point,Point][]{
  if(tileId!=="7,4")return [triangle];
  const origin={x:3584,z:2048},a=GATE_APPROACH;
  const signed=[
    (p:Point)=>cityToEstate(origin.x+p[0],origin.z+p[2]).x-a.x1,
    (p:Point)=>a.x2-cityToEstate(origin.x+p[0],origin.z+p[2]).x,
    (p:Point)=>cityToEstate(origin.x+p[0],origin.z+p[2]).z-a.z1,
    (p:Point)=>a.z2-cityToEstate(origin.x+p[0],origin.z+p[2]).z
  ];
  if(signed.some(f=>triangle.every(p=>f(p)<-1e-9)))return [triangle];
  const clip=(poly:Point[],distance:(p:Point)=>number)=>{
    const out:Point[]=[];
    for(let i=0;i<poly.length;i++){
      const p=poly[i],q=poly[(i+1)%poly.length],dp=distance(p),dq=distance(q);
      if(dp>=0)out.push(p);
      if((dp>=0)!==(dq>=0)){
        const t=dp/(dp-dq);
        out.push([p[0]+(q[0]-p[0])*t,p[1]+(q[1]-p[1])*t,p[2]+(q[2]-p[2])*t]);
      }
    }
    return out;
  };
  let inside:Point[]=triangle;
  const out:[Point,Point,Point][]=[];
  for(const f of signed){
    const exterior=clip(inside,p=>-f(p));
    for(let i=2;i<exterior.length;i++)if(area(exterior[0],exterior[i-1],exterior[i])>1e-8)out.push([exterior[0],exterior[i-1],exterior[i]]);
    inside=clip(inside,f);
    if(inside.length<3)break;
  }
  return out;
}
