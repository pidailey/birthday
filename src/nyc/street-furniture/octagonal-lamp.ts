import {
  Color,Group,InstancedMesh,Matrix4,Mesh,MeshPhysicalMaterial,MeshStandardMaterial,
} from 'three';
import type {FurniturePlacement,Pose} from './placement.ts';
import {placementBounds,worldPoint} from './placement.ts';
import type {LocalClearance} from '../clearance.ts';
import {LAMP_SURFACES,OCTAGONAL_DIMENSIONS,octagonalGeometry,type LampTier} from './octagonal-lamp-geometry.ts';

export type LampEntry={kind:string;pose:Pose};
type PlacementCheck=(pose:Pose,shape:FurniturePlacement)=>boolean;
export type LampAdmission={
  /** Existing canonical tile eligibility incl. walk, road, building, tree, gate and slope. */
  site:PlacementCheck;
  /** Independent spatial clearance against current non-self obstacles, vehicles,
   * adjacent furniture and neighbouring tile/landform as appropriate. Required. */
  neighbors:PlacementCheck;
  /** Existing sidewalk support at this pole in tile-local coordinates, incl. existing offset. */
  groundAt:(pose:Pose)=>number;
};
const {attachmentY:H,armZ:A}=OCTAGONAL_DIMENSIONS;
export const octagonalPlacement=()=>{
  // Conservative bound encloses ALL surfaces (including the larger DOT arm),
  // with the same minimum 0.48 m ground reservation as the legacy family.
  // Never infer that the old 1.75 m overhang is enough for this model.
  return placementBounds({x1:-.24,x2:.24,z1:-.24,z2:.24},{x1:-.194,x2:.194,z1:-.194,z2:A+.61});
};
export const OCTAGONAL_GLOW=Object.freeze({x:0,y:H-.099,z:A+.286,width:.160,length:.27});
const finitePose=(p:Pose)=>p&&[p.x,p.z,p.dx,p.dz].every(Number.isFinite)&&Math.abs(Math.hypot(p.dx,p.dz)-1)<1e-7;
const worldTransform=(p:Pose,y:number)=>new Matrix4().set(
  p.dx,0,-p.dz,p.x,
  0,1,0,y,
  p.dz,0,p.dx,p.z,
  0,0,0,1,
);

/** Conservative adapter for the game's existing *pre-reservation* spatial index.
 * Use the full-orientation rectangle on resident structures / estate, then a
 * circumscribing disk for dynamic and already-reserved neighbours. Conservative
 * rejects keep their existing visual and do not move the pole or reserve space. */
export function octagonalNeighborCheck(space:Pick<LocalClearance,'boxClear'|'free'>):PlacementCheck{
  return (p,f)=>{
    const {x1,x2,z1,z2}=f.envelope;
    const center=worldPoint(p,(x1+x2)*.5,(z1+z2)*.5);
    const halfLength=(x2-x1)*.5,halfWidth=(z2-z1)*.5;
    return space.boxClear({...center,dx:p.dx,dz:p.dz,halfLength,halfWidth})===true&&
      space.free(center.x,center.z,Math.hypot(halfLength,halfWidth))===true;
  };
}

export function admitOctagonalLamps(records:readonly LampEntry[],admission:LampAdmission){
  const accepted:{index:number;matrix:Matrix4;glow:{x:number;y:number;z:number;angle:number;width:number;length:number}}[]=[];
  const occupied=new Set<string>();
  for(const [index,r] of records.entries()){
    if(r.kind!=='streetlight'||!finitePose(r.pose))continue;
    const p=r.pose,key=p.x+','+p.z;
    if(occupied.has(key))continue;
    const y=admission.groundAt(p);if(!Number.isFinite(y))continue;
    const f=octagonalPlacement();
    if(admission.site(p,f)!==true||admission.neighbors(p,f)!==true)continue;
    occupied.add(key);
    const l=OCTAGONAL_GLOW;
    accepted.push({index,matrix:worldTransform(p,y),glow:{
      x:p.x-p.dz*l.z,z:p.z+p.dx*l.z,y:y+l.y,angle:-Math.atan2(p.dz,p.dx),width:l.width,length:l.length,
    }});
  }
  return accepted;
}

/** Also works on GLB-loaded day materials: glTF exporters legitimately omit
 * emissiveFactor when emission is zero. Restore the authored colour explicitly. */
export function updateOctagonalEmitter(material:MeshStandardMaterial,amount:number){
  material.emissive.setHex(0xffe4c6);
  material.emissiveIntensity=Number.isFinite(amount)?Math.max(0,Math.min(1,amount))*2.0:0;
}
export function createOctagonalSurfaceMaterials(){
  const materials={
    galvanized:new MeshStandardMaterial({color:0xffffff,vertexColors:true,metalness:.82,roughness:.44}),
    housing:new MeshStandardMaterial({color:0xffffff,vertexColors:true,metalness:.42,roughness:.52}),
    // Clear optical cover with a dielectric reflection lobe; alpha coverage instead of
    // per-lamp screen-space refraction (no extra scene colour render target).
    optic:new MeshPhysicalMaterial({color:0xffffff,vertexColors:true,metalness:0,roughness:.09,ior:1.50,clearcoat:1,clearcoatRoughness:.075,transparent:true,opacity:.26,depthWrite:false}),
  };
  for(const [key,material] of Object.entries(materials))material.name='Octagonal SS / '+key;
  return materials;
}
export function createOctagonalLampResources(tier:LampTier){
  const geometry=octagonalGeometry(tier);
  const materials={
    ...createOctagonalSurfaceMaterials(),
    emitters:new MeshStandardMaterial({color:0xffffff,vertexColors:true,metalness:.03,roughness:.30,emissive:new Color(0xffe4c6),emissiveIntensity:0}),
  };
  for(const key of LAMP_SURFACES){materials[key].name='Octagonal SS / '+key;geometry[key].name=key}
  let disposed=false;
  return {
    setNight(amount:number){
      if(disposed)return;
      updateOctagonalEmitter(materials.emitters,amount);
    },
    /** Self-contained authored asset in local metric space; no light casts or colliders. */
    model(){
      if(disposed)throw new Error('Streetlamp resources disposed');
      const root=new Group();root.name='Original octagonal NYC-standard-family streetlight / '+tier;
      for(const key of LAMP_SURFACES){const mesh=new Mesh(geometry[key],materials[key]);mesh.name=key;root.add(mesh)}
      return root;
    },
    /** Renders only explicitly admitted canonical placements. Four bounded instanced
     * draws per admitted tier/tile, not four draws per lamp. Caller removes legacy
     * geometry ONLY for the accepted indices. This module never mutates those records. */
    batch(admitted:ReturnType<typeof admitOctagonalLamps>){
      if(disposed)throw new Error('Streetlamp resources disposed');
      const group=new Group();group.name='Illustrative octagonal streetlights / '+tier;
      const meshes:InstancedMesh[]=[];
      if(admitted.length)for(const key of LAMP_SURFACES){
        const m=new InstancedMesh(geometry[key],materials[key],admitted.length);m.name=key;
        for(const [i,p] of admitted.entries())m.setMatrixAt(i,p.matrix);
        m.instanceMatrix.needsUpdate=true;m.computeBoundingBox();m.computeBoundingSphere();group.add(m);meshes.push(m);
      }
      let released=false;
      return {group,release(){if(!released){released=true;group.clear();for(const mesh of meshes)mesh.dispose()}}};
    },
    dispose(){
      if(!disposed){disposed=true;for(const key of LAMP_SURFACES){geometry[key].dispose();materials[key].dispose()}}
    },
  };
}
