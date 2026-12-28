import * as THREE from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {tileOrigin,type Tile} from "../model.ts";
import {capsuleHitsBox,sweepCapsule,toLocal,type Point,type VehicleBox} from "./collision.ts";
import {contactBatch,roadContact} from "./contact.ts";
import {vehicleGeometry,type Parts,type Slot} from "./geometry.ts";
import {selectParking,wheelPlane,parkingFits,type ParkingPose} from "./parking.ts";
import {spec,wheelAnchors,type Kind,type LOD} from "./recipes.ts";
type TileEntry={projected:Tile;mesh:THREE.Group};
type Parked={pose:ParkingPose;box:VehicleBox;matrix:THREE.Matrix4;contact?:Float32Array};
type Mounted=Parked&{lod:LOD};
type Finish=Exclude<Slot,"lamp">;
const materialProps:Record<Finish,{roughness:number;metalness:number}>={
 paint:{roughness:.27,metalness:.27},rubber:{roughness:.92,metalness:0},metal:{roughness:.42,metalness:.56},
 glass:{roughness:.10,metalness:.23},trim:{roughness:.77,metalness:.04}
};
const finishes=Object.keys(materialProps) as Finish[];
export function poseOnRoad(pose:ParkingPose,road:(x:number,z:number)=>number|null,origin:Point):Parked|null{
 const plane=wheelPlane(pose,road);if(!plane)return null;
 const b=pose.box,up=new THREE.Vector3(-b.dz*plane.sx-b.dx*plane.sz,1,b.dx*plane.sx-b.dz*plane.sz).normalize();
 const forward=new THREE.Vector3(b.dx,plane.sz,b.dz).normalize(),right=new THREE.Vector3().crossVectors(up,forward).normalize();
 const normal=new THREE.Vector3().crossVectors(forward,right).normalize();
 const matrix=new THREE.Matrix4().makeBasis(right,normal,forward).setPosition(b.x+origin.x,plane.y,b.z+origin.z);
 // Confirm the transformed four actual wheel contact points, not only the
 // initial plane fit. Abort if any wheel floats/sinks or road has a seam.
 for(const a of wheelAnchors(spec(pose.kind))){
  const p=new THREE.Vector3(a.x,0,a.z).applyMatrix4(matrix),y=road(p.x-origin.x,p.z-origin.z);
  if(y===null||Math.abs(y-p.y)>.025)return null;
 }
 // The roof of a tall truck moves laterally under even a valid cross-slope.
 // Bound the projected silhouette conservatively using the independently
 // tested full local model envelope for both LODs. Keep the center/orientation
 // fixed; enlarge only as much as necessary, and revalidate actual road fit.
 const d=spec(pose.kind),global={...b,x:b.x+origin.x,z:b.z+origin.z};
 let w=b.halfWidth,l=b.halfLength;
 for(const x of [-d.width/2-.055,d.width/2+.055])for(const y of [-.00001,d.height+.025])for(const z of [-d.length/2-.055,d.length/2+.055]){
  const q=toLocal(global,new THREE.Vector3(x,y,z).applyMatrix4(matrix));w=Math.max(w,Math.abs(q.x)+.005);l=Math.max(l,Math.abs(q.z)+.005);
 }
 // Cap widening instead of permitting a large invisible safety box on an
 // unusual slope. Admission will also re-run the padded polygon/edge test.
 if(w>d.width/2+.26||l>d.length/2+.26)return null;
 const box={...b,halfWidth:w,halfLength:l};
 return {pose:{...pose,box},box:{...global,halfWidth:w,halfLength:l},matrix,contact:roadContact(box,origin,road,plane)};
}
/** Exact barycentric height from the existing emitted road triangles.
 * One bounded tile-local grid replaces repeated full-mesh raycasts. The
 * overlapping-triangle maximum matches a downward ray's first hit. */
export function renderedRoadHeight(g:THREE.BufferGeometry){
 const pos=g.getAttribute("position"),idx=g.index,count=idx?.count??pos.count,cell=16,index=new Map<number,number[]>(),stride=34;
 const vertex=(i:number)=>idx?idx.getX(i):i;
 for(let i=0;i+2<count;i+=3){
  const a=vertex(i),b=vertex(i+1),c=vertex(i+2),x1=Math.floor(Math.min(pos.getX(a),pos.getX(b),pos.getX(c))/cell),x2=Math.floor(Math.max(pos.getX(a),pos.getX(b),pos.getX(c))/cell),z1=Math.floor(Math.min(pos.getZ(a),pos.getZ(b),pos.getZ(c))/cell),z2=Math.floor(Math.max(pos.getZ(a),pos.getZ(b),pos.getZ(c))/cell);
  if(x1<0||z1<0||x2>32||z2>32)continue;
  for(let x=x1;x<=x2;x++)for(let z=z1;z<=z2;z++){const k=z*stride+x,list=index.get(k)??[];list.push(i);index.set(k,list)}
 }
 return (x:number,z:number):number|null=>{
  if(!Number.isFinite(x)||!Number.isFinite(z)||x<0||z<0||x>512||z>512)return null;
  let best:number|null=null;
  for(const i of index.get(Math.floor(z/cell)*stride+Math.floor(x/cell))??[]){
   const a=vertex(i),b=vertex(i+1),c=vertex(i+2),ax=pos.getX(a),az=pos.getZ(a),bx=pos.getX(b)-ax,bz=pos.getZ(b)-az,cx=pos.getX(c)-ax,cz=pos.getZ(c)-az,det=bx*cz-bz*cx;
   if(Math.abs(det)<1e-10)continue;const u=((x-ax)*cz-(z-az)*cx)/det,v=(bx*(z-az)-bz*(x-ax))/det;
   if(u>=-1e-7&&v>=-1e-7&&u+v<=1+1e-7){const y=pos.getY(a)+u*(pos.getY(b)-pos.getY(a))+v*(pos.getY(c)-pos.getY(a));best=Math.max(best??-Infinity,y)}
  }return best;
 };
}
export function chooseVehicles(entry:TileEntry,limit=1,admit?:(b:VehicleBox)=>boolean,existing:readonly Parked[]=[],arrival?:Point){
 const road=entry.mesh.getObjectByName("Recorded streets"),out:Parked[]=[...existing];
 if(out.length>=limit)return out;
 if(!(road instanceof THREE.Mesh))return out;
 const o=tileOrigin(entry.projected.id);
 let height:ReturnType<typeof renderedRoadHeight>|undefined;
 selectParking(entry.projected,pose=>{
  // A conservative circumscribed disc also covers differently aligned bays
  // at curved streets. No extra vehicles on unverifiable road surfaces.
  const {x,z,halfLength,halfWidth}=pose.box;
  if(out.some(p=>Math.hypot(x+o.x-p.box.x,z+o.z-p.box.z)<Math.hypot(halfLength,halfWidth)+Math.hypot(p.box.halfLength,p.box.halfWidth)+.65))return false;
  height??=renderedRoadHeight(road.geometry);
  const f=poseOnRoad(pose,height,o);
  if(f&&parkingFits(entry.projected,f.pose.box)&&(!admit||admit(f.box))){out.push(f);return out.length>=limit?true:"placed"}
  return false;
 },limit>1?out.map(p=>({x:p.box.x-o.x,z:p.box.z-o.z})):undefined,arrival);
 return out;
}
export function chooseVehicle(entry:TileEntry):Parked|null{return chooseVehicles(entry)[0]??null}
/** Fleet is an isolated, shared six-draw batch. Render/collision publication
 * is a synchronous transaction, and never follows the near-detail focus.
 * Candidate selection runs at most once per new residency per update. */
export class VehicleFleet{
 private readonly contactMaterial=new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1});
 private readonly materials:Record<Finish,THREE.MeshStandardMaterial>;
 private readonly models=new Map<string,Parts>();
 private readonly candidates=new Map<string,Parked[]>();
 private readonly enriched=new Set<string>();
 private mounted:Mounted[]=[];
 private rejectedIdentity:string|null=null;
 private group=new THREE.Group();
 private readonly parent:THREE.Object3D;
 private readonly mobile:boolean;
 constructor(parent:THREE.Object3D,mobile:boolean){
  this.parent=parent;this.mobile=mobile;
  this.materials=Object.fromEntries(finishes.map(slot=>[slot,slot==="paint"?new THREE.MeshPhysicalMaterial({vertexColors:true,...materialProps.paint,clearcoat:.88,clearcoatRoughness:.17}):new THREE.MeshStandardMaterial({vertexColors:true,...materialProps[slot]})])) as typeof this.materials;
  this.group.name="Illustrative parked vehicle fleet";parent.add(this.group);
 }
 private model(kind:Kind,lod:LOD){const key=kind+":"+lod,m=this.models.get(key);if(m)return m;const n=vehicleGeometry(kind,lod);this.models.set(key,n);return n}
 private release(g:THREE.Group){g.removeFromParent();g.traverse(o=>{if(o instanceof THREE.Mesh)o.geometry.dispose()})}
 reflect(env:THREE.Texture|null,intensity:number,yaw:number){
  for(const slot of ["glass","paint","metal"] as const){
   const m=this.materials[slot];
   if(m.envMap!==env){m.envMap=env;m.needsUpdate=true}
   // Euler writes invoke Three's change callback; keep a settled sky
   // reflection exactly unchanged until its real yaw/intensity changes.
   if(m.envMapRotation.y!==yaw)m.envMapRotation.y=yaw;
   const level=intensity*(slot==="glass"?1.24:.86);if(m.envMapIntensity!==level)m.envMapIntensity=level;
  }
 }
 sync(entries:ReadonlyMap<string,TileEntry>,player:Point,enabled:boolean,detail:boolean,admit?:(box:VehicleBox)=>boolean){
  for(const id of this.candidates.keys())if(!entries.has(id)){this.candidates.delete(id);this.enriched.delete(id)}
  if(enabled){
   // Prepare one tile per call. A tile first loaded on the horizon can
   // become a rich nearby parking block later without losing its old cars.
   const work=[...entries].map(([id,e])=>{const o=tileOrigin(id),dx=Math.max(0,o.x-player.x,player.x-o.x-512),dz=Math.max(0,o.z-player.z,player.z-o.z-512);return {id,e,d:Math.hypot(dx,dz)}}).sort((a,b)=>a.d-b.d||a.id.localeCompare(b.id));
   const item=work.find(v=>!this.candidates.has(v.id)||admit&&v.d<=48&&!this.enriched.has(v.id));
   if(item){
    const {id,e,d}=item,rich=!!admit&&d<=48,old=this.candidates.get(id)??[];
    try{this.candidates.set(id,chooseVehicles(e,rich?(this.mobile?4:7):1,admit,old,rich?player:undefined))}catch{this.candidates.set(id,old)}
    if(rich)this.enriched.add(id);
   }
  }
  // Once admitted, occupied position never changes due to quality/focus.
  // Before admission, decline if the player capsule is already in the OBB.
  const existing=new Set(this.mounted.map(v=>v.pose.id));
  const list=[...this.candidates.values()].flat().filter(p=>(existing.has(p.pose.id)||!capsuleHitsBox(p.box,player)&&(!admit||admit(p.box))));
  list.sort((a,b)=>Math.hypot(a.box.x-player.x,a.box.z-player.z)-Math.hypot(b.box.x-player.x,b.box.z-player.z)||(a.pose.id<b.pose.id?-1:1));
  const previousNear=new Set(this.mounted.filter(v=>v.lod==="near").map(v=>v.pose.id));
  const next=list.slice(0,this.mobile?9:16).map((v,i):Mounted=>({...v,lod:detail&&i<(this.mobile?2:4)&&Math.hypot(v.box.x-player.x,v.box.z-player.z)<(previousNear.has(v.pose.id)?100:80)?"near":"mid"}));
  const identity=(v:Mounted[])=>v.map(p=>p.pose.id+":"+p.lod).sort().join("|");
  const desiredIdentity=identity(next);
  if(desiredIdentity===identity(this.mounted)||desiredIdentity===this.rejectedIdentity)return;
  const group=new THREE.Group();group.name=this.group.name;
  try{
   // Lenses and chrome share a glossy finish. The contact patch fits
   // in the sixth draw and retires with the rest of the fleet.
   const contact=contactBatch(next,this.contactMaterial);
   if(contact)group.add(contact);
   for(const slot of finishes){
    const parts:THREE.BufferGeometry[]=[];
    try{
     const channels:Slot[]=slot==="metal"?["metal","lamp"]:[slot];
     for(const v of next)for(const part of channels){const src=this.model(v.pose.kind,v.lod)[part];if(!src)continue;const g=src.clone().applyMatrix4(v.matrix);
      parts.push(g);
      if(slot==="paint"){const c=g.attributes.color,paint=new THREE.Color(v.pose.color);for(let i=0;i<c.count;i++)c.setXYZ(i,c.getX(i)*paint.r,c.getY(i)*paint.g,c.getZ(i)*paint.b)}
     }
     if(parts.length){const geometry=mergeGeometries(parts,false);if(!geometry)throw Error("Vehicle batch merge failed");geometry.computeBoundingSphere();const mesh=new THREE.Mesh(geometry,this.materials[slot]);mesh.castShadow=slot==="paint"||slot==="glass";mesh.receiveShadow=true;mesh.name="Parked vehicle "+slot;group.add(mesh)}
    }finally{for(const g of parts)g.dispose()}
   }
  }catch{this.release(group);
   // Fail closed visually AND physically; no invisible resident obstacle.
   this.release(this.group);this.group=new THREE.Group();this.group.name="Illustrative parked vehicle fleet";this.parent.add(this.group);this.mounted=[];this.rejectedIdentity=desiredIdentity;return
  }
  this.parent.add(group);this.release(this.group);this.group=group;this.mounted=next;this.rejectedIdentity=null;
 }
 walkable(p:Point,r=.32){return !this.mounted.some(v=>capsuleHitsBox(v.box,p,r))}
 sweep(from:Point,to:Point,r?:number){return !this.mounted.some(v=>sweepCapsule(v.box,from,to,r))}
 stats(){let triangles=0;this.group.traverse(o=>{if(o instanceof THREE.Mesh)triangles+=(o.geometry.index?.count??o.geometry.attributes.position.count)/3});
  return {vehicles:this.mounted.length,vehicleDraws:this.group.children.length,vehicleTriangles:triangles,vehicleNear:this.mounted.filter(v=>v.lod==="near").length}}
 dispose(){this.contactMaterial.dispose();this.release(this.group);this.mounted=[];this.candidates.clear();this.enriched.clear();for(const m of this.models.values())for(const g of Object.values(m))g.dispose();this.models.clear();for(const m of Object.values(this.materials))m.dispose()}
}
