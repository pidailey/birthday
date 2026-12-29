import {disposeScan,readScan,scans} from "./scan-insets.ts";
import {Mesh,type Group,type MeshStandardMaterial} from "three";
import type {WebGPURenderer} from "three/webgpu";
import {cityFinish} from "./city-finish.ts";
import {CITY_LAYOUT,loadPage,pageBytes,validPage,type Page} from "./city-page.ts";
import {download} from "./pack-cache.ts";
import type {View} from "./detail-priority.ts";
import {TILE} from "./model.ts";

type Candidate={id:string;d:number;e:{mesh:Group};focus:{x:number;z:number}};
type Slot={parent:Group;controller:AbortController;bytes:number;mesh?:Mesh;scan?:Group};
export function selectPages(active:Candidate[],held:Set<string>,view:View,scale:number){
  // A screen-size proxy for a 2.5 m bay, with hysteresis on both axes.
  const reach=Math.max(110,Math.min(400,205*view.scale*scale));
  return active.filter(c=>c.d<=reach+(held.has(c.id)?54:0)).map(c=>{
    const x=TILE/2-c.focus.x,z=TILE/2-c.focus.z;
    const ahead=(x*view.x+z*view.z)/Math.max(1,Math.hypot(x,z));
    return {...c,score:c.d-Math.max(0,ahead)*55-(held.has(c.id)?40:0)};
  }).sort((a,b)=>a.score-b.score||a.id.localeCompare(b.id));
}
export class DesktopPages{
  private index?:Record<string,Page>;
  private requesting=false;
  private next=0;
  private slots=new Map<string,Slot>();
  private failures=new Map<string,number>();
  private finish?:ReturnType<typeof cityFinish>;
  private retired=false;
  private started=false;
  private scale=1;
  private base="";
  private errors=0;
  private reason="";
  private failed(error:unknown){
    this.errors++;this.reason=error instanceof Error?error.message.slice(0,160):"City page unavailable";
  }
  private activeLoads=0;
  private lastMs=0;
  configure(renderer:WebGPURenderer,quality:string){
    this.scale=quality==="ultra"?1.2:quality==="high"?1:.72;
    if(!this.finish||this.started||this.retired)return;
    this.started=true;
    void this.finish.enhance(renderer).catch(error=>this.failed(error));
  }
  private requestIndex(){
    this.requesting=true;
    this.base=import.meta.env.BASE_URL+"city-pages/";
    void download(this.base+"index.json",120000,undefined,fetch,30000,"no-cache").then(({bytes})=>{
      const {version,pages}=JSON.parse(new TextDecoder().decode(bytes));
      if(version!==CITY_LAYOUT.version||!pages||!Object.values<Page>(pages).every(validPage))throw Error("Invalid city pages");
      if(!this.retired)this.index=pages;
    }).catch(error=>{this.next=performance.now()+5000;this.failed(error)}).finally(()=>{this.requesting=false});
  }
  drop(id:string){
    const slot=this.slots.get(id);if(!slot)return;
    this.slots.delete(id);slot.controller.abort();
    if(slot.scan)disposeScan(slot.scan);
    const mesh=slot.mesh;
    if(mesh){mesh.removeFromParent();mesh.geometry.dispose();mesh.dispose()}
  }
  private async load(id:string,p:Page,slot:Slot){
    this.activeLoads++;
    const begin=performance.now();
    try{
      const g=await loadPage(this.base,p,slot.controller.signal);
      if(this.retired||this.slots.get(id)!==slot){g.dispose();return}
      this.finish??=cityFinish();
      const mesh=new Mesh(g,this.finish.material);
      mesh.name="Baked street elevations "+id;mesh.receiveShadow=true;
      slot.mesh=mesh;slot.parent.add(mesh);this.failures.delete(id);
      this.lastMs=performance.now()-begin;
      if(scans[id]){
        try{
          const scan=await readScan(scans[id],slot.controller.signal);
          if(this.slots.get(id)!==slot){disposeScan(scan);return}
          slot.scan=scan;slot.parent.add(scan);
        }catch(error){if(!slot.controller.signal.aborted)this.failed(error)}
      }
    }catch(error){
      if(this.slots.get(id)===slot){this.failed(error);this.failures.set(id,performance.now()+15000);this.drop(id)}
    }finally{this.activeLoads--}
  }
  sync(active:Candidate[],view:View,enabled:boolean){
    if(this.retired)return;
    if(!enabled){for(const id of this.slots.keys())this.drop(id);return}
    const now=performance.now();
    if(!this.index){if(!this.requesting&&active.length&&now>=this.next)this.requestIndex();return}
    const selected=selectPages(active,new Set(this.slots.keys()),view,this.scale);
    const wanted=new Set<string>();let bytes=0;
    for(const {id} of selected){
      const p=this.index[id];if(!p||now<(this.failures.get(id)??0))continue;
      if(bytes+pageBytes(p.cells)>48*1024*1024)continue;
      bytes+=pageBytes(p.cells);wanted.add(id);
      if(wanted.size===(this.scale>1?6:4))break;
    }
    for(const id of this.slots.keys())if(!wanted.has(id))this.drop(id);
    for(const {id,e} of selected){
      if(!wanted.has(id)||this.slots.has(id)||this.activeLoads>=2)continue;
      const p=this.index[id],slot={parent:e.mesh,controller:new AbortController(),bytes:pageBytes(p.cells)};
      this.slots.set(id,slot);void this.load(id,p,slot);
    }
  }
  light(day:number,glass:Pick<MeshStandardMaterial,"envMap"|"envMapRotation"|"envMapIntensity">){
    if(!this.finish)return;
    this.finish.night.value=Math.max(0,1-Math.min(1,day*1.8));
    const m=this.finish.material;
    if(m.envMap!==glass.envMap){m.envMap=glass.envMap;m.needsUpdate=true}
    m.envMapIntensity=glass.envMapIntensity;m.envMapRotation.copy(glass.envMapRotation);
  }
  stats(){
    const loaded=[...this.slots.values()].filter(s=>s.mesh);
    return {facadePages:loaded.length,facadePagePending:this.activeLoads,facadePageFailures:this.errors,facadePageLastError:this.reason,
      facadePageBytes:loaded.reduce((n,s)=>n+s.bytes,0),facadePageMs:this.lastMs,
      facadePageCells:loaded.reduce((n,s)=>n+s.mesh!.geometry.index!.count/6,0),facadeKtx2:this.finish?.compressed()??false};
  }
  dispose(){this.retired=true;for(const id of this.slots.keys())this.drop(id);this.finish?.dispose()}
}
