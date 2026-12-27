/** Original family leaf/spray atlas. No borrowed photos, network access or shader.
 * All leaf shapes are illustrative botanical silhouettes. Padded UV cells. */
import {FAMILIES,PROFILES,random,type Family} from './recipe.ts';
export const LEAF_CELL=128,LEAF_COLS=4,LEAF_ROWS=2,LEAF_WIDTH=LEAF_CELL*LEAF_COLS,LEAF_HEIGHT=LEAF_CELL*LEAF_ROWS;
const clamp=(v:number,lo=0,hi=1)=>Math.min(hi,Math.max(lo,v));
function shape(f:Family,u:number,v:number){
 const a=Math.abs(u),b=Math.abs(v);if(a>1.1||b>1.2)return -1;
 if(f==='fan'){
  // Broad bilobed leaf blade, stalk at negative u; taper to the base.
  const t=(u+1)/2,outline=(t>.78?Math.sqrt(Math.max(0,1-((t-.78)/.25)**2)):.26+.83*t);const notch=(t>.78&&b<.18)?(t-.78)*1.25:0;
  return Math.min(t,1.04-t,outline-b-notch);
 }
 if(f==='heart'){
  // Pointed tip + paired basal lobes with shallow petiole notch.
  const q=(u+1)/2,baseNotch=(q<.25&&b<.18)?(.25-q)*.60:0;
  return Math.min(1-a,Math.pow(Math.max(0,1-u*u),.43)*(.93-.28*u)-b-baseNotch);
 }
 const taper=Math.sqrt(Math.max(0,1-u*u))*(.92-.15*u);
 if(f==='lobed')return Math.min(1-a,taper*(.76+.22*Math.cos((u+.02)*Math.PI*4.6))-b);
 if(f==='narrow')return Math.min(1-a,taper*.77-b);
 const tooth=f==='vase'?1+.055*Math.cos(u*38):1+.022*Math.cos(u*28);
 return Math.min(1-a,taper*tooth-b);
}
export function leafAtlas(){
 const data=new Uint8Array(LEAF_WIDTH*LEAF_HEIGHT*4),coverage:Record<string,number>={};
 for(let familyIndex=0;familyIndex<FAMILIES.length;familyIndex++){
  const family=FAMILIES[familyIndex],p=PROFILES[family],col=familyIndex%LEAF_COLS,row=Math.floor(familyIndex/LEAF_COLS),r=random(0x572db3^familyIndex*0x9e3779b1);
  // UV origin lower-left; packed pixel rows are top-down for conventional PNG.
  const at=(x:number,y:number)=>((LEAF_HEIGHT-1-(row*LEAF_CELL+y))*LEAF_WIDTH+col*LEAF_CELL+x)*4;
  for(let y=0;y<LEAF_CELL;y++)for(let x=0;x<LEAF_CELL;x++){const i=at(x,y);data.set([Math.round(86*p.tint[0]),Math.round(133*p.tint[1]),Math.round(54*p.tint[2]),0],i);}
  function ink(x:number,y:number,rr:number,g:number,b:number,a:number){if(x<3||y<3||x>=LEAF_CELL-3||y>=LEAF_CELL-3)return;const i=at(x,y);if(a>=data[i+3])data.set([Math.round(clamp(rr,0,255)),Math.round(clamp(g,0,255)),Math.round(clamp(b,0,255)),Math.round(clamp(a,0,255))],i);}
  function line(ax:number,ay:number,bx:number,by:number,width:number){const dx=bx-ax,dy=by-ay,l2=dx*dx+dy*dy||1;for(let y=Math.max(3,Math.floor(Math.min(ay,by)-width-1));y<Math.min(LEAF_CELL-3,Math.ceil(Math.max(ay,by)+width+1));y++)for(let x=Math.max(3,Math.floor(Math.min(ax,bx)-width-1));x<Math.min(LEAF_CELL-3,Math.ceil(Math.max(ax,bx)+width+1));x++){const t=clamp(((x-ax)*dx+(y-ay)*dy)/l2),d=Math.hypot(x-ax-t*dx,y-ay-t*dy);ink(x,y,94,91,51,255*clamp(width-d+.5));}}
  function leaf(cx:number,cy:number,angle:number,length:number,width:number){const ax=Math.cos(angle),ay=Math.sin(angle),shade=.82+.31*r(),familyShade=.88+.11*p.opacity;for(let y=Math.max(3,Math.floor(cy-length-width));y<Math.min(LEAF_CELL-3,Math.ceil(cy+length+width));y++)for(let x=Math.max(3,Math.floor(cx-length-width));x<Math.min(LEAF_CELL-3,Math.ceil(cx+length+width));x++){
   const dx=x-cx,dy=y-cy,u=(dx*ax+dy*ay)/length,v=(-dx*ay+dy*ax)/width,dist=shape(family,u,v)*Math.min(length,width);if(dist<-.6)continue;
   const vein=1-clamp(Math.abs(v)*12),secondary=1-clamp(Math.abs(Math.sin((u+Math.abs(v)*.42)*15))*5),noise=((x*73+y*151+familyIndex*211)%29)/29,lit=familyShade*shade*(.86+.12*v+.10*noise);
   ink(x,y,94*lit+17*vein,145*lit+15*vein+4*secondary,63*lit+8*vein,255*clamp(dist+.55));
  }}
  function sprig(ax:number,ay:number,bx:number,by:number,count:number,min:number,max:number,ratio:number){const theta=Math.atan2(by-ay,bx-ax);line(ax,ay,bx,by,.75);for(let j=0;j<count;j++){const t=.14+(j+.25)*.80/count,tx=ax+(bx-ax)*t,ty=ay+(by-ay)*t,angle=theta+(j%2?1:-1)*(.75+.36*r()),length=min+(max-min)*r(),width=length*ratio*(.84+.26*r()),lx=tx+Math.cos(angle)*(length*.84+2),ly=ty+Math.sin(angle)*(length*.84+2);line(tx,ty,lx-Math.cos(angle)*length*.79,ly-Math.sin(angle)*length*.79,.45);leaf(lx,ly,angle,length,width);}}
  if(family==='feather'){
   // Fine pinnate leaflets along multiple open compound sprays.
   sprig(17,18,104,108,20,5.5,8.6,.43);sprig(44,46,15,94,13,5.0,7.8,.44);sprig(63,65,111,60,12,4.8,7.5,.42);sprig(81,85,55,116,9,4.8,7.1,.43);
  }else if(family==='fan'){
   sprig(20,16,99,108,8,11,15,.78);sprig(48,53,14,96,5,10,14,.86);sprig(72,80,112,65,4,11,14,.80);
  }else if(family==='narrow'){
   sprig(17,15,103,111,14,10,16,.22);sprig(45,47,18,95,8,8,14,.25);sprig(70,75,113,63,7,9,14,.23);
  }else{
   const len=family==='lobed'?13:family==='heart'?12:10,ratio=family==='heart'?.76:family==='lobed'?.63:.49,n=family==='upright'?12:10;
   sprig(15,15,103,110,n,len,len+5,ratio);sprig(43,44,15,93,6,len*.83,len+2,ratio);sprig(67,70,113,62,6,len*.82,len+2,ratio);sprig(82,87,54,114,4,len*.74,len,ratio);
  }
  let covered=0;for(let y=0;y<LEAF_CELL;y++)for(let x=0;x<LEAF_CELL;x++)if(data[at(x,y)+3]>=97)covered++;coverage[family]=covered/(LEAF_CELL*LEAF_CELL);
 }
 return {data,width:LEAF_WIDTH,height:LEAF_HEIGHT,coverage};
}

export type LeafMip=Readonly<{width:number;height:number;data:Uint8Array}>;
/** Source atlas is a top-down PNG-layout byte array. DataTexture upload uses
 * conventional lower-left UV rows with flipY=false in both backends. Reverse
 * rows once here, then construct per-cell alpha-preserving mips. Adjacent
 * family pixels never enter downsampling. At <4 texels/cell the card is too
 * small for this cutout: transparent tail levels prevent mixed-family alpha.
 * Full chain to 1x1 keeps both WebGL and WebGPU texture completeness. */
export function leafAtlasMipmaps():LeafMip[]{
 const atlas=leafAtlas(),base=new Uint8Array(atlas.data.length),rowBytes=atlas.width*4;
 for(let y=0;y<atlas.height;y++)base.set(atlas.data.subarray((atlas.height-1-y)*rowBytes,(atlas.height-y)*rowBytes),y*rowBytes);
 const out:LeafMip[]=[{width:atlas.width,height:atlas.height,data:base}];
 let cell=LEAF_CELL;
 while(cell>4){
  const prev=out[out.length-1],n=cell/2,w=prev.width/2,h=prev.height/2,data=new Uint8Array(w*h*4);
  for(let k=0;k<FAMILIES.length;k++){
   const col=k%LEAF_COLS,row=Math.floor(k/LEAF_COLS),p=PROFILES[FAMILIES[k]],alphas:number[]=[];
   for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=((row*n+y)*w+col*n+x)*4;
    let a=0,r=0,g=0,b=0;
    for(let dy=0;dy<2;dy++)for(let dx=0;dx<2;dx++){
     const j=((row*cell+y*2+dy)*prev.width+col*cell+x*2+dx)*4,weight=prev.data[j+3];
     a+=weight;r+=prev.data[j]*weight;g+=prev.data[j+1]*weight;b+=prev.data[j+2]*weight;
    }
    data[i]=Math.round(a?r/a:86*p.tint[0]);data[i+1]=Math.round(a?g/a:133*p.tint[1]);data[i+2]=Math.round(a?b/a:54*p.tint[2]);
    // One zero-alpha texel around each family at every authored mip protects
    // bilinear sampling even at the original padded UV bounds.
    if(x===0||y===0||x===n-1||y===n-1)continue;
    data[i+3]=Math.round(a/4);alphas.push(data[i+3]);
   }
   // Bounded alpha-coverage compensation keeps small perforations and avoids
   // solidifying a sparse spray. Very coarse cells cannot preserve every leaf.
   const desired=Math.min(alphas.length,Math.round(atlas.coverage[FAMILIES[k]]*n*n));
   alphas.sort((a,b)=>b-a);
   const cutoff=desired?alphas[desired-1]:0,gain=cutoff?clamp(97/cutoff,.65,2.5):1;
   for(let y=1;y<n-1;y++)for(let x=1;x<n-1;x++){const i=((row*n+y)*w+col*n+x)*4+3;data[i]=Math.round(clamp(data[i]*gain,0,255));}
  }
  out.push({width:w,height:h,data});cell=n;
 }
 while(out[out.length-1].width>1||out[out.length-1].height>1){
  const prev=out[out.length-1],width=Math.max(1,prev.width/2),height=Math.max(1,prev.height/2),data=new Uint8Array(width*height*4);
  for(let i=0;i<data.length;i+=4){data[i]=73;data[i+1]=108;data[i+2]=47;}
  out.push({width,height,data});
 }
 return out;
}
