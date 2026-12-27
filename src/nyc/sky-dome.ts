import {DataTexture,DataUtils,HalfFloatType,LinearFilter,LinearSRGBColorSpace,RGBAFormat,RepeatWrapping,UnsignedByteType,Vector3,type Texture} from "three";

export type SkyCapture={texture:Texture;key:"clear"|"cloudy"|"rain"|"night";source:"hdr"|"ldr-derived"};
const white={x:1,y:1,z:1};
const luminance=(r:number,g:number,b:number)=>r*.2126+g*.7152+b*.0722;
const clamp=(n:number,a:number,b:number)=>Math.min(b,Math.max(a,Number.isFinite(n)?n:a));
const srgb=(n:number)=>n<=.04045?n/12.92:((n+.055)/1.055)**2.4;
type RGB=readonly [number,number,number];
/** Calibrate from the actual upper-hemisphere radiance. A trimmed Lambert
 * average deliberately excludes the captured sun disk from diffuse energy,
 * because the live directional sun already supplies that direct light.
 * Preserve a conservative diffuse chromaticity, not an extra ambient lamp. */
export function skyRadianceCalibration(width:number,height:number,sample:(x:number,y:number)=>RGB){
  const values:number[]=[],step=Math.max(1,Math.floor(width/96));
  let peak=-Infinity,peakX=0,peakY=0;
  for(let y=0;y<height/2;y++)for(let x=0;x<width;x++){
    const c=sample(x,y),l=luminance(c[0],c[1],c[2]);if(!Number.isFinite(l))continue;
    if(l>peak){peak=l;peakX=x;peakY=y}
    if(y%step===0&&x%step===0)values.push(Math.max(.0001,l));
  }
  if(!values.length)return {scale:1,tint:white,peak:{x:0,y:1,z:0}};
  values.sort((a,b)=>a-b);const cap=values[Math.floor((values.length-1)*.90)]*2.8;
  let r=0,g=0,b=0,mass=0;
  for(let y=0;y<height/2;y+=step)for(let x=0;x<width;x+=step){
    const a=sample(x,y),l=luminance(a[0],a[1],a[2]);
    const theta=(y+.5)/height*Math.PI,w=Math.sin(theta)*Math.cos(theta);
    if(!Number.isFinite(l)||w<=0)continue;
    const clip=l>cap?cap/l:1;r+=a[0]*w*clip;g+=a[1]*w*clip;b+=a[2]*w*clip;mass+=w;
  }
  const mean=Math.max(.0001,luminance(r,g,b)/(mass||1)),sum=Math.max(.0001,luminance(r,g,b));
  const tint={x:1+.22*(clamp(r/sum,.60,1.45)-1),y:1+.22*(clamp(g/sum,.60,1.45)-1),z:1+.22*(clamp(b/sum,.60,1.45)-1)};
  const u=(peakX+.5)/width,v=(peakY+.5)/height,az=(u-.5)*Math.PI*2,el=(.5-v)*Math.PI;
  return {scale:clamp(.44/mean,.08,4),tint,peak:{x:Math.cos(az)*Math.cos(el),y:Math.sin(el),z:Math.sin(az)*Math.cos(el)}};
}
function readCapture(capture:SkyCapture,width:number,height:number):(x:number,y:number)=>RGB{
  if(capture.source==="hdr"){
    const image=capture.texture.image as {data:Uint16Array|Float32Array;width:number;height:number};
    if(!image.data||!image.width||!image.height)throw Error("HDRI pixels unavailable");
    const half=image.data instanceof Uint16Array,channels=image.data.length/image.width/image.height;
    return (x,y)=>{
      const i=(Math.min(image.height-1,Math.floor(y*image.height/height))*image.width+
        Math.min(image.width-1,Math.floor(x*image.width/width)))*channels;
      const f=(v:number)=>half?DataUtils.fromHalfFloat(v):v;
      return [f(image.data[i]),f(image.data[i+1]),f(image.data[i+2])];
    };
  }
  if(typeof document==="undefined")throw Error("Sky photo pixels unavailable");
  const canvas=document.createElement("canvas");canvas.width=width;canvas.height=height;
  const context=canvas.getContext("2d");if(!context)throw Error("Sky photo canvas unavailable");
  context.drawImage(capture.texture.image as CanvasImageSource,0,0,width,height);
  const pixels=context.getImageData(0,0,width,height).data;
  return (x,y)=>{const i=(y*width+x)*4;return [srgb(pixels[i]/255),srgb(pixels[i+1]/255),srgb(pixels[i+2]/255)]};
}

/** Fixed-size equirectangular texture and fixed sampling type. Native
 * WebGPU may retain half-float radiance; WebGL2 gets a linear, tone-bounded
 * fallback derived from the same locally credited pure-sky JPEG. No new
 * fetch, cube capture, render target or environment scene. */
export class CitySkyDome{
  readonly texture:DataTexture;
  readonly peak=new Vector3(0,1,0);
  tint=white;
  private source:SkyCapture|null=null;
  private valid=false;
  private failed=false;
  readonly hdrCapable:boolean;
  constructor(mobile:boolean,hdrCapable:boolean){
    this.hdrCapable=hdrCapable;
    const width=mobile?256:512,height=width/2;
    this.texture=new DataTexture(hdrCapable?new Uint16Array(width*height*4):new Uint8Array(width*height*4),width,height,RGBAFormat,
      hdrCapable?HalfFloatType:UnsignedByteType);
    this.texture.colorSpace=LinearSRGBColorSpace;this.texture.flipY=true;this.texture.wrapS=RepeatWrapping;
    this.texture.minFilter=this.texture.magFilter=LinearFilter;this.texture.generateMipmaps=false;this.texture.needsUpdate=true;
  }
  set(capture:SkyCapture|null){
    if(capture?.texture===this.source?.texture&&capture?.key===this.source?.key&&capture?.source===this.source?.source)return false;
    this.source=capture;this.valid=false;this.failed=false;this.tint=white;
    if(!capture)return true;
    try{
      const {width,height,data}=this.texture.image as {width:number;height:number;data:Uint16Array|Uint8Array};
      const sample=readCapture(capture,width,height),calibration=skyRadianceCalibration(width,height,sample);
      this.peak.set(calibration.peak.x,calibration.peak.y,calibration.peak.z);
      this.tint=calibration.tint;
      for(let y=0;y<height;y++)for(let x=0;x<width;x++){
        const i=(y*width+x)*4,p=sample(x,y);
        for(let c=0;c<3;c++){
          const radiance=clamp(p[c]*calibration.scale,0,this.hdrCapable?3:1);
          data[i+c]=this.hdrCapable?DataUtils.toHalfFloat(radiance):Math.round(radiance*255);
        }
        data[i+3]=this.hdrCapable?DataUtils.toHalfFloat(1):255;
      }
      this.texture.needsUpdate=true;this.valid=true;
    }catch{this.failed=true}
    return true;
  }
  status(){return {ready:this.valid,source:this.valid?this.source?.source??"loading":this.failed?"decode-failed":"loading",key:this.source?.key??null,
    format:this.hdrCapable?"rgba16f":"rgba8-linear",textureBytes:(this.texture.image as {data:Uint16Array|Uint8Array}).data.byteLength}}
  dispose(){this.texture.dispose();this.source=null;this.valid=false;this.tint=white}
}
export function skyDomeWeight(day:number,cover:number,rain:number,sunY:number){
  const daylight=clamp((day-.12)/.70,0,1);
  // Keep the moving procedural sun/twilight highly visible; use the real
  // photographic cloud deck much more strongly in storm/overcast daylight.
  const twilight=clamp((sunY-.045)/.24,0,1);
  const dense=clamp((cover-.5)/.45,0,1);
  return daylight*twilight*(.30+.27*Math.max(dense,clamp(rain,0,1)));
}
