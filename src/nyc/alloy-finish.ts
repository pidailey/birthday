import * as THREE from "three";

type Alloy="rolled"|"cast";
export const ALLOY_SIZE=128,ALLOY_SPAN={rolled:.18,cast:.13} as const;
const byte=(v:number)=>Math.round(255*Math.max(0,Math.min(1,v)));
// Seamless, original micro-height in metres. Derive tangent normals from
// finite differences at the actual texel pitch, not the albedo luminance.
export function alloyPixels(kind:Alloy){
  const n=ALLOY_SIZE,N=n*n,span=ALLOY_SPAN[kind],pitch=span/n;
  const h=new Float32Array(N),normal=new Uint8Array(N*4),arm=new Uint8Array(N*4);
  const hash=(x:number,y:number)=>{
    let k=Math.imul(x,0x51ac)+Math.imul(y,0x27d4)+907;
    k=Math.imul(k^k>>>16,0x7feb352d);return ((k^k>>>15)>>>0)/4294967296;
  };
  function layer(x:number,y:number,m:number,k:number){
    const u=x*m/n,v=y*k/n,i=Math.floor(u),j=Math.floor(v),fx=u-i,fy=v-j,tx=fx*fx*(3-2*fx),ty=fy*fy*(3-2*fy);
    const a=hash(i%m,j%k),b=hash((i+1)%m,j%k),c=hash(i%m,(j+1)%k),d=hash((i+1)%m,(j+1)%k);
    return (a+(b-a)*tx)*(1-ty)+(c+(d-c)*tx)*ty;
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const i=y*n+x,grain=hash(x,y),grain2=layer(x,y,27,27),skin=layer(x,y,7,7);
    const patina=kind==="cast"?skin*.43+grain2*.35+grain*.22:layer(x,y,6,61)*.8+grain*.2;
    h[i]=(kind==="cast"?.00046:.00017)*(patina-.5);
    const rough=kind==="cast"?.57+.28*patina:.42+.22*patina;
    arm.set([byte(.97+.03*skin),byte(rough),byte(kind==="cast"?.60+.28*(1-skin):.48+.14*(1-skin)),255],i*4);
  }
  const at=(x:number,y:number)=>h[(y+n)%n*n+(x+n)%n];
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const sx=(at(x-1,y)-at(x+1,y))/(2*pitch),sy=(at(x,y-1)-at(x,y+1))/(2*pitch),l=Math.hypot(sx,sy,1);
    normal.set([byte(.5+.5*sx/l),byte(.5+.5*sy/l),byte(.5+.5/l),255],4*(y*n+x));
  }
  return {normal,arm};
}
export function alloyMaterial(kind:Alloy){
  const m=new THREE.MeshStandardMaterial({color:kind==="cast"?0xffffff:0x656668,roughness:1,metalness:1,vertexColors:true,
    side:kind==="cast"?THREE.FrontSide:THREE.DoubleSide});
  m.userData.alloy=kind;return m;
}
const arrays:Partial<Record<Alloy,ReturnType<typeof alloyPixels>>>={};
export function prepareAlloy(m:THREE.MeshStandardMaterial){
  const kind=m?.userData.alloy as Alloy|undefined;
  if(!kind||m.userData.cityDisposed||m.normalMap)return;
  const {arm,normal}=arrays[kind]??=alloyPixels(kind);
  const map=(data:Uint8Array)=>{
    const t=new THREE.DataTexture(data,ALLOY_SIZE,ALLOY_SIZE);
    t.wrapS=t.wrapT=THREE.RepeatWrapping;t.repeat.setScalar(1/ALLOY_SPAN[kind]);
    t.magFilter=THREE.LinearFilter;t.minFilter=THREE.LinearMipmapLinearFilter;t.generateMipmaps=true;t.anisotropy=4;t.needsUpdate=true;return t;
  };
  m.normalMap=map(normal);m.roughnessMap=m.metalnessMap=m.aoMap=map(arm);m.aoMapIntensity=.34;m.needsUpdate=true;
}
