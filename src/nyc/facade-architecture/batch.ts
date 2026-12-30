import {finishTriangles} from "../triangle-batch.ts";
import * as THREE from "three";
import type {Frontage} from "./frontage.ts";
import {openingUV,type OpeningKind} from "../facade-glazing.ts";

type V=[number,number,number];
export type Edge=Frontage&{clip?:{bottom:number;top:number}};
export const white=new THREE.Color(0xffffff);

// Gather one non-indexed mesh per shared material, with metric wall UVs
// and an additional projection attribute only for the two glazing batches.
export class Batch{
  pos:number[]=[];uv:number[]=[];colors:number[]=[];room:number[]=[];
  readonly scale:number;constructor(scale:number){this.scale=scale;}
  tri(a:V,b:V,c:V,ta:[number,number],tb:[number,number],tc:[number,number],tint=white){
    this.pos.push(...a,...b,...c);this.uv.push(...ta,...tb,...tc);for(let k=0;k<3;k++)this.colors.push(tint.r,tint.g,tint.b);
  }
  quad(a:V,b:V,c:V,d:V,u:number,v:number,w:number,h:number,tint=white,flip=false){
    const s=this.scale,uvA:[number,number]=[u/s,v/s],uvB:[number,number]=[(u+w)/s,v/s],uvC:[number,number]=[(u+w)/s,(v+h)/s],uvD:[number,number]=[u/s,(v+h)/s];
    // Reverse the triangles without swapping any corner's metric UV.
    if(flip){this.tri(a,c,b,uvA,uvC,uvB,tint);this.tri(a,d,c,uvA,uvD,uvC,tint)}
    else{this.tri(a,b,c,uvA,uvB,uvC,tint);this.tri(a,c,d,uvA,uvC,uvD,tint)}
  }
  mesh(material:THREE.Material,name:string){
    if(!this.pos.length)return null;
    const g=new THREE.BufferGeometry();
    g.setAttribute("position",new THREE.Float32BufferAttribute(this.pos,3));
    g.setAttribute("uv",new THREE.Float32BufferAttribute(this.uv,2));
    g.setAttribute("color",new THREE.Float32BufferAttribute(this.colors,3));
    if(this.room.length)g.setAttribute("roomLayout",new THREE.Float32BufferAttribute(this.room,4));
    finishTriangles(g);const m=new THREE.Mesh(g,material);m.name=name;return m;
  }
}
export function box(b:Batch,e:Edge,u:number,y:number,w:number,h:number,depth:number,back:number,tint=white){
  if(e.clip){
    if(![u,y,w,h,depth,back].every(Number.isFinite))return;
    const right=Math.min(e.length,u+w),top=Math.min(e.clip.top,y+h);
    u=Math.max(0,u);y=Math.max(e.clip.bottom,y);w=right-u;h=top-y;
    depth=Math.min(.95,Math.max(.02,depth));back=Math.max(.005,Math.min(depth,back));
  }
  if(w<=.008||h<=.008)return;
  const p=(x:number,z:number,d:number):V=>[e.ax+e.tx*x+e.nx*d,z,e.az+e.tz*x+e.nz*d];
  const a=p(u,y,depth),c=p(u+w,y+h,depth),bb=p(u+w,y,depth),d=p(u,y+h,depth);
  // Choose the actual outward winding for physical normal shading.
  const front=e.tx*e.nz-e.tz*e.nx>0;
  if(front)b.quad(a,bb,c,d,u,y,w,h,tint);else b.quad(bb,a,d,c,u,y,w,h,tint);
  if(depth-back<.008)return;
  const aa=p(u,y,back),bbb=p(u+w,y,back),cc=p(u+w,y+h,back),dd=p(u,y+h,back);
  // Extruded caps also need outward normals. Their historical order was
  // correct only when the source footprint ran clockwise in X/Z.
  b.quad(aa,a,d,dd,back,y,depth-back,h,tint,!front);
  b.quad(bb,bbb,cc,c,back,y,depth-back,h,tint,!front);
  b.quad(d,c,cc,dd,u,back,w,depth-back,tint,!front);
  b.quad(aa,bbb,bb,a,u,back,w,depth-back,tint,!front);
}
// An aperture is a shell, not four overlapping closed boxes. Render only
// the visible wall face, reveal and outside edge caps. This eliminates hidden
// coplanar internal faces at adjacent masonry cells without flattening depth.
export function apertureShell(b:Batch,e:Edge,u:number,y:number,w:number,h:number,jamb:number,sill:number,lintel:number,depth:number,back:number,tint:THREE.Color,caps:{left:boolean;right:boolean;bottom:boolean;top:boolean}){
  const wx=u+jamb,wy=y+sill,ww=w-2*jamb,wh=h-sill-lintel;
  if(ww<=.008||wh<=.008)return;
  face(b,e,u,y,jamb,h,depth,tint);
  face(b,e,u+w-jamb,y,jamb,h,depth,tint);
  face(b,e,wx,y,ww,sill,depth,tint);
  face(b,e,wx,wy+wh,ww,lintel,depth,tint);
  const pt=(x:number,z:number,d:number):V=>[e.ax+e.tx*x+e.nx*d,z,e.az+e.tz*x+e.nz*d];
  // The void-facing returns have the opposite facing convention to a
  // solid box. The rare clockwise source rings require a winding flip.
  const flip=e.tx*e.nz-e.tz*e.nx>0;
  const side=(x:number,z:number,height:number,reverse=false)=>{
    const a=pt(x,z,back),c=pt(x,z+height,depth),bb=pt(x,z,depth),d=pt(x,z+height,back);
    if(reverse)b.quad(bb,a,d,c,back,z,depth-back,height,tint,flip);else b.quad(a,bb,c,d,back,z,depth-back,height,tint,flip);
  };
  const horizontal=(x:number,z:number,width:number,reverse=false)=>{
    const a=pt(x,z,back),bb=pt(x+width,z,back),c=pt(x+width,z,depth),d=pt(x,z,depth);
    if(reverse)b.quad(d,c,bb,a,x,back,width,depth-back,tint,flip);else b.quad(a,bb,c,d,x,back,width,depth-back,tint,flip);
  };
  side(wx,wy,wh);side(wx+ww,wy,wh,true);horizontal(wx,wy,ww);horizontal(wx,wy+wh,ww,true);
  if(caps.left)side(u,y,h,true);if(caps.right)side(u+w,y,h);
  if(caps.bottom)horizontal(u,y,w,true);if(caps.top)horizontal(u,y+h,w);
}
export function face(b:Batch,e:Edge,u:number,y:number,w:number,h:number,depth:number,tint=white){box(b,e,u,y,w,h,depth,depth,tint)}
// Same mapped aperture and outward winding as face(), but normalized
// profile-local UVs for the two existing glazing material batches only.
export function pane(b:Batch,e:Edge,u:number,y:number,w:number,h:number,depth:number,kind:OpeningKind,tint:THREE.Color,room:number,segment=0,segments=1){
  if(![u,y,w,h,depth].every(Number.isFinite)||w<=.008||h<=.008)return;
  const x0=u,y0=y,w0=w,h0=h;
  if(e.clip){const right=Math.min(e.length,u+w),top=Math.min(e.clip.top,y+h);u=Math.max(0,u);y=Math.max(e.clip.bottom,y);w=right-u;h=top-y;depth=Math.min(.95,Math.max(.02,depth))}
  if(w<=.008||h<=.008)return;
  const p=(x:number,z:number):V=>[e.ax+e.tx*x+e.nx*depth,z,e.az+e.tz*x+e.nz*depth];
  const a=p(u,y),bb=p(u+w,y),c=p(u+w,y+h),d=p(u,y+h);
  const x1=(u-x0)/w0,x2=(u+w-x0)/w0,z1=(y-y0)/h0,z2=(y+h-y0)/h0;
  const forward=e.tx*e.nz-e.tz*e.nx>0;
  // Always put the left edge at U=0 as seen from the street. Polygon
  // winding varies across source records, including on the same block.
  const aU=forward?x1:1-x1,bU=forward?x2:1-x2;
  const aa=openingUV(kind,aU,z1),tb=openingUV(kind,bU,z1),tc=openingUV(kind,bU,z2),td=openingUV(kind,aU,z2);
  const start=(forward?segment:segments-1-segment)/segments;
  for(let i=0;i<6;i++)b.room.push(room,start,1/segments,Math.min(2,h0/(w0*segments)));
  if(forward){b.tri(a,bb,c,aa,tb,tc,tint);b.tri(a,c,d,aa,tc,td,tint)}
  else{b.tri(bb,a,d,tb,aa,td,tint);b.tri(bb,d,c,tb,td,tc,tint)}
}
