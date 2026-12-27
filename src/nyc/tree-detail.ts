import * as THREE from "three";
import type {LocalClearance} from "./clearance.ts";
import {blockedStems,treeHabits} from "./tree-habit.ts";
import {crownGeometry,leafTint,treeForm,treeSeed} from "./tree-clusters.ts";
import type {CityMaterials} from "./materials.ts";
import {TILE,type Tile} from "./model.ts";
import {TREE_TEXTURE_SIZE,treeRandom,treeLeafPixels,treeBarkPixels} from "./tree-appearance.ts";

// Surveyed NYC 2015 street-tree census coordinates and DBH are unchanged. Crown architecture,
// branch angles and early autumn colour variation are original approximations,
// not claims about photographed species, condition, or exact heights.
type Focus={x:number;z:number};
type Tree=Focus&ReturnType<typeof treeForm>&{b:number;seed:number;code:string};
const rng=treeRandom;
function physicalTexture(pixels:Uint8Array,repeat=false,linear=false){
  const t=new THREE.DataTexture(pixels,TREE_TEXTURE_SIZE,TREE_TEXTURE_SIZE,THREE.RGBAFormat);
  t.colorSpace=linear?THREE.NoColorSpace:THREE.SRGBColorSpace;t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;
  t.generateMipmaps=true;t.anisotropy=4;t.wrapS=t.wrapT=repeat?THREE.RepeatWrapping:THREE.ClampToEdgeWrapping;
  if(repeat)t.repeat.set(1,2);t.needsUpdate=true;return t;
}
export function createTreeDetailMaterials(){
  const bark=treeBarkPixels();
  return {closeFoliage:new THREE.MeshStandardMaterial({map:physicalTexture(treeLeafPixels()),alphaTest:.185,side:THREE.DoubleSide,depthWrite:true,transparent:false,roughness:.94,metalness:0}),
    closeBark:new THREE.MeshStandardMaterial({map:physicalTexture(bark.color,true),normalMap:physicalTexture(bark.normal,true,true),normalScale:new THREE.Vector2(.55,.55),roughness:1,metalness:0})};
}
export function realisticTreeBudget(mobile:boolean){return {trees:mobile?4:11,radius:46,cards:mobile?76:132,branches:mobile?6:9,twigs:mobile?2:3};}
function buildCloseTrees(group:THREE.Group,trees:Tree[],m:ReturnType<typeof createTreeDetailMaterials>,mobile:boolean){
  if(!trees.length)return;
  const b=realisticTreeBudget(mobile),n=trees.length,wood=new THREE.InstancedMesh(new THREE.CylinderGeometry(.75,1,1,mobile?6:8),m.closeBark,n*(3+b.branches*(1+b.twigs))),leaves=new THREE.InstancedMesh(new THREE.PlaneGeometry(1,1),m.closeFoliage,n*b.cards);
  const o=new THREE.Object3D(),up=new THREE.Vector3(0,1,0),a=new THREE.Vector3(),end=new THREE.Vector3(),d=new THREE.Vector3(),tint=new THREE.Color();let wi=0,li=0;
  const limb=(x:number,y:number,z:number,xx:number,yy:number,zz:number,r:number,shade:number)=>{a.set(x,y,z);end.set(xx,yy,zz);d.copy(end).sub(a);const length=d.length();o.position.copy(a).add(end).multiplyScalar(.5);o.quaternion.setFromUnitVectors(up,d.normalize());o.scale.set(r,length,r);o.updateMatrix();wood.setMatrixAt(wi,o.matrix);wood.setColorAt(wi++,tint.setScalar(shade));};
  for(const t of trees){
    const r=rng(t.seed^0x67a5c023),theta=t.theta,tr=t.trunk,lean=(r()-.5)*t.r*.20,tx=t.x+Math.cos(theta)*lean,tz=t.z+Math.sin(theta)*lean;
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
      const ang=theta+k*2.399963+(r()-.5)*.36,upper=k%3===0,reach=t.r*(upper?.40+.27*r():.59+.26*r()),x=tx+Math.cos(ang)*reach,z=tz+Math.sin(ang)*reach,y=t.b+t.h*(upper?.82+.13*r():.68+.12*r()),start=t.b+Math.max(2.39,t.h*(upper?.54+.10*r():.35+.15*r()));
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
      const width=Math.min(1.52,available/1.4,t.r*(.34+r()*.245)*(mobile?1.07:1));
      o.rotation.set((r()-.5)*2.14,-ang,.87+r()*.78,"YXZ");
      o.scale.set(width,width*(.82+r()*.32),1);
      // Anchor the painted twig's actual root UV to its supporting limb.
      // The UV origin for the unflipped DataTexture is the lower left.
      d.set(30/TREE_TEXTURE_SIZE-.5,219/TREE_TEXTURE_SIZE-.5,0).multiply(o.scale).applyQuaternion(o.quaternion);
      o.position.set(c.x,c.y,c.z).sub(d);o.updateMatrix();leaves.setMatrixAt(li,o.matrix);
      const shade=.71+.34*r()+.16*(c.y-t.b)/t.h;
      leaves.setColorAt(li++,leafTint(tint,t.seed,shade,t.code));
    }
  }
  (leaves.geometry.getAttribute("position") as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
  group.userData.swayPhase=trees[0].theta;
  for(const mesh of [wood,leaves]){mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();}
  wood.name="Nearby textured woody limbs";leaves.name="Nearby alpha-tested leaf sprays";group.add(wood,leaves);
}
/** Move only the tip corners of the shared sprig. The transform of each
 * branch carries this bend into a different direction. A four-vertex upload
 * animates the entire close batch and works on WebGPU and WebGL alike. */
export function animateCanopy(group:THREE.Object3D|undefined,seconds:number,rain=0,reducedMotion=false){
  const phase=group?.userData.swayPhase;
  if(phase===undefined||!group||!Number.isFinite(seconds+rain))return;
  const leaves=group.children[1] as THREE.InstancedMesh;
  const p=leaves.geometry.getAttribute("position");
  const sway=reducedMotion?0:(.024+.024*rain)*(Math.sin(seconds*1.7+phase)+.36*Math.sin(seconds*3.7));
  if(p.getZ(3)===sway)return;
  p.setZ(1,sway*.38);p.setZ(2,sway*.62);p.setZ(3,sway);p.needsUpdate=true;
}
export function treeDetailBudget(mobile:boolean){return {trees:mobile?180:320,nearTrees:mobile?12:24,farBranches:mobile?1:2,nearBranches:mobile?4:6,nearRadius:77};}
export function buildTreeDetail(tile:Tile,m:CityMaterials,mobile:boolean,height:(x:number,z:number)=>number,focus:Focus={x:TILE/2,z:TILE/2},realistic=false,space?:LocalClearance){
  const g=new THREE.Group();g.name="Surveyed street trees: approximate organic crown and branch detail";
  const budget=treeDetailBudget(mobile),detail=realisticTreeBudget(mobile);
  const codes=treeHabits(tile),blocked=blockedStems(tile);
  const selected=tile.trees.map((row,index)=>({row,index,d:(row[0]/10-focus.x)**2+(row[1]/10-focus.z)**2}))
    .sort((a,b)=>a.d-b.d||a.index-b.index).slice(0,budget.trees);
  const close:Tree[]=[],near:Tree[]=[],far:Tree[]=[];
  let pruned=0;
  for(const {row:[px,pz,dbh],index,d} of selected){
    if(blocked.includes(index))continue;
    const x=px/10,z=pz/10,b=height(x,z),seed=treeSeed(px,pz,tile.id);
    if(!Number.isFinite(x+z+b))continue;
    const t:Tree={x,z,b,seed,code:codes[index],...treeForm(dbh,seed,codes[index])};
    if(space){
      // The whole spray envelope is conservative in plan. Shorten only
      // illustrative growth when the surveyed stem fits beside a building.
      const radius=t.r;
      const clear=space.overhead??space.free;
      while(t.r>.24&&!clear(x,z,t.r*1.53))t.r*=.75;
      if(t.r!==radius)pruned++;
      if(!space.reserve("tree",x,z,Math.max(.24,t.trunk+.08)))continue;
    }
    if(realistic&&m.closeFoliage&&m.closeBark&&d<=detail.radius**2&&close.length<detail.trees)close.push(t);
    else if(d<=budget.nearRadius**2&&near.length<budget.nearTrees)near.push(t);
    else far.push(t);
  }
  g.userData.census={close:close.length,near:near.length,far:far.length,pruned,skipped:selected.length-close.length-near.length-far.length};
  buildCloseTrees(g,close,m,mobile);
  if(!near.length&&!far.length)return g;
  const woodyCount=far.length*(1+budget.farBranches)+near.length*(1+budget.nearBranches);
  const trunks=new THREE.InstancedMesh(new THREE.CylinderGeometry(.54,1,1,mobile?5:7),m.trunk,woodyCount);
  const crowns=far.length?new THREE.InstancedMesh(crownGeometry(false,mobile),m.closeFoliage??m.foliage,far.length):null;
  const nearCrowns=near.length?new THREE.InstancedMesh(crownGeometry(true,mobile),m.closeFoliage??m.foliage,near.length):null;
  const o=new THREE.Object3D(),up=new THREE.Vector3(0,1,0),a=new THREE.Vector3(),b=new THREE.Vector3(),dir=new THREE.Vector3();const tint=new THREE.Color();let wi=0;
  const woody=(x1:number,y1:number,z1:number,x2:number,y2:number,z2:number,r:number,shade:number)=>{
    a.set(x1,y1,z1);b.set(x2,y2,z2);dir.copy(b).sub(a);const length=dir.length();o.position.copy(a).add(b).multiplyScalar(.5);o.quaternion.setFromUnitVectors(up,dir.normalize());o.scale.set(r,length,r);o.updateMatrix();trunks.setMatrixAt(wi,o.matrix);trunks.setColorAt(wi++,tint.setScalar(shade));
  };
  for(const [batch,mesh,branches] of [[near,nearCrowns,budget.nearBranches],[far,crowns,budget.farBranches]] as const){
    if(!mesh)continue;
    for(const [index,t] of batch.entries()){
      const r=rng(t.seed),{theta,trunk}=t;
      woody(t.x,t.b,t.z,t.x,t.b+t.h*.77,t.z,trunk,.65+r()*.21);
      for(let i=0;i<branches;i++){
        const a=theta+i*Math.PI*2/branches+(r()-.5)*.5,reach=t.r*(.51+r()*.26);
        const start=Math.max(2.39,t.h*(.36+r()*.14));
        woody(t.x,t.b+start,t.z,t.x+Math.cos(a)*reach,t.b+t.h*(.67+r()*.18),t.z+Math.sin(a)*reach,trunk*(.22+r()*.13),.57+r()*.17);
      }
      o.position.set(t.x,t.b+t.h*.78,t.z);o.rotation.set(0,theta,0);
      o.scale.set(t.r,t.h*.28,t.r);o.updateMatrix();mesh.setMatrixAt(index,o.matrix);
      mesh.setColorAt(index,leafTint(tint,t.seed,1,t.code));
    }
  }
  for(const [mesh,name] of [[trunks,"Surveyed trunks and tapered branches"],[crowns,"Perforated distance canopy"],[nearCrowns,"Nearby cutout crown clusters"]] as const){
    if(!mesh)continue;mesh.name=name;mesh.instanceMatrix.needsUpdate=true;if(mesh.instanceColor)mesh.instanceColor.needsUpdate=true;mesh.computeBoundingSphere();g.add(mesh);
  }
  return g;
}
