import {buildingBounds,insideRing,type Poly,type Ring} from "./model.ts";
// Exact spatial acceleration for this local street-detail builder. Neither the
// stored polygons nor the existing parity rule are altered. Long rings index
// edges by northing; candidate polygons index their original bounding boxes.
const CELL=16,ROW=80;
type EdgeRows={ring:Ring;rows:Map<number,number[]>|null};
type PolygonEntry={poly:Poly;rings:EdgeRows[];x1:number;z1:number;x2:number;z2:number};
function edgeRows(ring:Ring):EdgeRows{
  if(ring.length<=48)return {ring,rows:null};
  const rows=new Map<number,number[]>();
  for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2){
    if(ring[i+1]===ring[j+1])continue;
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
    const p={...bounds,poly,rings:poly.map(edgeRows)};
    for(let z=Math.floor(p.z1/CELL);z<=Math.floor(p.z2/CELL);z++)for(let x=Math.floor(p.x1/CELL);x<=Math.floor(p.x2/CELL);x++){
      const key=x+","+z;let a=cells.get(key);if(!a){a=[];cells.set(key,a)}a.push(p);
    }
  }
  return (x:number,z:number)=>{
    if(!Number.isFinite(x)||!Number.isFinite(z))return false;
    const rows=cells.get(Math.floor(x/CELL)+","+Math.floor(z/CELL));if(!rows)return false;
    for(const p of rows){if(x<p.x1||x>p.x2||z<p.z1||z>p.z2||!containsRing(p.rings[0],x,z))continue;
      let hole=false;for(let i=1;i<p.rings.length;i++)if(containsRing(p.rings[i],x,z)){hole=true;break}if(!hole)return true;
    }return false;
  };
}
