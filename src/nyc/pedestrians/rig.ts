import * as THREE from "three";
import {headShape,shoeShape} from "../../human-geometry.ts";
import {clamp} from "../model.ts";

// One shared, bevelled elliptical profile for all articulated body parts.
// +Y points up, +Z points along the walk. Dimensions below are in metres.
function cloth(mobile:boolean){
 const profile=[[-.50,0],[-.49,.46],[-.465,.67],[-.42,.86],[-.35,.925],[-.17,.95],[.02,.98],[.18,1],[.31,.99],[.40,.91],[.46,.72],[.485,.43],[.50,0]];
 return new THREE.LatheGeometry(profile.map(([y,d])=>new THREE.Vector2(d*.5,y)),mobile?10:16);
}
function softDisc(){
 const g=new THREE.CircleGeometry(1,18).rotateX(-Math.PI/2);
 const colors=new Float32Array(g.attributes.position.count*4);
 colors[3]=.53;g.setAttribute("color",new THREE.BufferAttribute(colors,4));return g;
}

const coats=[0x303b4d,0x293b32,0xa76a34,0x87382e,0x505557,0x253856,0x28282c,0x526575,0x9f8e7a,0x392b43,0x677147];
const jeans=[0x303238,0x293b4b,0x576780,0x5e5952,0x23262a];
const skin=[0x7a4c3a,0xeeae87,0xac7350,0xebba95,0x885334,0xd29672];
const hair=[0x372821,0x201b1d,0x754b38,0xa78051,0x262429,0x968b81];
const knits=[0xb26546,0x697877,0x323540,0x784047,0xc6b99d,0x343c59];
export function wardrobe(seed:number){
 let n=seed;
 function random(){n=(Math.imul(n,1664525)+1013904223)>>>0;return n/4294967296}
 const pick=(a:number[])=>a[Math.floor(random()*a.length)];
 return {height:.92+.17*random(),build:.92+.16*random(),coat:pick(coats),pants:pick(jeans),skin:pick(skin),hair:pick(hair),
  knit:pick(knits),boots:random()<.67?0x292626:0xb1aaa0,beanie:random()<.28,longHair:random()<.42,pack:random()<.34,
  scarf:random()<.47,glasses:random()<.36,longCoat:random()<.38,bag:random()<.29,jacket:random()<.42};
}
type Wardrobe=ReturnType<typeof wardrobe>;
const maxParts=76;
export class PedestrianRig{
 private readonly body:THREE.InstancedMesh<THREE.LatheGeometry,THREE.MeshStandardMaterial>;
 private readonly heads:THREE.InstancedMesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
 private readonly shoes:THREE.InstancedMesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
 private headsUsed=0;
 private shoesUsed=0;
 private readonly contact:THREE.InstancedMesh<THREE.CircleGeometry,THREE.MeshBasicMaterial>;
 private readonly world=new THREE.Matrix4();
 private readonly temp=new THREE.Matrix4();
 private readonly color=new THREE.Color();
 private readonly bounds=new THREE.Box3();
 private readonly point=new THREE.Vector3();
 private readonly euler=new THREE.Euler();
 private index=0;
 private shadows=0;
 constructor(root:THREE.Object3D,capacity:number,mobile:boolean){
  const body=this.body=new THREE.InstancedMesh(cloth(mobile),new THREE.MeshStandardMaterial({roughness:.84}),capacity*maxParts);
  const contact=this.contact=new THREE.InstancedMesh(softDisc(),new THREE.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false,toneMapped:false}),capacity);
  this.heads=new THREE.InstancedMesh(headShape(mobile),new THREE.MeshStandardMaterial({roughness:.73}),capacity);
  this.shoes=new THREE.InstancedMesh(shoeShape(mobile),new THREE.MeshStandardMaterial({roughness:.66}),capacity*2);
  body.name="Pedestrians • articulated walking poses";contact.name="Pedestrians • pavement contact";
  this.heads.name="Pedestrians • anatomically profiled heads";this.shoes.name="Pedestrians • rounded instep and toe";
  for(const m of [body,this.heads,this.shoes]){
   m.receiveShadow=m.castShadow=true;m.setColorAt(0,this.color);m.instanceColor!.setUsage(THREE.DynamicDrawUsage);
  }
  for(const mesh of [body,contact,this.heads,this.shoes]){
   mesh.visible=false;mesh.count=0;mesh.boundingSphere=new THREE.Sphere();mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);root.add(mesh);
  }
 }
 private part(x:number,y:number,z:number,w:number,h:number,d:number,color:number,pitch=0,yaw=0,roll=0,mesh:THREE.InstancedMesh=this.body){
  const index=mesh===this.heads?this.headsUsed++:mesh===this.shoes?this.shoesUsed++:this.index++;
  const t=this.temp.makeRotationFromEuler(this.euler.set(pitch,yaw,roll,"YXZ")),e=t.elements;
  for(let i=0;i<3;i++){e[i]*=w;e[4+i]*=h;e[8+i]*=d}
  t.setPosition(x,y,z).premultiply(this.world);
  mesh.setMatrixAt(index,t);mesh.setColorAt(index,this.color.setHex(color));
 }
 private limb(x:number,y:number,z:number,endY:number,endZ:number,width:number,color:number){
  this.part(x,(y+endY)/2,(z+endZ)/2,width,Math.hypot(y-endY,z-endZ)+.068,width*1.07,color,Math.atan2(z-endZ,y-endY));
 }
 pose(x:number,y:number,z:number,yaw:number,c:Wardrobe,phase:number,walking:number,seconds:number,near:boolean){
  const {height:h,build:b}=c,s=Math.sin(phase),step=s*walking,hip=.942-.035*walking*Math.cos(phase*2);
  const shoulder=hip+.485+.004*Math.sin(seconds*2.1),head=shoulder+.219;
  const sway=.025*step,turn=-.13*Math.cos(phase)*walking;
  this.bounds.expandByPoint(this.point.set(x,y+.95,z));
  this.world.makeRotationY(yaw).multiply(this.temp.makeScale(h,h,h)).setPosition(x,y,z);
  this.temp.makeScale(.36,1,.53).setPosition(0,.009,0).premultiply(this.world);
  this.contact.setMatrixAt(this.shadows++,this.temp);
  this.part(sway,hip+.02,-.013,.345*b,.245,.25,c.pants);
  const hem=c.longCoat?.167:c.jacket?-.065:.023;
  this.part(sway,hip+.243-hem*.5,.014,.418*b,.595+hem,.274,c.coat,.071,turn);
  this.part(sway,shoulder-.041,.019,.467*b,.199,.25,c.coat,.05,turn);
  if(c.jacket)this.part(sway,hip+.035,.013,.365*b,.057,.261,c.knit);
  this.part(sway,shoulder+.076,.034,.135,.164,.127,c.skin);
  this.part(sway,head,.047,.177,.234,.20,c.skin,-.078,0,0,this.heads);
  this.part(sway,head+.046,.016,.19,.185,.207,c.hair,-.28);
  if(c.longHair)this.part(sway,head-.054,-.044,.205,.313,.116,c.hair,.16);
  if(c.beanie){
   this.part(sway,head+.1,.021,.206,.151,.217,c.knit,-.22);
   this.part(sway,head+.069,.026,.222,.05,.239,c.knit,-.2);
  }
  if(c.pack)this.part(sway,shoulder-.167,-.148,.31,.421,.16,0x282a30,.065,turn);
  this.part(sway,shoulder+.031,.039,.257,c.scarf?.109:.064,.23,c.scarf?c.knit:c.coat,-.084,turn);
  if(near){
   this.part(sway,head-.021,.143,.041,.058,.043,c.skin,-.36);
   this.part(sway,head-.063,.136,.048,.009,.009,0x784d42);
   this.part(sway,hip+.235,.152,.011,.506,.009,0x433932,.077);
   if(c.scarf)this.part(sway-.055,shoulder-.112,.161,.09,.304,.045,c.knit,.048,turn,-.14);
   for(const side of [-1,1]){
    // Folded jacket lapels follow the chest, not virtual decals.
    this.part(sway+side*.059,shoulder-.084,.149,.041,.172,.013,c.coat,.078,turn,side*.36);
    this.part(sway+side*.132,hip+.161,.132,.082,.012,.017,c.coat,.078,turn,side*.085);
   }
   if(!c.scarf)for(let i=0;i<3;i++)this.part(sway+.013,hip+.13+.101*i,.158,.014,.014,.012,0x403b35);
  }
  for(const side of [-1,1]){
   // The support foot moves backwards linearly relative to the hip.
   // The swing foot returns on a smooth arc. Two-link IK keeps bent knees
   // pointing forwards while each planted sole rests on the sidewalk.
   const stride=phase/(2*Math.PI)+(side===1?.5:0),u=stride-Math.floor(stride),v=clamp(2*u-1,0,1);
   const footZ=(u<.5?.324-1.296*u:-.324+.648*v*v*(3-2*v))*walking;
   const lift=.118*Math.sin(Math.PI*v)*walking,ankle=.087+lift;
   const len=Math.hypot(hip-ankle,footZ),bend=Math.sqrt(Math.max(0,.451**2-(len*.5)**2));
   const kneeY=(hip+ankle)*.5+footZ/len*bend,kneeZ=footZ*.5+(hip-ankle)/len*bend;
   const leg=side*.097*b;
   this.limb(leg,hip,0,kneeY,kneeZ,.164*b,c.pants);
   this.limb(leg,kneeY,kneeZ,ankle,footZ,.127*b,c.pants);
   this.part(leg,lift+.057,footZ+.051,.121,.108,.259,c.boots,0,0,0,this.shoes);
   if(near)this.part(leg,lift+.015,footZ+.049,.126,.029,.263,0x2e2d30);
   const arm=sway+side*.225*b,elbowZ=.02-side*(.22*turn-.146*Math.cos(phase)*walking);
   const wristZ=elbowZ+.084+side*.069*Math.cos(phase)*walking;
   const elbowY=shoulder-.279+.039*Math.abs(step),handY=elbowY-.257+(wristZ-elbowZ)*.24;
   this.limb(arm,shoulder-.021,.025-side*.20*turn,elbowY,elbowZ,.139*b,c.coat);
   this.limb(arm,elbowY,elbowZ,handY,wristZ,.108*b,c.coat);
   this.part(arm,handY-.056,wristZ+.018,.072,.134,.077,c.skin,-.21);
   if(side===1&&c.bag&&!c.pack){
    // A cloth shopping tote below the hand, kept inside the walking capsule.
    const by=handY-.237,bz=wristZ+.018;
    this.part(arm,by,bz,.134,.247,.180,c.knit,.11*step);
    if(near)this.part(arm,by+.136,bz,.057,.090,.071,0x5e5447);
   }
   if(near){
    this.part(sway+side*.083,head-.019,.039,.029,.063,.038,c.skin);
    this.part(sway+side*.083,head-.018,.052,.014,.035,.021,c.skin,-.18);
    this.part(sway+side*.036,head+.002,.139,.026,.014,.013,0xe3d6c6);
    this.part(sway+side*.036,head+.002,.146,c.glasses?.054:.010,c.glasses?.033:.010,.008,0x332727);
    this.part(sway+side*.037,head+.026,.137,.037,.007,.009,c.hair,.05,0,side*.09);
    // Distinct cuff, wrist and thumb improve the articulated silhouette.
    this.part(arm,handY+.018,wristZ,.110*b,.046,.112*b,c.coat,-.18);
    this.part(arm-side*.027,handY-.044,wristZ+.041,.025,.069,.032,c.skin,-.37,0,side*.23);
    if(c.pack)this.part(sway+side*.137,shoulder-.098,.107,.053,.305,.046,0x35383c,.066);
   }
  }
 }
 flush(){
  this.body.count=this.index;this.contact.count=this.shadows;this.heads.count=this.headsUsed;this.shoes.count=this.shoesUsed;
  for(const m of [this.body,this.contact,this.heads,this.shoes]){
   m.visible=m.count>0;if(!m.visible)continue;
   m.instanceMatrix.clearUpdateRanges();m.instanceMatrix.addUpdateRange(0,m.count*16);m.instanceMatrix.needsUpdate=true;
   // One conservative extent per walker instead of transforming and
   // merging a bounding sphere per limb and accessory on every frame.
   this.bounds.getBoundingSphere(m.boundingSphere!);m.boundingSphere!.radius+=1.45;
  }
  for(const m of [this.body,this.heads,this.shoes])if(m.count){
   const color=m.instanceColor!;color.clearUpdateRanges();color.addUpdateRange(0,m.count*3);color.needsUpdate=true;
  }
  this.index=0;this.shadows=0;this.headsUsed=0;this.shoesUsed=0;this.bounds.makeEmpty();
 }
 stats(){const meshes=[this.body,this.contact,this.heads,this.shoes];return {pedestrians:this.contact.count,pedestrianDraws:meshes.filter(m=>m.count>0).length,
  pedestrianTriangles:meshes.reduce((n,m)=>n+m.geometry.index!.count*m.count/3,0)}}
 dispose(){for(const m of [this.body,this.contact,this.heads,this.shoes]){m.removeFromParent();m.dispose();m.geometry.dispose();m.material.dispose()}}
}
