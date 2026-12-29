import {drainSteps,disposeUnpublished,type StreamSteps} from "./stream-budget.ts";
import {cutoutLeafMaterial} from "../foliage/material.ts";
import {markCitySunReceiver} from "./city-sun-light.ts";
import {expandCrownAxis,stretchCrownPoint,type CrownStretch} from "./tree-envelope.ts";
import {carriagewayStems,verifiedCarriagewayStems} from "./tree-surface.ts";
import {groundSampler} from "./street-dressing.ts";
import * as THREE from "three";
import {StreetSpace,type LocalClearance} from "./clearance.ts";
import {blockedStems,treeHabits} from "./tree-habit.ts";
import {crownGeometry,flexSprig,foldedSprigGeometry,foliageSize,leafTint,treeForm,treeSeed} from "./tree-clusters.ts";
import type {CityMaterials} from "./materials.ts";
import {TILE,type Tile} from "./model.ts";
import {TREE_TEXTURE_SIZE,SPRIG_ROOT,treeRandom,treeLeafMaps,treeBarkPixels} from "./tree-appearance.ts";

// Surveyed NYC 2015 street-tree census coordinates and DBH are unchanged. Crown architecture,
// branch angles and early autumn colour variation are original approximations,
// not claims about photographed species, condition, or exact heights.
type Focus={x:number;z:number};
type Tree=Focus&ReturnType<typeof treeForm>&{b:number;seed:number;code:string;nominal?:number;stretch?:CrownStretch};
const rng=treeRandom;
function admitTree(t:Tree,space:LocalClearance){
  const clear=space.overhead??space.free;
  t.nominal=t.r;
  // Never move raw census anchors. Narrow only the generated crown, with
  // a conservative envelope covering its largest cutout/branch extension.
  while(t.r>.13&&!clear(t.x,t.z,t.r*1.53))t.r*=.75;
  if(!clear(t.x,t.z,t.r*1.53))return false;
  return space.reserve("tree",t.x,t.z,Math.max(.24,t.trunk+.08));
}
function physicalTexture(pixels:Uint8Array,repeat=false,linear=false){
  const t=new THREE.DataTexture(pixels,TREE_TEXTURE_SIZE,TREE_TEXTURE_SIZE,THREE.RGBAFormat);
  t.colorSpace=linear?THREE.NoColorSpace:THREE.SRGBColorSpace;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;
  t.generateMipmaps=true;t.anisotropy=4;t.wrapS=t.wrapT=repeat?THREE.RepeatWrapping:THREE.ClampToEdgeWrapping;
  if(repeat)t.repeat.set(1,2);t.needsUpdate=true;return t;
}
export function createTreeDetailMaterials(){
  const bark=treeBarkPixels();
  const closeFoliage=cutoutLeafMaterial(treeLeafMaps(),.185,.84);
  markCitySunReceiver(closeFoliage);
  return {closeFoliage,
    closeBark:new THREE.MeshStandardMaterial({map:physicalTexture(bark.color,true),normalMap:physicalTexture(bark.normal,true,true),normalScale:new THREE.Vector2(.55,.55),roughness:1,metalness:0})};
}
export function realisticTreeBudget(mobile:boolean){return {trees:mobile?6:12,radius:64,cards:mobile?88:148,branches:mobile?7:10,twigs:mobile?3:4};}
function buildCloseTrees(group:THREE.Group,trees:Tree[],m:ReturnType<typeof createTreeDetailMaterials>,mobile:boolean){
  if(!trees.length)return;
  const b=realisticTreeBudget(mobile),n=trees.length,wood=new THREE.InstancedMesh(new THREE.CylinderGeometry(.75,1,1,mobile?6:8),m.closeBark,n*(3+b.branches*(1+b.twigs))),leaves=new THREE.InstancedMesh(foldedSprigGeometry(),m.closeFoliage,n*b.cards);
  const o=new THREE.Object3D(),up=new THREE.Vector3(0,1,0),a=new THREE.Vector3(),end=new THREE.Vector3(),d=new THREE.Vector3(),tint=new THREE.Color();let wi=0,li=0,tree=trees[0];
  const limb=(x:number,y:number,z:number,xx:number,yy:number,zz:number,r:number,shade:number)=>{const from=stretchCrownPoint(x,z,tree.x,tree.z,tree.stretch),to=stretchCrownPoint(xx,zz,tree.x,tree.z,tree.stretch);a.set(from.x,y,from.z);end.set(to.x,yy,to.z);d.copy(end).sub(a);const length=d.length();o.position.copy(a).add(end).multiplyScalar(.5);o.quaternion.setFromUnitVectors(up,d.normalize());o.scale.set(r,length,r);o.updateMatrix();wood.setMatrixAt(wi,o.matrix);wood.setColorAt(wi++,tint.setScalar(shade));};
  for(const t of trees){
    tree=t;
    const r=rng(t.seed^0x67a5c023),theta=t.theta,tr=t.trunk,lean=(r()-.5)*t.r*.20,tx=t.x+Math.cos(theta)*lean,tz=t.z+Math.sin(theta)*lean;
    const density=foliageSize(t.seed,t.code);
    const crownTop=t.h*.81,foot=Math.min(.40,t.h*.083);
    const axis=(y:number)=>{const u=THREE.MathUtils.clamp(y/crownTop,0,1);return {x:t.x+(tx-t.x)*u*u,z:t.z+(tz-t.z)*u*u};};
    // Ground contact is anchored at the survey point. The short collar tapers
    // inward (no wider than the old trunk radius); later sections remain
    // connected and gently curved rather than a single straight cylinder.
    const ap=axis(foot),mid=axis(t.h*.43);
    limb(t.x,t.b,t.z,ap.x,t.b+foot,ap.z,tr,.49+r()*.13);
    limb(ap.x,t.b+foot,ap.z,mid.x,t.b+t.h*.43,mid.z,tr*.75,.63+r()*.15);
    limb(mid.x,t.b+t.h*.43,mid.z,tx,t.b+crownTop,tz,tr*.5625,.61+r()*.21);
    const cluster:{x:number;y:number;z:number;ang:number}[]=[];
    for(let k=0;k<b.branches;k++){
      const ang=theta+k*2.399963+(r()-.5)*.63,upper=(k+t.seed)%3===0,reach=t.r*(upper?.30+.32*r():.52+.34*r()),x=tx+Math.cos(ang)*reach,z=tz+Math.sin(ang)*reach,y=t.b+t.h*(upper?.82+.13*r():.68+.12*r()),start=t.b+Math.max(2.39,t.h*(upper?.54+.10*r():.35+.15*r()));
      const base=axis(start-t.b);limb(base.x,start,base.z,x,y,z,tr*(.22+.13*r()),.56+r()*.22);cluster.push({x,y,z,ang});
      for(let i=0;i<b.twigs;i++){
        // Fork at different attachment heights. The junction sits directly
        // on the parent limb, rather than all twigs meeting at a single knot.
        const u=i===0?1:.36+r()*.49;
        const ox=base.x+(x-base.x)*u,oy=start+(y-start)*u,oz=base.z+(z-base.z)*u;
        const a=ang+(i%2?1:-1)*(.48+r()*.85),length=t.r*(.16+r()*.21);
        const xx=ox+Math.cos(a)*length,zz=oz+Math.sin(a)*length,yy=oy+t.h*(.085+r()*.12);
        limb(ox,oy,oz,xx,yy,zz,tr*(.055+r()*.063),.51+r()*.25);
        cluster.push({x:xx,y:yy,z:zz,ang:a});
      }
    }
    // Local branch-oriented leaf masses with open gaps and many depth layers.
    // Every card is several leaves on one twig, not a flat billboard tree.
    cluster.push({x:tx,y:t.b+t.h*.84,z:tz,ang:theta});
    for(let i=0;i<b.cards;i++){
      const c=cluster[i%cluster.length],ang=c.ang+(r()-.5)*2.75;
      const available=1.53*t.r-Math.hypot(c.x-t.x,c.z-t.z);
      const width=Math.min(1.42,available/1.4,t.r*(.34+r()*.245)*density*(mobile?1.12:1));
      o.rotation.set((r()-.5)*2.14,-ang,.87+r()*.78,"YXZ");
      o.scale.set(width,width*(.82+r()*.32),width);
      // Anchor the painted twig's actual root UV to its supporting limb.
      // The UV origin for the unflipped DataTexture is the lower left.
      d.set(SPRIG_ROOT.u-.5,SPRIG_ROOT.v-.5,0).multiply(o.scale).applyQuaternion(o.quaternion);
      const q=stretchCrownPoint(c.x,c.z,t.x,t.z,t.stretch);
      o.position.set(q.x,c.y,q.z).sub(d);o.updateMatrix();leaves.setMatrixAt(li,o.matrix);
      const shade=.71+.34*r()+.16*(c.y-t.b)/t.h;
      leaves.setColorAt(li++,leafTint(tint,t.seed,shade,t.code));
    }
  }
  group.userData.swayPhase=trees[0].theta;
  for(const mesh of [wood,leaves]){mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();}
  wood.name="Nearby textured woody limbs";leaves.name="Nearby alpha-tested leaf sprays";group.add(wood,leaves);
}
/** Bend the shared folded spray while its exact supporting root remains fixed.
 * Twelve vertices animate the entire close batch on WebGPU and WebGL. */
export function animateCanopy(group:THREE.Object3D|undefined,seconds:number,rain=0,reducedMotion=false){
  const phase=group?.userData.swayPhase;
  if(phase===undefined||!group||!Number.isFinite(seconds+rain))return;
  const leaves=group.children[1] as THREE.InstancedMesh;
  const sway=reducedMotion?0:(.024+.024*rain)*(Math.sin(seconds*1.7+phase)+.36*Math.sin(seconds*3.7));
  flexSprig(leaves.geometry,sway);
}
// One shared geometry each for the distant wood and alpha-tested canopy.
// These retain the census anchor without adding per-tree draw calls. The
// same helper is used by coarse tiles so streaming never erases distant trees.
export function buildBackgroundTrees(group:THREE.Group,trees:readonly Tree[],m:CityMaterials,mobile:boolean){
  if(!trees.length)return;
  const wood=new THREE.InstancedMesh(new THREE.CylinderGeometry(.58,1,1,4,1,true),m.trunk,trees.length);
  const crowns=new THREE.InstancedMesh(crownGeometry(false,mobile,true),m.closeFoliage??m.foliage,trees.length);
  const o=new THREE.Object3D(),tint=new THREE.Color();
  for(const [i,t] of trees.entries()){
    o.rotation.set(0,t.theta,0);o.position.set(t.x,t.b+t.h*.385,t.z);o.scale.set(t.trunk,t.h*.77,t.trunk);o.updateMatrix();wood.setMatrixAt(i,o.matrix);
    const scale=foliageSize(t.seed,t.code);o.position.set(t.x,t.b+t.h*.78,t.z);o.scale.set(t.r*scale,t.h*.28*scale,t.r*scale);o.updateMatrix();crowns.setMatrixAt(i,o.matrix);
    crowns.setColorAt(i,leafTint(tint,t.seed,1,t.code));
  }
  wood.name="Surveyed street tree trunks";crowns.name="Original approximated tree crowns";
  for(const mesh of [wood,crowns]){mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();group.add(mesh)}
}
export function buildCoarseTrees(group:THREE.Group,tile:Tile,m:CityMaterials,mobile:boolean,height:(x:number,z:number)=>number){
  const blocked=new Set(blockedStems(tile)),codes=treeHabits(tile),trees:Tree[]=[];
  const road=group.getObjectByName("Recorded streets") instanceof THREE.Mesh?verifiedCarriagewayStems(tile,groundSampler(group,height)):carriagewayStems(tile);
  const carriagewayOmitted=[...road].filter(i=>!blocked.has(i)).length;
  // Coarse geometry also needs clearance before any near-detail group
  // exists. This is a short-lived single-tile index; global resident
  // clearance is used by the subsequent active detail group.
  const index=new StreetSpace();index.add(tile);const space=index.local(tile.id);
  tile.trees.forEach(([px,pz,dbh],index)=>{
    if(blocked.has(index)||road.has(index))return;
    const x=px/10,z=pz/10,b=height(x,z),seed=treeSeed(px,pz,tile.id);
    if(!Number.isFinite(x+z+b))return;
    const t:Tree={x,z,b,seed,code:codes[index],...treeForm(dbh,seed,codes[index])};
    if(admitTree(t,space))trees.push(t);
  });
  buildBackgroundTrees(group,trees,m,mobile);
  group.userData.treeCensus={total:tile.trees.length,drawn:trees.length,rejected:tile.trees.length-trees.length,carriagewayOmitted};
}
export function treeDetailBudget(mobile:boolean){return {trees:mobile?180:320,nearTrees:mobile?12:24,farBranches:mobile?1:2,nearBranches:mobile?4:6,nearRadius:77};}
export function buildTreeDetail(tile:Tile,m:CityMaterials,mobile:boolean,height:(x:number,z:number)=>number,focus:Focus={x:TILE/2,z:TILE/2},realistic=false,space?:LocalClearance){return drainSteps(treeDetailSteps(tile,m,mobile,height,focus,realistic,space))}
export function* treeDetailSteps(tile:Tile,m:CityMaterials,mobile:boolean,height:(x:number,z:number)=>number,focus:Focus={x:TILE/2,z:TILE/2},realistic=false,space?:LocalClearance):StreamSteps<THREE.Group>{
  const g=new THREE.Group();let complete=false;try{g.name="Surveyed street trees: approximate organic crown and branch detail";
  const budget=treeDetailBudget(mobile),detail=realisticTreeBudget(mobile);
  const codes=treeHabits(tile),blocked=new Set(blockedStems(tile)),road=carriagewayStems(tile);
  const carriagewayOmitted=[...road].filter(i=>!blocked.has(i)).length;
  const selected=tile.trees.map((row,index)=>({row,index,d:(row[0]/10-focus.x)**2+(row[1]/10-focus.z)**2}));
  // Apply the geometry budget to tiers, never to the census itself. A
  // low-polygon perforated background tier retains the rest of the tile.
  const close:Tree[]=[],near:Tree[]=[],far:Tree[]=[],background:Tree[]=[],accepted:{t:Tree;d:number;index:number}[]=[];
  let pruned=0;
  for(const {row:[px,pz,dbh],index,d} of selected){
    yield;
    if(blocked.has(index)||road.has(index))continue;
    const x=px/10,z=pz/10,b=height(x,z),seed=treeSeed(px,pz,tile.id);
    if(!Number.isFinite(x+z+b))continue;
    const t:Tree={x,z,b,seed,code:codes[index],...treeForm(dbh,seed,codes[index])};
    if(space){
      // The whole spray envelope is conservative in plan. Shorten only
      // illustrative growth when the surveyed stem fits beside a building.
      const radius=t.r;
      if(!admitTree(t,space))continue;
      if(t.r!==radius)pruned++;
    }
    accepted.push({t,d,index});
  }
  // Resolve spatial ownership in original census order; only visual LOD
  // ranking follows the player, so disputed neighboring stems cannot swap
  // visibility merely as a result of moving the detail focus.
  accepted.sort((a,b)=>a.d-b.d||a.index-b.index);
  for(const {t,d} of accepted){
    yield;
    if(realistic&&m.closeFoliage&&m.closeBark&&d<=detail.radius**2&&close.length<detail.trees)close.push(t);
    else if(d<=budget.nearRadius**2&&near.length<budget.nearTrees)near.push(t);
    else if(close.length+near.length+far.length<budget.trees&&d<145**2)far.push(t);
    else background.push(t);
  }
  // Spend expansion queries only on the bounded visible branch tiers.
  // No rejected stem can reappear, and a coarse/far crown remains conservative.
  let elongated=0;
  if(space)for(const t of [...close,...near]){
    const shape=expandCrownAxis(t.x,t.z,t.r,t.nominal??t.r,t.theta,space.overhead??space.free);
    if(shape){t.stretch=shape;t.r=shape.minor;elongated++}
  }
  g.userData.census={elongated,close:close.length,near:near.length,far:far.length,background:background.length,carriagewayOmitted,pruned,skipped:selected.length-close.length-near.length-far.length-background.length};
  yield;buildCloseTrees(g,close,m,mobile);
  if(!near.length&&!far.length&&!background.length){complete=true;return g}
  const woodyCount=far.length*(1+budget.farBranches)+near.length*(1+budget.nearBranches)+background.length;
  const trunks=new THREE.InstancedMesh(new THREE.CylinderGeometry(.54,1,1,mobile?4:6,1,true),m.trunk,woodyCount);
  const crowns=far.length+background.length?new THREE.InstancedMesh(crownGeometry(false,mobile,true),m.closeFoliage??m.foliage,far.length+background.length):null;
  const nearCrowns=near.length?new THREE.InstancedMesh(crownGeometry(true,mobile),m.closeFoliage??m.foliage,near.length):null;
  for(const mesh of [trunks,crowns,nearCrowns])if(mesh)g.add(mesh);
  const o=new THREE.Object3D(),up=new THREE.Vector3(0,1,0),a=new THREE.Vector3(),b=new THREE.Vector3(),dir=new THREE.Vector3();const tint=new THREE.Color();let wi=0;
  const woody=(x1:number,y1:number,z1:number,x2:number,y2:number,z2:number,r:number,shade:number)=>{
    a.set(x1,y1,z1);b.set(x2,y2,z2);dir.copy(b).sub(a);const length=dir.length();o.position.copy(a).add(b).multiplyScalar(.5);o.quaternion.setFromUnitVectors(up,dir.normalize());o.scale.set(r,length,r);o.updateMatrix();trunks.setMatrixAt(wi,o.matrix);trunks.setColorAt(wi++,tint.setScalar(shade));
  };
  for(const [batch,mesh,branches,start] of [[near,nearCrowns,budget.nearBranches,0],[far,crowns,budget.farBranches,0],[background,crowns,0,far.length]] as const){
    if(!mesh)continue;
    for(const [index,t] of batch.entries()){
    yield;
      const r=rng(t.seed),{theta,trunk}=t;
      woody(t.x,t.b,t.z,t.x,t.b+t.h*.77,t.z,trunk,.65+r()*.21);
      for(let i=0;i<branches;i++){
        const a=theta+i*Math.PI*2/branches+(r()-.5)*.5,reach=t.r*(.51+r()*.26);
        const start=Math.max(2.39,t.h*(.36+r()*.14));
        const q=stretchCrownPoint(t.x+Math.cos(a)*reach,t.z+Math.sin(a)*reach,t.x,t.z,t.stretch);
        woody(t.x,t.b+start,t.z,q.x,t.b+t.h*(.67+r()*.18),q.z,trunk*(.22+r()*.13),.57+r()*.17);
      }
      o.position.set(t.x,t.b+t.h*.78,t.z);o.rotation.set(0,t.stretch?-t.stretch.angle:theta,0);
      const scale=foliageSize(t.seed,t.code);
      o.scale.set((t.stretch?.major??t.r)*scale,t.h*.28*scale,t.r*scale);o.updateMatrix();mesh.setMatrixAt(start+index,o.matrix);
      mesh.setColorAt(start+index,leafTint(tint,t.seed,1,t.code));
    }
  }
  for(const [mesh,name] of [[trunks,"Surveyed trunks and tapered branches"],[crowns,"Perforated distance canopy"],[nearCrowns,"Nearby cutout crown clusters"]] as const){
    if(!mesh)continue;mesh.name=name;mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();
  }
  complete=true;return g;
  }finally{if(!complete)disposeUnpublished(g)}
}
