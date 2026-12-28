import {appearance,buildingBounds,distanceToSegment,intersectsBuilding,insidePolygon,tileOrigin,type Building,type BuildingCollision,type Manifest,type Poly,type Tile} from "../model.ts";
import {coarseFacadeLayout} from "../facade-architecture/coarse.ts";
import {segmentDistance,type XZ} from "../spatial-geometry.ts";
import {boxCorners,toLocal,segmentHitsRect,type VehicleBox} from "../streetscape-vehicles/collision.ts";

// This source-specific PRIVATE adapter input is deliberately not a Tile
// replacement. It cannot alter authoritative survey/collision/sidecar data.
// The generalized landmark owner supplies render readiness, single-model
// budgeting, atomic visibility, and the collision commit/rollback.
export const CARNEGIE_SOURCE=Object.freeze({
  tileId:"15,-7",partIndex:8,bin:1046980,
  memberSha256:"9b13a7902743df6b0fb924a2aa18eb521b7f1d41d979f1f0d352375513df2cdd",
  tupleSha256:"07a5af7c52863c12eeab29e4ffe77c2d27ade25dbd27d2996bcf58d78cafd0af",
  assetSha256:"bcabb3a9ce2702d683acbaa6ec57b71f10d7becd4b6e2128218f1eb1beb53960",
  manifestSha256:"69918534c491d7ad974488e8654b77ed1ff39f102d6558a43f56c73c8ea44d19",
  refinedResidualSha256:"8bdc8dd4f3babd0b1a8a729582d8d1471ee6d0956bcc9f6b11fd33990419bef0"
});
type Point=readonly [number,number];
type Layout=ReturnType<typeof coarseFacadeLayout>;
export type ResidualEdge={
  a:Point;b:Point;ring:number;edge:number;sourceEdge:number|null;
  sourceParameterA:number;sourceParameterB:number;
  layout:Layout;uAtA:number;uAtB:number;newApproximateJoin:boolean;
  allowFullCornice:boolean;allowFullNearRelief:boolean;
};
type ResidualOwner={
  source:Building;building:Building;family:ReturnType<typeof appearance>;
  kind:"original-townhouse-family"|"approximate-original-footing-family";
  edges:readonly ResidualEdge[];
  nearOriginalFamily:boolean;
  exactQualifiedSidecar:false;
};
type Admission={
  schema:number;tileId:string;partIndex:number;bin:number;exactSourceMemberSha256:string;exactSourcePartSha256:string;
  actualAsset:{sha256:string;bytes:number;faces:number;embeddedImages:number;rgba8EstimatedMipBytes:number};
  pose:{tilePositionM:number[];rotationYThreeRad:number;uniformScale:number;surveyDatumCertified:boolean};
  visualOwnership:{townhouseOriginalResidual:{polyDecimetres:Poly[];areaM2:number;heightM:number;baseM:number};mainOriginalResidual:{polyDecimetres:Poly[];diagnosticPlinthHeightM:number}};
  addedCollisionOnlyWhileSourceRendered:{cellSizeM:number;playerRadiusM:number;parts:{cell:number[];poly:Poly}[];stats:{newCollisionOverRoadM2:number;newCollisionOverWalkwayM2:number;newCollisionOverOtherBuildingM2:number;newCollisionOverOfficialTownM2:number;removedPublicSurfaceM2:number}};
};
type Refined={
  schema:number;tileId:string;partIndex:number;bin:number;parentAdmissionManifestSha256:string;sourceSha256:string;
  visibleFootingAreaM2:number;footingSourceBandOverlapM2:number;townhouseConservativeFullSourceGapM:number;
  townhouseEdgesSourceClearance:{poly:number;ring:number;edge:number;allowFullCornice?:boolean;allowFullOriginalCorniceProfile:boolean;allowFullNearRelief:boolean}[];
  townhouseOriginalResidual:{polyDecimetres:Poly[]};safeMainFootingPolyDecimetres:Poly[];
};
export type CarnegieResidualPlan={
  originalTile:Tile;source:Building;townhouse:ResidualOwner;footings:readonly ResidualOwner[];
  readonly cost:{assetBytes:number;triangles:number;textureMipBytes:number;textureCount:number};
  pose:Admission["pose"];
  obstruction:{pieces:number;cellSizeM:number;radiusM:number;hitLocal:(x:number,z:number)=>boolean;blocked:(x:number,z:number,r:number)=>boolean;sweep:(a:XZ,b:XZ,r:number)=>boolean;box:(box:VehicleBox)=>boolean};
  originalForClearance:(derived:Building)=>Building|undefined;
};
const proofs=new WeakMap<CarnegieResidualPlan,{tile:Tile;tuple:string;parts:number}>();
function ensure(ok:unknown):asserts ok{if(!ok)throw Error("Carnegie residual proof unavailable.")}
async function sha(b:ArrayBuffer){return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",b)),x=>x.toString(16).padStart(2,"0")).join("")}
const jsonBytes=(v:unknown)=>new TextEncoder().encode(JSON.stringify(v)).buffer;
const decode=<T>(v:ArrayBuffer):T=>JSON.parse(new TextDecoder("utf-8",{fatal:true}).decode(v));
const close=(a:number,b:number,eps=.00001)=>Math.abs(a-b)<=eps;
function polygonOk(poly:Poly){return Array.isArray(poly)&&poly.length>0&&poly.length<=128&&poly.every(r=>Array.isArray(r)&&r.length>=6&&r.length%2===0&&r.length<=22000&&r.every(x=>Number.isFinite(x)&&x>=-2048&&x<=7168));}
function area(poly:Poly){return poly.reduce((sum,r,k)=>{
  let a=0;for(let i=0;i<r.length;i+=2){const n=(i+2)%r.length;a+=r[i]*r[n+1]-r[i+1]*r[n]}
  return sum+(k?-1:1)*Math.abs(a)/200;
},0)}
function cloneBuilding(source:Building,poly:Poly,height=source[0]):Building{return [height,source[1],source[2],source[3],source[4],poly.map(r=>r.slice())]}
function freeze<T>(v:T):T{if(v&&typeof v==="object"){Object.values(v).forEach(freeze);Object.freeze(v)}return v}
const length=(a:Point,b:Point)=>Math.hypot(b[0]-a[0],b[1]-a[1]);
function edges(poly:Poly){
  const list:{a:Point;b:Point;index:number;ring:number;edge:number}[]=[];
  for(let ring=0;ring<poly.length;ring++){const r=poly[ring];for(let i=0;i<r.length;i+=2){
    const j=(i+2)%r.length;list.push({a:[r[i]/10,r[i+1]/10],b:[r[j]/10,r[j+1]/10],index:list.length,ring,edge:i/2});
  }}
  return list;
}
function mapped(a:Point,b:Point,p:Point){
  const d=distanceToSegment(p[0],p[1],a[0],a[1],b[0],b[1]);
  return d.distance<=.003?d.t:null;
}
// Preserve the source wall's original bay count, U phase and arclength
// wherever its outside face is retained. No synthetic "actual survey" edge.
// New join edges retain the same age/material/height family, explicit
// approximate unsurveyed layout. Corner/roof owners use the residual polygon,
// but ordinary original global budget decisions must be preserved by adapter.
function edgePlan(original:Building,derived:Building,clearances:Refined["townhouseEdgesSourceClearance"]):ResidualEdge[]{
  const originals=edges(original[5]),verts=originals.map(e=>e.a),out:ResidualEdge[]=[];
  for(const e of edges(derived[5])){
    const len=length(e.a,e.b);if(len<.0001)continue;
    const ok=clearances.find(c=>c.poly===0&&c.ring===e.ring&&c.edge===e.edge);
    const ts=[0,1,...verts.flatMap(p=>{const t=mapped(e.a,e.b,p);return t!==null?[t]:[]})].sort((a,b)=>a-b);
    const pt=(t:number):Point=>[e.a[0]+(e.b[0]-e.a[0])*t,e.a[1]+(e.b[1]-e.a[1])*t];
    for(let i=1;i<ts.length;i++){
      const a=pt(ts[i-1]),b=pt(ts[i]);if(length(a,b)<.0001)continue;
      let old:{index:number;length:number;from:number;to:number}|undefined;
      for(const src of originals){
        const from=mapped(src.a,src.b,a),to=mapped(src.a,src.b,b);
        if(from!==null&&to!==null&&Math.abs(from-to)*length(src.a,src.b)>.00001){
          old={index:src.index,length:length(src.a,src.b),from,to};break
        }
      }
      if(old){
        const layout=coarseFacadeLayout(original,old.length,old.index);
        out.push({a,b,ring:e.ring,edge:e.edge,sourceEdge:old.index,sourceParameterA:old.from,sourceParameterB:old.to,layout,
          uAtA:layout.phaseU+old.from*old.length/layout.repeatX,uAtB:layout.phaseU+old.to*old.length/layout.repeatX,
          newApproximateJoin:false,allowFullCornice:!!ok?.allowFullOriginalCorniceProfile,allowFullNearRelief:!!ok?.allowFullNearRelief});
      }else{
        const layout=coarseFacadeLayout(original,len,originals.length+e.index);
        out.push({a,b,ring:e.ring,edge:e.edge,sourceEdge:null,sourceParameterA:0,sourceParameterB:1,layout,
          uAtA:layout.phaseU+ts[i-1]*len/layout.repeatX,uAtB:layout.phaseU+ts[i]*len/layout.repeatX,
          newApproximateJoin:true,allowFullCornice:!!ok?.allowFullOriginalCorniceProfile,allowFullNearRelief:!!ok?.allowFullNearRelief});
      }
    }
  }return out;
}
export async function prepareCarnegieResidualPlan(tile:Tile,map:Manifest,compressed:ArrayBuffer,admissionBytes:ArrayBuffer,refinedBytes:ArrayBuffer):Promise<CarnegieResidualPlan|null>{
  try{
    const c=CARNEGIE_SOURCE,ref=map.tiles[c.tileId],source=tile.b[c.partIndex];
    ensure(tile.id===c.tileId&&source&&source[3]===c.bin&&tile.b.filter(b=>b[3]===c.bin).length===1&&ref&&ref[3]===tile.b.length&&compressed.byteLength===ref[2]);
    const tuple=JSON.stringify(source);
    const hashes=await Promise.all([sha(compressed),sha(jsonBytes(source)),sha(admissionBytes),sha(refinedBytes)]);
    ensure(hashes[0]===c.memberSha256&&hashes[1]===c.tupleSha256&&hashes[2]===c.manifestSha256&&hashes[3]===c.refinedResidualSha256);
    const a=decode<Admission>(admissionBytes),r=decode<Refined>(refinedBytes);
    ensure(a.schema===1&&r.schema===1&&a.tileId===c.tileId&&r.tileId===c.tileId&&a.partIndex===c.partIndex&&r.partIndex===c.partIndex&&a.bin===c.bin&&r.bin===c.bin&&
      a.exactSourceMemberSha256===c.memberSha256&&a.exactSourcePartSha256===c.tupleSha256&&a.actualAsset.sha256===c.assetSha256&&r.sourceSha256===c.assetSha256&&r.parentAdmissionManifestSha256===c.manifestSha256);
    ensure(a.pose.uniformScale===1&&a.pose.surveyDatumCertified===false&&a.pose.tilePositionM.length===3&&a.pose.tilePositionM.every(Number.isFinite)&&Number.isFinite(a.pose.rotationYThreeRad));
    const town=a.visualOwnership.townhouseOriginalResidual;
    ensure(town.polyDecimetres.length===1&&JSON.stringify(town.polyDecimetres)===JSON.stringify(r.townhouseOriginalResidual.polyDecimetres)&&polygonOk(town.polyDecimetres[0])&&
      close(town.baseM,source[1]/10)&&close(town.heightM,source[0]/10)&&close(area(town.polyDecimetres[0]),town.areaM2,.005));
    ensure(r.townhouseConservativeFullSourceGapM>=1&&r.footingSourceBandOverlapM2<.001&&Array.isArray(r.safeMainFootingPolyDecimetres)&&r.safeMainFootingPolyDecimetres.length>0&&r.safeMainFootingPolyDecimetres.length<=64&&
      r.safeMainFootingPolyDecimetres.every(polygonOk)&&close(r.safeMainFootingPolyDecimetres.reduce((n,p)=>n+area(p),0),r.visibleFootingAreaM2,.005));
    const tb=cloneBuilding(source,town.polyDecimetres[0]),family=appearance(source),townEdges=edgePlan(source,tb,r.townhouseEdgesSourceClearance);
    ensure(JSON.stringify(appearance(tb))===JSON.stringify(family)&&townEdges.length>=16&&townEdges.every(e=>e.allowFullCornice&&e.allowFullNearRelief));
    const townhouse=Object.freeze({source,building:freeze(tb),family:freeze(family),kind:"original-townhouse-family" as const,edges:freeze(townEdges),nearOriginalFamily:true,exactQualifiedSidecar:false as const});
    // The actual source and original owner remain authoritative. Main low
    // joining footings deliberately lack invented upper facade/roof detail.
    const h=a.visualOwnership.mainOriginalResidual.diagnosticPlinthHeightM*10;ensure(h===11);
    const footings=r.safeMainFootingPolyDecimetres.map(poly=>{
      const b=cloneBuilding(source,poly,h);ensure(appearance(b).material===family.material);
      return Object.freeze({source,building:freeze(b),family:freeze(appearance(b)),kind:"approximate-original-footing-family" as const,edges:freeze(edgePlan(source,b,[])),nearOriginalFamily:false,exactQualifiedSidecar:false as const});
    });
    const added=a.addedCollisionOnlyWhileSourceRendered,stats=added.stats,cell=added.cellSizeM,radius=added.playerRadiusM;
    ensure(cell===8&&radius===.32&&added.parts.length===53&&[stats.newCollisionOverRoadM2,stats.newCollisionOverWalkwayM2,stats.newCollisionOverOtherBuildingM2,stats.newCollisionOverOfficialTownM2,stats.removedPublicSurfaceM2].every(v=>Number.isFinite(v)&&Math.abs(v)<.001));
    const buckets=new Map<string,BuildingCollision[]>();
    for(const p of added.parts){
      ensure(p.cell.length===2&&p.cell.every(Number.isSafeInteger)&&polygonOk(p.poly)&&p.poly.reduce((n,r)=>n+r.length/2,0)<=1050);
      const b={poly:p.poly.map(r=>r.slice()),bounds:buildingBounds(p.poly)},k=p.cell.join(","),rows=buckets.get(k)??[];
      ensure(b.bounds.x1>=p.cell[0]*cell-.002&&b.bounds.x2<=(p.cell[0]+1)*cell+.002&&b.bounds.z1>=p.cell[1]*cell-.002&&b.bounds.z2<=(p.cell[1]+1)*cell+.002);
      rows.push(b);buckets.set(k,rows);
    }
    const indexed=[...buckets].map(([key,rows])=>({xy:key.split(",").map(Number),rows}));
    const visit=(x1:number,z1:number,x2:number,z2:number,hit:(b:BuildingCollision)=>boolean)=>{
      // Query only occupied buckets, also bounded for long swept path calls.
      for(const {xy:[ix,iz],rows} of indexed){
        if((ix+1)*cell<x1||ix*cell>x2||(iz+1)*cell<z1||iz*cell>z2)continue;
        if(rows.some(hit))return true;
      }return false;
    };
    const hit=(x:number,z:number,rad:number)=>Number.isFinite(x+z+rad)&&rad>=0&&visit(x-rad,z-rad,x+rad,z+rad,b=>intersectsBuilding(b,x,z,rad));
    const hitLocal=(x:number,z:number)=>hit(x,z,radius),o=tileOrigin(c.tileId);
    const local=(p:XZ)=>({x:p.x-o.x,z:p.z-o.z});
    const blocked=(x:number,z:number,rad:number)=>hit(x-o.x,z-o.z,rad);
    const sweep=(from:XZ,to:XZ,rad:number)=>{
      if(!Number.isFinite(from.x+from.z+to.x+to.z+rad)||rad<0)return false;
      const a=local(from),d=local(to);
      return visit(Math.min(a.x,d.x)-rad,Math.min(a.z,d.z)-rad,Math.max(a.x,d.x)+rad,Math.max(a.z,d.z)+rad,b=>{
        if(insidePolygon(b.poly,a.x,a.z)||insidePolygon(b.poly,d.x,d.z))return true;
        for(const ring of b.poly)for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2)
          if(segmentDistance(a,d,{x:ring[j]/10,z:ring[j+1]/10},{x:ring[i]/10,z:ring[i+1]/10})<=rad)return true;
        return false;
      });
    };
    const box=(input:VehicleBox)=>{
      const b={...input,x:input.x-o.x,z:input.z-o.z},corners=boxCorners(b),xs=corners.map(p=>p.x),zs=corners.map(p=>p.z);
      return visit(Math.min(...xs),Math.min(...zs),Math.max(...xs),Math.max(...zs),piece=>{
        if(corners.some(p=>insidePolygon(piece.poly,p.x,p.z))||insidePolygon(piece.poly,b.x,b.z))return true;
        for(const ring of piece.poly)for(let i=0,j=ring.length-2;i<ring.length;j=i,i+=2)
          if(segmentHitsRect(toLocal(b,{x:ring[j]/10,z:ring[j+1]/10}),toLocal(b,{x:ring[i]/10,z:ring[i+1]/10}),b.halfWidth,b.halfLength))return true;
        return false;
      });
    };
    const plan:CarnegieResidualPlan=Object.freeze({originalTile:tile,source,townhouse,footings:Object.freeze(footings),
      cost:Object.freeze({assetBytes:a.actualAsset.bytes,triangles:a.actualAsset.faces,textureMipBytes:a.actualAsset.rgba8EstimatedMipBytes,textureCount:a.actualAsset.embeddedImages}),
      pose:freeze(a.pose),obstruction:Object.freeze({pieces:added.parts.length,cellSizeM:cell,radiusM:radius,hitLocal,blocked,sweep,box}),originalForClearance:(derived:Building)=>derived===tb||footings.some(f=>f.building===derived)?source:undefined});
    ensure(tile.b[c.partIndex]===source&&JSON.stringify(source)===tuple);
    proofs.set(plan,{tile,tuple,parts:tile.b.length});return plan;
  }catch{return null}
}
export function currentCarnegieResidualPlan(plan:CarnegieResidualPlan,tile:Tile){
  const proof=proofs.get(plan);return !!proof&&proof.tile===tile&&tile.b.length===proof.parts&&tile.b[CARNEGIE_SOURCE.partIndex]===plan.source&&JSON.stringify(plan.source)===proof.tuple;
}
