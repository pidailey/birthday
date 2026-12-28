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
// Share vertices across side panels so specular highlights follow the
// curved body rather than each triangular face. End caps deliberately use
// separate vertices to retain a real shut-line at the bumpers.
function loft(rings:V[][]){
 const n=rings[0].length,pos=rings.flat(2),idx:number[]=[];
 for(let i=1;i<rings.length;i++)for(let k=0;k<n;k++){
  const j=(k+1)%n,a=(i-1)*n+k,b=(i-1)*n+j,c=i*n+j,d=i*n+k;idx.push(a,b,c,a,c,d);
 }
 for(const [ring,front] of [[rings[0],false],[rings.at(-1)!,true]] as const){
  const start=pos.length/3;pos.push(...ring.flat());
  for(let k=1;k<n-1;k++)idx.push(start,start+(front?k:k+1),start+(front?k+1:k));
 }
 const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute(pos,3));g.setIndex(idx);g.computeVertexNormals();return g;
}
// Ring order clockwise as seen looking toward +Z; section positions increase
// along +Z, with closed outward triangle winding.
const section=(z:number,w:number,lo:number,hi:number,bevel:number):V[]=>[
 [-w+bevel,lo,z],[w-bevel,lo,z],[w,lo+bevel,z],[w,hi-bevel,z],[w-bevel,hi,z],[-w+bevel,hi,z],[-w,hi-bevel,z],[-w,lo+bevel,z]
];
export function vehicleGeometry(kind:Kind,lod:LOD):Parts{
 const d=spec(kind),near=lod==="near",parts=new Map<Slot,THREE.BufferGeometry[]>(),half=d.length/2,w=d.width/2;
 const put=(slot:Slot,g:THREE.BufferGeometry,color=tones[slot])=>{const a=parts.get(slot)??[];a.push(prepared(g,color));parts.set(slot,a)};
 const flat=(slot:Slot,vertices:V[],color:number)=>{
  const g=new THREE.BufferGeometry();g.setAttribute("position",new THREE.Float32BufferAttribute([...vertices[0],...vertices[1],...vertices[2],...vertices[0],...vertices[2],...vertices[3]],3));g.computeVertexNormals();put(slot,g,color);
 };
 const stripe=(side:number,z:number,y:number,width:number,height:number,color:number)=>{
  // Side graphics, such as a window seam, lie against the loft. Return
  // wound exterior faces on both sides without adding a box's hidden faces.
  const x=side*(w+.005),p:V[]=[[x,y-height/2,z-width/2],[x,y+height/2,z-width/2],[x,y+height/2,z+width/2],[x,y-height/2,z+width/2]];
  flat("trim",side>0?p:p.reverse(),color);
 };
 const box=(slot:Slot,x:number,y:number,z:number,W:number,H:number,L:number,color?:number)=>{const g=new THREE.BoxGeometry(W,H,L);g.translate(x,y,z);put(slot,g,color)};
 const bodyZ=new Set([-half,-half+.16,-half+.40,0,half-.40,half-.16,half]);
 for(const a of [-d.wheelbase/2,d.wheelbase/2])for(let i=0;i<=(near?6:4);i++)bodyZ.add(a+Math.cos(i*Math.PI/(near?6:4))*(d.radius+.065));
 const body=[...bodyZ].filter(z=>z>=-half&&z<=half).sort((a,b)=>a-b).map(z=>{
  const dist=Math.min(Math.abs(z-d.wheelbase/2),Math.abs(z+d.wheelbase/2)),arch=d.radius+.065;
  const bottom=dist<arch?Math.max(.24,d.radius+Math.sqrt(Math.max(0,arch*arch-dist*dist))+.02):.24;
  const nose=z>0,overhang=half-Math.abs(z);
  const taper=Math.min(1,overhang/.40+(nose?.79:.86));
  const slope=kind==="compact"||kind==="taxi"?.085:kind==="suv"?.055:.028;
  const deck=d.deck-slope*Math.pow(Math.max(0,(Math.abs(z)-half*.58)/(half*.42)),1.6);
  return section(z,w*taper,Math.min(bottom,deck-.16),deck,.085);
 });
 put("paint",loft(body));
 // Opaque, probe-reflecting glazing preserves the single shared batch.
 const commercial=kind==="van"||kind==="delivery",cargo=kind==="delivery";
 const rear=cargo?half*.24:-half*(commercial?.76:.60),front=half*(commercial?.64:.44),back=cargo?half*.02:rear;
 const roof=d.height-(kind==="taxi"?.16:.045),lo=d.deck-.015;
 const cabinLength=front-back;
 const canopy=[
  section(back,w*.89,lo,lo+.10,.045),
  section(back+cabinLength*(commercial?.10:.18),w*.82,lo,roof-.13,.055),
  section(back+cabinLength*(commercial?.15:.26),w*.77,lo,roof,.055),
  section(front-cabinLength*(commercial?.12:.30),w*.76,lo,roof,.055),
  section(front,w*.90,lo,lo+.12,.045)
 ];
 put("glass",loft(canopy));
 // Roof and painted pillars follow the measured cabin contour; shading
 // discloses shape instead of reading as a floating rectangular lid.
 const roofStart=back+cabinLength*(commercial?.15:.26),roofEnd=front-cabinLength*(commercial?.12:.30);
 box("paint",0,roof-.019,(roofStart+roofEnd)/2,w*1.46,.038,roofEnd-roofStart);
 for(const side of [-1,1]){
  const pillar=(at:number,width:number)=>{
   const z=back+cabinLength*at,x0=side*(w*.779+.005),x1=side*(w*.773+.005);
   // Cabin side profile bevels 5.5cm at the top and bottom, leaving a
   // continuous glazing surface; the near B-pillar aligns with this plane.
   const p:V[]=[[x0,lo+.057,z-width/2],[x1,roof-.058,z-width/2],[x1,roof-.058,z+width/2],[x0,lo+.057,z+width/2]];
   flat("trim",side>0?p:p.reverse(),0x26282a);
  };
  pillar(.53,.064);
  if(near&&commercial)pillar(.30,.048);
  box("trim",side*w*.97,d.deck-.045,0,.027,.036,d.length*.67);
  box("metal",side*w*.95,d.deck-.12,-half*.03,.025,.03,.17);
  if(near){
   box("paint",side*w*.97,lo+.16,front-.14,.065,.10,.18);
   box("metal",side*w*.97,lo+.16,front-.234,.056,.074,.012);
   stripe(side,half*.03,d.deck*.67,.013,d.deck*.46,0x34393a);
   stripe(side,half*.14,d.deck-.13,.13,.018,0x9da3a3);
   stripe(side,-half*.30,d.deck*.66,.013,d.deck*.35,0x35393a);
  }
 }
 if(cargo){
  const cargoRear=-half+.13,cargoFront=back-.05;
  put("paint",loft([section(cargoRear,w*.96,.48,d.height,.065),section(cargoRear+.08,w*.98,.48,d.height,.065),section(cargoFront,w*.98,.48,d.height,.065)]));
  for(const x of [-w*.45,w*.45])box("trim",x,(d.height+.50)/2,cargoRear-.027,.034,d.height-.57,.035);
  box("metal",0,.39,cargoRear-.045,d.width*.78,.13,.12);
 }
 for(const a of wheelAnchors(d)){
  const n=near?12:8;
  // Rounded tyre shoulders and recessed rim, preserving all four exact
  // contact points and the existing metric collider envelope.
  const tyreProfile=[[-d.tire*.5,d.radius*.57],[-d.tire*.5,d.radius*.92],[-d.tire*.37,d.radius],[d.tire*.37,d.radius],[d.tire*.5,d.radius*.92],[d.tire*.5,d.radius*.57]];
  const tire=near?new THREE.LatheGeometry(tyreProfile.map(([y,r])=>new THREE.Vector2(r,y)),12):new THREE.CylinderGeometry(d.radius,d.radius,d.tire,n,1);
  tire.rotateZ(Math.PI/2);tire.translate(a.x,d.radius,a.z);put("rubber",tire);
  const sign=Math.sign(a.x),rim=new THREE.CircleGeometry(d.radius*.60,n);
  rim.rotateY(sign*Math.PI/2);rim.translate(a.x+sign*(d.tire/2+.014),d.radius,a.z);put("metal",rim,near?0x55595a:tones.metal);
  if(near)for(let i=0;i<5;i++){
   const angle=i*Math.PI*2/5,c=Math.cos(angle),s=Math.sin(angle),x=a.x+sign*(d.tire/2+.022);
   const v=(r:number,h:number):V=>[x,d.radius+c*r-s*h,a.z+s*r+c*h];
   const points=[v(.02,-.022),v(d.radius*.54,-.015),v(d.radius*.55,.015),v(.02,.022)];
   flat("metal",sign>0?points:points.reverse(),0xd5d9d7);
  }
  if(near){const hub=new THREE.CylinderGeometry(d.radius*.19,d.radius*.19,.037,8,1);
   hub.rotateZ(Math.PI/2);hub.translate(a.x+sign*(d.tire/2+.02),d.radius,a.z);put("trim",hub)}
 }
 // The former boxes ended inside the solid deck. Place the visible
 // faces outside the cap and inside the existing clearance envelope.
 function fascia(slot:Slot,side:number,x:number,y:number,W:number,H:number,offset:number,color:number){
  const z=side*(half+offset),l=x-W/2,r=x+W/2,b=y-H/2,t=y+H/2;
  const p:V[]=[[l,b,z],[r,b,z],[r,t,z],[l,t,z]];
  flat(slot,side>0?p:p.reverse(),color);
 }
 for(const side of [-1,1]){
  fascia("trim",1,side*w*.594,d.deck-.177,w*.36,.144,.007,0x20252a);
  fascia("lamp",1,side*w*.594,d.deck-.165,w*.30,.084,.012,0xe2eaf0);
  fascia("lamp",1,side*w*.735,d.deck-.165,w*.044,.083,.014,0xea9638);
  fascia("lamp",-1,side*w*.61,d.deck-.19,w*.325,.134,.008,0xb42c2b);
  fascia("lamp",-1,side*w*.56,d.deck-.177,w*.15,.036,.012,0xf5cbb6);
  fascia("trim",side,0,.365,d.width*.79,.135,.006,0x282b2e);
  fascia("metal",side,0,.442,d.width*.76,.018,.009,0x828c93);
 }
 fascia("trim",1,0,d.deck-.237,d.width*.388,.225,.008,0x15191b);
 // Generic embossed registration plate and front intake slats use only
 // planar external faces. No real licence plate data or manufacturer mark.
 for(const side of [-1,1]){
  const z=side*(half+.016),plate:V[]=[[-.235,.385,z],[.235,.385,z],[.235,.494,z],[-.235,.494,z]];
  flat("metal",side>0?plate:plate.reverse(),0xb8b8b1);
 }
 if(near)for(let i=0;i<4;i++){
  const y=d.deck-.27+i*.024,z=half+.013;
  flat("metal",[[-w*.19,y,z],[w*.19,y,z],[w*.19,y+.006,z],[-w*.19,y+.006,z]],0x676b6c);
 }
 if(kind==="taxi")box("lamp",0,d.height-.067,0,.31,.134,.19,0xe9dcae);
 const out:Parts={};
 for(const [slot,a] of parts){const g=mergeGeometries(a,false);if(!g)throw Error("Vehicle mesh attributes incompatible");out[slot]=g;for(const g of a)g.dispose()}
 return out;
}
