import {download} from "./pack-cache.ts";
import {DataTexture,LinearFilter,LinearMipmapLinearFilter,RepeatWrapping,type MeshStandardMaterialParameters,type MeshStandardMaterial} from "three";
import {MeshStandardNodeMaterial} from "three/webgpu";
import {Fn,If,context,float,mix,tangentView,bitangentView,normalView,positionViewDirection,positionView,smoothstep,texture,uv,vec3} from "three/tsl";

// Source-registered heights reconstructed offline from each shipped CC0 GL
// normal map. Not surveyed material identification or measured mortar depth.
export const BRICK_RELIEF={
  red_brick:{channel:"r",span:1.4,depth:.008},brown_brick_02:{channel:"g",span:1,depth:.007},
  factory_brick:{channel:"b",span:1.5,depth:.009},brick_wall_10:{channel:"a",span:1.9,depth:.008},
} as const;
type Brick=keyof typeof BRICK_RELIEF;
const N=256;
type Entry={id:Brick,m:MeshStandardNodeMaterial,atlas:()=>Promise<DataTexture|null>};
const registry=new WeakMap<MeshStandardMaterial|MeshStandardNodeMaterial,Entry>();
export function brickWalls(loader=async()=>{
  const r=await download(import.meta.env.BASE_URL+"nyc-data/textures/masonry/local-brick-depth.rgba",N*N*4);
  return new Uint8Array(r.bytes);
}){
  let refs=0,request:Promise<DataTexture|null>|undefined,map:DataTexture|undefined;
  function atlas(){return request??=Promise.resolve().then(loader).then(bytes=>{
    if(!refs||bytes.length!==N*N*4)return null;
    map=new DataTexture(bytes,N,N);map.wrapS=map.wrapT=RepeatWrapping;map.magFilter=LinearFilter;
    map.minFilter=LinearMipmapLinearFilter;map.generateMipmaps=map.needsUpdate=true;map.name="Source-normal brick depth";return map;
  }).catch(()=>null)}
  return (id:Brick,params:MeshStandardMaterialParameters)=>{
    const m=new MeshStandardNodeMaterial(params);refs++;registry.set(m,{id,atlas,m});let retired=false;
    m.addEventListener("dispose",()=>{if(retired)return;retired=true;registry.delete(m);if(--refs===0)map?.dispose()});return m;
  };
}
// Only arm the graph after complete colour/normal/roughness maps arrive.
// Failure never replaces the matched photographic surface with a guessed one.
export async function activateBrickRelief(material:MeshStandardMaterial|MeshStandardNodeMaterial){
  const spec=registry.get(material);
  if(!spec||material.userData.metricBrickRelief||material.userData.cc0Source!==spec.id||!material.normalMap||!material.map)return false;
  const atlas=await spec.atlas();if(!atlas||!registry.has(material)||material.userData.cityDisposed)return false;
  const p=BRICK_RELIEF[spec.id],m=spec.m;
  const coords=Fn(()=>{
    const start=uv(),dx=start.dFdx().toVar(),dy=start.dFdy().toVar(),direction=vec3(positionViewDirection.dot(tangentView),positionViewDirection.dot(bitangentView as unknown as typeof tangentView),positionViewDirection.dot(normalView)).toVar(),out=start.toVar();
    const distance=positionView.length(),fade=smoothstep(10,23,distance).oneMinus();
    // Steep parallax + interval interpolation. Clamp glancing travel to
    // avoid streaks at corners; use explicit gradients in the bounded branch.
    If(distance.lessThan(23),()=>{
      const stepUV=direction.xy.div(direction.z.abs().max(.25)).mul(fade).mul(p.depth/(7*p.span)).toVar();
      const h=(q:typeof out)=>texture(atlas,q).grad(dx,dy)[p.channel];
      const last=out.toVar(),ds=float(0).toVar(),sample=h(out).toVar(),before=sample.toVar();
      for(let i=0;i<7;i++){
        If(ds.lessThan(sample),()=>{
          last.assign(out);before.assign(sample.sub(ds));out.subAssign(stepUV);ds.addAssign(1/7);sample.assign(h(out));
        });
      }
      const over=ds.sub(sample).max(0),k=over.div(before.add(over).max(.0001));
      out.assign(mix(out,last,k));
    });
    return out;
  })().toVar();
  m.contextNode=context({getUV:()=>coords});m.userData.metricBrickRelief=spec.id;m.needsUpdate=true;return true;
}
