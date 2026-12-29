import {Color,Vector3,type DepthTexture,type DirectionalLight,type Object3D,type Scene} from "three";
import type {Node} from "three/webgpu";
import {Fn,If,Loop,cameraPosition,float,lightShadowMatrix,max,min,positionWorld,renderGroup,smoothstep,texture,uniform,vec3,vec4} from "three/tsl";
import {AIR_VOLUME as A,airOptics,airZone} from "./air-volume-model.ts";
import {CORE_BOUNDS as B} from "./core-bounds.ts";
import {cityAirSunVisibility} from "../../nyc/city-sun-light.ts";
import {createPracticalAirNode} from "./practical-air-node.ts";
import {PRACTICAL_AIR,type PracticalAirSource,type PracticalAirPoint} from "./practical-air-model.ts";

// Existing solar illumination plus the bounded admitted exterior practical
// descriptions. Never create a light, a render pass, a second shadow map
// or a render target. Both backends use Three's own light
// matrix/Y convention and comparison sampler, including reversed depth.
const sceneSuns=new WeakMap<Object3D,DirectionalLight>();
export function registerAirSun(root:Object3D|null,sun:DirectionalLight){if(root)sceneSuns.set(root,sun)}
type Options={zone:string|null;rain:number;haze:number;wet:number;ground:number;enabled:boolean};

export function createAirVolume(scene:Scene,base:Node){
  const sigma=uniform(0).setGroup(renderGroup),limit=uniform(0).setGroup(renderGroup);
  const gradeY=uniform(0).setGroup(renderGroup);
  const anisotropy=uniform(A.g).setGroup(renderGroup),molecularShare=uniform(0).setGroup(renderGroup);
  const albedo=uniform(1).setGroup(renderGroup),scaleHeight=uniform(A.scaleHeight).setGroup(renderGroup);
  const direction=uniform(new Vector3(0,1,0)).setGroup(renderGroup);
  const beam=uniform(new Color(0,0,0)).setGroup(renderGroup),sky=uniform(new Color()).setGroup(renderGroup);
  let bound:DepthTexture|undefined,light:DirectionalLight|undefined,node:Node|undefined,mode="off";
  const practical=createPracticalAirNode();
  function graph(sun:DirectionalLight,map?:DepthTexture){
    const matrix=map?lightShadowMatrix(sun):undefined;
    return Fn(()=>{
      const pixel=(base as Node<"vec4">).toVar();
      If(sigma.greaterThan(0),()=>{
        const delta=positionWorld.sub(cameraPosition).toVar(),distance=delta.length().toVar();
        const ray=delta.div(distance.max(.0001)).toVar();
        const length=distance.min(A.reach).sub(A.eyeClear).max(0).toVar();
        const cosine=ray.dot(direction).clamp(-1,1).toVar(),g2=anisotropy.mul(anisotropy).toVar();
        const aerosol=g2.oneMinus().div(g2.add(1).sub(cosine.mul(anisotropy).mul(2)).pow(1.5));
        const molecular=cosine.mul(cosine).add(1).mul(.75);
        const phase=aerosol.mul(molecularShare.oneMinus()).add(molecular.mul(molecularShare)).min(2.8).toVar();
        const trans=float(1).toVar(),inscatter=vec3(0).toVar(),practicalScatter=vec3(0).toVar();
        // Quadratic bins resolve nearby curtain and railing shadows more
        // finely than uniform bins. Fixed world sampling has no frame jitter.
        Loop(A.steps,({i})=>{
          const t=float(i).div(A.steps),end=float(i).add(1).div(A.steps);
          const lo=t.mul(t),hi=end.mul(end),step=length.mul(hi.sub(lo)).toVar();
          const p=cameraPosition.add(ray.mul(length.mul(lo.add(hi).mul(.5)).add(A.eyeClear))).toVar();
          const body=min(p.sub(vec3(B.x1,0,B.z1)),vec3(B.x2,8.7,B.z2).sub(p));
          const inside=smoothstep(-.12,.12,min(body.x,min(body.y,body.z))).toVar();
          const height=p.y.sub(gradeY).max(0).div(scaleHeight.negate()).exp();
          // Two broad, world-anchored density bands; no texture downloads or
          // frame-rate-dependent movement. A floor prevents gaps in clear air.
          const pockets=p.dot(vec3(.067,.113,.043)).sin().mul(p.dot(vec3(-.024,.057,.081)).sin()).mul(.20).add(.80);
          const density=height.mul(pockets).mul(float(1).sub(inside.mul(.40))).toVar();
          const visibility=float(0).toVar();
          if(map&&matrix){
            const clip=matrix.mul(vec4(p,1)).toVar(),q=clip.xyz.div(clip.w).toVar();
            const uv=q.xy.mul(vec3(1,-1,1).xy).add(vec3(0,1,0).xy);
            const inBounds=q.greaterThanEqual(vec3(0)).all().and(q.lessThanEqual(vec3(1)).all());
            // Outside the native local shadow map, only diffuse sky enters a
            // glass room. Exterior sky can still motivate distant haze.
            visibility.assign(float(.38).mul(inside.oneMinus()));
            If(inBounds,()=>{visibility.assign(texture(map,uv).compare(q.z).r)});
          }else{
            // Reduced desktop uses its already-resident, geometry-derived
            // canyon visibility field. Never invent shafts indoors without
            // an actual directional shadow map.
            visibility.assign(cityAirSunVisibility(p).mul(inside.oneMinus()));
          }
          const a=step.mul(sigma).mul(density).negate().exp().oneMinus().toVar();
          const ambient=sky.mul(float(.47).sub(inside.mul(.38)));
          // Solar/sky albedo reflects the current medium, while the separately
          // calibrated practical cone already includes its own aerosol albedo.
          const source=ambient.add(beam.mul(visibility).mul(phase)).mul(albedo).toVar();
          inscatter.addAssign(source.mul(trans).mul(a));
          // This is a local incident cone, not an extra ambient source.
          // Suppress within the sealed core, use the existing ray segment,
          // aerosol and transmittance. No fictitious spot shadow is claimed.
          If(inside.lessThan(.995),()=>{
            practicalScatter.addAssign(practical.sample(p,ray).mul(inside.oneMinus()).mul(trans).mul(a));
          });
          trans.mulAssign(a.oneMinus());
        });
        const opacity=trans.oneMinus().toVar();
        // A numerical radiance/opacity cap protects cinema-adjacent black
        // levels and avoids layering an opaque veil over long Manhattan rays.
        const capped=opacity.min(limit).toVar();
        const scale=capped.div(max(opacity,.00001));
        const local=practicalScatter.min(vec3(PRACTICAL_AIR.maxVisibleRadiance));
        pixel.rgb.assign(pixel.rgb.mul(capped.oneMinus()).add(inscatter.mul(scale)).add(local.mul(scale)));
      });
      return pixel;
    })();
  }
  return {
    update(s:Options,skyColor:Color,sources?:readonly PracticalAirSource[],eye?:PracticalAirPoint){
      const sun=sceneSuns.get(scene),area=airZone(s.zone);
      let map=sun?.castShadow?sun.shadow.map?.depthTexture??undefined:undefined;
      // No valid compare binding until the first shadow capture. A shader
      // variant is never built over a missing or incompatible depth target.
      if(map?.compareFunction==null)map=undefined;
      const enabled=!!sun&&s.enabled&&area!=="off"&&(area!=="glazed"||!!map);
      if((map!==bound||sun!==light)&&node){
        if(scene.fogNode===node)scene.fogNode=base;
        node=undefined;bound=undefined;light=undefined;
      }
      if(!enabled){sigma.value=0;practical.clear();mode="off";return}
      practical.update(sources,eye,area==="exterior");
      if(!node){light=sun!;bound=map;node=graph(light,bound);scene.fogNode=node}
      const inside=area==="glazed",p=airOptics(s.rain,s.haze,s.wet,inside);
      sigma.value=p.sigma;limit.value=p.maxAlpha;gradeY.value=s.ground;
      anisotropy.value=p.g;molecularShare.value=p.molecularShare;
      albedo.value=p.albedo;scaleHeight.value=p.scaleHeight;
      direction.value.copy(sun!.position).sub(sun!.target.position).normalize();
      // Direct radiance follows the actual solar light; night never gets
      // orange sun shafts. Cloud cover already attenuates this fixture.
      const power=Math.min(1.2,Math.max(0,sun!.intensity)/3.65)*Math.min(1,Math.max(0,direction.value.y)*12);
      beam.value.copy(sun!.color).multiplyScalar(power*.64);
      sky.value.copy(skyColor);
      mode=bound?"shadowed-single-scattering":"weather-single-scattering";
    },
    status:()=>mode,practicalCount:()=>practical.count(),
    dispose(){if(scene.fogNode===node)scene.fogNode=base;sigma.value=0;practical.clear();node=undefined;bound=undefined;light=undefined;mode="off"},
  };
}
