import * as THREE from "three";
import {tileOrigin,type Tile} from "./model.ts";
import {vehicleGeometry} from "./streetscape-vehicles/geometry.ts";
import {renderedRoadHeight} from "./surface-height.ts";
import {palette} from "./streetscape-vehicles/recipes.ts";
import {pointSegmentDistance,type Point} from "./streetscape-vehicles/collision.ts";

type Entry={mesh:THREE.Group;projected:Tile};
type Lane=Point&{dx:number;dz:number;length:number;seed:number;heights:number[]};
type Sampler=(x:number,z:number)=>number|null;
const capacity=12;
// A conservative, distant visual pass only. Keep all trajectories away from
// the player, bridges, parked cars, building fronts and junction ends.
export function backgroundLanes(tile:Tile,sample:Sampler){
 const out:Lane[]=[],o=tileOrigin(tile.id);
 for(const [,kind,width,r] of tile.centers){
  if(kind!==1||width<85||width>260)continue;
  for(let i=2;i<r.length;i+=2){
   const ax=r[i-2]/10,az=r[i-1]/10,vx=r[i]/10-ax,vz=r[i+1]/10-az;
   const span=Math.hypot(vx,vz);if(span<62)continue;
   const dx=vx/span,dz=vz/span,x=ax+dx*10+dz*1.55,z=az+dz*10-dx*1.55;
   const length=span-20,steps=Math.ceil(length/3),heights:number[]=[];
   for(let j=0;j<=steps;j++){
    const u=x+dx*j*length/steps,v=z+dz*j*length/steps;
    if(Math.min(u,v,512-u,512-v)<4)break;
    const y=sample(u,v);
    if(y===null||!Number.isFinite(y)||j&&Math.abs(y-heights[j-1])>.25)break;
    const onRoad=[-1.1,1.1].every(side=>{
     const height=sample(u+side*dz,v-side*dx);
     return height!==null&&Math.abs(height-y)<.14;
    });
    if(!onRoad||tile.bridges.some(([,w,,,path])=>{
     for(let k=2;k<path.length;k+=2)if(pointSegmentDistance({x:u,z:v},{x:path[k-2]/10,z:path[k-1]/10},{x:path[k]/10,z:path[k+1]/10})<w/20+6)return true;
     return false;
    }))break;
    heights.push(y);
   }
   if(heights.length!==steps+1)continue;
   const seed=Math.abs(Math.round((o.x+x)*7919+(o.z+z)*257));
   out.push({x:o.x+x,z:o.z+z,dx,dz,length,seed,heights});
   if(out.length===32)return out;
  }
 }
 return out;
}
export function carPose(l:Lane,seconds:number){
 const speed=5+l.seed%4,travel=(seconds*speed+l.seed)%(l.length+45);
 if(travel>=l.length)return;
 const t=travel/l.length*(l.heights.length-1),i=Math.floor(t);
 return {x:l.x+l.dx*travel,z:l.z+l.dz*travel,y:THREE.MathUtils.lerp(l.heights[i],l.heights[i+1],t-i)};
}
export class BackgroundTraffic{
 private cache=new WeakMap<Entry,Lane[]>();
 private lanes:Lane[]=[];
 private cars:THREE.InstancedMesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>[]=[];
 private group=new THREE.Group();
 private elapsed=0;private last?:number;
 constructor(root:THREE.Group){
  this.group.name="Background road traffic";root.add(this.group);
  for(const [slot,geo] of Object.entries(vehicleGeometry("compact","mid"))){
   const mat=new THREE.MeshStandardMaterial({vertexColors:true,roughness:slot==="glass"?.19:.46});
   const mesh=new THREE.InstancedMesh(geo,mat,capacity);
   mesh.count=0;mesh.name=slot;mesh.receiveShadow=true;mesh.frustumCulled=false;
   mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);this.group.add(mesh);this.cars.push(mesh);
  }
 }
 sync(entries:Map<string,Entry>,player:Point){
  this.lanes=[];let prepared=false;
  for(const e of entries.values()){
   const o=tileOrigin(e.projected.id);
   if(Math.hypot(o.x+256-player.x,o.z+256-player.z)>610)continue;
   if(!this.cache.has(e)&&!prepared){
    const mesh=e.mesh.getObjectByName("Recorded streets");
    this.cache.set(e,mesh instanceof THREE.Mesh?backgroundLanes(e.projected,renderedRoadHeight(mesh.geometry)):[]);prepared=true;
   }
   this.lanes.push(...this.cache.get(e)??[]);
  }
 }
 draw(seconds:number,rain:number,player:Point,clear:(x:number,z:number)=>boolean){
  this.elapsed+=Math.min(.12,Math.max(0,seconds-(this.last??seconds)))*(1-.28*rain);this.last=seconds;
  const used:Point[]=[],matrix=new THREE.Matrix4(),color=new THREE.Color();
  for(const l of this.lanes){
   const p=carPose(l,this.elapsed);if(!p)continue;
   const d=Math.hypot(player.x-p.x,player.z-p.z);
   if(d<55||d>270||!clear(p.x,p.z)||used.some(q=>Math.hypot(q.x-p.x,q.z-p.z)<7))continue;
   matrix.makeRotationY(Math.atan2(l.dx,l.dz)).setPosition(p.x,p.y+.015,p.z);
   for(const car of this.cars){
    car.setMatrixAt(used.length,matrix);
    if(car.name==="paint")car.setColorAt(used.length,color.setHex(palette[l.seed%palette.length]));
   }
   used.push(p);if(used.length===capacity)break;
  }
  for(const car of this.cars){
   car.count=used.length;car.instanceMatrix.needsUpdate=true;
   if(car.instanceColor)car.instanceColor.needsUpdate=true;
  }
 }
 count(){return this.cars[0]?.count??0}
 dispose(){this.group.removeFromParent();for(const car of this.cars){car.geometry.dispose();car.material.dispose();car.dispose()}this.cars=[];this.lanes=[]}
}
