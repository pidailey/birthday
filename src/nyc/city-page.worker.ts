import {readCityBytes,type Page} from "./city-page-data.ts";
const jobs=new Map<number,AbortController>();
self.onmessage=({data}:{data:{id:number;base:string;page?:Page;cancel?:boolean}})=>{
  const {id,base,page,cancel}=data;
  if(cancel){jobs.get(id)?.abort();return}
  const controller=new AbortController();
  jobs.set(id,controller);
  void readCityBytes(base,page,controller.signal).then(bytes=>{
    if(!controller.signal.aborted)self.postMessage({id,bytes},{transfer:[bytes]});
  }).catch(error=>{
    if(!controller.signal.aborted)self.postMessage({id,error:String(error)});
  }).finally(()=>jobs.delete(id));
};
