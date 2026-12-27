import {buildingBounds,insidePolygon,intersectsBuilding,tileOrigin,type Building,type Tile,type BuildingCollision} from "./model.ts";
import {onApproach,withinProperty} from "./site.ts";
import {segmentHitsRect,toLocal,type VehicleBox} from "./streetscape-vehicles/collision.ts";

type Edge={ax:number;az:number;tx:number;tz:number;nx:number;nz:number;length:number};
type Kind="door"|"tree"|"prop";
type Disc={x:number;z:number;r:number;kind:Kind};
type Structure=BuildingCollision & {source:Building;id:string;origin:{x:number;z:number}};
type Query=(x:number,z:number,r:number)=>boolean;
export interface LocalClearance{
  free:Query;
  overhead:Query;
  reserve(kind:Kind,x:number,z:number,r:number):boolean;
  isTree(x:number,z:number):boolean;
  frontage(owner:Building,edge:Edge,depth:number):boolean;
}
const step=16;
function cells(x1:number,z1:number,x2:number,z2:number,visit:(k:string)=>boolean){
  for(let x=Math.floor(x1/step);x<=Math.floor(x2/step);x++)
    for(let z=Math.floor(z1/step);z<=Math.floor(z2/step);z++)if(visit(x+","+z))return true;
  return false;
}
function touches(b:Structure,box:VehicleBox){
  if(insidePolygon(b.poly,box.x,box.z))return true;
  for(const ring of b.poly){
    let a=toLocal(box,{x:ring.at(-2)!/10,z:ring.at(-1)!/10});
    for(let i=0;i<ring.length;i+=2){
      const c=toLocal(box,{x:ring[i]/10,z:ring[i+1]/10});
      if(segmentHitsRect(a,c,box.halfWidth,box.halfLength))return true;
      a=c;
    }
  }
  return false;
}
// Tile data remains immutable. Only optional relief and ground objects are
// declined. A loaded ring can extend outside its owning tile.
export class StreetSpace{
  private structures=new Map<string,Structure[]>();
  private owners=new Map<string,Set<string>>();
  private sites=new Map<string,{grid:Map<string,Disc[]>;reject:Record<string,number>;samples:Disc[]}>();
  private index<T>(grid:Map<string,T[]>,item:T,x1:number,z1:number,x2:number,z2:number,keys?:Set<string>){
    cells(x1,z1,x2,z2,key=>{
      const list=grid.get(key)??[];list.push(item);grid.set(key,list);keys?.add(key);return false;
    });
  }
  add(tile:Tile){
    this.drop(tile.id);
    const origin=tileOrigin(tile.id),keys=new Set<string>();
    for(const source of tile.b){
      const poly=source[5],bounds=buildingBounds(poly);
      const record={source,poly,bounds,origin,id:tile.id};
      this.index(this.structures,record,bounds.x1+origin.x,bounds.z1+origin.z,bounds.x2+origin.x,bounds.z2+origin.z,keys);
    }
    this.owners.set(tile.id,keys);
  }
  clear(id:string){this.sites.delete(id)}
  drop(id:string){
    this.clear(id);
    for(const k of this.owners.get(id)??[]){
      const rest=this.structures.get(k)!.filter(s=>s.id!==id);
      if(rest.length)this.structures.set(k,rest);else this.structures.delete(k);
    }
    this.owners.delete(id);
  }
  private protected(x:number,z:number,r:number){
    return withinProperty(x,z,r)||onApproach(x,z)||onApproach(x+r,z)||onApproach(x-r,z)||onApproach(x,z+r)||onApproach(x,z-r);
  }
  sheltered(x:number,y:number,z:number){
    const cells=this.structures.get(Math.floor(x/step)+","+Math.floor(z/step));
    if(!cells)return false;
    for(const b of cells){
      if((b.source[0]+b.source[1])*.1<=y)continue;
      const u=x-b.origin.x,v=z-b.origin.z,r=b.bounds;
      if(u>=r.x1&&u<=r.x2&&v>=r.z1&&v<=r.z2&&insidePolygon(b.poly,u,v))return true;
    }
    return false;
  }
  blocked(x:number,z:number,r:number){
    return cells(x-r,z-r,x+r,z+r,key=>!!this.structures.get(key)?.some(b=>intersectsBuilding(b,x-b.origin.x,z-b.origin.z,r)));
  }
  free(x:number,z:number,r:number){
    if(!Number.isFinite(x+z+r)||r<=0||this.protected(x,z,r)||this.blocked(x,z,r))return false;
    for(const {grid} of this.sites.values()){
      if(cells(x-r,z-r,x+r,z+r,key=>!!grid.get(key)?.some(p=>(p.x-x)**2+(p.z-z)**2<(p.r+r)**2)))return false;
    }
    return true;
  }
  local(id:string,vehicleClear:Query=()=>true):LocalClearance{
    const o=tileOrigin(id),grid=new Map<string,Disc[]>(),reject:Record<string,number>={},samples:Disc[]=[];
    this.sites.set(id,{grid,reject,samples});
    const trees=new Set<string>();
    const decline=(reason:string,p:Disc)=>{
      reject[reason]=(reject[reason]??0)+1;if(samples.length<32)samples.push(p);return false;
    };
    const free=(u:number,v:number,r:number)=>this.free(o.x+u,o.z+v,r)&&vehicleClear(o.x+u,o.z+v,r);
    return {free,overhead:(u,v,r)=>!this.protected(o.x+u,o.z+v,r)&&!this.blocked(o.x+u,o.z+v,r),isTree:(x,z)=>trees.has(x+","+z),
      reserve:(kind,u,v,r)=>{
        const x=o.x+u,z=o.z+v,p={x,z,r,kind};
        if(!Number.isFinite(x+z+r)||r<=0||r>12)return false;
        if(kind!=="door"&&!free(u,v,r))return decline(kind,p);
        this.index(grid,p,x-r,z-r,x+r,z+r);
        if(kind==="tree")trees.add(u+","+v);
        return true;
      },
      frontage:(owner,e,depth)=>{
        // Keep the end faces inside the lot. A party wall touching the
        // endpoint does not by itself block a street-facing wall.
        const x=o.x+e.ax+e.tx*e.length*.5+e.nx*(depth+.04)*.5;
        const z=o.z+e.az+e.tz*e.length*.5+e.nz*(depth+.04)*.5;
        const w=Math.max(.01,(depth-.04)/2),l=Math.max(.01,e.length*.5-.14);
        const rx=Math.abs(e.tx)*l+Math.abs(e.nx)*w,rz=Math.abs(e.tz)*l+Math.abs(e.nz)*w;
        const hit=cells(x-rx,z-rz,x+rx,z+rz,k=>!!this.structures.get(k)?.some(b=>
          b.source!==owner&&touches(b,{x:x-b.origin.x,z:z-b.origin.z,dx:e.tx,dz:e.tz,halfWidth:w,halfLength:l})));
        if(hit)return decline("facade",{x,z,r:w,kind:"door"});
        for(let t=-l;t<=l;t+=1)if(this.protected(x+e.tx*t,z+e.tz*t,w+.5))return decline("approach",{x,z,r:w,kind:"door"});
        return true;
      }
    };
  }
  report(){
    const counts:Record<string,number>={};
    for(const {reject} of this.sites.values())for(const [k,n] of Object.entries(reject))counts[k]=(counts[k]??0)+n;
    return counts;
  }
  samples(){return [...this.sites.values()].flatMap(s=>s.samples)}
}
