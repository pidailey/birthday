// No sample-dispatch backlog: await already submitted work before allowing
// another dispatch. Cold ray kernels can legitimately take >45s on a shared or
// software GPU. Preserve the existing still-progress window; abort and rejection
// are immediate. Retirement uses its own short best-effort timeout.
export const TRACE_PROGRESS_TIMEOUT_MS=600000;
export async function traceFence(queue:Pick<GPUQueue,"onSubmittedWorkDone">,signal:AbortSignal,ms=TRACE_PROGRESS_TIMEOUT_MS){
 signal.throwIfAborted();
 let timer:ReturnType<typeof setTimeout>|undefined,abort:()=>void=()=>{};
 try{
  await Promise.race([queue.onSubmittedWorkDone(),new Promise<void>((_,reject)=>{
   abort=()=>reject(new DOMException("Capture cancelled","AbortError"));
   signal.addEventListener("abort",abort,{once:true});
   timer=setTimeout(()=>reject(Error("Trace timed out. Use Ray trace or Capture PNG.")),ms);
  })]);
 }finally{clearTimeout(timer);signal.removeEventListener("abort",abort)}
}
