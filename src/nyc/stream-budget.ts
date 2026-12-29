import type {Group,Mesh} from "three";
export type StreamSteps<T> = Generator<void,T,void>;
export function drainSteps<T>(steps:StreamSteps<T>):T{
  for(;;){const next=steps.next();if(next.done)return next.value}
}
// Yield between geometry units. One shared bounded slice per animation frame.
// A single expensive unit (triangulation/driver upload) may still overrun.
export function disposeUnpublished(group:Group){
  group.traverse(o=>{const mesh=o as Mesh;if(mesh.isMesh){mesh.geometry.dispose();mesh.dispose()}});
  group.clear();
}
type Work={steps:StreamSteps<void>;valid:()=>boolean;resolve:(complete:boolean)=>void;reject:(cause:unknown)=>void;measure:(ms:number)=>void};
export class FrameWorkQueue {
  readonly viewBudget=new ViewWorkBudget();
  private jobs:Work[]=[];
  private frame=0;
  slices=0;
  maxSliceMs=0;
  private readonly mobile:boolean;
  constructor(mobile:boolean){this.mobile=mobile}
  get busy(){return this.jobs.length>0}
  run(steps:StreamSteps<void>,valid:()=>boolean,measure=(ms:number)=>{void ms}){
    return new Promise<boolean>((resolve,reject)=>{this.jobs.push({steps,valid,resolve,reject,measure});this.schedule()})
  }
  cancelInvalid(){
    const invalid=this.jobs.filter(job=>!job.valid());
    this.jobs=this.jobs.filter(job=>job.valid());
    for(const job of invalid)this.cancel(job);
    if(!this.jobs.length&&this.frame){cancelAnimationFrame(this.frame);this.frame=0}
  }
  private cancel(job:Work){
    try{job.steps.return();job.resolve(false)}catch(err){job.reject(err)}
  }
  private schedule(){
    if(this.frame||!this.jobs.length)return;
    this.frame=requestAnimationFrame(()=>{
      this.frame=0;this.cancelInvalid();const job=this.jobs[0];if(!job)return;
      const start=performance.now(),deadline=start+this.viewBudget.slice(start,this.mobile);
      try{
        let done=false;
        for(let i=0;i<512;i++){
          if(!job.valid()){this.jobs.shift();this.cancel(job);break}
          if(job.steps.next().done){done=true;break}
          if(performance.now()>=deadline)break;
        }
        if(done){this.jobs.shift();job.resolve(true)}
      }catch(err){this.jobs.shift();job.reject(err)}
      finally{const ms=performance.now()-start;job.measure(ms);this.slices++;this.maxSliceMs=Math.max(this.maxSliceMs,ms);this.schedule()}
    })
  }
}

// While the camera turns, reserve most of the frame for newly visible
// shaders and geometry. Continue advancing even during continuous input.
export class ViewWorkBudget {
  private until=0;
  private last?:{x:number;z:number};
  observe(view:{x:number;z:number},now:number){
    if(this.last&&Math.hypot(view.x-this.last.x,view.z-this.last.z)>.008)this.until=now+180;
    this.last={x:view.x,z:view.z};
  }
  slice(now:number,mobile:boolean){
    return now<this.until?1:mobile?3:3.5;
  }
}
