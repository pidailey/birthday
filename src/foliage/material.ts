import {ClampToEdgeWrapping,DataTexture,DoubleSide,LinearFilter,LinearMipmapLinearFilter,NoColorSpace,SRGBColorSpace,Vector2} from "three";
import {MeshSSSNodeMaterial} from "three/webgpu";
import {diffuseColor,float,texture,vec3} from "three/tsl";
import type {LeafMaps} from "./blade-optics.ts";

/** Forward, direct-light thin-sheet scattering, not a volume simulation.
 * The alpha channel of the linear normal map encodes thin tissue, so woody
 * stems and thick midribs do not glow. Diffuse color includes instance tint.
 * No emissive floor: extinguish direct lights and this scattering vanishes. */
export function cutoutLeafMaterial(maps:LeafMaps,alphaTest:number,roughness:number){
 const make=(bytes:Uint8Array,srgb:boolean)=>{
  const map=new DataTexture(bytes,maps.size,maps.size);
  map.colorSpace=srgb?SRGBColorSpace:NoColorSpace;map.wrapS=map.wrapT=ClampToEdgeWrapping;
  map.minFilter=LinearMipmapLinearFilter;map.magFilter=LinearFilter;map.generateMipmaps=true;map.anisotropy=4;map.needsUpdate=true;
  return map;
 };
 const map=make(maps.color,true),normalMap=make(maps.surface,false);
 const m=new MeshSSSNodeMaterial({map,normalMap,normalScale:new Vector2(.78,.78),roughness,metalness:0,side:DoubleSide,
  alphaTest,transparent:false,depthWrite:true});
 m.name="Thin leaf cutout";map.name="Leaf albedo and cutout";normalMap.name="Leaf normal and transmittance";
 m.thicknessColorNode=diffuseColor.rgb.mul(vec3(1.12,1.22,.66)).mul(texture(normalMap).a);
 m.thicknessDistortionNode=float(.22);m.thicknessAmbientNode=float(0);m.thicknessAttenuationNode=float(.27);
 m.thicknessPowerNode=float(2.4);m.thicknessScaleNode=float(1.9);
 return m;
}
