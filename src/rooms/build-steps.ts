// Offline bakers consume exactly the same construction order in one turn.
export function finishBuild<T>(steps:Generator<void,T,void>):T {
  for(;;){
    const step=steps.next();
    if(step.done)return step.value;
  }
}

// Let the splash paint and input run between synchronous construction units.
// A hidden tab may have no animation frames. Never leave startup waiting on one.
export function yieldBuild(signal:AbortSignal){
  signal.throwIfAborted();
  return new Promise<void>((resolve,reject)=>{
    const timer=setTimeout(resume,64);
    const frame=requestAnimationFrame(resume);
    function resume(){
      clearTimeout(timer);
      cancelAnimationFrame(frame);
      signal.removeEventListener("abort",resume);
      if(signal.aborted)reject(signal.reason);
      else resolve();
    }
    signal.addEventListener("abort",resume,{once:true});
  });
}

export async function runBuild<T>(steps:Generator<void,T,void>,signal:AbortSignal,
  pause=yieldBuild,clock=()=>performance.now()){
  let start=clock();
  try{
    for(;;){
      signal.throwIfAborted();
      const step=steps.next();
      if(step.done)return step.value;
      if(clock()-start>=7){
        await pause(signal);
        start=clock();
      }
    }
  }catch(error){
    steps.return(undefined as T);
    throw error;
  }
}

export async function waitForFirstFrame(done:()=>boolean,signal:AbortSignal,
  pause=yieldBuild,clock=()=>performance.now()){
  const deadline=clock()+8000;
  while(!done()&&clock()<deadline)await pause(signal);
}
