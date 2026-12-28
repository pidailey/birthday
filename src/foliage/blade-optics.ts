// Relief is measured in texels. Never derive normals across a cutout edge:
// clear pixels are empty space, not an infinitely deep groove in the blade.
const sat=(n:number)=>Math.max(0,Math.min(1,n));
export type LeafMaps={size:number;color:Uint8Array;surface:Uint8Array};
export function packLeafSurface(size:number,color:Uint8Array,height:Float32Array,scatter:Uint8Array):LeafMaps {
 const surface=new Uint8Array(size*size*4);
 for(let i=0;i<size*size;i++){
  const j=i*4;
  if(color[j+3]===0){surface.set([128,128,255,0],j);continue;}
  const x=i%size,y=(i-x)/size;
  const read=(a:number,b:number)=>{const p=Math.max(0,Math.min(size-1,b))*size+Math.max(0,Math.min(size-1,a));return color[4*p+3]>0?height[p]:height[i];};
  const dx=(read(x-1,y)-read(x+1,y))*.5,dy=(read(x,y-1)-read(x,y+1))*.5,k=127.5/Math.hypot(dx,dy,1);
  surface[j]=Math.round(127.5+k*dx);surface[j+1]=Math.round(127.5+k*dy);surface[j+2]=Math.round(127.5+k);surface[j+3]=scatter[i];
 }
 return {size,color,surface};
}
/** One asymmetric lanceolate leaf. Relief, pigment, thin blade and opaque
 * midrib follow the same coordinates. RGB dilation at the contour avoids
 * a black outline when the renderer samples smaller mip levels. */
export function planterBladeMaps():LeafMaps{
 const size=128,n=size*size,color=new Uint8Array(4*n),height=new Float32Array(n),scatter=new Uint8Array(n);
 for(let y=0;y<size;y++)for(let x=0;x<size;x++){
  const t=(y+.5)/size,u=(x+.5)/size,i=y*size+x,j=4*i;
  const width=.430*Math.sin(Math.PI*t)**.85*(.76+.39*t);
  const mid=.5+.055*Math.sin(1.7*Math.PI*t)*Math.sin(Math.PI*t);
  const d=(u-mid)/Math.max(.002,width),v=Math.abs(d),edge=(1-v)*width*size;
  const grain=.5+.5*Math.sin(141.39*x+63.17*y)*Math.cos(26.81*x-83.95*y);
  const coverage=sat(edge+.44+.21*Math.sin(160*t+4*d));
  const rib=Math.exp(-Math.abs(u-mid)*size*.85)*(1-.75*t);
  const bend=t-.11*v-.04*v*v,arm=Math.abs(Math.sin(Math.PI*(bend*12+.09*Math.sin(6*t))));
  const laterals=Math.exp(-arm*arm*36)*Math.min(1,v*14)*sat(1.4-v);
  const satin=.89+.11*Math.cos(d*3+.7*t)+.035*grain+.065*laterals;
  color[j]=Math.round(78*satin+20*rib);color[j+1]=Math.round(118*satin+22*rib);color[j+2]=Math.round(62*satin+18*rib);
  color[j+3]=Math.round(255*coverage);height[i]=.54*rib+.23*laterals+.04*grain+.74*sat(1-v*v);
  scatter[i]=Math.round(255*sat((.58+.27*v)*(1-.65*rib-.22*laterals)));
 }
 return packLeafSurface(size,color,height,scatter);
}
