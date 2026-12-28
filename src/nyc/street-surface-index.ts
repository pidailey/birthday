import {buildingBounds,insideRing,type Poly,type Ring,type Tile} from "./model.ts";
import {insideMetricRing,ringEdges,segmentsTouch,type XZ} from "./spatial-geometry.ts";
// Exact spatial acceleration for this local street-detail builder. Neither the
// stored polygons nor the existing parity rule are altered. Long rings index
// edges by northing; candidate polygons index their original bounding boxes.
const CELL=16,ROW=80;
type EdgeRows={ring:Ring;rows:Map<number,number[]>|null};
type Bounds={x1:number;z1:number;x2:number;z2:number};
type PolygonEntry=Bounds & {rings:EdgeRows[]};
function footprintBounds(poly:readonly XZ[]):Bounds{
  let x1=Infinity,z1=Infinity,x2=-Infinity,z2=-Infinity;
  for(const p of poly){x1=Math.min(x1,p.x);x2=Math.max(x2,p.x);z1=Math.min(z1,p.z);z2=Math.max(z2,p.z)}
  return {x1,z1,x2,z2};
}
function edgeRows(ring:Ring):EdgeRows{
  if(ring.length<=48)return {ring,rows:null};
  const rows=new Map<number,number[]>();
  for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2){
    const lo=Math.floor(Math.min(ring[i+1],ring[j+1])/ROW),hi=Math.floor(Math.max(ring[i+1],ring[j+1])/ROW);
    for(let k=lo;k<=hi;k++){let a=rows.get(k);if(!a){a=[];rows.set(k,a)}a.push(i)}
  }return {ring,rows};
}
function containsRing(index:EdgeRows,x:number,z:number){
  const {ring:r,rows}=index;if(!rows)return insideRing(r,x,z);
  const xx=x*10,zz=z*10,edges=rows.get(Math.floor(zz/ROW));if(!edges)return false;
  let inside=false;
  for(const i of edges){const j=(i+r.length-2)%r.length,xi=r[i],zi=r[i+1],xj=r[j],zj=r[j+1];
    if((zi>zz)!==(zj>zz)&&xx<(xj-xi)*(zz-zi)/(zj-zi)+xi)inside=!inside;
  }return inside;
}
export function indexStreetPolygons(polys:readonly Poly[]){
  const cells=new Map<string,PolygonEntry[]>();
  for(const poly of polys){const bounds=buildingBounds(poly);
    if(!Object.values(bounds).every(Number.isFinite)||!poly.length)continue;
    const p={...bounds,rings:poly.map(edgeRows)};
    for(let z=Math.floor(p.z1/CELL);z<=Math.floor(p.z2/CELL);z++)for(let x=Math.floor(p.x1/CELL);x<=Math.floor(p.x2/CELL);x++){
      const key=x+","+z;let a=cells.get(key);if(!a){a=[];cells.set(key,a)}a.push(p);
    }
  }
  const contains=(x:number,z:number)=>{
    if(!Number.isFinite(x)||!Number.isFinite(z))return false;
    const rows=cells.get(Math.floor(x/CELL)+","+Math.floor(z/CELL));if(!rows)return false;
    for(const p of rows){if(x<p.x1||x>p.x2||z<p.z1||z>p.z2||!containsRing(p.rings[0],x,z))continue;
      let hole=false;for(let i=1;i<p.rings.length;i++)if(containsRing(p.rings[i],x,z)){hole=true;break}if(!hole)return true;
    }return false;
  };

  // For optional decals only, demand that one source polygon supports the
  // whole footprint. Reject touching a source edge or hole conservatively
  // rather than stamping over sub-grid holes and uncertain strip joins.
  // Ground and surveyed geometry itself are not changed.
  const candidates=({x1,x2,z1,z2}:Bounds)=>{
    const found=new Set<PolygonEntry>();
    for(let j=Math.floor(z1/CELL);j<=Math.floor(z2/CELL);j++)for(let i=Math.floor(x1/CELL);i<=Math.floor(x2/CELL);i++)
      for(const p of cells.get(i+","+j)??[])if(p.x1<=x2&&p.x2>=x1&&p.z1<=z2&&p.z2>=z1)found.add(p);
    return found;
  };
  const ringIntersects=({ring,rows}:EdgeRows,footprint:readonly XZ[],{x1,x2,z1,z2}:Bounds)=>{
    const lo=Math.floor(z1*10/ROW),hi=Math.floor(z2*10/ROW);
    const edges=rows?(lo===hi?rows.get(lo)??[]:Array.from({length:hi-lo+1},(_,i)=>rows.get(lo+i)??[]).flat()):null;
    // Test source edges and source vertices inside the footprint; the latter
    // detects a tiny hole fully enclosed by a paint stripe or utility cover.
    for(let k=0;k<(edges?.length??ring.length/2);k++){
      const i=edges?edges[k]:k*2,j=(i+ring.length-2)%ring.length,a={x:ring[i]/10,z:ring[i+1]/10},b={x:ring[j]/10,z:ring[j+1]/10};
      if(Math.max(a.x,b.x)<x1||Math.min(a.x,b.x)>x2||Math.max(a.z,b.z)<z1||Math.min(a.z,b.z)>z2)continue;
      if(insideMetricRing(footprint,a)||ringEdges(footprint,(u,v)=>segmentsTouch(a,b,u,v)))return true;
    }
    return false;
  };
  const wellFormed=(q:readonly XZ[])=>q.length>=3&&q.every(p=>Number.isFinite(p.x)&&Number.isFinite(p.z));
  const containsPoint=(p:PolygonEntry,t:XZ)=>{
    if(t.x<p.x1||t.x>p.x2||t.z<p.z1||t.z>p.z2||!containsRing(p.rings[0],t.x,t.z))return false;
    for(let i=1;i<p.rings.length;i++)if(containsRing(p.rings[i],t.x,t.z))return false;
    return true;
  };
  return Object.assign(contains,{
    containsPolygon(q:readonly XZ[]){
      if(!wellFormed(q))return false;
      const b=footprintBounds(q);
      for(const p of candidates(b))if(b.x1>=p.x1&&b.x2<=p.x2&&b.z1>=p.z1&&b.z2<=p.z2&&containsPoint(p,q[0])&&
         !p.rings.some(r=>ringIntersects(r,q,b)))return true;
      return false;
    },
    touchesPolygon(q:readonly XZ[]){
      if(!wellFormed(q))return false;
      const b=footprintBounds(q);
      for(const p of candidates(b))if(containsPoint(p,q[0])||
         p.rings.some(r=>ringIntersects(r,q,b)))return true;
      return false;
    }
  });
}


// Near street dressing and procedural park ground use the identical immutable
// tile-local building footprints. Build that index once, lazily, without
// increasing the ordinary footstep/surface index's residency.
const buildingIndexes=new WeakMap<Tile,ReturnType<typeof indexStreetPolygons>>();
export function streetBuildingIndex(tile:Tile){
  let index=buildingIndexes.get(tile);
  if(!index){index=indexStreetPolygons(tile.b.map(b=>b[5]));buildingIndexes.set(tile,index)}
  return index;
}

// Audio may classify underfoot using the same offline geography. "Gravel"
// is the generic bare-ground fallback, not a material survey.
const surfaceCache=new WeakMap<Tile,{walk:ReturnType<typeof indexStreetPolygons>;road:ReturnType<typeof indexStreetPolygons>;parks:ReturnType<typeof indexStreetPolygons>;path:ReturnType<typeof indexStreetPolygons>}>();
export function surfaceIndexes(tile:Tile){
  let s=surfaceCache.get(tile);
  if(!s){s={walk:indexStreetPolygons(tile.walk),road:indexStreetPolygons(tile.roads),parks:indexStreetPolygons(tile.parks),path:indexStreetPolygons(tile.path)};surfaceCache.set(tile,s)}
  return s;
}
export function footstepSurface(tile:Tile,x:number,z:number):"asphalt"|"tile"|"grass"|"gravel"{
  const s=surfaceIndexes(tile);
  return s.walk(x,z)||s.path(x,z)?"tile":s.road(x,z)?"asphalt":s.parks(x,z)?"grass":"gravel";
}
