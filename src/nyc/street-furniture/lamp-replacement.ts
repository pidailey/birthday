/** Opt-in tile-level substitution. Uses the existing placement, triangle budget,
 * and glow/pool controls. Neither collision nor streamed city ownership changes. */
import {BufferGeometry,Group,Mesh,type MeshStandardMaterial,type MeshPhysicalMaterial} from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
import type {LampGlow} from './adapter.ts';
import type {FurnitureLOD} from './recipes.ts';
import {rectCorners,type Pose,type FurniturePlacement} from './placement.ts';
import {octagonalGeometry,octagonalEmitterCells,type LampTier,type LampSurface} from './octagonal-lamp-geometry.ts';
import {admitOctagonalLamps,octagonalPlacement} from './octagonal-lamp.ts';
export type LampMaterials={
  streetLampGalvanized:MeshStandardMaterial;
  streetLampHousing:MeshStandardMaterial;
  streetLampOptic:MeshPhysicalMaterial;
};
type FurnitureRecord={kind:string;pose:Pose;placement:FurniturePlacement};
type AcceptedLamp=ReturnType<typeof admitOctagonalLamps>[number];
export type LampSpan={
  /** Original furniture record and lamp/pool/glow index, in the emitted legacy tile. */
  recordIndex:number;lampIndex:number;
  /** Start/end offsets into the vertex-color pen's float arrays, not vertices. */
  start:number;end:number;legacyLOD:FurnitureLOD;
  admitted:AcceptedLamp;
};
type TilePen={positions:number[];colors:number[];cap:number};
export type LampReplacement={recordIndex:number;lampIndex:number;lod:LampTier;legacyTriangles:number;start:number;end:number;triangles:number;nightCells:number;placement:FurniturePlacement};
const same=(p:Pose,q:Pose)=>p.x===q.x&&p.z===q.z&&p.dx===q.dx&&p.dz===q.dz;

export const lampMaterialsReady=(m:Partial<LampMaterials>):m is LampMaterials=>
  !!(m.streetLampGalvanized?.isMeshStandardMaterial&&m.streetLampHousing?.isMeshStandardMaterial&&m.streetLampOptic?.isMeshPhysicalMaterial);

function overlaps(a:Pose,f:FurniturePlacement,b:Pose,g:FurniturePlacement){
  const A=rectCorners(a,f.envelope),B=rectCorners(b,g.envelope);
  for(const [dx,dz] of [[a.dx,a.dz],[-a.dz,a.dx],[b.dx,b.dz],[-b.dz,b.dx]]){
    const av=A.map(p=>p.x*dx+p.z*dz),bv=B.map(p=>p.x*dx+p.z*dz);
    if(Math.max(...av)<Math.min(...bv)-1e-7||Math.max(...bv)<Math.min(...av)-1e-7)return false;
  }
  return true;
}

// Exact bounds for the immutable authored mesh. Each additional visible-at-night
// box adds 12 triangles, included in the same old total triangle allowance.
export const OCTAGONAL_TRIANGLES={near:1132,medium:352} as const;
export function replaceStreetLamps(pen:TilePen,spans:readonly LampSpan[],records:readonly FurnitureRecord[],legacyGlow:readonly LampGlow[],m:Partial<LampMaterials>){
  const plans:LampReplacement[]=[],chosen:{span:LampSpan;plan:LampReplacement}[]=[];
  const lamps=new Group();lamps.name='Illustrative NYC octagonal streetlights';
  const oldPools=()=>legacyGlow.slice();
  const fallback=()=>({lamps,plans:[] as LampReplacement[],pools:oldPools(),glows:oldPools()});
  if(!lampMaterialsReady(m)||!spans.length)return fallback();
  let spare=pen.cap-pen.positions.length/9;
  if(spare<0||pen.positions.length!==pen.colors.length)return fallback();
  const seen=new Set<number>(),shape=octagonalPlacement();
  for(const span of spans){
    const {recordIndex,lampIndex,start,end,admitted}=span,record=records[recordIndex];
    if(seen.has(recordIndex)||record?.kind!=='streetlight'||!legacyGlow[lampIndex]||start<0||end>pen.positions.length||!(end>start)||start%9||end%9)continue;
    if(chosen.some(c=>c.span.start<end&&start<c.span.end||c.plan.lampIndex===lampIndex))continue;
    const p=record.pose,old=(end-start)/9;
    // Ensure this really is the original pre-reservation anchor, not a transformed duplicate.
    if(!same(p,{x:admitted.matrix.elements[12],z:admitted.matrix.elements[14],dx:admitted.matrix.elements[0],dz:admitted.matrix.elements[2]}))continue;
    if(records.some((r,i)=>i!==recordIndex&&overlaps(p,shape,r.pose,chosen.find(c=>c.plan.recordIndex===i)?.plan.placement??r.placement)))continue;
    for(const tier of (span.legacyLOD==='near'?['near','medium']:['medium']) as LampTier[]){
      const nightCells=octagonalEmitterCells(tier).length,triangles=OCTAGONAL_TRIANGLES[tier],cost=triangles+12*(nightCells-1)-old;
      if(cost>spare)continue;
      spare-=cost;seen.add(recordIndex);
      const plan={recordIndex,lampIndex,lod:tier,legacyTriangles:old,start,end,triangles,nightCells,placement:shape};
      plans.push(plan);chosen.push({span,plan});break;
    }
  }
  if(!chosen.length)return fallback();

  // Geometry owner is the tile's detail group; nothing here attached to another
  // tile and no material disposed on eviction. Existing retireBatch may safely
  // dispose each resulting geometry. Source/clone intermediates are never retained.
  const templates=new Map<LampTier,Record<LampSurface,BufferGeometry>>();
  const buckets={galvanized:[] as BufferGeometry[],housing:[] as BufferGeometry[],optic:[] as BufferGeometry[]};
  const merged:BufferGeometry[]=[];
  try{
    for(const {span,plan} of chosen){
      let source=templates.get(plan.lod);if(!source){source=octagonalGeometry(plan.lod);templates.set(plan.lod,source)}
      let n=0;
      for(const key of ['galvanized','housing','optic','emitters'] as const){
        const geometry=source[key].clone().applyMatrix4(span.admitted.matrix);
        n+=geometry.index!.count/3;
        // Daytime LEDs are pale chips inside their optical cover. Night uses
        // separate small areas on the existing weather-controlled glow batch.
        buckets[key==='emitters'?'housing':key].push(geometry);
      }
      if(n!==plan.triangles)throw new Error('Streetlamp budget geometry mismatch');
    }
    for(const [key,material] of [['galvanized',m.streetLampGalvanized],['housing',m.streetLampHousing],['optic',m.streetLampOptic]] as const){
      const geometry=mergeGeometries(buckets[key]);if(!geometry)throw new Error('Streetlamp mesh merge failed');
      merged.push(geometry);geometry.computeBoundingBox();geometry.computeBoundingSphere();const mesh=new Mesh(geometry,material);mesh.name='Octagonal streetlights / '+key;lamps.add(mesh);
    }
  }catch{
    lamps.clear();for(const g of merged)g.dispose();
    return fallback();
  }finally{
    for(const source of templates.values())for(const g of Object.values(source))g.dispose();
    for(const bucket of Object.values(buckets))for(const g of bucket)g.dispose();
  }
  // Do not cut legacy geometry until all replacement meshes are complete.
  for(const {span} of [...chosen].sort((a,b)=>b.span.start-a.span.start)){
    pen.positions.splice(span.start,span.end-span.start);pen.colors.splice(span.start,span.end-span.start);
  }
  const pools=oldPools(),glows:LampGlow[]=[];
  for(let i=0;i<legacyGlow.length;i++){
    const c=chosen.find(x=>x.plan.lampIndex===i);
    if(!c){glows.push(legacyGlow[i]);continue}
    const {matrix,glow}=c.span.admitted,p=records[c.plan.recordIndex].pose;
    pools[i]=glow;
    // Continuous pose with individual LED channels in the night batch. The
    // old lens box is not left behind; pool centre moves only for this lamp.
    for(const {x,z,r,rz} of octagonalEmitterCells(c.plan.lod)){
      const e=matrix.elements;glows.push({x:e[12]+p.dx*x-p.dz*z,y:glow.y,z:e[14]+p.dz*x+p.dx*z,angle:glow.angle,width:r*1.32,length:rz*1.32});
    }
  }
  return {lamps,plans,glows,pools};
}
