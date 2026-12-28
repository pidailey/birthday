import {DoubleSide,DataTexture,LinearFilter,LinearMipmapLinearFilter,RepeatWrapping,type Material,type Texture} from "three";
import {MeshPhysicalNodeMaterial,MeshStandardNodeMaterial} from "three/webgpu";
import {PAVEMENT_WEAR_METRES,PAVEMENT_WEAR_SIZE,pavementWearPixels,wetBasinPixels,WET_FIELD_SIZE} from "./pavement-field.ts";
import {Fn,If,attribute,cameraPosition,cameraViewMatrix,float,materialEmissive,materialColor,materialNormal,materialRoughness,mix,normalView,normalViewGeometry,normalWorldGeometry,positionViewDirection,positionWorld,smoothstep,texture,time,uniform,uv,vec2,vec3,vec4} from "three/tsl";
import {installPlanarSurface} from "../rooms/planar-surface.ts";
import {CORE_BOUNDS} from "../rooms/mansion/core-bounds.ts";
import {WET_PAVEMENT as P,unit} from "./wet-pavement-model.ts";
import {installExteriorFilm,type FacadeWeather} from "./city-wet-material-node.ts";
import type {WetCladding} from "./city-wet-material-model.ts";

// A single seamless height field per world. Sample it again at a different
// scale to break up repeated aggregate and to collect water in local lows.
function asphaltField(){
  const n=WET_FIELD_SIZE, pixels=new Uint8Array(n*n*4),basins=wetBasinPixels(n);
  let seed=37;
  const field=Array.from({length:n*n},()=>((seed=Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  function lattice(x:number,y:number,k:number){
    const u=x*k/n,v=y*k/n,i=Math.floor(u),j=Math.floor(v);
    const tap=(a:number,b:number)=>field[(a%k)+(b%k)*n];
    const f=(s:number)=>s*s*(3-2*s);
    const a=f(u-i),b=f(v-j);
    return ((1-a)*tap(i,j)+a*tap(i+1,j))*(1-b)+((1-a)*tap(i,j+1)+a*tap(i+1,j+1))*b;
  }
  for(let y=0;y<n;y++)for(let x=0;x<n;x++){
    const h=.5*lattice(x,y,5)+.28*lattice(x,y,11)+.15*lattice(x,y,29)+.07*lattice(x,y,64);
    pixels.set([255*h,255*lattice(x,y,17),255*field[y*n+x],basins[y*n+x]],4*(y*n+x));
  }
  const map=new DataTexture(pixels,n,n);
  map.wrapS=map.wrapT=RepeatWrapping;map.magFilter=LinearFilter;
  map.minFilter=LinearMipmapLinearFilter;map.generateMipmaps=map.needsUpdate=true;
  return map;
}
let agingPixels:Uint8Array|undefined;
function pavementAging(){
  const map=new DataTexture(agingPixels??=pavementWearPixels(),PAVEMENT_WEAR_SIZE,PAVEMENT_WEAR_SIZE);
  map.wrapS=map.wrapT=RepeatWrapping;map.magFilter=LinearFilter;
  map.minFilter=LinearMipmapLinearFilter;map.generateMipmaps=map.needsUpdate=true;
  return map;
}
type WeatherControls={wet:{value:number};rain:{value:number}};
const controls=new WeakMap<Material,WeatherControls>();
export function setWetness(mat:Material,wet:number,rainfall=0){
  const control=controls.get(mat);
  if(control){control.wet.value=unit(wet);control.rain.value=unit(rainfall)}
}
export function pavingWeather(mat:Material){
  const control=controls.get(mat);return control?{wet:control.wet.value,rainfall:control.rain.value}:null;
}
export function paving(){
  const field=asphaltField(),aging=pavementAging(),wet=uniform(0),rain=uniform(0);
  let consumers=0;
  const ground=positionWorld.xz;
  const macro=texture(field,ground.mul(.064)),fine=texture(field,ground.mul(.67));
  const damage=texture(aging,ground.mul(1/PAVEMENT_WEAR_METRES));
  // Macro variation modulates the repeated fine field to suppress an obvious
  // tiled pattern. Broad basins are in the existing spare alpha channel.
  // The authored wear field already controls visible fissures. Its metric
  // gradient gives dry edges a shallow physical normal, without moving the
  // collision/road surface or putting a new decal over the photographed rock.
  const pitch=PAVEMENT_WEAR_METRES/PAVEMENT_WEAR_SIZE;
  const wearUV=ground.mul(1/PAVEMENT_WEAR_METRES),du=1/PAVEMENT_WEAR_SIZE;
  const damageX=texture(aging,wearUV.add(vec2(du,0))),damageZ=texture(aging,wearUV.add(vec2(0,du)));
  const cracks=damage.r.mul(macro.g.mul(.6).add(.4));
  const patch=damage.g.mul(macro.r.mul(.5).add(.5));
  const stain=damage.b.mul(fine.g.mul(.55).add(.45));
  const basin=macro.a.mul(.84).add(fine.r.mul(.13)).add(cracks.mul(.08)).sub(patch.mul(.035)).clamp(0,1);
  // positionWorld uses the mansion's original coordinates, even for city
  // tiles. Do not wet the buried parcel slab visible through glass, and do
  // not create mirror-like puddles on steep ramps or vertical paving faces.
  const edge=positionWorld.x.sub(CORE_BOUNDS.x1).min(float(CORE_BOUNDS.x2).sub(positionWorld.x))
    .min(positionWorld.z.sub(CORE_BOUNDS.z1)).min(float(CORE_BOUNDS.z2).sub(positionWorld.z));
  const covered=smoothstep(-P.shelterFeather,0,edge).mul(smoothstep(P.shelterRoof-.2,P.shelterRoof+.16,positionWorld.y).oneMinus());
  const exposed=covered.oneMinus(),upward=normalWorldGeometry.y.clamp(0,1);
  const damp=smoothstep(P.filmStart,P.filmFull,wet).mul(fine.g.mul(.31).add(.69))
    .mul(smoothstep(P.filmMinUp,P.filmFullUp,upward)).mul(exposed);
  const poolGate=smoothstep(P.poolStart,P.poolFull,wet).mul(smoothstep(P.poolMinUp,P.poolFullUp,upward)).mul(exposed);
  const range=positionWorld.xz.sub(cameraPosition.xz).length();
  // Only near, actively raining puddles carry tiny rings. A single
  // world-anchored analytic impact per sub-metre cell fades before crossing
  // the tileable cell edge. No particle, reflection target or new sampler.
  const rippleVector=Fn(()=>{
    const delta=vec3(0).toVar();
    If(rain.greaterThan(.005).and(wet.greaterThan(P.poolStart)).and(range.lessThan(P.rippleDistance)),()=>{
      const cell=ground.mul(P.rippleCell).floor(),local=ground.mul(P.rippleCell).fract();
      const h=cell.dot(vec2(127.1,311.7)).sin().mul(43758.5453).fract();
      const h2=cell.dot(vec2(269.5,183.3)).sin().mul(43758.5453).fract();
      const center=vec2(h,h2).mul(.24).add(.38),v=local.sub(center),radius=v.length();
      const phase=time.mul(P.rippleSpeed).add(h2).fract();
      const width=phase.mul(.035).add(.035),band=radius.sub(phase.mul(.37)).div(width);
      const ring=band.mul(band.mul(band).mul(-2.4).exp()).mul(phase.oneMinus());
      const fade=smoothstep(P.rippleDistance*.65,P.rippleDistance,range).oneMinus();
      const q=v.div(radius.max(.035)).mul(ring.mul(fade).mul(rain).mul(P.rippleNormal));
      delta.assign(cameraViewMatrix.mul(vec4(q.x,0,q.y,0)).xyz);
    });
    return delta;
  })();
  return (map:Texture,road=false)=>{
    const m=new MeshStandardNodeMaterial({map,side:DoubleSide});
    consumers++;let disposed=false;
    m.addEventListener("dispose",()=>{if(disposed)return;disposed=true;controls.delete(m);if(--consumers===0){field.dispose();aging.dispose()}});
    controls.set(m,{wet,rain});
    const threshold=mix(float(P.earlyThreshold),float(road?P.roadFullThreshold:P.walkFullThreshold),wet);
    const puddle=smoothstep(threshold.sub(P.feather),threshold.add(P.feather),basin).mul(poolGate);
    m.userData.wetPaving={basin:"existing-alpha",nearRainRipples:true,protectedCore:true};
    const wear=macro.g.mul(.29).add(fine.g.mul(.14)).add(.78);
    // The existing fine physical field is now sampled at roughly 12mm
    // texel pitch: subtle aggregate variation without an additional sampler.
    const aggregate=fine.b.mul(road?.09:.04).add(road?.955:.98);
    const surfaceWear=cracks.mul(road?-.43:-.24).add(patch.mul(road?-.31:-.035)).add(stain.mul(-.20)).add(damage.a.mul(.045)).add(.98).mul(aggregate);
    m.colorNode=materialColor.rgb.mul(wear).mul(surfaceWear).mul(float(1).sub(damp.mul(road?P.roadDarken:P.walkDarken)).sub(puddle.mul(P.poolDarken)));
    const dryRoughness=materialRoughness.mul(wear).add(cracks.mul(.12)).sub(patch.mul(road?.15:.03)).add(fine.b.mul(road?.07:.025).sub(road?.035:.012)).clamp(.34,1);
    // Thin films fill microfacets first; deep patches approach a smooth
    // dielectric water reflection. Raindrop impacts slightly broaden rather
    // than amplify specular energy. Dry maps preserve the previous values.
    const filmRoughness=mix(dryRoughness,dryRoughness.min(road?.30:.40),damp);
    m.roughnessNode=mix(filmRoughness,rain.mul(.046).add(.046),puddle);
    const dx=damageX.r.sub(damage.r).mul(road?.0045:.002).sub(damageX.g.sub(damage.g).mul(road?.002:.0006)).div(pitch);
    const dz=damageZ.r.sub(damage.r).mul(road?.0045:.002).sub(damageZ.g.sub(damage.g).mul(road?.002:.0006)).div(pitch);
    const dryDetailedNormal=materialNormal.add(cameraViewMatrix.mul(vec4(dx,0,dz,0)).xyz).normalize();
    const flattened=mix(dryDetailedNormal,normalViewGeometry,damp.mul(.44).add(puddle.mul(.56)).clamp(0,1));
    m.normalNode=flattened.add(rippleVector.mul(puddle)).normalize();
    installPlanarSurface(m,"puddle",puddle,()=>wet.value>P.poolStart);
    return m;
  };
}

// Mid-distance walls share four bays/floors per atlas. Per-cell optical
// variation uses a tiny aligned mask, not new draw calls or transparency.
export function buildingSkin(map:Texture,glass:boolean,mask?:Texture,weather?:FacadeWeather,kind:WetCladding=glass?"glass":"masonry"):MeshStandardNodeMaterial{
  const m=new MeshPhysicalNodeMaterial({map,side:DoubleSide,vertexColors:true,roughness:glass?.44:.83,metalness:0});
  const cell=uv().mul(4).floor(),tint=attribute("color","vec3");
  const seed=cell.x.mul(.75488).add(cell.y.mul(.56984)).add(tint.r.mul(13)).fract();
  const light=seed.mul(seed.add(19.3)).fract(),streak=uv().x.mul(7.61).add(tint.b.mul(12)).sin().mul(.035).add(.96);
  // R records interior dressing; G keeps smooth exterior glass reflective
  // over blinds and curtains. Painted mullions and masonry have zero G.
  const pane=mask?texture(mask,uv()).g:float(glass?.85:0);
  const through=mask?texture(mask,uv()).r:pane;
  if(mask)m.addEventListener("dispose",()=>mask.dispose());
  const facing=normalView.dot(positionViewDirection).abs().clamp(0,1);
  const glancing=facing.oneMinus().pow(5);
  // A coated curtain-wall doublet is represented with an effective Fresnel
  // IOR. The PBR environment lobe, not a brighter diffuse hex colour, reflects
  // the real sky. Masonry remains a rough dielectric, never metallic.
  const interior=materialColor.rgb.mul(float(glass?.67:.82).add(light.mul(.14))).mul(through.mul(.15).add(.85));
  m.colorNode=mix(materialColor.rgb,interior.mul(glancing.mul(-.32).add(1)),pane).mul(streak);
  m.metalnessNode=float(0);
  m.iorNode=mix(float(1.46),light.mul(.09).add(glass?1.91:1.53),pane);
  m.roughnessNode=mix(materialRoughness.clamp(.45,.99),light.mul(.068).add(glass?.048:.068),pane);
  m.emissiveNode=materialEmissive.mul(smoothstep(.35,.6,light));
  if(glass)installPlanarSurface(m,"glass",pane);
  if(weather)installExteriorFilm(m,weather,kind,pane);
  return m;
}
