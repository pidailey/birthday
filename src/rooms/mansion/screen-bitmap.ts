// Some browser/driver combinations leave createImageBitmap pending rather
// than rejecting. Bound the async export so the existing tiny direct-canvas
// fallback can keep ambient screen lighting responsive. A late successful
// export must be released even when the caller has moved on.
export const SCREEN_BITMAP_DEADLINE=900;
type Closeable={close():void};
export function boundedScreenBitmap<T extends Closeable>(pending:Promise<T>,timeout=SCREEN_BITMAP_DEADLINE,signal?:AbortSignal):Promise<T>{
 return new Promise((resolve,reject)=>{
  let done=false;
  let timer:ReturnType<typeof setTimeout>|undefined;
  function cleanup(){clearTimeout(timer);signal?.removeEventListener("abort",abort);}
  function cancel(message:string){
   if(done)return;done=true;cleanup();reject(new Error(message));
  }
  function abort(){cancel("Screen bitmap sample canceled");}
  if(signal?.aborted)abort();
  else{
   signal?.addEventListener("abort",abort,{once:true});
   timer=setTimeout(()=>cancel("Screen bitmap sample timed out"),Math.max(1,timeout));
  }
  void pending.then(bitmap=>{
   if(done){try{bitmap.close();}catch{/* already released */}return;}
   done=true;cleanup();resolve(bitmap);
  },error=>{
   if(done)return;
   done=true;cleanup();reject(error);
  });
 });
}

// Timing out the caller does not cancel the driver's actual bitmap export.
// Keep its slot occupied until the physical promise settles, even across
// source switches. This prevents accumulating hung decoder jobs.
export class ScreenBitmapGate {
 private busy=false;
 private idleWaiters=new Set<()=>void>();
 get pending(){return this.busy;}
 // Wait for the physical decode, not just the canceled/timed-out caller.
 // Remove each bounded waiter on expiry or departure; a hung driver promise
 // cannot accumulate retained room-reentry callbacks.
 waitIdle(timeout=SCREEN_BITMAP_DEADLINE,signal?:AbortSignal):Promise<boolean>{
  if(signal?.aborted)return Promise.resolve(false);
  if(!this.busy)return Promise.resolve(true);
  return new Promise(resolve=>{
   let done=false,timer:ReturnType<typeof setTimeout>|undefined;
   const finish=(ready:boolean)=>{
    if(done)return;done=true;clearTimeout(timer);this.idleWaiters.delete(idle);
    signal?.removeEventListener("abort",abort);resolve(ready&&!signal?.aborted);
   };
   const idle=()=>finish(true),abort=()=>finish(false);
   this.idleWaiters.add(idle);
   signal?.addEventListener("abort",abort,{once:true});
   timer=setTimeout(()=>finish(false),Math.max(1,timeout));
   if(signal?.aborted)abort();
  });
 }
 private releasePhysical(){
  this.busy=false;const waiters=[...this.idleWaiters];this.idleWaiters.clear();
  for(const done of waiters)done();
 }
 async export<T extends Closeable>(start:()=>Promise<T>,timeout=SCREEN_BITMAP_DEADLINE,signal?:AbortSignal){
  if(this.busy||signal?.aborted)throw Error("Bitmap export unavailable");
  this.busy=true;
  const physical=Promise.resolve().then(()=>{if(signal?.aborted)throw Error("Bitmap export canceled");return start();});
  void physical.then(()=>this.releasePhysical(),()=>this.releasePhysical());
  return boundedScreenBitmap(physical,timeout,signal);
 }
}
