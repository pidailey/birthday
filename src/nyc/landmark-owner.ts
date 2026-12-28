import type {Group,Object3D} from "three";
import type {Tile} from "./model.ts";
export type LandmarkEntry={tile:Tile;projected:Tile;mesh:Group};
type Entry=LandmarkEntry;
type State="loading"|"ready"|"active";
type Slot={entry:Entry;controller:AbortController;state:State;model?:Group;commitStarted?:boolean};
type Point={x:number;z:number};
export type LandmarkOwnership={
  assetBytes:number;triangleBudget:number;textureBudget:number;center:Point;loadRadius:number;
  verified:(tile:Tile)=>boolean; matches:(tile:Tile)=>boolean;
  load:(signal:AbortSignal)=>Promise<Group>;release:(model:Group)=>void;
  fallback:(root:Object3D,visible:boolean)=>number;
};
/** Single model residency. Per-asset loader owns exact mesh/texture budget
 * and provenance; collision publication belongs to the caller's synchronous
 * commit/rollback. A future landmark must provide its own validated manifest,
 * clearances, replacement scope and capacity rather than inherit this asset. */
export class LandmarkOwner{
  private slot?:Slot;
  private failed=false;
  private disposed=false;
  private committing=false;private retiring=false;private faultCount=0;private fault?:unknown;
  private readonly spec:LandmarkOwnership;
  constructor(spec:LandmarkOwnership){this.spec=spec}
  active(entry?:Entry){const s=this.slot;return !!s&&s.state==="active"&&(!entry||s.entry===entry)&&s.model?.parent===s.entry.mesh&&s.model.visible===true}
  get diagnosticError(){return this.fault}
  status(){return {state:this.slot?.state??(this.failed?"failed":"fallback"),assetBytes:this.slot?.model?this.spec.assetBytes:0,triangleBudget:this.spec.triangleBudget,textureBudget:this.spec.textureBudget,...(this.faultCount?{faults:this.faultCount}:{})}}
  private cleanup(steps:readonly (()=>void)[],errors:unknown[]=[]){
    for(const step of steps)try{step()}catch(error){errors.push(error)}
    if(errors.length){this.faultCount+=errors.length;this.fault=errors.length===1?errors[0]:new AggregateError(errors,"Landmark handoff or retirement failed.")}
  }
  private release(s:Slot,rollback:()=>void,restoreObstruction:boolean,errors:unknown[]=[]){
    const model=s.model;
    const steps=[()=>s.controller.abort()];
    if(restoreObstruction)steps.push(rollback);
    steps.push(()=>{this.spec.fallback(s.entry.mesh,true)});
    if(model)steps.push(()=>this.spec.release(model));
    this.retiring=true;
    try{this.cleanup(steps,errors)}finally{this.retiring=false}
  }
  sync(entry:Entry|undefined,player:Point,canCommit:()=>boolean,commit:()=>void,rollback:()=>void){
    if(this.disposed||this.failed||this.committing||this.retiring||!entry||!this.spec.verified(entry.tile)||!this.spec.matches(entry.projected))return;
    if(!this.slot){
      if(Math.hypot(player.x-this.spec.center.x,player.z-this.spec.center.z)>this.spec.loadRadius)return;
      const s:Slot={entry,controller:new AbortController(),state:"loading"};this.slot=s;
      void this.spec.load(s.controller.signal).then(model=>{
        if(this.disposed||this.slot!==s||s.controller.signal.aborted){this.cleanup([()=>this.spec.release(model)]);return}
        s.model=model;s.state="ready";
      }).catch(error=>{if(this.slot===s&&!s.controller.signal.aborted){this.slot=undefined;this.failed=true;this.cleanup([],[error])}});
      return;
    }
    const s=this.slot;
    if(s.entry!==entry||s.state!=="ready"||!s.model||!entry.mesh.parent||!entry.mesh.visible)return;
    this.committing=true;
    const live=()=>this.slot===s&&!this.disposed&&!s.controller.signal.aborted;
    try{
      if(!canCommit()||!live())return;
      if(!this.spec.fallback(entry.mesh,false))throw Error("Landmark fallback carrier missing.");
      if(!live())return;
      entry.mesh.add(s.model);
      // Native Object3D.add dispatches synchronous added/childadded
      // callbacks. They can dispose, evict or revoke this owner.
      if(!live())return;
      if(s.model.parent!==entry.mesh||!this.spec.verified(entry.tile)||!this.spec.matches(entry.projected)){
        this.evict(entry,rollback);return;
      }
      // The synchronous mount callback may have changed local occupancy
      // without retiring the owner. Keep the still-valid staged model
      // detached for a later safe attempt rather than publish an obstruction.
      if(!canCommit()){
        if(live()){s.model.removeFromParent();if(live())this.spec.fallback(entry.mesh,true)}
        return;
      }
      if(!live())return;
      s.model.visible=true;s.commitStarted=true;
      commit();
      if(!live()){
        // A callback can retire during commit itself, then continue writing
        // the old obstruction/visibility. Undo that late publication too.
        this.cleanup([rollback,()=>{this.spec.fallback(entry.mesh,true)}]);return;
      }
      if(!this.spec.verified(entry.tile)||!this.spec.matches(entry.projected)){this.evict(entry,rollback);return}
      s.state="active";
    }catch(error){
      if(live()){
        this.slot=undefined;this.failed=true;this.release(s,rollback,true,[error]);
      }else if(s.commitStarted)this.cleanup([rollback,()=>{this.spec.fallback(entry.mesh,true)}],[error]);
      else this.cleanup([],[error]);
    }finally{this.committing=false}
  }
  evict(entry:Entry,rollback:()=>void){
    const s=this.slot;if(!s||s.entry!==entry)return;
    this.slot=undefined;
    this.release(s,rollback,s.state==="active"||!!s.commitStarted);
  }
  dispose(rollback:()=>void){this.disposed=true;const s=this.slot;if(s)this.evict(s.entry,rollback)}
}
