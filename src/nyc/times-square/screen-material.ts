import * as THREE from "three";
import {MeshStandardNodeMaterial} from "three/webgpu";
import {mix,smoothstep,texture,uniform,uv,vec2,vec3} from "three/tsl";
import {screenBrightness} from "../times-square-art.ts";

/** Fixed two-plate graph. Legacy static material maps point at the dominant
 * original still for the existing photo trace snapshot, while gameplay
 * samples the TWO immutable texture nodes using GPU phase/blend uniforms. */
export function makeTimesSquareScreenMaterial(plates:readonly [THREE.Texture,THREE.Texture],width:number,height:number,day:number){
 const phase=uniform(0),blend=uniform(0),brightness=uniform(screenBrightness(day)),coords=uv(),aspect=width/height,horizontal=aspect>1.65;
 const edge=coords.x.min(coords.x.oneMinus()).min(coords.y.min(coords.y.oneMinus()));
 const mask=smoothstep(.025,.13,edge).mul(horizontal?smoothstep(.54,.75,coords.x):smoothstep(.43,.56,coords.y));
 // Motion is concentrated around the sculptural motif, not the headline,
 // footer or labels. Rotate in physical pixel aspect and keep edges fixed.
 const c=vec2(horizontal?.73:.50,horizontal?.48:.61),local=coords.sub(c),scaled=vec2(local.x.mul(aspect),local.y),angle=phase.sin().mul(.078);
 const zoom=phase.cos().sub(1).mul(.016).add(1);
 const rotated=vec2(scaled.x.mul(angle.cos()).sub(scaled.y.mul(angle.sin())),scaled.x.mul(angle.sin()).add(scaled.y.mul(angle.cos()))).mul(zoom);
 const delta=vec2(rotated.x.div(aspect),rotated.y).sub(local).add(vec2(phase.sin().mul(.016),phase.cos().sub(1).mul(.006)));
 const sampleUV=coords.add(delta.mul(mask)).clamp(0,1),art=mix(texture(plates[0],sampleUV).rgb,texture(plates[1],sampleUV).rgb,blend);
 const material=new MeshStandardNodeMaterial({map:plates[0],color:0x222222,emissive:0xffffff,emissiveMap:plates[0],emissiveIntensity:screenBrightness(day),roughness:.28,metalness:0});
 material.userData.cityOriginalLed=true;
 const base=new THREE.Color(0x222222);material.colorNode=art.mul(vec3(base.r,base.g,base.b));material.emissiveNode=art.mul(brightness);
 return {material,phase,blend,brightness};
}
