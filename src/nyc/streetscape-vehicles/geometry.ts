import * as THREE from "three";
import {mergeGeometries} from "three/addons/utils/BufferGeometryUtils.js";
import {spec,wheelAnchors,type Kind,type LOD} from "./recipes.ts";
export const slots=["paint","rubber","metal","glass","trim","lamp"] as const;
export type Slot=typeof slots[number];
export type Parts=Partial<Record<Slot,THREE.BufferGeometry>>;
type V=[number,number,number];
const tones:Record<Slot,number>={paint:0xffffff,rubber:0x252525,metal:0xa6a9a8,glass:0x344652,trim:0x34383a,lamp:0xc5cbd0};
function prepared(g:THREE.BufferGeometry,color:number){
 const out=g.index?g.toNonIndexed():g;if(out!==g)g.dispose();
 out.deleteAttribute("uv");const rgb=new THREE.Color(color),c=new Float32Array(out.attributes.position.count*3);
 for(let i=0;i<c.length;i+=3){c[i]=rgb.r;c[i+1]=rgb.g;c[i+2]=rgb.b}out.setAttribute("color",new THREE.BufferAttribute(c,3));return out;
}
function loft(rings:V[][]){
 const pos:number[]=[];const tri=(a:V,b:V,c:V)=>pos.push(...a,...b,...c);
 const n=rings[0].length;
 for(let i=1;i<rings.length;i++)for(let k=0;k<n;k++){const j=(k+1)%n,a=rings[i-1][k],b=rings[i-1][j],c=rings[i][j],d=rings[i][k];tri(a,b,c);tri(a,c,d)}
 for(let k=1;k<n-1;k++){tri(rings[0][0],rings[0][k+1],rings[0][k]);const r=rings.at(-1)!;tri(r[0],r[k],r[k+1])}
 const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.computeVertexNormals();return g;
}
// Ring order clockwise as seen looking toward +Z; section positions increase
// along +Z, with closed outward triangle winding.
const section=(z:number,w:number,lo:number,hi:number,bevel:number):V[]=>[
 [-w+bevel,lo,z],[w-bevel,lo,z],[w,lo+bevel,z],[w,hi-bevel,z],[w-bevel,hi,z],[-w+bevel,hi,z],[-w,hi-bevel,z],[-w,lo+bevel,z]
];
export function vehicleGeometry(kind:Kind,lod:LOD):Parts{
 const d=spec(kind),near=lod==="near",parts=new Map<Slot,THREE.BufferGeometry[]>(),half=d.length/2,w=d.width/2;
 const put=(slot:Slot,g:THREE.BufferGeometry,color=tones[slot])=>{const a=parts.get(slot)??[];a.push(prepared(g,color));parts.set(slot,a)};
 const box=(slot:Slot,x:number,y:number,z:number,W:number,H:number,L:number,color?:number)=>{const g=new THREE.BoxGeometry(W,H,L);g.translate(x,y,z);put(slot,g,color)};
 const bodyZ=new Set([-half,-half+.16,-half+.40,0,half-.40,half-.16,half]);
 for(const a of [-d.wheelbase/2,d.wheelbase/2])for(let i=0;i<=(near?6:4);i++)bodyZ.add(a+Math.cos(i*Math.PI/(near?6:4))*(d.radius+.065));
 const body=[...bodyZ].filter(z=>z>=-half&&z<=half).sort((a,b)=>a-b).map(z=>{
  const dist=Math.min(Math.abs(z-d.wheelbase/2),Math.abs(z+d.wheelbase/2)),arch=d.radius+.065;
  const bottom=dist<arch?Math.max(.24,d.radius+Math.sqrt(Math.max(0,arch*arch-dist*dist))+.02):.24;
  const taper=Math.min(1,(half-Math.abs(z))/.35+.81),deck=d.deck-(1-taper)*.12;
  return section(z,w*taper,Math.min(bottom,deck-.16),deck,.07);
 });
 put("paint",loft(body));
 // Opaque, probe-reflecting glazing preserves the single shared batch.
 const commercial=kind==="van"||kind==="delivery",cargo=kind==="delivery";
 const rear=cargo?half*.24:-half*(commercial?.76:.60),front=half*(commercial?.64:.44),back=cargo?half*.02:rear;
 const roof=d.height-(kind==="taxi"?.16:.045),lo=d.deck-.015;
 const canopy=[
  section(back,w*.89,lo,lo+.10,.045),
  section(back+(front-back)*.16,w*.78,lo,roof-.12,.055),
  section(back+(front-back)*.24,w*.76,lo,roof,.055),
  section(front-(front-back)*.25,w*.75,lo,roof,.055),
  section(front,w*.90,lo,lo+.12,.045)
 ];
 put("glass",loft(canopy));
 const capL=(front-back)*.57;
 box("paint",0,roof-.018,(front+back)/2-(front-back)*.035,w*1.44,.040,capL);
 for(const side of [-1,1]){
  const x=side*w*.79;
  box("trim",x,(roof+lo)/2,(front+back)/2,.039,Math.max(.12,roof-lo-.06),.06);
  if(near&&commercial)box("trim",x,(roof+lo)/2,back+(front-back)*.32,.032,Math.max(.12,roof-lo-.07),.05);
  box("trim",side*w*.97,d.deck-.045,0,.027,.036,d.length*.67);
  box("metal",side*w*.95,d.deck-.12,-half*.03,.025,.03,.17);
  if(near){
   box("paint",side*w*.97,lo+.16,front-.14,.065,.10,.18);
   box("metal",side*w*.97,lo+.16,front-.234,.056,.074,.012);
   box("trim",side*(w+.002),d.deck*.59,half*.055,.012,d.deck*.53,.014);
   box("metal",side*(w+.008),d.deck-.147,half*.134,.026,.024,.133);
  }
 }
 if(cargo){
  const cargoRear=-half+.13,cargoFront=back-.05;
  put("paint",loft([section(cargoRear,w*.96,.48,d.height,.065),section(cargoRear+.08,w*.98,.48,d.height,.065),section(cargoFront,w*.98,.48,d.height,.065)]));
  for(const x of [-w*.45,w*.45])box("trim",x,(d.height+.50)/2,cargoRear-.027,.034,d.height-.57,.035);
  box("metal",0,.39,cargoRear-.045,d.width*.78,.13,.12);
 }
 for(const a of wheelAnchors(d)){
  const n=near?16:8,tire=new THREE.CylinderGeometry(d.radius,d.radius,d.tire,n,1);
  tire.rotateZ(Math.PI/2);tire.translate(a.x,d.radius,a.z);put("rubber",tire);
  const sign=Math.sign(a.x),rim=new THREE.CylinderGeometry(d.radius*.60,d.radius*.60,.026,n,1);
  rim.rotateZ(Math.PI/2);rim.translate(a.x+sign*(d.tire/2+.004),d.radius,a.z);put("metal",rim,near?0x55595a:tones.metal);
  if(near)for(let i=0;i<3;i++){
   const spoke=new THREE.BoxGeometry(.013,.035,d.radius*.98);
   spoke.rotateX(i*Math.PI/3);spoke.translate(a.x+sign*(d.tire/2+.022),d.radius,a.z);
   put("metal",spoke,0xd5d9d7);
  }
  if(near){const hub=new THREE.CylinderGeometry(d.radius*.19,d.radius*.19,.037,8,1);
   hub.rotateZ(Math.PI/2);hub.translate(a.x+sign*(d.tire/2+.02),d.radius,a.z);put("trim",hub)}
 }
 for(const side of [-1,1]){
  box("lamp",side*w*.70,d.deck-.17,half-.045,w*.28,.105,.075,0xb9c6ce);
  box("lamp",side*w*.77,d.deck-.16,-half+.045,w*.23,.12,.075,0x983a35);
 }
 box("trim",0,.39,half-.045,d.width*.83,.13,.075);
 box("trim",0,.39,-half+.045,d.width*.83,.13,.075);
 box("trim",0,d.deck-.23,half-.04,d.width*.32,.12,.072);
 if(kind==="taxi")box("lamp",0,d.height-.067,0,.31,.134,.19,0xe9dcae);
 const out:Parts={};
 for(const [slot,a] of parts){const g=mergeGeometries(a,false);if(!g)throw Error("Vehicle mesh attributes incompatible");out[slot]=g;for(const g of a)g.dispose()}
 return out;
}
