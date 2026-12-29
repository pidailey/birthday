// A trace holds its particular renderer until its asynchronous retirement.
// A different renderer installed by recovery is free to present immediately.
export function createPhotoTraceOwner<T extends object>(){
 let owner:T|undefined,active:AbortController|undefined;
 return{
  begin(renderer:T,job:AbortController){owner=renderer;active=job;},
  owns(renderer:T){return active!==undefined&&owner===renderer;},
  cancel(){active?.abort();},
  finish(job:AbortController){if(active===job){owner=active=undefined;}},
 };
}
