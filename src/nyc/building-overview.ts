import * as THREE from "three";
import index from "./building-overview-index.json" with {type:"json"};
import {readLimited} from "./pack-cache.ts";
import {TILE,type Manifest} from "./model.ts";
import {makeFootprintTile,readFootprintPack} from "./building-overview-geometry.ts";
import {dressFootprint} from "./overview-skin-geometry.ts";
import type {OverviewSkins} from "./overview-skin-material.ts";
import type {View} from "./detail-priority.ts";
type Ref={file:string;bytes:number;raw:number;sha256:string};
type Pos={x:number;z:number};
const refs:Readonly<Record<string,Ref>>=index.packs;
const frame=()=>new Promise<void>(r=>requestAnimationFrame(()=>r()));
async function sha(bytes:ArrayBuffer){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",bytes)),n=>n.toString(16).padStart(2,"0")).join("")}
export async function readOverview(ref:Ref,url:string,signal:AbortSignal,request:typeof fetch=fetch){
  if(!/^[\w+.-]+[.]bin$/.test(ref.file)||ref.bytes<=0||ref.bytes>450000||ref.raw<=0||ref.raw>1500000)
    throw Error("Distant building budget exceeded.");
  const res=await request(url,{cache:"force-cache",signal});
  if(!res.ok||res.status!==200)throw Error("Distant building pack unavailable.");
  const bytes=await readLimited(res,ref.bytes);
  if(bytes.byteLength!==ref.bytes||await sha(bytes)!==ref.sha256||signal.aborted)throw Error("Wrong distant building pack.");
  const stream=new Blob([bytes]).stream().pipeThrough(new DecompressionStream("gzip"));
  const raw=await readLimited(new Response(stream),ref.raw);
  if(raw.byteLength!==ref.raw)throw Error("Invalid distant building pack length.");
  return raw;
}
// Inside the far layer all roofs retain exact footprints; the only ranking is
// data arrival. Favor the player's tile first, then visible nearby blocks.
function priority(id:string,p:Pos,view:View){
  const [ix,iz]=id.split(",").map(Number),cx=(ix+.5)*TILE-p.x,cz=(iz+.5)*TILE-p.z,
    distance=Math.hypot(cx,cz),length=Math.hypot(view.x,view.z),
    facing=length>.15&&distance>0?(cx*view.x+cz*view.z)/(distance*length):0;
  return (Math.floor(p.x/TILE)===ix&&Math.floor(p.z/TILE)===iz?-TILE:distance)-facing*96;
}
type Hooks={position:()=>Pos;view:()=>View;resident:(id:string)=>boolean;cover:(id:string)=>void};
type Options={frame?:()=>Promise<void>;now?:()=>number;request?:typeof fetch;base?:string};
export class BuildingOverview{
  private readonly group=new THREE.Group();
  private readonly meshes=new Map<string,THREE.Mesh>();
  private readonly material:THREE.MeshStandardMaterial;
  private disposed=false;
  private active=true;
  private resume?:()=>void;
  private controller?:AbortController;
  private task?:Promise<void>;
  private parts=0;private failed=0;private state:"idle"|"loading"|"ready"|"partial"|"fallback"="idle";
  private readonly hooks:Hooks;
  private readonly skins?:OverviewSkins;
  constructor(parent:THREE.Object3D,far:THREE.MeshStandardMaterial,hooks:Hooks,skins?:OverviewSkins){
    this.skins=skins;
    this.hooks=hooks;this.group.name="Progressive Manhattan whole-city footprint HLOD";parent.add(this.group);
    this.material=far.clone();this.material.flatShading=true;this.material.vertexColors=true;
    this.material.name="Distant Manhattan footprint material";
  }
  has(id:string){return this.meshes.has(id)}
  setLoaded(id:string,loaded:boolean){const m=this.meshes.get(id);if(m)m.visible=!loaded}
  status(){return {buildingOverview:this.state,overviewTiles:this.meshes.size,overviewParts:this.parts,overviewFailedPacks:this.failed}}
  // Pause a single coarse-building lane without throwing away accepted
  // coverage. A request already in flight may finish, but no new pack or mesh
  // is admitted until the mobile city is visible again.
  setActive(active:boolean){
    if(this.disposed||this.active===active)return;
    this.active=active;
    if(active){const resume=this.resume;this.resume=undefined;resume?.()}
  }
  private async waitActive(){
    while(!this.active&&!this.disposed)await new Promise<void>(resolve=>{this.resume=resolve});
  }
  start(m:Manifest,opts:Options={}){
    if(!this.task&&!this.disposed)this.task=this.run(m,opts).catch(()=>{if(!this.disposed)this.state="fallback"});
    return this.task;
  }
  private async run(m:Manifest,opts:Options){
    const tick=opts.frame??frame,now=opts.now??(()=>performance.now());
    this.state="loading";
    // A cached overview from another map cannot overpaint the installed release.
    if(await sha(new TextEncoder().encode(JSON.stringify(m)).buffer)!==index.canonicalSha256)throw Error("Distant map revision mismatch.");
    if(this.disposed)return;
    const groups=new Map<string,string[]>();
    for(const [id,[name,,,count]] of Object.entries(m.tiles))if(count>0){const ids=groups.get(name)??[];ids.push(id);groups.set(name,ids)}
    const failures=new Set<string>();
    for(let pass=0;pass<2;pass++){
      const todo=new Set(pass?failures:groups.keys());
      while(todo.size&&!this.disposed){
        if(!this.active)await this.waitActive();if(this.disposed)return;
        const pos=this.hooks.position(),view=this.hooks.view();
        const rank=(n:string)=>Math.min(...groups.get(n)!.map(id=>priority(id,pos,view)));
        const name=[...todo].map(n=>({n,score:rank(n)})).sort((a,b)=>a.score-b.score||a.n.localeCompare(b.n))[0].n;
        todo.delete(name);const ref=refs[name],ctrl=new AbortController();this.controller=ctrl;
        const timeout=setTimeout(()=>ctrl.abort(),12000);
        try{
          const raw=await readOverview(ref,(opts.base??import.meta.env.BASE_URL+"nyc-hlod/")+ref.file,ctrl.signal,opts.request);
          if(!this.active)await this.waitActive();if(this.disposed)return;
          const tiles=readFootprintPack(raw,m,name),p=this.hooks.position(),v=this.hooks.view();
          tiles.sort((a,b)=>priority(a.id,p,v)-priority(b.id,p,v));
          let end=now()+1.5,tilesThisFrame=0;
          for(const t of tiles){
            if(!this.active)await this.waitActive();if(this.disposed)return;
            if(this.meshes.has(t.id))continue;
            if(tilesThisFrame&&(tilesThisFrame>=2||now()>=end)){await tick();if(!this.active)await this.waitActive();if(this.disposed)return;end=now()+1.5;tilesThisFrame=0}
            const mesh=makeFootprintTile(t,this.material);
            if(this.skins){dressFootprint(mesh.geometry,t);(mesh as THREE.Mesh).material=[this.skins.wall,this.material];mesh.onBeforeRender=this.skins.refresh}
            mesh.visible=!this.hooks.resident(t.id);this.group.add(mesh);this.meshes.set(t.id,mesh);this.parts+=t.parts;
            this.hooks.cover(t.id);tilesThisFrame++;
          }
          failures.delete(name);
        }catch{if(this.disposed)return;failures.add(name)}
        finally{clearTimeout(timeout);if(this.controller===ctrl)this.controller=undefined}
        if(!this.disposed)await tick();
      }
    }
    if(!this.disposed){this.failed=failures.size;this.state=failures.size?(this.parts?"partial":"fallback"):"ready"}
  }
  dispose(){
    if(this.disposed)return;this.disposed=true;this.controller?.abort();const resume=this.resume;this.resume=undefined;resume?.();this.group.removeFromParent();
    for(const mesh of this.meshes.values()){mesh.geometry.dispose();mesh.dispose()}
    this.meshes.clear();this.group.clear();this.material.dispose();
  }
}

/** One bounded per-instance descriptor only while fallback extents are needed.
 * No fake geometry request or runtime decode of resident map packs. */
export function setupSkylineSkin(mesh:THREE.InstancedMesh,m:Manifest,skins:OverviewSkins){
  const desc=new Uint16Array(mesh.count*4);let at=0;
  for(const [id,rows] of Object.entries(m.skyline)){
    const code=(index.skylineSkins as Record<string,string>)[id],bytes=code?atob(code):"";
    if(bytes.length!==rows.length)return false;
    for(const [i,row] of rows.entries()){
      const v=bytes.charCodeAt(i),layer=v%8,old=v>=8,glass=layer>=4,cw=glass?1.9:old?2.23:2.56,fh=glass?3.5:old?3.25:3.35;
      desc[at++]=Math.max(1,Math.round(row[2]/10/cw));desc[at++]=Math.max(1,Math.round(row[3]/10/cw));
      desc[at++]=Math.max(1,Math.round(row[4]/10/fh));desc[at++]=layer;
    }
  }
  if(at!==desc.length)return false;
  mesh.geometry.setAttribute("overviewProxy",new THREE.InstancedBufferAttribute(desc,4));
  mesh.material=skins.proxy;mesh.onBeforeRender=skins.refresh;return true;
}
