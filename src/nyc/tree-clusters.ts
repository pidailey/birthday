import {habit} from "./tree-habit.ts";
import * as THREE from "three";
import {SPRIG_ROOT,treeRandom} from "./tree-appearance.ts";

/** Illustrative early fall. Keep the same height, colour and branch orientation
 * at every level using the survey key, including unsorted coarse batches. */
export function treeSeed(x:number,z:number,id:string){
  let s=Math.imul(x|0,73856093)^Math.imul(z|0,19349663);
  for(const c of id)s=Math.imul(s^c.charCodeAt(0),16777619);
  return s>>>0;
}
export function treeForm(dbh:number,seed:number,code=""){
  const profile=habit(code);
  const d=Number.isFinite(dbh)?Math.max(0,dbh):0,spread=(seed%31)/30;
  return {h:Math.min(14,Math.max(4.4,3.1+d*.27))*(1.08-spread*.12)*(profile?.[1]??1),
    r:Math.min(5.3,Math.max(1.38,1+d*.12))*(.86+spread*.22)*(profile?.[0]??1),
    trunk:Math.min(.48,Math.max(.055,d*.0127)),theta:((seed>>>8)%180)*Math.PI/90};
}
// Multipliers in linear space against the original green leaf albedo. A small
// number of copper and golden crowns amidst muted olives, without per-tree maps.
const fall=[
  [1.08,.92,.82],[1.54,1.04,.76],[2.16,1.16,.77],[3.13,1.03,.58],
  [3.78,1.18,.79],[2.82,.69,.57],[2.33,.59,.58],[.97,.89,.88],
];
// Crown density remains stable between distance tiers; the early-autumn
// bare tips are illustrative, not measured health/season phenology.
export function foliageSize(seed:number,code=""){
  const phase=((seed>>>19)%101)/100;
  return (code==="C"?.9:code==="Q"?.86:.71)+phase*.22;
}
export function leafTint(out:THREE.Color,seed:number,shade=1,code=""){
  const [r,g,b]=fall[(seed%4?habit(code)?.[2]:undefined)??(seed>>>16)%fall.length];
  return out.setRGB(r*shade,g*shade,b*shade);
}

/** A reusable perforated volume assembled from individual cutout sprays in
 * tree-local metres normalised by crown spread and height. A single instance
 * represents one tree. No camera-facing plane or opaque central shell. */
export function crownGeometry(near:boolean,mobile:boolean,background=false){
  const random=treeRandom(near?8593:9937);
  const n=background?(mobile?6:10):near?(mobile?46:72):(mobile?16:22);
  const p:number[]=[],uv:number[]=[],index:number[]=[];
  const axis=new THREE.Vector3(),rotation=new THREE.Euler();
  for(let i=0;i<n;i++){
    const a=i*2.399963+(random()-.5)*.58;
    const y=(random()-.46)*1.53,reach=(.36+.54*random())*Math.sqrt(1-y*y);
    const x=Math.cos(a)*reach,z=Math.sin(a)*reach;
    const width=(background?1.03:near?.46:.72)*(.79+random()*.47);
    rotation.set((random()-.5)*2.34,a+random()*1.7,(random()-.5)*2.3);
    for(const [u,v] of [[0,0],[1,0],[0,1],[1,1]]){
      axis.set((u-.5)*width,(v-.5)*width,0).applyEuler(rotation);
      p.push(x+axis.x,y+axis.y,z+axis.z);
      uv.push(u,v);
    }
    const j=i*4;index.push(j,j+1,j+2,j+1,j+3,j+2);
  }
  const geometry=new THREE.BufferGeometry();
  geometry.setAttribute("position",new THREE.Float32BufferAttribute(p,3));
  geometry.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));
  geometry.setIndex(index);geometry.computeVertexNormals();geometry.computeBoundingSphere();
  return geometry;
}


/** Small shared folded spray surface. The physical twig root is an exact
 * mesh vertex, not a UV location between four independently waving corners.
 * A modest longitudinal bend and transverse cup expose different surface
 * normals to physical lighting while retaining fine alpha-tested foliage.
 * All instances reuse the same 12 triangles and bounded vertex upload. */
export function foldedSprigGeometry(){
 const us=[0,SPRIG_ROOT.u,.56,1],vs=[0,SPRIG_ROOT.v,1],p:number[]=[],uv:number[]=[],idx:number[]=[],rest:number[]=[],bend:number[]=[];
 for(const v of vs)for(const u of us){
  const dx=u-SPRIG_ROOT.u,dy=v-SPRIG_ROOT.v,along=(dx-dy)*Math.SQRT1_2,across=(dx+dy)*Math.SQRT1_2;
  const z=.05*Math.sin(along*Math.PI*.72)+.065*across*across;
  p.push(u-.5,v-.5,z);uv.push(u,v);rest.push(z);bend.push((dx*dx+dy*dy)*.85);
 }
 for(let y=0;y<vs.length-1;y++)for(let x=0;x<us.length-1;x++){
  const i=y*us.length+x;idx.push(i,i+1,i+us.length,i+1,i+us.length+1,i+us.length);
 }
 const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(p,3).setUsage(THREE.DynamicDrawUsage));g.setAttribute("uv",new THREE.Float32BufferAttribute(uv,2));g.setIndex(idx);g.computeVertexNormals();
 (g.getAttribute("normal") as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);g.computeBoundingSphere();g.boundingSphere!.radius+=.1;
 g.userData.sprig={root:us.length+1,rest,bend,last:0};return g;
}
export function flexSprig(g:THREE.BufferGeometry,sway:number){
 const data=g.userData.sprig as {root:number;rest:number[];bend:number[];last:number}|undefined;
 if(!data||!Number.isFinite(sway)||data.last===sway)return;
 data.last=sway;const p=g.getAttribute("position");
 for(let i=0;i<p.count;i++)p.setZ(i,data.rest[i]+data.bend[i]*sway);
 p.needsUpdate=true;g.computeVertexNormals();
}
