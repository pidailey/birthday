import type {FurnitureRecipe,Vec3} from "./recipes.ts";
import {worldPoint,type Pose} from "./placement.ts";
type Point=[number,number,number];
export type FurniturePen={room(n:number):boolean;box(x:number,y:number,z:number,w:number,h:number,d:number,dx:number,dz:number,color:number,top?:number):void;tube(a:Point,b:Point,r0:number,r1:number,color:number,sides?:number):void};
export type LampGlow={x:number;y:number;z:number;angle:number;width:number;length:number};
export function emitFurniture(pen:FurniturePen,recipe:FurnitureRecipe,pose:Pose,y:number,reserve:number){
 if(!Number.isFinite(y)||!pen.room(recipe.triangles+reserve))return null;
 const point=(v:Vec3):Point=>{const q=worldPoint(pose,v[0],v[2]);return[q.x,y+v[1],q.z]};
 let glow:LampGlow|null=null;
 // Same batched vertex-colour material: surface names identify authored
 // parts, not separately allocated per-prop PBR materials.
 for(const part of recipe.parts){
  if(part.shape==="box"){
   const [x,py,z]=point(part.center),[w,h,d]=part.size;
   pen.box(x,py,z,w,h,d,pose.dx,pose.dz,part.color);
   if(recipe.kind==="streetlight"&&part.surface==="lens")glow={x,y:py-h*.5-.004,z,angle:-Math.atan2(pose.dz,pose.dx),width:w*.91,length:d*.91};
  }else pen.tube(point(part.from),point(part.to),part.bottom,part.top,part.color,part.sides);
 }
 return {glow,parts:recipe.parts.length,triangles:recipe.triangles};
}
