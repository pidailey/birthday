import {Color,DataTexture,DataUtils,EquirectangularReflectionMapping,HalfFloatType,LinearFilter,LinearSRGBColorSpace,RGBAFormat,Vector3,type Light} from "three";

// The raster sky is partly procedural. When it has no safe equirectangular
// source, integrate the actual ambient and hemisphere lights into incident
// radiance; do not invent an HDRI or expose the live game's render targets.
export function traceAmbientSky(lights:(Light&{isAmbientLight?:boolean;isHemisphereLight?:boolean;groundColor?:Color})[]){
 if(!lights.length)return;
 const top=new Color(),bottom=new Color(),dir=new Vector3(),sample=new Color(),sky=new Color();
 const inputs=lights.map(l=>({up:l.getWorldPosition(new Vector3()).normalize(),upper:l.color,
  lower:l.isHemisphereLight&&l.groundColor?l.groundColor:l.color,weight:Math.max(0,l.intensity)/Math.PI}));
 const w=32,h=16,bytes=new Uint16Array(w*h*4);
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  const phi=(x+.5)/w*Math.PI*2-Math.PI,lat=((y+.5)/h-.5)*Math.PI,cl=Math.cos(lat);
  dir.set(Math.cos(phi)*cl,Math.sin(lat),Math.sin(phi)*cl);sky.setRGB(0,0,0);
  for(const l of inputs){
   top.copy(l.upper);bottom.copy(l.lower);sample.copy(bottom).lerp(top,.5+.5*dir.dot(l.up));
   sky.add(sample.multiplyScalar(l.weight));
  }
  const i=(y*w+x)*4;bytes[i]=DataUtils.toHalfFloat(Math.min(65504,sky.r));bytes[i+1]=DataUtils.toHalfFloat(Math.min(65504,sky.g));bytes[i+2]=DataUtils.toHalfFloat(Math.min(65504,sky.b));bytes[i+3]=DataUtils.toHalfFloat(1);
 }
 const t=new DataTexture(bytes,w,h,RGBAFormat,HalfFloatType);t.colorSpace=LinearSRGBColorSpace;t.mapping=EquirectangularReflectionMapping;t.minFilter=t.magFilter=LinearFilter;t.needsUpdate=true;
 return t;
}
