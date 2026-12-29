import * as THREE from "three";
import {TILE,tileOrigin,clamp,type Tile} from "./model.ts";
import type {GroundPoint} from "./site.ts";
import {renderedRoadHeight} from "./surface-height.ts";
import {along,distanceToFootway,sampleFootway,sidewalkIndex,type Clearance,type Footway,type SegmentClearance} from "./pedestrians/footways.ts";
import {PedestrianRig,wardrobe} from "./pedestrians/rig.ts";

type Entry={projected:Tile;mesh:THREE.Group;detail?:THREE.Group};
type Routes={near:ReturnType<typeof sidewalkIndex>;height:(x:number,z:number)=>number|null};
type Walker={outfit:ReturnType<typeof wardrobe>;phase:number;offset:number};
type Party={
 source:Footway;run:Footway;members:Walker[];ground:number[];travel:number;direction:number;speed:number;
 wait:number;turn:number;pace:number;range:number;linger:number;
};
const distance=(p:GroundPoint,q:GroundPoint)=>Math.hypot(p.x-q.x,p.z-q.z);
const separation=1.33;
const halfTurn=.79;
function partyFor(source:Footway,run:Footway,ground:number[],allowPair:boolean):Party{
 const seed=run.seed,paired=allowPair&&run.length>15&&seed%4===0;
 const members=[{outfit:wardrobe(seed),phase:seed%6,offset:0}];
 if(paired)members.push({outfit:wardrobe(seed^0x87ebc),phase:seed%6+1.9,offset:separation});
 const range=run.length-(paired?separation:0);
 return {source,run,members,ground,travel:range*(.14+(seed%721)/1000),direction:seed&1?1:-1,speed:1.06+((seed>>>4)%51)/100,
  wait:seed%7===0?2+(seed%5):0,turn:0,pace:0,range,linger:seed%4===0?3+(seed>>>8)%20:Infinity};
}
function poseOn(p:Party,offset:number){
 const d=p.travel+offset,at=d/p.run.length*(p.ground.length-1),i=Math.min(Math.floor(at),p.ground.length-2);
 return {...along(p.run,d),y:p.ground[i]+(p.ground[i+1]-p.ground[i])*(at-i)};
}
function canPass(p:Party,travel:number,player:GroundPoint,others:Party[],clear:Clearance,swept?:SegmentClearance){
 for(const {offset} of p.members){
  const q=along(p.run,travel+offset);
  if(!clear(q.x,q.z,.37)||distance(player,q)<.95||swept&&!swept(along(p.run,p.travel+offset),q,.37))return false;
  for(const o of others)if(o!==p)for(const m of o.members)if(distance(q,along(o.run,o.travel+m.offset))<.89)return false;
 }
 return true;
}
function advance(p:Party,dt:number,rain:number,player:GroundPoint,others:Party[],clear:Clearance,swept?:SegmentClearance){
 let moving=false;
 if(p.turn>0){
  p.turn=Math.max(0,p.turn-dt);if(!p.turn)p.direction*=-1;
 }else if(p.wait>0)p.wait=Math.max(0,p.wait-dt);
 else{
  p.linger-=dt;
  if(p.linger<=0&&rain<.5){p.wait=2.5+(p.run.seed%5)*.6;p.linger=17+(p.run.seed>>>16)%27;}
  else {
  // Ease into a walk after a pause and shorten the final stride before turning.
  const remaining=p.direction>0?p.range-p.travel:p.travel;
  const cadence=(.48+.52*p.pace)*clamp(.38+remaining*1.15,.38,1);
  const step=dt*p.speed*cadence*(1+.15*rain),next=clamp(p.travel+p.direction*step,0,p.range);
  if((next===p.travel||!canPass(p,next,player,others,clear,swept))){
   p.turn=halfTurn;p.wait=.6+p.run.seed%5*.53;
  }else{
   for(const w of p.members)w.phase+=Math.abs(next-p.travel)*2*Math.PI/(1.296*w.outfit.height);
   p.travel=next;moving=true;
  }
  }
 }
 p.pace+=(Number(moving)-p.pace)*(1-Math.exp(-dt*13));
}

// Local visual simulation only. A tile, including its triangle sampler,
// is eligible for collection once its street entry has streamed out.
export class Pedestrians{
 private readonly rig:PedestrianRig;
 private readonly mobile:boolean;
 private readonly clear:Clearance;
 private readonly swept?:SegmentClearance;
 private readonly indices=new WeakMap<Entry,Routes|null>();
 private active:Party[]=[];
 private capacity:number;
 private rain=0;
 private day=1;
 private last=-1;
 private lastDraw=-1;
 private dirty=false;
 private lastSync="";
 private lastAdmission=-Infinity;
 private blocked=0;
 private pending:{run:Footway;routes:Routes}[]=[];
 constructor(parent:THREE.Object3D,mobile:boolean,clear:Clearance,swept?:SegmentClearance){
  this.mobile=mobile;this.clear=clear;this.swept=swept;this.capacity=mobile?5:12;
  this.rig=new PedestrianRig(parent,this.capacity,mobile);
 }
 landmarkConflict(hit:(x:number,z:number,r:number)=>boolean){return this.active.some(p=>p.members.some(m=>{const q=along(p.run,p.travel+m.offset);return hit(q.x,q.z,.45)}))}
 private index(entry:Entry){
  let routes=this.indices.get(entry);
  if(!routes){
   const sidewalk=entry.mesh.getObjectByName("Illustrative sidewalk strips");
   if(!(sidewalk instanceof THREE.Mesh)){this.indices.set(entry,null);return}
   const sample=renderedRoadHeight(sidewalk.geometry),origin=tileOrigin(entry.projected.id);
   routes={near:sidewalkIndex(entry.projected),height:(x,z)=>sample(x-origin.x,z-origin.z)};
   this.indices.set(entry,routes);
  }
  return routes;
 }
 sync(entries:ReadonlyMap<string,Entry>,player:GroundPoint,enabled:boolean,low:boolean){
  const cap=enabled?Math.max(1,Math.round((low?this.mobile?3:6:this.capacity)*(.46+.54*this.day)*(1-.43*this.rain))):0;
  const radius=low?40:this.mobile?49:68;
  const local:Entry[]=[];
  if(cap)for(const [id,e] of entries){
   const o=tileOrigin(id),x=player.x-o.x,z=player.z-o.z;
   if(Math.hypot(Math.max(0,-x,x-TILE),Math.max(0,-z,z-TILE))<=radius+12)local.push(e);
  }
  // The camera can move each frame. Reconsider admissions only at coarse
  // spatial steps, on a tier/weather change or after neighbor residency.
  const key=[Math.floor(player.x/8),Math.floor(player.z/8),cap,radius,...local.map(e=>e.projected.id+":"+e.mesh.id+":"+e.detail?.id)].join("|");
  // Reconsider rejected transient locations at a bounded cadence while
  // stationary, otherwise an empty block can stay empty until the player moves.
  const retry=cap>this.active.reduce((n,p)=>n+p.members.length,0)&&!this.pending.length&&this.last-this.lastAdmission>3;
  if(key!==this.lastSync||retry){
   this.lastSync=key;this.lastAdmission=this.last;
   const candidates:{run:Footway;routes:Routes;priority:number}[]=[];
   const current=new Map(this.active.map(p=>[p.source,p]));
   let prepared=false;
   for(const e of local){
    // Build at most one triangle sampler per update on tile boundaries.
    if(!this.indices.has(e)){
     if(prepared){this.lastSync="";continue}
     this.index(e);prepared=true;
    }
    const routes=this.indices.get(e);if(!routes)continue;
    for(const run of routes.near(player,radius+12)){
     const d=distanceToFootway(run,player),keep=current.has(run);
     if(!keep&&d>radius)continue;
     candidates.push({run,routes,priority:d-(keep?15:0)-Math.min(run.streetWidth,15)*.5+Math.max(0,12-run.length)});
    }
   }
   candidates.sort((a,b)=>a.priority-b.priority||a.run.seed-b.run.seed);
   this.active=[];this.pending=[];this.blocked=0;
   let kept=0,reserved=0;
   for(const candidate of candidates.slice(0,2*this.capacity+4)){
    const p=current.get(candidate.run);
    if(!p){
     this.pending.push(candidate);
     if(candidate.priority<20&&kept+reserved<cap)reserved++;
    }else if(kept+p.members.length+(candidate.priority<20?0:reserved)<=cap){
     this.active.push(p);kept+=p.members.length;
    }
   }
   this.dirty=true;
  }
  // Stagger route admission, especially at intersections. Existing walkers
  // continue moving while resident tiles finish their near-detail builds.
  let remaining=cap-this.active.reduce((n,p)=>n+p.members.length,0);
  for(let i=0;i<2&&remaining>0&&this.pending.length;i++){
   const {run,routes}=this.pending.shift()!;
   const fit=sampleFootway(run,this.clear,routes.height,this.swept);
   if(!fit){this.blocked++;continue}
   const p=partyFor(run,fit.run,fit.ground,remaining>1);
   if(!canPass(p,p.travel,player,this.active,this.clear)||p.members.some(m=>distance(player,poseOn(p,m.offset))<3))continue;
   this.active.push(p);remaining-=p.members.length;this.dirty=true;
  }
 }
 animate(seconds:number,player:GroundPoint,rain=0,day=1){
  this.rain=clamp(rain,0,1);this.day=clamp(day,0,1);
  const dt=this.last<0?0:clamp(seconds-this.last,0,.12);
  this.last=seconds;
  if(!this.active.length&&!this.dirty)return;
  let close=false;
  for(const p of this.active){
   advance(p,dt,this.rain,player,this.active,this.clear,this.swept);
   if(distance(along(p.run,p.travel),player)<22)close=true;
  }
  if(!this.dirty&&seconds-this.lastDraw<1/(close?this.mobile?24:45:14))return;
  this.dirty=false;this.lastDraw=seconds;
  for(const p of this.active){
   const t=p.turn/halfTurn,turn=t?t*t*(3-2*t):1;
   const yaw=Math.atan2(p.run.dx,p.run.dz)+(p.direction<0?Math.PI:0)+(1-turn)*Math.PI;
   for(const w of p.members){
    const q=poseOn(p,w.offset),d=distance(q,player);
    // Do not impede an approaching player or let an occupied street prop
    // become a trapped actor. Restored space permits the next safe step.
    if(d<.62||!this.clear(q.x,q.z,.35))continue;
    this.rig.pose(q.x,q.y,q.z,yaw,w.outfit,w.phase,p.pace,seconds,d<(this.mobile?12:20));
   }
  }
  this.rig.flush();
 }
 stats(){return {...this.rig.stats(),pedestrianRoutes:this.active.length,pedestrianRejectedRoutes:this.blocked,pedestrianStanding:this.active.reduce((n,p)=>n+(p.wait>0?p.members.length:0),0)}}
 dispose(){this.active=[];this.pending=[];this.rig.dispose()}
}
