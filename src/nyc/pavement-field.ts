// Authored, seamless metric masks; these are plausible surface aging, not
// surveyed cracks or actual pavement-condition records. Keep a single small
// RGBA mipmapped texture per world and no additional geometry/render pass.
export const PAVEMENT_WEAR_SIZE=256,PAVEMENT_WEAR_METRES=8;
export function pavementWearPixels(){
  const n=PAVEMENT_WEAR_SIZE,pixels=new Uint8Array(n*n*4);let seed=0x4920ab39;
  const rand=()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296;
  const wrap=(x:number)=>(x%n+n)%n;
  const put=(x:number,y:number,c:number,v:number)=>{const k=4*(wrap(y)*n+wrap(x))+c;pixels[k]=Math.max(pixels[k],Math.round(Math.max(0,Math.min(255,v))))};
  // Antialiased wrapped line segments; at 8m per repeat one texel is 31mm.
  // A soft outer edge keeps narrow fissures stable through mipmapping.
  function stroke(ax:number,ay:number,bx:number,by:number,r:number,strength:number){
    const dx=bx-ax,dy=by-ay,d2=dx*dx+dy*dy;if(d2<.0001)return;
    for(let y=Math.floor(Math.min(ay,by)-r-1);y<=Math.ceil(Math.max(ay,by)+r+1);y++)for(let x=Math.floor(Math.min(ax,bx)-r-1);x<=Math.ceil(Math.max(ax,bx)+r+1);x++){
      const t=Math.max(0,Math.min(1,((x+.5-ax)*dx+(y+.5-ay)*dy)/d2));
      const d=Math.hypot(x+.5-ax-t*dx,y+.5-ay-t*dy);
      put(x,y,0,strength*Math.max(0,Math.min(1,r+.65-d)));
    }
  }
  // Irregular short, tapering branching repairs. No uniform grid of cracks.
  for(let k=0;k<18;k++){
    let x=rand()*n,y=rand()*n,a=rand()*Math.PI*2;const steps=3+Math.floor(rand()*6),r=.27+rand()*.48,amplitude=125+rand()*105;
    for(let j=0;j<steps;j++){
      a+=(rand()-.5)*.95;const len=5+rand()*12,xx=x+Math.cos(a)*len,yy=y+Math.sin(a)*len;
      stroke(x,y,xx,yy,r*(1-.45*j/steps),amplitude);
      if(j===2&&k%3===0){const b=a+(k%2?1:-1)*(.75+rand()*.55),s=10+rand()*9;stroke(x,y,x+Math.cos(b)*s,y+Math.sin(b)*s,r*.65,amplitude*.82)}
      x=xx;y=yy;
    }
  }
  // Irregular darker resurfaced areas and diffuse stains, with feathered
  // chipped margins; masks are independent of the original physical maps.
  function blot(cx:number,cy:number,rx:number,ry:number,angle:number,chan:number,strength:number,sharp:boolean,shape=0){
    const cos=Math.cos(angle),sin=Math.sin(angle),r=Math.ceil(Math.max(rx,ry)*1.6);
    for(let y=Math.floor(cy-r);y<=Math.ceil(cy+r);y++)for(let x=Math.floor(cx-r);x<=Math.ceil(cx+r);x++){
      const u=(x+.5-cx)*cos+(y+.5-cy)*sin,v=-(x+.5-cx)*sin+(y+.5-cy)*cos;
      // Rounded broken repair boundaries, not a uniform rectangular mask.
      // Several incommensurate local edge frequencies produce feathered
      // chipping while the non-sharp stains stay diffuse and understated.
      const wave=1+.067*Math.sin(u*.42+shape)+.048*Math.sin(v*.67+u*.29)+.022*Math.sin(u*1.21-v*.89+shape*2);
      const power=shape%2?3.4:2.5;
      const d=sharp?Math.pow(Math.pow(Math.abs(u)/rx,power)+Math.pow(Math.abs(v)/ry,power),1/power)*wave:Math.hypot(u/rx,v/ry)*wave;
      const fall=sharp?Math.max(0,Math.min(1,(1.055-d)*4.8)):Math.max(0,1-d)**1.6;
      const mottle=sharp?.83+.09*Math.sin(u*.18+v*.24+shape)+.045*Math.sin(v*.73-u*.49):1;
      put(x,y,chan,strength*fall*mottle);
    }
  }
  for(let k=0;k<5;k++)blot(rand()*n,rand()*n,12+rand()*20,6+rand()*16,rand()*Math.PI,1,72+rand()*85,true,k);
  for(let k=0;k<24;k++)blot(rand()*n,rand()*n,4+rand()*14,3+rand()*13,rand()*Math.PI,2,40+rand()*95,false);
  for(let i=0;i<n*n;i++)pixels[i*4+3]=Math.round(80+rand()*175);
  return pixels;
}


// Reuse the spare alpha channel of the existing wet-height texture. These
// broad, coherent basins use wrapped low-frequency noise, disturbed only
// slightly at the edges. RGB remains the original dry-varying field.
export const WET_FIELD_SIZE=128;
export function wetBasinPixels(size=WET_FIELD_SIZE){
  if(size<16||size>512||!Number.isInteger(size))throw new RangeError("invalid wet basin size");
  const out=new Uint8Array(size*size);
  const wrap=(i:number,n:number)=>(i%n+n)%n;
  const hash=(x:number,z:number,seed:number)=>{
    let h=Math.imul(x+seed,374761393)^Math.imul(z+seed,668265263);
    h=Math.imul(h^(h>>>13),1274126177);
    return ((h^(h>>>16))>>>0)/4294967295;
  };
  const noise=(u:number,v:number,n:number,seed:number)=>{
    const x=u*n,z=v*n,i=Math.floor(x),j=Math.floor(z),sx=x-i,sz=z-j,a=sx*sx*(3-2*sx),b=sz*sz*(3-2*sz);
    const at=(x:number,z:number)=>hash(wrap(x,n),wrap(z,n),seed);
    return (at(i,j)*(1-a)+at(i+1,j)*a)*(1-b)+(at(i,j+1)*(1-a)+at(i+1,j+1)*a)*b;
  };
  for(let z=0;z<size;z++)for(let x=0;x<size;x++){
    const u=x/size,v=z/size,dx=.035*(noise(u,v,3,119)-.5),dz=.035*(noise(u,v,3,157)-.5);
    const basin=.68*noise(u+dx,v+dz,5,71)+.25*noise(u,v,11,37)+.07*noise(u,v,23,89);
    out[z*size+x]=Math.round(basin*255);
  }
  return out;
}
