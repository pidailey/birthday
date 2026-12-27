// Generate straight sidewalk runs in city metres. Walkers have no gameplay
// collider and never infer a legal crossing or traffic direction from a name.
import {buildingBounds,clamp,distanceToSegment,insidePolygon,TILE,tileOrigin,type Poly,type Tile} from "../model.ts";
import {estateToCity,MANSION_LOT,type GroundPoint} from "../site.ts";
import {GATE_APPROACH} from "../approach.ts";

export type Footway={x:number;z:number;dx:number;dz:number;length:number;seed:number;streetWidth:number};
export type Clearance=(x:number,z:number,radius:number)=>boolean;
export type SegmentClearance=(from:GroundPoint,to:GroundPoint,radius:number)=>boolean;
type Range=[number,number];
type Boundary={poly:Poly;bounds:ReturnType<typeof buildingBounds>};
export const BODY_RADIUS=.35;
const edge=.85;
const hash=(s:string)=>{let h=2166136261;for(let i=0;i<s.length;i++)h=Math.imul(h^s.charCodeAt(i),16777619);return h>>>0};
const boundary=(poly:Poly):Boundary=>({poly,bounds:buildingBounds(poly)});
export function along(run:Footway,d:number){return {x:run.x+run.dx*d,z:run.z+run.dz*d}}
export function distanceToFootway(run:Footway,p:GroundPoint){
 const q=along(run,run.length);return distanceToSegment(p.x,p.z,run.x,run.z,q.x,q.z).distance;
}

// Project every ring edge into the run's coordinates, clip to the swept
// body width, then block the covered interval. This catches small holes
// and corners that fall entirely between discrete height samples.
function blockBoundaries(blocked:Range[],run:Footway,list:Boundary[],radius:number){
 const {x,z,dx,dz}=run,end=along(run,run.length);
 const x1=Math.min(x,end.x)-radius,x2=Math.max(x,end.x)+radius,z1=Math.min(z,end.z)-radius,z2=Math.max(z,end.z)+radius;
 for(const {poly,bounds:b} of list){
  if(b.x2<x1||b.z2<z1||b.x1>x2||b.z1>z2)continue;
  for(const r of poly)for(let i=0,j=r.length-2;i<r.length;j=i,i+=2){
   const ax=r[j]/10-x,az=r[j+1]/10-z,bx=r[i]/10-x,bz=r[i+1]/10-z;
   const u=az*dx-ax*dz,v=bz*dx-bx*dz;
   if(Math.min(u,v)>radius||Math.max(u,v)<-radius)continue;
   const a=ax*dx+az*dz,b=bx*dx+bz*dz;
   const t=v===u?0:clamp((-radius-u)/(v-u),0,1),s=v===u?1:clamp((radius-u)/(v-u),0,1);
   const start=a+(b-a)*t,stop=a+(b-a)*s;
   blocked.push([Math.min(start,stop),Math.max(start,stop)]);
  }
 }
}

export function sidewalkIndex(tile:Tile){
 const origin=tileOrigin(tile.id);
 function lot(x1:number,z1:number,x2:number,z2:number){
  return boundary([[[x1,z1],[x2,z1],[x2,z2],[x1,z2]].flatMap(([x,z])=>{
   const q=estateToCity(x,z);return [(q.x-origin.x)*10,(q.z-origin.z)*10];
  })]);
 }
 const a=GATE_APPROACH,m=MANSION_LOT;
 const walk=tile.walk.map(boundary),roads=tile.roads.map(boundary);
 const obstacles=[...tile.b.map(b=>boundary(b[5])),lot(m.x1,m.z1,m.x2,m.z2),lot(a.x1,a.z1,a.x2,a.levelEnd)];
 const border=boundary([[0,0,TILE*10,0,TILE*10,TILE*10,0,TILE*10]]);
 const lines:Footway[]=[],seen=new Set<string>();
 for(const [name,kind,width,r] of tile.centers){
  if(kind!==1||width<45||width>420)continue;
  for(let i=2;i<r.length;i+=2){
   let x=r[i-2]/10,z=r[i-1]/10,X=r[i]/10,Z=r[i+1]/10;
   if(x>X||x===X&&z>Z){[x,X]=[X,x];[z,Z]=[Z,z]}
   const key=[x,z,X,Z,width].join(":");if(seen.has(key))continue;seen.add(key);
   const ux=X-x,uz=Z-z,length=Math.hypot(ux,uz);
   if(!Number.isFinite(length)||length<8||length>Math.SQRT2*TILE)continue;
   const dx=ux/length,dz=uz/length;
   // The street renderer reserves the curb side for lamps and furniture.
   for(const side of [-1,1]){
    const offset=(width/20+1.52)*side;
    lines.push({x:x-dz*offset,z:z+dx*offset,dx,dz,length,streetWidth:width/10,
     seed:hash([tile.id,name,x,z,X,Z,side].join(":"))});
   }
  }
 }
 const resolved=new Map<Footway,Footway[]>();
 function split(line:Footway){
  const out:Footway[]=[],blocked:Range[]=[];
  blockBoundaries(blocked,line,walk,BODY_RADIUS);
  blockBoundaries(blocked,line,roads,BODY_RADIUS);
  blockBoundaries(blocked,line,obstacles,.63);
  blockBoundaries(blocked,line,[border],edge);
  for(const [,width,,,ring] of tile.bridges)blockBoundaries(blocked,line,[boundary([ring])],width/20+1);
  for(const [x,z,dbh] of tile.trees){
   const ax=x/10-line.x,az=z/10-line.z,side=az*line.dx-ax*line.dz;
   const r=Math.max(.73,dbh*.0127+.25)+BODY_RADIUS;
   if(Math.abs(side)>=r)continue;
   const at=ax*line.dx+az*line.dz,half=Math.sqrt(r*r-side*side);
   blocked.push([at-half,at+half]);
  }
  const contains=(list:Boundary[],p:GroundPoint)=>list.some(({poly,bounds:b})=>
   p.x>=b.x1&&p.x<=b.x2&&p.z>=b.z1&&p.z<=b.z2&&insidePolygon(poly,p.x,p.z));
  blocked.push([line.length,line.length]);blocked.sort((a,b)=>a[0]-b[0]);
  let begin=0;
  for(const [to,stop] of blocked){
   if(begin>=line.length)break;
   const from=begin+.68,length=to-.68-from;begin=Math.max(begin,stop);
   if(length<6)continue;
   const p=along(line,from+length/2);
   if(p.x<edge||p.z<edge||p.x>TILE-edge||p.z>TILE-edge||!contains(walk,p)||contains(roads,p)||contains(obstacles,p))continue;
   // A long West Side block may support several independent arrivals.
   const count=Math.ceil(length/46);
   for(let i=0;i<count;i++){
    const d=from+i*length/count,q=along(line,d);
    out.push({...line,x:q.x+origin.x,z:q.z+origin.z,length:length/count-1.05,seed:hash(line.seed+":"+d.toFixed(2))});
   }
  }
  resolved.set(line,out);return out;
 }
 return (player:GroundPoint,radius:number)=>{
  const focus={x:player.x-origin.x,z:player.z-origin.z},result:Footway[]=[];
  for(const line of lines)if(distanceToFootway(line,focus)<=radius){
   for(const run of resolved.get(line)??split(line))if(distanceToFootway(run,player)<=radius)result.push(run);
  }
  return result;
 };
}

// Dynamic obstacles include rendered furniture and parked vehicle colliders.
// Check the full route when entering the pool, then each step while moving.
export function sampleFootway(run:Footway,clear:Clearance,height:(x:number,z:number)=>number|null,sweep?:SegmentClearance){
 if(!Number.isFinite(run.length)||run.length<4.8)return null;
 const count=Math.ceil(run.length/.48),step=run.length/count;
 let from=0,best=0,current:number[]=[],ground:number[]=[];
 for(let i=0;i<=count;i++){
  const {x,z}=along(run,i*step),y=height(x,z);
  if(y===null||!Number.isFinite(y)||!clear(x,z,.43)){
   current=[];from=i+1;continue;
  }
  if(current.length&&(Math.abs(y-current[current.length-1])>.10*step||sweep&&!sweep(along(run,(i-1)*step),{x,z},.43))){
   // A valid endpoint can begin the next segment even when the preceding
   // swept capsule crossed a tiny obstacle or an abrupt curb.
   current=[];from=i;
  }
  current.push(y);
  if(current.length>ground.length){best=from;ground=current}
 }
 // Keep the longest safe portion instead of discarding an entire block
 // because one doorway or tree interrupted the lane.
 const length=(ground.length-1)*step;
 if(length<4.8)return null;
 return {ground,run:{...run,...along(run,best*step),length}};
}
