import * as THREE from "three";
import type {Building} from "./model.ts";
import type {CityMaterials} from "./materials.ts";
import {type CityBuildingProfile} from "./facade-architecture/city-building-profile.ts";
import {iterOriginalFacadeInstances,type OriginalFacadeInstance,type OriginalFacadePlan} from "./facade-architecture/regenerated-building.ts";
import {metricFacadeUV,type FacadeRole,type SharedFacadeGeometry,type Vec3} from "./facade-architecture/regenerated-components.ts";
import {MATERIAL_SPAN_METRES} from "./material-scale.ts";
import {NEAR_PBR,isNearPbrKey,prepareNearPbr} from "./near-pbr.ts";
import {finishMaterial} from "./street-materials.ts";
import {prepareAlloy} from "./alloy-finish.ts";
import {openingUV,type OpeningKind} from "./facade-glazing.ts";
import {HOME,LOBBY} from "./facade-architecture/frontage.ts";
import {buildOriginalFacadeFoundation} from "./mesh.ts";
import {trackBatch,retireBatch} from "./retire.ts";

type Slot="closeBrick"|"closeBrick2"|"closeAshlar"|"closeStone"|"closeConcrete"|"closeGlass"|"closeLit"|"closeMetal"|"closeTrim"|"closeWood"|"closeRecess";
const PAGE=1024; // bounded allocation/geometry-bounds work, no floor or owner cap
const spans:Record<Slot,number>={closeBrick:MATERIAL_SPAN_METRES.redBrick,closeBrick2:MATERIAL_SPAN_METRES.brownBrick,
  closeAshlar:NEAR_PBR.closeAshlar.metres,closeStone:1.35,closeConcrete:NEAR_PBR.closeConcrete.metres,
  closeGlass:1,closeLit:1,closeMetal:1,closeTrim:1,closeWood:1.2,closeRecess:1};
export type RegeneratedCost={cells:number;triangles:number;matrixBytes:number;draws:number;geometryBytes:number};
type MatrixPage={data:Float32Array;count:number;rooms?:Float32Array};
type Bucket={slot:Slot;role:FacadeRole;geometry:SharedFacadeGeometry;dimensions:Vec3;band:OriginalFacadeInstance["band"];palette:number;pages:MatrixPage[]};
export type RegeneratedFacade={owner:Building;group:THREE.Group;plan:OriginalFacadePlan;profile:CityBuildingProfile;cost:RegeneratedCost};
function slotFor(profile:CityBuildingProfile,instance:OriginalFacadeInstance,role:FacadeRole):Slot{
  if(role==="wall")return profile.wallSlot;
  if(role==="frame"||role==="spandrel")return "closeMetal";
  if(role==="wood")return "closeWood";
  if(role==="recess")return "closeRecess";
  if(role==="glass"){
    // Original, deterministic illustrative night lighting, never an occupancy claim.
    const n=(Math.imul(profile.seed|0,131)^Math.imul(instance.row+1,697)^Math.imul(instance.column+1,271)^Math.imul(instance.edgeIndex+1,29))>>>0;
    return n%5===0?"closeLit":"closeGlass";
  }
  return profile.wall==="glass"||profile.wall==="metal"?"closeMetal":role==="accent"?"closeStone":"closeTrim";
}
const isGlass=(slot:Slot)=>slot==="closeGlass"||slot==="closeLit";
function panePalette(p:CityBuildingProfile,i:OriginalFacadeInstance){
  // Four stable small palettes, not a claimed individual occupant/room.
  return ((Math.imul(p.seed|0,373)^Math.imul(i.row+1,617)^Math.imul(i.column+1,941)^Math.imul(i.edgeIndex+1,131))>>>4)%4;
}
function opening(profile:CityBuildingProfile,band:OriginalFacadeInstance["band"]):OpeningKind{
  return band==="entry"?"door":band==="ground"?(profile.kind==="mixed-streetwall"?"storefront":profile.kind==="office"||profile.kind==="curtain-tower"?"lobby":"window"):"window";
}
// Exact metric extent keys; dimensions not sampled by a role's UV axes
// need not fragment that role. No quantization of geometry or texture scale.
function keyFor(i:OriginalFacadeInstance,role:FacadeRole,slot:Slot,g:SharedFacadeGeometry,palette:number){
  // Existing glazing consumes aperture-local UV and a roomLayout attribute.
  // Physical aspect becomes an instance attribute, so dimensions no longer
  // fragment glass draws. Keep four vertex-colour palette groups; the
  // traced renderer expects ordinary per-vertex color geometry.
  if(isGlass(slot))return i.component.key+"|"+role+"|"+slot+"|"+palette;
  const axes=new Set(g.metricUvAxes);
  return i.component.key+"|"+role+"|"+slot+"|"+palette+"|"+[0,1,2].filter(x=>axes.has(x)).map(x=>x+":"+i.dimensions[x]).join(",");
}
function tint(profile:CityBuildingProfile,slot:Slot,palette:number){
  if(isGlass(slot)){
    const rgb=profile.glassTone==="clear"?[.85,.88,.91]:profile.glassTone==="smoke"?[.48,.52,.56]:profile.glassTone==="green-grey"?[.53,.66,.61]:[.64,.72,.85];
    const v=(palette-1.5)*.017;return rgb.map((n,i)=>n+v*(i===1?-.72:1));
  }
  const variation=.92+((profile.seed>>>0)%101)/100*.08;
  return [variation,variation,variation];
}
const paneExtents=new WeakMap<SharedFacadeGeometry,readonly [number,number]>();
function roomLayout(profile:CityBuildingProfile,band:OriginalFacadeInstance["band"],raw:SharedFacadeGeometry,dimensions:Vec3,palette:number){
  const kind=opening(profile,band);
  const index=kind==="lobby"||kind==="storefront"||profile.kind==="office"||profile.kind==="curtain-tower"?LOBBY:HOME+((profile.seed>>>0)+palette)%3;
  let extent=paneExtents.get(raw);
  if(!extent){
    let minX=Infinity,maxX=-Infinity,minY=Infinity,maxY=-Infinity;
    for(let i=0;i<raw.position.length;i+=3){const x=raw.position[i],y=raw.position[i+1];minX=Math.min(minX,x);maxX=Math.max(maxX,x);minY=Math.min(minY,y);maxY=Math.max(maxY,y)}
    extent=[maxX-minX,maxY-minY];paneExtents.set(raw,extent);
  }
  const aspect=Math.min(2,Math.max(.1,extent[1]*dimensions[1]/Math.max(.01,extent[0]*dimensions[0])));
  return [index,0,1,aspect];
}
function geometryFor(bucket:Bucket,profile:CityBuildingProfile){
  const raw=bucket.geometry,geometry=new THREE.BufferGeometry();
  const count=raw.position.length/3;
  geometry.setAttribute("position",new THREE.BufferAttribute(raw.position,3));
  geometry.setAttribute("normal",new THREE.BufferAttribute(raw.normal,3));
  const color=new Float32Array(count*3),rgb=tint(profile,bucket.slot,bucket.palette);
  for(let i=0;i<count;i++)color.set(rgb,i*3);
  geometry.setAttribute("color",new THREE.BufferAttribute(color,3));
  let uv=metricFacadeUV(raw,bucket.dimensions,spans[bucket.slot]);
  // Preserve the original shared glazing shader's exact semantic inputs:
  // opening-kind UVs, non-sign roomLayout and colour. Recess geometry itself
  // has an opaque backing; the existing room atlas is illustrative only.
  if(isGlass(bucket.slot)){
    const kind=opening(profile,bucket.band);
    uv=new Float32Array(count*2);
    for(let i=0;i<count;i++){
      const semantic=raw.metricUvAxes[i*2]===255&&raw.metricUvAxes[i*2+1]===255;
      const [u,v]=openingUV(kind,semantic?raw.uv[i*2]:raw.position[i*3],semantic?raw.uv[i*2+1]:raw.position[i*3+1]);
      uv[i*2]=u;uv[i*2+1]=v;
    }
  }
  geometry.setAttribute("uv",new THREE.BufferAttribute(uv,2));
  geometry.setIndex(new THREE.BufferAttribute(raw.index,1));
  geometry.computeBoundingBox();geometry.computeBoundingSphere();
  return geometry;
}
function prepareMaterial(m:CityMaterials,slot:Slot){
  if(slot==="closeMetal")prepareAlloy(m[slot]);
  if(slot==="closeStone"||slot==="closeWood")finishMaterial(m[slot],slot);
  if(isNearPbrKey(slot))void prepareNearPbr(m[slot],slot);
}
function bytesOf(g:THREE.BufferGeometry){return Object.values(g.attributes).reduce((n,a)=>n+a.array.byteLength,g.index?.array.byteLength??0)}

/** Detach this generated owner first. A GPU/driver/external dispose
 * listener throwing on one mesh must not strand the remaining owned pages.
 * The shared city's material-retention policy still applies normally; if
 * a particular retirement throws, independently attempt its instance
 * disposal and continue. Preserve all actual errors for diagnostics. */
export function retireRegeneratedGroup(group:THREE.Group){
  const meshes:THREE.Mesh[]=[],errors:unknown[]=[];
  group.traverse(o=>{if(o instanceof THREE.Mesh)meshes.push(o)});
  try{group.removeFromParent()}catch(e){errors.push(e)}
  for(const mesh of meshes)try{retireBatch(mesh)}catch(e){
    errors.push(e);try{mesh.dispose()}catch(f){errors.push(f)}
  }
  try{group.clear()}catch(e){errors.push(e)}
  if(errors.length)throw new AggregateError(errors,"Generated facade retirement failed after best-effort release.");
}

/** One complete original owner. CPU work pages through actual source plan
 * cells and role matrix pages; no part enters the scene until exact cost and
 * full all-edge/all-row completion pass. Each group owns only its geometry
 * and matrices, borrowing the existing city material roles and real maps. */
export class RegeneratedFacadeStage{
  private readonly source:IterableIterator<OriginalFacadeInstance>;
  private readonly buckets=new Map<string,Bucket>();
  private readonly group=new THREE.Group();
  private readonly materials:CityMaterials;
  private readonly owner:Building;
  private readonly plan:OriginalFacadePlan;
  private readonly profile:CityBuildingProfile;
  private readonly usedSlots=new Set<Slot>();
  private cursor?:IterableIterator<Bucket>;
  private activeBucket?:Bucket;
  private pageIndex=0;
  private stopped=false;
  private complete=false;
  private produced=0;
  private matrixBytes=0;
  private triangleCount=0;
  private draws=0;
  private geometryBytes=0;
  constructor(owner:Building,profile:CityBuildingProfile,plan:OriginalFacadePlan,m:CityMaterials){
    this.owner=owner;this.profile=profile;this.plan=plan;this.materials=m;this.source=iterOriginalFacadeInstances(plan);
    this.group.name="Complete original regenerated facade owner "+owner[3];
  }
  get ready(){return this.complete&&!this.stopped}
  get progress(){return {cells:this.produced,total:this.plan.cost.instances,draws:this.draws,matrixBytes:this.matrixBytes}}
  step(cellBudget=384,meshBudget=5,timeBudget=5){
    if(this.stopped||this.complete)return;
    if(!Number.isSafeInteger(cellBudget)||cellBudget<1||!Number.isSafeInteger(meshBudget)||meshBudget<1)throw Error("Invalid facade staging page.");
    const begin=performance.now(),within=()=>performance.now()-begin<timeBudget;
    try{
      if(!this.cursor){
        for(let n=0;n<cellBudget&&(n===0||within());n++){
          const x=this.source.next();
          if(x.done){
            if(this.produced!==this.plan.cost.instances||this.triangleCount!==this.plan.cost.triangles)throw Error("Incomplete regenerated facade.");
            this.cursor=this.buckets.values();break;
          }
          const i=x.value;
          if(i.matrix.length!==16||!i.matrix.every(Number.isFinite)||i.dimensions.some(v=>!Number.isFinite(v)||v<=0))throw Error("Invalid regenerated facade matrix.");
          this.produced++;
          for(const [role,raw] of Object.entries(i.component.roles) as [FacadeRole,SharedFacadeGeometry][]){
            const slot=slotFor(this.profile,i,role),palette=isGlass(slot)?panePalette(this.profile,i):0,key=keyFor(i,role,slot,raw,palette);
            let b=this.buckets.get(key);
            if(!b){b={role,slot,geometry:raw,dimensions:i.dimensions,band:i.band,palette,pages:[]};this.buckets.set(key,b)}
            let p=b.pages.at(-1);if(!p||p.count>=PAGE){p={data:new Float32Array(16*16),count:0,rooms:isGlass(slot)?new Float32Array(16*4):undefined};b.pages.push(p)}
            if(p.data.length<(p.count+1)*16){
              const grown=new Float32Array(Math.min(PAGE*16,p.data.length*2));grown.set(p.data);p.data=grown;
              if(p.rooms){const r=new Float32Array(grown.length/16*4);r.set(p.rooms);p.rooms=r}
            }
            p.data.set(i.matrix,p.count*16);if(p.rooms)p.rooms.set(roomLayout(this.profile,i.band,raw,i.dimensions,palette),p.count*4);
            p.count++;this.matrixBytes+=16*4;this.triangleCount+=raw.index.length/3;
          }
        }
      }
      if(this.cursor)for(let n=0;n<meshBudget&&(n===0||within());n++){
        if(!this.activeBucket||this.pageIndex>=this.activeBucket.pages.length){
          const next=this.cursor.next();
          if(next.done){
            const below=buildOriginalFacadeFoundation(this.owner,this.materials);
            for(const child of below.children)if(child instanceof THREE.Mesh)trackBatch(child);
            this.group.add(below);this.buckets.clear();this.complete=true;return;
          }
          this.activeBucket=next.value;this.pageIndex=0;
        }
        const b=this.activeBucket,p=b.pages[this.pageIndex++];
        if(!this.usedSlots.has(b.slot)){prepareMaterial(this.materials,b.slot);this.usedSlots.add(b.slot)}
        const g=geometryFor(b,this.profile);let mesh:THREE.InstancedMesh|undefined;
        try{
          // r187 WebGPU/WebGL-fallback explicitly binds InstancedBufferAttribute
          // using instance step mode/divisor. The shared glazing graph already
          // reads roomLayout, and photo geometry conversion ignores that
          // original custom room attribute (ordinary vertex color remains).
          if(p.rooms)g.setAttribute("roomLayout",new THREE.InstancedBufferAttribute(p.rooms.slice(0,p.count*4),4));
          mesh=new THREE.InstancedMesh(g,this.materials[b.slot],p.count);
          mesh.instanceMatrix.array.set(p.data.subarray(0,p.count*16));mesh.instanceMatrix.needsUpdate=true;
          mesh.name="Original regenerated facade "+b.role+" "+b.slot;mesh.castShadow=true;mesh.receiveShadow=true;
          mesh.computeBoundingSphere();mesh.computeBoundingBox();trackBatch(mesh);this.group.add(mesh);
          this.draws++;this.geometryBytes+=bytesOf(g);
        }catch(e){
          const faults:unknown[]=[e];try{g.dispose()}catch(f){faults.push(f)}
          try{mesh?.dispose()}catch(f){faults.push(f)}
          throw faults.length===1?e:new AggregateError(faults,"Generated facade page construction and cleanup failed.");
        }
        // Release each staging matrix page as soon as its owned GPU carrier
        // is complete. The next page remains isolated until commit.
        p.data=new Float32Array(0);p.rooms=undefined;
      }
    }catch(e){try{this.dispose()}catch(cleanup){throw new AggregateError([e,cleanup],"Generated facade staging and cleanup failed.")}throw e}
  }
  take():RegeneratedFacade{
    if(!this.ready)throw Error("Regenerated facade not complete.");
    this.stopped=true;
    const cost={cells:this.produced,triangles:this.triangleCount,matrixBytes:this.matrixBytes,draws:this.draws,geometryBytes:this.geometryBytes};
    this.group.userData.regeneratedFacade={bin:this.owner[3],generated:true,rows:this.plan.rows.count,edges:this.plan.edges.length,wallTop:this.plan.rows.top,...cost};
    return {owner:this.owner,group:this.group,profile:this.profile,plan:this.plan,cost};
  }
  dispose(){
    if(this.stopped)return;this.stopped=true;
    const errors:unknown[]=[];try{this.source.return?.()}catch(e){errors.push(e)}
    this.buckets.clear();this.activeBucket=undefined;
    try{retireRegeneratedGroup(this.group)}catch(e){errors.push(e)}
    if(errors.length)throw new AggregateError(errors,"Generated facade stage retirement failed.");
  }
}
