import {drainSteps,type StreamSteps} from "./stream-budget.ts";
import {buildingBounds,insidePolygon,intersectsBuilding,tileOrigin,TILE,type Building,type Tile,type BuildingCollision} from "./model.ts";
import {CITY_SITE,cityToEstate,MANSION_LOT} from "./site.ts";
import {boxCorners,capsuleHitsBox,segmentHitsRect,sweepCapsule,toLocal,type VehicleBox} from "./streetscape-vehicles/collision.ts";

import {pointSegmentDistance,segmentDistance,type XZ} from "./spatial-geometry.ts";

type Edge={ax:number;az:number;tx:number;tz:number;nx:number;nz:number;length:number};
type Kind="door"|"tree"|"prop";
type Disc={x:number;z:number;r:number;kind:Kind};
type Structure=BuildingCollision & {source:Building;id:string;origin:{x:number;z:number}};
type Query=(x:number,z:number,r:number)=>boolean;
export interface LocalClearance{
  free:Query;
  readonly structureToken:object;
  overhead:Query;
  structuralClear:Query;
  boxClear(box:VehicleBox):boolean;
  reserve(kind:Kind,x:number,z:number,r:number):boolean;
  isTree(x:number,z:number):boolean;
  frontage(owner:Building,edge:Edge,depth:number):boolean;
}
const step=16;
// Conservative protected apron; transform to its oriented estate coordinates.
const apron={x1:15.7,x2:20.3,z1:27.8,z2:33.3};
function protectedBox(rect:{x1:number;x2:number;z1:number;z2:number}):VehicleBox{
  return {x:(rect.x1+rect.x2)/2,z:(rect.z1+rect.z2)/2,dx:0,dz:1,halfWidth:(rect.x2-rect.x1)/2,halfLength:(rect.z2-rect.z1)/2};
}
function protectedSweep(a:XZ,b:XZ,r:number){
  if(Math.min(a.x,b.x)-r>CITY_SITE.x+45||Math.max(a.x,b.x)+r<CITY_SITE.x-45||
     Math.min(a.z,b.z)-r>CITY_SITE.z+45||Math.max(a.z,b.z)+r<CITY_SITE.z-45)return false;
  const start=cityToEstate(a.x,a.z),end=cityToEstate(b.x,b.z);
  return sweepCapsule(protectedBox(MANSION_LOT),start,end,r)||sweepCapsule(protectedBox(apron),start,end,r);
}
function cells(x1:number,z1:number,x2:number,z2:number,visit:(k:string)=>boolean){
  for(let x=Math.floor(x1/step);x<=Math.floor(x2/step);x++)
    for(let z=Math.floor(z1/step);z<=Math.floor(z2/step);z++)if(visit(x+","+z))return true;
  return false;
}
function touches(b:Structure,box:VehicleBox){
  const rx=Math.abs(box.dz)*box.halfWidth+Math.abs(box.dx)*box.halfLength,rz=Math.abs(box.dx)*box.halfWidth+Math.abs(box.dz)*box.halfLength;
  if(box.x+rx<b.bounds.x1-1e-8||box.x-rx>b.bounds.x2+1e-8||box.z+rz<b.bounds.z1-1e-8||box.z-rz>b.bounds.z2+1e-8)return false;
  if(insidePolygon(b.poly,box.x,box.z)||boxCorners(box).some(p=>insidePolygon(b.poly,p.x,p.z)))return true;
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
  private revisions=new Map<string,number>();
  private tokens=new Map<string,object>();
  private version=0;
  revision(id:string){return this.revisions.get(id)??0}
  private invalidateNeighbors(id:string){
    const o=tileOrigin(id);
    // Includes ordinary edge neighbours and any surveyed rings extending
    // beyond their owning tile. Only resident groups have a revision.
    const keys=this.owners.get(id)??new Set<string>(),coordinates=[...keys].map(key=>key.split(",").map(Number));
    const rev=++this.version;
    for(const [other,otherKeys] of this.owners){
      const p=tileOrigin(other);
      if(Math.abs(o.x-p.x)<=TILE&&Math.abs(o.z-p.z)<=TILE||
         coordinates.some(([x,z])=>x*step<=p.x+TILE+16&&(x+1)*step>=p.x-16&&z*step<=p.z+TILE+16&&(z+1)*step>=p.z-16||
           otherKeys.has(x+","+z)||otherKeys.has((x-1)+","+z)||otherKeys.has((x+1)+","+z)||otherKeys.has(x+","+(z-1))||otherKeys.has(x+","+(z+1))))
        {this.revisions.set(other,rev);this.tokens.set(other,{})}
    }
  }
  // Optional exterior obstructions are published only alongside their visible
  // landmark. Never mutate original tile polygons or collision ownership.
  private landmarkObstructions=new Map<string,readonly VehicleBox[]>();
  private landmarkPolygons=new Map<string,{pieces:number;blocked:(x:number,z:number,r:number)=>boolean;sweep:(a:XZ,b:XZ,r:number)=>boolean;box:(box:VehicleBox)=>boolean}>();
  setLandmarkPolygonObstructions(id:string,scope:{pieces:number;blocked:(x:number,z:number,r:number)=>boolean;sweep:(a:XZ,b:XZ,r:number)=>boolean;box:(box:VehicleBox)=>boolean}){
    if(!this.owners.has(id)||!Number.isSafeInteger(scope.pieces)||scope.pieces<1||scope.pieces>64)throw Error("Invalid landmark polygon obstruction.");
    this.landmarkPolygons.set(id,scope);this.revisions.set(id,++this.version);this.tokens.set(id,{});
  }
  setLandmarkObstructions(id:string,boxes:readonly VehicleBox[]){
    if(!this.owners.has(id)||!boxes.length||boxes.length>32||boxes.some(b=>![b.x,b.z,b.dx,b.dz,b.halfWidth,b.halfLength].every(Number.isFinite)||
      Math.abs(Math.hypot(b.dx,b.dz)-1)>1e-6||b.halfWidth<=0||b.halfLength<=0))throw Error("Invalid landmark obstruction.");
    this.landmarkObstructions.set(id,boxes.map(b=>Object.freeze({...b})));
    this.revisions.set(id,++this.version);this.tokens.set(id,{});
  }
  clearLandmarkObstructions(id:string){
    const deleted=this.landmarkObstructions.delete(id),polygons=this.landmarkPolygons.delete(id);
    if((deleted||polygons)&&this.owners.has(id)){this.revisions.set(id,++this.version);this.tokens.set(id,{})}
  }
  landmarkBlocked(x:number,z:number,r=.32){for(const p of this.landmarkPolygons.values())if(p.blocked(x,z,r))return true;for(const boxes of this.landmarkObstructions.values())if(boxes.some(b=>capsuleHitsBox(b,{x,z},r)))return true;return false}
  landmarkSweep(a:XZ,b:XZ,r=.32){for(const p of this.landmarkPolygons.values())if(p.sweep(a,b,r))return true;for(const boxes of this.landmarkObstructions.values())if(boxes.some(box=>sweepCapsule(box,a,b,r)))return true;return false}
  private landmarkBoxConflict(box:VehicleBox){
    for(const p of this.landmarkPolygons.values())if(p.box(box))return true;
    const corners=boxCorners(box);
    for(const boxes of this.landmarkObstructions.values())for(const b of boxes){
      const bc=boxCorners(b);
      if(corners.some(p=>capsuleHitsBox(b,p,0))||bc.some(p=>capsuleHitsBox(box,p,0))||
        bc.some((p,i)=>segmentHitsRect(toLocal(box,p),toLocal(box,bc[(i+1)%4]),box.halfWidth,box.halfLength)))return true;
    }
    return false;
  }
  private sites=new Map<string,{grid:Map<string,Disc[]>;reject:Record<string,number>;samples:Disc[]}>();
  private index<T>(grid:Map<string,T[]>,item:T,x1:number,z1:number,x2:number,z2:number,keys?:Set<string>){
    cells(x1,z1,x2,z2,key=>{
      const list=grid.get(key)??[];list.push(item);grid.set(key,list);keys?.add(key);return false;
    });
  }
  add(tile:Tile){this.commitStructure(tile.id,drainSteps(this.structureSteps(tile)))}
  *structureSteps(tile:Tile):StreamSteps<Map<string,Structure[]>>{
    const origin=tileOrigin(tile.id),grid=new Map<string,Structure[]>();
    for(const source of tile.b){
      yield;const poly=source[5],bounds=buildingBounds(poly);
      const record={source,poly,bounds,origin,id:tile.id};
      this.index(grid,record,bounds.x1+origin.x,bounds.z1+origin.z,bounds.x2+origin.x,bounds.z2+origin.z);
    }
    return grid;
  }
  commitStructure(id:string,grid:Map<string,Structure[]>){
    this.drop(id);
    for(const [key,records] of grid){
      const current=this.structures.get(key);this.structures.set(key,current?[...current,...records]:records)
    }
    this.owners.set(id,new Set(grid.keys()));
    this.invalidateNeighbors(id);
  }
  clear(id:string){this.sites.delete(id)}
  drop(id:string){
    this.clear(id);this.clearLandmarkObstructions(id);
    if(this.owners.has(id))this.invalidateNeighbors(id);
    for(const k of this.owners.get(id)??[]){
      const rest=this.structures.get(k)!.filter(s=>s.id!==id);
      if(rest.length)this.structures.set(k,rest);else this.structures.delete(k);
    }
    this.owners.delete(id);this.revisions.delete(id);this.tokens.delete(id);
  }
  private protected(x:number,z:number,r:number){
    return protectedSweep({x,z},{x,z},r);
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
    return this.landmarkBlocked(x,z,r)||cells(x-r,z-r,x+r,z+r,key=>!!this.structures.get(key)?.some(b=>intersectsBuilding(b,x-b.origin.x,z-b.origin.z,r)));
  }
  free(x:number,z:number,r:number){
    if(!Number.isFinite(x+z+r)||r<=0||this.protected(x,z,r)||this.blocked(x,z,r))return false;
    for(const {grid} of this.sites.values()){
      if(cells(x-r,z-r,x+r,z+r,key=>!!grid.get(key)?.some(p=>(p.x-x)**2+(p.z-z)**2<(p.r+r)**2)))return false;
    }
    return true;
  }
  // Exact swept horizontal disk, not a sequence of sample points: this catches
  // even narrow walls and reservations between pedestrian route waypoints.
  segmentFree(from:XZ,to:XZ,r:number){
    if(![from.x,from.z,to.x,to.z,r].every(Number.isFinite)||r<=0||protectedSweep(from,to,r)||this.landmarkSweep(from,to,r))return false;
    const x1=Math.min(from.x,to.x)-r,x2=Math.max(from.x,to.x)+r,z1=Math.min(from.z,to.z)-r,z2=Math.max(from.z,to.z)+r;
    const seen=new Set<Structure>();
    if(cells(x1,z1,x2,z2,key=>!!this.structures.get(key)?.some(b=>{
      if(seen.has(b))return false;seen.add(b);
      const a={x:from.x-b.origin.x,z:from.z-b.origin.z},d={x:to.x-b.origin.x,z:to.z-b.origin.z};
      if(insidePolygon(b.poly,a.x,a.z)||insidePolygon(b.poly,d.x,d.z))return true;
      for(const ring of b.poly)for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2)
        if(segmentDistance(a,d,{x:ring[j]/10,z:ring[j+1]/10},{x:ring[i]/10,z:ring[i+1]/10})<=r)return true;
      return false;
    })))return false;
    for(const {grid} of this.sites.values())
      if(cells(x1,z1,x2,z2,key=>!!grid.get(key)?.some(p=>pointSegmentDistance(p,from,to)<r+p.r)))return false;
    return true;
  }
  // Full transformed overhang envelope against every resident structure,
  // including a narrow wall entirely enclosed by the rectangle.
  private boxClear(box:VehicleBox){
    if(![box.x,box.z,box.dx,box.dz,box.halfWidth,box.halfLength].every(Number.isFinite)||
       Math.abs(Math.hypot(box.dx,box.dz)-1)>1e-6||box.halfWidth<=0||box.halfLength<=0||this.landmarkBoxConflict(box))return false;
    const corners=boxCorners(box),x=corners.map(p=>p.x),z=corners.map(p=>p.z);
    if(Math.min(...x)<=CITY_SITE.x+45&&Math.max(...x)>=CITY_SITE.x-45&&Math.min(...z)<=CITY_SITE.z+45&&Math.max(...z)>=CITY_SITE.z-45){
    const a=cityToEstate(box.x,box.z),d=cityToEstate(box.x+box.dx,box.z+box.dz);
    // Protected property and apron are verified even when fully enclosed.
    const inEstate={...box,x:a.x,z:a.z,dx:d.x-a.x,dz:d.z-a.z};
    for(const r of [MANSION_LOT,apron]){
      const b=protectedBox(r);
      const xc=boxCorners(b);
      if(capsuleHitsBox(inEstate,{x:b.x,z:b.z},0)||capsuleHitsBox(b,{x:a.x,z:a.z},0)||
         boxCorners(inEstate).some(p=>capsuleHitsBox(b,p,0))||
         xc.some((p,i)=>{const q=toLocal(inEstate,p),n=toLocal(inEstate,xc[(i+1)%4]);return segmentHitsRect(q,n,box.halfWidth,box.halfLength)}))return false;
    }}
    return !cells(Math.min(...x),Math.min(...z),Math.max(...x),Math.max(...z),key=>!!this.structures.get(key)?.some(b=>
      touches(b,{...box,x:box.x-b.origin.x,z:box.z-b.origin.z})));
  }
  private frontageObstruction(id:string,owner:Building,e:Edge,depth:number):{reason:string;disc:Disc}|undefined{
    const o=tileOrigin(id);
    // Keep the end faces inside the lot. A party wall touching the
    // endpoint does not by itself block a street-facing wall.
    const x=o.x+e.ax+e.tx*e.length*.5+e.nx*(depth+.04)*.5;
    const z=o.z+e.az+e.tz*e.length*.5+e.nz*(depth+.04)*.5;
    const w=Math.max(.01,(depth-.04)/2),l=Math.max(.01,e.length*.5-.14);
    const rx=Math.abs(e.tx)*l+Math.abs(e.nx)*w,rz=Math.abs(e.tz)*l+Math.abs(e.nz)*w;
    const hit=cells(x-rx,z-rz,x+rx,z+rz,k=>!!this.structures.get(k)?.some(b=>
      b.source!==owner&&touches(b,{x:x-b.origin.x,z:z-b.origin.z,dx:e.tx,dz:e.tz,halfWidth:w,halfLength:l})));
    if(hit)return {reason:"facade",disc:{x,z,r:w,kind:"door"}};
    for(let t=-l;t<=l;t+=1)if(this.protected(x+e.tx*t,z+e.tz*t,w+.5))return {reason:"approach",disc:{x,z,r:w,kind:"door"}};
  }
  /** Static checked façade clearance without altering streetscape reservations. */
  frontageClear(id:string,owner:Building,e:Edge,depth:number){
    return !this.frontageObstruction(id,owner,e,depth);
  }
  stageDetail(id:string,vehicleClear:Query=()=>true){
    const fork=new StreetSpace(),revision=this.revision(id),token=this.tokens.get(id);
    fork.structures=this.structures;fork.tokens=this.tokens;fork.sites=new Map(this.sites);
    fork.landmarkObstructions=this.landmarkObstructions;fork.landmarkPolygons=this.landmarkPolygons;
    const space=fork.local(id,vehicleClear);
    return {space,commit:()=>{
      if(this.revision(id)!==revision||this.tokens.get(id)!==token)return false;
      const staged=fork.sites.get(id);if(!staged)return false;
      const unique=new Set([...staged.grid.values()].flat());
      for(const p of unique)if(p.kind!=="door"&&(!vehicleClear(p.x,p.z,p.r)||this.blocked(p.x,p.z,p.r)))return false;
      this.sites.set(id,staged);return true
    }};
  }
  local(id:string,vehicleClear:Query=()=>true):LocalClearance{
    const o=tileOrigin(id),grid=new Map<string,Disc[]>(),reject:Record<string,number>={},samples:Disc[]=[];
    this.sites.set(id,{grid,reject,samples});
    const trees=new Set<string>();
    const decline=(reason:string,p:Disc)=>{
      reject[reason]=(reject[reason]??0)+1;if(samples.length<32)samples.push(p);return false;
    };
    const free=(u:number,v:number,r:number)=>this.free(o.x+u,o.z+v,r)&&vehicleClear(o.x+u,o.z+v,r);
    const structuralClear=(u:number,v:number,r:number)=>Number.isFinite(u+v+r)&&r>=0&&!this.protected(o.x+u,o.z+v,r)&&!this.blocked(o.x+u,o.z+v,r);
    return {free,structureToken:this.tokens.get(id)??{},overhead:structuralClear,structuralClear,boxClear:box=>this.boxClear({...box,x:box.x+o.x,z:box.z+o.z}),isTree:(x,z)=>trees.has(x+","+z),
      reserve:(kind,u,v,r)=>{
        const x=o.x+u,z=o.z+v,p={x,z,r,kind};
        if(!Number.isFinite(x+z+r)||r<=0||r>12)return false;
        if(kind!=="door"&&!free(u,v,r))return decline(kind,p);
        this.index(grid,p,x-r,z-r,x+r,z+r);
        if(kind==="tree")trees.add(u+","+v);
        return true;
      },
      frontage:(owner,e,depth)=>{
        const blocked=this.frontageObstruction(id,owner,e,depth);
        if(blocked)return decline(blocked.reason,blocked.disc);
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
