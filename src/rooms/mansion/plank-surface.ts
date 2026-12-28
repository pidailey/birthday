// Eight 333 mm boards across an 8/3 m square. The ends of each board,
// pores and finish grain share a periodic field in all texture channels.
const tau=Math.PI*2,frac=(x:number)=>x-Math.floor(x);
const smooth=(x:number)=>x*x*(3-2*x);
function hash(a:number,b:number){
  let n=Math.imul(a+91,374761393)^Math.imul(b+37,668265263);
  n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967296;
}
function noise(u:number,v:number,sx:number,sy:number,seed:number){
  const x=frac(u)*sx,y=frac(v)*sy,i=Math.floor(x),j=Math.floor(y),fx=smooth(x-i),fy=smooth(y-j);
  const a=hash(i+seed,j),b=hash((i+1)%sx+seed,j),c=hash(i+seed,(j+1)%sy),d=hash((i+1)%sx+seed,(j+1)%sy);
  return (a+(b-a)*fx)*(1-fy)+(c+(d-c)*fx)*fy;
}
function pixelJoint(distance:number,radius:number){
  // Area coverage of a 3.6 mm opening over this texel. A narrow seam
  // must not become wider or disappear when using the compact texture.
  return Math.max(0,Math.min(distance+radius,.0018)-Math.max(distance-radius,-.0018))/(2*radius);
}
export function oakMaps(size:number){
  if(!Number.isInteger(size)||size<64||size>512)throw Error("Invalid plank texture size");
  const rgb=new Uint8ClampedArray(size*size*4),data=new Uint8ClampedArray(rgb.length);
  const metres=8/3,radius=metres/(2*size);
  for(let y=0;y<size;y++){
    const v=(y+.5)/size,row=Math.floor(v*8),across=frac(v*8),phase=hash(row,11),cut=.36+.28*hash(row,73);
    const longitudinal=pixelJoint(Math.min(across,1-across)*metres/8,radius);
    for(let x=0;x<size;x++){
      const u=(x+.5)/size,t=frac(u+phase),board=row*2+Number(t>=cut),seed=board*7+41;
      const end=pixelJoint(Math.min(t,1-t,Math.abs(t-cut))*metres,radius);
      const joint=1-(1-end)*(1-longitudinal);
      const figure=noise(u,across,3,4,seed)-.5,drift=noise(u,across,4,9,seed+2)-.5;
      const fibres=noise(u,across,8,32,seed+3)-.5;
      const arc=Math.cos(tau*u)*.16+figure*.55;
      const rings=.5+.5*Math.sin(tau*(6*across+arc+.27*drift));
      const latewood=rings**5,shade=18*(hash(board,18)-.5)+15*figure+10*fibres-14*latewood;
      const pore=Math.max(0,(noise(u,across,28,41,seed+5)-.70)*3.33);
      const i=(y*size+x)*4;
      rgb[i]=157+shade-16*pore-48*joint;rgb[i+1]=101+.82*shade-12*pore-37*joint;
      rgb[i+2]=74+.68*shade-9*pore-29*joint;rgb[i+3]=255;
      data[i]=131+8*fibres-12*pore-54*joint;
      data[i+1]=153+11*latewood+8*drift+28*pore+48*joint;
      data[i+2]=0;data[i+3]=255;
    }
  }return {rgb,data};
}
