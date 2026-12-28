import type {Group} from "three";
import type {Building,Tile} from "./model.ts";
import {buildingBounds,tileOrigin,distanceToSegment} from "./model.ts";
import type {CityMaterials} from "./materials.ts";
import type {TileDetail} from "./detail-sidecars.ts";
import {cityBuildingProfileFromTile} from "./facade-architecture/city-building-profile.ts";
import {planOriginalFacade,type OriginalFacadePlan} from "./facade-architecture/regenerated-building.ts";
import {historicalCrownFor} from "./historical-crown.ts";
import {isRawEstateSeamPart,isRepairedEstateSeamPart} from "./estate-seam.ts";
import {maskableFacadeOwner,setFacadeOwners} from "./facade-owner-mask.ts";
import {RegeneratedFacadeStage,retireRegeneratedGroup,type RegeneratedFacade} from "./regenerated-facade-stage.ts";

export type FacadeResident={tile:Tile;projected:Tile;mesh:Group;sidecar?:TileDetail};
type Candidate={entry:FacadeResident;building:Building;distance:number;order:number;version:string};
type Active={facade:RegeneratedFacade;version:string};
type Pending={candidate:Candidate;stage:RegeneratedFacadeStage};
type Prepared={candidate:Candidate;facade:RegeneratedFacade};
type Policy={radius:number;hold:number;triangles:number;bytes:number;draws:number;cells:number;meshes:number;ms:number};
const desktop:Policy={radius:64,hold:16,triangles:1_800_000,bytes:48*1024*1024,draws:640,cells:1024,meshes:6,ms:4};
const mobile:Policy={radius:40,hold:12,triangles:650_000,bytes:16*1024*1024,draws:240,cells:384,meshes:3,ms:2};
const same=(a:Candidate,b:Candidate)=>a.entry===b.entry&&a.building===b.building&&a.version===b.version;
const version=(e:FacadeResident,b:Building)=>JSON.stringify(e.sidecar?.recipes.get(b)??null);
const bytes=(a:Active)=>a.facade.cost.matrixBytes+a.facade.cost.geometryBytes;
const cost=(p:OriginalFacadePlan)=>p.cost.instances*8*64; // conservative matrix admission estimate; exact measured after staging.
export type RegeneratedOwnerHooks={
  /** A visible admitted actual whole-asset owner takes precedence. */
  excludeWhole?:(entry:FacadeResident,b:Building)=>boolean;
  wallTop?:(entry:FacadeResident,b:Building)=>number|undefined;
  changed?:()=>void;
};

/** Resident full-height facades. One staged complete owner at a time, with
 * closest-first admission and soft total budgets. If the *nearest* actual
 * valid owner exceeds the soft budget, evict lower priority groups and stage
 * that entire owner alone; never permanently reject it on floor/size count.
 * Its original wall/cornice and legacy near facade remain until commit. */
export class RegeneratedFacadeOwner{
  private readonly materials:CityMaterials;
  private readonly hooks:RegeneratedOwnerHooks;
  private readonly live=new Map<FacadeResident,Map<Building,Active>>();
  private readonly versions=new WeakMap<FacadeResident,number>();
  private readonly failed=new WeakMap<Building,string>();
  private pending?:Pending;
  private prepared?:Prepared;
  private policy=desktop;
  private disposed=false;
  private retirementFaults=0;
  private lastFailure:unknown;
  private readonly plans=new WeakMap<Building,{version:string;value:ReturnType<RegeneratedFacadeOwner["plan"]>}>();
  private readonly measured=new WeakMap<Building,{version:string;bytes:number;triangles:number;draws:number}>();
  constructor(materials:CityMaterials,hooks:RegeneratedOwnerHooks={}){this.materials=materials;this.hooks=hooks}
  revision(entry:FacadeResident){return this.versions.get(entry)??0}
  private bump(entry:FacadeResident){this.versions.set(entry,this.revision(entry)+1)}
  diagnosticError(){return this.lastFailure}
  private fault(error:unknown,retirement=false){this.lastFailure=error;if(retirement)this.retirementFaults++}
  private changed(){try{this.hooks.changed?.()}catch(e){this.fault(e)}}
  private release(group:Group){try{retireRegeneratedGroup(group)}catch(e){this.fault(e,true)}}
  active(entry:FacadeResident):ReadonlySet<Building>{return new Set(this.live.get(entry)?.keys()??[])}
  hasPrepared(entry:FacadeResident){return this.prepared?.candidate.entry===entry}
  prospective(entry:FacadeResident):ReadonlySet<Building>{
    const set=new Set(this.active(entry));if(this.prepared?.candidate.entry===entry)set.add(this.prepared.candidate.building);return set;
  }
  private excluded(e:FacadeResident,b:Building){return !!this.hooks.excludeWhole?.(e,b)}
  private distance(e:FacadeResident,b:Building,point:{x:number;z:number}){
    const o=tileOrigin(e.projected.id),bounds=buildingBounds(b[5]),x=point.x-o.x,z=point.z-o.z;
    const broad=Math.hypot(Math.max(0,bounds.x1-x,x-bounds.x2),Math.max(0,bounds.z1-z,z-bounds.z2));
    if(broad>this.policy.radius+this.policy.hold)return broad;
    // Exact all-ring boundary distance. An enormous concave building's AABB
    // can include a nearby different building or walkable courtyard; do not
    // consume the entire nearest-owner budget merely because that box hits.
    let nearest=Infinity;
    for(const ring of b[5])for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2){
      nearest=Math.min(nearest,distanceToSegment(x,z,ring[j]/10,ring[j+1]/10,ring[i]/10,ring[i+1]/10).distance);
    }
    return nearest;
  }
  private retire(e:FacadeResident,b:Building){
    const group=this.live.get(e);const a=group?.get(b);if(!group||!a)return;
    const next=new Set(group.keys());next.delete(b);
    // Restore exact fallback before removing any visible generated geometry.
    setFacadeOwners(e.mesh,next);group.delete(b);if(!group.size)this.live.delete(e);
    try{this.release(a.facade.group)}finally{this.bump(e);this.changed()};
  }
  private clearPending(){const pending=this.pending;this.pending=undefined;if(pending)try{pending.stage.dispose()}catch(e){this.fault(e,true)}}
  private clearPrepared(){
    const r=this.prepared;if(!r)return;this.prepared=undefined;try{this.release(r.facade.group)}finally{this.bump(r.candidate.entry)};
  }
  /** Synchronous actual-model handoff. Dispose only this exact generated
   * owner/pending stage, restore its coarse index, then actual caller hides
   * its own entire fallback before the JS frame can present either. */
  withdraw(entry:FacadeResident,building:Building){
    if(this.pending?.candidate.entry===entry&&this.pending.candidate.building===building)this.clearPending();
    if(this.prepared?.candidate.entry===entry&&this.prepared.candidate.building===building)this.clearPrepared();
    this.retire(entry,building);
  }
  evict(entry:FacadeResident){
    if(this.pending?.candidate.entry===entry)this.clearPending();
    if(this.prepared?.candidate.entry===entry)this.clearPrepared();
    const group=this.live.get(entry);
    if(group){setFacadeOwners(entry.mesh,new Set());this.live.delete(entry);try{for(const a of group.values())this.release(a.facade.group)}finally{this.bump(entry);this.changed()}}
  }
  private plan(c:Candidate){
    const profile=cityBuildingProfileFromTile(c.building,isRepairedEstateSeamPart(c.entry.tile,c.building)?undefined:c.entry.sidecar);
    const historical=historicalCrownFor(c.entry.tile,c.building),top=historical?.wallTop??this.hooks.wallTop?.(c.entry,c.building);
    const plan=planOriginalFacade(c.building,profile,{wallTopM:top});
    return plan?{profile,plan}:null;
  }
  reconcile(entries:readonly FacadeResident[],point:{x:number;z:number},compact:boolean,enabled=true){
    if(this.disposed)return;this.policy=compact?mobile:desktop;
    if(!enabled){for(const e of [...this.live.keys()])this.evict(e);this.clearPending();this.clearPrepared();return}
    const p=this.policy,entriesSet=new Set(entries),all:Candidate[]=[];
    for(const e of entries){
      const live=this.live.get(e),source=e.projected===e.tile?undefined:new Set(e.tile.b);
      for(let i=0;i<e.projected.b.length;i++){
        const b=e.projected.b[i],held=live?.has(b)??false,d=this.distance(e,b,point);
        if(!Number.isFinite(d)||d>p.radius+(held?p.hold:0)||isRawEstateSeamPart(e.tile,b)||source&&!source.has(b)&&!isRepairedEstateSeamPart(e.tile,b)||this.excluded(e,b)||!maskableFacadeOwner(e.mesh,b))continue;
        all.push({entry:e,building:b,distance:d,version:version(e,b),order:i});
      }
    }
    all.sort((a,b)=>a.distance-b.distance||a.entry.tile.id.localeCompare(b.entry.tile.id)||a.order-b.order);
    const viable=new Set(all.map(c=>c.building));
    for(const [e,group] of [...this.live])for(const b of [...group.keys()])if(!entriesSet.has(e)||!viable.has(b))this.retire(e,b);
    const need=all.filter(c=>c.distance<=p.radius&&this.live.get(c.entry)?.get(c.building)?.version!==c.version&&this.failed.get(c.building)!==c.version);
    if(this.prepared&&!need.some(c=>same(c,this.prepared!.candidate)))this.clearPrepared();
    if(this.pending){
      const latest=need.find(c=>same(c,this.pending!.candidate));
      // Compare both distances at the current position, never the distance
      // when a many-frame high-rise job originally began. A one-metre
      // hysteresis avoids restarting on tiny camera jitter.
      if(!latest||need[0]&&need[0].distance+1<latest.distance)this.clearPending();
      else this.pending.candidate=latest;
    }
    if(this.prepared){
      const r=this.prepared,idx=all.findIndex(c=>same(c,r.candidate)),nearest=idx===0;
      const held=[...this.live].flatMap(([entry,g])=>[...g].filter(([b])=>b!==r.candidate.building||entry!==r.candidate.entry)
        .map(([building,a])=>({entry,building,a,rank:all.findIndex(x=>x.entry===entry&&x.building===building)})));
      let triangles=held.reduce((n,x)=>n+x.a.facade.cost.triangles,0),memory=held.reduce((n,x)=>n+bytes(x.a),0),draws=held.reduce((n,x)=>n+x.a.facade.cost.draws,0);
      const actual=r.facade.cost,actualBytes=actual.matrixBytes+actual.geometryBytes;
      const fits=()=>triangles+actual.triangles<=p.triangles&&memory+actualBytes<=p.bytes&&draws+actual.draws<=p.draws;
      for(const victim of held.filter(x=>x.rank>idx).sort((a,b)=>b.rank-a.rank)){
        if(fits())break;this.retire(victim.entry,victim.building);
        triangles-=victim.a.facade.cost.triangles;memory-=bytes(victim.a);draws-=victim.a.facade.cost.draws;
      }
      if(!fits()&&!nearest){this.clearPrepared();return} // measured estimate prevents repeat staging until closer/capacity opens
      return;
    }
    if(this.pending||!need.length)return;
    // The first needed candidate can be blocked by currently visible closer
    // groups. Try it only if it fits or is actually closest (always allowed).
    const c=need[0],nearest=all.find(x=>x.distance<=p.radius);
    let pp:ReturnType<RegeneratedFacadeOwner["plan"]>;
    try{const cached=this.plans.get(c.building);if(cached?.version===c.version)pp=cached.value;else{pp=this.plan(c);this.plans.set(c.building,{version:c.version,value:pp})}}catch{this.failed.set(c.building,c.version);return}
    if(!pp){this.failed.set(c.building,c.version);return}
    const isNearest=nearest?.building===c.building&&nearest.entry===c.entry;
    const ranks=new Map(all.map((x,i)=>[x.building,i])),cRank=ranks.get(c.building)!;
    const held=[...this.live].flatMap(([entry,group])=>[...group].filter(([b])=>b!==c.building||entry!==c.entry).map(([building,a])=>({entry,building,a,rank:ranks.get(building)??Infinity})));
    let triangles=held.reduce((n,x)=>n+x.a.facade.cost.triangles,0),memory=held.reduce((n,x)=>n+bytes(x.a),0),draws=held.reduce((n,x)=>n+x.a.facade.cost.draws,0);
    const measured=this.measured.get(c.building),known=measured?.version===c.version?measured:undefined;
    const fits=()=>triangles+pp!.plan.cost.triangles<=p.triangles&&memory+(known?.bytes??cost(pp!.plan))<=p.bytes&&draws+(known?.draws??1)<=p.draws;
    for(const victim of held.filter(x=>x.rank>cRank).sort((a,b)=>b.rank-a.rank)){
      if(fits())break;
      this.retire(victim.entry,victim.building);triangles-=victim.a.facade.cost.triangles;memory-=bytes(victim.a);draws-=victim.a.facade.cost.draws;
    }
    if(!fits()&&!isNearest)return; // defer, NOT reject; approaching makes it highest priority
    // Nearest extreme owner may exceed any soft cap; one job proceeds in
    // bounded pages. CPU allocation never requires cloning the whole city.
    this.pending={candidate:c,stage:new RegeneratedFacadeStage(c.building,pp.profile,pp.plan,this.materials)};
  }
  pump(){
    const pending=this.pending;if(this.disposed||!pending)return;
    try{
      pending.stage.step(this.policy.cells,this.policy.meshes,this.policy.ms);
      if(!pending.stage.ready)return;
      const facade=pending.stage.take();this.pending=undefined;
      this.measured.set(pending.candidate.building,{version:pending.candidate.version,bytes:facade.cost.matrixBytes+facade.cost.geometryBytes,triangles:facade.cost.triangles,draws:facade.cost.draws});
      this.prepared={candidate:pending.candidate,facade};this.bump(pending.candidate.entry);
    }catch(e){this.failed.set(pending.candidate.building,pending.candidate.version);this.pending=undefined;try{pending.stage.dispose();this.fault(e)}catch(cleanup){this.fault(new AggregateError([e,cleanup],"Generated facade stage failed during cleanup."),true)}}
  }
  /** Called only after the new legacy-detail generation successfully excludes
   * prospective(entry). No visible seam or old near overlay is published. */
  commitPrepared(entry:FacadeResident){
    const ready=this.prepared;if(!ready||ready.candidate.entry!==entry)return false;
    const {candidate:c,facade}=ready,prev=this.live.get(entry)??new Map<Building,Active>(),old=prev.get(c.building),before=new Set(prev.keys()),after=new Set(before);after.add(c.building);
    if(this.disposed||this.excluded(entry,c.building)||!entry.mesh.parent||!entry.mesh.visible||version(entry,c.building)!==c.version){
      this.clearPrepared();return false;
    }
    this.prepared=undefined;
    try{
      setFacadeOwners(entry.mesh,after);
      entry.mesh.add(facade.group);
      prev.set(c.building,{facade,version:c.version});this.live.set(entry,prev);
    }catch(e){
      const errors:unknown[]=[e];this.failed.set(c.building,c.version);
      try{setFacadeOwners(entry.mesh,before)}catch(rollback){errors.push(rollback)}
      try{retireRegeneratedGroup(facade.group)}catch(cleanup){errors.push(cleanup)}
      const fault=errors.length===1?e:new AggregateError(errors,"Generated facade commit failed during rollback.");
      this.fault(fault,errors.length>1);throw fault;
    }
    try{if(old)this.release(old.facade.group)}finally{this.changed()}
    return true;
  }
  status(){
    const a=[...this.live.values()].flatMap(x=>[...x.values()]),p=this.pending?.stage.progress;
    return {regeneratedOwners:a.length,regeneratedCells:a.reduce((n,x)=>n+x.facade.cost.cells,0),regeneratedTriangles:a.reduce((n,x)=>n+x.facade.cost.triangles,0),
      regeneratedDraws:a.reduce((n,x)=>n+x.facade.cost.draws,0),regeneratedBytes:a.reduce((n,x)=>n+bytes(x),0),regeneratedPending:p??null,regeneratedReady:!!this.prepared,regeneratedRetirementFaults:this.retirementFaults,regeneratedLastError:this.lastFailure instanceof Error?this.lastFailure.message:this.lastFailure?"Generated facade unavailable.":""};
  }
  dispose(){for(const e of [...this.live.keys()])this.evict(e);this.clearPending();this.clearPrepared();this.disposed=true}
}
