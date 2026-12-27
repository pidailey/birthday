/** Original illustrative street furniture in metres, local Y-up, ground y=0.
 * Local +X follows curb; +Z faces roadway. Never a survey or collision asset.
 * A renderer can batch on surface/shape/radial geometry and transform each part.
 */
export type Vec3=readonly [number,number,number];
export type FurnitureKind="signal"|"sign"|"hydrant"|"bin"|"bench"|"bollard"|"streetlight";
export type FurnitureLOD="near"|"medium";
export type Surface="paint"|"steel"|"castIron"|"wood"|"rubber"|"lens";
export type FurniturePart=
 | {shape:"box";center:Vec3;size:Vec3;surface:Surface;color:number}
 | {shape:"tube";from:Vec3;to:Vec3;bottom:number;top:number;sides:number;surface:Surface;color:number};
export type FurnitureBounds={min:Vec3;max:Vec3};
export type FurnitureRecipe={kind:FurnitureKind;lod:FurnitureLOD;parts:readonly FurniturePart[];triangles:number;footprint:{x:number;z:number};height:number;envelope:FurnitureBounds};
export const FURNITURE_KINDS:readonly FurnitureKind[]=["signal","sign","hydrant","bin","bench","bollard","streetlight"];
export const FURNITURE_PALETTE:Readonly<Record<Surface,{roughness:number;metalness:number}>>={
 paint:{roughness:.73,metalness:.08},steel:{roughness:.43,metalness:.64},castIron:{roughness:.76,metalness:.29},wood:{roughness:.86,metalness:0},rubber:{roughness:.95,metalness:0},lens:{roughness:.24,metalness:.06}
};
const p=(x:number,y:number,z:number):Vec3=>[x,y,z];
const choose=<T>(v:readonly T[],seed:number):T=>v[(seed>>>0)%v.length];
/** Upper bound for capped tube with two caps and rectangular box. */
export function furnitureTriangles(parts:readonly FurniturePart[]){return parts.reduce((n,v)=>n+(v.shape==="box"?12:v.sides*4),0)}
/** Conservative exact AABB of each capped tapered primitive, including
 * projecting signal arms and luminaire. Ground footprint alone is NOT a
 * placement gate; integration must check the transformed full envelope and
 * ground/sidewalk eligibility. It must not generate collidable geometry. */
export function furnitureEnvelope(parts:readonly FurniturePart[]):FurnitureBounds{
 const min=[Infinity,Infinity,Infinity],max=[-Infinity,-Infinity,-Infinity];
 for(const part of parts){
  if(part.shape==="box"){for(let i=0;i<3;i++){min[i]=Math.min(min[i],part.center[i]-part.size[i]/2);max[i]=Math.max(max[i],part.center[i]+part.size[i]/2)}}
  else{
   const d=part.to.map((v,i)=>v-part.from[i]),len=Math.hypot(...d);
   if(!len)continue;
   for(let i=0;i<3;i++){
    const k=Math.sqrt(Math.max(0,1-(d[i]/len)**2));
    min[i]=Math.min(min[i],part.from[i]-part.bottom*k,part.to[i]-part.top*k);
    max[i]=Math.max(max[i],part.from[i]+part.bottom*k,part.to[i]+part.top*k);
   }
  }
 }
 return {min:p(min[0],min[1],min[2]),max:p(max[0],max[1],max[2])};
}
export function furnitureRecipe(kind:FurnitureKind,lod:FurnitureLOD,seed=0):FurnitureRecipe{
 const near=lod==="near",s=near?10:6,parts:FurniturePart[]=[];
 const box=(center:Vec3,size:Vec3,surface:Surface,color:number)=>parts.push({shape:"box",center,size,surface,color});
 const tube=(from:Vec3,to:Vec3,bottom:number,top:number,surface:Surface,color:number,sides=s)=>parts.push({shape:"tube",from,to,bottom,top,sides,surface,color});
 const vertical=(y:number,end:number,r:number,t:number,surface:Surface,color:number,x=0,z=0)=>tube(p(x,y,z),p(x,end,z),r,t,surface,color);
 const steel=0x747a78,iron=0x333b39,dark=0x232a29,trim=0x595e5b;
 const pole=choose([0x53605c,0x3e4848,0x68706b],seed);
 let footprint={x:.3,z:.3},height=1;
 function anchoredPole(h:number,r=.065){vertical(0,.16,r*1.72,r*1.12,"castIron",iron);vertical(.16,h,r,r*.65,"paint",pole);if(near){box(p(0,.075,0),p(r*3,.035,r*3),"steel",steel);for(const x of [-1,1])for(const z of [-1,1])vertical(.092,.11,.012,.011,"steel",trim,x*r,z*r)}}
 if(kind==="signal"){
  height=5.2;footprint={x:.48,z:.48};anchoredPole(height,.09);
  // A generic corner signal on a short cantilever, with three separate recessed
  // lenses/housing and visors; no active traffic controller or invented phase.
  const armX=choose([.48,.75,.98],seed);tube(p(0,4.27,0),p(armX,4.27,0),.065,.045,"paint",pole);
  if(near)tube(p(0,3.98,0),p(armX*.75,4.27,0),.02,.02,"steel",trim);
  const frame=choose([0xb88932,0xca9330,0x977136],seed);box(p(armX,3.73,0),p(.31,.94,.27),"paint",frame);
  box(p(armX,3.73,.145),p(.275,.865,.023),"castIron",dark);
  for(const [i,color] of [0x592d27,0x65511f,0x245344].entries()){
   const y=4.02-i*.29;
   tube(p(armX,y,.157),p(armX,y,.186),.101,.096,"lens",color);
   if(near){box(p(armX,y+.11,.244),p(.235,.043,.145),"castIron",dark);for(const d of [-1,1])box(p(armX+d*.11,y+.04,.217),p(.025,.13,.09),"castIron",dark)}
  }
  // Backplate and pedestrian call box stay under the signal arm. No
  // invented walk phase or implied right of way.
  box(p(0,2.79,.117),p(.405,.44,.185),"paint",frame);
  box(p(0,2.79,.214),p(.34,.37,.018),"castIron",dark);
  if(near){
    box(p(0,3.015,.194),p(.424,.038,.214),"paint",frame);
    box(p(0,1.32,0),p(.25,.32,.24),"steel",trim);
    box(p(0,1.32,.132),p(.20,.26,.018),"paint",pole);
    tube(p(0,1.27,.141),p(0,1.27,.156),.043,.04,"steel",0x96978b);
    box(p(0,1.394,.146),p(.153,.032,.012),"paint",0xc4b691);
  }
 }else if(kind==="sign"){
  height=3.32;footprint={x:.20,z:.20};anchoredPole(height,.038);
  const wide=seed%2===0,w=wide?.74:.41,h=wide?.24:.56,y=3.03;
  box(p(0,y,0),p(w,h,.038),"steel",steel);box(p(0,y,.022),p(w-.025,h-.025,.008),"paint",wide?0x284f40:0xb4b5a7);
  // Blank facing, no invented sign text/traffic regulations. An integration
  // can attach verified centerline names to the green blade only.
  if(near){for(const dx of [-1,1])vertical(y-.018,y+.018,.011,.011,"steel",trim,dx*w*.36,.030);box(p(0,y-.22,-.035),p(.09,.13,.03),"steel",trim)}
 }else if(kind==="hydrant"){
  height=.81;footprint={x:.57,z:.47};const body=choose([0x4b5353,0x773b2f,0x617374],seed),cap=choose([0xa3a7a3,0x7a7d77,0x545c58],seed+1);
  vertical(0,.085,.18,.16,"castIron",iron);vertical(.08,.62,.13,.115,"paint",body);vertical(.60,.68,.155,.15,"paint",body);vertical(.68,.77,.14,.065,"paint",cap);vertical(.77,height,.039,.045,"steel",trim);
  for(const d of [-1,1]){tube(p(d*.09,.40,0),p(d*.21,.40,0),.078,.068,"paint",body);tube(p(d*.21,.4,0),p(d*.255,.4,0),.081,.071,"castIron",cap);if(near)tube(p(d*.255,.4,0),p(d*.285,.4,0),.043,.043,"steel",trim,6)}
  tube(p(0,.39,.10),p(0,.39,.19),.096,.089,"castIron",cap);if(near){tube(p(0,.39,.19),p(0,.39,.225),.063,.052,"steel",trim,6);for(const d of [-1,1])box(p(d*.135,.64,.025),p(.035,.025,.035),"steel",trim)}
 }else if(kind==="bin"){
  height=.94;footprint={x:.67,z:.67};const body=choose([0x42594a,0x3f4b47,0x535d55],seed);
  vertical(0,.09,.27,.29,"castIron",iron);vertical(.09,.84,.25,.30,"paint",body);vertical(.82,.88,.33,.33,"paint",body);vertical(.88,.92,.33,.28,"castIron",trim);vertical(.919,height,.235,.235,"rubber",dark);
  if(near)for(let i=0;i<12;i++){const a=i*Math.PI/6,x=Math.cos(a),z=Math.sin(a);tube(p(x*.252,.12,z*.252),p(x*.304,.82,z*.304),.015,.015,"paint",trim,5)}
 }else if(kind==="bench"){
  height=.91;footprint={x:1.84,z:.68};const wood=choose([0x8d795e,0x78684f,0x686e64],seed),frame=choose([iron,0x3e4c43],seed);
  for(const x of [-.69,.69]){for(const z of [-.23,.21])box(p(x,.23,z),p(.075,.46,.075),"castIron",frame);box(p(x,.45,0),p(.085,.08,.56),"castIron",frame);tube(p(x,.45,-.21),p(x,.89,-.30),.032,.03,"castIron",frame,6);if(near){box(p(x,.62,.01),p(.075,.035,.41),"castIron",frame);vertical(.49,.62,.025,.025,"castIron",frame,x,.17)}}
  for(let i=0;i<(near?5:3);i++){const count=near?5:3;box(p(0,.495,-.24+(i+.5)*.48/count),p(1.82,.057,.48/count-.018),"wood",wood)}
  for(let i=0;i<(near?3:2);i++){const count=near?3:2;box(p(0,.64+(i+.5)*.27/count,-.277),p(1.82,.27/count-.018,.055),"wood",wood)}
 }else if(kind==="bollard"){
  height=1.02;footprint={x:.27,z:.27};const c=choose([0x505854,0x384443,0x62615b],seed);
  vertical(0,.08,.135,.11,"castIron",iron);vertical(.08,.94,.085,.08,"paint",c);vertical(.94,height,.089,.046,"castIron",trim);
  if(near){vertical(.84,.87,.086,.083,"steel",steel);vertical(.13,.16,.088,.087,"castIron",iron)}
 }else{
  height=8.66;footprint={x:.48,z:.48};anchoredPole(8.32,.105);
  tube(p(0,7.72,0),p(0,8.34,.59),.050,.043,"paint",pole);tube(p(0,8.34,.59),p(0,8.44,1.30),.043,.033,"paint",pole);
  box(p(0,8.44,1.47),p(.245,.14,.56),"castIron",trim);box(p(0,8.358,1.47),p(.185,.024,.43),"lens",0xc7c8bb);
  if(near){box(p(0,1.02,.10),p(.11,.21,.018),"steel",trim);box(p(0,8.54,1.47),p(.145,.064,.24),"paint",pole)}
 }
 return {kind,lod,parts,triangles:furnitureTriangles(parts),footprint,height,envelope:furnitureEnvelope(parts)};
}
