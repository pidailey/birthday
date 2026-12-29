import { Color, DataTexture, LinearFilter, LinearMipmapLinearFilter, RepeatWrapping, Vector2, Vector3, type Scene } from "three";
import { Fn, If, equirectUV, mix, positionLocal, smoothstep, texture, uniform, vec3 } from "three/tsl";
import { installSky } from "../rooms/sky.ts";
import type { WeatherDay } from "./weather-state.ts";
import {CitySkyDome,skyDomeWeight,rotateSkyDiffuse,type SkyCapture} from "./sky-dome.ts";
import {graphicsNative,clearSkyProbeYaw} from "./sky.ts";

const clamp=(v:number)=>Math.max(0,Math.min(1,v));
const smooth=(v:number)=>{const t=clamp(v);return t*t*(3-2*t)};
const wrap=(x:number,n:number)=>(x%n+n)%n;
function hash(x:number,y:number,seed:number){
  let n=Math.imul(x+seed,374761393)^Math.imul(y-seed,668265263);
  n=Math.imul(n^(n>>>13),1274126177);return ((n^(n>>>16))>>>0)/4294967295;
}
function value(u:number,v:number,cells:number,seed:number){
  const x=u*cells,y=v*cells,i=Math.floor(x),j=Math.floor(y),a=smooth(x-i),b=smooth(y-j);
  const h=(x:number,y:number)=>hash(wrap(x,cells),wrap(y,cells),seed);
  return (h(i,j)*(1-a)+h(i+1,j)*a)*(1-b)+(h(i,j+1)*(1-a)+h(i+1,j+1)*a)*b;
}
function puffs(u:number,v:number,cells:number,seed:number){
  const x=u*cells,y=v*cells,i=Math.floor(x),j=Math.floor(y);let nearest=Infinity;
  for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){
    const a=i+dx,b=j+dy,px=a+.20+.60*hash(wrap(a,cells),wrap(b,cells),seed),py=b+.20+.60*hash(wrap(a,cells),wrap(b,cells),seed+49);
    nearest=Math.min(nearest,(x-px)**2+(y-py)**2);
  }
  return smooth(1-Math.sqrt(nearest)/.86);
}
// Seamless authored density: a broad, warped deck with overlapping cellular
// lobes and finer edges. No downloaded art or assumed geographic cloud data.
export function cumulusDensity(u:number,v:number){
  const warpU=u+.078*(value(u,v,4,63)-.5),warpV=v+.078*(value(u,v,4,91)-.5);
  const deck=value(warpU,warpV,4,131)*.62+value(warpU,warpV,7,149)*.38;
  const lobes=puffs(warpU,warpV,7,211)*.63+puffs(warpU,warpV,17,263)*.37;
  const edge=value(warpU,warpV,28,307)*.66+value(warpU,warpV,64,347)*.34;
  return clamp(deck*.55+lobes*.34+edge*.11);
}
export function cumulusField(size=256){
  const data=new Uint8Array(size*size*4);
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=(y*size+x)*4,n=Math.round(cumulusDensity(x/size,y/size)*255);data[i]=n;data[i+1]=n;data[i+2]=n;data[i+3]=255;
  }
  return data;
}
// More coverage lowers the threshold. Keep a bright, partially transparent
// edge instead of a hard sprite silhouette. This is a layered approximation,
// not volumetric ray marching or a live weather service.
export function cumulusThreshold(cover:number){return .60-.30*clamp(cover)}
// The shared sky's rain input is a broad atmospheric obscuration dial:
// it grays the blue air, dims the solar disk and thickens a continuous deck.
// A passing cumulus field is not rain. Its distinct puffs are shaded in
// this module, so only genuinely dense cloud or liquid precipitation
// should obscure the underlying sky. No extra render pass or texture.
export function sharedSkyObscuration(cover:number,precipitation:number){
  const dense=smooth(((Number.isFinite(cover)?cover:0)-.56)/.44);
  const liquid=clamp(Number.isFinite(precipitation)?precipitation:0);
  return Math.max(dense,liquid);
}
export function installCityCumulus(scene:Scene,solar:Vector3,mobile:boolean){
  const original=installSky(scene,solar),background=scene.backgroundNode as ReturnType<typeof vec3>;
  const dome=new CitySkyDome(mobile,graphicsNative()),photoMix=uniform(0),photoRotation=uniform(new Vector2(1,0)),photoPeak=uniform(new Vector3(0,1,0));
  let lastNow=0;
  const size=mobile?128:256,map=new DataTexture(cumulusField(size),size,size);
  map.wrapS=map.wrapT=RepeatWrapping;map.magFilter=LinearFilter;map.minFilter=LinearMipmapLinearFilter;map.generateMipmaps=map.needsUpdate=true;
  const day=uniform(0),cloud=uniform(0),rain=uniform(0),rich=uniform(0),threshold=uniform(.60),drift=uniform(new Vector2()),light=uniform(solar.clone()),sunTint=uniform(new Color());
  const ray=positionLocal.normalize(),elevation=ray.y.max(0);
  const uv=ray.xz.div(elevation.add(.23)).mul(.19).add(drift);
  const visibility=day.mul(smoothstep(.015,.24,elevation)).mul(smoothstep(.15,.78,rain).oneMinus()).mul(smoothstep(.76,.97,cloud).oneMinus());
  scene.backgroundNode=Fn(()=>{
    const result=background.toVar();
    // A real HDRI-derived equirectangular sky is visible between the
    // procedural cumulus lobes. Mask both captured and simulated sun
    // neighborhoods, and fade out before the photographed horizon.
    If(photoMix.greaterThan(.001),()=>{
      const direction=vec3(ray.x.mul(photoRotation.x).add(ray.z.mul(photoRotation.y)),ray.y,
        ray.z.mul(photoRotation.x).sub(ray.x.mul(photoRotation.y)));
      const skyPhoto=texture(dome.texture,equirectUV(direction)).rgb;
      const keepDisk=smoothstep(.94,.995,ray.dot(light)).oneMinus().mul(smoothstep(.955,.997,direction.dot(photoPeak)).oneMinus());
      const amount=photoMix.mul(smoothstep(.035,.19,elevation)).mul(keepDisk);
      result.assign(mix(result,skyPhoto,amount));
    });
    // The extra cloud shading is a uniform daylight-only branch. The shared
    // sky still owns the sun, moon, cirrus, stars and storm/night fallback.
    If(day.greaterThan(.025).and(rain.lessThan(.78)).and(cloud.lessThan(.97)),()=>{
      const density=texture(map,uv).r,opacity=smoothstep(threshold,threshold.add(.10),density);
      const toward=light.xz.mul(.045),sunward=texture(map,uv.add(toward)).r;
      const slope=density.sub(sunward).mul(3.5).add(.58).clamp(0,1);
      const shade=slope.mul(.75).add(.18).toVar();
      // Desktop detail adds a second directional optical-depth sample. Mobile
      // and reduced modes keep the same coverage using just two texture taps.
      If(rich.greaterThan(.5),()=>{
        const deeper=texture(map,uv.add(toward.mul(2.7))).r;
        shade.assign(shade.add(density.sub(deeper).mul(1.65)).clamp(.15,1));
      });
      const core=smoothstep(threshold.add(.06),threshold.add(.22),density);
      const brightness=shade.mul(core.mul(-.28).add(1)).clamp(0,1);
      const rim=opacity.mul(opacity.oneMinus()).mul(4).mul(ray.dot(light).max(0).pow(8)).mul(.19);
      const shaded=vec3(.30,.39,.51),lit=mix(vec3(1.10,1.15,1.20),sunTint.mul(1.20),.24);
      const color=mix(shaded,lit,brightness).add(sunTint.mul(rim));
      result.assign(mix(result,color,opacity.mul(visibility).mul(.94)));
    });
    return result;
  })();
  return Object.assign((sample:WeatherDay,now:number,cover:number,precipitation:number,low:boolean)=>{
    // Keep a blue clear/partial-cloud sky between the shaded cumulus lobes.
    original({...sample,rain:sharedSkyObscuration(cover,precipitation)},now);
    day.value=clamp((sample.strength-.08)/.72);cloud.value=clamp(cover);rain.value=clamp(precipitation);rich.value=mobile||low?0:1;
    threshold.value=cumulusThreshold(cover);light.value.copy(solar);sunTint.value.copy(sample.sun);
    const state=dome.status(),delta=Math.max(0,Math.min(.25,(now-lastNow)/1000));lastNow=now;
    const target=state.ready?skyDomeWeight(sample.strength,cover,precipitation,solar.y):0;
    photoMix.value+=(target-photoMix.value)*(1-Math.exp(-delta*2.5));
    const yaw=state.key==="clear"?-clearSkyProbeYaw(solar):0;
    photoRotation.value.set(Math.cos(yaw),Math.sin(yaw));photoPeak.value.copy(dome.peak);
    drift.value.set((now*.0000021)%1,(-now*.00000077)%1);
  },{setCapture(capture:SkyCapture|null){if(dome.set(capture))photoMix.value=0;return dome.tint},
    diffuseProfile(){return rotateSkyDiffuse(dome.diffuse,dome.status().key==="clear"?-clearSkyProbeYaw(solar):0)},
    photoStatus(){return {...dome.status(),weight:photoMix.value,visible:photoMix.value>.01}},
    dispose(){dome.dispose();map.dispose();original.dispose()}});
}
