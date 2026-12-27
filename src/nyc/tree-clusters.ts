import {habit} from "./tree-habit.ts";
import * as THREE from "three";
import {treeRandom} from "./tree-appearance.ts";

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
export function leafTint(out:THREE.Color,seed:number,shade=1,code=""){
  const [r,g,b]=fall[(seed%4?habit(code)?.[2]:undefined)??(seed>>>16)%fall.length];
  return out.setRGB(r*shade,g*shade,b*shade);
}

/** A reusable perforated volume assembled from individual cutout sprays in
 * tree-local metres normalised by crown spread and height. A single instance
 * represents one tree. No camera-facing plane or opaque central shell. */
export function crownGeometry(near:boolean,mobile:boolean){
  const random=treeRandom(near?8593:9937);
  const n=near?(mobile?46:72):(mobile?16:22);
  const p:number[]=[],uv:number[]=[],index:number[]=[];
  const axis=new THREE.Vector3(),rotation=new THREE.Euler();
  for(let i=0;i<n;i++){
    const a=i*2.399963+(random()-.5)*.58;
    const y=(random()-.46)*1.53,reach=(.36+.54*random())*Math.sqrt(1-y*y);
    const x=Math.cos(a)*reach,z=Math.sin(a)*reach;
    const width=(near?.46:.72)*(.79+random()*.47);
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
