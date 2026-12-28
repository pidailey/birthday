import {LandmarkOwner,type LandmarkEntry} from "../landmark-owner.ts";
import type {CityMaterials} from "../materials.ts";
import {CARNEGIE_CENTER,CARNEGIE_MODEL_BYTES,CARNEGIE_MAX_TEXTURE_DIMENSION,CARNEGIE_TEXTURE_MIPS,CARNEGIE_TRIANGLES,carnegieVerified,hasCarnegiePart,carnegieFallbackVisible,loadCarnegieResidual} from "./carnegie-identity.ts";
import {currentCarnegieResidualPlan,type CarnegieResidualPlan} from "./carnegie-residual.ts";
import {buildCarnegieCandidate,disposeCarnegieCandidate,type CarnegieGPUContext} from "./carnegie-stage.ts";
type Point={x:number;z:number};
type Hooks={safe:(p:CarnegieResidualPlan)=>boolean;commit:(p:CarnegieResidualPlan)=>void;rollback:()=>void};
type Slot={entry:LandmarkEntry;owner:LandmarkOwner;ctx:CarnegieGPUContext;plan?:CarnegieResidualPlan;rollback:()=>void};
const radius=90,retireRadius=150;
export class CarnegieLandmark{
  private slot?:Slot;
  private disposed=false;
  private gpuQuarantined=false;
  private lastFault?:unknown;
  private readonly materials:CityMaterials;private readonly loadPlan:typeof loadCarnegieResidual;private readonly buildCandidate:typeof buildCarnegieCandidate;
  constructor(materials:CityMaterials,loadPlan=loadCarnegieResidual,buildCandidate=buildCarnegieCandidate){this.materials=materials;this.loadPlan=loadPlan;this.buildCandidate=buildCandidate}
  active(entry?:LandmarkEntry){return !!this.slot?.owner.active(entry)}
  get diagnosticError(){return this.slot?.owner.diagnosticError??this.lastFault}
  status(){return this.slot?.owner.status()??{state:this.gpuQuarantined?"renderer-reset-fallback":"fallback",assetBytes:0,triangleBudget:CARNEGIE_TRIANGLES,textureBudget:CARNEGIE_TEXTURE_MIPS,...(this.lastFault!==undefined?{faults:1}:{})}}
  sync(entry:LandmarkEntry|undefined,player:Point,ctx:CarnegieGPUContext|undefined,hooks:Hooks){
    if(this.disposed||this.gpuQuarantined)return;
    const distance=Math.hypot(player.x-CARNEGIE_CENTER.x,player.z-CARNEGIE_CENTER.z);
    const old=this.slot;if(old&&(old.entry!==entry||old.ctx.key!==ctx?.key||!old.ctx.valid()||distance>retireRadius||!carnegieVerified(old.entry.tile)||!hasCarnegiePart(old.entry.projected)))this.evict(old.entry);
    if(!entry||!ctx||ctx.limit<CARNEGIE_MAX_TEXTURE_DIMENSION||!ctx.valid()||!carnegieVerified(entry.tile)||!hasCarnegiePart(entry.projected))return;
    if(!this.slot){
      if(distance>radius||!ctx.ready())return;
      const slot:Slot={entry,ctx,rollback:hooks.rollback,owner:new LandmarkOwner({
        assetBytes:CARNEGIE_MODEL_BYTES,triangleBudget:CARNEGIE_TRIANGLES,textureBudget:CARNEGIE_TEXTURE_MIPS,center:CARNEGIE_CENTER,loadRadius:radius,verified:carnegieVerified,matches:hasCarnegiePart,
        fallback:carnegieFallbackVisible,release:disposeCarnegieCandidate,load:async signal=>{
          const c=new AbortController(),stop=()=>c.abort();signal.addEventListener("abort",stop,{once:true});if(signal.aborted)stop();
          let timer:ReturnType<typeof setTimeout>|undefined;
          let canceled=false;
          const work=(async()=>{
            const plan=await this.loadPlan(entry.tile,c.signal);if(c.signal.aborted)throw Error("Carnegie owner canceled.");
            slot.plan=plan;
            const model=await this.buildCandidate(plan,entry,this.materials,ctx,c.signal);
            if(canceled||c.signal.aborted){disposeCarnegieCandidate(model);throw Error("Carnegie owner retired.")}
            return model;
          })();
          const deadline=new Promise<never>((_,reject)=>{
            timer=setTimeout(()=>{canceled=true;c.abort();reject(Error("Carnegie asset staging timed out."))},55000);
            c.signal.addEventListener("abort",()=>{canceled=true;reject(Error("Carnegie asset staging canceled."))},{once:true});
            if(c.signal.aborted){canceled=true;reject(Error("Carnegie asset staging canceled."))}
          });
          try{return await Promise.race([work,deadline])}finally{clearTimeout(timer);signal.removeEventListener("abort",stop)}
        }
      })};
      this.slot=slot;
    }
    const s=this.slot;
    s.owner.sync(entry,player,()=>!!s.plan&&ctx.valid()&&ctx.ready()&&currentCarnegieResidualPlan(s.plan,entry.tile)&&hooks.safe(s.plan),
      ()=>hooks.commit(s.plan!),hooks.rollback);
  }
  evict(entry:LandmarkEntry){const s=this.slot;if(!s||s.entry!==entry)return;this.slot=undefined;s.owner.evict(entry,s.rollback);s.owner.dispose(s.rollback);if(s.owner.diagnosticError!==undefined)this.lastFault=s.owner.diagnosticError}
  rendererRetired(lost=false){if(this.slot){if(lost)this.gpuQuarantined=true;this.evict(this.slot.entry)}}
  dispose(){this.disposed=true;this.rendererRetired()}
}
