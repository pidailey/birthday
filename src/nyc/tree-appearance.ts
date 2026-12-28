import {packLeafSurface} from "../foliage/blade-optics.ts";
// Original procedural street-tree appearance. No photographed species or
// measured crown/height is implied by the historical census point and DBH.
export const TREE_TEXTURE_SIZE=256;
export const SPRIG_ROOT={u:30/TREE_TEXTURE_SIZE,v:219/TREE_TEXTURE_SIZE} as const;
export function treeRandom(seed:number){let s=seed>>>0;return()=>{s=(Math.imul(s,1664525)+1013904223)>>>0;return s/4294967296;};}
function noise(x:number,y:number){let n=Math.imul(x+11,374761393)^Math.imul(y+7,668265263);n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;}
const clamp=(n:number,lo=0,hi=1)=>Math.min(hi,Math.max(lo,n));
type RGB=[number,number,number];
/** A branching leaf spray, with individual translucent-looking leaves drawn
 * as alpha-test coverage rather than blended transparency. RGB outside the
 * mask remains leafy, reducing dark mip fringes. No network/image dependency. */
export function treeLeafMaps(){
 const size=TREE_TEXTURE_SIZE,data=new Uint8Array(size*size*4),rand=treeRandom(0x59b71);
 const height=new Float32Array(size*size),scatter=new Uint8Array(size*size);
 for(let i=0;i<data.length;i+=4){data[i]=73;data[i+1]=108;data[i+2]=47;}
 function ink(x:number,y:number,c:RGB,a:number,relief=0,transmitted=0){
  const i=(y*size+x)*4;
  if(a<data[i+3])return;
  data[i]=clamp(Math.round(c[0]),0,255);data[i+1]=clamp(Math.round(c[1]),0,255);data[i+2]=clamp(Math.round(c[2]),0,255);data[i+3]=a;height[i/4]=relief;scatter[i/4]=Math.round(255*transmitted);
 }
 function line(ax:number,ay:number,bx:number,by:number,width:number,color:RGB){
  const dx=bx-ax,dy=by-ay,len=dx*dx+dy*dy||1;
  for(let y=Math.max(0,Math.floor(Math.min(ay,by)-width-1));y<Math.min(size,Math.ceil(Math.max(ay,by)+width+1));y++)
   for(let x=Math.max(0,Math.floor(Math.min(ax,bx)-width-1));x<Math.min(size,Math.ceil(Math.max(ax,bx)+width+1));x++){
    const t=clamp(((x-ax)*dx+(y-ay)*dy)/len),d=Math.hypot(x-ax-t*dx,y-ay-t*dy);
    const a=Math.round(clamp(width-d+.4)*255);if(a)ink(x,y,color,a);
   }
 }
 function leaf(cx:number,cy:number,angle:number,length:number,width:number,color:RGB,curvature:number){
  const ax=Math.cos(angle),ay=Math.sin(angle);
  for(let y=Math.max(0,Math.floor(cy-length-width));y<Math.min(size,Math.ceil(cy+length+width));y++)
   for(let x=Math.max(0,Math.floor(cx-length-width));x<Math.min(size,Math.ceil(cx+length+width));x++){
    const dx=x-cx,dy=y-cy,u=(dx*ax+dy*ay)/length;
    if(Math.abs(u)>=1)continue;
    const v=(-dx*ay+dy*ax)/width-curvature*(1-u*u);
    // Tapered asymmetric leaf, tiny scalloped edge and softly lit raised veins.
    const edge=(Math.sqrt(1-u*u)*(.92-.20*u)*(1+.035*Math.sin(u*37+v*7))-Math.abs(v))*width;
    if(edge<=-.5)continue;
    const vein=1-clamp(Math.abs(v)*16),side=1-clamp(Math.abs(Math.sin((u+Math.abs(v)*.72)*23))*9);
    const illumination=.77+.18*(1-v)/2+.09*noise(x,y)+.05*Math.cos(6*u+3*v)+.055*side;
    ink(x,y,[color[0]*illumination+20*vein,color[1]*illumination+18*vein,color[2]*illumination+10*vein],Math.round(clamp(edge+.5)*255),
     .84*vein+.38*side+.54*clamp(1-v*v)+.06*noise(x,y),clamp(.56+.28*Math.abs(v)-.38*vein-.16*side));
   }
 }
 function spray(ax:number,ay:number,bx:number,by:number,count:number,leafMin:number,leafMax:number,width:number,phase:number){
  const theta=Math.atan2(by-ay,bx-ax);
  line(ax,ay,bx,by,width,[94,82,49]);
  for(let k=0;k<count;k++){
   const t=.12+(k+.23)*.81/count,tx=ax+(bx-ax)*t,ty=ay+(by-ay)*t,angle=theta+(k%2?1:-1)*(.84+rand()*.46);
   const length=(leafMin+(leafMax-leafMin)*rand())*(1-.21*t),w=length*(.49+.19*rand()),cx=tx+Math.cos(angle)*(length+2),cy=ty+Math.sin(angle)*(length+2);
   const warm=phase+.22*rand(),base:RGB=[72+25*rand()+warm*21,112+34*rand()-warm*12,44+17*rand()+warm*5];
   line(tx,ty,cx-Math.cos(angle)*length*.84,cy-Math.sin(angle)*length*.84,.65,[90,102,49]);leaf(cx,cy,angle,length,w,base,(rand()-.5)*.22);
  }
  leaf(bx,by,theta,leafMin*.83,leafMin*.46,[97,140,62],.06);
 }
 // Main, then supporting offshoots; asymmetry and foliage gaps survive alpha test.
 // More individual, centimetre-scale leaflets rather than broad, chunky
 // silhouettes. Fine bifurcating stems preserve natural gaps between sprays.
 spray(30,219,218,38,23,8,13,1.35,.05);
 spray(73,177,25,93,13,7,12,.9,.10);
 spray(92,158,31,142,10,7,11,.7,.17);
 spray(111,141,198,191,15,7,13,.9,.28);
 spray(134,119,131,212,12,7,12,.8,.12);
 spray(152,101,89,28,14,7,12,.82,.02);
 spray(169,85,238,91,12,7,12,.75,.22);
 spray(193,61,220,126,9,6,10,.6,.19);
 return packLeafSurface(size,data,height,scatter);
}
export function treeLeafPixels(){return treeLeafMaps().color;}
/** Periodic relief aligned with the low-frequency bark grooves and fine
 * fibres. The normal surface is derived from the same height, not an
 * independent decorative noise map. */
export function treeBarkPixels(){
 const size=TREE_TEXTURE_SIZE,color=new Uint8Array(size*size*4),normal=new Uint8Array(size*size*4),height=new Float32Array(size*size);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const u=x/size*2*Math.PI,v=y/size*2*Math.PI,warp=u+.07*Math.sin(2*v+Math.sin(3*u))+.024*Math.sin(8*v+4*u);
  const ridge=Math.pow(Math.abs(Math.sin(warp*17+.9*Math.sin(warp*7))),.44);
  const fiber=Math.abs(Math.sin(warp*47+Math.sin(v*3+u*2))),plates=.86+.12*Math.sin(v*5+u*7)*Math.cos(v*4-u*6);
  height[y*size+x]=(.15+.73*ridge+.12*fiber)*plates;
 }
 const h=(x:number,y:number)=>height[((y+size)%size)*size+(x+size)%size];
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const i=(y*size+x)*4,relief=h(x,y),shade=.38+.59*relief+.06*noise(x,y);
  const moss=.5+.5*Math.sin(x/size*2*Math.PI*3+y/size*2*Math.PI*4);
  color[i]=Math.round(161*shade-4*moss);color[i+1]=Math.round(145*shade+3*moss);color[i+2]=Math.round(120*shade);
  color[i+3]=255;
  const nx=-(h(x+1,y)-h(x-1,y))*2.3,ny=-(h(x,y+1)-h(x,y-1))*2.3,d=Math.hypot(nx,ny,1);
  normal[i]=Math.round((nx/d*.5+.5)*255);normal[i+1]=Math.round((ny/d*.5+.5)*255);normal[i+2]=Math.round((1/d*.5+.5)*255);normal[i+3]=255;
 }
 return {color,normal,height};
}
