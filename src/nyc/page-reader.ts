import {readCityBytes,type Page} from "./city-page-data.ts";
type Completion=(bytes?:ArrayBuffer,error?:Error)=>void;

// A stalled render thread must not race the city request deadlines.
// Transfer the decoded buffer once and keep the existing direct path for
// browsers whose worker creation is unavailable or blocked.
export class PageReader{
  private serial=0;
  private jobs=new Map<number,Completion>();
  private worker?:Worker;
  private unavailable=false;
  private controller=new AbortController();
  get background(){return !!this.worker}
  private close(){
    this.unavailable=true;
    this.worker?.terminate();this.worker=undefined;
    for(const finish of this.jobs.values())finish(undefined,Error("City worker stopped"));
    this.jobs.clear();
  }
  async read(page?:Page,signal=this.controller.signal):Promise<ArrayBuffer>{
    signal.throwIfAborted();
    const base=new URL(import.meta.env.BASE_URL+"city-pages/",document.baseURI).href;
    if(!this.worker&&!this.unavailable&&typeof Worker!=="undefined"){
      try{
        const worker=new Worker(new URL("./city-page.worker.ts",import.meta.url),{type:"module"});
        this.worker=worker;
        worker.onmessage=({data})=>this.jobs.get(data.id)?.(data.bytes,data.error?Error(data.error):undefined);
        worker.onerror=worker.onmessageerror=()=>this.close();
      }catch{this.unavailable=true}
    }
    const worker=this.worker;
    if(!worker)return readCityBytes(base,page,signal);
    const id=++this.serial;
    return new Promise<ArrayBuffer>((resolve,reject)=>{
      const finish:Completion=(bytes,error)=>{
        this.jobs.delete(id);
        signal.removeEventListener("abort",cancel);
        if(bytes)resolve(bytes);else reject(error??Error("Empty worker page"));
      };
      const cancel=()=>{
        finish(undefined,Error("City page cancelled"));
        worker.postMessage({id,cancel:true});
      };
      this.jobs.set(id,finish);
      signal.addEventListener("abort",cancel,{once:true});
      try{worker.postMessage({id,base,page})}catch{this.close()}
    });
  }
  dispose(){this.controller.abort();this.close()}
}
